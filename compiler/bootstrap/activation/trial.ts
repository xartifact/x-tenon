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
Implement a function in the real self-host module parser:
fn activated(list: read Bytes, owner: read Bytes, member: read Bytes) -> Bool { BODY }
Return ONLY JSON {"body":"Tenon statements"}. No prose, tools, helpers of your own, I/O or string literals.
Does any complete use declaration in list match BOTH owner and member exactly? owner and member are nonempty identifiers. list is valid UTF-8, empty or zero or more validated declarations of the form use lib.method, with arbitrary whitespace and // comments between tokens. Never match across declarations. The same method from a different owner must not count.
Available functions only:
len(list) -> U64 byte length
lexer.skip(list, i) -> U64 first nontrivia byte at or after i, or length at EOF
next(list, i) -> U64 start of the next token after current token i, skipping trivia, or length at EOF
matches(list, i, target) -> Bool exact equality of current token at i and target (read Bytes).
Use default read. Native subset supports val, var, assignment, if/else, while, return, true, false, + - < == !=. No compound conditions, standalone parenthesized expressions, break, continue or recursion. Token positions are byte offsets. No calls on EOF except lexer.skip. All loops must advance.`;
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
