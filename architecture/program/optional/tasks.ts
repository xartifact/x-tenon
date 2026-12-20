export const rules = `Experimental Tenon source task, no tools. Return only strict JSON mapping requested module names to complete source strings. Preserve names, imports, literals and all operations unless the goal explicitly changes one. No markdown, comments, semicolons, new functions or copies.
Pair is a read-only view struct. Its fields are borrowed Bytes. slice(x, lo, hi) borrows a byte range, byte(x, i) reads a U64. Pair? is Option<Pair>, some(Pair(...)) or none. Result<Pair?, Issue> is ok(some(...)), ok(none) or err(Issue.Bad). The from clause describes the present record fields only. val p = lib.lookup(...)? propagates Err immediately to the caller of a Result function and unwraps Ok, leaving Pair?. p?.tail projects only the optional tail. p?.tail ?: backup lazily selects backup on none only. It cannot handle Result or Err. Use exactly this syntax. Both possible roots of the selected Bytes remain protected until its last use. release(take x) consumes an owner, never a borrowed field or record. Owners left live at an error exit are cleaned automatically. Return via final return, early guards only if flag { return ... }.`;
const decl = `module lib
pub view struct Pair { head: Bytes, tail: Bytes }
`;
export const plain =
  decl +
  `pub fn lookup(x: read Bytes, y: read Bytes, missing: Bool) -> Pair? from (head: x, tail: y) {
 if missing { return none }
 return some(Pair(slice(x, 0, 2), slice(y, 1, 4)))
}`;
export const full =
  decl +
  `pub enum Issue { Bad }
pub fn lookup(x: read Bytes, y: read Bytes, missing: Bool, broken: Bool) -> Result<Pair?, Issue> from (head: x, tail: y) {
 if broken { return err(Issue.Bad) }
 if missing { return ok(none) }
 return ok(some(Pair(slice(x, 0, 2), slice(y, 1, 4))))
}`;
export const run = `module app
import lib
pub fn run(missing: Bool, broken: Bool) -> Result<U64, Issue> {
 val a = "abcd"
 val b = "wxyz"
 val backup = "KLMN"
 val p = lib.lookup(b, a, missing, broken)?
 release(take b)
 val chosen = p?.tail ?: slice(backup, 1, 3)
 val n = byte(chosen, 0)
 release(take backup)
 release(take a)
 return ok(n)
}`;
export const simple = run
  .replace(", broken: Bool", "")
  .replace("Result<U64, Issue>", "U64")
  .replace(", broken)?", ")")
  .replace("return ok(n)", "return n");
const badOrder = (s: string) =>
  s
    .replace(" val n = byte(chosen, 0)\n", "")
    .replace(" return ", " val n = byte(chosen, 0)\n return ");
export const tasks = [
  {
    id: "fallback",
    goal: "Return only app. Repair unsafe access to the optional tail with ?. and ?: using the given slice as lazy fallback. Keep b released immediately after lookup. Read chosen before releasing backup then a. Preserve all other operations.",
    files: { lib: plain, app: badOrder(simple.replace("p?.tail ?:", "p.tail ?:")) },
  },
  {
    id: "upgrade",
    goal: "Return only app. Library upgraded from Pair? to Result<Pair?, Issue>. Migrate run to return Result<U64, Issue>, propagate errors with postfix ?, wrap success, and pass broken through. Keep absence handling and operation order unchanged.",
    files: { lib: full, app: simple.replace("missing: Bool", "missing: Bool, broken: Bool") },
  },
  {
    id: "escape",
    goal: "Return lib and app. Remove the local tmp and restore tail to the input y slice [1,4). Fix the field origins exactly. Preserve both error and absence guards. In run only reorder statements, saving the scalar before releasing backup and a in that order. Leave the early release of b immediately after lookup.",
    files: {
      lib: full
        .replace("tail: y", "tail: x")
        .replace(" return ok(some", ' val tmp = "oops"\n return ok(some')
        .replace("slice(y,", "slice(tmp,"),
      app: badOrder(run),
    },
  },
];
export const prompt = (i: number) => rules + "\n" + JSON.stringify(tasks[i]);
