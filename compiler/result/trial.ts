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
M3.5 compiler task. No tools. Return only strict JSON {"source":"..."} for the whole module. Repair this file without changing the declaration signatures, names, literals or condition order. Use no additional bindings, functions, calls or branches. lookup returns Issue.Bad for key below 65, absence at 90 and the second byte otherwise. It cleans input implicitly on all exits. In start keep both owners live until the query. Bind item from a single query with postfix propagation. On failure both caller resources must be automatically cleaned. On success release header immediately, then bind n using lazy fallback to the first byte of backup on absence. Consume backup and return the successful number.
module packet
pub enum Issue { Bad, Offline }
fn lookup() -> Result<U64?, Issue> {
    val input = "ABC"
    val key = byte(input, 0)
    if key < 65 { return ok(none) }
    if key == 90 { return ok(none) }
    return ok(byte(input, 1))
}
pub fn start() -> Result<U64, Issue> {
    val header = "xy"
    val backup = "K"
    val item = lookup()
    release(take backup)
    val n = byte(backup, 0)
    release(take header)
    return ok(n)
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
