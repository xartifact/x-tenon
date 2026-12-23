# 0.2.0 自举实验十六 · 字节所有者与访问模式

TASK-2065 · US-664 · [Tenon 实现](../scalars/scalars.ten) · [差分](../scalars/differential.rs) · [Small 试题](trial.ts)

在直线程序里，访问权和所有权分别检查。调用未写模式时只允许隐式 read。检查器按绑定记录来源、消费位置和访问前缀，先为 edit 与 take 保留独占访问，全部实参通过后才提交调用转移。

| 绑定 | 读取 | 修改 | 转移 |
|---|---|---|---|
| val 所有者、take 参数 | 是 | 否 | 是 |
| var 所有者 | 是 | 是 | 是 |
| 只读视图、read 参数 | 是 | 否 | 否 |
| edit 参数 | 是 | 是 | 否 |

`moveBytes(take x)` 在表达式树中使用类别 9，定位到源绑定。移动后使用 x 时指向使用处，并关联移动位置。通过嵌套切片访问已被消费的根时，主位置为消费点，关联位置为视图使用处。调用 `count(edit x, len(x))` 中后一个实参的读取会与前一个实参的独占访问冲突。表达式类型输出区分 Bytes、View、ReadBytes、EditBytes。take 参数按所有者输出。新增诊断 18 模式、19 所有权、20 已消费、21 冲突。

Debug 和 Release 各对照十份源码的 4,462 个位置，包括 355 个所有者、99 个视图、127 个只读参数与 64 个可写参数。跨模块专项覆盖 8 组成功、26 组失败，对照 Rust HIR 的类型、首个诊断的分类、文件、起点和关联起点。另以完整比较文法复验。此处数字记录 TASK-2065 当时的源码规模。

系统 pi 使用 x-herald/Small、high、完整 SPEC、EBNF 和项目 Skill，禁工具。每份候选函数检查 72 种形式参数、实参模式与绑定组合，再装回原生程序处理十份自举源码。[首答](raw.jsonl)通过 2/3，首份使用了 Markdown 围栏，严格 JSON 解析失败。[一次反馈](repairs.jsonl)后累计通过 3/3。[成绩](score.jsonl)只衡量访问决策函数。

这一阶段尚未对分支和循环分别保存消费状态。也没有完成一般区间重叠、部分写入和跨函数返回视图的来源推导。每个源码字节额外预留 12 字节元数据，以最长文件为上限。该表示仍可调整。尚不能据此断言完整内存安全。

在 compiler 目录离线复验。

```bash
cargo test --offline --locked --lib scalars_match_seed -- --nocapture
cargo build --offline --locked
bun bootstrap/scalars/replay.ts target/debug/tenon --access
```
