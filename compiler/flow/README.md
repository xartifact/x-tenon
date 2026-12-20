# M3.4 · 分支、提前返回与逆序清理

MS-043 · US-649 · TASK-1949 · [SPEC S03、S05](../../SPEC.md) · [控制流研究](../../architecture/types/control-flow.md) · [上一轮原地编辑](../edit/README.md)

[程序](demo.tenon)中有两个独立判断。第一个分支提前消费 input 并返回，后续路径仍可使用来自 input 的 field。第二个分支只在首字节等于 65 时移交 header，另一条路径仍须负责清理它。

```tenon
if key < 65 {
    release(take input)
    return 11
}
if key == 65 {
    val moved = moveBytes(take header)
    val code = byte(moved, 0)
}
val suffix = "!"
val marker = byte(suffix, 0)
return byte(field, 0)
```

若把第一个 return 改成普通绑定，已消费 input 的路径也会到达最后一行。检查器拒绝这次改动，conflict 指向消费位置，related 指向后续 field 读取。即使示例数据让条件恒为假，静态检查仍覆盖两个分支。

## 原生跟踪

在 x-tenon 根目录运行。跟踪构建将事件写入标准错误。普通构建省略最后一个选项，程序不输出清理日志。

```bash
cargo build --locked --manifest-path compiler/Cargo.toml
compiler/target/debug/tenon build compiler/flow/demo.tenon --entry packet.start -o compiler/target/flow --trace-cleanup &&
  compiler/target/flow
echo "$?"
```

| input | 返回 | 实际事件顺序 |
|---|---:|---|
| @BC | 11 | take input → drop header |
| ABC | 66 | move header → drop moved → drop suffix → drop input |
| BXZ | 88 | drop suffix → drop header → drop input |

take 记录显式消费，move 记录所有权移交，drop 记录编译器插入的清理。ABC 路径中 moved 在分支结束时已退出作用域，随后只剩 suffix 和 input。BXZ 路径从未创建 moved，header 在函数出口由原位置清理。

## 编译器行为

- [解析器](../src/parse.rs)处理嵌套 if / else、布尔条件、U64 无符号比较和布尔相等性。比较晚于加减求值，不能串联。最多 32 层块，含函数体。函数必须在所有路径返回。循环和 match 仍不支持。
- [静态检查](../src/hir.rs)从同一状态分别检查两个分支。只有继续执行的前驱参与合流。可能已消费的集合取并集，用于禁止读取和再次消费。确定已消费的集合取交集，用于省去清理。可能覆盖借用区间的写入记录一并合流。分支局部绑定在出口移除，不泄漏到外层。
- 返回表达式先求值，再逆序清理当前仍有责任的绑定。分支局部所有者在正常离开块时就清理。只在部分路径上消费的所有者使用 DropIfLive。含分支的函数通过各自的 Return 操作表示出口，HIR 的 output 为 null。直线函数继续使用单一 output。
- [MIR](../src/mir.rs)只允许前向边。每个标量或视图的定义必须支配使用点。验证器拒绝未定义值、不可达块和缺少返回的路径。分支局部值即使在指令序列中排在前面，也不能直接用于合流后的代码。
- [LLVM 生成器](../src/native.rs)仅在跟踪构建中加入事件、条件清理标记及写日志指令。当前资源是静态或栈上字节存储，无外部析构调用。事件验证语言层面的清理责任，不能证明堆析构、文件关闭或清理失败的实现。算术和越界终止保留原来的故障出口，不承诺异常展开。

## 验收范围

[静态与原生测试](../tests/flow.rs)枚举每臂不修改、消费、重叠写、不相交写，以及是否提前返回，共 64 种组合。另验嵌套移交、无效分支内的错误、分支局部名、条件清理、只执行选中臂、求值失败和跟踪开销隔离。

系统 pi 采用 x-herald/Small、high、独立会话、禁工具，提供 draft.3、EBNF、Skill 和[同一重排题](trial.ts)。[评分器](replay.ts)核对词元，分别编译有无跟踪的版本，逐次检查退出码、标准错误和空标准输出。期望事件独立列出。题目给出了操作要求，未测试自由设计或诊断反馈后的自主修复。[答卷](small.jsonl) · [评分](score.jsonl)

从 compiler 目录运行。测试使用留存答卷。重新测量需 macOS arm64、Go、Rust 及已安装的本机工具链。

```bash
bash verify.sh
trial=$(mktemp)
bun native/compare/bench.ts target/debug/tenon 20 flow > "$trial"
bun views/report.ts "$trial"
```

本轮 32 项 Rust 测试和历史基线通过。Small 同一道题三次独立作答均首轮通过。三份答卷、三个输入、两种构建模式，共 18 次原生执行。移除提前返回的反例在第 8 行第 22 列触发 conflict，未生成产物。

## 性能与复测

采用 [M2 方法](../native/compare/README.md)，Apple M4 Pro、macOS arm64，Go 1.26.3、Rust 1.100.0，默认开发配置。每轮 4 条工具路径各 20 次，均关闭清理跟踪。把 ABC 改为 ACC，校验 66 和 67。两个输入都经过条件移交分支。[Go](demo.go) 和 [Rust](demo.rs) 对齐可观察输出，局部绑定的底层所有权机制不同。固定输入可能被折叠，不足以评估动态分支吞吐或堆析构耗时。

| 指标 | Tenon | Go | rustc | Cargo |
|---|---:|---:|---:|---:|
| 首轮编辑构建并运行 ms | 153.32 | 236.09 | 193.79 | 485.31 |
| 首轮编辑构建并运行 P95 ms | 947.40 | 442.58 | 406.41 | 735.47 |
| 复测编辑构建并运行 ms | 153.86 | 207.11 | 165.24 | 498.03 |
| 复测编辑构建并运行 P95 ms | 238.80 | 290.62 | 246.64 | 564.33 |
| 复测空缓存构建 ms | 81.00 | 1327.72 | 69.83 | 179.68 |
| 复测无改动构建 ms | 66.37 | 39.40 | 72.34 | 126.58 |
| 复测编辑后构建 ms | 65.72 | 86.96 | 71.73 | 176.69 |
| 复测运行 RSS MiB | 1.66 | 4.06 | 1.81 | 1.80 |
| 复测产物字节 | 33,432 | 2,214,658 | 468,344 | 471,288 |

除 P95 外取中位数。Go 空缓存包含标准库。Tenon 首轮第 10 和第 19 个样本的编辑后启动分别为 3028.13 和 823.56 ms，对应构建为 63.87 和 123.84 ms。首轮同期也有模型采样，复测未同时执行其他验收，无法确定延迟成因。两轮各保留全部样本。复测后修正了无上下文字面量的诊断，未改变该样例的生成逻辑。[首轮](raw.jsonl) · [首轮汇总](raw-summary.jsonl) · [复测](repeat.jsonl) · [复测汇总](repeat-summary.jsonl)
