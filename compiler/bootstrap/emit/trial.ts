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
fn digit(out: edit Bytes, n: U64, place: U64) -> U64 { BODY }
Return ONLY JSON {"body":"Tenon statements"}. Encode line breaks once. No tools, extra helpers or prose.
Emit exactly one decimal ASCII digit of a fixed-width SSA symbol in the compiler's C backend. n is the remaining value, place a power of ten from 10000 down to 1, n < 10 times place. Write ASCII 48 plus quotient at the cursor, advance cursor by one, return the remainder. No division or multiplication. Available calls tree.get(out, 0) -> U64 reads the cursor, tree.put(edit out, 0, value) writes cursor, setByte(edit out, offset, value) writes byte (last argument must be a single variable or literal). Cursor always in bounds.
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
