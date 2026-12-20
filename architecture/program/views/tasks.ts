import { build } from "./model";
export const rules = `Use only this experimental Tenon views profile. No tools. This prompt supersedes prior syntax. You have complete files. Return only JSON, no explanations or markdown.
A module starts with module name then import name. A function is [pub] fn name(p: read Bytes, n: U64, flag: Bool) -> view Bytes { return slice(p, 0, n) }. Scalar returns use -> U64. Statements are val or var bindings, calls, and a final return. No semicolons, methods, arithmetic, if statements or other types. Call imported public functions as mod.fnname(args). Use positional arguments without read. All Bytes parameters must be read. A string literal bound to val/var creates an owned byte buffer. Only owners can be var.
slice(buffer, lo, hi) borrows a zero-copy half-open byte range relative to its input. len(buffer) returns U64. byte(buffer, index) reads U64. pick(flag, a, b) returns a view of a when true, b otherwise. It conservatively borrows both. Views can be sliced and passed to functions. No view returned from locals or literals. Public functions returning view Bytes with multiple read Bytes parameters must specify possible roots, e.g. -> view Bytes from x | y. With one source omit from. Private functions may infer roots. Calls propagate exactly the declared roots or the inferred set. Both branches of pick always count.
touch(edit buf) mutates first byte of a mutable owner. release(take buf) consumes any owner. No mutation or consumption while a view is needed later. The loan ends after the last use, including uses via derived views. No copying, implicit transfer, or direct view of a literal. A val binding can hold a view or a scalar.`;
export const lib = `module sections
pub fn trim(data: read Bytes, end: U64) -> view Bytes { return slice(data, 1, end) }`;
export const tasks = [
  {
    id: "compose",
    goal: "Return a JSON object with two keys sections and app, each containing complete updated module source. Preserve trim. Add public fn window(data: read Bytes, aux: read Bytes, end: U64) returning a view. Call trim(data, end), then return slice of that result from offset 1 through its exclusive length. aux must not be an origin. In app implement the given main using window on the two given buffers with end 5. Mutate aux immediately after window and before first reading its result. Save the first byte of the window, mutate data AFTER this final view use, release both owners explicitly, return the saved scalar. No other functions. Keep original literal strings and variable names.",
    files: {
      sections: lib,
      app: `module app
import sections
pub fn main() -> U64 {
 var data = "abcdef"
 var aux = "uvw"
 return 0
}`,
    },
  },
  {
    id: "union",
    goal: "Return a JSON object with one key app containing a complete corrected module. Keep names, input signatures, literals and return types. choose must trim the selected input using sections.trim with end 5 and may return either parameter. In run make a derived slice of selected over [1,3), save its first byte, then release both buffers explicitly and return that scalar. Preserve the call to choose. Fix all source and lifetime errors.",
    files: {
      sections: lib,
      app: `module app
import sections
pub fn choose(a: read Bytes, b: read Bytes, flag: Bool) -> view Bytes from a {
 val local = "wrong"
 return sections.trim(pick(flag, a, local), 5)
}
pub fn run(flag: Bool) -> U64 {
 val first = "abcde"
 val second = "uvwxy"
 val selected = choose(first, second, flag)
 release(take first)
 val child = slice(selected, 1, 3)
 release(take second)
 return byte(child, 0)
}`,
    },
  },
];
export function initial(i: number) {
  if (i !== 2) return "";
  const r = build(tasks[i].files);
  if (r.accepted) throw Error("expected conflict");
  return "Build failed. " + JSON.stringify(r.error);
}
export const prompt = (i: number, files: Record<string, string>, feedback = "") =>
  [rules, tasks[i].goal, JSON.stringify(files), feedback].join("\n");
export const oldAPI = `module sections
pub fn route(x: read Bytes, y: read Bytes, flag: Bool) -> view Bytes from x {
 return slice(x,1,5)
}`;
export const newAPI = oldAPI
  .replace("from x", "from x | y")
  .replace("slice(x", "slice(pick(flag, x, y)");
export const client = `module app
import sections
fn relay(first: read Bytes, second: read Bytes, flag: Bool) -> view Bytes {
    return sections.route(second, first, flag)
}
pub fn run(flag: Bool) -> U64 {
    var left = "abcde"
    var right = "12345"
    val v = relay(left, right, flag)
    val child = slice(v, 1, 3)
    touch(edit left)
    release(take left)
    val n = byte(child, 0)
    release(take right)
    return n
}`;
tasks.push({
  id: "upgrade",
  goal: "The upstream route API widened from x to x | y. Repair the downstream lifetime error by only reordering statements of run. Return JSON with the single key app and its complete source. Preserve the private relay with inferred origins, its argument reversal and all statements including touch and both releases. Return the original child byte. No new bindings or copies.",
  files: { app: client, sections: newAPI },
});
