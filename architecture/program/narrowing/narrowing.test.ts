import { test, expect } from "bun:test";
import { compile } from "./model";
import { first, nested, code, tasks } from "./tasks";
import { plain, full } from "../optional/tasks";
import { matrix, compare, prefix } from "./report";
import { grade } from "./replay";
function ok(app: string, lib?: string) {
  const c = compile({ app, lib });
  if (!c.accepted) throw Error(JSON.stringify(c.error));
  return c;
}
function reject(app: string, code: string, lib?: string) {
  expect(compile({ app, lib })).toMatchObject({ accepted: false, error: { code } });
}
test("stable guard and inverted test agree, including skipped reads", () => {
  const a = ok(first, plain),
    b = ok(prefix + " if p != none {return byte(p.tail,0)} return 0 }", plain);
  for (const missing of [true, false]) {
    expect(a.invoke(missing).value).toBe(b.invoke(missing).value);
    expect(a.invoke(missing).calls).toBe(1);
  }
  const lazy = ok(prefix + " if p == none {return 1} return byte(p.head,9) }", plain);
  expect(lazy.invoke(true).value).toBe(1n);
  expect(() => lazy.invoke(false)).toThrow();
});
test("an absence path that falls through cannot justify a read after the join", () => {
  reject(first.replace("return 0", "val j = 1"), "missing_fact", plain);
  reject(first.replace("val p =", "var p ="), "stable", plain);
  reject(first.replace("if p ==", "if lib.lookup(b,a,missing) =="), "stable", plain);
  reject(first.replace("if p ==", "if a =="), "stable", plain);
  reject(first.replace("val n = byte(p.tail, 0)", "val n = byte(p.head, 0)"), "conflict", plain);
  reject(prefix + " if p == none {return byte(p.tail,0)} return 1 }", "missing_fact", plain);
});
test("a value match is lazy, pattern bindings are arm-local and do not consume views", () => {
  const a = ok(
    prefix + " val n = match p { none => 3 some(q) => byte(q.tail,0) } release(take a) return n }",
    plain,
  );
  expect(a.invoke(true).value).toBe(3n);
  expect(a.invoke(false).value).toBe(98n);
  reject(
    prefix + " match p { none => {return 0} some(q) => {} } return byte(q.tail,0) }",
    "missing_fact",
    plain,
  );
  reject(
    prefix + " match p { none => {return 0} some(q) => {release(take q) return 1} } }",
    "not_owned",
    plain,
  );
  reject(prefix + " val n = match p { none => 3 some(q) => q } return n }", "scalar", plain);
  reject(prefix + " val n = match p { none => 3 some(a) => 4 } return n }", "binding", plain);
});
test("nested result paths discharge exactly the owners remaining on that path", () => {
  const c = ok(nested, full);
  expect(c.invoke(false, false).events).toEqual(["take b", "take a"]);
  expect(c.invoke(true, false).events).toEqual(["take a", "drop b"]);
  for (const m of [true, false])
    expect(c.invoke(m, true)).toEqual({
      variant: "err",
      value: 91n,
      calls: 1,
      events: ["drop b", "drop a"],
    });
  reject(nested.replace("none => { release(take a) return 17 }", ""), "coverage", full);
  reject(
    nested.replace("err(e) => { return 91 }", "err(e) => { return byte(item.head,0) }"),
    "missing_fact",
    full,
  );
  reject(nested.slice(0, nested.indexOf(" match r")) + " return 0 }", "unhandled_result", full);
});
test("closed enum payloads must bind exactly once, including future variants", () => {
  const r = compile(tasks[2].files);
  expect(r).toMatchObject({
    accepted: false,
    error: { code: "coverage", message: "duplicate Hit, missing Retry" },
  });
  reject(code.replace("Empty,", "Empty, Gone,"), "coverage");
  reject(code.replace("Retry(d) => d", "Retry => 1"), "coverage");
  reject(code.replace("Empty =>", "Empty(k) =>"), "coverage");
  reject(code.replace("Empty =>", "Unknown =>"), "coverage");
  reject(code.replace("Empty => 0", "Empty => k"), "scalar");
  const c = ok(code);
  expect(() => c.invoke({ tag: "Retry" })).toThrow();
  expect(() => c.invoke({ tag: "Empty", payload: 1n })).toThrow();
  expect(() => c.invoke({ tag: "Retry", payload: 1n << 64n })).toThrow();
});
test("matrix and three spellings", () => {
  expect(matrix()).toEqual({ accepted: 40, blocked: 24 });
  expect(compare().map((r) => r.outputs)).toEqual(Array(3).fill(["98", "76"]));
});
test("a hidden dead read is still executed; a wrong patch fails independent checks", () => {
  const a = ok(first.replace("val n =", "val unused = byte(p.tail, 8) val n ="), plain);
  expect(() => a.invoke(false)).toThrow();
  expect(() =>
    grade(2, JSON.stringify({ app: code.replace("Retry(d) => d", "Retry(d) => 0") })),
  ).toThrow();
  expect(() =>
    grade(1, JSON.stringify({ app: nested.replace("return 91", "return 17") })),
  ).toThrow();
});
import { branchLifetime } from "./report";
test("only the active arm retains its backing buffer", () => {
  const r = branchLifetime();
  expect(r.diagnostic.code).toBe("conflict");
  expect(r.paths.map((x) => x.events)).toEqual([
    ["take b", "take backup", "drop a"],
    ["take b", "take a", "drop backup"],
  ]);
});
test("standalone examples and statement/value alternatives", async () => {
  const load = (name: string) => Bun.file("narrowing/" + name + ".tenon").text();
  const g = ok(await load("guard"), await load("plain"));
  expect(g.invoke(false).value).toBe(98n);
  expect(ok(await load("enum")).invoke({ tag: "Retry", payload: 27n }).value).toBe(27n);
  const fromResult =
    nested.slice(0, nested.indexOf(" match r")) +
    " val n = match r { ok(item) => 1 err(e) => 2 } return n }";
  const c = ok(fromResult, full);
  expect(c.invoke(false, false).value).toBe(1n);
  expect(c.invoke(true, false).value).toBe(1n);
  expect(c.invoke(false, true).value).toBe(2n);
});
