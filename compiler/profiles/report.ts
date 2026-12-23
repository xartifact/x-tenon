import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { sample } from "../loops/bench/input";
const rows = readFileSync(Bun.argv[2], "utf8")
  .trim()
  .split("\n")
  .map((s) => JSON.parse(s));
assert.equal(rows.length, 48);
for (const [i, r] of rows.entries()) {
  assert.equal(r.round, Math.floor(i / 2));
  assert.equal(r.profile, ["debug", "release", "release", "debug"][i % 4]);
  assert.equal(r.exit, sample(r.round).exit);
  assert.equal(r.shared.inodes, 1);
  for (const key of [
    "buildMs",
    "runMs",
    "reuseMs",
    "fanoutMs",
    "lockBytes",
    "size",
  ])
    assert.ok(Number.isFinite(r[key]) && r[key] > 0);
}
for (const profile of ["debug", "release"]) {
  const group = rows.filter((r) => r.profile === profile);
  const { size, shared, independent, lockBytes } = group.at(-1);
  assert.equal(independent.inodes, 4);
  assert.ok(independent.bytes > shared.bytes && shared.bytes > 0);
  for (const row of group) {
    assert.deepEqual(row.shared, shared);
    assert.equal(row.size, size);
    assert.equal(row.lockBytes, lockBytes);
  }
  function metric(key: string) {
    const xs = group.map((r) => r[key]).sort((a, b) => a - b);
    return {
      median: +((xs[11] + xs[12]) / 2).toFixed(3),
      p95: +xs[22].toFixed(3),
    };
  }
  const runMs = metric("runMs");
  console.log(
    JSON.stringify({
      profile,
      buildMs: metric("buildMs"),
      runMs,
      MiBs: Math.round(8000 / runMs.median),
      reuseMs: metric("reuseMs"),
      fanoutMs: metric("fanoutMs"),
      size,
      shared,
      independent,
      lockBytes,
    }),
  );
}
