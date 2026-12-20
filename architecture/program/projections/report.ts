import { build } from "../views/model";
import { strict as assert } from "node:assert";
import { pair } from "../records/tasks";
import { tasks } from "./tasks";
export const identity =
  pair +
  `
pub fn forward(p: read Pair) -> view Pair from p {
 return Pair(p.head, p.tail)
}`;
export const join = tasks[1].files.lib.replace(
  "from p {",
  "from (head: p.head | p.tail, tail: p.tail) {",
);
export const reader = tasks[1].files.app
  .replace(" val part = q.tail\n release(take b)", " release(take b)\n val { tail } = q")
  .replace("byte(part", "byte(tail");
export function matrix() {
  const keys = ["head", "tail"];
  let safe = 0,
    blocked = 0;
  for (const x of keys)
    for (const y of keys)
      for (const z of keys)
        for (const w of keys) {
          const merge = (a: string, b: string) => (a === b ? "p." + a : "p.head | p.tail");
          const lib =
            pair +
            `
pub fn route(p: read Pair, flag: Bool) -> view Pair from (head: ${merge(x, z)}, tail: ${merge(y, w)}) {
 if flag { return Pair(p.${x}, p.${y}) }
 return Pair(p.${z}, p.${w})
}`;
          for (const key of keys)
            for (const owner of ["a", "b"]) {
              const app = reader
                .replaceAll("tail", key)
                .replace("release(take a)", "release(take " + (owner === "a" ? "b" : "a") + ")")
                .replace("release(take b)", "release(take " + owner + ")");
              const c = build({ app, lib }, "paths");
              const actual = key === "head" ? [x, z] : [y, w];
              const conflict = actual.includes(owner === "b" ? "head" : "tail");
              assert.equal(c.accepted, !conflict);
              if (!c.accepted) {
                assert.equal(c.error.code, "conflict");
                blocked++;
                continue;
              }
              for (const [i, flag] of [true, false].entries())
                assert.equal(c.invoke("app.run", [flag]).value, actual[i] === "head" ? 119n : 98n);
              safe++;
            }
        }
  return { safe, blocked };
}
export function cost(n: number) {
  const keys = Array.from({ length: n }, (_, i) => "f" + i);
  const long = "from (" + keys.map((k) => k + ": p." + k).join(", ") + ")";
  const short = "from p";
  const source = (clause: string) =>
    "module lib pub view struct R { " +
    keys.map((k) => k + ": Bytes").join(", ") +
    " } pub fn forward(p: read R) -> view R " +
    clause +
    " { return R(" +
    keys.map((k) => "p." + k).join(", ") +
    ") }";
  const a = build({ lib: source(long) }, "paths"),
    b = build({ lib: source(short) }, "paths");
  assert(a.accepted && b.accepted);
  assert.deepEqual(a.summaries, b.summaries);
  return { fields: n, explicitChars: long.length, shortChars: short.length };
}
if (import.meta.main) {
  const c = build({ lib: join, app: reader }, "paths");
  assert(c.accepted);
  const errors = tasks.map((t) => {
    const r = build(t.files, "paths");
    assert(!r.accepted);
    return r.error;
  });
  console.log(
    JSON.stringify(
      { matrix: matrix(), identity: [2, 4, 8, 16].map(cost), errors, summary: c.summaries },
      null,
      2,
    ),
  );
}
