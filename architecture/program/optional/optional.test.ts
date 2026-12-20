import { test, expect } from "bun:test";
import { build } from "../views/model";
import { full, plain, run, simple, tasks } from "./tasks";
import { bad, none } from "./types";
import { matrix } from "./report";
import { readModule } from "../parse";
import { printFn } from "../../syntax/parse";
import { grade } from "./replay";
function accept(lib = full, app = run) {
  const c = build({ lib, app }, "optional");
  if (!c.accepted) throw Error(JSON.stringify(c.error));
  return c;
}
function reject(code: string, lib = full, app = run) {
  expect(build({ lib, app }, "optional")).toMatchObject({ accepted: false, error: { code } });
}
test("Option spelling normalizes, optional markers never erase Result", () => {
  for (const [source, app] of [
    [plain, simple],
    [full, run],
  ]) {
    const a = accept(source, app),
      b = accept(source.replace("Pair?", "Option<Pair>"), app);
    expect(b.summaries).toEqual(a.summaries);
    for (const missing of [true, false]) {
      const args = source === plain ? [missing] : [missing, false];
      expect(b.invoke("app.run", args)).toEqual(a.invoke("app.run", args));
    }
  }
  const f = readModule(full, true, true, true, true).functions.get("lookup")!;
  expect(printFn(f, "typed")).toContain("-> Result<Pair?, Issue> from (head: x, tail: y)");
  expect(build({ lib: full, app: run }, "paths").accepted).toBe(false);
});
test("the fallback is lazy, neither absence nor failure touches the payload", () => {
  const c = accept(full, run.replace("backup, 1, 3", "backup, 1, 99"));
  expect(c.invoke("app.run", [false, false]).value).toBe(98n);
  expect(c.invoke("app.run", [true, true]).value).toBe(bad);
  expect(() => c.invoke("app.run", [true, false])).toThrow("offset");
  const empty = new Uint8Array();
  expect(c.invoke("lib.lookup", [empty, empty, true, false]).value).toBe(none);
  expect(c.invoke("lib.lookup", [empty, empty, false, true]).value).toBe(bad);
  expect(() => c.invoke("lib.lookup", [empty, empty, false, false])).toThrow();
});
test("Some of an empty field remains present", () => {
  const c = accept(
    full.replace("slice(y, 1, 4)", "slice(y, 1, 1)"),
    run.replace("byte(chosen, 0)", "len(chosen)"),
  );
  expect(c.invoke("app.run", [false, false]).value).toBe(0n);
  expect(c.invoke("app.run", [true, false]).value).toBe(2n);
});
test("propagation drops only still-owned values and bypasses every later step", () => {
  const app = run
    .replace(" val a =", ' val early = "t" release(take early) val a =')
    .replace(" release(take b)", ' val late = "future" release(take b)');
  const c = accept(full, app);
  for (const missing of [true, false]) {
    const r = c.invoke("app.run", [missing, true]);
    expect(r.stats.events).toEqual(["take early", "drop backup", "drop b", "drop a"]);
    expect(r.stats.fallbacks).toBe(0);
    expect(r.stats.owners).toBe(4);
  }
  expect(c.invoke("app.run", [false, false]).stats.events).toEqual([
    "take early",
    "take b",
    "take backup",
    "take a",
    "drop late",
  ]);
});
test("a named optional byte projection keeps the source live through a sub-slice", () => {
  const app = run
    .replace("val chosen = p?.tail", "val pending = p?.tail val chosen = pending")
    .replace("val n = byte(chosen, 0)", "val sub = slice(chosen,0,1) val n = byte(sub,0)");
  const c = accept(full, app);
  expect(c.invoke("app.run", [false, false]).value).toBe(98n);
  expect(c.invoke("app.run", [true, false]).value).toBe(76n);
  for (const root of ["backup", "a"])
    reject("conflict", full, app.replace("val n", "release(take " + root + ") val n"));
  reject("conflict", full, app.replace("val chosen", "release(take a) val chosen"));
  expect(matrix()).toEqual({ accepted: 34, conflict: 16, ended: 4 });
});
test("err, none and invalid source contracts remain distinct", () => {
  reject("unsafe_projection", full, run.replace("p?.tail", "p.tail"));
  reject("unhandled_result", full, run.replace("broken)?", "broken)"));
  reject("propagation", plain, simple.replace("missing)\n", "missing)?\n"));
  reject("propagation", full, run.replace("Result<U64, Issue>", "U64").replace("ok(n)", "n"));
  reject("local_escape", tasks[2].files.lib);
  reject("field_origin", full.replace("tail: y", "tail: x"));
  reject("conflict", full.replace("tail: y", "tail: x | y"));
  reject("result", full.replace("ok(none)", "none"));
  reject("type", full, run.replace("slice(backup, 1, 3)", "0"));
  reject("nested_optional", full.replace("Pair?", "Pair??"));
  reject("signature", full.replace("Pair?", "Vec<Pair>"));
  reject("issue", full.replace("pub enum Issue { Bad }", ""));
});
test("Result<Pair, Issue> supports direct projection only after propagation", () => {
  const lib = full
    .replace("Pair?", "Pair")
    .replace(" if missing { return ok(none) }", "")
    .replace("ok(some(Pair", "ok(Pair")
    .replace("4))))", "4)))");
  const app = run.replace("p?.tail ?: slice(backup, 1, 3)", "p.tail");
  const c = accept(lib, app);
  expect(c.invoke("app.run", [true, false]).value).toBe(98n);
  expect(c.invoke("app.run", [true, true]).value).toBe(bad);
  reject("safe_receiver", lib);
});
test("repair grader rejects dropped cleanup and constant fallback", () => {
  expect(() =>
    grade(1, JSON.stringify({ app: run.replace("release(take backup)", "") })),
  ).toThrow();
  expect(() =>
    grade(0, JSON.stringify({ app: simple.replace("byte(chosen, 0)", "76") })),
  ).toThrow();
});

test("unified scalar query preserves none, zero, and the nominal failure", () => {
  const packet = `module packet
pub enum Status { Lost }
fn fetch() -> Result<U64?, Status> {
  val x = "A"
  val n = byte(x, 0)
  if n < 65 { return err(Status.Lost) }
  if n == 90 { return ok(none) }
  return ok(some(0))
}
pub fn main() -> Result<U64, Status> {
  val spare = "B"
  val value = fetch()?
  val selected = value ?: byte(spare, 0)
  return ok(selected)
}`;
  for (const [key, expected, fallback] of [
    ["A", 0n, 0],
    ["Z", 66n, 1],
    ["@", bad, 0],
  ] as const) {
    const c = build({ packet: packet.replace('"A"', JSON.stringify(key)) }, "unified");
    if (!c.accepted) throw Error(JSON.stringify(c.error));
    const r = c.invoke("packet.main");
    expect(r.value).toBe(expected);
    expect(r.stats.fallbacks).toBe(fallback);
    expect(r.stats.events).toEqual(["drop x", "drop spare"]);
    expect(r.stats.failure).toBe(expected === bad ? "packet.Status.Lost" : undefined);
  }
});
