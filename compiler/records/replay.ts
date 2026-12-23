import { replayPrompt } from "../agent/archive";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { checkFiles } from "../../architecture/program/frontend/check";
import { prompt, source } from "./trial";
import { repair, check } from "./repair";
const cli = resolve(Bun.argv[2] ?? "target/debug/tenon");
async function rows(file: string) {
  const data = (await Bun.file(file).text())
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line))
    .sort((a, b) => a.trial - b.trial);
  for (const r of data) {
    replayPrompt(r.revision);
    assert(
      r.loaded &&
        r.provider === "x-herald" &&
        r.model === "Small" &&
        r.thinking === "high",
    );
  }
  return data;
}
const trials = await rows(Bun.argv[3] ?? "records/raw.jsonl");
const fixes = await rows(Bun.argv[4] ?? "records/repairs.jsonl");
assert.deepEqual(
  trials.map((r) => r.trial),
  [1, 2, 3],
);
assert.deepEqual(
  fixes.map((r) => r.trial),
  [2],
);
const tokens = (s: string) => s.match(/"[^"]*"|\w+|->|\S/g);
const cwd = mkdtempSync(join(tmpdir(), "tenon-records-"));
try {
  writeFileSync(join(cwd, "relay"), source("relay"));
  for (const row of trials) {
    assert.equal(row.prompt, replayPrompt(row.revision, prompt));
    const first = check(cli, row.answer);
    const fix = fixes.find((f) => f.trial === row.trial);
    if (fix) {
      assert.equal(first.status, "invalid");
      assert.deepEqual(fix.diagnostic, {
        file: first.file,
        error: first.error,
      });
      assert.equal(fix.question, replayPrompt(fix.revision, repair(row.answer, fix.diagnostic)));
    } else assert.equal(first.status, "ok");
    const answer = JSON.parse((fix ?? row).answer);
    assert.deepEqual(Object.keys(answer).sort(), ["reader", "stream"]);
    for (const key of ["reader", "stream"])
      assert.deepEqual(tokens(answer[key]), tokens(source(key)));
    const expanded = answer.stream.replace("body: y", "body: x | y");
    const invalid = check(cli, JSON.stringify({ ...answer, stream: expanded }));
    assert.equal(invalid.file, "reader");
    assert.equal(invalid.error.code, "conflict");
    const at = invalid.error.span;
    assert.equal(answer.reader.slice(at.start, at.end), "prefix");
    // Reference evaluator requires the record and its forwarding function in one module.
    const merged = (stream: string, reader: string) =>
      checkFiles({
        stream:
          stream +
          "\n" +
          source("relay").slice(source("relay").indexOf("pub fn")),
        reader: reader.replace("import relay", "").replace("relay.", "stream."),
      });
    const rejected = merged(expanded, answer.reader);
    assert.equal(rejected.error?.file, "reader");
    assert.equal(rejected.error?.code, "conflict");
    const results = [];
    for (const input of ["frame", "abcde", "aéxy"]) {
      const reader = answer.reader.replace('frame"', input + '"');
      const ref = merged(answer.stream, reader);
      assert(ref.invoke, JSON.stringify(ref.error));
      const { value, stats } = ref.invoke("reader.start", []);
      const exit = Buffer.from(input)[2];
      assert.equal(value, BigInt(exit));
      assert.deepEqual(stats.events, ["take prefix", "take data"]);
      writeFileSync(join(cwd, "stream"), answer.stream);
      writeFileSync(join(cwd, "reader"), reader);
      const build = Bun.spawnSync(
        [
          cli,
          "build",
          "relay",
          "stream",
          "reader",
          "--entry",
          "reader.start",
          "-o",
          "demo",
          "--trace-cleanup",
        ],
        { cwd },
      );
      assert.equal(build.exitCode, 0, build.stdout.toString());
      const run = Bun.spawnSync([join(cwd, "demo")], {
        cwd,
        env: { PATH: "" },
        timeout: 3000,
      });
      assert.equal(run.exitCode, exit);
      assert.equal(run.stdout.length, 0);
      assert.equal(run.stderr.toString(), stats.events.join("\n") + "\n");
      results.push({ input, exit });
    }
    console.log(
      JSON.stringify({
        trial: row.trial,
        first: first.status,
        usage: row.usage,
        retry: fix?.usage,
        results,
        expanded: invalid.error.code,
      }),
    );
  }
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
