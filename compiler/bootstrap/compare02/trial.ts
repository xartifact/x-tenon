import { ask } from "../../../architecture/program/pi/advanced/agent";
import {
  revision,
  skillPath,
} from "../../../architecture/program/frontend/tasks";
import { spec, root } from "../../../architecture/program/conformance/tasks";
import { readFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
const grammar = readFileSync(join(root, "grammar.ebnf"), "utf8");
export const fullGrammar = grammar.replace(
  'comparison = "==" | "!=" | "<" ;',
  'comparison = "==" | "!=" | "<" | ">" | "<=" | ">=" ;',
);
if (fullGrammar === grammar) throw Error("review grammar migration");
const tasks = [
  "Return 1 when a write starting at a of length b fits a buffer of length c, otherwise 0. An empty write fits at the end but never beyond. Inputs are arbitrary U64, never overflow or underflow.",
  "Return the middle value after sorting a, b and c, including duplicates. Do not use arithmetic. Inputs are arbitrary U64.",
];
export function prompt(task: number, full: boolean) {
  return (
    spec +
    "\n" +
    (full ? fullGrammar : grammar) +
    "\nUse exactly the comparison production above. Ordering requires two U64. No chained comparisons. Implement fn solve(a: U64, b: U64, c: U64) -> U64 { BODY }\n" +
    tasks[task] +
    '\nNative subset: if/else, val, var, assignment, +, -, return. No compound conditions, parenthesized expressions, unary negation, calls, other functions or tools. Return ONLY JSON {"body":"Tenon statements"}.'
  );
}
export const hashes = {
  ...revision,
  candidate: createHash("sha256").update(fullGrammar).digest("hex"),
};
if (import.meta.main) {
  const file = join(import.meta.dir, "raw.jsonl");
  const rows = (await Bun.file(file).exists())
    ? (await Bun.file(file).text())
        .trim()
        .split("\n")
        .map((s) => JSON.parse(s))
    : [];
  for (let trial = 1; trial <= 3; trial++)
    for (const task of [0, 1])
      for (const full of (trial + task) % 2 ? [false, true] : [true, false]) {
        if (
          rows.some(
            (r) => r.task === task && r.full === full && r.trial === trial,
          )
        )
          continue;
        const question = prompt(task, full);
        const reply = await ask(question, skillPath);
        appendFileSync(
          file,
          JSON.stringify({
            trial,
            task,
            full,
            hashes,
            prompt: question,
            ...reply,
          }) + "\n",
        );
        console.log(trial, task, full);
      }
}
