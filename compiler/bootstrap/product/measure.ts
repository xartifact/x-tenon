import {
  mkdtempSync,
  mkdirSync,
  copyFileSync,
  writeFileSync,
  rmSync,
  readdirSync,
  statSync,
  readFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join, dirname } from "node:path";
import assert from "node:assert/strict";
const cli = resolve(Bun.argv[2]);
const root = mkdtempSync(join(tmpdir(), "tenon-53-"));
const cache = join(root, "cache");
const files =
  "lexer header/header names/names tree/tree expr/expr exports/exports blocks/blocks bindings/bindings links/links scalars/scalars emit/emit"
    .split(" ")
    .map((x) => "bootstrap/" + x + ".ten");
function run(cwd: string, ...args: string[]) {
  const result = Bun.spawnSync(args, {
    cwd,
    env:
      args[0] === cli
        ? {
            PATH: "",
            TENON_CACHE: cache,
            TENON_TOOLCHAIN: "fixed-local-1",
            TENON_TRACE: "1",
          }
        : process.env,
  });
  assert.equal(result.exitCode, 0, result.stderr.toString());
  return result.stderr.toString().trim();
}
try {
  const a = join(root, "a"),
    b = join(root, "b");
  mkdirSync(a);
  for (const f of files) {
    mkdirSync(dirname(join(a, f)), { recursive: true });
    copyFileSync(f, join(a, f));
  }
  writeFileSync(join(a, "Tenon.pkg"), ["emit.start", ...files, ""].join("\n"));
  run(a, cli, "lock");
  run(a, "git", "init", "-q");
  run(a, "git", "add", ".");
  run(
    a,
    "git",
    "-c",
    "user.name=experiment",
    "-c",
    "user.email=experiment@localhost",
    "-c",
    "commit.gpgsign=false",
    "-c",
    "core.hooksPath=/dev/null",
    "commit",
    "-qm",
    "fixture",
  );
  run(
    a,
    "git",
    "-c",
    "core.hooksPath=/dev/null",
    "worktree",
    "add",
    "--detach",
    b,
  );
  const rows = [];
  for (let i = 0; i < 5; i++) {
    rmSync(cache, { recursive: true, force: true });
    mkdirSync(cache, { mode: 0o700 });
    const row = [];
    for (const cwd of [a, b]) {
      const t = performance.now();
      const log = run(cwd, cli, "build", "--locked", "-o", "compiler");
      row.push(+(performance.now() - t).toFixed(2));
      const state = cwd === a ? "miss" : "hit";
      assert.equal(log, "tenon: emit " + state + "\ntenon: link " + state);
    }
    assert.deepEqual(
      readFileSync(join(a, "compiler")),
      readFileSync(join(b, "compiler")),
    );
    rows.push(row);
  }
  const sizes = readdirSync(cache).map((x) => [
    x.split("-")[0],
    statSync(join(cache, x)).size,
  ]);
  console.log(
    JSON.stringify(
      {
        platform: process.platform,
        arch: process.arch,
        coldAndRelocatedMs: rows,
        cacheBytes: Object.fromEntries(sizes),
      },
      null,
      2,
    ),
  );
} finally {
  rmSync(root, { recursive: true, force: true });
}
