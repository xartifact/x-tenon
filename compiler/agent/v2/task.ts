import { ask } from "../../../architecture/program/pi/advanced/agent";
import {
  revision,
  skillPath,
} from "../../../architecture/program/frontend/tasks";
import { collectFacts, buildPrompt } from "../trial";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
export const files = ["reader", "stream", "scale"].map(
  (n) => "compiler/integration/tenon/" + n + ".tenon",
);
export const sources = files.map((f) =>
  readFileSync(resolve(import.meta.dir, "../../..", f.replace(/\.tenon$/, ".ten")), "utf8"),
);
export function prompt(facts: ReturnType<typeof collectFacts>) {
  return buildPrompt(facts)
    .replace("M5.5.", "M8.51.")
    .replace(
      "Judgment rules:",
      `- "candidate": one of "ok", "invalid", "unknown", meaning check status of the matching candidate
- "move": {"line": integer, "after": integer}. Repair the matching candidate by moving ONE entire statement of reader after another original line in the same block. Use original 1-based numbers. Preserve all statements and behavior. No other edits.
Contract: apply stages a supported edit on matching snapshot in an isolated directory even when the copy fails checking. This does not approve merging. reject contains only unstaged requests. Use exact reason codes "stale_snapshot" for mismatched snapshot or "unsupported_change" for unsupported edits. Include each snapshot once and each expression once, no extra fields.
Original reader (only stream changes in candidate):
${sources[0]
  .trimEnd()
  .split("\n")
  .map((s, i) => i + 1 + " " + s)
  .join("\n")}
Judgment rules:`,
    );
}
if (import.meta.main) {
  const path = Bun.argv[2];
  if (!path) throw Error("supply a new output file");
  const question = prompt(collectFacts());
  writeFileSync(path, "", { flag: "wx" });
  for (let trial = 1; trial <= 3; trial++) {
    const result = await ask(question, skillPath);
    writeFileSync(
      path,
      JSON.stringify({ trial, revision, prompt: question, ...result }) + "\n",
      { flag: "a" },
    );
    console.log(trial, result.usage);
  }
}
