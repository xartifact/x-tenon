import { replayPrompt } from "../agent/archive";
import { ask } from "../../architecture/program/pi/advanced/agent";
import { revision, skillPath } from "../../architecture/program/frontend/tasks";
import { root, spec } from "../../architecture/program/conformance/tasks";
import { run } from "../../architecture/program/run";
import { readFileSync, writeFileSync, mkdtempSync, rmSync, appendFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const grammar = readFileSync(join(root, "grammar.ebnf"), "utf8");
const prompt =
  spec +
  "\n" +
  grammar +
  `
M1 single-file scalar subset only. No tools. Repair the following Tenon file. Return only the complete source as a JSON object {"source":"..."}, no fences.
Keep all signatures and function order. In score keep the binding names ceiling and debit. Use the maximum U64 literal as ceiling, keep debit unchanged, subtract debit then subtract 2 from ceiling in a single left-associated expression. In ready keep the binding and return it. No other statements, bindings or literals.
module ledger
pub fn score() -> U64 {
 val ceiling = 18446744073709551616
 val debit = 8
 return limit - debit - 2
}
pub fn ready() -> Bool {
 val active = true
 return 1
}
`;
if (Bun.argv[2] === "collect") {
  const path = Bun.argv[3];
  assert(path);
  await Promise.all(
    [1, 2, 3].map(async (trial) => {
      const answer = await ask(prompt, skillPath);
      appendFileSync(path, JSON.stringify({ trial, revision, prompt, ...answer }) + "\n");
      console.log(trial, answer.usage);
    }),
  );
} else {
  const cli = resolve(Bun.argv[2] ?? "target/debug/tenon");
  const rows = readFileSync(Bun.argv[3] ?? "baseline/small.jsonl", "utf8")
    .trim()
    .split("\n")
    .map((s) => JSON.parse(s))
    .sort((a, b) => a.trial - b.trial);
  assert.deepEqual(
    rows.map((r) => r.trial),
    [1, 2, 3],
  );
  const tmp = mkdtempSync(join(tmpdir(), "tenon-m1-"));
  try {
    for (const r of rows) {
      replayPrompt(r.revision);
      assert.equal(r.prompt, replayPrompt(r.revision, prompt));
      assert(r.provider === "x-herald" && r.model === "Small" && r.loaded && r.thinking === "high");
      let passed = false;
      try {
        const { source } = JSON.parse(r.answer);
        const file = join(tmp, "ledger.ten");
        writeFileSync(file, source);
        const p = Bun.spawnSync([cli, "check", file], { env: { PATH: "" }, timeout: 5000 });
        assert.equal(p.exitCode, 0);
        const h = JSON.parse(p.stdout.toString()).hir;
        assert.equal(h.name, "ledger");
        assert.deepEqual(
          h.functions.map((f: any) => [f.name, f.public, f.result]),
          [
            ["score", true, "U64"],
            ["ready", true, "Bool"],
          ],
        );
        const [score, ready] = h.functions;
        assert.deepEqual(
          score.values.map((v: any) => v.op),
          [
            { kind: "integer", decimal: "18446744073709551615" },
            { kind: "bind", name: "ceiling", value: 0 },
            { kind: "integer", decimal: "8" },
            { kind: "bind", name: "debit", value: 2 },
            { kind: "read", binding: 1 },
            { kind: "read", binding: 3 },
            { kind: "subtract", left: 4, right: 5 },
            { kind: "integer", decimal: "2" },
            { kind: "subtract", left: 6, right: 7 },
          ],
        );
        assert.deepEqual(
          ready.values.map((v: any) => v.op),
          [
            { kind: "boolean", value: true },
            { kind: "bind", name: "active", value: 0 },
            { kind: "read", binding: 1 },
          ],
        );
        assert.deepEqual([score.output, ready.output], [8, 2]);
        assert.equal(run({ ledger: source }, "ledger.score").value, "18446744073709551605");
        assert.equal(run({ ledger: source }, "ledger.ready").value, true);
        passed = true;
      } catch (e) {
        console.error(r.trial, String(e).slice(0, 180));
      }
      console.log(JSON.stringify({ trial: r.trial, passed, usage: r.usage }));
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
