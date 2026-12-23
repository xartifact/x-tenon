# M4.6 · 三模块阶段验收、函数移动与七路径采样

Phase 3D · US-650 · TASK-1956 · [SPEC](../../SPEC.md) · [路线图](../../ROADMAP.md) · [参考样例](../../architecture/program/linking/)

[三模块参考程序](../../architecture/program/linking/)的完整 reader、stream、scale 已在原生编译器运行。四组布尔输入分别返回 102、37、91、91，标准输出为空，清理事件与参考执行器一致。函数移入调用模块、同模块合并和六种文件顺序都不改变检查结果。三份 pi Small 迁移答卷的离线回放见 [score.jsonl](score.jsonl)。七条构建路径的 20 轮采样与三出口启动见[构建记录](bench.jsonl)和[汇总](bench-summary.json)。

## 四组退出与清理

[原版程序](tenon/)使用补上的无参 `reader.start` 作为入口。`inspect(empty, failed)` 的四种组合按参考执行器 `invokeBranch("reader.inspect", …)` 核对：`--trace-cleanup` 的标准错误逐行等于下列事件，标准输出始终为空。

| empty | failed | 退出码 | 清理事件 |
|---|---|---|---:|
| false | false | 102 | take prefix → take data |
| true | false | 37 | take prefix → drop data |
| false | true | 91 | drop prefix → drop data |
| true | true | 91 | drop prefix → drop data |

take 表示程序显式消费，drop 表示作用域退出自动清理。六种文件顺序 `rsx`、`rxs`、`xrs`、`xsr`、`srx`、`sxr` 的 `check` JSON 相同。

## 两次移动

1. **模块内移动**：把 scale 的 `readRank` 和 `encode` 原样移到 reader 的 `inspect` 之后，`advance` 留在 scale 并改为 `pub`。reader 写 `use scale.advance` 并本地调用 `encode`。四组退出码和清理事件与原版相同。
2. **同模块合并**：去掉 reader 的 import，把 stream 和 scale 的声明并入 reader，跨模块调用改为 local 名。四组结果仍与原版相同。

[回放脚本](replay.ts)对两者逐项断言。第 5 步还逐份核对三份答卷的词元与目标一致，并分别注入下列变化。

## 三条诊断

| 变更 | 文件 | code | 主 span 词元 | related 词元 / 信息 |
|---|---|---|---|---|
| 把 stream 的 body 契约扩大为 `x \| y` | reader | `conflict` | `prefix` | related 为 `body`，span 位于提前释放与后续解构 |
| 新增 `Timeout` 枚举成员 | reader | `exhaustive` | `match` | 信息为 `missing pattern Timeout` |
| 再激活 `rival.advance` | reader | `ambiguous_method` | `advance` | 信息同时含 `rival.advance` 与 `scale.advance` |

## pi Small

[迁移题](trial.ts)加载完整 SPEC、EBNF 与项目技能，固定 x-herald/Small、high、禁工具。[三份原始答卷](raw.jsonl)未改动，sha256 见[data.sha256](data.sha256)。[回放脚本](replay.ts)只重放答案，不调用模型；三份答卷均与题目目标词元一致，均无需修复轮次。

每份答卷执行六次真实构建和运行：原版 widened 展开的四组、把失败改为 `Fault.Offline` 的第五组（92）、把成功切片改到 `x` 的第六组（126）。三份都得到相同结果：

| 场景 | 退出码 | 清理事件 |
|---|---:|---|
| false, false | 102 | take prefix → take data |
| true, false | 37 | drop prefix → drop data |
| false, true | 91 | drop prefix → drop data |
| true, true | 91 | drop prefix → drop data |
| Offline 失败 | 92 | drop prefix → drop data |
| slice(x, 0, 2) | 126 | take prefix → take data |

三次首答用量分别为 5,721 输入、3,348 / 3,326 / 2,708 输出 token，合计 5,721 输入、9,382 输出 token。每次新增 `Timeout` 均在 reader 报 `exhaustive`，每次新增 `rival` 均报 `ambiguous_method`。单题重复不能估计一般任务通过率。

## 七条构建路径

在 macOS arm64 上以 `bench.ts` 对七条路径采样：tenon、go、rustc、cargo、zig、c、cpp。每路径 20 轮完整阶段（fresh、unchanged、edit、api），每轮轮换顺序，另 7 次空缓存冷构建和三出口各 100 次启动。Zig 固定为 0.17.1；未发现本机可执行文件时按 [zig.json](../../research/01-build-costs/evidence/zig.json) 校验下载。构建记录共 2,247 行，汇总由[重算脚本](bench-report.ts)从原始行生成。

机器为 Apple M4 Pro、24 GiB、macOS 27.2.1 arm64、Bun 1.4.5、Apple Clang 21.0.0、Zig 0.17.1、Go 1.26.3、Rust 1.100.0。完整版本见 [tools.txt](tools.txt)。时间为毫秒，除 P95 外为中位数。

