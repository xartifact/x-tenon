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
M4.4. No tools. Strict JSON only {"reader":"..."} with only the complete reader module. Repair reader after stream added Offline and its success became optional. Keep inspect signature and imports. Bind data, prefix, r in that order. Call decode once. Use a statement match on r with err(e) first and ok(item) second. In err use a nested statement match on e, returning 91 for Malformed and 92 for Offline, no explicit cleanup. In ok release prefix immediately, return 37 if item == none, destructure only body, bind raw to its second byte, release data then return scale.encode(raw). Do not add declarations or statements beyond these. Preserve all existing variable names.
Immutable stream:
${source("stream")}
Immutable scale:
${source("scale")}
Broken reader:
${source("reader").replace("return 91", "match e { Malformed => { return 91 } }").replace("   if item == none { return 37 }\n", "").replace("release(take prefix)", "release(take data)")}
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
