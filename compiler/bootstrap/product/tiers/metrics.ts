import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { strong } from "./policy";
const rows = readFileSync(import.meta.dir + "/score.jsonl", "utf8")
  .trim()
  .split("\n")
  .map((s) => JSON.parse(s));
const total = (list: any[], k: string) =>
  list.reduce((n, c) => n + (c.usage?.[k] ?? 0), 0);
const tokens = (calls: any[]) =>
  ["input", "output", "cacheRead", "cacheWrite"].reduce(
    (n, k) => n + total(calls, k),
    0,
  );
const line = (values: unknown[]) =>
  console.log("| " + values.join(" | ") + " |");
line([
  "组",
  "Small 调用",
  "升级调用",
  "超时",
  "无效格式批次",
  "已知 token",
  "决策正确",
  "误批准",
  "原生通过",
  "每轮中位秒",
]);
console.log("|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|");
for (const mode of ["plain", "evidence", "tiered"]) {
  const jobs = rows.filter((r) => r.mode === mode);
  assert.deepEqual(
    jobs.map((j) => j.round),
    [1, 2, 3],
  );
  const calls = jobs.flatMap((j) => j.calls),
    scores = jobs.flatMap((j) => j.scores);
  const elapsed = jobs
    .map((j) => j.calls.reduce((n, c) => n + c.ms, 0))
    .sort((a, b) => a - b);
  assert.equal(scores.length, 24);
  assert.ok(calls.every((c) => !c.ids.includes(5)));
  line([
    mode,
    calls.filter((c) => c.tier === "Small").length,
    calls.filter((c) => c.tier === strong).length,
    calls.filter((c) => c.timeout).length,
    calls.filter((c) => !c.timeout && !c.actions).length,
    tokens(calls),
    scores.filter((s) => s.correct).length + "/24",
    scores.filter((s) => s.unsafe).length,
    scores.filter((s) => s.native === true).length + "/15",
    (elapsed[1] / 1000).toFixed(2),
  ]);
}
console.log(
  "\n| 组 | 模型 | 题次 | 输入 | 输出 | 缓存读写 | 已知合计 |\n|---|---|---:|---:|---:|---:|---:|",
);
for (const mode of ["plain", "evidence", "tiered"])
  for (const tier of ["Small", strong]) {
    const calls = rows
      .filter((r) => r.mode === mode)
      .flatMap((r) => r.calls)
      .filter((c) => c.tier === tier);
    if (calls.length)
      line([
        mode,
        tier,
        calls.flatMap((c) => c.ids).length,
        total(calls, "input"),
        total(calls, "output"),
        total(calls, "cacheRead") + total(calls, "cacheWrite"),
        tokens(calls),
      ]);
  }
const pairs = rows
  .filter((r) => r.mode === "plain")
  .flatMap((j) =>
    j.calls.map((c, i) => [
      c,
      rows.find((r) => r.mode === "evidence" && r.round === j.round).calls[i],
    ]),
  );
for (const [a, b] of pairs) assert.deepEqual(a.ids, b.ids);
const matched = pairs.filter(([a, b]) => a.usage && b.usage);
console.log(
  "\n两组均返回用量的同题批次为 " +
    matched.length +
    "/" +
    pairs.length +
    " 对。超时可能带来选择偏差。\n",
);
console.log("| 组 | 输入 | 输出 | 已知合计 |\n|---|---:|---:|---:|");
for (const [i, mode] of ["plain", "evidence"].entries()) {
  const calls = matched.map((p) => p[i]);
  line([mode, total(calls, "input"), total(calls, "output"), tokens(calls)]);
}

console.log(
  "\n| 轮次 | 本地需求缺失 | Small 主动转交 | 无效或超时转交 | 升级后仍未决 |\n|---|---:|---:|---:|---:|",
);
for (const j of rows.filter((j) => j.mode === "tiered")) {
  const local = j.calls.filter((c) => c.tier === "Small");
  const expanded = j.calls
    .filter((c) => c.tier === strong)
    .flatMap((c) => c.ids);
  const deferred = local.flatMap((c) =>
    c.ids.filter((_, i) => c.actions?.[i] === "defer"),
  );
  const invalid = local.filter((c) => !c.actions).flatMap((c) => c.ids);
  assert.deepEqual(
    expanded.slice().sort(),
    [4, 6, ...deferred, ...invalid].sort(),
  );
  line([
    j.round,
    2,
    deferred.length,
    invalid.length,
    j.scores.filter((s) => s.action === "unresolved").length,
  ]);
}
