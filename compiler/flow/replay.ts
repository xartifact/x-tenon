import { revision } from "../../architecture/program/frontend/tasks";
import { prompt } from "./trial";
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const cli = resolve(Bun.argv[2] ?? "target/debug/tenon");
const rows = readFileSync(Bun.argv[3] ?? "flow/small.jsonl", "utf8")
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line))
  .sort((a, b) => a.trial - b.trial);
assert.deepEqual(
  rows.map((r) => r.trial),
  [1, 2, 3],
);
const cwd = mkdtempSync(join(tmpdir(), "tenon-flow-"));
const binary = join(cwd, "demo");
const canonical = readFileSync("flow/demo.tenon", "utf8");
const tokens = (s: string) => s.match(/"[^"]*"|\w+|->|==|\S/g);
const cmd = [cli, "build", "packet.tenon", "--entry", "packet.start", "-o", "demo"];
function execute(source: string, input: string, trace: boolean) {
  rmSync(binary, { force: true });
  const bytes = Buffer.from(input);
  const early = bytes[0] < 65;
  const moved = bytes[0] === 65;
  const expected = early ? 11 : bytes[1];
  const events = early
    ? ["take input", "drop header"]
    : moved
      ? ["move header", "drop moved", "drop suffix", "drop input"]
      : ["drop suffix", "drop header", "drop input"];
  writeFileSync(join(cwd, "packet.tenon"), source.replace('"ABC"', JSON.stringify(input)));
  const result = Bun.spawnSync(trace ? [...cmd, "--trace-cleanup"] : cmd, { cwd });
  assert.equal(result.exitCode, 0, result.stdout.toString());
  const r = Bun.spawnSync([binary], { cwd, env: { PATH: "" }, timeout: 3000 });
  assert.equal(r.exitCode, expected);
  assert.equal(r.stdout.length, 0);
  assert.equal(r.stderr.toString(), trace ? events.join("\n") + "\n" : "");
  return { input, exit: r.exitCode, events: trace ? events : [] };
}
try {
  const bad = canonical.replace("        return 11", "        val skipped = 11");
  writeFileSync(join(cwd, "packet.tenon"), bad);
  const invalid = Bun.spawnSync(cmd, { cwd, env: { PATH: "" } });
  assert.equal(invalid.exitCode, 1);
  const error = JSON.parse(invalid.stdout.toString()).error;
  assert.equal(error.code, "conflict");
  assert(!existsSync(binary));
  assert.equal(bad.slice(error.span.start, error.span.end), "input");
  assert.equal(bad.slice(error.related.start, error.related.end), "field");
  console.log(JSON.stringify({ error }));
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
    assert.deepEqual(tokens(source), tokens(canonical));
    const outputs = ["@BC", "ABC", "BXZ"].flatMap((input) => [
      execute(source, input, true),
      execute(source, input, false),
    ]);
    console.log(JSON.stringify({ trial: row.trial, outputs, usage: row.usage }));
  }
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
