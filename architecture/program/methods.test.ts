import { expect, test } from "bun:test";
import { compile } from "./check";
import { run } from "./run";
import { reviewFailures } from "./review";
const methods = await Bun.file("examples/methods.tenon").text();
const model = await Bun.file("examples/model.tenon").text();
const reject = (files: Record<string, string>, code: string) =>
  expect(compile(files)).toMatchObject({ accepted: false, error: { code } });
test("editing a record changes its owner, generic read and method agree, resource drops once", () => {
  for (const src of [
    methods,
    methods.replace("pub trait", "pub protocol"),
    methods
      .replace("edit counter.bump(", "bump(edit counter, ")
      .replace("read counter.size()", "size(read counter)")
      .replace("take label.finish()", "finish(take label)"),
  ]) {
    const r = run({ methods: src }, "methods.main");
    expect(r).toMatchObject({ ok: true, value: "18" });
    if (r.ok) expect(r.events.filter((e) => e.action === "drop")).toHaveLength(1);
  }
});
test("access cannot be inferred, strengthened, repeated or used to mutate read self", () => {
  for (const [a, b, code] of [
    ["edit counter.", "counter.", "receiver_mode"],
    ["edit counter.", "read counter.", "receiver_mode"],
    ["var counter", "val counter", "immutable"],
    ["self: edit", "self: read", "assignment"],
    ["finish()", "finish() take label.finish()", "ended"],
    ["read x.index()", "read x.size()", "unknown_method"],
    ["read counter.size()", "edit counter.index()", "receiver_mode"],
  ])
    reject({ methods: methods.replace(a, b) }, code);
});
test("receiver loan stays active across later arguments", () => {
  reject(
    {
      methods: methods
        .replace("delta: U64", "delta: read Counter")
        .replace("+ delta", "+ delta.n")
        .replace("bump(2)", "bump(read counter)"),
    },
    "conflict",
  );
});
test("Error follows the same lookup in a bound and on a concrete error", () => {
  for (const src of [
    model.replace("Error.code(read x)", "read x.code()"),
    model.replace("identify(read e)", "read e.code()"),
  ])
    expect(run({ model: src }, "model.issue_code")).toMatchObject({ value: "ROW001" });
});
const a = "module a pub fn rank(self: read String) -> U64 { return 1 }";
const b = a.replace("module a", "module b").replace("return 1", "return 2");
const app = (use: string, expr = "read s.rank()") => ({
  a,
  b,
  app:
    "module app import a import b " + use + ' fn main() -> U64 { val s = "x" return ' + expr + " }",
});
test("activation is explicit, qualified calls remain available and changes are reviewable", () => {
  reject(app(""), "unknown_method");
  const left = app("use a.rank"),
    right = app("use b.rank");
  expect(run(left, "app.main")).toMatchObject({ value: "1" });
  expect(run(right, "app.main")).toMatchObject({ value: "2" });
  expect(reviewFailures(left, right)).toMatchObject({
    valid: true,
    changes: [
      {
        kind: "receiver_binding",
        fn: "app.main",
        before: [{ target: "a.rank" }],
        after: [{ target: "b.rank" }],
      },
    ],
  });
  expect(reviewFailures(left, { ...left, app: "  " + left.app })).toMatchObject({ changes: [] });
  const both = "use a.rank use b.rank";
  reject(app(both), "ambiguous_method");
  reject({ ...app(both), b: b.replace("read", "take") }, "ambiguous_method");
  expect(run(app(both, "b.rank(read s)"), "app.main")).toMatchObject({ value: "2" });
  for (const invalid of [a.replace("pub ", ""), a.replace("self", "x")])
    reject({ ...left, a: invalid }, "extension_import");
});
test("adding a local method does not shadow an existing requirement", () => {
  const src =
    methods.replace("read counter.size()", "read counter.index()") +
    " fn index(self: read Counter) -> U64 { return 0 }";
  reject({ methods: src }, "ambiguous_method");
  expect(
    run(
      { methods: src.replace("read counter.index()", "Indexed.index(read counter)") },
      "methods.main",
    ),
  ).toMatchObject({ value: "18" });
});
test("postfix propagation applies to the method result", () => {
  const src =
    'module app pub enum Issue { Bad } fn probe(self: read String) -> Result<U64, Issue> { return ok(7) } fn main() -> Result<U64, Issue> { val s = "x" val n = read s.probe()? return ok(n) }';
  expect(run({ src }, "app.main")).toMatchObject({ ok: true, value: { tag: "ok", value: "7" } });
});
