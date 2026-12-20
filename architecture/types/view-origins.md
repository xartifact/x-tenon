# Phase 2F · 借用返回值、视图与切片

2026-12-18 · US-637 · TASK-1926 · ADR-049 proposed · [拟议条文](view-origins.json) · [上轮临时值规则](temporary-access.md)

**建议用参数名描述返回值可能借用了谁，由检查器推导借用持续到哪里。** 只为有多个候选来源的公开接口强制写 `from`。首轮只提供只读的 `view Bytes`。`view` 表达借用关系，`slice` 表达选取连续区间，暂时无需分别引入 View 和 Slice 两套容器或命名生命周期参数。

```tenon
pub fn trim(data: read Bytes, end: U64) -> view Bytes {
    return slice(data, 1, end)
}

pub fn choose(a: read Bytes, b: read Bytes, flag: Bool) -> view Bytes from a | b {
    return trim(pick(flag, a, b), 5)
}
```

调用 `choose` 只返回一个区间。静态上，两个输入都必须活到该结果及其派生视图的最后一次使用。即使传入常量条件，也不需要看函数体或猜测分支。只需其中一个来源的 API 应尽量收窄声明，例如 [window](../program/views/sections.tenon) 的 `from data` 使[调用者](../program/views/app.tenon)可以在读结果之前立即修改 aux。

## 为什么选择这种简化

