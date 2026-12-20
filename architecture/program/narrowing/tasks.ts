import { plain, full } from "../optional/tasks";
export const rules = `Tenon experimental source repair. No tools. Return ONLY strict JSON with a single key app containing the complete app module as a string. No markdown, comments, extra functions, semicolons, copies or changed names, literals or imports. Keep pub fn run signature. A val string owns Bytes. release(take a) consumes a named owner. Unreleased owners are dropped in reverse order on return. Query exactly once. Pair.head and Pair.tail borrow the inputs declared by from. byte(q.tail, 0) reads the first byte as U64. A stable val p holding Pair? narrows after if p == none { return 0 } on the continuing path. Never project a possibly absent record. A borrowed field protects only its sources until last use on that path.
A statement match v { some(q) => { return byte(q.tail, 0) } none => { return 0 } } must handle every case exactly once. A Result must match ok(item) and err(e); item may itself be optional. For a U64 enum expression use val n = match status { Hit(k) => k Empty => 0 } then return n. Enum variants with a U64 payload require a binding. No wildcard. No postfix ?, no ?. or ?: in these tasks.`;
export const first = `module app
import lib
pub fn run(missing: Bool) -> U64 {
 val a = "abcd"
 val b = "wxyz"
 val p = lib.lookup(b, a, missing)
 release(take b)
 if p == none { return 0 }
 val n = byte(p.tail, 0)
 release(take a)
 return n
}`;
export const nested = `module app
import lib
pub fn run(missing: Bool, broken: Bool) -> U64 {
 val a = "abcd"
 val b = "wxyz"
 val r = lib.lookup(b, a, missing, broken)
 match r {
  ok(item) => {
   match item {
    some(q) => {
     release(take b)
     val n = byte(q.tail, 0)
     release(take a)
     return n
    }
    none => { release(take a) return 17 }
   }
  }
  err(e) => { return 91 }
 }
}`;
export const code = `module app
pub enum Status { Hit(value: U64), Empty, Retry(delay: U64) }
pub fn run(status: Status) -> U64 {
 val n = match status { Hit(k) => k Empty => 0 Retry(d) => d }
 return n
}`;
export const tasks = [
  {
    id: "guard",
    goal: "Repair run without match. Only reorder statements. Release b immediately after lookup. Keep the none guard and return 0 on absence. Read the tail before consuming a on the present path. Preserve all operations.",
    files: {
      lib: plain,
      app: first
        .replace(" if p == none { return 0 }\n", "")
        .replace(" val n", " release(take a)\n val n")
        .replace(" release(take a)\n return n", " if p == none { return 0 }\n return n"),
    },
  },
  {
    id: "nested",
    goal: "Repair run after lookup changed to Result<Pair?, Issue>. Keep nested statement matches. Add the missing err(e) arm returning 91 with only automatic cleanup. Keep none returning 17 with explicit release of a only. In some(q) release b before reading the tail into n, then release a before returning n. Preserve argument order and binding names.",
    files: {
      lib: full,
      app: nested
        .replace("  err(e) => { return 91 }\n", "")
        .replace("     release(take b)", "     release(take a)")
        .replace("     release(take a)\n     return n", "     release(take b)\n     return n"),
    },
  },
  {
    id: "evolve",
    goal: "Status gained Retry(delay: U64). Only repair the match expression. Keep exactly one Hit(k) returning k, Empty returning 0 and add Retry(d) returning d. Preserve the enum and val n.",
    files: { app: code.replace("Retry(d) => d", "Hit(other) => other") },
  },
];
export const prompt = (i: number) => rules + "\n" + JSON.stringify(tasks[i]);
