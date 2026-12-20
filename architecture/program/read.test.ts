import { compactReads, expandReads } from "./read-view";
import { expect, test } from "bun:test";
import { compile } from "./check";
import { run } from "./run";
import { reviewFailures } from "./review";
const explicit = await Bun.file("examples/methods.tenon").text();
const bare = (await Bun.file("../types/concise.tenon").text()).replace(
  "module concise",
  "module methods",
);
const app = (call: string, mode = "read") => ({
  app: "module app fn inspect(self: " + mode + ' String) {} fn main(){ var s = "x" ' + call + " }",
});
test("only the source spelling changes for method and generic calls", () => {
  expect(compile({ explicit }, "explicit").accepted).toBe(true);
  expect(compile({ bare }, "explicit")).toMatchObject({
    accepted: false,
    error: { code: "receiver_mode" },
  });
  const r = compile({ bare });
  if (!r.accepted) throw Error(r.error.message);
  expect(
    r.reports
      .flatMap((x) => x.bindings)
      .filter((b) => b.implicit)
      .map((b) => [b.mode, b.target]),
  ).toEqual([
    ["read", "Indexed.T.index"],
    ["read", "methods.size"],
  ]);
  expect(reviewFailures({ src: explicit }, { src: bare })).toEqual({ valid: true, changes: [] });
  expect(run({ src: explicit }, "methods.main")).toEqual(run({ src: bare }, "methods.main"));
});
test("upgrade fails closed even for mutable owned receivers", () => {
  for (const access of ["edit", "take"]) {
    for (const call of ["s.inspect()", "read s.inspect()"]) {
      const after = app(call, access);
      expect(compile(after)).toMatchObject({
        accepted: false,
        error: { code: "receiver_mode", message: expect.stringContaining(access) },
      });
      expect(reviewFailures(app(call), after)).toMatchObject({ valid: false, snapshot: "after" });
    }
    expect(reviewFailures(app("s.inspect()"), app(access + " s.inspect()", access))).toMatchObject({
      changes: [
        { kind: "receiver_binding", before: [{ mode: "read" }], after: [{ mode: access }] },
      ],
    });
  }
});
test("a read receiver grants no permission to later arguments or moved places", () => {
  for (const prefix of ["", "read "]) {
    for (const mode of ["edit", "take"]) {
      const src =
        "module app fn pair(self: read String, other: " +
        mode +
        ' String) {} fn main(){var s = "a" ' +
        prefix +
        "s.pair(" +
        mode +
        " s)}";
      expect(compile({ src })).toMatchObject({ accepted: false, error: { code: "conflict" } });
    }
    expect(
      compile({
        app:
          app("take s.inspect() " + prefix + "s.peek()", "take").app +
          " fn peek(self: read String) {}",
      }),
    ).toMatchObject({ accepted: false, error: { code: "ended" } });
  }
  expect(
    compile({ bare: bare.replace("position(read counter)", "position(counter)") }),
  ).toMatchObject({ accepted: false, error: { code: "mode" } });
  expect(compile({ bare: bare.replace("x.index()", "x.size()") })).toMatchObject({
    accepted: false,
    error: { code: "unknown_method" },
  });
});
test("extensions do not win by authority or import order", () => {
  const a = "module a pub fn rank(self: read String) -> U64 {return 1}";
  const b = "module b pub fn rank(self: take String) -> U64 {return 2}";
  const src = (use: string) => ({
    a,
    b,
    app: "module app import a import b " + use + ' fn main() -> U64 {val s = "x" return s.rank()}',
  });
  expect(run(src("use a.rank"))).toMatchObject({ value: "1" });
  for (const use of ["use a.rank use b.rank", "use b.rank use a.rank"])
    expect(compile(src(use))).toMatchObject({
      accepted: false,
      error: { code: "ambiguous_method" },
    });
  expect(compile(src("use b.rank"))).toMatchObject({
    accepted: false,
    error: { code: "receiver_mode" },
  });
  expect(
    reviewFailures(src("use a.rank"), { ...src("use b.rank"), b: b.replace("take", "read") }),
  ).toMatchObject({
    changes: [
      { kind: "receiver_binding", before: [{ target: "a.rank" }], after: [{ target: "b.rank" }] },
    ],
  });
});
test("a new import cannot steal the receiver, a module remains callable without a local", () => {
  const s = "module s pub fn inspect() {}";
  const files = { s, app: app("s.inspect()").app.replace("module app", "module app import s") };
  expect(compile(files)).toMatchObject({ accepted: false, error: { code: "receiver_collision" } });
  expect(
    compile({ ...files, app: files.app.replace("s.inspect()", "read s.inspect()") }).accepted,
  ).toBe(true);
  expect(compile({ ...files, app: files.app.replace("var s", "var x") }).accepted).toBe(true);
});
test("Error and postfix propagation use the same lowering", async () => {
  const model = await Bun.file("examples/model.tenon").text();
  for (const src of [
    model.replace("Error.code(read x)", "x.code()"),
    model.replace("identify(read e)", "e.code()"),
  ])
    expect(run({ model: src }, "model.issue_code")).toMatchObject({ value: "ROW001" });
  const src =
    'module app pub enum Issue { Bad } fn probe(self: read String) -> Result<U64, Issue> {return ok(7)} fn main() -> Result<U64, Issue> {val s="x" val n=s.probe()? return ok(n)}';
  expect(run({ src })).toMatchObject({ value: { tag: "ok", value: "7" } });
});
test("strict review projection uses checked sites, leaves strings untouched and never upgrades", () => {
  expect(expandReads({ src: bare })).toEqual({ accepted: true, files: { src: explicit } });
  expect(expandReads({ src: explicit })).toEqual({ accepted: true, files: { src: explicit } });
  const files = app("s.inspect() s.inspect()");
  files.app = files.app.replace('"x"', '"s.inspect()"');
  expect(expandReads(files)).toEqual({
    accepted: true,
    files: {
      app: files.app.replace(" s.inspect() s.inspect()", " read s.inspect() read s.inspect()"),
    },
  });
  expect(expandReads(app("s.inspect()", "edit"))).toMatchObject({
    accepted: false,
    error: { code: "receiver_mode" },
  });
});
test("compact only checked dot reads, retaining explicit disambiguation and comments", () => {
  expect(compactReads({ src: explicit })).toEqual({ accepted: true, files: { src: bare } });
  const files = {
    s: "module s pub fn inspect() {}",
    app: app("read s.inspect()").app.replace("module app", "module app import s"),
  };
  expect(compactReads(files)).toEqual({ accepted: true, files });
  const comment = app("read // note\ns.inspect()");
  expect(compactReads(comment)).toEqual({ accepted: true, files: comment });
});
