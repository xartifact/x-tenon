import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, statSync, copyFileSync } from "node:fs";
import assert from "node:assert/strict";
import { caches } from "./tools";
const cwd = mkdtempSync(join(tmpdir(), "tenon-wide-controls-"));
const zig = process.env.ZIG || "zig";
const env = {
  ...process.env,
  ...caches(cwd),
  GOENV: "off",
  GOTOOLCHAIN: "local",
  GOFLAGS: "",
  GOCACHE: join(cwd, "go-cache"),
};
function run(cmd: string[], exit = 0) {
  const t = performance.now();
  const p = Bun.spawnSync(cmd, { cwd, env: exit ? { PATH: "" } : env, timeout: 300000 });
  const ms = +(performance.now() - t).toFixed(3);
  assert.equal(p.exitCode, exit, p.stderr.toString());
  if (exit) assert.equal(p.stderr.length + p.stdout.length, 0);
  return { ms, stderr: p.stderr.toString(), stdout: p.stdout.toString() };
}
try {
  const source = readFileSync(join(import.meta.dir, "../demo.zig"), "utf8");
  copyFileSync(join(import.meta.dir, "build.zig"), join(cwd, "build.zig"));
  writeFileSync(join(cwd, "demo.zig"), source);
  const cmd = [zig, "build", "--summary", "all"];
  const binary = join(cwd, "zig-out/bin/demo");
  const disk = () => parseInt(run(["du", "-sk", "."]).stdout) * 1024;
  const base = disk();
  const cold = run(cmd);
  run([binary], 66);
  console.log(
    JSON.stringify({
      id: "zig-project",
      stage: "cold",
      ms: cold.ms,
      retained: disk() - base,
      bytes: statSync(binary).size,
    }),
  );
  for (let i = 0; i < 20; i++) {
    const before = statSync(binary);
    const fresh = run(cmd);
    assert(fresh.stderr.includes("cached"), fresh.stderr);
    const stable = before.ino === statSync(binary).ino;
    const launch = run([binary], 66);
    console.log(
      JSON.stringify({
        id: "zig-project",
        stage: "unchanged",
        i,
        ms: fresh.ms,
        stable,
        launch: launch.ms,
      }),
    );
  }
  writeFileSync(join(cwd, "demo.zig"), source.replace("ABC", "ACC"));
  const edit = run(cmd);
  run([binary], 67);
  console.log(
    JSON.stringify({ id: "zig-project", stage: "edit", ms: edit.ms, retained: disk() - base }),
  );
  for (const [id, ext, cmd] of [
    [
      "zig",
      "zig",
      [zig, "build-exe", "demo.zig", "-O", "ReleaseSmall", "-fstrip", "-femit-bin=small"],
    ],
    ["c", "c", ["clang", "-std=c17", "-Oz", "demo.c", "-o", "small"]],
    ["cpp", "cpp", ["clang++", "-std=c++23", "-Oz", "demo.cpp", "-o", "small"]],
    [
      "rustc",
      "rs",
      [
        "rustc",
        "--edition=2024",
        "-C",
        "opt-level=z",
        "-C",
        "strip=symbols",
        "demo.rs",
        "-o",
        "small",
      ],
    ],
    ["go", "go", ["go", "build", "-ldflags=-s -w", "-o", "small", "demo.go"]],
  ] as const) {
    const small = join(cwd, "small");
    rmSync(small, { force: true });
    copyFileSync(join(import.meta.dir, "../demo." + ext), join(cwd, "demo." + ext));
    run([...cmd]);
    run([small], 66);
    console.log(JSON.stringify({ id, stage: "size", bytes: statSync(small).size }));
  }
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
