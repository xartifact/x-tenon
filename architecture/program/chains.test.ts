import { test, expect } from "bun:test";
import { compile } from "./check";
import { run } from "./run";
import { reviewFailures } from "./review";
import { evaluate } from "./pi/chains/grade";
import { files, tasks } from "./pi/chains/tasks";
const src = (body: string) => ({ app: "module app " + body });
const exec = (body: string) => run(src(body), "app.main", 10000, false, "concise");
const reject = (body: string, code: string) =>
  expect(compile(src(body), "concise")).toMatchObject({ accepted: false, error: { code } });
const pair = 'fn pair(a: read String, b: edit String) {} fn main(){var s="a" pair(s, edit s)}';
test("read is local to each argument and loans last through nested calls", () => {
  reject(pair, "conflict");
  reject(pair.replace("edit String", "take String").replace("edit s", "take s"), "conflict");
  reject(
    'fn pop(x: take String) -> U64{return 1} fn join(a: read String,n: U64) {} fn main(){val s="x" join(s,pop(take s))}',
    "conflict",
  );
  reject('fn put(x: edit String) {} fn main(){put(edit "a")}', "temporary_edit");
});
test("upgrades never synthesize a transfer or an edit, and spelling is not a semantic diff", () => {
  const s = 'fn useit(x: read String) {} fn main(){var s="ok" useit(s)}';
  expect(compile(src(s))).toMatchObject({ accepted: false });
  expect(reviewFailures(src(s), src(s.replace("useit(s)", "useit(read s)")), "concise")).toEqual({
    valid: true,
    changes: [],
  });
  for (const mode of ["take", "edit"]) {
    const changed = s.replace("read", mode);
    reject(changed, "mode");
    expect(
      reviewFailures(src(s), src(changed.replace("useit(s)", "useit(" + mode + " s)")), "concise"),
    ).toMatchObject({ changes: [{ kind: "argument_access", after: [{ mode }] }] });
  }
});
const head =
  "pub struct Row { n: U64 } fn next(self: read Row) -> Row {return Row(self.n + 1)} fn get(self: read Row) -> U64 {return self.n} ";
test("owned records chain once, protocol and bounded generic projections see real types", () => {
  const s =
    head +
    "pub trait Valued { value: U64 } impl Valued for Row { value = n } fn query<T: Valued>(x: read T) -> U64 {return x.value()} fn main() -> U64 {return Row(3).next().value() + query(Row(6).next())}";
  expect(exec(s)).toMatchObject({ ok: true, value: "11" });
  expect(compile(src(s))).toMatchObject({ accepted: false, error: { code: "chain_profile" } });
  reject(head + "fn bump(self: edit Row) {} fn main(){edit Row(1).bump()}", "temporary_edit");
  reject(head + "fn bump(self: edit Row) {} fn main(){Row(1).next().bump()}", "receiver_mode");
  reject(head + "fn main() -> U64 {return Row(1).get().get()}", "temporary_type");
});
test("no repeated evaluation of receiver across chain and ? propagation", () => {
  const s =
    head +
    'pub enum Fault { Bad } fn make(x: take String) -> Result<Row, Fault> {return ok(Row(3))} fn main() -> Result<U64, Fault> {return ok(make(take "once")?.next().get())}';
  const r = exec(s);
  expect(r).toMatchObject({ ok: true, value: { tag: "ok", value: "4" } });
  if (r.ok) expect(r.events.filter((e) => e.action === "create")).toHaveLength(1);
  expect(exec(s.replace("ok(Row(3))", "err(Fault.Bad)"))).toMatchObject({
    ok: true,
    value: { tag: "err", value: "Fault.Bad" },
  });
});
test("implicit string borrows clean up in reverse order and take hands off to callee", () => {
  const s =
    'fn show(a: read String,b: read String){} fn finish(self: take String){} fn main(){show("a","b") take "c".finish()}';
  const r = exec(s);
  expect(r.ok).toBe(true);
  if (r.ok)
    expect(r.events.filter((e) => e.action === "drop").map((e) => [e.id, e.fn])).toEqual([
      [2, "app.main"],
      [1, "app.main"],
      [3, "app.finish"],
    ]);
  reject(s.replace('take "c"', '"c"'), "receiver_mode");
});
test("cleanup on failure during argument evaluation and inside callee", () => {
  for (const stmt of ['boom("a",take "b",panic("stop"))', 'boom("a",take "b",0)']) {
    const result = exec(
      'fn boom(a: read String,b: take String,n: U64){panic("inside")} fn main(){' + stmt + "}",
    );
    expect(result).toMatchObject({ ok: false, phase: "run" });
    if ("events" in result)
      expect(result.events!.filter((e) => e.action === "drop").map((e) => e.id)).toEqual([2, 1]);
  }
});
test("hidden grading checks full success and early return paths", () => {
  const a =
    'pub fn dispatch(n: U64) -> Result<U64, Issue> { return ok(lib.archive(take "paper", lib.inspect("label", lib.gate(n)?))) }';
  expect(evaluate(2, a).outputs).toHaveLength(5);
  expect(evaluate(2, a.replace('take "paper"', '"paper"')).error?.code).toBe("mode");
  expect(evaluate(2, a.replace("gate(n)", "gate(1)")).failed).toBeTruthy();
  expect(evaluate(0, tasks[0].body).failed).toBeTruthy();
  expect(compile(files(tasks[1].body), "concise")).toMatchObject({
    accepted: false,
    error: { code: "mode" },
  });
});
test("factory results are unique, transfers cross scopes and borrowed parameters cannot escape", () => {
  const s =
    'fn make() -> String {return "paper"} fn relay(x: take String) -> String {return take x} fn scan(x: read String) {} fn end(x: take String) {} fn main(){scan(make()) end(take relay(take make()))}';
  const r = exec(s);
  expect(r.ok).toBe(true);
  if (r.ok)
    expect(r.events.filter((e) => e.action === "drop").map((e) => [e.id, e.fn])).toEqual([
      [1, "app.main"],
      [2, "app.end"],
    ]);
  reject(s.replace("relay(x: take", "relay(x: read"), "not_owned");
  reject(s.replace("end(take relay", "end(relay"), "mode");
  expect(exec('fn main() -> String { return "x" }')).toMatchObject({
    ok: false,
    error: { code: "resource_entry" },
  });
});
test("receiver lookup stays unique at every hop, even with conflicting access requirements", () => {
  const shared = "module shared pub struct Row { n: U64 }";
  const a = "module a import shared pub fn choose(self: read Row) -> U64 {return self.n}";
  const b = "module b import shared pub fn choose(self: edit Row) -> U64 {return 0}";
  const app =
    "module app import shared import a import b use a.choose use b.choose fn main() -> U64 {return Row(4).choose()}";
  expect(compile({ shared, a, b, app }, "concise")).toMatchObject({
    accepted: false,
    error: { code: "ambiguous_method" },
  });
  expect(
    run(
      { shared, a, b, app: app.replace("Row(4).choose()", "a.choose(Row(4))") },
      "app.main",
      10000,
      false,
      "concise",
    ),
  ).toMatchObject({ value: "4" });
});
test("method receiver loan ends before the next link, pending outer loans stay live", () => {
  const s =
    head +
    "fn change(w: edit Row) -> U64 { w.n = 42 return w.n } fn plus(self: read Row, x: U64) -> U64 { return self.n + x } fn main() -> U64 {var w=Row(1) return w.next().plus(change(edit w))}";
  expect(exec(s)).toMatchObject({ value: "44" });
  reject(s.replace("w.next().plus", "w.plus"), "conflict");
});
