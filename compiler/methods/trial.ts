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
M4.5. No tools. Strict JSON only {"model":"...","client":"..."} with two complete Tenon modules. Fix this migration. inc and peek are immutable. Preserve all imports, both use declarations, signatures, names, literals, statement order and counts. No new declarations. Bind rank to points, use only the trait requirement through implicit read in the generic body. In client update s in place via inc despite the conflicting extension, then return its new rank using model.readRank with implicit read. Only change the impl provider, generic return expression, mutability of s and the two call expressions in start.
${source("inc")}
${source("peek")}
${source("model").replace("rank = points", "rank = id").replace("item.rank()", "item.points")}
${source("client").replace("var s", "val s").replace("inc.advance(edit s, 5)", "edit s.advance(5)").replace("readRank(s)", "readRank(take s)")}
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
