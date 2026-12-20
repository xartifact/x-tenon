import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const load = (name: string) =>
  readFileSync((Bun.argv[2] ?? import.meta.dir) + "/" + name + ".jsonl", "utf8")
    .trim()
    .split("\n")
    .map((s) => JSON.parse(s));
const phases = load("phases");
const steady = load("steady");
const raw = load("raw"),
  extra = load("extra");
const stats = (xs: number[], count = 20) => {
  assert(xs.length === count && xs.every(Number.isFinite));
  const sorted = xs.toSorted((a, b) => a - b);
  return {
    median: +((sorted[count / 2 - 1] + sorted[count / 2]) / 2).toFixed(3),
    p95: sorted[Math.ceil(count * 0.95) - 1],
  };
};
const summary: any = {};
for (const id of ["tenon", "go", "rustc", "cargo"]) {
  const rows = raw.filter((r) => r.id === id);
  assert.deepEqual(
    rows.map((r) => r.index),
    Array.from({ length: 20 }, (_, i) => i),
  );
  const report: any = {};
  for (const key of ["cold", "first", "unchanged", "again", "edit", "afterEdit", "repeat"]) {
    report[key] = stats(rows.map((r) => r[key].ms));
    report[key + "RSSMiB"] = stats(rows.map((r) => r[key].rss / 1048576));
    report[key + "CPU"] = stats(rows.map((r) => r[key].cpuMs));
  }
  for (const [k, v] of [
    ["cold", "first"],
    ["unchanged", "again"],
    ["edit", "afterEdit"],
  ]) {
    report[k + "Run"] = stats(rows.map((r) => r[k].ms + r[v].ms));
  }
  for (const key of ["bytes", "blocks", "initial", "retained"])
    report[key] = stats(rows.map((r) => r[key]));
  const runs = steady.filter((r) => r.id === id);
  assert.deepEqual(
    runs.map((r) => r.i),
    Array.from({ length: 100 }, (_, i) => i),
  );
  report.fixed = stats(
    runs.map((r) => r.ms),
    100,
  );
  report.fixedRSSMiB = stats(
    runs.map((r) => r.rss / 1048576),
    100,
  );
  for (const phase of ["object", "link"]) {
    const times = phases
      .filter((r) => r.id === id)
      .flatMap((r) => r.phases.filter((p: any) => p.phase === phase).map((p: any) => p.ms));
    if (id === "tenon" || (id !== "cargo" && phase === "link")) report[phase] = stats(times);
  }
  summary[id] = report;
}
assert.equal(raw.length, 80);
const more = extra.filter((x) => x.id === "extra");
summary.extra = Object.fromEntries(
  ["goWarm", "check", "rustMeta", "stdlib", "goGrowth"].map((k) => [
    k,
    stats(more.map((x) => x[k])),
  ]),
);
summary.controls = extra.filter((x) => x.id !== "extra");
console.log(JSON.stringify(summary, null, 2));
