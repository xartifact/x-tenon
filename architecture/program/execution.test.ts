import { test, expect } from "bun:test";
import { run } from "./run";
import { compile } from "./check";
const files: Record<string, string> = {};
for (const name of ["app", "catalog", "cleanup", "ownership"])
  files[name] = await Bun.file("examples/" + name + ".tenon").text();
function execute(entry: string, extra = {}) {
  const r = run({ ...files, ...extra }, entry);
  if (!r.ok || !("value" in r)) throw Error(JSON.stringify(r));
  return r;
}
function snippet(src: string, limit?: number) {
  return run({ test: "module test\n" + src }, "test.main", limit);
}
test("checked calls point to typed cross-module targets", () => {
  const c = compile(files);
  if (!c.accepted) throw Error(JSON.stringify(c.error));
  expect([...c.plan.facts.values()]).toContainEqual({
    type: "Result<User?, LookupError>",
    target: "catalog.lookup",
  });
  expect(execute("app.main")).toMatchObject({ type: "U64", value: "98", iterations: 101 });
  expect(execute("app.main", { app: files.app.replace("count(101)", "count(4)") })).toMatchObject({
    value: "3",
    iterations: 4,
  });
});
test("missing, present, and denied stay distinct", () => {
  for (const [id, expected] of [
    [1, { tag: "ok", value: { tag: "none" } }],
    [2, { tag: "ok", value: { tag: "some", value: { id: "2" } } }],
    [0, { tag: "err", value: "LookupError.Denied" }],
  ]) {
    const source =
      "module probe import catalog fn main() -> Result<User?, LookupError> {return catalog.lookup(" +
      id +
      ")}";
    expect(execute("probe.main", { probe: source }).value).toEqual(expected);
  }
});
test("per-iteration resources move into the callee and drop once", () => {
  const r = execute("cleanup.success");
  expect(r.value).toEqual({ tag: "ok", value: "3" });
  expect(r.events.filter((e) => e.action === "drop").map((e) => [e.fn, e.id])).toEqual(
    [1, 2, 3].map((i) => ["cleanup.consume", i]),
  );
});
test("early propagation releases pending arguments then locals", () => {
  const r = execute("cleanup.failure");
  expect(r.value).toEqual({ tag: "err", value: "LookupError.Denied" });
  expect(r.events.filter((e) => e.action === "drop").map((e) => [e.fn, e.place, e.id])).toEqual([
    ["cleanup.failure", "argument 0", 2],
    ["cleanup.failure", "buffer", 1],
  ]);
});
test("read and edit do not move, local move preserves identity", () => {
  for (const skip of ["true", "false"]) {
    const r = execute("ownership.main", {
      ownership: files.ownership + "\nfn main(){send(" + skip + ")}",
    });
    expect(r.events.filter((e) => e.action === "drop").map((e) => [e.fn, e.id])).toEqual([
      ["ownership.consume", 1],
      ["ownership.send", 2],
    ]);
    expect(r.events.filter((e) => e.action === "take").length).toBe(skip === "true" ? 1 : 2);
  }
});
test("only paths reaching the back edge must preserve outer owners", () => {
  const head = 'fn eat(x: take String) {} fn main(){val x = "x" while true {';
  expect(snippet(head + "if true {eat(take x)}}}")).toMatchObject({
    ok: false,
    phase: "check",
    error: { file: "test", line: 2, code: "loop_move" },
  });
  expect(snippet(head + "return eat(take x)}}")).toMatchObject({ ok: true, iterations: 1 });
  expect(
    snippet(
      'fn eat(x: take String){} fn main(){while true {val x = "x" while true {eat(take x)}}}',
    ),
  ).toMatchObject({ ok: false, error: { code: "loop_move" } });
});
test("exact U64 and checked arithmetic", () => {
  expect(snippet("fn main() -> U64 {return 18446744073709551615}")).toMatchObject({
    value: "18446744073709551615",
  });
  for (const expr of ["0 - 1", "18446744073709551615 + 1"]) {
    expect(snippet('fn main() -> U64 {val buffer = "x" return ' + expr + "}")).toMatchObject({
      ok: false,
      phase: "run",
      error: { code: "overflow", line: 2 },
    });
  }
});
test("bounded execution and entry checking", () => {
  expect(snippet("fn main(){while true {}}", 20)).toMatchObject({
    ok: false,
    error: { code: "fuel" },
  });
  expect(snippet("fn main(){main()}")).toMatchObject({ ok: false, error: { code: "depth" } });
  expect(snippet("fn main(n: U64){}")).toMatchObject({ ok: false, phase: "entry" });
});
