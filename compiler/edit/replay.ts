import { revision } from "../../architecture/program/frontend/tasks";
import { prompt } from "./trial";
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const cli = resolve(Bun.argv[2] ?? "target/debug/tenon");
const rows = readFileSync(Bun.argv[3] ?? "edit/small.jsonl", "utf8")
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line))
  .sort((a, b) => a.trial - b.trial);
assert.deepEqual(
  rows.map((r) => r.trial),
  [1, 2, 3],
);
const cwd = mkdtempSync(join(tmpdir(), "tenon-edit-"));
const binary = join(cwd, "demo");
const canonical = readFileSync("edit/demo.tenon", "utf8");
const tokens = (s: string) => s.match(/"[^"]*"|\w+|->|\S/g);
function execute(source: string, expected: number) {
  rmSync(binary, { force: true });
  writeFileSync(join(cwd, "packet.tenon"), source);
  const cmd = [cli, "build", "packet.tenon", "--entry", "packet.start", "-o", "demo"];
  const result = Bun.spawnSync(cmd, { cwd });
  assert.equal(result.exitCode, 0, result.stdout.toString());
  const run = Bun.spawnSync([binary], { cwd, env: { PATH: "" } });
  assert.equal(run.exitCode, expected);
  assert.equal(run.stderr.length, 0);
  return run.exitCode;
}
try {
  const early = canonical
    .replace("    setByte(edit data, 4, 0)\n", "")
    .replace("    val n", "    setByte(edit data, 4, 0)\n    val n");
  writeFileSync(join(cwd, "packet.tenon"), early);
  const failed = Bun.spawnSync(
    [cli, "build", "packet.tenon", "--entry", "packet.start", "-o", "demo"],
    { cwd, env: { PATH: "" } },
  );
  assert.equal(failed.exitCode, 1);
  const diag = JSON.parse(failed.stdout.toString()).error;
  assert.equal(diag.code, "conflict");
  assert(!existsSync(binary));
  assert.equal(Buffer.from(early).subarray(diag.span.start, diag.span.end).toString(), "data");
  assert.equal(
    Buffer.from(early).subarray(diag.related.start, diag.related.end).toString(),
    "field",
  );
  console.log(JSON.stringify({ early: diag }));
  for (const row of rows) {
    assert.deepEqual(row.revision, revision);
    assert(
      row.model === "Small" &&
        row.provider === "x-herald" &&
        row.thinking === "high" &&
        row.loaded &&
        row.prompt === prompt,
    );
    const { source } = JSON.parse(row.answer);
    const normalized = source.replace(/(val\s+n\s*=\s*byte\s*\(\s*)read\s+field/, "$1field");
    assert.deepEqual(tokens(normalized), tokens(canonical));
    writeFileSync(join(cwd, "packet.tenon"), source);
    const r = Bun.spawnSync([cli, "check", "packet.tenon"], { cwd, env: { PATH: "" } });
    assert.equal(r.exitCode, 0);
    const ops = JSON.parse(r.stdout.toString()).hir.functions[0].values.map((v: any) => v.op);
    const bindings = Object.fromEntries(ops.map((op: any, i: number) => [op.name, i]));
    assert.deepEqual(
      ops.filter((o: any) => o.kind === "set_byte").map((o: any) => o.root),
      [bindings.data, bindings.data],
    );
    assert.deepEqual(
      ops.filter((o: any) => o.kind === "move").map((o: any) => o.source),
      [bindings.data],
    );
    assert.deepEqual(
      ops.filter((o: any) => o.kind === "release"),
      [{ kind: "release", implicit: false, root: bindings.next }],
    );
    const exits = [
      execute(source, 66),
      execute(source.replace("榫ABC", "榫XYZ"), 89),
      execute(source.replace("榫ABC", "榫@09"), 48),
    ];
    console.log(JSON.stringify({ trial: row.trial, exits, usage: row.usage }));
  }
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
