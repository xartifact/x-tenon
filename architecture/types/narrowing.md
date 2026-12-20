# Phase 2F · 稳定值收窄、穷尽匹配与分支借用

2026-12-20 · US-642 · TASK-1931 · ADR-055 proposed · [拟议条文](narrowing.json) · [上一轮可选借用](optional-views.md) · [控制流](control-flow.md)

**建议让常见的缺失处理只写一个守卫。** 缺失需要提前退出时用 if，选择一个默认值时用 ?. 和 ?:，不同变体需要独立的行为、绑定或资源清理时用 match。保留 val 与 none，不添加新的解包关键字。

## 判空后为什么可以直接访问

[查询库](../program/narrowing/plain.tenon)返回 Pair?。在[调用方](../program/narrowing/guard.tenon)中，缺失分支已经退出，继续执行到 byte 时 p 一定有值。

```tenon
val p = lib.lookup(b, a, missing)
release(take b)
if p == none { return 0 }
val n = byte(p.tail, 0)
release(take a)
return n
```

1. p 是一次求值的不可变局部绑定。`if p != none` 在真分支提供同一事实。若缺失分支也能到达后续读取，则拒绝直接访问。重复调用、可变绑定或其他位置的判空都不能替代对 p 的判断。
2. 存在性与借用有效性分开检查。p.head 来源为 b，p.tail 来源为 a。提前释放 b 后，p 有值只允许读取仍有效的 tail，改为读取 head 会触发 conflict。
3. [Kotlin 的 Smart Cast 稳定性条件](https://kotlinlang.org/spec/type-inference.html#smart-cast-sink-stability)要求收窄所依赖的值不能在分析之外改变。Tenon 沿用[阶段二 A](../core/README.md)的方向，首轮只接受 val。未来支持 var 时，应将赋值、独占别名写入和挂起作为可能撤销事实的边界。

## 哪些地方值得用 match

在本轮[实际对照](../program/narrowing/report.json)里，同一查询的三种写法都只执行一次 lookup，命中时返回 98，缺失时返回 76。字符数只统计各自的单行处理片段，不含共同前缀。前两种直接读取字节，第三种先选视图再读字节，未据此推断编译性能或普遍的优劣。

| 需求 | 实验写法 | 片段字符数 |
| --- | --- | ---: |
| 缺失即退出 | `if p == none { return byte(backup, 1) } return byte(p.tail, 0)` | 62 |
| 两种情况分别生成标量 | `val n = match p { some(q) => byte(q.tail, 0) none => byte(backup, 1) } return n` | 79 |
| 先选视图再继续计算 | `val chosen = p?.tail ?: slice(backup, 1, 3) return byte(chosen, 0)` | 66 |

**分支内提前释放是 match 的明确收益。** 当 chosen 可能来自 a 或 backup 时，在读取前无条件释放 backup 会损坏缺失路径。将读取留在各自分支内，两个分支都能提前释放未使用的缓冲区。下面的代码已在[对照脚本](../program/narrowing/report.ts)执行。

```tenon
match p {
    some(q) => { release(take backup) return byte(q.tail, 0) }
    none => { release(take a) return byte(backup, 1) }
}
```

若需要统一处理不同变体产生的值，先在分支内计算独立标量，再合流。若合流的是借用视图，仍需保留所有可能来源。本轮匹配表达式只产出 U64。

## 覆盖、解构与 API 演进

借鉴 [Rust 对 match 完整覆盖的检查](https://doc.rust-lang.org/book/ch06-02-match.html#matches-are-exhaustive)，建议让语句和表达式共用一套变体检查。检查器根据被匹配值的类型取候选，报告遗漏、重复、未知成员与载荷绑定不匹配。闭合枚举首版不允许通配符。依赖缓存应纳入枚举的成员和载荷形状，新增变体时重查所有匹配点。

```tenon
pub enum Status { Hit(value: U64), Empty, Retry(delay: U64) }

pub fn run(status: Status) -> U64 {
    val n = match status {
        Hit(k) => k
        Empty => 0
        Retry(d) => d
    }
    return n
}
```

[枚举示例](../program/narrowing/enum.tenon)中，k 和 d 只在各自分支可用。一个迁移错误同时重复 Hit 并遗漏 Retry，单次诊断给出 `duplicate Hit, missing Retry`。

[嵌套示例](../program/narrowing/app.tenon)读取[返回 Result 的查询](../program/narrowing/lib.tenon)。外层按 ok(item) 与 err(e) 处理，内层按 some(q) 与 none 处理。只有 some 分支绑定借用记录 q。该例将错误明确映射为本地状态码 91。若只需传播错误，继续采用 ADR-054 的后缀问号。

| 路径 | 返回值 | [执行事件](../program/narrowing/example.jsonl) |
| --- | ---: | --- |
| ok(some) | 98 | 显式消费 b，读取 tail，显式消费 a |
| ok(none) | 17 | 显式消费 a，退出时清理 b |
| err | 91 | 退出时依次清理 b、a |

## 实验结果与限制

[实验检查器](../program/narrowing/model.ts)复用现有源码解析器、上一轮查询实现和核心借用检查。围绕一次稳定观察，分别检查所有可能的标签路径，包括测试输入没有命中的变体。只有有值路径会创建字段借用。运行时按实际标签选定一条路径，按语句顺序计算局部值，核对清理事件。对于两个分支都能到达的读取，任一继续路径缺少存在性证明都拒绝整个程序。

[独立反例与组合测试](../program/narrowing/narrowing.test.ts)遍历投影字段、释放目标、参数反转、来源扩大、释放时机和缺失分支是否显式消费，共 64 种程序。40 种通过并执行命中和缺失两条路径，24 种因仍需要已释放来源而拒绝。比例由构造方式决定。

当前支持单次查询或单个枚举参数，具名稳定绑定、单个 U64 枚举载荷、按分支返回与 val 初始化位置的标量 match 表达式。安全投影对照由上一轮 optional 配置执行。尚未覆盖多个独立查询的关联、嵌套模式语法、开放枚举、带条件的匹配臂、循环以及可变位置的重新收窄。逐标签展开不宜直接推广到多个独立观察，后续应复用控制流图的合流分析。

## pi Small 验收

系统 pi 使用 x-herald/Small、high。每题独立会话，加载 Tenon Skill 与[实验规则](../program/narrowing/tasks.ts)，禁用工具。宿主[离线评分](../program/narrowing/replay.ts)核验严格 JSON、允许修改的模块、签名、词元、操作次序、调用次数、清理事件和结果。

| 题目 | 首轮结果 | 输出 token |
| --- | --- | ---: |
| guard 调整守卫与所有者消费顺序 | 两种输入通过 | 1,111 |
| nested 修复嵌套分支与缺少的错误处理 | 四种标志组合通过 | 1,497 |
| evolve 新增载荷变体，消除重复分支 | 七个输入通过，包含 U64 最大值 | 210 |

严格首轮 3/3，共 13 个运行输入，未追加反馈。[原始问答](../program/narrowing/results.jsonl)和[评分记录](../program/narrowing/score.jsonl)可离线复核。每题仅一份答案，且提示提供明确语法和目标行为，无法推断模型在无提示项目中的成功率。

在 architecture/program 运行以下命令。前 3 行离线执行，后 4 行单独重新采集。

```bash
bash verify.sh
bun narrowing/run.ts
bun narrowing/report.ts
trial=$(mktemp)
bun narrowing/collect.ts "$trial"
bun narrowing/repair.ts "$trial"
bun narrowing/replay.ts "$trial"
```
