# Phase 2F · 可选借用、安全投影与 Result 传播

2026-12-20 · US-641 · TASK-1930 · ADR-054 proposed · [拟议条文](optional-views.json) · [字段来源](record-parameters.md) · [阶段二 E 错误边界](../failure-model.md)

**建议用 Pair? 表达正常缺失，用 Result<Pair?, Issue> 表达查询还可能失败。** 本轮将 Option<Pair> 规范化为 Pair?，两种拼写共享同一套检查规则。默认展示短写。后缀 `?` 只在本实验的 Result 绑定处传播失败，`?.` 只投影有值的字段，`?:` 只对缺失求备用值。

## 从一次查询看三种出口

[库](../program/optional/lib.tenon)中的 Pair 已声明为 view struct。返回类型中的 from 约束成功且有值时各字段的来源，不赋予错误位任何借用权限。

```tenon
pub fn lookup(x: read Bytes, y: read Bytes, missing: Bool, broken: Bool)
    -> Result<Pair?, Issue> from (head: x, tail: y) {
    if broken { return err(Issue.Bad) }
    if missing { return ok(none) }
    return ok(some(Pair(slice(x, 0, 2), slice(y, 1, 4))))
}
```

[调用方](../program/optional/app.tenon)把 b 传给 x，把 a 传给 y。p 已经处理外层 Result，仍然可能缺失。

```tenon
val p = lib.lookup(b, a, missing, broken)?
release(take b)
val chosen = p?.tail ?: slice(backup, 1, 3)
val n = byte(chosen, 0)
release(take backup)
release(take a)
return ok(n)
```

| 查询结果 | 后续求值 | [实际结果与清理](../program/optional/example.jsonl) |
| --- | --- | --- |
| ok(some(pair)) | 只取 tail，跳过备用切片 | ok(98)，依次消费 b、backup、a |
| ok(none) | 备用切片求值一次 | ok(76)，依次消费 b、backup、a |
| err(Issue.Bad) | 立即传播，不访问字段与备用切片 | 逆序清理 backup、b、a，返回原错误 |

两个标志同时为真时本例先检查 broken，因此返回错误。优先级来自库中守卫的顺序。备用缓冲区已经在调用前创建，惰性仅作用于右侧切片表达式。若要避免构造昂贵对象，需要把构造放在缺失分支内并另外解决其所有权。

## 为什么保留三个相近的操作符

