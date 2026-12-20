import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const rows = readFileSync(Bun.argv[2] ?? "views/raw.jsonl", "utf8")
  .trim()
  .split("\n")
  .map((s) => JSON.parse(s));
assert.equal(rows.length, 80);
for (const id of ["tenon", "go", "rustc", "cargo"]) {
  const data = rows.filter((r) => r.id === id);
  assert.deepEqual(
    data.map((r) => r.index),
    Array.from({ length: 20 }, (_, i) => i),
  );
  function stats(f: (row: any) => number) {
    const xs = data.map(f).sort((a, b) => a - b);
    assert(xs.every(Number.isFinite));
    return { median: +((xs[9] + xs[10]) / 2).toFixed(3), p95: xs[18] };
  }
  console.log(
    JSON.stringify({
      id,
      cold: stats((r) => r.cold.ms),
      unchanged: stats((r) => r.unchanged.ms),
      edit: stats((r) => r.edit.ms),
      editRun: stats((r) => r.edit.ms + r.afterEdit.ms),
      rss: stats((r) => r.repeat.rss / 1048576),
      bytes: stats((r) => r.bytes),
      retained: stats((r) => r.retained),
    }),
  );
}
