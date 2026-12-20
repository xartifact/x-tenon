import { tasks, prompt, initial } from "./tasks";
import { ask } from "../pi/advanced/agent";
import { existsSync, appendFileSync, readFileSync } from "node:fs";
const path = Bun.argv[2];
if (!path) throw Error("supply output path");
for (const [i, t] of tasks.entries()) {
  if (
    existsSync(path) &&
    readFileSync(path, "utf8")
      .split("\n")
      .filter(Boolean)
      .some((s) => JSON.parse(s).id === t.id)
  )
    continue;
  const question = prompt(i, t.files, initial(i));
  const row = await ask(question);
  appendFileSync(path, JSON.stringify({ id: t.id, question, round: 1, ...row }) + "\n");
  console.log(t.id, row.model, row.answer.length);
}
