import { ask } from "../../architecture/program/pi/advanced/agent";
import { revision, skillPath } from "../../architecture/program/frontend/tasks";
import { spec, root } from "../../architecture/program/conformance/tasks";
import { readFileSync, appendFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
export const prompt = `${spec}
${readFileSync(join(root, "grammar.ebnf"), "utf8")}
Implement the real self-host lexer function fn skip(src: read Bytes, start: U64) -> U64 { BODY }.
Return ONLY JSON {"body":"Tenon statements"}. No tools, helpers of your own, I/O, or mutations of src.
Input valid UTF-8. start is a scalar boundary in [0,len(src)]. From there skip any number of whitespace scalars and // line comments (through LF or EOF). Return the first non-skipped byte offset, or len(src). A lone slash or slash before anything but slash starts a token. CR alone does not end a comment.
Provided functions: len(src) -> U64 byte length, byte(src,i) -> U64 (i must be a single identifier or numeric literal, strictly below length), space(src,i) -> Bool tests whitespace at a valid non-EOF scalar boundary, width(b: U64) -> U64 counts bytes from a scalar's leading byte. No other helpers. Use default read. Native subset allows val/var, reassignment, if/else, while, return, + - < == != and boolean literals. No compound conditions, parenthesized expressions, break or continue. No string literals. Do not access bytes past EOF or on the wrong boundary.`;
export const indexPrompt = prompt.replace(
  "i must be a single identifier or numeric literal",
  "i may be any U64 expression",
);
if (import.meta.main) {
  const question = Bun.argv[3] === "--index" ? indexPrompt : prompt;
  const path = Bun.argv[2];
  writeFileSync(path, "", { flag: "wx" });
  for (let trial = 1; trial <= 3; trial++) {
    const r = await ask(question, skillPath);
    appendFileSync(
      path,
      JSON.stringify({ trial, revision, prompt: question, ...r }) + "\n",
    );
    console.log(trial, r.usage);
  }
}
