import { ask } from "../../architecture/program/pi/advanced/agent";
import { revision, skillPath } from "../../architecture/program/frontend/tasks";
import { root, spec } from "../../architecture/program/conformance/tasks";
import { readFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
export const prompt =
  spec +
  "\n" +
  readFileSync(join(root, "grammar.ebnf"), "utf8") +
  `
M2 compiler acceptance. No tools. Return exactly one JSON object {"source":"..."} containing a complete single module named limits. Implement exactly four public zero-argument functions returning U64, in order. Use only val, decimal literals, local names, left associative addition/subtraction and return. No calls.
1. safe binds top to the maximum U64 literal, then binds prior to top minus 42 and returns top minus prior.
2. high returns the maximum U64 literal plus 1 minus 1, preserving both operations in that order.
3. low binds unused to zero minus 1 and then returns 42 without reading unused.
4. wide returns the maximum U64 literal minus 1.
Do not simplify, group with parentheses, or alter any requested operations. These are independent native test entries, including intentional runtime failures.`;
if (import.meta.main) {
  const path = Bun.argv[2];
  if (!path) throw Error("supply new trial file");
  await Promise.all(
    [1, 2, 3].map(async (trial) => {
      const answer = await ask(prompt, skillPath);
      appendFileSync(path, JSON.stringify({ trial, revision, prompt, ...answer }) + "\n");
      console.log(trial, answer.usage);
    }),
  );
}
