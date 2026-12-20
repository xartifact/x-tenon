import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { ids } from "./tools";
function load(name: string) {
  return readFileSync(join(Bun.argv[2] ?? import.meta.dir, name + ".jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
}
function stats(xs: number[], count = 20) {
  assert.equal(xs.length, count);
  assert(xs.every((n) => Number.isFinite(n) && n >= 0));
  const sorted = xs.toSorted((a, b) => a - b);
  return {
    median: +((sorted[count / 2 - 1] + sorted[count / 2]) / 2).toFixed(3),
    p95: +sorted[Math.ceil(count * 0.95) - 1].toFixed(3),
  };
}
const build = load("build"),
  paths = load("paths"),
  controls = load("controls");
assert.equal(build.length, ids.length * 20);
assert.equal(paths.length, ids.length * 300);
for (const [k, r] of build.entries()) {
  assert.equal(r.index, Math.floor(k / ids.length));
  assert.equal(r.id, ids[(k + r.index) % ids.length]);
}
const results = ids.map((id) => {
  const rows = build.filter((r) => r.id === id);
  const measure = (f: (r: any) => number) => stats(rows.map(f));
  const phases = Object.fromEntries(
    ["cold", "first", "unchanged", "again", "edit", "afterEdit", "repeat"].map((key) => [
      key,
      {
        ms: measure((r) => r[key].ms),
        rssMiB: measure((r) => r[key].rss / 1048576),
        cpuMs: measure((r) => r[key].cpuMs),
      },
    ]),
  );
  const cycle = Object.fromEntries(
    [
      ["cold", "first"],
      ["unchanged", "again"],
      ["edit", "afterEdit"],
    ].map(([a, b]) => [a, measure((r) => r[a].ms + r[b].ms)]),
  );
  const launches = Object.fromEntries(
    [
      ["ABC", 66],
      ["ZBC", 75],
      ["@BC", 74],
    ].map(([name, exit]) => {
      const data = paths.filter((r) => r.id === id && r.input === name && r.exit === exit);
      assert.deepEqual(
        data.map((r) => r.i),
        Array.from({ length: 100 }, (_, i) => i),
      );
      return [
        name,
        {
          ms: stats(
            data.map((r) => r.ms),
            100,
          ),
          rssMiB: stats(
            data.map((r) => r.rss / 1048576),
            100,
          ),
        },
      ];
    }),
  );
  return {
    id,
    phases,
    cycle,
    launches,
    bytes: measure((r) => r.bytes),
    allocated: measure((r) => r.blocks),
    retained: measure((r) => r.retained),
  };
});
const noEdit = controls.filter((r) => r.stage === "unchanged");
const sizes = controls.filter((r) => r.stage === "size");
assert.deepEqual(sizes.map((s) => s.id).sort(), ["c", "cpp", "go", "rustc", "zig"]);
assert.equal(controls.length, 27);
const project = {
  cold: controls[0],
  unchanged: stats(noEdit.map((r) => r.ms)),
  secondLaunch: stats(noEdit.map((r) => r.launch)),
  sameFile: noEdit.filter((r) => r.stable).length,
  edit: controls[21],
};
assert.equal(project.cold.stage, "cold");
assert.equal(project.edit.stage, "edit");
console.log(JSON.stringify({ results, project, sizes }, null, 2));
