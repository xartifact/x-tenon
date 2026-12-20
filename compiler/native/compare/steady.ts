import { mkdtempSync, rmSync, copyFileSync, writeFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";
const cli = resolve(Bun.argv[2] ?? "target/debug/tenon");
const cwd = mkdtempSync(join(tmpdir(), "m2-steady-"));
const env = {
  ...process.env,
  GOCACHE: join(cwd, "cache"),
  GOFLAGS: "",
  GOENV: "off",
  GOTOOLCHAIN: "local",
  CARGO_HOME: join(cwd, "cargo"),
  CARGO_TARGET_DIR: join(cwd, "target"),
  RUSTFLAGS: "",
  RUSTC_WRAPPER: "",
};
function build(...cmd: string[]) {
  const p = Bun.spawnSync(cmd, { cwd, env });
  assert.equal(p.exitCode, 0, p.stderr.toString());
}
try {
  for (const name of ["demo.go", "demo.rs", "../../baseline/demo.tenon"])
    copyFileSync(join(import.meta.dir, name), join(cwd, name.split("/").pop()!));
  writeFileSync(
    join(cwd, "Cargo.toml"),
    '[package]\nname="demo"\nversion="0.1.0"\nedition="2024"\n[[bin]]\nname="demo"\npath="demo.rs"\n',
  );
  build(cli, "build", "demo.tenon", "--entry", "demo.start", "-o", "tenon");
  build("go", "build", "-o", "goprog", "demo.go");
  build("rustc", "--edition=2024", "demo.rs", "-o", "rsprog");
  build("cargo", "build", "--offline", "--quiet");
  const programs = ["tenon", "goprog", "rsprog", "target/debug/demo"];
  for (let i = -1; i < 100; i++) {
    for (let j = 0; j < 4; j++) {
      const k = (i + j + 4) % 4,
        bin = join(cwd, programs[k]);
      const t = performance.now();
      const p = Bun.spawnSync([bin], { cwd, env: { PATH: "" } });
      const ms = +(performance.now() - t).toFixed(3);
      assert.equal(p.exitCode, 42);
      assert.equal(p.stdout.length + p.stderr.length, 0);
      if (i >= 0)
        console.log(
          JSON.stringify({
            id: ["tenon", "go", "rustc", "cargo"][k],
            i,
            ms,
            rss: p.resourceUsage!.maxRSS,
            bytes: statSync(bin).size,
          }),
        );
    }
  }
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
