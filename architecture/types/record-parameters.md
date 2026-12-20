# Phase 2F · 借用记录参数、具名解构与分支返回

2026-12-20 · US-640 · TASK-1929 · ADR-053 proposed · [拟议条文](record-parameters.json) · [字段失效](view-records.md) · [控制流](control-flow.md)

**建议先允许完整记录按 read 传参。部分字段失效后，只允许读取仍有效的字段。** 调用边界检查传进去的所有字段。调用结束后只保留结果依赖的来源。具名解构只重借用点名的字段，永远不会把底层字节的所有权交给新变量。

## 调用与解构的区别

```tenon
pub fn cut(p: read Pair) -> view Bytes from p.tail {
    return slice(p.tail, 1, 3)
}

pub fn forward(p: read Pair) -> view Pair from p {
    return p
}
```

假设 p.head 来自 b，p.tail 来自 a。调用 cut(p) 时，两个字段都必须有效。返回后只需保护 a，即使还要读取 cut 的结果也可以释放 b。如果 b 已经释放，仍可以用 `val { tail } = p` 取出活跃的那一段，再交给接收 read Bytes 的 API。不能把残缺的 p 传给 cut。因为 from 只约束返回结果，未来实现仍可在调用期间检查头部。依赖内部实现会使升级风险难以从公开签名判断。

具名解构在[解析阶段](../program/parse.ts)展开为相同名称的字段读取，绑定不可变。允许乱序选择不同字段，禁止重复名称或遮蔽已有局部量。解构后仍可再次读取原字段，禁止对新绑定执行 take 或 edit。这里没有资源字段，暂不引入部分移动。若需要真正转移所有权，应由拥有型记录另行定义移动与清理规则。

### 简写的约束

同一名义类型的 `from p` 指每个返回字段只来自 p 的同名字段。允许在各自字段内部截取子区间。交换、合并或重用其他字段都要写映射，且每个分支都要满足声明。单个 Bytes 结果来自多字段参数时必须指明路径，如 `from p.tail`。不同模块中同名的记录类型不互换。

[生成与对照](../program/projections/report.ts) 使用 f0 到 f15 等字段名，分别编译显式和简写版本并比较完整摘要。只统计 from 子句含空格的字符数，未测分词成本或编译时间。

| 字段数 | 逐项声明 | 同名转发 |
| ---: | ---: | ---: |
| 2 | 25 | 6 |
| 4 | 45 | 6 |
| 8 | 85 | 6 |
| 16 | 177 | 6 |

## 提前退出与分支汇合

[库源码](../program/projections/lib.tenon)中两个分支只在 head 的来源上有差别。

```tenon
pub fn route(p: read Pair, flag: Bool) -> view Pair
    from (head: p.head | p.tail, tail: p.tail) {
    if flag { return Pair(p.head, p.tail) }
    return Pair(p.tail, p.tail)
}
```

[调用方](../program/projections/app.tenon)反转 make 的实参。q.head 可能借用 a 或 b，而 q.tail 只借用 a。下列程序的两个分支都返回 98，即字节 b。

```tenon
val p = lib.make(b, a)
val q = lib.route(p, flag)
release(take b)
val { tail } = q
val n = byte(tail, 0)
release(take a)
return n
```

若第二个分支改为 `Pair(p.tail, p.head)`，则 tail 也可能来自 b。上游必须扩大 tail 的来源，下游必须将 b 的释放移到最后读取后。整值的根集合始终相同，依赖缓存应比较每个输出字段的来源槽位。只按返回类型和根的并集缓存会漏掉此次变更。

[展开过程](../program/projections/lower.ts)把具名记录形参按字段声明顺序转换成独立输入槽位。[检查器](../program/views/model.ts)在调用处按实参重新代换，对提前返回路径和继续执行的路径分别检查。提前返回的读取不延长另一条路径的借用，但两个返回表达式都要计入公开结果的来源。运行时只求值所选分支。独立测试用越界读取确认未选分支不会执行。

