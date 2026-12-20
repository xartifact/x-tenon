import { test, expect } from "bun:test";
import { compile } from "./check";
import { agentReport, run } from "./run";
import { reviewFailures } from "./review";
const payload = await Bun.file("examples/payload.tenon").text();
function execute(entry: string, src = payload, diagnose = true) {
  const result = run({ payload: src }, "payload." + entry, 100000, diagnose);
  if (!result.ok || !("value" in result)) throw Error(JSON.stringify(result));
  return result;
}
function reject(src: string, code: string) {
  expect(compile({ payload: src })).toMatchObject({ accepted: false, error: { code } });
}
test("success has no error resource or diagnostic; disabling diagnostics preserves business result", () => {
  const ok = execute("success");
  expect(ok.value).toEqual({ tag: "ok", value: "42" });
  expect(ok.events).toEqual([]);
  expect(ok.diagnostic).toBeUndefined();
  const a = execute("main"),
    b = execute("main", payload, false);
  expect(a.value).toEqual({ tag: "err", value: "StartupProblem.Configuration" });
  expect(b.value).toEqual(a.value);
  expect(b.diagnostic).toBeUndefined();
  expect(b.events).toEqual(a.events);
  expect(a.events.filter((e) => e.action === "drop")).toEqual([
    { action: "drop", fn: "payload.config", place: "map", id: 1 },
  ]);
});
test("only allowlisted numeric fields are released, unknown codes fall back", () => {
  const r = execute("main");
  expect(JSON.stringify(r)).not.toContain("PRIVATE_PATH");
  expect(r.diagnostic).toMatchObject({
    code: "CFG001",
    fields: { line: "17", column: "3" },
    redacted: 1,
    action: "inspect_config_location",
    omitted: 0,
  });
  expect(r.diagnostic!.chain.map((x) => x.variant)).toEqual([
    "StartupProblem.Configuration",
    "ConfigProblem.BadInput",
    "FileError.InvalidFormat",
  ]);
  const alt = execute("main", payload.replace("CFG001", "CFG002"));
  expect(alt.diagnostic).toMatchObject({ fields: {}, redacted: 3, action: "inspect_error" });
  expect(execute("main", payload.replace("line, 3", "line, 0")).diagnostic!.action).toBe(
    "inspect_error",
  );
});
test("a transfer, recovery, rethrow or discarded local releases one resource", () => {
  const src =
    payload +
    `
 fn again() -> Result<U64, FileError> {return try {ok(parse(1)?)} catch (e: FileError) {err(e)}}
 fn discard() { val pending = parse(2) }
 fn matched() -> U64 {match parse(5) {ok(n) => {return n} err(e) => {return e.line}}}
 `;
  for (const [fn, place] of [
    ["direct", "result"],
    ["recover", "error"],
    ["again", "result"],
    ["discard", "pending"],
    ["matched", "e"],
  ]) {
    const r = execute(fn, src);
    expect(r.events.filter((e) => e.action === "drop").map((e) => e.place)).toEqual([place]);
    if (fn === "recover") expect(r.value).toBe("17");
    if (fn === "matched") expect(r.value).toBe("5");
    if (fn === "again") expect(r.diagnostic!.fields.line).toBe("1");
  }
});
test("reject escaping loans, duplicate transfers and handling a consumed Result twice", () => {
  reject(payload.replace("path: take String", "path: read String"), "payload_type");
  reject(payload.replace("take path", "read path"), "mode");
  reject(
    payload +
      " fn f(s: read String) -> Result<U64, FileError> {return err(FileError.InvalidFormat(take s,1,1))}",
    "not_owned",
  );
  reject(
    payload
      .replace("line: U64, column: U64", "other: take String, line: U64, column: U64")
      .replace("take path, line", "take path, take path, line"),
    "ended",
  );
  reject(
    payload.replace("return ok(pending?)", "val first = pending? return ok(pending?)"),
    "ended",
  );
  reject(payload.replace("error.line", "error.path"), "field");
  reject(payload.replace("line, 3", "line, false"), "type");
  reject(payload.replace("line, 3", "line"), "arity");
});
test("later argument termination drops earlier transferred resource", () => {
  const r = run({ payload: payload.replace("line, 3", "line, 0 - 1") }, "payload.direct");
  expect(r).toMatchObject({ ok: false, error: { code: "overflow" } });
  expect(r.events?.filter((e) => e.action === "drop").map((e) => e.place)).toEqual(["argument 0"]);
});
test("cause history retains origin and outer boundaries even when truncated", () => {
  let src = payload;
  let prior = "StartupProblem",
    call = "main";
  for (let n = 1; n <= 6; n++) {
    src +=
      "\npub enum Layer" +
      n +
      " { Configuration } map " +
      prior +
      " -> Layer" +
      n +
      " { Configuration => Configuration } fn layer" +
      n +
      "() -> Result<U64, Layer" +
      n +
      "> { return ok(" +
      call +
      "()?) }";
    prior = "Layer" + n;
    call = "layer" + n;
  }
  const d = execute(call, src).diagnostic!;
  expect(d.omitted).toBe(5);
  expect(d.chain.map((c) => c.variant)).toEqual([
    "Layer6.Configuration",
    "Layer5.Configuration",
    "Layer4.Configuration",
    "FileError.InvalidFormat",
  ]);
});
test("schema changes affect review even if the enclosing type name does not change", () => {
  reject(payload + ' pub error Other { Denied = "CFG001" }', "duplicate_code");
  const changed = payload.replace("path: take String", "private_path: take String");
  expect(reviewFailures({ payload }, { payload: changed }).changes).toContainEqual(
    expect.objectContaining({ kind: "payload", fn: "payload.parse" }),
  );
  expect(
    reviewFailures({ payload }, { payload: payload.replace("CFG001", "CFG011") }).changes,
  ).toContainEqual(expect.objectContaining({ kind: "payload", fn: "payload.direct" }));
});
test("grouping preserves owned data without creating a spurious cause", () => {
  const src =
    payload +
    " pub errors All = FileError | ConfigProblem fn group() -> Result<U64, All> { return ok(parse(4)?) }";
  const r = execute("group", src);
  expect(r.diagnostic!.chain.length).toBe(1);
  expect(r.diagnostic!.fields.line).toBe("4");
  expect(r.events.filter((e) => e.action === "drop").map((e) => e.place)).toEqual(["result"]);
});
test("agent view separates failed business results, values and private execution diagnostics", () => {
  const a = agentReport({ payload }, "payload.main");
  expect(a).toMatchObject({ ok: true, outcome: "failure", diagnostic: { code: "CFG001" } });
  expect(agentReport({ payload }, "payload.success")).toMatchObject({
    ok: true,
    outcome: "value",
    diagnostic: null,
  });
  const x = 'module x fn main(){panic("DO_NOT_EXPORT")}';
  const b = agentReport({ x }, "x.main");
  expect(b).toMatchObject({ ok: false, phase: "run", code: "panic" });
  expect(JSON.stringify([a, b])).not.toMatch(/PRIVATE_PATH|DO_NOT_EXPORT|events|conversions/);
});
