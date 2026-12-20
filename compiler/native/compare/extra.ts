import { mkdtempSync, rmSync, mkdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";
const cli = resolve(Bun.argv[2] ?? "target/debug/tenon");
const tmp = mkdtempSync(join(tmpdir(), "m2-extra-"));
const file = (name: string) => readFileSync(join(import.meta.dir, name), "utf8");
function run(cmd: string[], cwd = tmp, params: Record<string, string> = {}, exit = 0) {
  const t = performance.now();
  const p = Bun.spawnSync(cmd, { cwd, env: { ...process.env, ...params }, timeout: 120000 });
  const ms = +(performance.now() - t).toFixed(3);
  assert.equal(p.exitCode, exit, p.stderr.toString());
  return { ms, out: p.stdout.toString().trim(), err: p.stderr.toString().trim() };
}
const go = join(run(["go", "env", "GOROOT"]).out, "bin/go");
const rustc = run(["rustup", "which", "rustc"]).out,
  cargo = run(["rustup", "which", "cargo"]).out;
const env = {
  GOCACHE: join(tmp, "go-cache"),
  GOTOOLCHAIN: "local",
  GOENV: "off",
  GOFLAGS: "",
  CARGO_HOME: join(tmp, "cargo"),
  RUSTC: rustc,
  RUSTFLAGS: "",
  RUSTC_WRAPPER: "",
};
try {
  run([go, "build", "os"], tmp, env);
  const disk = () => parseInt(run(["du", "-sk", env.GOCACHE]).out) * 1024;
  const stdlib = disk();
  for (let i = 0; i < 20; i++) {
    const cwd = join(tmp, "project" + i);
    mkdirSync(cwd);
    const call = (cmd: string[]) => run(cmd, cwd, env);
    writeFileSync(join(cwd, "demo.go"), file("demo.go"));
    writeFileSync(join(cwd, "demo.rs"), file("demo.rs"));
    writeFileSync(join(cwd, "demo.tenon"), file("../../baseline/demo.tenon"));
    const warm = call([go, "build", "-x", "-o", "demo", "demo.go"]);
    const goWarm = warm.ms;
    assert(warm.err.includes("/compile ") && warm.err.includes("/link "));
    run([join(cwd, "demo")], cwd, { PATH: "" }, 42);
    const goGrowth = disk() - stdlib;
    const check = call([cli, "check", "demo.tenon"]).ms;
    const rustMeta = call([rustc, "--edition=2024", "--emit=metadata", "demo.rs"]).ms;
    if (i === 19) {
      writeFileSync(
        join(cwd, "Cargo.toml"),
        '[package]\nname="demo"\nversion="0.1.0"\nedition="2024"\n[[bin]]\nname="demo"\npath="demo.rs"\n',
      );
      call([cargo, "build", "--offline"]);
      const binary = join(cwd, "target/debug/demo");
      const before = statSync(binary);
      const fresh = call([cargo, "build", "--offline", "-vv"]);
      const after = statSync(binary);
      const sameBytes = readFileSync(binary);
      const fresh2 = call([cargo, "build", "--offline", "-vv"]);
      console.log(
        JSON.stringify({
          id: "cargo-probe",
          fresh: fresh.err.includes("Fresh demo"),
          inodeChanged: before.ino !== after.ino,
          mtimeUnchanged: before.mtimeMs === after.mtimeMs,
          bytesUnchanged: sameBytes.equals(readFileSync(binary)),
          secondFresh: fresh2.err.includes("Fresh demo"),
        }),
      );
      for (const [id, cmd] of Object.entries({
        go: [go, "build", "-ldflags=-s -w", "-o", "small", "demo.go"],
        rust: [rustc, "--edition=2024", "-O", "-C", "strip=symbols", "demo.rs", "-o", "small"],
      })) {
        call(cmd);
        run([join(cwd, "small")], cwd, { PATH: "" }, 42);
        console.log(JSON.stringify({ id, smallBytes: statSync(join(cwd, "small")).size }));
      }
    }
    console.log(JSON.stringify({ id: "extra", i, goWarm, check, rustMeta, stdlib, goGrowth }));
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
