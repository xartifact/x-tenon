import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
const data = (name: string) =>
  readFileSync(join(import.meta.dir, name + ".jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((s) => JSON.parse(s));
const median = (v: number[]) => {
  const a = v.slice().sort((a, b) => a - b);
  const n = a.length;
  return n ? +((a[(n - 1) >> 1] + a[n >> 1]) / 2).toFixed(2) : null;
};
function line(...x: unknown[]) {
  console.log("| " + x.join(" | ") + " |");
}
line(
  "协议",
  "上下文",
  "通过",
  "输入含缓存",
  "输出",
  "合计",
  "每成功项",
  "预览 ms",
  "模型 ms",
  "构建 ms",
  "成功路径 ms",
  "缓存 B",
  "分配 B",
);
line(...Array(13).fill("---"));
for (const prefix of ["", "controlled-"]) {
  const raw = data(prefix + "raw"),
    timing = data(prefix + "time"),
    scores = data(prefix + "score");
  for (const list of [raw, timing, scores]) {
    assert.equal(list.length, 18);
    assert.equal(new Set(list.map((x) => x.id)).size, 18);
  }
  for (const mode of ["full", "summary"]) {
    const group = raw.filter((r) => r.id.endsWith("/" + mode));
    assert.equal(group.length, 9);
    let input = 0,
      output = 0,
      ok = 0;
    const times: number[] = [],
      builds: number[] = [],
      previews: number[] = [],
      bytes: number[] = [],
      allocated: number[] = [];
    for (const r of group) {
      const t = timing.find((x) => x.id === r.id),
        s = scores.find((x) => x.id === r.id);
      assert.equal(s.answer, r.answer);
      assert.equal(s.cache, t.bytes);
      assert.equal(r.model, "Small");
      const u = r.usage;
      input += u.input + u.cacheRead + u.cacheWrite;
      output += u.output;
      previews.push(t.preview);
      bytes.push(t.bytes);
      allocated.push(t.allocated);
      if (s.pass) {
        ok++;
        times.push(
          t.initial + t.preview + r.ms + t.publish + t.build + t.regenerate,
        );
        builds.push(t.build);
      }
    }
    line(
      prefix ? "单字符" : "函数名",
      mode,
      ok + "/9",
      input,
      output,
      input + output,
      ok ? Math.round((input + output) / ok) : "—",
      median(previews),
      median(group.map((r) => r.ms)),
      median(builds),
      median(times),
      median(bytes),
      median(allocated),
    );
  }
}
const b = data("bench");
assert.equal(b.length, 36);
assert.equal(new Set(b.map((x) => x.order)).size, 6);
console.log();
line("模式", "样本", "中位 ms", "P95 ms", "对关闭的配对差值中位 ms");
line("---", "---", "---", "---", "---");
for (const k of ["o", "m", "h"]) {
  const a = b.map((x) => x[k]).sort((a, b) => a - b);
  line(
    ({ o: "关闭", m: "未命中", h: "命中" } as any)[k],
    b.length,
    median(a),
    a[Math.ceil(a.length * 0.95) - 1],
    median(b.map((x) => x[k] - x.o)),
  );
}
