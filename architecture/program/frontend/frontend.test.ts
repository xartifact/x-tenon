import { test, expect } from "bun:test";
import { checkFiles } from "./check";
import { recognize, productionCount } from "./grammar";
import { spec } from "../conformance/tasks";
import { bad } from "../optional/types";
const load = (path: string) => Bun.file(path).text();
const lib = await load("frontend/lib.ten"),
  app = await load("frontend/app.ten");
const [meter, packet, client, enumeration] = [...spec.matchAll(/```tenon\n([\s\S]*?)```/g)].map(
  (r) => r[1],
);
test("all SPEC blocks go through one API independent of file names and ordering", () => {
  expect(productionCount).toBe(45);
  for (const [files, engine] of [
    [{ f: meter }, "ordinary"],
    [{ y: client, x: packet }, "borrow"],
    [{ x: packet, y: client }, "borrow"],
    [{ f: enumeration }, "branches"],
  ] as const) {
    expect(checkFiles(files)).toMatchObject({ status: "ok", engine, warnings: [] });
  }
});
test("migration is semantic and declaration order independent", () => {
  const old = lib.replace("-> Pair", "-> view Pair");
  const a = checkFiles({ lib, app }),
    b = checkFiles({ lib: old, app });
  expect(a.status).toBe("ok");
  expect(b.status).toBe("ok");
  expect(b.warnings).toEqual([
    { file: "lib", fn: "lib.make", code: "redundant_view", replacement: "-> Pair" },
  ]);
  expect(a.signatures).toEqual(b.signatures);
  expect(a.interfaces).toEqual(b.interfaces);
  const decl = "pub view struct Pair { head: Bytes, tail: Bytes }";
  expect(checkFiles({ lib: lib.replace(decl, "") + "\n" + decl, app }).interfaces).toEqual(
    a.interfaces,
  );
  expect(a.signatures?.["lib.make"]).toContain("-> Pair from");
  expect(a.signatures?.["lib.lookup"]).toContain("Result<Pair?, Issue>");
});
test("mixed bare and wrapped record returns, reversed roots and lazy execution", () => {
  const c = checkFiles({ lib, app });
  expect(c.invoke!("app.run", [false, false]).value).toBe(110n);
  expect(c.invoke!("app.run", [true, false]).value).toBe(88n);
  expect(c.invoke!("app.run", [false, true]).value).toBe(bad);
  expect(
    checkFiles({ lib: lib.replace("make(right, left)", "make(left, right)"), app }),
  ).toMatchObject({ status: "invalid", error: { code: "field_origin" } });
  expect(checkFiles({ lib: lib.replace("tail: left", "tail: left | right"), app })).toMatchObject({
    status: "invalid",
    error: { code: "conflict" },
  });
  expect(checkFiles({ lib: lib.replace(" from (head: x, tail: y)", ""), app })).toMatchObject({
    status: "invalid",
    error: { code: "public_origins" },
  });
});
test("core syntax catches malformed tokens, precedence and unrelated comparisons", () => {
  for (const x of [
    "1 == 2 ?: 0",
    "1 ?: 2 == 3",
    "p ? : x",
    "p ? . x",
    "1 < 2 < 3",
    "1;",
    "lib.Pair(1)",
    "_x",
    '"unterminated',
  ]) {
    expect(() => recognize("module a fn f() -> U64 { return " + x + " }")).toThrow();
  }
  for (const x of [
    "p?.tail ?: backup",
    "a ?: b ?: c",
    "a + b < c",
    "r?",
    "take make()",
    "valley",
    'take "x"',
  ]) {
    expect(() => recognize("module a fn f() -> U64 { return " + x + " }")).not.toThrow();
  }
  expect(checkFiles({ meter: meter.replace("var c", "val c") }).status).toBe("invalid");
  expect(checkFiles({ meter: meter.replace("edit c", "c") }).status).toBe("invalid");
  expect(checkFiles({ meter: meter.replace("var c", "let c") })).toMatchObject({
    status: "invalid",
    error: { line: 7 },
  });
});
test("ordinary strings and comments cannot select the view checker", () => {
  const c = checkFiles({
    x: 'module a // view struct Pair\nfn f() { val s = "view struct Pair // match ?. ?:" }',
  });
  expect(c).toMatchObject({
    status: "unsupported",
    engine: "ordinary",
    error: { code: "profile", message: "literal requires a target type" },
  });
});
test("a string literal with no target use has no default type", () => {
  expect(
    checkFiles({ x: 'module a fn f() -> U64 { val s = "hi" return 1 }' }),
  ).toMatchObject({
    status: "unsupported",
    engine: "ordinary",
    error: { code: "profile", message: "literal requires a target type" },
  });
  expect(
    checkFiles({
      x: 'module a fn finish(self: take String) {} fn f() -> U64 { val label = "done" take label.finish() return 1 }',
    }),
  ).toMatchObject({ status: "ok", engine: "ordinary" });
  expect(
    checkFiles({ x: 'module a fn eat(x: take String) {} fn f() { eat(take "hi") }' }),
  ).toMatchObject({ status: "ok", engine: "ordinary" });
});
test("historical examples remain checkable. Unsupported features stay visible", async () => {
  for (const dir of ["optional", "records", "projections", "narrowing"]) {
    const c = checkFiles({ a: await load(dir + "/app.ten"), b: await load(dir + "/lib.ten") });
    expect(c.status).toBe("ok");
  }
  for (const path of [
    "examples/methods.ten",
    "examples/failure.ten",
    "../types/temporary.ten",
  ]) {
    expect(checkFiles({ x: await load(path) }).status).toBe("ok");
  }
  expect(checkFiles({ x: await load("examples/payload.ten") })).toMatchObject({
    status: "unsupported",
    error: { code: "extension" },
  });
  expect(checkFiles({ x: "module x fn f(x: read Bytes) -> view Bytes { return x }" }).status).toBe(
    "ok",
  );
  expect(checkFiles({ x: "module x fn f(x: read Bytes) -> Bytes { return x }" }).status).toBe(
    "unsupported",
  );
  expect(
    checkFiles({ x: "module x fn f(x: read Bytes) -> Bytes from x { return x }" }).status,
  ).toBe("invalid");
  expect(
    checkFiles({ lib, app: app.replace("import lib", "import lib use lib.make") }),
  ).toMatchObject({ status: "unsupported", error: { code: "combination" } });
  expect(checkFiles({ lib, app, extra: lib })).toMatchObject({
    status: "invalid",
    error: { code: "duplicate" },
  });
  expect(checkFiles({ app })).toMatchObject({ status: "invalid", error: { code: "import" } });
});
test("root CLI distinguishes checked, invalid, unsupported and input errors", () => {
  for (const [paths, exit] of [
    [["frontend/app.ten", "frontend/lib.ten"], 0],
    [["frontend/app.ten"], 1],
    [["examples/payload.ten"], 2],
    [["frontend/missing.ten"], 3],
  ] as const) {
    const p = Bun.spawnSync([process.execPath, "../../check.ts", ...paths]);
    expect(p.exitCode).toBe(exit);
    expect(JSON.parse((exit === 3 ? p.stderr : p.stdout).toString()).status).toBe(
      ["ok", "invalid", "unsupported", "input_error"][exit],
    );
  }
});
