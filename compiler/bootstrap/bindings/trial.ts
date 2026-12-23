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
fn lookup(src: read Bytes, table: read Bytes, top: U64, at: U64) -> U64 { BODY }
Return ONLY JSON {"body":"Tenon statements"}. Encode line breaks once. No tools, I/O, strings, new helpers or prose.
Resolve the identifier token starting at byte offset at in src. Search the active prefix [0,top) of table backwards. top is a BYTE count divisible by 4. Each 4-byte slot is a declaration token start offset in src, or zero for a block marker. Skip markers, continue into outer scopes. Slots beyond top contain stale bindings. Return matching declaration byte offset or 0 if absent. Match whole identifiers, not prefixes. Never subtract from zero. Valid offsets are nonzero.
Available helpers only:
tree.get(table, i) -> U64 reads a little-endian four-byte slot starting at byte i
header.wordEnd(src, start) -> U64 exclusive token end
slice(src, start, end) -> borrowed bytes, use directly in calls
header.matches(src, start, target) -> Bool exact token comparison against target bytes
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
