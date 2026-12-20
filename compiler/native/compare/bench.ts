import { additions, build as commandFor, caches } from "../../result/wide/tools";
import { mkdtempSync, rmSync, mkdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";
const cli = resolve(Bun.argv[2] ?? "target/debug/tenon");
const n = Number(Bun.argv[3] ?? 20);
const src = (file: string) => readFileSync(join(import.meta.dir, file), "utf8");
const tmp = mkdtempSync(join(tmpdir(), "tenon-m2-bench-"));
function sample(cmd: string[], cwd: string, env: Record<string, string | undefined>, exit = 0) {
  const t = performance.now();
  const p = Bun.spawnSync(cmd, { cwd, env, timeout: 120000 });
  const ms = +(performance.now() - t).toFixed(3);
  assert.equal(p.exitCode, exit, cmd[0] + " " + p.stderr.toString());
  if (exit) {
    assert.equal(p.stdout.length + p.stderr.length, 0);
  }
  const u = p.resourceUsage!;
  return { ms, rss: u.maxRSS, cpuMs: Number(u.cpuTime.total) / 1000 };
}
function output(...cmd: string[]) {
  const p = Bun.spawnSync(cmd);
  assert.equal(p.exitCode, 0, p.stderr.toString());
  return p.stdout.toString().trim();
}
const rustc = output("rustup", "which", "rustc"),
  cargo = output("rustup", "which", "cargo");
const go = join(output("go", "env", "GOROOT"), "bin/go");
const profile = ["edit", "views", "flow", "result"].includes(Bun.argv[4]) ? Bun.argv[4] : null;
const views = profile !== null;
const rust = src(views ? `../../${profile}/demo.rs` : "demo.rs");
const wide = Bun.argv[5] === "--wide";
if (wide) assert.equal(profile, "result", "extra language sources require the result profile");
const plans = [
  {
    id: "tenon",
    file: "demo.tenon",
    text: src(views ? `../../${profile}/demo.tenon` : "../../baseline/demo.tenon"),
    build: [
      cli,
      "build",
      "demo.tenon",
      "--entry",
      views ? "packet.start" : "demo.start",
      "-o",
      "demo",
    ],
    exe: "demo",
  },
  {
    id: "go",
    file: "demo.go",
    text: src(views ? `../../${profile}/demo.go` : "demo.go"),
    build: [go, "build", "-o", "demo", "demo.go"],
    exe: "demo",
  },
  {
    id: "rustc",
    file: "demo.rs",
    text: rust,
    build: [rustc, "--edition=2024", "demo.rs", "-o", "demo"],
    exe: "demo",
  },
  {
    id: "cargo",
    file: "demo.rs",
    text: rust,
    build: [cargo, "build", "--offline", "--quiet"],
    exe: "target/debug/demo",
  },
  ...(wide
    ? additions.map((t) => ({
        id: t.id,
        file: t.file,
        text: src("../../result/" + t.file),
        build: commandFor(t, "demo"),
        exe: "demo",
      }))
    : []),
];
function trial(index: number, plan: (typeof plans)[number]) {
  const { id, file, text, build, exe } = plan;
  const cwd = join(tmp, id);
  mkdirSync(cwd);
  try {
    const env = {
      ...process.env,
      ...(wide ? caches(cwd) : {}),
      GOENV: "off",
      GOTOOLCHAIN: "local",
      GOFLAGS: "",
      GOCACHE: join(cwd, "cache"),
      CARGO_HOME: join(cwd, "cargo"),
      CARGO_TARGET_DIR: join(cwd, "target"),
      CARGO_BUILD_BUILD_DIR: join(cwd, "target"),
      RUSTC: rustc,
      RUSTFLAGS: "",
      RUSTC_WRAPPER: "",
    };
    if (id === "cargo")
      writeFileSync(
        join(cwd, "Cargo.toml"),
        '[package]\nname="demo"\nversion="0.1.0"\nedition="2024"\n[[bin]]\nname="demo"\npath="demo.rs"\n',
      );
    const path = join(cwd, file),
      bin = join(cwd, exe);
    const disk = () => Number(output("du", "-sk", cwd).split(/\s/)[0]) * 1024;
    const launch = (code: number) => sample([bin], cwd, { PATH: "" }, code);
    writeFileSync(path, text);
    const before = disk();
    const cold = sample(build, cwd, env);
    const first = launch(views ? 66 : 42);
    const size = statSync(bin);
    const initial = disk() - before;
    const unchanged = sample(build, cwd, env);
    const again = launch(views ? 66 : 42);
    writeFileSync(path, views ? text.replace("ABC", "ACC") : text.replace("40", "39"));
    const edit = sample(build, cwd, env);
    const afterEdit = launch(views ? 67 : 41);
    const repeat = launch(views ? 67 : 41);
    const retained = disk() - before;
    console.log(
      JSON.stringify({
        index,
        id,
        cold,
        first,
        unchanged,
        again,
        edit,
        afterEdit,
        repeat,
        bytes: size.size,
        blocks: size.blocks * 512,
        initial,
        retained,
      }),
    );
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}
try {
  for (let i = 0; i < n; i++)
    for (let j = 0; j < plans.length; j++) trial(i, plans[(i + j) % plans.length]);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
