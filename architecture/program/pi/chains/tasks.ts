import { spec } from "../tasks";
const lib = `module lib
pub struct Meter { n: U64 }
pub fn shift(self: read Meter, d: U64) -> Meter { return Meter(self.n + d) }
pub fn value(self: read Meter) -> U64 { return self.n }
pub fn combine(a: read Meter, b: read Meter) -> U64 { return a.n + b.n }
pub fn inspect(text: read String, n: U64) -> U64 { return n + 1 }
pub fn archive(text: take String, n: U64) -> U64 { return n + 3 }
pub fn tick(self: edit Meter) { self.n = self.n + 1 }
pub enum Issue { Bad }
pub fn gate(n: U64) -> Result<U64, Issue> {
    if n == 0 { return err(Issue.Bad) }
    return ok(n)
}`;
export const tasks = [
  {
    id: "pipeline",
    goal: "Refactor calc. Keep every public signature and both library calls to shift. Keep the edit on the original. Use a single chain of two shifts as the second combine argument. Omit all optional read prefixes. No intermediate bindings beyond base.",
    body: `pub fn calc(n: U64) -> U64 {
    var base = Meter(n)
    edit base.tick()
    val a = base.shift(2)
    val b = a.shift(3)
    return lib.combine(read base, read b)
}`,
  },
  {
    id: "handoff",
    goal: "Fix send after archive changed to take. Keep its signature and the single allocation. Inspect the document before archiving it, pass the inspection result to archive. Explicitly transfer exactly once. Use a chain for the inspection's numeric argument (shift Meter(n) by 2 then get value). Omit optional read prefixes.",
    body: `pub fn send(n: U64) -> U64 {
    val doc = "paper"
    val a = lib.archive(doc, n)
    return lib.inspect(doc, a)
}`,
  },
  {
    id: "failure",
    goal: "Refactor dispatch with no local bindings. Keep the signature. First evaluate the literal as a pending explicit transfer to archive. Its second argument must be a call to inspect borrowing the literal label, with gate(n)? as inspect's second argument. On failure propagate Issue.Bad. Wrap success in ok. Omit all optional read prefixes.",
    body: `pub fn dispatch(n: U64) -> Result<U64, Issue> {
    val doc = "paper"
    val tag = "label"
    val k = lib.inspect(read tag, lib.gate(n)?)
    return ok(lib.archive(take doc, k))
}`,
  },
];
export const files = (body: string) => ({
  lib,
  app: "module app\nimport lib\nuse lib.shift\nuse lib.value\nuse lib.tick\n" + body,
});
export function prompt(i: number, body: string, feedback: string) {
  return [
    spec,
    "EXPERIMENTAL concise profile overrides the earlier restrictions. In calls you may omit read on ordinary read arguments and receivers. Never omit edit or take. A fresh Meter record may be borrowed by a function or chained through .method(...) on each returned Meter. No editing a temporary. A String literal can be borrowed directly or transferred via take before the literal. The mode prefix on a named dot call applies to its first receiver only. U64 arguments are values. Evaluate arguments left to right. Use f(n)? to propagate Result failure inside a Result function. No new functions or imports.",
    "Only replace the single public function at the end of app. Return only the complete pub fn source, no module or imports, no markdown or tool calls. No tools are available. All code is provided.",
    tasks[i].goal,
    ...Object.values(files(body)),
    feedback,
  ].join("\n\n");
}
