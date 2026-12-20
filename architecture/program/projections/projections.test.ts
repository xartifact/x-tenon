import { test, expect } from "bun:test";
import { build } from "../views/model";
import { pair } from "../records/tasks";
import { tasks } from "./tasks";
import { identity, join, reader, matrix, cost } from "./report";
import { grade } from "./replay";
import { printFn } from "../../syntax/parse";
import { readModule } from "../parse";
function accept(files: Record<string, string>) {
  const c = build(files, "paths");
  if (!c.accepted) throw Error(JSON.stringify(c.error));
  return c;
}
function reject(files: Record<string, string>, code: string) {
  expect(build(files, "paths")).toMatchObject({ accepted: false, error: { code } });
}
const cut = tasks[0].files.lib.replace("from p.head", "from p.tail");
test("a whole read needs every field, even when the result borrows just one", () => {
  const app = tasks[0].files.app
    .replace(" release(take a)\n", "")
    .replace(" return n", " release(take a)\n return n");
  reject({ lib: cut, app }, "conflict");
  const fixed = app.replace(" release(take b)\n", "").replace(" val n", " release(take b)\n val n");
  const c = accept({ lib: cut, app: fixed });
  expect(c.invoke("app.run", [false]).value).toBe(99n);
  expect(c.summaries.find((s) => s.fn === "lib.cut")?.sources).toEqual([1]);
  reject({ lib: cut.replace("from p.tail", "from p") }, "source");
  reject({ lib: cut.replace("from p.tail", "") }, "public_origins");
  reject({ lib: cut.replace("read Pair", "take Pair") }, "record_mode");
});
test("named destructuring reads only the selected field and never consumes it", () => {
  const c = accept({ lib: join, app: reader });
  expect(c.invoke("app.run", [false]).value).toBe(98n);
  reject({ lib: join, app: reader.replace("{ tail }", "{ head, tail }") }, "conflict");
  reject({ lib: join, app: reader.replace("{ tail }", "{ tail, tail }") }, "binding");
  reject({ lib: join, app: reader.replace("{ tail }", "{ missing }") }, "field");
  reject({ lib: join, app: reader.replace("release(take a)", "release(take tail)") }, "not_owned");
  expect(
    accept({ lib: join, app: reader.replace("val n", "val again = byte(q.tail,0) val n") }).invoke(
      "app.run",
      [true],
    ).value,
  ).toBe(98n);
});
test("early return sees the view, fallthrough can consume its root and never reaches the early read", () => {
  const app = reader
    .replace(" val q = lib.route(p, flag)", " if flag { return byte(p.head,0) }")
    .replace("= q", "= p");
  const c = accept({ lib: pair, app });
  expect([true, false].map((x) => c.invoke("app.run", [x]).value)).toEqual([119n, 98n]);
  reject({ lib: pair, app: app.replace(" if flag", " release(take b) if flag") }, "conflict");
  const lazy = app.replace("byte(p.head,0)", "byte(p.head,9)");
  const r = accept({ lib: pair, app: lazy });
  expect(r.invoke("app.run", [false]).value).toBe(98n);
  expect(() => r.invoke("app.run", [true])).toThrow();
});
test("field summaries union only reachable return origins and catch escapes in either arm", () => {
  expect(accept({ lib: join }).summaries.at(-1)?.fields).toEqual({ head: [0, 1], tail: [1] });
  reject(tasks[1].files, "field_origin");
  reject(tasks[2].files, "conflict");
  for (const arm of ["Pair(p.head, p.tail)", "Pair(p.tail, p.tail)"]) {
    const lib = join
      .replace(" if flag", ' val local = "bad" if flag')
      .replace(arm, "Pair(local,p.tail)");
    reject({ lib }, "local_escape");
  }
  expect(matrix()).toEqual({ safe: 16, blocked: 48 });
});
test("identity shorthand preserves provenance, including through forwarding", () => {
  const lib = identity + " fn relay(q: read Pair) -> view Pair {return forward(q)}";
  expect(accept({ lib }).summaries.at(-1)?.fields).toEqual({ head: [0], tail: [1] });
  reject({ lib: identity.replace("Pair(p.head, p.tail)", "Pair(p.tail,p.head)") }, "field_origin");
  expect(cost(16)).toEqual({ fields: 16, explicitChars: 177, shortChars: 6 });
  const f = readModule(join, true, true, true).functions.get("route")!;
  expect(printFn(f, "typed")).toContain("from (head: p.head | p.tail, tail: p.tail)");
  expect(build({ lib: identity }, "fields").accepted).toBe(false);
});
test("private forwarding and nominal checks survive argument reversal", () => {
  const lib =
    pair +
    " fn reverse(a: read Pair,b: read Pair) -> view Pair {return Pair(b.tail,a.head)} pub fn route(p: read Pair,flag: Bool) -> view Pair from (head: p.tail, tail: p.head) {return reverse(p,p)}";
  const c = accept({ lib });
  expect(c.summaries[1].fields).toEqual({ head: [3], tail: [0] });
  expect(c.summaries[2].fields).toEqual({ head: [1], tail: [0] });
  const app = reader
    .replace("import lib", "import lib import other")
    .replace("lib.make", "other.make");
  reject({ lib: join, other: pair.replace("module lib", "module other"), app }, "record_argument");
});
test("no unverified generic, optional or mutable escape routes", () => {
  for (const name of ["Option<Pair>", "Vec<Pair>", "Pair?"])
    reject({ lib: cut.replace("read Pair", "read " + name) }, "parameter");
  reject({ lib: cut.replace("read Pair", "edit Pair") }, "record_mode");
  reject(
    { lib: pair + " pub fn store(p: read Pair) -> Option<Pair> {return some(p)}" },
    "signature",
  );
  reject(
    { lib: join, app: reader.replace("val q = lib.route(p, flag)", "val q = p") },
    "whole_value",
  );
});
test("grading detects deleted releases and damaged API bodies", () => {
  const app = reader.replace("release(take a)", "");
  expect(() => grade(1, JSON.stringify({ lib: join, app }))).toThrow();
  expect(() =>
    grade(1, JSON.stringify({ lib: join.replace("if flag", "if true"), app: reader })),
  ).toThrow();
});
test("an intact identity result may be forwarded directly but the shorthand never authorizes swapping", () => {
  const direct = identity.replace("return Pair(p.head, p.tail)", "return p");
  const c = accept({ lib: direct });
  const x = new Uint8Array(4),
    y = new Uint8Array(5);
  const v = c.invoke("lib.forward", [x, y]).value;
  if (typeof v !== "object" || !("head" in v)) throw Error("expected projections");
  expect(v.head.shares(x, 0) && v.tail.shares(y, 0)).toBe(true);
  reject({ lib: direct.replace("return p", "return Pair(p.tail,p.head)") }, "field_origin");
  reject(
    { lib: direct.replace("return p", 'val x = "abc" val q = Pair(x,p.tail) return q') },
    "local_escape",
  );
});
