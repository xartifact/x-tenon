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
M4.2. No tools. Return strict JSON {"worker":"...","reader":"..."} with two complete files. Repair this migration to immutable buffer APIs. Preserve declaration names, signatures, literals, control flow and all statement counts. Use implicit read. Only change binding mutability, call argument lists and the final return expression in start. No copies or additional statements. Each step must snapshot scratch's original byte into prior, optionally overwrite scratch with src's first byte when change is true, always copy scratch's current first byte into dst via put, and return prior. start must call step twice with input as source and output as destination (first true then false). Return a + b + the result of handing output to finish. Never release a transferred buffer. The two invocations must not depend on the previous call's local storage.
${source("buffer")}
${source("worker").replace("var scratch", "val scratch").replace("edit scratch, buffer.head(src)", "scratch, buffer.head(dst)").replace("edit dst, buffer.head(scratch)", "dst, buffer.head(src)")}
${source("reader").replace("var output", "val output").replace("input, edit output, true", "output, edit output, true").replace("input, edit output, false", "input, output, false").replace("take output", "output")}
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
