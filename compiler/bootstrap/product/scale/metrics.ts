import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { material } from "./measure";
const data = readFileSync(process.argv[2] ?? join(import.meta.dir, "raw.jsonl"), "utf8")
  .trim()
  .split("\n")
  .map((s) => JSON.parse(s));
const med = (x: number[]) => {
  const a = x.toSorted((a, b) => a - b);
  return (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2;
};
const mean = (x: number[]) => x.reduce((s, t) => s + t, 0) / x.length;
const line = (...items: any[]) =>
  console.log(
    "| " +
      items
        .map((x) => (typeof x === "number" ? +x.toFixed(2) : x))
        .join(" | ") +
      " |",
  );
function title(...items: string[]) {
  console.log();
  line(...items);
  line(...items.map(() => "---"));
}
title(
  "项目",
  "图",
  "可达",
  "轮数",
  "关 ms",
  "未命中 ms",
  "命中 ms",
  "配对降幅",
  "胜出",
  "达到观察线",
  "估算保本命中率",
);
const groups = Map.groupBy(
  data.filter((x) => x.series === "grow" || x.series === "fixed"),
  (x) => [x.total, x.n, x.shared].join("/"),
);
assert.equal(groups.size, 21);
for (const g of groups.values()) {
  const { total, n, shared } = g[0];
  assert.equal(g.length, total > 255 ? 6 : 12);
  assert.equal(new Set(g.map((x) => x.order)).size, 6);
  const ratio = med(g.map((x) => x.h / x.o));
  const wins = g.filter((x) => x.h < x.o).length;
  const gain = mean(g.map((x) => x.m - x.h)),
    cost = mean(g.map((x) => x.m - x.o));
  const significant =
    ratio <= material.ratio && wins / g.length >= material.winRate;
  line(
    total,
    shared ? "共享" : "树",
    n,
    g.length,
    ...["o", "m", "h"].map((k) => med(g.map((x) => x[k]))),
    ((1 - ratio) * 100).toFixed(1) + "%",
    wins,
    significant ? "是" : "否",
    significant && gain > 0 && cost > 0 && cost < gain
      ? ((100 * cost) / gain).toFixed(1) + "%"
      : "—",
  );
}
title("输入", "位置数", "逐查 ms", "批量 ms", "配对加速倍数");
for (const real of [false, true])
  for (const count of [2, 4, 8, 16]) {
    const g = data.filter(
      (x) => x.series === "query" && x.real === real && x.count === count,
    );
    assert.equal(g.length, 6);
    line(
      real ? "编译器" : "共享图 255",
      count,
      med(g.map((x) => x.one)),
      med(g.map((x) => x.many)),
      med(g.map((x) => x.one / x.many)),
    );
  }
title("记录", "单文件总 B", "聚合总 B", "单文件分配 B", "聚合分配 B");
const store = data.filter((x) => x.series === "store");
assert.equal(store.length, 64);
for (const { n, loose, packed } of store) {
  assert.equal(loose.files, n);
  assert.equal(packed.files, 2);
  assert.equal(packed.bytes, 64 + 128 * n);
  if ([1, 2, 4, 8, 16, 32, 64].includes(n))
    line(n, loose.bytes, packed.bytes, loose.allocated, packed.allocated);
}
title("布局", "写入预览 ms", "命中预览 ms");
for (const k of ["loose", "packed"])
  line(k, ...["miss", "hit"].map((s) => med(store.map((x) => x[k][s]))));
