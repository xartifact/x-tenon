import { test, expect } from "bun:test";
import { compile } from "./check";
import { agentReport, run } from "./run";
import { reviewFailures } from "./review";
const model = await Bun.file("examples/model.tenon").text();
const reject = (text: string, code: string) =>
  expect(compile({ model: text })).toMatchObject({ accepted: false, error: { code } });
test("one generic projection for record, ordinary enum and owned error", () => {
  expect(run({ model }, "model.main")).toMatchObject({ ok: true, value: "31" });
  expect(
    run({ model: model.replace("Change.Insert(11)", "Change.Reset") }, "model.main"),
  ).toMatchObject({ value: "20" });
  expect(run({ model }, "model.unpack")).toMatchObject({ value: "11" });
  const r = compile({ model });
  if (!r.accepted) throw Error(r.error.code);
  expect(r.reports.find((f) => f.fn === "model.main")!.protocolUses.sort()).toEqual([
    "Located.Change.line",
    "Located.Issue.line",
    "Located.Row.line",
  ]);
});
test("derived and explicit implementations feed generic code and diagnostic export", () => {
  expect(run({ model }, "model.issue_code")).toMatchObject({ value: "ROW001" });
  for (const [name, code] of [
    ["unavailable", "NET001"],
    ["rejected", "ROW001"],
  ]) {
    expect(agentReport({ model }, "model." + name)).toMatchObject({ diagnostic: { code } });
  }
  const src = model + " fn probe() -> Code { val s = Status.Busy return identify(read s) }";
  expect(run({ model: src }, "model.probe")).toMatchObject({ value: "NET002" });
});
test("read-only generic call does not consume a captured error or its resource", async () => {
  const payload = await Bun.file("examples/payload.tenon").text();
  const src =
    payload +
    `
 impl Located for FileError { line = line }
 fn probe() -> Result<U64, FileError> {
   match parse(8) {
     ok(n) => { return ok(n) }
     err(e) => {
       val code = model.identify(read e)
       val line = model.position(read e)
       return err(e)
     }
   }
 }`;
  const r = run(
    { payload: src.replace("module payload", "module payload import model"), model },
    "payload.probe",
    100000,
    true,
  );
  expect(r).toMatchObject({ diagnostic: { code: "CFG001", fields: { line: "8" } } });
  expect(r.events?.filter((e) => e.action === "drop").length).toBe(1);
});
test("protocol requirements, not matching field names, enable calls", () => {
  reject(model.replace("impl Located for Row { line = index }", ""), "missing_impl");
  reject(model.replace("line = index", "line = nothing"), "member_type");
  reject(model.replace("line = index", ""), "missing_member");
  reject(model.replace("line = index", "line = index, other = index"), "extra_member");
  reject(model.replace("position(read row)", "position(take row)"), "mode");
  reject(model.replace("Located.line(read x)", "Error.code(read x)"), "unbound_member");
  reject(
    model.replace(
      "pub protocol Located { line: U64 }",
      "pub protocol Located { line: U64, column: U64 }",
    ),
    "missing_member",
  );
  reject(model.replace("line = index", "line = 18446744073709551616"), "range");
});
test("type owner and uniqueness checks include generated implementations", () => {
  reject(model + " impl Located for Row {line = index}", "duplicate_impl");
  reject(model + ' impl Error for Issue {code = "ROW002"}', "duplicate_impl");
  reject(model.replace("NET001", "ROW001"), "duplicate_code");
  expect(
    compile({ model, foreign: "module foreign import model impl Located for Row {line = index}" }),
  ).toMatchObject({ error: { code: "impl_owner", file: "foreign" } });
});
test("adding a variant requires updating both dispatch and match", () => {
  const next = model.replace("Insert(line: U64), Reset", "Insert(line: U64), Reset, Delete");
  reject(next, "impl_coverage");
  const partial = next.replace("Reset => 0", "Reset => 0, Delete => 1");
  reject(partial, "coverage");
  reject(model.replace("Insert(n) =>", "Insert =>"), "pattern_arity");
  expect(
    compile({ model: partial.replace("Reset => {", "Delete => {return 1} Reset => {") }).accepted,
  ).toBe(true);
});
test("unchanged function signatures can hide changed projection semantics", () => {
  const next = model.replace("line = index", "line = 0");
  expect(reviewFailures({ model }, { model: next }).changes).toContainEqual(
    expect.objectContaining({
      kind: "implementation",
      id: "Located.Row.line",
      users: ["model.main"],
    }),
  );
  expect(run({ model: next }, "model.main")).toMatchObject({ value: "24" });
  expect(
    reviewFailures({ model }, { model: model.replace("NET001", "NET003") }).changes,
  ).toContainEqual(expect.objectContaining({ kind: "implementation", id: "Error.Status.code" }));
});

test("tagged values cannot be silently flattened into legacy label-only conversions", () => {
  reject(model + " pub errors Group = Status | Change", "error_source");
  reject(model + " map Status -> Change { Offline => Insert, Busy => Reset }", "error_source");
});
test("a protocol is reusable across modules, but a missing import cannot supply it", () => {
  const lib =
    "module lib pub protocol Named { id: U64 } pub fn key_of<T: Named>(x: read T) -> U64 { return Named.id(read x) }";
  const app =
    "module app import lib pub struct Label { key: U64 } impl Named for Label { id = key } fn main() -> U64 {val a = Label(10) return lib.key_of(read a)}";
  for (const files of [
    { app, lib },
    { lib, app },
  ])
    expect(run(files, "app.main")).toMatchObject({ value: "10" });
  expect(compile({ lib, app: app.replace("import lib", "") })).toMatchObject({
    error: { code: "unknown_protocol" },
  });
});
