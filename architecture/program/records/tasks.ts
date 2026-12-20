export const rules = `Use only this experimental Tenon source profile. No tools. Return strict JSON mapping ONLY requested module names to complete source strings, no markdown. Keep module, import, names, inputs, literal values and existing operation counts except where requested. No semicolons.
A module starts with module name then import name. pub view struct Pair { head: Bytes, tail: Bytes } defines two read-only borrowed fields, positional constructor Pair(h, t) only in defining module. A pub fn with two read Bytes inputs returning a record must declare possible roots per field, e.g. -> view Pair from (head: x, tail: x | y). Single input omits from. No local or literal may escape. pick(flag, x, y) chooses x if true, y otherwise and always borrows both. slice(x, lo, hi) is a half-open zero-copy byte range. byte(x, offset) returns U64. val a = "abc" owns bytes. val p = lib.make(a, b) borrows. Use p.head or p.tail. Each field protects ONLY its own declared roots until last use, including derived slices. release(take a) consumes a permanently. A scalar read no longer borrows. No copies, other operations or functions. Return via final return expression. Use positional calls without read.`;
export const decl = "module lib\npub view struct Pair { head: Bytes, tail: Bytes }\n";
export const pair =
  decl +
  `pub fn make(x: read Bytes, y: read Bytes) -> view Pair from (head: x, tail: y) {
 return Pair(slice(x, 0, 2), slice(y, 1, 4))
}`;
export const client = `module app
import lib
pub fn run() -> U64 {
 val a = "abcd"
 val b = "wxyz"
 val p = lib.make(b, a)
 val child = slice(p.tail, 1, 3)
 release(take b)
 val n = byte(child, 0)
 release(take a)
 return n
}`;
export const wide = pair
  .replace("tail: y", "tail: x | y")
  .replace("slice(y,", "slice(pick(flag, x, y),")
  .replace("y: read Bytes)", "y: read Bytes, flag: Bool)");
export const tasks = [
  {
    id: "project",
    goal: "Return keys lib and app. Complete make with head x[0,2), tail y[1,4) and exact origins. Keep reversed arguments. In run release b IMMEDIATELY AFTER make, BEFORE creating child. Read child before releasing a. Only reorder run statements.",
    files: {
      lib: pair
        .replace(" from (head: x, tail: y)", "")
        .replace("return Pair(slice(x, 0, 2), slice(y, 1, 4))", "return Pair(y, x)"),
      app: client
        .replace(" val child = slice(p.tail, 1, 3)\n", "")
        .replace(" val n", " release(take a)\n val child = slice(p.tail, 1, 3)\n val n")
        .replace(" release(take a)\n return", " return"),
    },
  },
  {
    id: "escape",
    goal: "Return ONLY lib. Eliminate the local buffer tmp completely. Repair the contract and implementation so head is x[0,2), tail is [1,4) of x if flag true and y otherwise. Keep pick and use exact origins.",
    files: {
      lib: wide
        .replace("tail: x | y", "tail: y")
        .replace(" return Pair", ' val tmp = "oops"\n return Pair')
        .replace("pick(flag, x, y)", "pick(flag, x, tmp)"),
    },
  },
  {
    id: "upgrade",
    goal: "Return ONLY app. Upstream widened tail from y to x | y. Repair all conflicts by ONLY reordering statements of run. Keep b released before a, preserve argument reversal and the child projection.",
    files: {
      lib: wide,
      app: client.replace("run()", "run(flag: Bool)").replace("make(b, a)", "make(b, a, flag)"),
    },
  },
];
export const prompt = (i: number) => rules + "\n" + JSON.stringify(tasks[i]);