| 工具链 | 冷构建 | 无修改 | 编辑重建 | 编辑重建 CPU | 编辑并启动 | P95 |
|---|---:|---:|---:|---:|---:|---:|
| Tenon | 83.43 | 78.14 | 73.86 | 92.21 | 388.62 | 605.78 |
| C17 | 97.47 | 66.07 | 65.22 | 85.92 | 388.10 | 469.56 |
| C++23 | 212.66 | 168.69 | 167.02 | 192.91 | 478.30 | 613.53 |
| Zig Debug | 37840.53 | 113.20 | 984.24 | 1079.21 | 1366.98 | 1480.31 |
| Go | 1630.40 | 51.11 | 89.89 | 177.20 | 429.47 | 498.28 |
| rustc | 369.83 | 80.44 | 79.71 | 134.65 | 464.97 | 656.39 |
| Cargo dev | 250.06 | 129.51 | 182.63 | 227.36 | 504.15 | 543.24 |

| 工具链 | 命中 | 缺失 | 失败 | 构建 RSS | 运行 RSS | 产物 B | 目录净增 KiB |
|---|---:|---:|---:|---:|---:|---:|---:|
| Tenon | 0.996 | 0.990 | 0.992 | 39.02 | 1.67 | 33,576 | 36 |
| C17 | 1.040 | 1.017 | 1.012 | 38.98 | 1.67 | 33,624 | 36 |
| C++23 | 1.055 | 1.047 | 1.034 | 57.53 | 1.66 | 44,040 | 44 |
| Zig Debug | 1.343 | 1.333 | 1.341 | 436.67 | 1.86 | 2,002,584 | 18,404 |
| Go | 1.793 | 1.744 | 1.724 | 319.27 | 3.97 | 2,214,866 | 2,164 |
| rustc | 1.272 | 1.227 | 1.203 | 89.28 | 1.80 | 468,728 | 460 |
| Cargo dev | 1.236 | 1.210 | 1.191 | 92.56 | 1.81 | 470,200 | 980 |

构建 RSS 取空缓存冷构建（`cold.rssMiB`），运行 RSS 取 100 次命中启动的 RSS 中位数（`launches["102"].rssMiB.median`），目录净增与产物 B 取 `fresh` 阶段本地增量及冷构建产物大小。Zig 项目缓存 20 轮均报告缓存命中并保留产物 inode，无修改中位数为 113.20 ms。其他路径无修改重建均未报告缓存命中。运行 RSS 不含缺失与失败出口；三出口均核对退出码与空标准流。Zig 冷构建包含编译器支持组件，耗时单独列示。此表只说明同一固定程序的开发循环成本，不代表动态输入吞吐、复杂项目编译能力或安全排名。

## 不支持的组合与边界

- 原生构建、回放和三出口执行只在本轮 macOS arm64 验证；非 Darwin arm64 时 `verify.sh` 只校验摘要。
- 语言层面沿用既有边界：结构体字段限定为非空 U64 列表，泛型只支持一个类型参数、一个协议约束和一个 read 参数；不支持多重约束、任意嵌套值类型、通用协议方法体和运行时动态分派。match 不支持任意泛型嵌套、守卫和通配符。
- 文件列表由驱动显式给出，不扫描目录；六语言移植是手写的等价程序，不是 Tenon 编译器输出。
- Small 只重放既有三份答卷，不重跑模型；不能据此推断一般任务的首答通过率。三份答卷都使用同一道迁移题。
- 基准不包含工具链安装、SDK、系统文件缓存清理或起停开销；共享缓存不能按工作树数量直接相乘。Zig 需 0.17.1，其他工具链需本机已安装 Go、rustup 和 Apple Clang。

## 复跑

在 x-tenon 根目录执行。摘要校验只需要 shasum；原生回放需要 macOS arm64 与已构建的 Tenon；重采样需要本机 Bun、Go、rustup、Apple Clang 和 Zig 0.17.1。

```bash
cargo build --offline --locked --manifest-path compiler/Cargo.toml
bun compiler/integration/replay.ts compiler/target/debug/tenon compiler/integration/raw.jsonl
bun compiler/integration/bench-report.ts compiler/integration/bench.jsonl | diff -u compiler/integration/bench-summary.json -
bash compiler/verify.sh
```

`verify.sh` 只校验既有采样和摘要，不重跑 20 轮基准。重新采样时设置 `ZIG` 为 0.17.1 可执行文件路径，运行：

```bash
export ZIG=/path/to/zig-aarch64-macos-0.17.1/zig
bun compiler/integration/bench.ts compiler/target/debug/tenon > compiler/integration/bench.jsonl
bun compiler/integration/bench-report.ts compiler/integration/bench.jsonl > compiler/integration/bench-summary.json
```

本次完整采样耗时 6 分 22 秒。`replay.ts` 的输出逐字写入 [score.jsonl](score.jsonl)。

[原始答卷](raw.jsonl) · [回放结果](score.jsonl) · [构建记录](bench.jsonl) · [汇总](bench-summary.json) · [工具版本](tools.txt) · [汇总脚本](bench-report.ts)
