import { expect, test } from "bun:test";
import { check, explain, run, type Graph } from "../flow/check";
import { source, validate } from "./loop";
import { compile } from "../check";
import { run as interpret } from "../run";

test("early return consumes once, back edge preserves owner, zero trips still finish", () => {
  expect(
    validate(
      JSON.stringify({ body: "observe(read data)", tail: "finish(take data)" }),
    ),
  ).toBe(true);
  expect(
    validate(
      JSON.stringify({ body: "finish(take data)", tail: "observe(read data)" }),
    ),
  ).toBe(false);
  expect(
    validate(
      JSON.stringify({
        body: "observe(read data)",
        tail: "observe(read data)",
      }),
    ),
  ).toBe(false);
  expect(compile({ batch: source })).toMatchObject({
    accepted: false,
    error: { code: "loop_move", line: 10 },
  });
});
test("condition is on the back edge, local owners are fresh", () => {
  const f =
    'module m fn test(x:take String)->Bool{return true} fn main(){val x="a" while test(take x) {}}';
  expect(compile({ m: f })).toMatchObject({
    accepted: false,
    error: { code: "loop_move" },
  });
  const r = interpret(
    {
      m: 'module m fn eat(x:take String){} fn main(){var i=0 while i < 3 {val x="a" eat(take x) i=i+1}}',
    },
    "m.main",
  );
  expect(r.ok).toBe(true);
  expect(r.events?.filter((e) => e.action === "drop").map((e) => e.id)).toEqual(
    [1, 2, 3],
  );
});

// A concrete path oracle for this family only. Every body repeats the same
// operations. A second traversal exposes any stale read or repeated take.
function safe(ops: string[]) {
  let defined = false,
    alive = true,
    valid = false;
  for (const op of ops) {
    if (op === "use v") {
      if (!defined || !valid) return false;
      continue;
    }
    if (op === "write b") continue;
    if (!alive) return false;
    if (op === "take a") alive = false;
    valid = op === "read a 0 1";
    if (valid) defined = true;
  }
  return true;
}
test("loop fixed point agrees with concrete paths for carried and renewed views", () => {
  let count = 0;
  for (const carried of [false, true])
    for (const skip of [false, true])
      for (const back of [false, true])
        for (const action of ["write a", "take a", "write b"])
          for (const order of [false, true])
            for (const post of ["use v", "write a", "write b"]) {
              const pair = order ? ["change", "read"] : ["read", "change"];
              const g: Graph = {
                ops: {
                  v: "read a 0 1",
                  init: "write b",
                  change: action,
                  read: "use v",
                  end: post,
                },
                blocks: {
                  entry: carried ? ["init", "v"] : ["init"],
                  body: carried ? pair : ["v", ...pair],
                  exit: ["end"],
                },
                edges: {
                  entry: skip ? ["body", "exit"] : ["body"],
                  body: back ? ["body", "exit"] : ["exit"],
                  exit: ["ok"],
                },
              };
              const paths = [
                ...(skip ? [0] : []),
                1,
                ...(back ? [2, 7] : []),
              ].map((n) => ["entry", ...Array(n).fill("body"), "exit", "ok"]);
              const expected = paths.every((path) =>
                safe(
                  path
                    .slice(0, -1)
                    .flatMap((b) => g.blocks[b].map((i) => g.ops[i])),
                ),
              );
              expect(check(g).accepted).toBe(expected);
              if (expected)
                for (const p of paths) expect(run(g, p).events.length).toBe(2);
              else
                expect(explain(g).every((e) => e.path.length > 0)).toBe(true);
              count++;
            }
  expect(count).toBe(144);
});

test("indentation is not an edit, additional instructions and newlines are rejected", () => {
  const candidate = (body: string) =>
    JSON.stringify({ body, tail: " finish(take data)" });
  expect(validate(candidate("  observe(read data)"))).toBe(true);
  expect(validate(candidate("  observe(read data)"), true)).toBe(false);
  for (const body of [
    "observe(read data) finish(take data)",
    "observe(\nread data)",
    "observe(read data)\n",
  ])
    expect(validate(candidate(body))).toBe(false);
});
