import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const rows = readFileSync(import.meta.dir + "/score.jsonl", "utf8")
  .trim()
  .split("\n")
  .map((s) => JSON.parse(s));
console.log(
  "| 组 | 每轮批次 | 调用 | 超时 | 输入 | 输出 | 缓存读写 | 已知 token | 正确 | 格式失败项 | 错误批准 | 原生通过 | 每轮中位秒 |",
);
console.log("|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|");
for (const mode of ["legacy", "short", "adaptive"]) {
  const calls = rows.filter((r) => r.mode === mode);
  const scores = calls.flatMap((c) => c.scores);
  const rounds = [1, 2, 3].map((n) => calls.filter((c) => c.round === n));
  for (const group of rounds)
    assert.deepEqual(
      group.flatMap((c) => c.ids).sort(),
      [0, 1, 2, 3, 4, 5, 6, 7],
    );
  const widths = rounds
    .map((group) => group.map((c) => c.ids.length).join("+"))
    .join(" / ");
  const elapsed = rounds
    .map((group) => group.reduce((n, c) => n + c.ms, 0))
    .sort((a, b) => a - b);
  const tokens = (key: string) =>
    calls.reduce((n, c) => n + (c.usage?.[key] ?? 0), 0);
  const input = tokens("input"),
    output = tokens("output"),
    cache = tokens("cacheRead") + tokens("cacheWrite");
  console.log(
    "| " +
      [
        mode,
        widths,
        calls.length,
        calls.filter((c) => c.timeout).length,
        input,
        output,
        cache,
        input + output + cache,
        scores.filter((s) => s.correct).length + "/24",
        calls.filter((c) => !c.timeout && !c.actions).flatMap((c) => c.ids)
          .length,
        scores.filter((s) => s.unsafe).length,
        scores.filter((s) => s.native === true).length + "/15",
        (elapsed[1] / 1000).toFixed(2),
      ].join(" | ") +
      " |",
  );
}

// Compare exact same groups only where both services returned usage.
const raw = readFileSync(import.meta.dir + "/raw.jsonl", "utf8")
  .trim()
  .split("\n")
  .map((s) => JSON.parse(s));
const paired = raw
  .filter((r) => r.mode === "legacy" && r.usage)
  .map((r) => [
    r,
    raw.find(
      (t) => t.mode === "short" && t.round === r.round && t.step === r.step,
    ),
  ])
  .filter((pair) => pair[1]?.usage);
for (const [a, b] of paired) assert.deepEqual(a.ids, b.ids);
console.log(
  "\n相同四项且两组均返回用量的批次共 " +
    paired.length +
    " 对。只统计这些批次，排除超时会产生选择偏差。\n",
);
console.log(
  "| 组 | 可见回答字节 | 输入 token | 输出 token | 缓存读写 | 合计 |",
);
console.log("|---|---:|---:|---:|---:|---:|");
for (const [i, mode] of ["legacy", "short"].entries()) {
  const sum = (f: (r: any) => number) =>
    paired.reduce((n, p) => n + f(p[i]), 0);
  const input = sum((r) => r.usage.input),
    output = sum((r) => r.usage.output),
    cache = sum((r) => r.usage.cacheRead + r.usage.cacheWrite);
  console.log(
    "| " +
      [
        mode,
        sum((r) => Buffer.byteLength(r.answer)),
        input,
        output,
        cache,
        input + output + cache,
      ].join(" | ") +
      " |",
  );
}
