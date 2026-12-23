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
fn binary(kind: U64, left: U64, right: U64, equality: Bool) -> U64 { BODY }
Return ONLY JSON {"body":"Tenon statements"}. Encode line breaks once. No tools, I/O, strings, calls, helpers or prose.
Type-check a binary operator in a postfix expression. Type tags: 1 U64, 2 Bool, 3 Unit, 4 byte storage. Return inferred tag 1 or 2 on success. Errors are codes 5 (point to left operand), 6 (point to right operand), 7 (point to operator).
kind 5 means arithmetic: both operands must be U64; blame left first, otherwise right. Result U64. Ignore equality here.
kind 6 means comparison: U64 is always allowed on the left. Bool on the left is allowed only if equality is true. Any invalid left type for this operator blames the OPERATOR even if the right is invalid too. Once left is legal, right must equal left or blame right. Result Bool. No other kinds occur.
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
