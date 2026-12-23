import { strict as assert } from "node:assert";
import { replayPrompt } from "../../../compiler/agent/archive";
import { tasks, prompt } from "./tasks";
import { inspect, next } from "./grade";
const path = Bun.argv[2] ?? "frontend/results.jsonl";
const rows = (await Bun.file(path).text())
  .trim()
  .split("\n")
  .map((s) => JSON.parse(s));
let count = 0;
for (const [i, t] of tasks.entries()) {
  const history = rows.filter((r) => r.id === t.id);
  assert(history.length && history.length <= 3);
  let question = prompt(i);
  for (const [j, row] of history.entries()) {
    assert(
      row.provider === "x-herald" && row.model === "Small" && row.thinking === "high" && row.loaded,
    );
    assert(question && row.question === replayPrompt(row.revision, question) && row.round === j + 1);
    assert.deepEqual(row.revision, history[0].revision);
    const score = inspect(i, row.answer);
    console.log(JSON.stringify({ id: t.id, round: j + 1, ...score, usage: row.usage }));
    question = score.error ? next(i, row.answer, score.error) : "";
    count++;
  }
  assert.equal(question, "");
}
assert.equal(count, rows.length);
