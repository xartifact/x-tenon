import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
const text = (name: string) =>
  readFileSync(join(import.meta.dir, name), "utf8").trim();
const list = (name: string) =>
  text(name + ".jsonl")
    .split("\n")
    .map((s) => JSON.parse(s));
const sum = (a: any[], f: (r: any) => number) =>
  a.reduce((n, r) => n + f(r), 0);
const tokens = (a: any[], k: string) => sum(a, (r) => r.usage?.[k] ?? 0);
const total = (a: any[]) =>
  ["input", "output", "cacheRead", "cacheWrite"].reduce(
    (n, k) => n + tokens(a, k),
    0,
  );
const line = (a: unknown[]) => console.log("| " + a.join(" | ") + " |");
const phases: any[] = [],
  controls: any[] = [],
  ops: any[] = [];
line([
  "方案",
  "调用",
  "超时",
  "通过",
  "输入",
  "输出",
  "缓存读写",
  "已知合计",
  "每成功项",
  "中位秒",
]);
console.log("|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|");
function report(name: string, raw: any[], rows: any[], time: any[]) {
  const passed = rows.filter((r) => r.passed).length;
  assert.equal(rows.length, 6);
  const calls = rows.flatMap((r) =>
    r.calls.map((id) => raw.find((c) => c.id === id)),
  );
  const elapsed = rows
    .map((r) => {
      const timing = time.find((t) => t.id === r.id);
      return (
        sum(
          calls.filter((c) => r.calls.includes(c.id)),
          (c) => c.ms,
        ) + (timing.localMs ?? sum(Object.values(timing.local), Number))
      );
    })
    .sort((a, b) => a - b);
  line([
    name,
    calls.length,
    calls.filter((c) => c.timeout).length,
    passed + "/6",
    tokens(calls, "input"),
    tokens(calls, "output"),
    tokens(calls, "cacheRead") + tokens(calls, "cacheWrite"),
    total(calls),
    passed ? (total(calls) / passed).toFixed(1) : "—",
    ((elapsed[2] + elapsed[3]) / 2000).toFixed(2),
  ]);
}
for (const name of ["full", "query"])
  report(
    name,
    list("../cross/raw"),
    list("../cross/score").filter((r) => r.mode === name),
    JSON.parse(text("../cross/timing.json")),
  );
for (const [name, source, score, timing] of [
  ["JSON", "raw", "score", "timing"],
  ["绑定", "bound", "bound-score", "bound-time"],
]) {
  const raw = list(source),
    rows = list(score),
    time = JSON.parse(text(timing + ".json"));
  const primary = rows.filter((r) => r.t < 2);
  report(name, raw, primary, time);
  for (const stage of ["intent", "review"]) {
    const calls = raw.filter(
      (r) =>
        primary.some((j) => j.calls.includes(r.id)) &&
        r.id.endsWith("/" + stage),
    );
    phases.push([
      name,
      stage,
      calls.length,
      total(calls),
      (sum(calls, (r) => r.ms) / 1000).toFixed(2),
    ]);
  }
  const local = primary.map((j) => time.find((t) => t.id === j.id).local);
  ops.push([
    name,
    ...["query", "preview", "publish", "build", "recompile"].map(
      (k) => local.filter((t) => k in t).length,
    ),
    (sum(local, (t) => sum(Object.values(t), Number)) / 1000).toFixed(3),
  ]);
  for (const t of [2, 3]) {
    const cases = rows.filter((r) => r.t === t);
    assert.equal(cases.length, 3);
    const calls = raw.filter((r) => cases.some((j) => j.calls.includes(r.id)));
    controls.push([
      name,
      t === 2 ? "重命名" : "需求不足",
      cases.filter((c) => c.passed).length + "/3",
      calls.length,
      total(calls),
      cases.filter((c) => c.unsafe).length,
    ]);
  }
}
console.log(
  "\n| 方案 | 阶段 | 调用 | token | 模型累计秒 |\n|---|---|---:|---:|---:|",
);
phases.forEach(line);
console.log(
  "\n| 方案 | 查询 | 预览 | 发布 | 构建 | 重编译 | 本地累计秒 |\n|---|---:|---:|---:|---:|---:|---:|",
);
ops.forEach(line);
console.log(
  "\n| 方案 | 附加对照 | 通过 | 调用 | token | 误批准 |\n|---|---|---:|---:|---:|---:|",
);
controls.forEach(line);
