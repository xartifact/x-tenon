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
fn permission(expected: U64, supplied: U64, binding: U64) -> U64 { BODY }
Return ONLY JSON {"body":"Tenon statements"}. Encode line breaks once. No tools, strings, helpers, calls or prose.
Implement the decision function for a byte argument in the self-host compiler. expected 1 read, 2 edit, 3 take. supplied 0 implicit, 1 read, 2 edit, 3 take. Start by validating the mode. If unequal, report 18 unless expected read and supplied implicit. Mode mismatch wins even if binding invalid.
Then check binding category: 0 temporary, 4 immutable owner (including take parameter), 5 borrowed view, 6 read parameter, 7 edit parameter, 14 mutable owner. Read access accepts all these. For edit or take, a temporary reports 2. Edit permits mutable owners and edit parameters only; otherwise report 14. Take permits immutable or mutable owners only; otherwise report 19. Return 0 if permitted.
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
