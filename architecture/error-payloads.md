# Phase 2E · 带数据的错误和 Error 协议

后续实验 · [Error 与普通类型共用协议检查](types/README.md)

PROD-034 · US-625 · TASK-1887 / TASK-1888 · ADR-044 proposed · [拟议原则](error-payloads.json) · [错误组合](error-composition.md) · [统一语义](adr-042.md)

**建议用具体类型表达业务错误，由编译器派生可选的 Error 诊断能力。** 成功路径不构造失败对象。失败时保存必要的事实，消费者需要时再决定展示形式。原型继续支持旧的错误枚举和 Result，未引入 Exception 或运行时基类。

## 载荷由谁拥有

[完整样例](program/examples/payload.tenon)模拟配置解析，行号 0 表示成功。测试数据没有读取真实文件。

```tenon
pub error FileError {
    InvalidFormat(path: take String, line: U64, column: U64) = "CFG001"
}

fn parse(line: U64) -> Result<U64, FileError> {
    if line == 0 { return ok(42) }
    val path = "PRIVATE_PATH"
    return err(FileError.InvalidFormat(take path, line, 3))
}
```

| 情况 | 当前实验语义 |
|---|---|
| 标量 | U64 按值携带。捕获时可读所有分支都具备的同名 U64 字段。多分支专属字段仍需未来的模式解构。 |
| 已拥有字符串 | 显式 take 移交本地值。构造参数从左到右求值。后续参数失败时，已移动的参数逆序清理。禁止借来的字符串、重复移动和借用逃逸。 |
| 已保存的 Result | 按单次消费检查。问号和 match 消费保存值，转发 err(e) 转移该错误。拒绝可变载荷绑定和重复消费。当前对子集保守处理，纯标量 error 同样受此限制。 |
| 成功恢复 | catch 内 error.line 返回 17。退出捕获作用域释放仍属本地的路径。未处理的直接返回由入口消费并清理。 |
| 保留来源的组合 | errors 收入成员时传递同一错误，包括其载荷，不附加虚假原因。 |
| 映射到业务枚举 | 第一次 map 在生成可选诊断快照后释放原路径。继续向外只需目标标签和可选快照。自动映射不能合成新载荷，需要新数据时显式构造。 |

[检查器](program/check.ts)使用局部移动操作检查路径。实际拥有关系和释放时机由[解释器](program/run.ts)的资源事件验证。静态模型不跟踪每个聚合字段的析构顺序，仍有每函数 64 条路径的限制。没有证明任意程序的内存安全。

## Error 协议和诊断边界

| 能力 | 本轮实现 | 后续边界 |
|---|---|---|
| 身份 | pub error 为每个成员声明代码。输入集内唯一，校验 3 至 32 个大写字母、数字或下划线，首字母为大写字母。 | 发布后保留旧码，避免跨版本复用。尚无跨包注册表。 |
| 字段 | 编译器生成成员、字段顺序和类型元数据。运行时只读访问。 | 后续引入泛型约束或接口前先验证跨模块格式化消费者。没有公开 Error trait、动态派发或稳定 ABI。 |
| 上下文 | 本地诊断模式按宿主策略提取 CFG001 的行列。未知方案默认不导出字段。 | 需要可配置规则、可信包身份和独立策略评审。禁止让错误消息直接决定动作。 |
| 原因 | 仅在语义映射处增加帧。最多四帧，保留最外三层和起因，报告 omitted。 | 有损记录不能还原原始对象。若调用者需要决定重试或降级，应保留具体类型，不能依赖诊断。 |
| 展示 | CLI 以版本化 JSON 输出，消息和本地化可留给消费者。 | 默认不采集调用栈，命令行调试输出和 Agent 输出需要区分。 |

