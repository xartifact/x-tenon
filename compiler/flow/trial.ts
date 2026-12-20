import { ask } from "../../architecture/program/pi/advanced/agent";
import { revision, skillPath } from "../../architecture/program/frontend/tasks";
import { root, spec } from "../../architecture/program/conformance/tasks";
import { readFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
export const prompt =
  spec +
  "\n" +
  readFileSync(join(root, "grammar.ebnf"), "utf8") +
  `
M3.4 compiler task. Return only JSON {"source":"..."} with a complete Tenon module. No tools. This single-file subset supports byte, slice, moveBytes(take owner) returning a new owner of the same storage, release(take owner), comparisons and if blocks. Branch-local owners are cleaned at block exit. An unconsumed owner is automatically dropped in reverse order at return.
Repair the following program by moving existing statements only. Preserve all names, expressions, literals, and both conditions in order. The first if must release input and return 11 without doing other work. Only the second if should move header and read moved into code. After both ifs create suffix and read its first byte into marker. Return the field byte directly. No explicit release except on early exit.
module packet
pub fn start() -> U64 {
    val input = "ABC"
    val header = "xy"
    val field = slice(input, 1, 2)
    val key = byte(input, 0)
    release(take input)
    if key < 65 {
        val suffix = "!"
        return 11
    }
    if key == 65 {
        val moved = moveBytes(take header)
    }
    val code = byte(moved, 0)
    val marker = byte(suffix, 0)
    return byte(field, 0)
}
`;
if (import.meta.main) {
  const path = Bun.argv[2];
  if (!path) throw Error("supply new trial file");
  await Promise.all(
    [1, 2, 3].map(async (trial) => {
      const answer = await ask(prompt, skillPath);
      appendFileSync(path, JSON.stringify({ trial, revision, prompt, ...answer }) + "\n");
      console.log(trial, answer.usage);
    }),
  );
}
