import { feedback } from "./trial";
import { ask } from "../../architecture/program/pi/advanced/agent";
import { revision, skillPath } from "../../architecture/program/frontend/tasks";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const rows = (file: string) =>
  readFileSync(join(import.meta.dir, file), "utf8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
const failures = rows("score.jsonl").filter((r) => !r.passed);
const output = Bun.argv[2];
if (!output) throw Error("supply a new destination");
writeFileSync(output, "", { flag: "wx" });
for (const f of failures) {
  const prompt = feedback(rows("raw.jsonl")[f.trial - 1].answer, f.failures[0]);
  const repair = await ask(prompt, skillPath);
  writeFileSync(
    output,
    JSON.stringify({ trial: f.trial, revision, prompt, ...repair }) + "\n",
    { flag: "a" },
  );
}
