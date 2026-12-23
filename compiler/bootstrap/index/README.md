# 0.2.0 自举实验二 · 索引表达式

TASK-2048 · [词法器](../lexer.ten) · [原实验](../README.md) · [安全测试](../../tests/index.rs)

## 决策

在 Rust 种子编译器中，`byte` 的下标、`slice` 的两个端点以及 `setByte` 的写入下标均接受当前原生子集中的 U64 表达式。通用文法的调用参数已经允许表达式。此处只改原生实现，未改 SPEC、EBNF、Skill、TypeScript 参考执行器或写入值的语法。

```tenon
module probe
pub fn start() -> U64 {
    var data = "abc"
    val tail = slice(data, 1 + 1, len(data))
    setByte(edit data, 1 - 1, byte(tail, 0))
    return byte(data, 0)
}
```

示例读取区间 [2,3)，将 c 写入偏移 0，运行返回 99。编译器从左向右各求值一次。索引表达式可以调用函数、读取嵌套字节或用 `?` 提前返回。计算溢出和下溢仍以 70 退出，字节越界仍以 72 退出。

- 计算读取下标或切片端点时，保护基址所有可能的来源，拒绝在下标里修改或消费这些来源。
- 写入从第一个实参起独占目标。因此 `setByte(edit data, len(data) - 1, 0)` 会冲突。先绑定 `val last = len(data) - 1` 再写入即可。已有的静态不相交例外仅用于直接读取的源视图，不延伸到该读取内部的索引计算。
- 区间判定与 `prove` 共用 HIR 常量。仅传播确定的值、有效范围长度和没有溢出的加减。对变量加载、动态长度、普通调用和溢出保持未知。证明仅覆盖 `byte_index`，不会删除原生运行检查。切片作为读取基址时，现有证明器仍会返回 `unknown_length`。

## 复验

在 compiler 目录执行。原生测试覆盖 Debug 和 Release，观察调用顺序、早退清理与失败出口。两次答卷回放均用 Release，将候选函数放回完整词法器，逐字节比较 16 个输入的输出。

```bash
cargo test --offline --locked --test index
cargo build --offline --locked
bun bootstrap/replay.ts target/debug/tenon
bun bootstrap/replay.ts target/debug/tenon --index
```

## 固定答卷的编译器对照

修改前回放与[原成绩](../score.jsonl)一致。[相同答卷在新编译器上的成绩](../index-score.jsonl)保留原问题、诊断反馈与修复，不用新错误替换历史题面。

| 首答 | 旧编译器 | 新编译器 |
|---|---|---|
| 1 | 在索引加号处报 `expected )` | 继续检查后发现给 val 重新赋值 |
| 2 | 16/16 通过 | 16/16 通过 |
| 3 | 在索引加号处报 `expected )` | 16/16 通过 |

首答从 1/3 变为 2/3。两份历史修复仍有 JSON 外说明，严格评分不通过。原题明文限制了索引写法，此对照仅回答相同代码在两版编译器上能否正确运行。

## 独立采样

系统 pi 使用 x-herald/Small、high、完整 SPEC、EBNF 与项目 Skill，禁工具。保留原题，仅将单个名字或数字的限制换成 U64 表达式。每份失败答卷最多接收一次原生编译诊断或运行反例。[首答](raw.jsonl) · [修复](repairs.jsonl) · [成绩](score.jsonl)

| 试次 | 首答 | 一次修复 |
|---|---|---|
| 1 | 调用了不存在的 b 函数 | 可编译，仍将 `///` 末尾斜线识别为词元 |
| 2 | 连续两行注释只跳过第一行 | 16/16 通过 |
| 3 | 直接使用 `byte(src, i + 1)`，16/16 通过 | 无需修复 |

首答 1/3，单轮修复后累计 2/3。保留索引表达式的依据是减少语法例外、允许真实正确程序通过，并通过了安全回归。小样本不足以说明模型整体成功率上升。后续优先验证 Agent 能否依据首个不同词元、源码位置与原始片段修复语义错误。目前反馈提供十六进制差异，解读需要知道记录格式。
