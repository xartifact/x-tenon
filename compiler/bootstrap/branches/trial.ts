import { ask } from "../../../architecture/program/pi/advanced/agent";
import {
  revision,
  skillPath,
} from "../../../architecture/program/frontend/tasks";
import { spec, root } from "../../../architecture/program/conformance/tasks";
import { readFileSync, appendFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
export const prompt = `${spec}
${readFileSync(join(root, "grammar.ebnf"), "utf8")}
Implement this real self-host compiler function in Tenon:
fn loopIssue(kind: U64, outside: Bool, repeats: Bool, borrowed: Bool) -> U64 { BODY }
Return ONLY JSON {"body":"Tenon statements"}. Encode line breaks once. No tools, strings, helpers, calls or prose.
Implement the loop back-edge decision in the self-host compiler. kind 1 records a move/release, 2 an edit, 3 a view declaration, 0 an inactive event. outside says the affected root existed before entering this loop. repeats says the body has a live path back to the loop header. borrowed says a view of the same root was in scope at the loop header.
Return diagnostic 22 if a move of an outside root could reach the next iteration, regardless of borrowed. Return diagnostic 2 for an edit of an outside root with a pre-existing view if the loop can repeat. Return 0 in all other cases, including non-repeating paths and local roots.
Native subset supports val, var, assignment, while, if/else, return, == != < + -. No compound conditions, unary negation, standalone parenthesized expressions, break, continue or recursion. Use default read. Always end with return.`;
if (import.meta.main) {
  const path = Bun.argv[2];
  writeFileSync(path, "", { flag: "wx" });
  for (let trial = 1; trial <= 3; trial++) {
    const result = await ask(prompt, skillPath);
    appendFileSync(
      path,
      JSON.stringify({ trial, revision, prompt, ...result }) + "\n",
    );
    console.log(trial, result.usage);
  }
}
