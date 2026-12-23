import { join } from "node:path";
import assert from "node:assert/strict";
const rows = (await Bun.file(join(import.meta.dir, "score.jsonl")).text())
  .trim()
  .split("\n")
  .map((x) => JSON.parse(x));
const median = (a: number[]) => {
  a.sort((x, y) => x - y);
  return (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2;
};
assert.equal(rows.length, 36);
const names = "lexer header tree expr exports bindings".split(" ");
console.log(
  "| 组别 | 严格首答恢复 | 去围栏后恢复 | 再恢复原缩进 | 中位时间 (ms) | 输入 token 中位数 | 输出 token 中位数 | 每次严格成功分摊输出 token |",
);
console.log("|---|---:|---:|---:|---:|---:|---:|---:|");
for (const mode of ["text", "agent"]) {
  const group = rows.filter((r) => r.mode === mode);
  assert.equal(group.length, 18);
  const strict = group.filter((r) => r.result === "identical").length;
  const loose = group.filter((r) => r.unfenced === "identical").length;
  const med = (key: string) => median(group.map((r) => r[key]));
  const output = group.reduce((s, r) => s + r.output, 0);
  console.log(
    "| " +
      [
        mode,
        strict + "/18",
        loose + "/18",
        loose + group.filter((r) => r.indentOnly).length + "/18",
        med("ms"),
        med("input"),
        med("output"),
        strict ? (output / strict).toFixed(1) : "—",
      ].join(" | ") +
      " |",
  );
}
console.log("\n| 故障模块 | text 严格成功 | agent 严格成功 |\n|---|---:|---:|");
for (const [t, name] of names.entries()) {
  const counts = ["text", "agent"].map(
    (mode) =>
      rows.filter(
        (r) => r.t === t && r.mode === mode && r.result === "identical",
      ).length + "/3",
  );
  console.log("| " + [name, ...counts].join(" | ") + " |");
}
