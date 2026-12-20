import { ask } from "../pi/advanced/agent";
import { tasks, prompt } from "./tasks";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
const path = Bun.argv[2];
if (!path) throw Error("supply a fresh file path");
const done = existsSync(path)
  ? readFileSync(path, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((s) => JSON.parse(s).id)
  : [];
await Promise.all(
  tasks.map(async ({ id }, i) => {
    if (done.includes(id)) return;
    const question = prompt(i);
    const row = await ask(question);
    appendFileSync(path, JSON.stringify({ id, question, ...row }) + "\n");
    console.log(id, row.model, row.answer);
  }),
);
