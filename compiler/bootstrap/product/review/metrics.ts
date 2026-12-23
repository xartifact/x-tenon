import { readFileSync } from "node:fs";
const rows = readFileSync(import.meta.dir + "/score.jsonl", "utf8")
  .trim()
  .split("\n")
  .map((s) => JSON.parse(s));
console.log(
  "| 组 | 调用 | 超时 | 输入 | 输出 | 缓存读写 | 已知合计 | 原始通过 | 去围栏通过 | 格式失败项 | 误批准 | 原生通过 | 已知 token / 通过项 | 单次中位秒 | 最慢秒 |",
);
console.log(
  "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
);
for (const mode of ["generate", "single", "batch", "control"]) {
  const calls = rows.filter((r) => r.mode === mode);
  const scores = calls.flatMap((r) => r.scores);
  const ms = calls.map((r) => r.ms).sort((a, b) => a - b);
  const mid = Math.floor(ms.length / 2);
  const median = (ms[mid] + ms[ms.length - mid - 1]) / 2;
  const sum = (k: string) => calls.reduce((n, r) => n + (r.usage?.[k] ?? 0), 0);
  const input = sum("input"),
    output = sum("output"),
    cache = sum("cacheRead") + sum("cacheWrite"),
    total = input + output + cache;
  const pass = scores.filter((s) => s.correct).length;
  const strict = calls
    .filter((r) => !r.fenced)
    .flatMap((r) => r.scores)
    .filter((s) => s.correct).length;
  const invalid = calls
    .filter((r) => !r.timeout)
    .flatMap((r) => r.scores)
    .filter((s) => s.action === "invalid").length;
  const count = (n: number) => n + "/" + scores.length;
  console.log(
    "| " +
      [
        mode,
        calls.length,
        calls.filter((r) => r.timeout).length,
        input,
        output,
        cache,
        total,
        count(strict),
        count(pass),
        invalid,
        scores.filter((s) => s.unsafe).length,
        scores.filter((s) => s.behavior === "pass").length,
        pass ? (total / pass).toFixed(1) : "—",
        (median / 1000).toFixed(2),
        (ms.at(-1) / 1000).toFixed(2),
      ].join(" | ") +
      " |",
  );
}
