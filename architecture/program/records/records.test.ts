import { test, expect } from "bun:test";
import { build } from "../views/model";
import { readModule } from "../parse";
import { printFn } from "../../syntax/parse";
import { pair, client, decl, wide, tasks } from "./tasks";
import { compare } from "./report";
import { grade } from "./replay";
function bad(lib: string, code: string, app?: string) {
  const result = build(app ? { lib, app } : { lib }, "fields");
  expect(result).toMatchObject({ accepted: false, error: { code } });
}
test("projection protects the right root through reborrowing and reversed positions", () => {
  const c = build({ lib: pair, app: client }, "fields");
  if (!c.accepted) throw Error(JSON.stringify(c.error));
  expect(c.invoke("app.run").value).toBe(99n);
  expect(c.summaries[1].ops).toContain("loan child read a");
  bad(pair, "conflict", client.replace("make(b, a)", "make(b, b)"));
  bad(pair, "conflict", client.replace("val n", "val stale = byte(p.head,0) val n"));
  bad(pair, "whole_value", client.replace("val n", "val alias = p val n"));
  bad(pair, "not_owned", client.replace("take b", "take p.tail"));
  bad(pair, "field", client.replace("p.tail", "p.missing"));
  bad(pair, "mutable_view", client.replace("val p", "var p"));
});
test("multi-source ABI includes the origin of each field", () => {
  bad(pair.replace(" from (head: x, tail: y)", ""), "public_origins");
  bad(pair.replace("tail: y", "tail: x"), "field_origin");
  bad(pair.replace("tail: y", "unknown: y"), "field_contract");
  bad(pair.replace("tail: y", "tail: y | y"), "field_contract");
  bad(pair.replace("tail: y", "tail: z"), "field_contract");
  bad(pair.replace("tail: y", "head: y"), "source");
  bad(pair.replace("tail: y", "tail: x | y"), "conflict", client);
  bad(wide, "conflict", tasks[2].files.app);
});
test("local, literal, owned, nested and self-referential records cannot escape", () => {
  bad(tasks[1].files.lib, "local_escape");
  bad(pair.replace("slice(x,", 'slice("abcd",'), "temporary_view");
  bad(pair.replace("view Pair from (head: x, tail: y)", "Pair"), "record_signature");
  bad(decl.replace("tail: Bytes", "tail: Pair"), "expected");
  bad(decl.replace("tail: Bytes", "tail: edit Bytes"), "expected");
  bad(decl.replace("view struct", "struct"), "data");
  bad(pair.replace("slice(x, 0, 2)", "Pair(x,y)"), "type");
});
test("one source infers, private forwarding substitutes positions, formatting preserves contract", () => {
  const lib =
    decl +
    "pub fn one(x: read Bytes) -> view Pair {return Pair(x,x)} fn swap(x: read Bytes,y: read Bytes) -> view Pair {return make(y,x)} " +
    pair.slice(decl.length);
  const c = build({ lib }, "fields");
  if (!c.accepted) throw Error(JSON.stringify(c.error));
  expect(c.summaries.find((s) => s.fn === "lib.one")?.fields).toEqual({ head: [0], tail: [0] });
  expect(c.summaries.find((s) => s.fn === "lib.swap")?.fields).toEqual({ head: [1], tail: [0] });
  expect(printFn(readModule(wide, true, true).functions.get("make")!, "typed")).toContain(
    "from (head: x, tail: x | y)",
  );
  expect(build({ lib }).accepted).toBe(false);
});
test("all combinations of source sets, fields, owners and operations", () => {
  expect(compare()).toEqual({ safeBoth: 8, onlyFields: 16, unsafeBoth: 48 });
});
test("shared backing store with disjoint host inputs, empty views and runtime bounds", () => {
  const buf = new Uint8Array(20),
    a = buf.subarray(2, 6),
    b = buf.subarray(10, 14);
  const c = build({ lib: pair.replace("slice(x, 0, 2)", "slice(x, 4, 4)") }, "fields");
  if (!c.accepted) throw Error(JSON.stringify(c.error));
  const { value, stats } = c.invoke("lib.make", [a, b]);
  if (typeof value !== "object" || !("head" in value)) throw Error("expected Pair");
  expect(value.head.shares(a, 4)).toBe(true);
  expect(value.tail.shares(b, 1)).toBe(true);
  expect(value.tail.shares(a, 1)).toBe(false);
  expect(stats.owners).toBe(0);
  expect(() => value.head.byte(0n)).toThrow();
  expect(() => c.invoke("lib.make", [a, b.subarray(0, 3)])).toThrow();
});
test("grader rejects constant behavior and extra modules", () => {
  expect(() =>
    grade(1, JSON.stringify({ lib: wide.replace("pick(flag, x, y)", "pick(true, x, y)") })),
  ).toThrow();
  expect(() => grade(2, JSON.stringify({ lib: wide, app: client }))).toThrow();
});
test("the documented program releases b before projecting tail", async () => {
  const lib = await Bun.file("records/lib.tenon").text(),
    app = await Bun.file("records/app.tenon").text();
  const c = build({ lib, app }, "fields");
  if (!c.accepted) throw Error(JSON.stringify(c.error));
  expect(c.invoke("app.run").value).toBe(99n);
  const ops = c.summaries.find((s) => s.fn === "app.run")!.ops;
  expect(ops.indexOf("drop b")).toBeLessThan(ops.indexOf("use p.tail"));
  expect(build({ lib, app }, "whole").accepted).toBe(false);
});
