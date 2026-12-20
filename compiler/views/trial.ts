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
M3 compiler acceptance. No tools. Return only strict JSON {"source":"..."} with one complete module. Repair this program after a change from ASCII to UTF-8. Keep the module, signature, names, exact literal, all operations and binding order. Adjust slice bounds so tail denotes ABC, field denotes BC. Read the first byte of field into n. Move the explicit release to the earliest legal point after the final borrow use. Return n unchanged. Do not add calls or bindings.
module packet
pub fn start() -> U64 {
 val data = "榫ABC"
 val tail = slice(data, 1, 4)
 release(take data)
 val field = slice(tail, 1, 3)
 val n = byte(field, 0)
 return n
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
