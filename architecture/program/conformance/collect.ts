import { ask } from "../pi/advanced/agent";
import { tasks, prompt, revision, skillPath } from "./tasks";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
const path = Bun.argv[2];
if (!path) throw Error("supply trial file");
const rows = existsSync(path)
  ? readFileSync(path, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((s) => JSON.parse(s))
  : [];
await Promise.all(
  tasks.map(async ({ id }, i) => {
    if (rows.some((r) => r.id === id)) return;
    const question = prompt(i);
    const row = await ask(question, skillPath);
    appendFileSync(path, JSON.stringify({ id, revision, round: 1, question, ...row }) + "\n");
    console.log(id, row.model, row.answer);
  }),
);