诊断以 [Rust Error::source](https://doc.rust-lang.org/std/error/trait.Error.html) 的抽象边界为参考。[anyhow Context](https://docs.rs/anyhow/latest/anyhow/trait.Context.html) 可以保留对底层类型的访问，代价是这里希望尽早释放的原始对象可能需要继续存活。[miette Diagnostic](https://docs.rs/miette/latest/miette/trait.Diagnostic.html) 展示了可检索代码与帮助信息的分离。[OpenTelemetry 异常约定](https://opentelemetry.io/docs/specs/semconv/exceptions/exceptions-spans/) 提醒消息可能含敏感信息。原型采用显式字段策略。

### 一次真实的诊断回放

运行 payload.main 时，业务面得到 StartupProblem.Configuration。[Agent 输出](program/payload-diagnostic.json)携带 CFG001、行 17、列 3。外层 StartupProblem.Configuration 经 ConfigProblem.BadInput 追溯到 FileError.InvalidFormat。at 是所在文件内的 UTF-16 源码偏移，和待解析配置的行列属于不同坐标。路径字段被排除。八层映射对照保留四帧并报告五帧省略，含最初起因共九帧。

[诊断策略](program/diagnostic.ts)只在显式请求时生成快照，在首次构造时提取安全字段，在最终出口输出。不开启时不生成快照。当前策略用 CFG001 与 FileError.InvalidFormat 精确匹配，允许 U64 行列，位置有效才建议 inspect_config_location。未知代码或无效位置回退到 inspect_error。建议仅作定位，未运行模型、访问路径、写入文件或执行自动修复。

ok 描述解释器是否成功，outcome 描述入口返回业务失败还是普通值。未注册的普通枚举可返回 failure 与空诊断。检查和执行故障以 phase 和 code 返回。Agent 模式不输出解释器资源轨迹、程序值或任意消息。但标识符、代码和获准的数值仍由输入影响，来源不可信时不可直接作为可信指令或对外发布。四帧只限制深度，未限制完整 JSON 字节数。调试模式另外保留事件和转换，不能据此宣称整个解释器内存有界。

[版本对照](program/review.ts)比较同名函数出口的载荷声明。更换代码、重命名字段或改变字段结构会报告 payload。只比较当前输入，不检查历史代码复用。更改枚举成员或转换还需复核 ADR-043 的 contract、wider_catch 和 conversion。

## 原生代理实测

[Rust 探针](program/payload-probe.rs) · [复现脚本](program/payload-bench.sh) · [27 行原始结果](program/payload-cost.csv) · [机器和编译器](program/payload-machine.txt)

Apple M4 Pro，aarch64-apple-darwin，rustc 1.100.0，优化级别 3，panic=abort。每种表示在 0%、1%、100% 失败率下运行，单轮 20 万次，预热一轮，七轮记录最小、中位和最大轮均耗时。固定失败分布，禁止内联的叶函数加两层问号转发。计数和计时分两次编译，计时版本不安装计数分配器。字节数为类型大小或分配请求大小，均不表示进程峰值。表格中时间取全失败中位数。

| 表示 | E 字节 | Result<u64,E> 字节 | 1% 失败时每轮分配次数 | 全失败 ns/次 |
|---|---:|---:|---:|---:|
| u32 标签 | 4 | 16 | 0 | 3.77 |
| 三个 u32 | 12 | 16 | 0 | 5.06 |
| 标签与两个 u64 | 24 | 32 | 0 | 4.84 |
| 三个 u32 加四个帧编号 | 28 | 32 | 0 | 4.89 |
| 大载荷内联 | 272 | 280 | 0 | 14.77 |
| 同一大载荷装箱 | 8 | 16 | 2,000 | 16.37 |
| 两个 u64、标签和新建路径 | 48 | 48 | 2,000 | 16.16 |
| 即时格式化文本 | 24 | 24 | 2,000 | 38.43 |

独立探针把同一个已分配 String 随失败结果连续转移 20 万次，缓冲区地址保持不变，分配器未记录新分配。与[Rust 的所有权转移说明](https://doc.rust-lang.org/book/ch04-01-what-is-ownership.html)相符。直接转移与每次新建路径的成本应分别计算。零新增分配不能推出零字节搬运。

**设计取舍**。优先传递小标量或已有资源。若路径已由调用方管理且只用于定位，可考虑稳定文件 ID 加快照版本，避免复制和悬空引用。大载荷显式选择拥有句柄或装箱，先量布局和失败频率。不能因装箱后的返回值更小就自动装箱。不要预设四帧内联进所有 Result，这个样例中它使结果从 16 字节增至 32 字节。

探针测量不同表示下的构造、两层传播和销毁。帧样例只构造定长编号，没有测量链遍历、标识符查表、完整诊断序列化、栈回溯或 Agent 调用。格式化样例输出信息量也不同。固定顺序、分支预测、频率变化和目标 ABI 均会影响结果。不能以纳秒差异断定表示排序，不能据此保证 Tenon 原生性能。需在后端可用后测量数组密度、真实 I/O、冷启动和多线程分配。

## 离线复核

从 architecture/program 执行，Bun 回归和可选 Rust 探针相互独立。

```bash
bun check.ts examples/payload.tenon
bun run.ts payload.main examples/payload.tenon
bun run.ts --diagnose payload.main examples/payload.tenon
bun run.ts payload.recover examples/payload.tenon
bash verify.sh
bash payload-bench.sh
```

[测试](program/payload.test.ts)覆盖成功、退出、捕获、转发、未使用局部值、部分构造、错误组合、借用逃逸、移动后再用、代码冲突、版本变化、诊断降级与截断。下一步应优先验证带载荷模式解构、显式原因所有权与异步边界，再决定是否公开协议语法。
