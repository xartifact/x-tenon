import { ask } from "../pi/advanced/agent";
import { tasks, revision, skillPath } from "./tasks";
import { diagnose, repair } from "./compiler";
import { appendFileSync } from "node:fs";
import { strict as assert } from "node:assert";
const path = Bun.argv[2];
if (!path) throw Error("supply trial file");
const rows = (await Bun.file(path).text())
  .trim()
  .split("\n")
  .map((s) => JSON.parse(s));
for (const [i, t] of tasks.entries()) {
  const history = rows.filter((r) => r.id === t.id);
  assert.deepEqual(history.at(-1).revision, revision);
  while (history.length < 3) {
    const last = history.at(-1),
      error = diagnose(i, last.answer);
    if (!error) break;
    const question = repair(i, last.answer, error);
    const row = {
      id: t.id,
      revision,
      round: history.length + 1,
      question,
      ...(await ask(question, skillPath)),
    };
    appendFileSync(path, JSON.stringify(row) + "\n");
    history.push(row);
    console.log(row.id, row.round, row.answer);
  }
}
