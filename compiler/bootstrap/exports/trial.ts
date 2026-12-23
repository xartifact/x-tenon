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
fn exported(src: read Bytes, at: U64) -> Bool { BODY }
Return ONLY JSON {"body":"Tenon statements"}. No prose, tools, new helpers or I/O. String literals allowed only via val keyword = "pub" etc. Use default read.
at points at pub or fn starting a validated function declaration: [pub] fn name [<T: Bound>] (params) ... . Parameter syntax is name: [read|edit|take] Type. Whitespace and // comments possible between any tokens. Return true exactly when public, non-generic, and first parameter named self with explicit read, edit or take mode. Scalar self: U64 and self: Bool are passed by value and do not count. Later parameters never count. Never inspect body or subsequent declarations.
Available functions only:
header.next(src, i) -> U64 byte start of next token after current token, skipping trivia
header.matches(src, i, keyword) -> Bool exact token equality at i with keyword (read Bytes)
Native subset supports val, var, assignment, if/else, return, true, false, == !=. No compound conditions, standalone parenthesized expressions, break, continue or recursion. Token positions are byte offsets.`;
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
