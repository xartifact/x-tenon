import { expect, test } from "bun:test";
import { run } from "./run";
import { compile } from "./check";
const recovery = await Bun.file("examples/recovery.tenon").text();
const catalog = await Bun.file("examples/catalog.tenon").text();
const files = { catalog, recovery };
function probe(expression: string, out = "U64") {
  return run(
    { catalog, recovery: recovery + "\nfn probe() -> " + out + " {return " + expression + "}" },
    "recovery.probe",
  );
}
test("compare match, propagation, and recovery", () => {
  for (const [id, value] of [
    [0, "400"],
    [1, "0"],
    [2, "2"],
  ] as const) {
    for (const name of ["explicit", "local"])
      expect(probe(name + "(" + id + ")")).toMatchObject({ ok: true, value });
    expect(probe("forward(" + id + ")", "Result<U64, LookupError>")).toMatchObject({
      ok: true,
      value: id === 0 ? { tag: "err", value: "LookupError.Denied" } : { tag: "ok", value },
    });
  }
});
test("pending argument drops before recovery and outer borrow", () => {
  const r = run(files, "recovery.main");
  expect(r).toMatchObject({ ok: true, value: "400" });
  expect(r.events?.map((e) => [e.fn, e.action, e.id])).toEqual(
    [
      ["create", 1],
      ["own", 1],
      ["create", 2],
      ["own", 2],
      ["take", 2],
      ["drop", 2],
      ["read", 1],
      ["drop", 1],
    ].map((pair) => ["recovery.main", ...pair]),
  );
  const c = compile(files);
  if (!c.accepted) throw Error(c.error.message);
  expect(c.reports.find((r) => r.fn === "recovery.main")!.routes).toEqual([
    {
      at: recovery.indexOf("forward(0)?") + 10,
      operator: "?",
      type: "LookupError",
      destination: recovery.indexOf("try {\n"),
    },
  ]);
  expect(
    run(
      { catalog, recovery: recovery.replace("inspect(read buffer)", "inspect(read payload)") },
      "recovery.main",
    ),
  ).toMatchObject({ phase: "check", error: { code: "ended" } });
});
test("nearest matching boundary and handler failures", () => {
  const inner = "try { forward(0)? } catch (e: LookupError) { 7 }";
  expect(probe("try { " + inner + " + forward(2)? } catch (e: LookupError) { 8 }")).toMatchObject({
    value: "9",
  });
  expect(
    probe(
      "try { try { forward(0)? } catch (e: LookupError) { forward(0)? } } catch (e: LookupError) { 8 }",
    ),
  ).toMatchObject({ value: "8" });
  expect(
    probe("try { ok(forward(0)?) } catch (e: LookupError) { err(e) }", "Result<U64, LookupError>"),
  ).toMatchObject({ value: { tag: "err", value: "LookupError.Denied" } });
});
test("a catch only handles explicitly routed failures of its enum", () => {
  for (const [expr, code] of [
    ["try { forward(0) } catch (e: LookupError) { 4 }", "unused_catch"],
    ["try { forward(0)? } catch (e: LookupError) { false }", "type"],
    ["try { forward(0)? } catch (e: User) { 4 }", "error_type"],
    ["try { try forward(0) } catch (e: LookupError) { 4 }", "propagation"],
    ["try { forward(2)? - 3 } catch (e: LookupError) { 4 }", "overflow"],
  ]) {
    expect(probe(expr)).toMatchObject({ ok: false, error: { code } });
  }
});
test("nonmatching errors skip the inner boundary and none stays optional", () => {
  const src =
    "module extra import catalog pub enum Other { Bad } fn other() -> Result<U64, Other> {return err(Other.Bad)} fn lookup() -> Result<U64, LookupError> {return err(LookupError.Denied)} ";
  const main =
    "fn main() -> U64 {return try { try { lookup()? + other()? } catch (e: Other) { 1 } } catch (e: LookupError) { 2 }}";
  expect(run({ catalog, src: src + main }, "extra.main")).toMatchObject({ value: "2" });
  expect(
    run(
      {
        catalog,
        src:
          src +
          "fn absent() -> U64? {return none} fn main() -> U64? {return some(try { absent()? + lookup()? } catch (e: LookupError) { 1 })}",
      },
      "extra.main",
    ),
  ).toMatchObject({ value: { tag: "none" } });
});
