# 原生 while 与标量赋值

US-661 · TASK-2041、2043、2044 · [控制流参考实验](../../architecture/program/safety/README.md) · [六语言实测](bench/README.md)

[累加样例](sum.ten)从 1 累加到 10，返回 55。到达 stop 时提前返回，不计入该轮数值。输入为 0 时直接走循环后的返回语句。将入口换成读取命令行参数，同一份二进制可以处理不同上限与停止点。

```bash
# 在 compiler 目录
cargo build --offline --locked
d=$(mktemp -d)
target/debug/tenon build loops/sum.ten --entry sum.start -o "$d/sum"
"$d/sum" || echo "$?"
bun loops/safety.ts target/debug/tenon
bun loops/replay.ts target/debug/tenon | diff -u loops/expected.jsonl -
bash loops/bench/run.sh
```

## 实现与边界

- `var` 支持 U64 和 Bool 赋值，`val` 仍不可改写。可变标量读取用 Load，不把初始化常量用作后续证明。可变下标不能直接证明安全时，prove 返回 unknown，原生保留访问检查。
- 每轮重新求值条件。退出状态包含零轮路径。只有继续执行的分支需要恢复循环头依赖的资源状态，提前返回仍按当前作用域逆序清理。非 Unit 函数不能仅靠循环体内的 return 证明所有路径有返回。
- MIR 使用独立的 Repeat。目标必须支配回边来源。去掉合法回边后，其余跳转仍须向前。局部标量、记录字段、回退槽和栈缓冲区在函数入口分配，初始化留在原位置。跟踪模式逐轮重置条件清理标记。回归覆盖 200 万次局部变量初始化、循环内跨分支清理、65 字节可写缓冲区复用和整数溢出。
- 回边上移交外部所有者触发 loop_move，附带定义位置。[TASK-2054](../bootstrap/tree/README.md) 已允许入口没有同根视图绑定的跨轮编辑，其余情况保守拒绝。循环内直接读文件或写输出流也保守拒绝。[对照](safety.ts)分别记录参考图的冲突和原生诊断，不把能力缺口当作完整借用分析。
- 动态参数用于 byte 或 slice 时，越界诊断由实际 MIR 访问决定，即使程序没有静态字符串也会生成。短参数测试应返回 72。

## Agent 验收

pi 使用 x-herald/Small、high、禁工具、三个独立会话，提供完整 SPEC、EBNF 和项目 Skill。题目要求嵌套循环按三角形逐格计数，到指定列时立即返回。每份答卷经参考解释器和原生代码执行九组输入，独立公式判定，包含零次、末列、超过列数和 U64 最大上限配合提前退出。

| 作答 | 首轮 | 输入 / 输出 token | 反馈后 |
|---|---:|---:|---:|
| 1 | 9/9 | 5377 / 6086 | 无需重试 |
| 2 | 9/9 | 5378 / 6164 | 无需重试 |
| 3 | 5/9 | 5376 / 16380 | 9/9，另用 5542 / 7325 |

第三份首答只在行末累加，提前退出时丢失当前行已访问的格子。首次反例为 limit=6、stop=2，期望 2，两个执行器都得到 1。只反馈这一例，修复后其余反例也通过。首轮 2/3，一次反馈后累计 3/3。该题只衡量单一任务的表现。

[首答](raw.jsonl) · [首评](score.jsonl) · [修复](repairs.jsonl) · [联合回放](expected.jsonl) · [Rust 测试](../tests/loops.rs)
