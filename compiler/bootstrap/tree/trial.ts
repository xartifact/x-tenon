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
fn sift(src: read Bytes, data: edit Bytes, start: U64, end: U64) { BODY }
Return ONLY JSON {"body":"Tenon statements"}. No prose, tools, extra functions, I/O or string literals.
Restore a max heap by sifting down from start. The array contains packed 4-byte entries. All positions including start and exclusive end are BYTE indices divisible by 4. Only entries before end belong to the heap, even if the buffer is longer. start can be any existing node. Both child subtrees are already max heaps. Node i has children i+i+4 and i+i+8. Choose the larger existing child and swap only when strictly larger, then continue from that child. Preserve every entry outside this subtree. Avoid unsigned underflow. Never access at or beyond end.
Available helpers only:
earlier(src, data, a, b) -> Bool compares keys of two entries at valid byte indices a,b (true iff key a is smaller). Both buffers passed read-only.
swap(edit data, a, b) swaps two valid entries.
Native subset supports val, var, assignment, if/else, while, + - < == !=, true, false. No compound conditions, standalone parenthesized expressions, break, continue, recursion or bare return. End by falling through. Use a loop with an advancing cursor. Use default read.`;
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
