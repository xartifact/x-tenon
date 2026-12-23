import { join } from "node:path";
import assert from "node:assert/strict";
const rows = (await Bun.file(join(import.meta.dir, "score.jsonl")).text())
  .trim()
  .split("\n")
  .map((x) => JSON.parse(x));
function median(ns: number[]) {
  const a = ns.toSorted((x, y) => x - y);
  return (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2;
}
assert.equal(rows.length, 12);
console.log(
  "\n| 诊断 | 严格首答 | 去围栏后 | 耗时中位数 | 输出 token 中位数 |",
);
console.log("|---|---:|---:|---:|---:|");
for (const mode of ["text", "json"]) {
  const group = rows.filter((r) => r.mode === mode);
  assert.equal(group.length, 6);
  const successes = (field: string) =>
    group.filter((r) => r[field] === "identical").length;
  console.log(
    `| ${mode} | ${successes("result")}/6 | ${successes("unfenced")}/6 | ${median(group.map((x) => x.ms))} ms | ${median(group.map((x) => x.output))} |`,
  );
}
