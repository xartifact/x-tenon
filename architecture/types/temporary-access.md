# Phase 2F · 普通只读实参、链式调用与临时资源

2026-12-18 · US-636 · TASK-1925 · ADR-048 proposed · [拟议条文](temporary-access.json) · [可执行样例](temporary.tenon) · [上轮接收者实验](default-read.md)

**建议普通函数调用允许省略 read，声明继续显式，edit 和 take 永远由调用者写出。** 允许按值返回的记录连续调用只读方法，每一步都要求能独立确定接收者类型和唯一目标。修改临时记录须先绑定 var，消费临时资源必须在转移边界标记 take。默认配置仍沿用 ADR-047 实验，以下新规则仅由 `--concise` 开启。

## 语言对照与选择依据

- [Kotlin 的调用求值顺序](https://kotlinlang.org/spec/expressions.html#function-calls-and-property-access)先接收者再按源代码顺序求值实参。采用该顺序后，可以从左到右追踪已经占用的位置。借用期间的冲突仍由 Tenon 检查。
- [Swift SE-0377](https://github.com/swiftlang/swift-evolution/blob/main/proposals/0377-parameter-ownership-modifiers.md)将借用和消费写入声明，参数的默认约定还与函数种类有关。Tenon 首轮保留声明模式，便于仅从公共接口审查升级风险。调用点可以更短。
- [Rust 的求值顺序](https://doc.rust-lang.org/reference/expressions.html#evaluation-order-of-operands)与[临时值作用域](https://doc.rust-lang.org/reference/destructors.html#temporary-scopes)分别规定何时计算与何时销毁。直接照搬作用域延长规则会要求 Agent 同时推理表达式形状、语句边界和使用位置。Tenon 候选子集只允许直接调用期间的临时借用。未支持返回借用视图，因此不需要延长临时对象的生命期。

## 省略的边界

| 源码 | 静态解释 |
|---|---|
| `combine(base, other)` | 两个对应的形参均为 read 时等价于 `combine(read base, read other)` |
| `shift(read base, 2)` | 显式 read 保持合法，U64 按值传入 |
| `query(Row(7))` | 先构造新记录，再借给受 trait 约束的泛型函数 |
| `archive(take paper(), n)` | 工厂恰好执行一次，返回独占 String，显式转交给 archive |
| `archive(paper(), n)` | 拒绝。即使来源是一次性临时值也不能隐式消费 |
| `edit Row(7).bump()` | 拒绝。先绑定 var，让修改结果有明确去向 |
| `pair(s, edit s)` | 拒绝。处理第二个参数时，第一个共享借用仍有效 |

[检查器](../program/check.ts)在目标已确定且形参是 read 时补全借用。签名从 read 改为 edit 或 take 会使原代码失效。复制型标量参数保持按值传递。省略不改变普通函数查找规则，也不会参与同名候选排序。限定的协议投影仍可使用原有显式写法。普通泛型函数实参和协议点调用可以省略 read。

## 链只在当前一步生效

```tenon
val base = Meter(1)
return combine(base, base.shift(2).shift(3))
```

1. 借用 base 作为 combine 的首参，直到全部实参求值完毕并完成调用。
2. 对 base 调用 shift，再次共享读取合法。第一个 shift 返回独立记录，结束它自己的借用。
3. 在新记录上重新查找 shift，产生第二个记录，借给 combine。每个接收者和参数只求值一次。遇到 `?` 失败时不执行后续成员。
4. 如果把内层第二个操作替换为修改原 base，外层借用仍会阻止修改。单独的 `w.next().plus(change(edit w))` 可以成立，因为 next 已独立返回，此处没有另一个外层借用。`w.plus(change(edit w))` 则冲突。

前缀只管它所标记的接收者。需要在链条中间切换到编辑或消费模式时，建议断链并绑定局部变量。当前未引入 `.take`、自动引用转换或基于返回类型的重载。模块限定工厂与接收者存在前缀语法歧义时，先用 val 绑定工厂结果，再转移。记录仅有 U64 字段，资源转移用 String 代表，尚未证明任意嵌套资源、跨调用视图或并发场景的安全性。

## 借用结束和所有权交接是两个时刻

```tenon
return ok(archive(take paper(), inspect("label", gate(n)?)))
```

| 阶段 | paper | label |
|---|---|---|
| 开始求值 | 调用方持有待交接资源 | 未创建 |
| gate 求值 | 仍由调用方负责，原有名字若已转移则失效 | 临时资源借给 inspect，尚未进入函数 |
| gate 返回错误 | 内层先清理 label，再由外层清理 paper | 两个被调函数都没有执行 |
| 成功 | archive 进入后取得资源，在退出时释放 | inspect 完成时已经由调用方释放 |

[解释器](../program/run.ts)在实参求值中断时从后往前清理已经生成的临时借用和待交接资源。进入目标函数后，调用方只清理借用的临时资源，被调方管理已消费资源。若函数返回独占 String，可用 `return take x` 交出自有位置，借入参数禁止这样返回。解释器入口不会向外输出原始资源。panic 行为是参考解释器的清理约定，未冻结原生展开策略。

[本机 Rust 1.100.0 探针](probes/temporary.rs)用 Option 的 ? 模拟提前退出。[实测记录](probes/temporary.txt)中成功和提前返回都先释放 paper 再释放 label。Tenon 候选在两条路径都先释放 label。析构顺序影响锁、文件和日志，机械地把绑定内联为临时值可能改行为。建议自动重构仅在清理位置、调用目标与别名检查都保持等价时执行。需要延长生命期时保留显式绑定。

## 如何复核

[解析器](../program/parse.ts)保留链的前一段。[语义审查](../program/review.ts)允许调用 reviewFailures 时传入 concise，忽略只读拼写差异，跟踪已绑定目标、普通实参模式和临时来源。调用的访问记录保存在 accesses，接收者记录保存在 bindings。它不能证明任意函数体等价。

```bash
cd ../program
bun check.ts --concise ../types/temporary.tenon
bun run.ts --concise example.success ../types/temporary.tenon
bun run.ts --concise example.failure ../types/temporary.tenon
bun test chains.test.ts
bash verify.sh
```

成功返回 ok(11)，资源释放位置依次为 example.dispatch 和 example.archive。失败返回 err(Issue.Bad)，两个资源均由 example.dispatch 释放。[反例测试](../program/chains.test.ts)还覆盖同名扩展、签名升级、工厂结果转移、重复求值、泛型与协议、命名位置和临时位置，以及在参数求值或被调函数内部 panic 的区别。

## Small 高难度验收

[原始提示与回答](../program/pi/chains/results.jsonl) · [逐轮分数](../program/pi/chains/score.jsonl) · [任务与固定库](../program/pi/chains/tasks.ts) · [评分](../program/pi/chains/grade.ts) · [诊断回放](../program/pi/chains/replay.ts)

系统 pi 1.8.0，x-herald/Small，high，加载项目 Skill。保留既有 Spec，并在题面中单独声明 concise 实验增量，避免破坏历史回放。只允许替换 app 中的单个公开函数，保留 lib 和导入。每题五组输入，验证签名、调用目标、结果、资源身份和清理顺序。首轮 2/3，最多允许两次检查器反馈修复，本次只用一次，最终 3/3，15 组执行通过。

| 任务 | 首次提交 | 最终提交 |
|---|---|---|
| 删除中间绑定，在外层借用期间连续 shift | 通过 | 原对象编辑一次，内层链执行两次 shift |
| API 改为消费，先读取并嵌套链，再交出唯一资源 | 格式和静态检查失败 | 第二轮通过 |
| 嵌套临时资源和 Result 提前退出 | 通过 | 四组成功和一组提前退出，所有资源只释放一次 |

迁移题首轮除代码外还输出说明，提及要转移所有权，源码却遗漏 take。首轮计严格格式失败。看到该回答后，回放器放宽代码提取，允许开头唯一的 Tenon 围栏后附说明，只将围栏内原文送检。检查器首先报 unknown，定位 lib.Meter。宿主将提取出的提交和第一条诊断反馈给模型。模型改用 Meter，并主动修正 archive(take doc, inspected)。这说明验收必须执行源码，不能仅采信说明。没有手工修改模型提交，也没有将行为期望作为修复提示。

四次生成共计 7,989 输入和 6,008 输出 token。题量小，没有同题全显式对照，不足以断言省略 read 能降低总成本。模型仅提交源码，宿主负责检查和诊断循环。独占 String 工厂返回、panic 清理、泛型投影由单独回归验证，未计入三道模型题。

从 architecture/program 重跑时使用独立日志路径。以下命令会调用模型，离线验证只需 bash verify.sh。

```bash
out=$(mktemp -d)
bun pi/chains/first.ts "$out/results.jsonl"
bun pi/chains/replay.ts "$out/results.jsonl" --repair
bun pi/chains/replay.ts "$out/results.jsonl"
```
