import { allowance, classify } from "./budget";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
const load = (name: string) =>
  readFileSync(join(import.meta.dir, name), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
const baseline = load("../functions/small.jsonl"),
  current = load("bounded.jsonl");
assert.deepEqual(
  current.map((x) => [x.id, x.hash]),
  baseline.map((x) => [x.id, x.hash]),
);
assert.equal(current.length, 9);
assert(current.every((x) => x.result === "ok" && x.usage.output <= 1024));
const failure = baseline.filter(
  (x) => classify(x.ms, 12000, "stop", x.usage.output) !== "ok",
);
assert.deepEqual(
  failure.map((x) => x.id),
  ["2/2/0"],
);
assert.equal(failure[0].usage.output, 10975);
assert.equal(allowance([{ ms: 11000 }, { ms: 11000 }, { ms: 11000 }]), 3000);
assert.equal(allowance(Array(4).fill({ ms: 1 })), 0);
assert.equal(allowance([{ ms: 36000 }]), 0);
assert.equal(allowance([{ ms: 100, result: "overrun" }]), 0);
assert.equal(classify(12000, 12000, "stop", 200), "timeout");
assert.equal(classify(1000, 12000, "stop", 1025), "overrun");
assert.equal(classify(1000, 12000, "length", 1024), "truncated");
assert.equal(classify(1000, 12000, "stop", null), "transport");
const [clip, late] = load("probes.jsonl");
assert.deepEqual(
  [clip.stop, clip.usage.output, clip.result, clip.answer],
  ["length", 32, "truncated", null],
);
assert.deepEqual([late.result, late.answer], ["timeout", null]);
for (const rows of [baseline, current]) {
  const sum = (f: (r: any) => number) => rows.reduce((s, r) => s + f(r), 0);
  console.log(
    JSON.stringify({
      calls: rows.length,
      ms: sum((r) => r.ms),
      input: sum((r) => r.usage.input + r.usage.cacheRead + r.usage.cacheWrite),
      output: sum((r) => r.usage.output),
      max: Math.max(...rows.map((r) => r.usage.output)),
    }),
  );
}