[组合实验](../program/projections/report.json)覆盖两个分支各两个输出字段独立选择 head 或 tail 的 16 种映射，再组合 2 种读取目标与 2 个提前释放对象。64 个程序中，16 个可接受并逐一运行两个分支，48 个因至少一个分支仍需该所有者而拒绝。检查依据是直接枚举各分支将读到的原始输入。该比例由实验构造决定。

## 泛型存储的边界

[Rust Option::as_ref](https://doc.rust-lang.org/std/option/enum.Option.html#method.as_ref)提供借用容器内容的接口。[本机 Rust 探针](../program/projections/proxy.rs)用它读取 head，再用 map 从 Option 中取出 tail。[rustc 1.100.0 结果](../program/projections/proxy.txt)验证以下三种情况。

| 情况 | 结果 |
| --- | --- |
| 局部 Some 在两个输入仍有效时取出 tail，随后释放 head 的拥有者，同时检查 None | 通过，tail 指针仍在原缓冲区内 |
| 返回含局部缓冲区视图的 Some | E0515 |
| 在把包装值传给投影函数之前释放 head 的拥有者 | E0505 |

这支持优先研究固定形状的局部可选值。Tenon 本轮继续拒绝 Option<Pair>、Pair? 和 Vec<Pair>。要开放局部可选值，至少要能表示 Some 的字段来源，None 没有活跃载荷，并检查替换、取出、提前返回后谁还持有借用。可增长容器还要解决不同元素来源、删除与重分配时现存视图的约束。Rust 对照仅验证该用法可行，Tenon 的泛型安全性仍待设计。

## pi Small 验收

系统 pi 使用 x-herald/Small、high，每题独立会话，加载 Tenon Skill 和[源码题面](../program/projections/tasks.ts)，禁用工具。首轮答卷包含原始模块。失败后提供原题、答卷和格式或检查器反馈，最多三轮。隐藏运行断言不作为提示。

| 题目 | 首份答卷 | 第二份答卷 | 两分支返回值 |
| --- | --- | --- | --- |
| call 修复 cut 来源并调整调用与释放 | 严格通过 | 无需 | 99、99 |
| join 分别合并来源并改用具名解构 | 带 Markdown 围栏，去围栏后程序通过 | 严格通过 | 98、98 |
| evolve 上游交换字段，只许重排语句 | 额外插入 release(q) 和 release(p)，报 mode | 删除两次无效释放，严格通过 | 98、119 |

严格 JSON 且程序正确的首轮成绩为 **1/3**。仅去围栏后为 **2/3**。一轮反馈后 **3/3**。最终每题另验 8 组存储与偏移，覆盖 4、17、4096、1048576 字节及两个标志值。宿主直接调用按展开槽位传参，另外运行跨模块完整源码。样本有限，不能推断长期成功率。evolve 暴露了对借用值清理责任的误判，建议把 mode 诊断细化为“该值只借用字节，无须手动释放”，再用新题对照。

[原始答卷与提示](../program/projections/results.jsonl) · [逐轮评分](../program/projections/score.jsonl) · [评分器](../program/projections/replay.ts) · [测试及反例](../program/projections/projections.test.ts) · [示例分析结果](../program/projections/example.json)

实验只在 paths 配置下启用。支持已命名的只读记录实参、具名解构、完整同类型记录返回与单个提前返回条件。暂未覆盖任意嵌套分支、一般局部赋值汇合、循环携带的记录、临时记录参数、可变视图或原生 Tenon ABI。槽位是检查器内部表示。

在 architecture/program 运行以下命令。前四行离线执行。重新采集会调用 pi，使用独立文件。

```bash
bash verify.sh
bun projections/run.ts
bun projections/report.ts
bash projections/proxy.sh
trial=$(mktemp)
bun projections/collect.ts "$trial"
bun projections/repair.ts "$trial"
bun projections/replay.ts "$trial"
```
