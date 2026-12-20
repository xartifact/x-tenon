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
M4.3. No tools. Strict JSON only, no Markdown. Return {"stream":"...","reader":"..."} with two complete files. Preserve relay, all names, literals, signatures except from clauses, statements and calls. Fix the swapped field origins in decode to the narrowest valid mapping. In reader keep both calls and move releases as early as sound. Pass the complete frame to forward before any release, then release prefix before destructuring. Destructure only body and compute n before releasing data. Use implicit read. No new allocations or copies.
${source("stream").replace("meta: x, body: y", "meta: y, body: x")}
${source("relay")}
${source("reader").replace("    release(take prefix)\n", "").replace("    val item", "    release(take prefix)\n    val item").replace("    release(take data)\n", "").replace("    val n", "    release(take data)\n    val n")}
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
