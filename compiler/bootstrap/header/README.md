# 0.2.0 自举实验三 · 模块头与导入

2026-12-22 · MS-051 · US-664 · TASK-2049 · [路线图](../../../ROADMAP.md) · [S01](../../../SPEC.md#s01-源文件和名称)

[header.ten](header.ten) 直接调用 [lexer.ten](../lexer.ten) 的 UTF-8 校验、跳过空白和词元结束位置函数。解析以当前字节偏移和原始只读视图为输入，不经过外部词元文件。入口接收一个源码路径及一份已存在的模块名称列表。列表在测试中用空白分隔，假定每个名字已校验且唯一。当前实验没有实现工作区发现、全项目加载和函数体解析。

先检查 `module name`、连续的 `import name` 和后续声明的起点，再按出现顺序检查自导入、缺失依赖和重复导入。已有模块与新文件同名时，按新文件后加入的顺序报告其模块名。成功后返回模块名、导入列表和下一词元起点，遇到 `use`、`pub`、`fn` 或 `impl` 就交接。声明内部是否正确留给后续阶段。解析失败时只发出一条错误及其跨度。非法 UTF-8 以 8 退出。

## 本机复验

在 compiler 目录运行以下命令。原生程序写出紧凑跨度记录。[inspect.ts](inspect.ts) 只为测试解码输出，列号按 Unicode 标量从 1 起算，字节区间从 0 起算，右端不包含在内。

```bash
cargo test --offline --locked --lib headers_match_seed -- --nocapture
cargo build --offline --locked
out=$(mktemp -d)
target/debug/tenon build bootstrap/lexer.ten bootstrap/header/header.ten --entry header.start --profile release -o "$out/header"
bun bootstrap/header/inspect.ts "$out/header" methods/client.ten "inc peek model"
bun bootstrap/header/replay.ts target/debug/tenon
bun bootstrap/header/scale.ts "$out/header" > "$out/scale.jsonl"
```

例如，输入以下源码、已知模块为 log 时，返回 `import: duplicate import`，定位到第 4 行第 8 列的第二个 log，字节区间为 [37, 40)。

```tenon
module demo
import log
// 榫
import log
```

## 验收

[差分测试](differential.rs) 在 Debug 和 Release 各执行一次。真实文件用 Rust 解析结果建立反序的可用名称列表，对照模块名、各导入名、字节范围、行列和下一阶段的起点。独立用例用指定依赖构造空模块，由种子 HIR 检查产生预期诊断，核对错误码、消息和原始片段。两组数据的用途不同，真实文件组只检查已提供依赖时的表现。

| 每个模式 | 结果 |
|---|---|
| 30 份源码、19 项导入 | 全部一致，覆盖解析器自身与带 use 的客户端 |
| 101 个独立用例 | 9 个接受，92 个拒绝，全部一致 |
| 非法 UTF-8 | 无部分输出，退出 8 |

[系统 pi 题面](trial.ts)要求独立实现 `contains`，以完整词元为单位匹配名字。x-herald/Small、high、加载 SPEC、文法和项目 Skill，禁用工具。三份[原始首答](raw.jsonl)分别放回完整的 Release 解析器，每份通过 24/24 例，无需修复。[回放](replay.ts)对照已通过 Rust 差分的 Tenon 版本，失败时保留源码、名称列表以及解码后的期望与实际记录。[成绩](score.jsonl)只说明这一函数在该样本上的表现。

## 游标与名称查找

当前偏移即可交接下一阶段，暂不需要为模块头分配完整词元数组。重复检查会扫描每条导入之前的源码，可用模块查询也线性扫描。固定宽度名称和同规模清单下，查找总工作量为二次增长。应分别评估游标表示和名称索引。

[采样脚本](scale.ts)在 Apple M4 Pro、macOS 27.2.1 arm64、Apple clang 21 Release 下使用反序名称表。预热两轮，轮换顺序运行 15 轮，校验退出、输出长度及标准错误。[75 次原始记录](scale.jsonl)包含进程启动、读文件、解析、解析后的输出和退出，不单独计查找耗时。

| 导入数 | 源码字节 | 中位 ms |
|---:|---:|---:|
| 0 | 15 | 1.755 |
| 32 | 495 | 1.699 |
| 128 | 1,935 | 1.792 |
| 512 | 7,695 | 5.449 |
| 1,024 | 15,375 | 14.076 |

小规模差异接近启动噪声。[TASK-2050](../activation/README.md) 已从现有游标继续解析 use。历史 Small 题使用[原解析器快照](header-2049.txt)回放。[TASK-2051](../names/README.md) 已在进程内单独测量导入建表和查询，记录额外存储成本并检查诊断顺序。当前数据不足以据此选定长期集合接口。
