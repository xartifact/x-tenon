import { join } from "node:path";
import assert from "node:assert/strict";
import { tasks } from "./probes";
const rows = (await Bun.file(join(import.meta.dir, "score.jsonl")).text())
  .trim()
  .split("\n")
  .map((x) => JSON.parse(x));
const modes = ["text", "agent", "suggest"];
function median(values: number[]) {
  if (!values.length) return "—";
  const a = values.toSorted((x, y) => x - y);
  return (a[Math.floor(a.length / 2)] + a[Math.floor((a.length - 1) / 2)]) / 2;
}
assert.equal(rows.length, 36);
console.log(
  "| 诊断 | 恢复相同 C | 通过行为测试 | 去围栏后通过 | 超时 | 请求中位 ms | 返回输入 token 中位 | 返回输出 token 中位 | 已知输出 / 行为成功 |",
);
console.log("|---|---:|---:|---:|---:|---:|---:|---:|---:|");
for (const mode of modes) {
  const group = rows.filter((r) => r.mode === mode);
  const done = group.filter((x) => x.result !== "timeout");
  const strict = done.filter((x) => x.result === "identical").length;
  const matched = done.filter((x) => x.behavior === "matched").length;
  assert.equal(group.length, 12);
  assert.ok(
    done.every((x) => Number.isInteger(x.output) && Number.isInteger(x.input)),
  );
  const cost = done.reduce((a, x) => a + x.output, 0);
  console.log(
    "| " +
      [
        mode,
        strict + "/12",
        matched + "/12",
        done.filter((x) => x.unfencedBehavior === "matched").length + "/12",
        12 - done.length,
        median(group.map((x) => x.ms)),
        median(done.map((x) => x.input)),
        median(done.map((x) => x.output)),
        matched ? (cost / matched).toFixed(1) : "—",
      ].join(" | ") +
      " |",
  );
}
console.log(
  "\n| 通过行为测试 | text | agent | suggest |\n|---|---:|---:|---:|",
);
for (const [t, task] of tasks.entries()) {
  const cells = modes.map(
    (m) =>
      rows.filter((r) => r.mode === m && r.t === t && r.behavior === "matched")
        .length + "/3",
  );
  console.log("| " + [task.name, ...cells].join(" | ") + " |");
}
