import { ask } from "../advanced/agent";
import { strict as assert } from "node:assert";
import { appendFileSync } from "node:fs";
import { prompt, tasks } from "./tasks";
import { evaluate } from "./grade";
const path = Bun.argv[2] ?? "pi/chains/results.jsonl";
const logs = (await Bun.file(path).text())
  .trim()
  .split("\n")
  .map((s) => JSON.parse(s));
const used = new Set();
for (const [i, t] of tasks.entries()) {
  let body = t.body,
    feedback = "";
  for (let round = 1; round <= 3; round++) {
    if (!logs.some((x) => x.id === t.id) && Bun.argv[3] === "--repair") break;
    const question = prompt(i, body, feedback);
    let row = logs.find((x) => x.id === t.id && x.round === round);
    if (!row && round > 1 && Bun.argv[3] === "--repair") {
      const r = await ask(question);
      row = { id: t.id, round, question, ...r };
      appendFileSync(path, JSON.stringify(row) + "\n");
      logs.push(row);
    }
    assert(
      row &&
        row.loaded &&
        row.provider === "x-herald" &&
        row.model === "Small" &&
        row.thinking === "high",
    );
    assert.equal(row.question, question);
    used.add(row);
    const { body: next, ...score } = evaluate(i, row.answer);
    console.log(JSON.stringify({ id: t.id, round, ...score, usage: row.usage }));
    if (!score.error) break;
    body = next;
    feedback = "Checker rejected this revision. Repair it. " + JSON.stringify(score.error);
  }
}
assert.equal(used.size, logs.length);
