import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const samples = readFileSync(Bun.argv[2], "utf8")
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line));
assert.equal(samples.length, 135);
for (const n of [4, 8, 16, 32, 64, 128, 256, 512, 1024]) {
  const group = samples.filter((r) => r.n === n);
  assert.deepEqual(
    group.map((r) => r.round),
    Array.from({ length: 15 }, (_, i) => i),
  );
  for (const r of group)
    assert.equal(r.repeat, n <= 16 ? 64 : n <= 64 ? 16 : n <= 128 ? 4 : 1);
  const median = (key: string) => {
    const ns = group.map((r) => r[key]);
    assert(ns.every((t) => Number.isSafeInteger(t) && t > 0));
    return ns.sort((a, b) => a - b)[7];
  };
  console.log(
    JSON.stringify({
      n,
      scan: median("scan"),
      rust: median("rust"),
      tenon: median("tenon"),
      wins: group.filter((r) => r.tenon < r.scan).length,
      rescan: median("rescan"),
      rebuild: median("rebuild"),
      editWins: group.filter((r) => r.rebuild < r.rescan).length,
    }),
  );
}
