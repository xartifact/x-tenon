import { test, expect } from "bun:test";
import { compile } from "../check";
import { run } from "../run";
import { compile as narrow } from "../narrowing/model";
import { build } from "../views/model";
import { bad } from "../optional/types";
import { spec, skillPath, tasks } from "./tasks";
import { checkAnswer } from "./replay";
import { resolve, dirname } from "node:path";
import { createHash } from "node:crypto";
const [meter, packet, app, enumApp] = [...spec.matchAll(/```tenon\n([\s\S]*?)```/g)].map(
  (m) => m[1],
);
const logs = (await Bun.file("conformance/results.jsonl").text())
  .trim()
  .split("\n")
  .map((s) => JSON.parse(s));
test("S01-S12 unique rule anchors and current Skill contract", async () => {
  expect([...spec.matchAll(/^## (S\d+) /gm)].map((m) => m[1])).toEqual(
    Array.from({ length: 12 }, (_, i) => "S" + String(i + 1).padStart(2, "0")),
  );
  const skill = await Bun.file(skillPath).text();
  expect(skill).toContain("../../../SPEC.md");
  expect(await Bun.file(resolve(dirname(skillPath), "../../../SPEC.md")).text()).toBe(spec);
  expect(spec).not.toContain("\uFFFD");
  expect([...spec.matchAll(/```tenon\n/g)].length).toBe(4);
});
test("S01-S04 A resolves read, checks edit and evaluates the two arguments", () => {
  const c = compile({ meter }, "concise");
  if (!c.accepted) throw Error(JSON.stringify(c.error));
  const r = run({ meter }, "meter.main", 10000, false, "concise");
  if (!r.ok) throw Error("A failed");
  expect(r.value).toBe("15");
  expect(compile({ meter: meter.replace("var c", "val c") }, "concise").accepted).toBe(false);
  expect(compile({ meter: meter.replace("edit c.bump", "c.bump") }, "concise").accepted).toBe(
    false,
  );
});
test("S05-S08 B executes all four outcomes and checks active roots", () => {
  const c = build({ packet, app }, "optional");
  if (!c.accepted) throw Error(JSON.stringify(c.error));
  for (const broken of [true, false])
    for (const absent of [true, false]) {
      const r = c.invoke("app.run", [absent, broken]);
      expect(r.value).toBe(broken ? bad : absent ? 90n : 98n);
      expect(r.stats.fallbacks).toBe(absent && !broken ? 1 : 0);
      expect(r.stats.events?.length).toBe(3);
    }
  expect(build({ packet, app: app.replace("take x", "take y") }, "optional")).toMatchObject({
    accepted: false,
    error: { code: "conflict" },
  });
});
test("S09-S11 C exhausts all variants and rejects a stale match", () => {
  const c = narrow({ app: enumApp });
  if (!c.accepted) throw Error(JSON.stringify(c.error));
  expect(c.invoke({ tag: "Count", payload: 37n }).value).toBe(37n);
  expect(c.invoke({ tag: "End" }).value).toBe(0n);
  expect(narrow({ app: enumApp.replace(", End }", ", End, Retry }") })).toMatchObject({
    accepted: false,
    error: { code: "coverage", message: "missing Retry" },
  });
});
test("S07 + S09 destructuring after narrowing respects the original field lifetime", () => {
  const classify = logs.find((r) => r.id === "classify" && r.round === 1);
  const lib = tasks[2].files.lib;
  const app = JSON.parse(classify.answer).app;
  expect(narrow({ app, lib }).accepted).toBe(true);
  expect(
    narrow({
      app: app.replace("val b = byte(head, 1)", "release(take data) val b = byte(head, 1)"),
      lib,
    }),
  ).toMatchObject({ accepted: false, error: { code: "conflict" } });
  expect(narrow({ app: app.replace("val { head }", "val { tail, head }"), lib })).toMatchObject({
    accepted: false,
    error: { code: "conflict" },
  });
  expect(narrow({ app: app.replace("if item == none { return 37 }", ""), lib })).toMatchObject({
    accepted: false,
    error: { code: "missing_fact" },
  });
});
test("the host verifier detects a behavior change despite valid syntax", () => {
  const row = logs.find((r) => r.id === "route"),
    files = JSON.parse(row.answer);
  expect(() =>
    checkAnswer(
      1,
      JSON.stringify({ ...files, app: files.app.replace("byte(chosen, 1)", "byte(chosen, 0)") }),
    ),
  ).toThrow();
});
test("archived draft inputs keep their recorded revision", async () => {
  const path = "conformance/results.jsonl",
    hash = (s: string) => createHash("sha256").update(s).digest("hex");
  const before = await Bun.file(path).text();
  const draft = await Bun.file("conformance/draft1.json").json();
  const revision = { draft: hash(draft.spec), skill: hash(draft.skill) };
  const rows = before
    .trim()
    .split("\n")
    .map((s) => JSON.parse(s));
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) expect(row.revision).toEqual(revision);
  expect(await Bun.file(path).text()).toBe(before);
});