[Kotlin 的空安全操作与 Elvis 表达式](https://kotlinlang.org/docs/null-safety.html)允许安全访问，且只在左侧缺失时执行右侧。Tenon 借用这个求值规律，同时保留阶段二 E 的错误传递边界。若允许对 Result 直接回退，读取失败可能被解释为查询未命中。需要将错误转换为默认值的接口仍应明确处理错误。

| 输入 | 可用操作 | 约束 |
| --- | --- | --- |
| Pair? 或 Option<Pair> | p?.tail | 输出可选的借用 Bytes，禁止直接 p.tail |
| Result<Pair, Issue> | 绑定时用后缀 ?，然后直接 p.tail | 成功时已得到完整记录 |
| Result<Pair?, Issue> | 先用后缀 ?，再对具名变量用 ?. | 缺失保留，错误提前退出 |
| 可选 Bytes | left ?: right | 右侧须为 Bytes，空切片仍是有值 |

[解析器](../program/parse.ts)将连续的 `?.` 和 `?:` 识别为独立操作。实验要求先把查询结果绑定为 val，避免连续问号混淆，保证查询只执行一次。尚未决定是否接受任意长链。包装签名中省略外层 view，借用由 Pair 的定义及 from 映射共同表达。普通记录返回仍沿用 ADR-052 的写法，语法统一留待下一轮评估。

## 内存安全与保守性

1. **字段独立失效。** p.head 借用 b，后续只投影 p.tail，故 b 可以提前释放。若上游把 tail 扩大到 x 或 y，原位置的释放将触发 conflict。校验必须覆盖所有 some 返回路径，藏在 some 或 ok 中的局部缓冲区照样被拒绝。
2. **回退只执行一侧，借用检查考虑两侧。** chosen 可能来自 a 或 backup，最后读取前两者均受保护。把 chosen 再切片，保护延续到子视图最后使用。若运行时实际命中，编译期仍可能保守地拒绝提前释放备用输入。需要按分支释放时，宜显式拆分分支，下一轮再验证分支内的来源收窄。
3. **错误出口独立。** 调用失败时跳过余下语句。仅清理已创建且尚未消费的拥有者。视图、可选标签和错误码本身无需释放。解释器用内部标记和计划中的返回类型区分 none 与 Issue.Bad，不引入异常展开机制。

[矩阵](../program/optional/report.ts)枚举 2 个投影字段、3 个备用输入、3 个释放目标和 3 个插入位置。54 个程序中 34 个通过，在 4 种标志组合下共执行 136 条路径，每个拥有者的消费或清理事件恰好一次。其余 16 个触发活跃借用冲突，4 个提前消费了后续需要读取的备用输入。[测试](../program/optional/optional.test.ts)另用越界备用表达式确认命中和错误不会求值右侧，验证零长度视图、二次切片、错误前后创建的资源、声明漏报与嵌套可选拒绝。

## 性能证据

[原生对照](../program/optional/proxy.rs)用 rustc 1.100.0 优化编译。对 4 B、4 KiB、1 MiB、16 MiB 各测试四种标志组合。输入缓冲区在计数前创建。16 次查询、投影、惰性回退和清理均记录 0 次新增堆分配。成功路径核对返回切片指针，错误路径检查没有回退。Rust 先取出 tail 再释放 b，遵守[上轮的原生约束](view-records.md)。[记录](../program/optional/proxy.txt)中 1 代表 a，2 代表 b，3 代表 backup，故 231 是显式释放次序，321 是提前退出的清理次序。

[Tenon 解释器](../program/views/model.ts)检查切片与原始缓冲区共享存储，返回区间落在声明输入内。宿主会分配对象。以上测量不保证 Tenon 原生布局、堆分配次数或运行速度。

## pi Small 源码验收

系统 pi 使用 x-herald/Small、high，每题独立会话，加载 Tenon Skill 和[实验规则](../program/optional/tasks.ts)，禁用工具。宿主[评分器](../program/optional/replay.ts)验证严格 JSON、文件集合、预期语法树、跨模块执行值、备用求值次数、所有者事件及存储身份。语法树比对会拒绝部分等价重写，任务要求最小修复。

| 题目 | 首份答卷 | 输出 token |
| --- | --- | ---: |
| fallback 修复可选访问与过早释放 | 通过，返回 98 或 76 | 865 |
| upgrade 从可选查询迁移到 Result，保留缺失分支 | 通过，两个错误组合均传播 Issue.Bad | 1,043 |
| escape 跨文件清除局部逃逸、修正来源并重排释放 | 通过，四条路径均符合预期 | 1,900 |

严格首轮 **3/3**，未追加修复。每题另验四种长度的有值和缺失分支，共 24 组，其中 12 组核对切片共享和偏移。每题仅一次且提供明确规则，不能据此推断长期通过率或相较上一轮的语法优势。[原始答卷](../program/optional/results.jsonl) · [离线评分](../program/optional/score.jsonl) · [诊断和矩阵记录](../program/optional/report.json)

本轮仅在 optional 实验配置中实现固定的 Pair、Bytes、U64、Bool 与单一 Issue.Bad，支持具名安全投影、单层可选、若干提前返回守卫以及 val 中的 Result 传播。[类型规则](../program/optional/types.ts)没有开放任意泛型存储、嵌套可选、可变借用、可借用错误载荷、局部 catch 或一般 match。越界是实验检查失败，不等同于业务错误。下一步应验证 match 分支能否分别缩短成功、缺失和错误路径中的借用。

在 architecture/program 运行以下命令。常规验收离线执行，原生探针需要 rustc。最后四行用于独立重新采集。

```bash
bash verify.sh
bun optional/run.ts
bun optional/report.ts
bash optional/proxy.sh
trial=$(mktemp)
bun optional/collect.ts "$trial"
bun optional/repair.ts "$trial"
bun optional/replay.ts "$trial"
```
