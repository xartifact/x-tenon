import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const rows = readFileSync(Bun.argv[2], "utf8")
  .trim()
  .split("\n")
  .map((x) => JSON.parse(x));
const sizes = [0, 1, 2, 4, 8, 12, 16, 24, 32, 128, 512, 1024];
assert.equal(rows.length, 2 * 15 * sizes.length);
for (const files of [1, 8]) {
  for (const n of sizes) {
    const batch = rows.filter((x) => x.n === n && x.files === files);
    assert.deepEqual(
      batch.map((x) => x.round),
      Array.from({ length: 15 }, (_, i) => i),
    );
    for (const r of batch) {
      assert.equal(r.repeat, n <= 8 ? 256 : n <= 32 ? 32 : n === 128 ? 4 : 1);
      assert.equal(r.offsetBytes, 4 * n * (files + 1));
      assert.ok(r.scratchBytes >= 8 * n);
      for (const key of [
        "scan",
        "global",
        "build",
        "query",
        "rescan",
        "rebuild",
        "requery",
      ])
        assert.ok(Number.isInteger(r[key]) && r[key] > 0);
      r.total = r.global + r.build + r.query;
      r.edit = r.rebuild + r.requery;
    }
    const median = (key: string) =>
      batch.map((r) => r[key]).sort((a, b) => a - b)[7];
    const data = Object.fromEntries(
      [
        "scan",
        "global",
        "build",
        "query",
        "total",
        "rescan",
        "rebuild",
        "requery",
        "edit",
        "offsetBytes",
        "scratchBytes",
      ].map((k) => [k, median(k)]),
    );
    console.log(
      JSON.stringify({
        files,
        n,
        ...data,
        wins: batch.filter((r) => r.total < r.scan).length,
      }),
    );
  }
}
