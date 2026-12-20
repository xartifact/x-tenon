import { mkdtempSync, rmSync, statSync, copyFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const cli = resolve(Bun.argv[2] ?? "target/debug/tenon");
const cwd = mkdtempSync(join(tmpdir(), "tenon-bench-"));
function sample(cmd: string[], exit = 0) {
  const start = performance.now();
  const r = Bun.spawnSync(cmd, { cwd, env: exit ? { PATH: "" } : process.env });
  const ms = +(performance.now() - start).toFixed(3);
  assert.equal(r.exitCode, exit, r.stderr.toString());
  return ms;
}
function summary(samples: number[]) {
  const first = samples.shift();
  samples.sort((a, b) => a - b);
  return { first, median: (samples[9] + samples[10]) / 2, p95: samples[18], samples };
}
try {
  copyFileSync("baseline/demo.tenon", join(cwd, "demo.tenon"));
  const check = [],
    build = [],
    launch = [];
  for (let i = 0; i < 21; i++) {
    check.push(sample([cli, "check", "demo.tenon"]));
    build.push(sample([cli, "build", "demo.tenon", "--entry", "demo.start", "-o", "demo"]));
    launch.push(sample([join(cwd, "demo")], 42));
  }
  const repeat = Array.from({ length: 21 }, () => sample([join(cwd, "demo")], 42));
  const binary = statSync(join(cwd, "demo"));
  console.log(
    JSON.stringify(
      {
        compilerBytes: statSync(cli).size,
        programBytes: binary.size,
        allocatedBytes: binary.blocks * 512,
        check: summary(check),
        build: summary(build),
        launch: summary(launch),
        repeat: summary(repeat),
      },
      null,
      2,
    ),
  );
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