| 参考 | 可借鉴之处 | Tenon 的取舍 |
| --- | --- | --- |
| [Rust 生命周期省略规则](https://doc.rust-lang.org/reference/lifetime-elision.html)与[切片](https://doc.rust-lang.org/std/primitive.slice.html) | 单一输入生命周期可以传给输出，方法接收者另有规则。切片可借用连续存储 | 普通函数按候选缓冲区计数，不把 Bool、U64 算进去。暂不假定方法结果一定来自接收者 |
| [Swift SE-0447 Span](https://github.com/swiftlang/swift-evolution/blob/main/proposals/0447-span-access-shared-contiguous-storage.md) | 用不可随意逃逸的借用表达连续存储访问 | 先限制视图的存放位置。跨函数返回须能追溯到调用者，局部拥有者不得逸出 |
| [C# ref struct](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/builtin-types/ref-struct) | 对装箱、堆字段和跨暂停点等场景施加限制 | 单靠限制存放位置无法决定两个输入中哪个可以释放。还需公开来源摘要 |

让所有多输入函数都借用全部参数，能省掉标注，却会使 window 的合法修改失败。完全从公开函数体推导则会使一次内部重构悄悄改变调用方的约束。选择在模块边界明确来源集合，私有实现按需推导。这个方案只覆盖返回值依赖输入的情形，尚无法表达带独立借用字段的泛型结构或高阶回调的生命周期关系。

## 静态规则与演进

1. 把每个 read Bytes 形参作为独立根。局部拥有者也有根，但不能从函数返回。视图绑定和切片继承输入根，pick 合并两个根集合并去重。标量读取结束后，结果不携带根。
2. 在无环调用图上先检查被调用函数。返回根必须非空且全部来自可借用形参。有声明时，实际来源必须是声明的子集。漏报、重复、标量来源、局部与临时值分别拒绝。保守多报允许通过，实现变动不能偷偷放宽调用者权限。
3. 接口按形参位置保存来源，名字只供源码与诊断使用。调用时将每个位置替换为对应实参的根集合，再求并集。传两次同一个输入只保留一个根。公开单输入可直接由签名得知此集合，仍需验函数体。
4. 将每个派生视图的借用直接记到原始根。[检查器](../program/views/model.ts) 生成 loan、use、write、drop，复用[核心检查](../core/check.ts)。父视图即使不再使用，活跃子视图也禁止对根进行 edit 或 take。最后读取产生独立标量后，同一作用域内可立即释放。首版按整块缓冲区保护，互不重叠的区间也不能并行写。
5. 调用方缓存应依赖参数模式、返回种类和规范化来源位置集合。公开来源扩大可能破坏源码兼容性，需沿依赖边重算私有摘要并复查调用者。来源收窄可解除冲突。仅内部实现变化且公开摘要不变时，调用方的借用结论可复用。原型每次全量检查，尚未实现缓存。

[升级反例](../program/views/tasks.ts) 中 relay(first, second) 调用 route(second, first, flag)。旧契约 from x 映射到 second，升级到 from x | y 后新增 first。调用 run 中 first 对应 left。在读取 child 前修改和释放 left 均有风险。把 `val n = byte(child, 0)` 移到修改之前就能保留全部操作。实际诊断包含冲突位置、视图、候选根和最后使用。此修复依赖读取可安全提前，存在外部副作用时不能机械重排。

## 边界与成本

切片采用相对当前视图的字节半开区间，先验证 `0 ≤ lo ≤ hi ≤ len`，再计算偏移。末尾空切片有效，读取要求 `index < len`。以 U64 范围内的大整数检查后再转宿主下标，防止截断或越界裁剪。字节切割允许落在 UTF-8 字符内部，文本视图需要另一套边界约束。越界由原型报告 bounds，正式语言的可恢复错误接口仍待定。

- [解释器记录](../program/views/report.json) 覆盖 5 B、4 KiB、1 MiB、16 MiB。输入本身具有非零偏移。连续两次 [subarray](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/TypedArray/subarray) 后验证同一底层存储、偏移增加 2、长度减少 2，且每次函数返回的区间包含在至少一个声明来源内。未新建字节拥有者，宿主仍会创建视图对象和调用帧。
- [原生对照](../program/views/proxy.rs) 在已有输入上分别测试两次借用切片与显式复制。[本机记录](../program/views/proxy.txt) 中 Rust 切片描述符为 16 字节，四组借用各计 0 次堆分配，复制各计 1 次。它说明指针加长度的实现可行，不能据此承诺 Tenon ABI、吞吐量或编译后分配次数。小视图长期占用大缓冲区仍有成本，需独立保留时应显式复制。
- [反例测试](../program/views/model.test.ts) 覆盖局部与临时逃逸、漏报来源、同根合并、参数互换、子切片冲突、释放后使用、空区间、逆序、超长和最大 U64。安全结论限于无环、直线、无隐藏写入的子集。宿主传入的存储假定在借用期间稳定。未覆盖并发、外部别名、递归、循环、可变视图、字段存储或异步挂起。下一步应先验证分支汇合与提前返回，再考虑扩大逃逸范围。

## 高难度验收与复跑

[题目与实验规范](../program/views/tasks.ts) 随 Tenon Skill 送入系统 pi，指定 x-herald/Small、high。每题独立会话，禁用工具。宿主运行[评分器](../program/views/replay.ts)，核对路由、原提示、输出格式、模块、来源、调用、操作和运行值。前两题另以四种长度及两组调用参数校验底层存储和相对偏移。第三题只允许重排 run 的语句，按语法树比较，忽略位置与排版。格式或检查失败时最多追加两轮诊断，隐藏断言不反馈。第三题从真实编译诊断起步，单独计为给定诊断的修复。

独立的 96 个位置组合取 3 种来源 × 2 个操作目标 × 2 种操作 × 2 个最终读取对象 × 4 个插入位置。预期 48 个冲突、48 个可执行，全部吻合。它们检验借用规则，不计入模型题数。

在 architecture/program 运行以下命令。常规回归离线执行，原生探针另需 rustc。重新采集时使用新路径，以免混入既有记录。

```bash
bash verify.sh
bun views/report.ts views/app.tenon views/sections.tenon
bash views/proxy.sh
# 以下两行会调用 pi
trial=$(mktemp)
bun views/first.ts "$trial"
bun views/replay.ts "$trial" --repair
```

### 本轮实测

| 题目 | 本次首份完整答案 | 独立校验 |
| --- | --- | --- |
| compose 跨文件新增 window | 通过，来源 data | 返回 99，8 组存储探针通过，先改 aux 后读视图 |
| union 修复局部逃逸、漏报和提前释放 | 通过，来源 a、b | 返回 99 和 119，8 组存储探针通过 |
| upgrade 上游来源扩大后修复下游 | 通过，私有 relay 推导出 first、second | 返回 51 和 99，仅提前读取 child |

[原始问答](../program/views/results.jsonl) · [评分记录](../program/views/score.jsonl) · [校验和](../program/views/results.sha256)

3/3 首份完整答案符合严格 JSON 且通过，无追加反馈。union 有一次服务端在输出完成前返回 server is shutting down，原题原配置重试后才收到完整答案。upgrade 已在题面给出检查器诊断。三题提供专用规则且每题只收集一份有效样本，无法估计稳定通过率，也不能据此判定比显式生命周期更容易。下一轮可固定相同语义与题目，比较全显式来源和选择性省略，再统计补丁大小、误拒绝与修复轮次。
