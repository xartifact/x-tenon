import { ask } from "../../../architecture/program/pi/advanced/agent";
import {
  revision,
  skillPath,
} from "../../../architecture/program/frontend/tasks";
import { spec, root } from "../../../architecture/program/conformance/tasks";
import { readFileSync, appendFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const grammar = readFileSync(join(root, "grammar.ebnf"), "utf8");
export function prompt(full: boolean) {
  const rules = full
    ? grammar.replace(
        'comparison = "==" | "!=" | "<" ;',
        'comparison = "==" | "!=" | "<" | ">" | "<=" | ">=" ;',
      )
    : grammar;
  if (full && rules === grammar) throw Error("grammar changed");
  return `${spec}
${rules}
Use the comparison production printed above for this compiler experiment. Implement the body of:
fn latest(lo: U64, hi: U64, budget: U64) -> U64 { BODY }
Return ONLY JSON {"body":"Tenon statements"}. Encode line breaks once. No tools, strings, helper functions or prose.
Search the closed interval from lo through hi for the largest byte offset that fits within budget (equality is allowed) AND is accepted by eligible(offset). Return it, or 255 if no offset qualifies. All three inputs are in 0..12. Empty intervals are possible. eligible is effectful. Call it once per affordable candidate, strictly descending from the largest affordable offset, stopping at the first success. Never call on an unaffordable offset. Avoid unsigned underflow at zero.
Native subset supports U64, Bool, val, var, assignment, while, if/else, return, comparisons from the grammar, + and -. Only eligible(U64) -> Bool may be called. No compound conditions, standalone parenthesized expressions, unary negation, break, continue or recursion. Always end with return.`;
}
if (import.meta.main) {
  const path = join(import.meta.dir, "raw.jsonl");
  writeFileSync(path, "", { flag: "wx" });
  for (let trial = 1; trial <= 3; trial++)
    for (const full of trial === 2 ? [true, false] : [false, true]) {
      const question = prompt(full);
      const result = await ask(question, skillPath);
      appendFileSync(
        path,
        JSON.stringify({ trial, full, revision, prompt: question, ...result }) +
          "\n",
      );
      console.log(trial, full, result.usage);
    }
}
