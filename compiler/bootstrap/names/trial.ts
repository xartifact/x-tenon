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
fn find(text: read Bytes, table: read Bytes, target: read Bytes) -> U64 { BODY }
Return ONLY JSON {"body":"Tenon statements"}. No prose, tools, extra functions, I/O or string literals.
Find the earliest occurrence of target in an immutable search tree of identifier tokens. Return the original byte offset PLUS ONE, or zero on miss. Duplicate names are possible. Entries are ordered by (token bytes lexicographically, original offset ascending). Use one root-to-leaf descent, no linear scan. Empty tree is valid.
Table nodes are four bytes each, root at byte index 0. At byte index i left child is i+i+4 and right is i+i+8. A node exists iff i < len(table). Provided functions:
len(table) -> U64 byte count
offset(table,i) -> U64 starting byte in text of a valid token
lexer.tokenEnd(text,pos) -> U64 exclusive byte end
slice(text,pos,end) -> read view of token bytes
less(a,b) -> Bool strict lexicographic comparison
header.equal(a,b) -> Bool exact byte equality.
Use default read. Native subset supports val, var, assignment, if/else, while, return, true, false, + - < == !=. No compound conditions, standalone parenthesized expressions, break, continue or recursion. Never probe outside the table. All loops must advance.`;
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
