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
fn finish(src: read Bytes, stack: edit Bytes, base: U64, out: edit Bytes, cursor: U64) -> U64 { BODY }
Return ONLY JSON {"body":"Tenon statements"}. No prose, tools, new helpers, I/O or string literals.
When an argument expression ends, emit pending operators in postfix order. In the current frame only, the three U32 slots at byte offsets base, base+4, base+8 hold respectively an addition/subtraction, a comparison and an argument mode. A slot is zero if absent, otherwise the operator's source offset PLUS ONE. In that order, for each nonempty slot emit exactly one node with the original token span, then clear that slot. Kind and arity are (5,2), (6,2), (7,1) respectively. All other slots stay unchanged. Begin writing at cursor and return the next output byte offset. Space is guaranteed. Avoid unsigned underflow.
Available helpers:
tree.get(stack, i) -> U64 returns slot value at byte index i
tree.put(edit stack, i, n) writes slot
header.wordEnd(src, tokenStart) -> U64 exclusive end
node(edit out, cursor, kind, arity, start, end) -> U64 returns the next cursor after writing
Native subset supports val, var, assignment, if/else, return, + - < == !=. No compound conditions, standalone parenthesized expressions, break, continue or recursion. Use default read. Exclusive edit forbids reading from the same buffer during the call.`;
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
