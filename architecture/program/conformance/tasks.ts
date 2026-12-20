import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
export const root = resolve(import.meta.dir, "../../..");
export const skillPath = resolve(root, ".pi/skills/tenon/SKILL.md");
export const spec = readFileSync(resolve(root, "SPEC.md"), "utf8");
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export const revision = { draft: hash(spec), skill: hash(readFileSync(skillPath, "utf8")) };
export const tasks = [
  {
    id: "submit",
    edit: ["app"],
    goal: "Implement submit from scratch. Construct one local Gauge from n. Use both dot methods to increment it by 3, then obtain its score. Validate that score exactly once via lib.verify and propagate a failed validation. On success archive the existing ticket exactly once with the validated score and return the resulting number as success. Keep the provided ticket literal.",
    files: {
      lib: `module lib
pub struct Gauge { count: U64 }
pub fn advance(self: edit Gauge, delta: U64) { self.count = self.count + delta }
pub fn score(self: read Gauge) -> U64 { return self.count }
pub enum Issue { Invalid }
pub fn verify(n: U64) -> Result<U64, Issue> {
 if n == 3 { return err(Issue.Invalid) }
 return ok(n + 1)
}
pub fn archive(ticket: take String, score: U64) -> U64 { return score + 9 }`,
      app: `module app
import lib
use lib.advance
use lib.score
pub fn submit(n: U64) -> Result<U64, Issue> {
 val ticket = "admit"
}`,
    },
  },
  {
    id: "route",
    edit: ["lib", "app"],
    goal: "Repair both modules. Keep the lookup parameter order, guards and field order. Eliminate the local tmp. The head must be y[0,2) and the tail x[1,4). Preserve the call arguments and literals. In run consume spare immediately after the lookup succeeds, select the tail with fallback to backup[2,4) only on absence, read byte index 1 of the selection, then consume backup followed by source and return the saved byte as success. Keep explicit source releases and propagate errors.",
    files: {
      lib: `module lib
pub view struct Pair { head: Bytes, tail: Bytes }
pub enum Issue { Bad }
pub fn lookup(x: read Bytes, y: read Bytes, missing: Bool, broken: Bool) -> Result<Pair?, Issue> from (head: x, tail: y) {
 if broken { return err(Issue.Bad) }
 if missing { return ok(none) }
 val tmp = "trap"
 return ok(some(Pair(slice(y, 0, 2), slice(tmp, 1, 4))))
}`,
      app: `module app
import lib
pub fn run(missing: Bool, broken: Bool) -> Result<U64, Issue> {
 val source = "delta"
 val spare = "xy"
 val backup = "PLAY"
 val p = lib.lookup(source, spare, missing, broken)?
 release(take source)
 val chosen = p?.tail ?: slice(backup, 2, 4)
 release(take backup)
 release(take spare)
 return ok(byte(chosen, 1))
}`,
    },
  },
  {
    id: "classify",
    edit: ["app"],
    goal: "Finish run using one outer statement match over r. On error return 81 leaving both owners for automatic cleanup. On success, explicitly consume side before testing the optional payload with an if guard. Return 37 for absence. For a present record read byte index 1 of head, consume data explicitly, then return the saved byte. No duplicate query or new helper functions.",
    files: {
      lib: `module lib
pub view struct Pair { head: Bytes, tail: Bytes }
pub enum Issue { Bad }
pub fn lookup(x: read Bytes, y: read Bytes, missing: Bool, broken: Bool) -> Result<Pair?, Issue> from (head: y, tail: x) {
 if broken { return err(Issue.Bad) }
 if missing { return ok(none) }
 return ok(some(Pair(slice(y, 1, 4), slice(x, 0, 2))))
}`,
      app: `module app
import lib
pub fn run(missing: Bool, broken: Bool) -> U64 {
 val data = "north"
 val side = "XZ"
 val r = lib.lookup(side, data, missing, broken)
}`,
    },
  },
];
export function prompt(i: number, feedback = "", document = spec) {
  const t = tasks[i];
  return [
    document,
    "Use the draft above and the supplied modules. No tools. Return ONLY one strict JSON object with complete updated source strings for exactly these keys: " +
      t.edit.join(", ") +
      ". Keep all module names, imports, function names, parameter lists and return types. No markdown or commentary.",
    t.goal,
    JSON.stringify(t.files),
    feedback,
  ].join("\n");
}
