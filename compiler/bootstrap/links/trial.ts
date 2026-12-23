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
fn find(pack: read Bytes, index: read Bytes, end: U64, owner: U64, target: read Bytes) -> U64 { BODY }
Return ONLY JSON {"body":"Tenon statements"}. Encode line breaks once. No tools, I/O, strings, new helpers or prose.
Find the function declaration in the requested source snapshot. Active records occupy index bytes [1,end), each exactly 13 bytes. At record position p, a U32 owner source offset is stored at p, a U32 absolute function name offset into pack at p+4. Ignore remaining fields. Return the record position p for a matching owner AND exact target name, else 0. Index includes private declarations too. Other owners may declare the same name. Never read inactive bytes, even when empty (end=1).
Available helpers only:
tree.get(index, i) -> U64 reads little-endian U32 at byte i
header.matches(pack, nameOffset, target) -> Bool exact token match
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
