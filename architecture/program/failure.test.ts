import { reviewFailures } from "./review";
import { test, expect } from "bun:test";
import { compile } from "./check";
import { run } from "./run";

const failure = await Bun.file("examples/failure.ten").text();
const catalog = await Bun.file("examples/catalog.ten").text();
const recovery = await Bun.file("examples/recovery.ten").text();
function checked(files: Record<string, string>) {
  const r = compile(files);
  if (!r.accepted) throw Error(JSON.stringify(r.error));
  return r;
}
function report(files: Record<string, string>, name: string) {
  return checked(files).reports.find((r) => r.fn === name)!;
}
test("Nothing contributes no success value, Unit still does", () => {
  const c = checked({ failure });
  expect([...c.plan.facts].find(([e]) => e.op === "panic")![1].type).toBe("Nothing");
  expect([...c.plan.facts].find(([e]) => e.op === "recover")![1].type).toBe("U64");
  expect(run({ failure }, "failure.main")).toMatchObject({ ok: true, value: "2" });
  expect(
    compile({
      failure: failure.replace('panic("trusted index contains zero")', "noop()") + "\nfn noop() {}",
    }),
  ).toMatchObject({ accepted: false, error: { code: "type" } });
  expect(compile({ x: 'module x fn f() -> U64 {panic("stop") return 0}' })).toMatchObject({
    accepted: false,
    error: { code: "unreachable" },
  });
  expect(compile({ x: "module x fn f() -> U64 {panic(2)}" })).toMatchObject({
    accepted: false,
    error: { code: "panic_message" },
  });
});
test("panic bypasses typed recovery and interpreter cleans pending arguments", () => {
  const r = run({ failure }, "failure.broken");
  expect(r).toMatchObject({
    ok: false,
    phase: "run",
    error: { file: "failure", code: "panic", line: 12 },
  });
  expect(r.events?.filter((e) => e.action === "drop").map((e) => [e.id, e.place])).toEqual([
    [2, "argument 0"],
    [1, "buffer"],
  ]);
  expect(report({ failure }, "failure.broken").panicSources).toEqual(["failure.trusted"]);
  expect(report({ failure }, "failure.checked").panicSources).toEqual([]);
});
test("recursive callers retain the source of a possible terminal exit", () => {
  const x = 'module x fn a(b: Bool) {if b {panic("bad")} c()} fn c(){a(true)}';
  expect(report({ x }, "x.c").panicSources).toEqual(["x.a"]);
});
test("err constructs a failure without throw, catch may pass it back", () => {
  const x =
    "module x import failure fn main() -> Result<U64, IndexError> { return try { ok(failure.checked(0)?) } catch (e: IndexError) { err(e) } }";
  expect(run({ failure, x }, "x.main")).toMatchObject({
    ok: true,
    value: { tag: "err", value: "IndexError.Corrupt" },
  });
  expect(report({ failure, x }, "x.main").errorContract).toEqual({
    type: "IndexError",
    variants: ["Corrupt"],
  });
});
test("external errors require a declared E, handled failures do not", () => {
  const x = "module x import catalog pub fn f() -> U64 {val user = catalog.lookup(0)? return 1}";
  expect(compile({ x, catalog })).toMatchObject({
    accepted: false,
    error: { code: "propagation", file: "x" },
  });
  expect(report({ catalog, recovery }, "recovery.local").errorContract).toBeNull();
  expect(report({ catalog, recovery }, "recovery.forward").errorContract.type).toBe("LookupError");
  const changed = catalog.replaceAll("LookupError", "StorageError");
  const client =
    "module client import catalog pub enum LookupError { Denied } pub fn f() -> Result<U64, LookupError> {val found = catalog.lookup(1)? return ok(0)}";
  expect(compile({ catalog: changed, client })).toMatchObject({
    accepted: false,
    error: { code: "propagation", file: "client" },
  });
});
test("adding a case can silently widen an enum-wide catch", () => {
  const app = recovery + "\nfn probe() -> U64 {return local(2)}";
  const files = { catalog, recovery: app };
  const next = {
    ...files,
    catalog: catalog
      .replace("Denied, Offline", "Denied, Offline, Timeout")
      .replace("if id == 0", "if id == 2 { return err(LookupError.Timeout) } if id == 0"),
  };
  const diff = reviewFailures(files, next);
  expect(diff.changes).toContainEqual(
    expect.objectContaining({ kind: "wider_catch", fn: "recovery.local", added: ["Timeout"] }),
  );
  expect(diff.changes).toContainEqual(
    expect.objectContaining({ kind: "contract", fn: "catalog.lookup" }),
  );
  expect(reviewFailures(files, files).changes).toEqual([]);
  expect(run(files, "recovery.probe")).toMatchObject({ value: "2" });
  expect(run(next, "recovery.probe")).toMatchObject({ value: "400" });
  expect(report(next, "recovery.local").catches[0].variants).toEqual([
    "Denied",
    "Offline",
    "Timeout",
  ]);
  expect(report(files, "recovery.local").catches[0].variants).toEqual(["Denied", "Offline"]);
});
test("ordinary scope exit, early return and absence release in reverse order", () => {
  for (const body of ["return some(1)", "val id = absent()? return some(id)"]) {
    const x =
      'module x fn touch(s: read String) {} fn absent() -> U64? {return none} fn main() -> U64? {val a = "a" touch(read a) if true {val b = "b" touch(read b) ' +
      body +
      "} return none}";
    const r = run({ x }, "x.main");
    expect(r.ok).toBe(true);
    expect(r.events?.filter((e) => e.action === "drop").map((e) => e.place)).toEqual(["b", "a"]);
  }
  const x =
    'module x fn touch(s: read String) {} fn main(){val a = "a" touch(read a) if true {val b = "b" touch(read b)}}';
  expect(
    run({ x }, "x.main")
      .events?.filter((e) => e.action === "drop")
      .map((e) => e.place),
  ).toEqual(["b", "a"]);
});

test("panic expressions cannot masquerade as a borrowed or moved name", () => {
  for (const op of ["read", "take"]) {
    const x =
      "module x fn g(s: " + op + ' String) {} fn main(){val x = "x" g(' + op + ' panic("x"))}';
    expect(compile({ x })).toMatchObject({ accepted: false, error: { code: "place" } });
  }
});
