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
pub fn start() -> U64 { BODY }
Return ONLY JSON {"body":"Tenon statements"}. No prose, tools, extra functions, comments or string literals.
Build the local import index from a file given by arg(0), with no second argument. Read the file exactly once. Allocate two distinct mutable zeroed byte buffers (one for work and one for output), each exactly as long as the source. Call build once in local mode. On failure return 1 without writing. Otherwise write only the initialized prefix to stdout and return 0, including on empty output. No explicit release needed. Use default read and explicit edit.
Available helpers only:
arg(0) -> path
read(path) -> owned Bytes
len(src) -> U64
zeros(n) -> owned zeroed Bytes (experimental intrinsic)
build(src: read Bytes, data: edit Bytes, out: edit Bytes, local: Bool) -> U64, returns written byte count or 4294967295 on failure
slice(out,lo,hi) -> read view, half-open byte bounds
stdout(view)
Native statements: val, var, if, return. Native expressions: function calls, decimal integers, true, false, ==, !=. Never use a failed count as a slice index.`;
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
