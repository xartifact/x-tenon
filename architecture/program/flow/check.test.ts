import { test, expect } from "bun:test";
import { check, run, type Graph } from "./check";
import { tasks } from "./tasks";
import { grade } from "./replay";
import { build } from "../views/model";
const fork: Graph = {
  ops: { v: "read a 0 1", t: "take a", y: "write b", u: "use v" },
  blocks: { entry: ["v"], left: ["t"], right: ["y"], join: ["u"] },
  edges: { entry: ["left", "right"], left: ["join"], right: ["join"], join: ["ok"] },
};
test("a terminating predecessor contributes neither demand nor moves to the join", () => {
  expect(check(fork).errors).toContainEqual({
    block: "left",
    at: "t",
    related: "v",
    code: "owner_conflict",
  });
  const early = { ...fork, edges: { ...fork.edges, left: ["err"] } };
  expect(check(early).accepted).toBe(true);
  expect(run(early, ["entry", "left", "err"]).events).toEqual(["take a", "drop b"]);
  expect(run(early, ["entry", "right", "join", "ok"]).events).toEqual(["drop b", "drop a"]);
});
test("join rejects missing definitions and maybe-consumed roots, but allows conditional cleanup", () => {
  const g = { ...fork, ops: { ...fork.ops, u: "write a" } };
  expect(check(g).errors[0].code).toBe("possibly_consumed");
  g.ops.u = "write b";
  expect(run(g, ["entry", "left", "join", "ok"]).events).toEqual(["take a", "drop b"]);
  expect(run(g, ["entry", "right", "join", "ok"]).events).toEqual(["drop b", "drop a"]);
  const bad = { ...fork, blocks: { entry: ["y"], left: ["v"], right: ["t"], join: ["u"] } };
  expect(check(bad).errors[0].code).toBe("not_defined_on_all_paths");
});
test("carry the public source summary from the previous views experiment into a branch", async () => {
  const module = build({ sections: await Bun.file("views/sections.tenon").text() });
  if (!module.accepted) throw Error("sections");
  for (const name of ["window", "choose"]) {
    const roots = module.summaries
      .find((s) => s.fn === "sections." + name)!
      .sources.map((i) => ["a", "b"][i])
      .join("|");
    const g = {
      ...fork,
      ops: { ...fork.ops, v: "read " + roots + " 0 1", t: "take b", y: "write a" },
      edges: { ...fork.edges, right: ["err"] },
    };
    expect(check(g).accepted).toBe(name === "window");
  }
});
test("loop carried read conflicts with a write, and a consumed root cannot re-enter", () => {
  const g = tasks[1] as Graph;
  expect(check(g).errors.map((e) => e.code)).toEqual([
    "owner_conflict",
    "possibly_consumed",
    "owner_conflict",
  ]);
  const once = { ...g, edges: { ...g.edges, body: ["finish"] } };
  expect(check(once).accepted).toBe(true);
  const fixed = { ...g, blocks: { start: ["q"], body: ["p", "u", "v", "x"], finish: ["t", "s"] } };
  expect(check(fixed).live.x).toEqual(["q"]);
  expect(run(fixed, ["start", ...Array(257).fill("body"), "finish", "ok"]).reads.length).toBe(514);
});
test("loop with zero trips cannot export a body-only loan", () => {
  const g = {
    ops: { p: "read a 0 1", w: "write b", u: "use p" },
    blocks: { entry: ["w"], body: ["p"], exit: ["u"] },
    edges: { entry: ["body", "exit"], body: ["body", "exit"], exit: ["ok"] },
  };
  expect(check(g).errors[0].code).toBe("not_defined_on_all_paths");
  expect(check({ ...g, edges: { ...g.edges, entry: ["body"] } }).accepted).toBe(true);
});
test("all pairs of nonempty 8-byte ranges agree with independent sets of occupied byte positions", () => {
  const ranges = Array.from({ length: 8 }, (_, lo) =>
    Array.from({ length: 8 - lo }, (_, i) => ({
      lo,
      hi: lo + i + 1,
      bytes: Array.from({ length: i + 1 }, (_, j) => lo + j),
    })),
  ).flat();
  for (const a of ranges)
    for (const b of ranges)
      for (const mode of ["read", "edit"]) {
        const g = {
          ops: {
            p: "edit a " + a.lo + " " + a.hi,
            q: mode + " a " + b.lo + " " + b.hi,
            x: "bump p",
            y: "use q",
          },
          blocks: { body: ["p", "q", "x", "y"] },
          edges: { body: ["ok"] },
        };
        expect(check(g).accepted).toBe(!a.bytes.some((i) => b.bytes.includes(i)));
      }
});
test("zero-length, out-of-bounds and write access checks", () => {
  const g = {
    ops: { p: "edit a 0 4", q: "edit a 4 8", x: "bump p", y: "bump q", z: "use q" },
    blocks: { body: ["p", "q", "x", "y", "z"] },
    edges: { body: ["ok"] },
  };
  expect(run(g, ["body", "ok"]).reads).toEqual([2]);
  for (const q of ["edit a 8 8", "read a 4 8", "edit a 5 4", "edit a 1 9", "edit a 1 n"])
    expect(() => check({ ...g, ops: { ...g.ops, q } })).toThrow();
  expect(
    check({
      ops: { p: "edit a 0 4", q: "edit a 2 2", x: "bump p" },
      blocks: { body: ["p", "q", "x"] },
      edges: { body: ["err"] },
    }).accepted,
  ).toBe(true);
});
test("all broken prompts are rejected, and skipping a required read fails even if loans are safe", () => {
  for (const t of tasks) expect(check(t as Graph).accepted).toBe(false);
  expect(() =>
    grade(
      0,
      JSON.stringify({ start: ["v", "w"], fail: ["y", "t"], pass: ["u", "x"], join: ["y2", "z"] }),
    ),
  ).toThrow();
  expect(() =>
    grade(2, JSON.stringify({ start: ["l", "r", "x", "y"], done: ["m", "t"], fail: ["w"] })),
  ).toThrow();
});
import { explain } from "./check";
test("diagnostics show the backedge and the path that bypasses a required definition", () => {
  const errors = explain(tasks[1] as Graph);
  expect(errors.find((e) => e.at === "x")?.path).toEqual(["x", "t", "u"]);
  expect(errors.find((e) => e.code === "possibly_consumed")?.path).toEqual([
    "p",
    "q",
    "u",
    "v",
    "x",
    "t",
    "u",
    "v",
    "x",
    "t",
  ]);
  const bad = { ...fork, blocks: { entry: ["y"], left: ["v"], right: ["t"], join: ["u"] } };
  expect(explain(bad)[0].path).toEqual(["y", "t", "u"]);
});
