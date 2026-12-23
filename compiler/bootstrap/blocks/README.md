# 0.2.0 自举实验十一 · 语句块与错误恢复

TASK-2059 · US-664 · [Tenon 实现](blocks.ten) · [Rust 差分](differential.rs) · [表达式](../expr/README.md)

## 一份源码内连续解析

`blocks.start` 读入一个 UTF-8 文件，复用模块头、导入和函数签名解析，按声明顺序输出顶层函数体。在这个子集里，Tenon 已能读完实现解析器自身的七份源码。Rust 种子仍负责构建可执行文件。

- 支持 val、var、局部赋值、独立函数调用、return、if/else、while、release 和 setByte。setByte 的下标接受完整表达式，值只接受一个原子，原子内的调用参数仍可包含运算。
- 每份文件只申请一次节点区和一次解析栈。节点区容量为源码字节数的十倍加 13，栈中 384 字节供表达式使用，其余 32 字节记录每层块的开启方式。函数体算第一层。表达式入口重置待处理运算符，每个函数的节点从同一缓冲区起点重新写入。这里没有测量峰值 RSS 或加速比。
- 若函数体出错，仅发布该函数的错误头，再从左花括号按词元跳到配对右花括号。后续函数继续输出，进程保留首次失败状态。括号失配或签名损坏时无法保证继续定位下一函数。
- 只跳过数据声明与 impl 的主体。暂未解析模式匹配、解构、字段赋值、方法链和错误传播等完整语法。子集外可能截断或按普通调用处理。结果不检查名称绑定、类型和所有权。

## 实验记录格式

每个顶层函数先输出 13 字节头，依次为一字节状态、下一词元或错误的起点、含头的记录总长、函数名起点。后三项均为小端 U32，位置均从源码第零字节算起。状态 0 成功，1 语法错误，2 子集限制。非法 UTF-8 退出 8，超过 1 MiB 的合法输入退出 3，两者都不输出记录。

节点沿用表达式的 10 字节格式。语句标记先于所属表达式，表达式仍按后序输出。标记的子节点数字段为零。

| 标记 | 顺序与定位 |
|---|---|
| 10–12 | val、var、赋值，定位到绑定名 |
| 13–16 | return、if、while、else，定位到关键字 |
| 17 | 独立调用的首词元，后接调用树 |
| 18–19 | setByte 的目标名、release 的绑定名 |
| 20–21 | 左、右花括号 |

## 验收

TASK-2059 的 Debug 与 Release 各对照 7 个模块的 78 个函数、6,432 个节点。后续[局部名称绑定](../bindings/README.md)拆出签名扫描入口后，这七份源码包含 79 个函数、6,444 个节点。Rust 从语法树取语句和表达式，从词元补回花括号与空 else。完整记录逐字节一致。另测空模块、嵌套分支、注释与字符串内的花括号、32 层边界、14 个失败输入、坏好交替的四个函数、无效编码与超限输入。失败比对状态和首个错误字节，不比较错误文案。

系统 pi 使用 x-herald/Small、high、完整 SPEC、EBNF 和项目 Skill，禁用工具。[题目](trial.ts)要求替换真实模块的 store 函数体。每份可构建的答卷执行 4 个合法和 12 个非法输入，比较退出码、诊断和全部输出字节，后续健康函数也纳入比较。

[三次独立首答](raw.jsonl)中第 1、3 次通过。第 2 次 JSON 解码后仍含字面量 `\n`，导致辅助函数白名单误读紧随其后的调用名。收到笼统的格式反馈后，[修复答卷](repairs.jsonl)混入说明文字，编译失败。[正式成绩](score.jsonl)首答及一次反馈后均为 2/3。对原始第 2 份单独做[换行还原](newlines.jsonl)，16 项全部通过。这说明本例可通过改善输出通道处理，现有证据不足以支持修改 Tenon 语法。该还原仅用于本题，不能对任意源码全局替换字符串中的转义符。

在 compiler 目录可离线复验。

```bash
cargo test --offline --locked --lib blocks_match_seed -- --nocapture
cargo build --offline --locked
bun bootstrap/blocks/replay.ts target/debug/tenon
bun bootstrap/blocks/replay.ts target/debug/tenon --newlines
out=$(mktemp -d)
target/debug/tenon build bootstrap/{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks}.ten --entry blocks.start --profile release -o "$out/blocks"
"$out/blocks" bootstrap/blocks/blocks.ten > "$out/nodes.bin"
```
