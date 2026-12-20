import { ask } from "../pi/advanced/agent";
import { tasks } from "./tasks";
import { feedback } from "./feedback";
import { appendFileSync } from "node:fs";
const file = Bun.argv[2];
if (!file) throw Error("provide trial file");
const rows = (await Bun.file(file).text())
  .trim()
  .split("\n")
  .map((s) => JSON.parse(s));
await Promise.all(
  tasks.map(async ({ id }, i) => {
    const history = rows.filter((r) => r.id === id);
    for (let round = history.length + 1; round <= 3; round++) {
      const question = feedback(i, history.at(-1).answer);
      if (!question) break;
      const row = { id, round, question, ...(await ask(question)) };
      appendFileSync(file, JSON.stringify(row) + "\n");
      history.push(row);
      console.log(id, round, row.answer);
    }
  }),
);
