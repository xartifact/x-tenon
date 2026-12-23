import { ask } from "../../../architecture/program/pi/advanced/agent";
import {
  revision,
  skillPath,
} from "../../../architecture/program/frontend/tasks";
import { spec, root } from "../../../architecture/program/conformance/tasks";
import { readFileSync, appendFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
export const prompt = `${spec}
${readFileSync(join(root, "grammar.ebnf"), "utf8")}
Implement this real self-host compiler function in Tenon:
fn overlaps(lo: U64, hi: U64, index: U64) -> Bool { BODY }
Return ONLY JSON {"body":"Tenon statements"}. Encode line breaks once. No tools, helpers, calls or prose.
Test if writing one byte may overlap a view. All known arguments are encoded as actual value + 1. Zero means unknown. If either bound is unknown return true. Known bounds are ordered and define a half-open range [lo,hi); a known empty view never overlaps even if index is unknown. Otherwise unknown index means true and known index must lie inside the view for true.
Native subset supports val, var, assignment, while, if/else, return, == != < + -. No compound conditions, unary negation, standalone parenthesized expressions, break, continue or recursion. Use default read. Always end with return.`;
if (import.meta.main) {
  const path = Bun.argv[2];
  writeFileSync(path, "", { flag: "wx" });
  for (let trial = 1; trial <= 3; trial++) {
    const result = await ask(prompt, skillPath);
    appendFileSync(
      path,
      JSON.stringify({ trial, revision, prompt, ...result }) + "\n",
    );
    console.log(trial, result.usage);
  }
}
