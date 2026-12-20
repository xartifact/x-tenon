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
M3.3 experimental byte access. No tools. Return only a JSON object {"source":"..."} with a complete repaired module. In this exercise setByte(edit owner, index, value) requires a var and writes one byte. The edit remains active during value evaluation. A static non-overlapping read view may still be read. moveBytes(take owner) transfers storage into a new owner without copying. All positions are UTF-8 byte offsets.
Keep all names, operations, expressions, indices and literal contents. Fix the binding mode, access markers and use after transfer. Move the zeroing statement to immediately after the last read of field, before transfer. Keep both reads of field, preserve explicit read, never clone or change the return expression. The first write must read directly from field. The result should be 66.
module packet
pub fn start() -> U64 {
    val data = "榫ABC"
    val tail = slice(data, 3, 6)
    val field = slice(tail, 1, 2)
    setByte(data, 3, byte(read field, 0))
    setByte(edit data, 4, 0)
    val n = byte(field, 0)
    val next = moveBytes(data)
    val result = byte(data, 3) + byte(next, 4)
    release(take next)
    return result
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
