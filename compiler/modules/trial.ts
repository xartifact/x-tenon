import { ask } from "../../architecture/program/pi/advanced/agent";
import { revision, skillPath } from "../../architecture/program/frontend/tasks";
import { root, spec } from "../../architecture/program/conformance/tasks";
import { readFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
export const source = (name: string) =>
  readFileSync(join(import.meta.dir, name + ".tenon"), "utf8");
export const prompt =
  spec +
  "\n" +
  readFileSync(join(root, "grammar.ebnf"), "utf8") +
  `
M4.1. No tools. Return strict JSON {"packet":"...","reader":"..."} containing two complete Tenon files. A refactor moved the sole Issue declaration to immutable faults. Restore cross-module visibility and error propagation. Only edit import lists, the visibility of lookup, and the expression initializing item. Keep all other tokens, call lookup exactly once, propagate failures, keep the existing lazy fallback and cleanup order. No use directives or new declarations.
${source("faults")}
${source("packet").replace("import faults", "").replace("pub fn", "fn")}
${source("reader").replace("import faults", "").replace("packet.lookup()?", "lookup()")}
`;
if (import.meta.main) {
  const path = Bun.argv[2];
  if (!path) throw Error("supply new trial file");
  await Promise.all(
    [1, 2, 3].map(async (trial) => {
      const answer = await ask(prompt, skillPath);
      appendFileSync(
        path,
        JSON.stringify({ trial, revision, prompt, ...answer }) + "\n",
      );
      console.log(trial, answer.usage);
    }),
  );
}
