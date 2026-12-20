import { ask } from "../advanced/agent";
import { tasks, prompt } from "./tasks";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
const out = Bun.argv[2];
if (!out) throw Error("log path");
for (const [i, t] of tasks.entries()) {
  if (
    existsSync(out) &&
    readFileSync(out, "utf8")
      .trim()
      .split("\n")
      .some((s) => JSON.parse(s).id === t.id)
  )
    continue;
  const question = prompt(i, t.body, "");
  const r = await ask(question);
  appendFileSync(out, JSON.stringify({ id: t.id, round: 1, question, ...r }) + "\n");
  console.log(t.id, r.model, r.answer.length);
}
