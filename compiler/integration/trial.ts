import { ask } from "../../architecture/program/pi/advanced/agent";
import { revision, skillPath } from "../../architecture/program/frontend/tasks";
import { root, spec } from "../../architecture/program/conformance/tasks";
import { readFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
export const source=(name:string)=>readFileSync(join(import.meta.dir,"tenon",name+".tenon"),"utf8").trim();
export const reader=source("reader").split("pub fn start")[0].trim();
export const widened=source("stream").replace("body: y","body: x | y");
export const prompt=spec+"\n"+readFileSync(join(root,"grammar.ebnf"),"utf8")+`
M4.6. No tools. Return strict JSON only {"reader":"...","scale":"..."} with exactly two complete modules and no Markdown. Perform a cross-file migration. stream is immutable and has already widened body origins. Preserve all existing names, signatures, call counts, bindings and statement order except for the specified changes. Move readRank and encode from scale into reader after inspect, unchanged including visibility, generic constraint, implicit read and edit dot call. Keep trait, struct, impl and advance in scale. Make advance public and activate it in reader via use. Call encode locally. In inspect move the prefix release immediately after the byte read, before releasing data. On absence, both buffers should clean up implicitly. Replace the err body with a nested statement match over e, returning 91 for Malformed and 92 for Offline in that order. Keep the existing ok arm's remaining statements unchanged. No additional declarations, copies or allocations.
Immutable stream:
${widened}
Original scale:
${source("scale")}
Original reader:
${reader}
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
