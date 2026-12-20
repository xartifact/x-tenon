import { test, expect } from "bun:test";
import { checkFiles } from "../frontend/check";
import { reader, stream, scale, tasks } from "./tasks";
import { renames, consumer } from "./report";
import { bad } from "../optional/types";
import { inspect } from "./grade";

test("renaming and changing input order preserve branch results and diagnostic ownership", () => {
  const rows = renames();
  expect(rows.reduce((n, r) => n + r.paths, 0)).toBe(96);
  expect(rows.reduce((n, r) => n + r.invalidations, 0)).toBe(24);
});
test("all branch functions are checked, multiple consumers and same-named entries coexist", () => {
  const second = reader.replace("module reader", "module desk");
  const pair = reader + "\n" + reader.slice(reader.indexOf("pub fn")).replace("inspect(", "other(");
  const c = checkFiles({ stream, scale, reader: pair, second });
  for (const name of ["reader.inspect", "reader.other", "desk.inspect"])
    expect(c.invokeBranch!(name, false, false).value).toBe(102n);
  expect(() => c.invokeBranch!("desk.unknown", false, false)).toThrow();
  expect(
    checkFiles({ stream, scale, reader, other: second.replace("take prefix", "take data") }),
  ).toMatchObject({ status: "invalid", error: { file: "other", code: "conflict" } });
});
test("the linked ordinary implementation executes rather than assuming a return constant", () => {
  const c = checkFiles({ stream, scale: scale.replace("advance(5)", "advance(29)"), reader });
  expect(c.invokeBranch!("reader.inspect", false, false)).toMatchObject({
    value: 126n,
    scalarCalls: ["scale.encode"],
  });
  expect(c.invokeBranch!("reader.inspect", true, false).scalarCalls).toEqual([]);
  expect(c.invokeBranch!("reader.inspect", false, true).scalarCalls).toEqual([]);
  expect(checkFiles({ stream, scale: scale.replace("var s", "val s"), reader }).status).toBe(
    "invalid",
  );
  expect(
    checkFiles({
      stream,
      scale: scale.replace("impl Ranked for Score { rank = points }", ""),
      reader,
    }).status,
  ).toBe("invalid");
});
test("projection across expanded origins rejects an unchanged caller", () => {
  expect(checkFiles(tasks[1].files as Record<string, string>)).toMatchObject({
    status: "invalid",
    error: { code: "conflict", file: "reader" },
  });
  expect(checkFiles({ stream: stream.replace("body: y", "body: x"), reader, scale })).toMatchObject(
    { status: "invalid", error: { code: "field_origin", file: "stream" } },
  );
  expect(
    checkFiles({ stream: stream.replace("Frame?", "Option<Frame>"), reader, scale }).invokeBranch!(
      "reader.inspect",
      false,
      false,
    ).value,
  ).toBe(102n);
});
test("error tag resolution checks visibility, nominal identity and declared membership", () => {
  for (const member of ["Malformed", "Offline"]) {
    const c = checkFiles({
      stream: stream.replace("Fault.Malformed", "Fault." + member),
      consumer,
    });
    const r = c.invoke!("consumer.fetch", [false, true]);
    expect(r.value).toBe(bad);
    expect(r.stats.failure).toBe("stream.Fault." + member);
    expect(r.stats.events).toEqual(["drop backup", "drop header", "drop input"]);
  }
  expect(
    checkFiles({ stream: stream.replace("Fault.Malformed", "Fault.Unknown"), consumer }),
  ).toMatchObject({ status: "invalid", error: { code: "variant" } });
  expect(
    checkFiles({
      stream: stream + " pub enum Other { Malformed }",
      consumer: consumer.replace("Fault>", "Other>"),
    }),
  ).toMatchObject({ status: "invalid", error: { code: "propagation" } });
  const extra = "module extra pub enum Fault { Malformed }";
  expect(checkFiles({ stream, extra, consumer }).status).toBe("ok");
  expect(
    checkFiles({
      stream,
      extra,
      consumer: consumer.replace("import stream", "import stream import extra"),
    }),
  ).toMatchObject({ status: "invalid", error: { code: "ambiguous" } });
});
test("an owned U64 can enter a checked generic helper on a Result path", () => {
  const app = consumer
    .replace("import stream", "import stream import scale")
    .replace("ok(n)", "ok(scale.encode(n))");
  const c = checkFiles({ scale, stream, app });
  expect(c.invoke!("consumer.fetch", [false, false]).value).toBe(106n);
  expect(c.invoke!("consumer.fetch", [true, false]).value).toBe(86n);
  expect(c.invoke!("consumer.fetch", [true, true]).stats.failure).toBe("stream.Fault.Malformed");
  expect(
    checkFiles({ scale, stream, app: app.replace("scale.encode(n)", "scale.encode(input)") }),
  ).toMatchObject({ status: "invalid", error: { code: "type" } });
});
test("reject missing, incorrect and private targets even in non-default branches", () => {
  for (const [key, patch, code] of [
    ["scale", scale.replace("pub fn encode", "fn encode"), "private"],
    ["stream", stream.replace("pub fn decode", "fn decode"), "private"],
    ["reader", reader.replace("scale.encode(raw)", "scale.encode()"), "arity"],
    ["reader", reader.replace("scale.encode(raw)", "scale.missing(raw)"), "unknown"],
    ["reader", reader.replace("return 91", "return absent.code(91)"), "import"],
  ]) {
    expect(checkFiles({ scale, reader, stream, [key]: patch })).toMatchObject({
      status: "invalid",
      error: { code },
    });
  }
  expect(
    checkFiles({ scale, stream, reader, unused: "module extra fn broken() -> U64 {return nope}" })
      .status,
  ).toBe("invalid");
  expect(
    checkFiles({
      scale,
      stream,
      reader: reader.replace("scale.encode(raw)", "scale.readRank(raw)"),
    }),
  ).toMatchObject({ status: "invalid", error: { code: "private" } });
  expect(
    checkFiles({
      scale: scale.replace("fn readRank", "pub fn readRank"),
      stream,
      reader: reader.replace("scale.encode(raw)", "scale.readRank(raw)"),
    }),
  ).toMatchObject({ status: "unsupported", error: { code: "combination" } });
});
test("same enum with different module and function names has no fixed entry name", () => {
  const c = checkFiles({
    tag: "module label pub enum Color { Blue, Red(v: U64) } pub fn shade(c: Color) -> U64 { val n = match c { Red(x) => x Blue => 0 } return n }",
  });
  expect(c.invokeBranch!("label.shade", { tag: "Red", payload: 12n }).value).toBe(12n);
  expect(c.invokeBranch!("label.shade", { tag: "Blue" }).value).toBe(0n);
});
test("the grading oracle rejects behavior changes even with valid ownership", () => {
  const answer = {
    scale,
    reader: reader
      .replace("return 91", "return 37")
      .replace("return 37 }\n   val", "return 91 }\n   val"),
  };
  expect(() => inspect(0, JSON.stringify(answer))).toThrow();
});
test("a record parameter cannot be supplied as its internal Bytes slots", () => {
  const query = stream
    .replace("x: read Bytes, y: read Bytes", "p: read Frame")
    .replace("meta: x, body: y", "meta: p.meta, body: p.body")
    .replace("slice(x,", "slice(p.meta,")
    .replace("slice(y,", "slice(p.body,");
  expect(checkFiles({ stream: query }).status).toBe("ok");
  expect(checkFiles({ stream: query, reader, scale })).toMatchObject({
    status: "unsupported",
    error: { file: "reader", code: "profile" },
  });
});
