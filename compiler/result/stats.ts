import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const raw = readFileSync(Bun.argv[2] ?? "result/paths.jsonl", "utf8")
  .trim()
  .split("\n")
  .map((s) => JSON.parse(s));
assert.equal(raw.length, 1200);
for (const [input, exit] of [
  ["ABC", 66],
  ["ZBC", 75],
  ["@BC", 74],
])
  for (const id of ["tenon", "go", "rustc", "cargo"]) {
    const rows = raw.filter((r) => r.input === input && r.id === id && r.exit === exit);
    assert.deepEqual(
      rows.map((r) => r.i),
      Array.from({ length: 100 }, (_, i) => i),
    );
    const median = (s: number[]) => +((s[49] + s[50]) / 2).toFixed(3);
    const times = rows.map((r) => r.ms).sort((a, b) => a - b);
    console.log(
      JSON.stringify({
        id,
        input,
        ms: median(times),
        p95: times[94],
        rssMiB: median(rows.map((r) => r.rss / 1048576).sort((a, b) => a - b)),
      }),
    );
  }
