import { test, expect } from "bun:test";
import { build } from "./model";
import { lib, tasks } from "./tasks";
import { grade } from "./replay";
const sections = await Bun.file("views/sections.tenon").text();
const app = await Bun.file("views/app.tenon").text();
function ok(files: Record<string, string>) {
  const plan = build(files);
  if (!plan.accepted) throw Error(JSON.stringify(plan.error));
  return plan;
}
function reject(files: Record<string, string>, code: string) {
  expect(build(files)).toMatchObject({ accepted: false, error: { code } });
}
test("single parameter and private propagation infer the same root across three calls", () => {
  const p = ok({ app, sections });
  expect(p.invoke("app.main").value).toBe(99n);
  expect(p.summaries.find((x) => x.fn === "sections.crop")).toMatchObject({
    origins: ["data"],
    mode: "inferred",
  });
  expect(p.summaries.find((x) => x.fn === "sections.window")).toMatchObject({
    origins: ["data"],
    mode: "declared",
  });
});
test("widening a public origin set can invalidate callers without any body changes", () => {
  const wide = sections.replace("from data", "from data | aux");
  expect(ok({ sections: wide }).summaries.find((x) => x.fn === "sections.window")).toMatchObject({
    actual: ["data"],
    origins: ["aux", "data"],
  });
  reject({ app, sections: wide }, "conflict");
  reject({ sections: sections.replace("from data", "") }, "public_origins");
  reject({ sections: sections.replace("from data", "from aux") }, "origin");
  reject({ sections: sections.replace("from data", "from end") }, "source");
  reject({ sections: sections.replace("from data", "from data | data") }, "source");
});
test("nested slices keep the owner live until the last use of the child", () => {
  const child = app.replace(
    "val first = byte(part, 0)",
    "val child = slice(part, 0, 1) val first = byte(child, 0)",
  );
  expect(ok({ sections, app: child }).invoke("app.main").value).toBe(99n);
  for (const op of ["release(take data)", "touch(edit data)"]) {
    reject({ sections, app: child.replace("val first", op + " val first") }, "conflict");
  }
  reject({ sections, app: app.replace("return first", "return len(data)") }, "ended");
});
test("union pins both roots, even for a constant flag, aliases collapse", () => {
  const sample =
    'module app import sections fn main() -> U64 { val a = "12345" val b = "ABCDE" val r = sections.choose(a,b,true) release(take b) return byte(r,0) }';
  reject({ sections, app: sample }, "conflict");
  expect(
    ok({ sections, app: sample.replace("a,b,true", "a,a,true") }).invoke("app.main").value,
  ).toBe(50n);
  reject({ sections: sections.replace("from a | b", "from a") }, "origin");
});
test("parameter reordering substitutes by position, not by variable spelling", () => {
  const source =
    sections +
    " pub fn swapped(x: read Bytes, y: read Bytes) -> view Bytes from y { return window(y,x,5) }";
  const p = ok({ sections: source });
  const a = new Uint8Array(10),
    b = new Uint8Array(12);
  const result = p.invoke("sections.swapped", [a, b]).value;
  expect(typeof result === "object" && result.shares(b, 2)).toBe(true);
});
test("local and temporary return escapes, scalar versus view, and read-only writes are rejected", () => {
  reject(tasks[1].files, "local_escape");
  reject(
    { app: 'module app fn f(x: read Bytes) -> view Bytes { val y = "abc" return slice(y, 0, 1) }' },
    "local_escape",
  );
  reject({ app: 'module app fn f() -> view Bytes {return slice("a",0,1)}' }, "temporary_view");
  reject(
    { app: "module app fn f(x: read Bytes) -> view Bytes { touch(edit x) return x }" },
    "not_owned",
  );
  reject({ app: "module app fn f(x: read Bytes) -> Bytes { return x }" }, "signature");
  reject(
    { app: "module app fn f(x: read Bytes) -> view Bytes { var y = slice(x,0,1) return y }" },
    "mutable_view",
  );
  reject({ app: "module app fn f(x: read Bytes) -> view Bytes { return f(x) }" }, "recursive");
});
test("bounds use relative byte offsets, never clamp or wrap U64", () => {
  const p = ok({
    app: "module app pub fn part(x: read Bytes, a: U64, b: U64) -> view Bytes {return slice(x,a,b)}",
  });
  const x = new TextEncoder().encode("a榫b").subarray(1, 4);
  for (const [a, b] of [
    [2n, 1n],
    [0n, 4n],
    [0n, 18446744073709551615n],
  ])
    expect(() => p.invoke("app.part", [x, a, b])).toThrow();
  const v = p.invoke("app.part", [x, 1n, 3n]).value;
  if (typeof v !== "object") throw Error("expected view");
  expect(v.shares(x, 1)).toBe(true);
  expect(v.byte(0n)).toBe(BigInt(x[1]));
  expect(() => v.byte(2n)).toThrow();
  const empty = p.invoke("app.part", [x, 3n, 3n]).value;
  expect(typeof empty === "object" && empty.length === 0).toBe(true);
});
test("private imports, release via aliases and bypassing the model task are rejected", () => {
  reject({ sections, app: app.replace("sections.window", "sections.crop") }, "private");
  reject({ sections, app: app.replace("release(take aux)", "release(take part)") }, "not_owned");
  expect(grade(0, tasks[0].files).failed).toBeTruthy();
  expect(grade(1, { sections: lib, app: tasks[1].files.app }).error?.code).toBe("local_escape");
});
import { oldAPI, newAPI, client } from "./tasks";
test("upstream widening invalidates a private relay and its derived child", () => {
  const before = ok({ app: client, sections: oldAPI });
  expect(before.summaries.find((x) => x.fn === "app.relay")?.origins).toEqual(["second"]);
  const after = build({ app: client, sections: newAPI });
  expect(after).toMatchObject({
    accepted: false,
    error: { code: "conflict", message: expect.stringContaining("child") },
  });
  const fixed = client
    .replace("    val n = byte(child, 0)\n", "")
    .replace("    touch", "    val n = byte(child, 0)\n    touch");
  expect(grade(2, { app: fixed, sections: newAPI }).main).toEqual(["51", "99"]);
});
import { printFn } from "../../syntax/parse";
import { readModule } from "../parse";
test("inferred view signature survives formatting, isolated from owned result parsing", () => {
  const fn = readModule(lib, true).functions.get("trim")!;
  expect(printFn(fn, "typed")).toBe("fn trim(data: read Bytes, end: U64) -> view Bytes");
  expect(() => readModule(lib)).toThrow();
});

test("all edit and release positions around a parent and child agree with last use", () => {
  for (const source of ["a", "b", "pick(flag,a,b)"]) {
    for (const root of ["a", "b"]) {
      for (const action of ["touch(edit " + root + ")", "release(take " + root + ")"]) {
        for (const last of ["p", "child"]) {
          for (let slot = 0; slot <= 3; slot++) {
            const steps = [
              "val child = slice(p,0,2)",
              "val size = len(p)",
              "val n = byte(" + last + ",0)",
            ];
            steps.splice(slot, 0, action);
            const src =
              'module app pub fn run(flag: Bool) -> U64 { var a = "ABC" var b = "xyz" val p = slice(' +
              source +
              ",0,3) " +
              steps.join(" ") +
              " return n }";
            const result = build({ app: src });
            const conflict = slot < 3 && (source === root || source.startsWith("pick"));
            if (conflict)
              expect(result).toMatchObject({ accepted: false, error: { code: "conflict" } });
            else {
              if (!result.accepted) throw Error(JSON.stringify(result.error));
              expect(result.invoke("app.run", [true]).value).toBe(source === "b" ? 120n : 65n);
            }
          }
        }
      }
    }
  }
});
