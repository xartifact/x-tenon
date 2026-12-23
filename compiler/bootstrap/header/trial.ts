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
fn contains(list: read Bytes, target: read Bytes) -> Bool { BODY }
Return ONLY JSON {"body":"Tenon statements"}. No prose, tools, declarations of helpers, I/O or strings.
Does any whole token in list exactly equal target? target is one nonempty identifier. list is valid UTF-8 and may be empty or contain comments, whitespace, keywords, repeated names and punctuation. Match case exactly. Never compare a prefix or text inside comments.
Available functions only:
len(list) -> U64 byte length
lexer.skip(list, i) -> U64 first byte offset at or after i ignoring whitespace and // comments, or length at EOF. It accepts i == length.
lexer.tokenEnd(list, i) -> U64 exclusive end of a nonempty token starting at i. Only call on nontrivia below length.
slice(list, lo, hi) -> byte view, half-open; equal(a,b) -> Bool exact byte comparison. Both equal parameters are read Bytes.
Use default read. Native subset supports val, var, assignment, if/else, while, return, true, false, + - < == !=. No compound conditions, standalone parenthesized expressions, break, continue, or recursion. Never call tokenEnd at EOF. All loops must advance.`;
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
