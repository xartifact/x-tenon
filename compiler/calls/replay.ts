import { replayPrompt } from "../agent/archive";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { prompt, source } from "./trial";
import { repair } from "./repair";
const cli = resolve(Bun.argv[2] ?? "target/debug/tenon");
async function records(file: string) {
  const rows = (await Bun.file(file).text())
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line))
    .sort((a, b) => a.trial - b.trial);
  for (const r of rows) {
    replayPrompt(r.revision);
    assert(
      r.loaded &&
        r.provider === "x-herald" &&
        r.model === "Small" &&
        r.thinking === "high",
    );
  }
  return rows;
}
const rows = await records(Bun.argv[3] ?? "calls/raw.jsonl");
const fixes = await records(Bun.argv[4] ?? "calls/repairs.jsonl");
assert.deepEqual(
  rows.map((r) => r.trial),
  [1, 2, 3],
);
assert.deepEqual(
  fixes.map((r) => r.trial),
  [3],
);
const cwd = mkdtempSync(join(tmpdir(), "tenon-calls-"));
const tokens = (s: string) => s.match(/"[^"]*"|\w+|->|\S/g);
try {
  writeFileSync(join(cwd, "lib"), source("buffer"));
  for (const r of rows) {
    assert.equal(r.prompt, replayPrompt(r.revision, prompt));
    const fix = fixes.find((f) => f.trial === r.trial);
    if (fix) {
      assert.throws(() => JSON.parse(r.answer), SyntaxError);
      assert.equal(fix.question, replayPrompt(fix.revision, repair(r.answer, fix.diagnostic)));
      assert.deepEqual(
        JSON.parse(r.answer.replace(/^```json\n|\n```$/g, "")),
        JSON.parse(fix.answer),
      );
    }
    const answer = JSON.parse((fix ?? r).answer);
    assert.deepEqual(Object.keys(answer).sort(), ["reader", "worker"]);
    for (const name of ["reader", "worker"])
      assert.deepEqual(tokens(answer[name]), tokens(source(name)));
    writeFileSync(join(cwd, "work"), answer.worker);
    const results = [];
    for (const [input, second] of [
      ["B", false],
      ["B", true],
      ["F", true],
    ] as const) {
      const reader = answer.reader
        .replace('"B"', JSON.stringify(input))
        .replace("false", String(second));
      writeFileSync(join(cwd, "main"), reader);
      const p = Bun.spawnSync(
        [
          cli,
          "build",
          "main",
          "lib",
          "work",
          "--entry",
          "reader.start",
          "-o",
          "demo",
          "--trace-cleanup",
        ],
        { cwd },
      );
      assert.equal(p.exitCode, 0, p.stdout.toString());
      const run = Bun.spawnSync([join(cwd, "demo")], {
        cwd,
        env: { PATH: "" },
        timeout: 3000,
      });
      const exit = 2 * 65 + (second ? input.charCodeAt(0) : 65);
      assert.equal(run.exitCode, exit);
      assert.equal(run.stdout.length, 0);
      assert.equal(
        run.stderr.toString(),
        "drop scratch\ndrop scratch\nmove output\ndrop payload\ndrop input\n",
      );
      results.push({ input, second, exit });
    }
    console.log(
      JSON.stringify({
        trial: r.trial,
        first: !fix,
        diagnostic: fix?.diagnostic,
        usage: r.usage,
        retry: fix?.usage,
        results,
      }),
    );
  }
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
