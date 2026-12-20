import { analyze } from "./check";
import assert from "node:assert/strict";

const app = await Bun.file("examples/app.tenon").text();
const catalog = await Bun.file("examples/catalog.tenon").text();
const ownership = await Bun.file("examples/ownership.tenon").text();
const result = analyze({ app, catalog, ownership });
assert(result.accepted && result.reports);
const traces = (fn: string) => result.reports!.find((r) => r.fn === fn)!.traces;
assert.deepEqual(
  traces("app.count").map((t) => t.path),
  [
    ["while.yes", "err"],
    ["while.yes", "ok", "match.some", "if.yes"],
    ["while.yes", "ok", "match.some", "if.no"],
    ["while.yes", "ok", "match.none"],
    ["while.no"],
  ],
);
assert.deepEqual(traces("catalog.normalize")[0].path, ["none"]);
assert.equal(traces("ownership.send").length, 2);
for (const t of traces("ownership.send")) {
  assert("drops" in t && t.drops);
  assert.deepEqual(t.drops.map((x) => x.split("_")[0]).sort(), ["buffer", "label"]);
}
assert.deepEqual(
  traces("ownership.send").map((t) => "moves" in t && t.moves?.length),
  [1, 2],
);
let count = 0;
function reject(code: string, src: string, line?: number) {
  const r = analyze({ catalog, test: src });
  assert.equal(r.error?.code, code, JSON.stringify(r.error) + " in " + src);
  assert.equal(r.error?.file, "test");
  if (line) assert.equal(r.error?.line, line);
  count++;
}
reject("private", app.replace("catalog.lookup", "catalog.available"));
reject("import", "module test fn f(){catalog.available(1)}");
reject("coverage", app.replace("none => {}", ""));
reject("coverage", app.replace("none => {}", "some(other) => {}"));
reject("coverage", app.replace("try catalog.lookup", "catalog.lookup"));
reject("type", app.replace("id < limit", "id"));
reject(
  "propagation",
  app
    .replace("Result<U64, LookupError>", "Result<U64, Other>")
    .replace("fn identity", "pub enum Other { Bad } fn identity"),
);
reject("copy_bound", app.replace("identity(hits)", 'identity("hits")'));
reject("legacy_binding", app.replace("val found", "let found"), 11);
reject("assignment", app.replace("var hits", "val hits"));
reject("conflict", ownership.replace("read label", "read buffer"), 9);
reject("immutable", ownership.replace("var buffer", "val buffer"), 9);
reject("ended", ownership.replace("consume(take payload)", "consume(take label)"), 12);
reject("mode", ownership.replace("take payload", "payload"));
reject("loop_move", ownership.replace("if skip { return", "while skip {"));
const unit = (s: string) => "module test\n" + s;
reject(
  "loop_move",
  unit("fn test(x: take String) -> Bool {return true} fn f(s: take String){while test(take s) {}}"),
);
reject("not_owned", unit("fn f(x: read String){val y = take x}"));
reject("missing_return", unit("fn f(b: Bool) -> U64 {if b {return 1}}"));
reject("unreachable", unit("fn f() -> U64 {return 1 return 2}"));
reject("unknown", unit("fn f() -> U64 {if true {val x = 1} return x}"));
reject(
  "propagation",
  unit(
    "import catalog fn g() -> U64? {return none} fn f() -> Result<U64?, LookupError> {val y = try g() return ok(some(y))}",
  ),
);
reject("field", app.replace("user.id", "user.name"));
reject("error_type", app.replace("Result<U64, LookupError>", "Result<U64, U64>"));
reject("need_mode", unit("fn f(x: U64?) {}"));
reject("variant", unit("import catalog fn f() -> LookupError {return LookupError.Typo}"));
reject("constructor", unit("fn f() -> U64? {return err(4)}"));
reject("range", unit("fn f() -> U64 {return 18446744073709551616}"));
reject("budget", unit("fn f() {" + "if true {} ".repeat(7) + "}"));
reject("ended", unit("fn f(x: take String,b: Bool){if b {val y = take x} val z = take x}"));
assert(
  analyze({
    test: unit("fn f(x: take String,b: Bool){if b {val y = take x} else {val z = take x}}"),
  }).accepted,
);
assert(
  analyze({ test: unit("fn g(x: edit String) {} fn f(x: edit String){g(edit x) g(edit x)}") })
    .accepted,
);
assert(analyze({ test: unit("fn f() -> Bool {return 1 + 2 == 2 + 1}") }).accepted);
console.log(
  result.reports.length +
    " example functions, 3 additional valid programs, " +
    count +
    " expected rejections",
);
