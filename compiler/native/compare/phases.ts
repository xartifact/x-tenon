import {
  mkdtempSync,
  rmSync,
  copyFileSync,
  writeFileSync,
  readFileSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";
const cli = resolve(Bun.argv[2] ?? "target/debug/tenon");
const cwd = mkdtempSync(join(tmpdir(), "linkbench-"));
const env = {
  ...process.env,
  PATH: cwd + ":" + process.env.PATH,
  GOCACHE: join(cwd, "cache"),
  GOFLAGS: "",
  GOENV: "off",
  GOTOOLCHAIN: "local",
  LOG: join(cwd, "log"),
  BUN: process.execPath,
  BENCH_JS: join(cwd, "measure.js"),
};
function run(cmd: string[], exit = 0) {
  const p = Bun.spawnSync(cmd, { cwd, env });
  assert.equal(p.exitCode, exit, p.stderr.toString());
}
try {
  for (const file of ["demo.go", "demo.rs", "../../baseline/demo.tenon"])
    copyFileSync(join(import.meta.dir, file), join(cwd, file.split("/").pop()!));
  writeFileSync(
    join(cwd, "measure.js"),
    `
import {appendFileSync} from 'node:fs';
const [phase,...cmd]=Bun.argv.slice(2);
const t=performance.now();
const r=Bun.spawnSync(cmd,{stdin:"inherit",stdout:"inherit",stderr:"inherit"});
appendFileSync(process.env.LOG,JSON.stringify({phase,ms:+(performance.now()-t).toFixed(3)})+"\\n");
process.exit(r.exitCode);`,
  );
  writeFileSync(
    join(cwd, "proxy"),
    `#!/bin/bash
case "${"$"}{0##*/}" in
clang)
  case " $* " in
    *" -c "*) exec "$BUN" "$BENCH_JS" object /usr/bin/clang "$@" ;;
    *"main.o "*) exec "$BUN" "$BENCH_JS" link /usr/bin/clang "$@" ;;
    *) exec /usr/bin/clang "$@" ;;
  esac ;;
cc) exec "$BUN" "$BENCH_JS" link /usr/bin/cc "$@" ;;
gotool)
  if [[ "$2" == "-V=full" ]];then exec "$@";fi
  case "$1" in
    */link) exec "$BUN" "$BENCH_JS" link "$@" ;;
    *) exec "$@" ;;
  esac ;;
esac
`,
    { mode: 0o755 },
  );
  for (const tool of ["clang", "cc", "gotool"]) symlinkSync("proxy", join(cwd, tool));
  const plans = [
    ["tenon", cli, "build", "demo.tenon", "--entry", "demo.start", "-o", "demo"],
    ["go", "go", "build", "-toolexec=" + join(cwd, "gotool"), "-o", "demo", "demo.go"],
    [
      "rustc",
      "rustc",
      "--edition=2024",
      "-C",
      "linker=" + join(cwd, "cc"),
      "demo.rs",
      "-o",
      "demo",
    ],
  ];
  for (let i = 0; i < 20; i++) {
    for (let j = 0; j < 3; j++) {
      const [id, ...cmd] = plans[(i + j) % 3];
      writeFileSync(env.LOG, "");
      rmSync(join(cwd, "demo"), { force: true });
      run(cmd);
      run([join(cwd, "demo")], 42);
      const phases = readFileSync(env.LOG, "utf8")
        .trim()
        .split("\n")
        .map((l) => JSON.parse(l));
      assert.equal(phases.filter((p) => p.phase === "link").length, 1);
      console.log(JSON.stringify({ i, id, phases }));
    }
  }
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
