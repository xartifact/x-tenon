import { mkdtempSync, rmSync, cpSync, statSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const tmp = mkdtempSync(join(tmpdir(), "tenon-check-"));
try {
  for (const f of ["Cargo.toml", "Cargo.lock", "src", "baseline/demo.tenon"])
    cpSync(f, join(tmp, f), { recursive: true });
  const target = join(tmp, "target");
  const bin = join(target, "debug/tenon");
  function time(cmd: string[], env: Record<string, string | undefined>) {
    const start = performance.now();
    const p = Bun.spawnSync(cmd, { cwd: tmp, env });
    const ms = +(performance.now() - start).toFixed(3);
    assert.equal(p.exitCode, 0, p.stderr.toString());
    if (cmd[0] === bin)
      assert.equal(JSON.parse(p.stdout.toString()).hir.functions[0].name, "start");
    return ms;
  }
  const build = () =>
    time(["cargo", "build", "--offline", "--locked"], {
      ...process.env,
      CARGO_TARGET_DIR: target,
      CARGO_BUILD_BUILD_DIR: join(target, "build"),
    });
  const clean = build(),
    unchanged = build();
  const file = join(tmp, "src/main.rs");
  writeFileSync(
    file,
    readFileSync(file, "utf8").replace("expected UTF-8 path", "expected UTF-8 file path"),
  );
  const edited = build();
  const samples = Array.from({ length: 21 }, () =>
    time([bin, "check", "baseline/demo.tenon"], { PATH: "" }),
  );
  const first = samples.shift();
  samples.sort((a, b) => a - b);
  const du = Bun.spawnSync(["du", "-sk", target]);
  assert.equal(du.exitCode, 0);
  console.log(
    JSON.stringify(
      {
        clean,
        unchanged,
        edited,
        binBytes: statSync(bin).size,
        targetKiB: parseInt(du.stdout.toString()),
        first,
        median: (samples[9] + samples[10]) / 2,
        p95: samples[18],
        samples,
      },
      null,
      2,
    ),
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
