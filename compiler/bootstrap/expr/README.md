# 0.2.0 自举实验十 · 函数体表达式

TASK-2058 · US-664 · [Tenon 实现](expr.ten) · [种子差分](differential.rs) · [定长缓冲区](../storage/README.md)

## 交付边界

Tenon 可以从一份 UTF-8 源码的指定词元开始，迭代解析一个表达式并交还下一词元的位置。已覆盖十进制数、布尔值、标识符、单行字符串、未限定和模块限定的调用、普通实参的 read/edit/take 前缀、byte 下标、slice 端点、左结合加减和一次比较。加减先于比较，每个实参独立保存待输出操作。

例如 `a + byte(buf, i - 1) < n` 按顺序输出 a、i、1、减号、以 buf 为基址的读取、加号、n、小于号。节点引用源码，不复制标识符和常量。

当前入口每次从文件开头核对传入偏移是否位于词元边界。后续[语句块实验](../blocks/README.md)已通过 append 将可信游标和复用缓冲区传入表达式解析器。暂不支持记录、字段与方法链、显式接收者模式、moveBytes、匹配、可选值及错误传播。子集之外的语法可能被提前截断或按普通调用读取。调用者须核对返回的结束词元。解析成功不代表类型或所有权正确。

## 节点和限制

- 输入至多 1 MiB，栈 16 层（含根），每层 24 字节，调用最多 255 个实参。输出按输入字节数的十倍加五预留。上限为实验选择。
- 前五字节是状态和小端 U32 游标。状态 0 表示成功，游标指向下一词元或 EOF。状态 1 表示语法失败，2 表示子集限制，游标指向错误起点，均不输出部分节点。输入或游标不合法时退出 3，UTF-8 不合法时退出 8。
- 每个后序节点占 10 字节，包括一个类别字节、一个子节点数字节和两个小端 U32 组成的半开字节区间。类别 1 至 7 依次为标量或字面量、调用、byte、slice、加减、比较、实参模式。调用指向限定名或函数名，byte 和 slice 指向基址，其余指向自身词元。区间是节点的定位依据，不含整棵子树。
- [树索引模块](../tree/tree.ten)公开了 put 和 get 来复用小端读写。旧排序题的真实诊断包含绝对字节位置，新增两个 pub 后位置移动了 8 字节。该题按[原始源码快照](../tree/tree-2054.txt)回放，当前建表实现另由 Rust 差分与定长存储题验证。

## 验收

TASK-2058 当时的 Debug 和 Release 各检查六份真实自举源码中的 893 个表达式起点，在词元流中选取 val、var 初始化式及 if、while、return 后的表达式。另有 11 个成功样本和 17 个错误样本。每种模式共核对 904 个成功表达式的 2,913 个节点、结束位置，以及 17 项错误状态和起点。还单独验证非法游标、暂缓语法及第 256 个参数等限制。没有比较完整错误消息。TASK-2059 调整源码后，同一脚本每种模式核对 912 个成功表达式、2,953 个节点和 17 项错误。TASK-2060 更新签名扫描后为 914 个成功表达式、2,959 个节点和 17 项错误。

系统 pi 使用 x-herald/Small、high、完整 SPEC、EBNF 和项目 Skill，禁用工具。[任务](trial.ts)限定实现 finish，要求按顺序输出并清空当前栈帧的待处理节点，保留外层状态。三份[独立答卷](raw.jsonl)首轮均通过[41 个原生样本](score.jsonl)，其中 36 个成功、5 个失败。成绩只反映该函数。

在 compiler 目录执行以下命令。最后一条命令在原始文件中从字节位置 7 开始解析，遇到右花括号即停止。

```bash
cargo test --offline --locked --lib postfix_matches_seed -- --nocapture
cargo build --offline --locked
bun bootstrap/tree/replay.ts target/debug/tenon --expr
out=$(mktemp -d)
target/debug/tenon build bootstrap/{lexer,header/header,names/names,tree/tree,expr/expr}.ten --entry expr.start --profile release -o "$out/parse"
echo 'return a + byte(buf, i - 1) < n }' > "$out/input"
"$out/parse" "$out/input" 7 | od -tx1
```
