import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { records } from "./model";
const rows = readFileSync(import.meta.dir + "/score.jsonl", "utf8")
  .trim()
  .split("\n")
  .map((s) => JSON.parse(s));
const times = JSON.parse(
  readFileSync(import.meta.dir + "/timing.json", "utf8"),
);
const sum = (a: any[], f: (r: any) => number) =>
  a.reduce((n, r) => n + f(r), 0);
const tokens = (calls: any[], k: string) =>
  sum(calls, (c) => c.usage?.[k] ?? 0);
const total = (calls: any[]) =>
  ["input", "output", "cacheRead", "cacheWrite"].reduce(
    (n, k) => n + tokens(calls, k),
    0,
  );
const line = (a: unknown[]) => console.log("| " + a.join(" | ") + " |");
console.log(
  "| 组 | 初稿正确 | 最终通过 | 误批 | Small | Plan | 超时 | 已知 token | 每通过项 token | 中位秒 |\n|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
);
const modes = ["full", "query"];
for (const mode of modes) {
  const jobs = rows.filter((j) => j.mode === mode),
    calls = records.filter((r) => r.id.startsWith(mode + "/"));
  assert.equal(jobs.length, 6);
  const elapsed = jobs
    .map((j) => {
      const time = times.find((t) => t.id === j.id);
      assert.equal(
        time.modelMs,
        sum(
          calls.filter((r) => j.calls.includes(r.id)),
          (r) => r.ms,
        ),
      );
      return time.modelMs + time.localMs;
    })
    .sort((a, b) => a - b);
  const pass = jobs.filter((j) => j.passed).length;
  line([
    mode,
    jobs.filter((j) => j.first).length + "/6",
    pass + "/6",
    jobs.filter((j) => j.unsafe).length,
    calls.filter((c) => c.tier === "Small").length,
    calls.filter((c) => c.tier === "Plan").length,
    calls.filter((c) => c.timeout).length,
    total(calls),
    pass ? (total(calls) / pass).toFixed(1) : "—",
    ((elapsed[2] + elapsed[3]) / 2000).toFixed(2),
  ]);
}
console.log(
  "\n| 组 | 阶段 | 调用 | 输入 | 输出 | 缓存读写 | 已知合计 | 模型累计秒 |\n|---|---|---:|---:|---:|---:|---:|---:|",
);
for (const mode of modes)
  for (const step of ["dev", "Small", "Plan"]) {
    const calls = records.filter(
      (r) => r.id.startsWith(mode + "/") && r.id.endsWith("/" + step),
    );
    if (calls.length)
      line([
        mode,
        step,
        calls.length,
        tokens(calls, "input"),
        tokens(calls, "output"),
        tokens(calls, "cacheRead") + tokens(calls, "cacheWrite"),
        total(calls),
        (sum(calls, (r) => r.ms) / 1000).toFixed(2),
      ]);
  }
console.log(
  "\n| 组 | 语义查询 | 编译检查 | 原生构建 | 重编译原工程 | 本地累计秒 |\n|---|---:|---:|---:|---:|---:|",
);
for (const mode of modes) {
  const ops = rows.filter((j) => j.mode === mode).flatMap((j) => j.operations);
  line([
    mode,
    ...["query", "check", "build", "recompile"].map(
      (k) => ops.filter((o) => o === k).length,
    ),
    (
      sum(
        times.filter((t) => t.id.startsWith(mode + "/")),
        (t) => t.localMs,
      ) / 1000
    ).toFixed(3),
  ]);
}
const retry = JSON.parse(
  readFileSync(import.meta.dir + "/retry-score.json", "utf8"),
);
const local = JSON.parse(
  readFileSync(import.meta.dir + "/retry-time.json", "utf8"),
).localMs;
const q = records.filter((r) => r.id.startsWith("query/"));
const combined = total(q) + total([retry]);
const recovered =
  rows.filter((r) => r.mode === "query" && r.passed).length +
  Number(retry.passed);
console.log(
  "\n独立补测增加 " +
    total([retry]) +
    " token、模型 " +
    retry.ms +
    " ms、本地检查及构建验证 " +
    local +
    " ms。合并计算为 " +
    (q.length + 1) +
    " 次调用、" +
    combined +
    " token，完成 " +
    recovered +
    "/6。",
);
