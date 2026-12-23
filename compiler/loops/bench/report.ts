import { ids, sample } from "./input";
import assert from "node:assert/strict";
const rows = (await Bun.file(Bun.argv[2]).text())
  .trim()
  .split("\n")
  .map((l) => JSON.parse(l));
assert.equal(rows.length, 24 * ids.length);
for (const [i, r] of rows.entries()) {
  const round = Math.floor(i / ids.length);
  assert.equal(r.id, ids[(round + i) % ids.length]);
  assert.equal(r.round, round);
  assert.equal(r.exit, sample(round).exit);
  for (const n of [r.ms, r.cpuMs, r.rss, r.bytes])
    assert(Number.isFinite(n) && n > 0);
}
const round = (x: number) => +x.toFixed(3);
const result = ids.map((id) => {
  const items = rows.filter((r) => r.id === id);
  const values = (key: string) =>
    items.map((r) => r[key]).sort((a, b) => a - b);
  const mid = (key: string) => (values(key)[11] + values(key)[12]) / 2;
  return {
    id,
    medianMs: round(mid("ms")),
    p95Ms: round(values("ms")[22]),
    cpuMs: round(mid("cpuMs")),
    MiBps: round(8000 / mid("ms")),
    peakMiB: round(mid("rss") / 1048576),
    bytes: mid("bytes"),
  };
});
console.log(JSON.stringify(result, null, 2));
