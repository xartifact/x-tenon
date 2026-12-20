import { tasks as original, spec, skillPath, root } from "../conformance/tasks";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
export { skillPath };
const grammar = readFileSync(resolve(root, "grammar.ebnf"), "utf8");
const skill = readFileSync(skillPath, "utf8");
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export const revision = { draft: hash(spec), grammar: hash(grammar), skill: hash(skill) };
export const tasks = [
  ...original,
  {
    id: "project",
    edit: ["lib", "app"],
    goal: "Complete both files using current canonical syntax, no migration warnings. Correct ONLY make's return type and source contract. Keep lookup signature and both guards. On success return a present record constructed by calling make ONCE with inputs reversed. Preserve the supplied app bindings and lookup call. After a successful call immediately consume right. Select the tail with spare as the default for absence. Save its first byte, explicitly consume spare then left, and return the saved byte as a success. Propagate failures. No extra functions or literals.",
    files: {
      lib: `module lib
pub view struct Pair { head: Bytes, tail: Bytes }
pub enum Issue { Bad }
pub fn make(x: read Bytes, y: read Bytes) -> view Pair from (head: y, tail: x) {
 return Pair(slice(x, 0, 2), slice(y, 2, 4))
}
pub fn lookup(left: read Bytes, right: read Bytes, missing: Bool, broken: Bool) -> Result<Pair?, Issue> from (head: right, tail: left) {
 if broken { return err(Issue.Bad) }
 if missing { return ok(none) }
}`,
      app: `module app
import lib
pub fn run(missing: Bool, broken: Bool) -> Result<U64, Issue> {
 val left = "tango"
 val right = "up"
 val spare = "X"
 val p = lib.lookup(left, right, missing, broken)?
}`,
    },
  },
];
export function prompt(i: number, feedback = "") {
  const t = tasks[i];
  return [
    spec,
    grammar,
    "Use the draft and grammar above. No tools. Return ONLY one strict JSON object with complete updated source strings for exactly these keys: " +
      t.edit.join(", ") +
      ". Preserve names, imports, parameters, literals and return types unless explicitly asked to change them. No Markdown or commentary.",
    t.goal,
    JSON.stringify(t.files),
    feedback,
  ].join("\n");
}
