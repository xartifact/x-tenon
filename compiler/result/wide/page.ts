import { readFileSync } from "node:fs";
import { join } from "node:path";
const { results, project, sizes } = JSON.parse(
  readFileSync(join(Bun.argv[2] ?? import.meta.dir, "summary.json"), "utf8"),
);
const names: Record<string, string> = {
  tenon: "Tenon",
  go: "Go",
  rustc: "Rust · rustc",
  cargo: "Rust · Cargo",
  zig: "Zig",
  c: "C",
  cpp: "C++",
};
const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 3 });
type Metric = [string, string, (r: any) => { median: number; p95: number }];
const sections: [string, string, Metric[]][] = [
  [
    "开发耗时",
    "从构建命令启动到退出。最后两项在每轮中加上新产物的启动时间再汇总。",
    [
      ["空缓存构建", "ms", (r) => r.phases.cold.ms],
      ["无改动重建", "ms", (r) => r.phases.unchanged.ms],
      ["编辑后重建", "ms", (r) => r.phases.edit.ms],
      ["编辑后 CPU", "ms", (r) => r.phases.edit.cpuMs],
      ["无改动构建并运行", "ms", (r) => r.cycle.unchanged],
      ["编辑后构建并运行", "ms", (r) => r.cycle.edit],
    ],
  ],
  [
    "原生启动",
    "首项是编辑重建后首次执行。其余三项为各路径固定产物预热后轮换启动 100 次，包含进程创建与等待。",
    [
      ["新产物首次启动", "ms", (r) => r.phases.afterEdit.ms],
      ["命中", "ms", (r) => r.launches.ABC.ms],
      ["缺失", "ms", (r) => r.launches.ZBC.ms],
      ["失败并写标准错误", "ms", (r) => r.launches["@BC"].ms],
    ],
  ],
  [
    "内存与磁盘",
    "RSS 使用 Darwin 子进程的最大驻留集。目录增量包含可复用缓存，不代表每个工作树都会新增这么多。",
    [
      ["空缓存构建 RSS", "MiB", (r) => r.phases.cold.rssMiB],
      ["编辑构建 RSS", "MiB", (r) => r.phases.edit.rssMiB],
      ["命中运行 RSS", "MiB", (r) => r.launches.ABC.rssMiB],
      ["产物逻辑大小", "B", (r) => r.bytes],
      ["产物实际分配", "B", (r) => r.allocated],
      ["编辑后目录净增", "B", (r) => r.retained],
    ],
  ],
];
const section = (title: string, description: string, metrics: Metric[], stat: "median" | "p95") => {
  const ranges = metrics.map(([, , get]) => results.map((r: any) => get(r)[stat]));
  return `<section><h2>${title}</h2><p>${description}</p><div class="scroll"><table><thead><tr><th>工具链</th>${metrics.map(([label, unit]) => `<th>${label}<small>${unit}</small></th>`).join("")}</tr></thead><tbody>
 ${results
   .map(
     (r: any, i: number) =>
       `<tr><th>${names[r.id]}</th>${ranges
         .map((xs) => {
           const value = xs[i],
             min = Math.min(...xs),
             max = Math.max(...xs);
           return `<td class="${value === min ? "low" : ""}" style="--w:${(100 * value) / max}%">${fmt(value)}</td>`;
         })
         .join("")}</tr>`,
   )
   .join("")}</tbody></table></div></section>`;
};
const content = (stat: "median" | "p95") =>
  sections.map(([title, desc, metrics]) => section(title, desc, metrics, stat)).join("");
console.log(`<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Tenon M3.5 · 七条构建路径实测</title>
<style>
*{box-sizing:border-box}body{max-width:1220px;margin:auto;padding:3vw;color:#162e39;background:#f4f7f6;font:16px/1.65 system-ui,sans-serif}h1,h2,p{margin:.3em 0}h1{font-size:clamp(26px,4vw,42px)}h2{font-size:21px}p,small{color:#48636d}header{margin-bottom:20px}header b{color:#006a5b;letter-spacing:.12em}section{background:white;margin:18px 0;border-radius:14px;padding:20px;border:1px solid #d9e3e1}.scroll{overflow:auto}table{width:100%;border-collapse:collapse;white-space:nowrap;text-align:right;font-variant-numeric:tabular-nums;font-size:15px}td,th{padding:11px 12px;border-bottom:1px solid #e6eeee}th:first-child{text-align:left;position:sticky;left:0;background:white}td{background:linear-gradient(#a8c7cc,#a8c7cc) bottom right /var(--w) 3px no-repeat}small{display:block;font-weight:400}.low{color:#006b59;background-image:linear-gradient(#16927c,#16927c);font-weight:700}input{accent-color:#006b59}label{display:inline-block;padding:6px 18px 6px 5px;cursor:pointer}input:checked+label{color:#006b59;font-weight:bold}#mid:checked~.tail,#tail:checked~.mid{display:none}@media print{body{padding:0}table{font-size:10px}section{break-inside:avoid;padding:6px}.scroll{overflow:visible}th,td{padding:6px}}
</style>
<header><b>X-TENON / M3.5</b><h1>六种语言，七条构建路径</h1>
<p>Apple M4 Pro · macOS arm64 · 20 轮构建 · 2,100 次固定产物启动</p>
<p>每列底线长度与数值成正比，绿色标出最低值。比较同一列，避免把不同指标合并排名。</p></header>
<input type="radio" id="mid" name="stat" checked><label for="mid">中位数</label><input type="radio" id="tail" name="stat"><label for="tail">P95</label>
<div class="mid">${content("median")}</div><div class="tail">${content("p95")}</div>
<section><h2>如何理解结果</h2><p>程序以常量字节执行查询、可选值回退与失败传播。各工具链采用默认开发配置。Go 冷构建重建标准库。Zig 使用 build-exe Debug，另测项目级 zig build，20 次无改动中位数 ${fmt(project.unchanged.median)} ms。</p>
<p>单独抽查小体积配置，单位字节。仅核对命中出口，不参与主表的默认配置对比。</p><p>${sizes.map((s: any) => names[s.id] + " " + fmt(s.bytes)).join(" · ")}</p>
<p>固定输入可能被常量折叠。启动数据不能用来排名持续计算吞吐或单次错误传播速度。</p></section></html>`);
