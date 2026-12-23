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
fn store(src: read Bytes, at: U64, stack: edit Bytes, out: edit Bytes, cursor: U64) -> U64 { BODY }
Return ONLY JSON {"body":"Tenon statements"}. No prose, tools, I/O or new helpers. String literals only via val keyword = "edit" etc.
Parse setByte(edit dst, index, value) starting at the setByte token at byte offset at. Skip trivia using header.next. Require opening parenthesis, edit, lowercase destination identifier, comma, full index expression, comma, just ONE atom for value, closing parenthesis. On success emit a statement node of kind 18 for the destination BEFORE both expressions; return final output cursor and store the next source token offset at out byte index 1. At the first grammar error return expr.rejected(edit out, offendingTokenStart, 1). Propagate expression failure immediately without overwriting it.
Available helpers:
header.next(src, i) -> U64 next token position, stays at EOF
header.matches(src, i, keyword) -> Bool exact match (false at EOF)
header.identifier(src, i) -> Bool
mark(src, edit out, cursor, 18, dstPosition) -> U64 next output cursor
expr.append(src, start, edit stack, edit out, cursor, atomOnly) -> U64 next output cursor, returns 5 on failure (already recorded); on success tree.get(out, 1) is next token offset
tree.get(out, 1) -> U64
tree.put(edit out, 1, position)
expr.rejected(edit out, position, 1) -> U64
Native subset supports val, var, assignment, if/else, return, true, false, == !=. No compound conditions, unary negation, standalone parenthesized expressions, break, continue or recursion. Use default read. Exclusive edit forbids reading the same buffer within the call.`;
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
