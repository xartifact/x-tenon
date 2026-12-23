import { ask } from "../../architecture/program/pi/advanced/agent";
import { revision, skillPath } from "../../architecture/program/frontend/tasks";
import { spec, root } from "../../architecture/program/conformance/tasks";
import { readFileSync, appendFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const prompt = `${spec}
${readFileSync(join(root, "grammar.ebnf"), "utf8")}
Native scalar loops. No tools. Return ONLY JSON {"body":"Tenon statements"} to fill the body of
fn count(limit: U64, stop: U64) -> U64 { BODY }
For rows 1 through limit inclusive, visit columns 1 through the current row inclusive, in that order. Immediately BEFORE visiting column stop in any row, if that column exists, return the number of cells already visited across all rows. A stop of zero disables the stop. Return the total when done. Use two nested while loops, reset the column counter inside the outer loop, and use early return inside the inner loop. Avoid overflow even when limit is max U64 and stop is small. Available: val, var, assignment, while, if, return, U64 constants 0 and 1, +, -, <, ==. No calls, other functions, semicolons, or comments.`;
if (import.meta.main) {
  const path = Bun.argv[2];
  if (!path) throw Error("expected new output path");
  writeFileSync(path, "", { flag: "wx" });
  for (let trial = 1; trial <= 3; trial++) {
    const r = await ask(prompt, skillPath);
    appendFileSync(
      path,
      JSON.stringify({ trial, revision, prompt, ...r }) + "\n",
    );
    console.log(trial, r.usage);
  }
}
export function feedback(answer: string, failure: unknown) {
  return (
    prompt +
    "\nYour previous response:\n" +
    answer +
    "\nFirst counterexample, native and reference agree:\n" +
    JSON.stringify(failure) +
    "\nRepair your previous solution. Return the same JSON format."
  );
}
