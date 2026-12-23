# Phase 2E · 错误组合与接口演进

PROD-034 · US-624 · TASK-1885 / TASK-1886 · ADR-043 proposed · [拟议条文](error-boundaries.json) · [ADR-042](adr-042.md) · [错误声明](failure-model.md)

**建议按调用者需要做的决策划分错误。** 内部需要区分来源时，组合已有枚举。外部只需识别稳定的业务类别时，在目标模块写一次穷尽映射。依赖请求参数、重试预算或业务状态的转换，保留显式函数。三者共用 Result<T, E>，不要求统一的异常基类。

载荷与错误码的后续研究见 [ADR-044](error-payloads.md)。

## 一次初始化的两种契约

[三个服务](program/examples/services.ten)按输入选择成功或六种失败。[启动模块](program/examples/startup.ten)保留三种实现供对照。下方是候选语法摘录。

```tenon
pub errors StartupError = ConfigError | DatabaseError | NetworkError

pub enum AppError { Configuration, Storage, Connection }
map ConfigError -> AppError { Missing => Configuration, Invalid => Configuration }
map DatabaseError -> AppError { Offline => Storage, Timeout => Storage }
map NetworkError -> AppError { Unreachable => Connection, Timeout => Connection }
```

```tenon
fn keep(s: read String) {}
pub fn initialize(mode: U64) -> Result<U64, AppError> {
    val guard = "session"
    keep(read guard)
    val config = services.config(mode)?
    val db = services.database(mode)?
    val network = services.network(mode)?
    return ok(config + db + network)
}
```

同一段函数体，改用 StartupError 作为返回错误，数据库和网络的 Timeout 保持不同身份。返回 AppError 时分别映射为 Storage 和 Connection。若外部还需要区分超时与离线，就应增加目标成员或保留细分来源。错误分类由 API 所有者决定。为跨模块演示，样例公开了详细类型；实际库若要隐藏依赖，应只发布稳定入口。当前实验前端没有私有类型和包导出控制。

[公共门面](program/examples/facade.ten)展示另一路径。在内部先组合，再从 StartupError 的六个具名成员直接映射到 PublicError。门面不必重新调用三个服务。两种方案可以择一，样例同时保留是为了实验。

### 解析顺序和限制

1. 普通 Result 值维持原类型。只有后缀问号参与此实验，前缀 try 保持阶段二 D 语义。Optional 不参与错误转换。
2. 优先选择最近的原始错误类型 catch。若无匹配，则检查函数出口。相同类型直接传递。目标是具名组合时保留来源，目标是业务枚举时要求该模块显式声明直接映射。转换发生在函数出口，当前函数内的目标类型 catch 不会截获转换后的值。
3. [规则检查](program/composition.ts)拒绝重复、遗漏、未知成员、外部目标、隐式多跳和嵌套组合。每对类型只允许一条规则。同一来源需要按业务语境不同转换时，用 match 或具名适配函数。当前仅支持无载荷枚举，类型短名在整个输入内唯一。允许不同枚举都叫 Timeout 的成员，不支持两个模块各声明同名错误类型。
4. [检查报告](program/check.ts)在 routes 给出出口和目标类型，在 conversions 列出所用规则。[解释器](program/run.ts)单独记录实际的源标签与目标标签。标签保留在调试输出里，业务返回值只含转换后的类型。诊断可暴露底层命名，不应直接对外发布，尚无脱敏、堆栈和因果链协议。

## 实验及可复核成本

[词法计数脚本](program/composition-cost.ts)生成 1、3、10 个同构调用函数并逐一编译。计算函数签名、函数体和本组共享声明，排除共同的模块头和服务实现。每组单函数版本还运行 0 至 6 的全部输入。前三种返回同一 AppError，最后一种返回详细来源，单独列示。

| 方案 | 共享声明 | 每函数 | 1 个 | 3 个 | 10 个 |
|---|---:|---:|---:|---:|---:|
| 逐处 match | 20 | 140 | 160 | 440 | 1420 |
| 三个手写 try/catch 适配函数 | 152 | 59 | 211 | 329 | 742 |
| 三条穷尽 map | 59 | 65 | 124 | 254 | 709 |
| 具名组合，暴露六个来源成员 | 19 | 65 | 84 | 214 | 669 |

[原始计数](program/composition-cost.json)。相对逐处匹配，单函数少 36 个词法单元。十函数相对适配函数只少 33 个。适配函数调用没有 services. 前缀，因而每个函数少 6 个词法单元。在这个模板里，从 16 个函数起适配器源码会更短，这是按线性公式推算。手写适配函数和 match 按整个来源兜底，遇到新成员不会强制复核。集中声明的核心收益是显式覆盖与变化可见。词法单元不等同于模型 token、修复耗时、二进制体积或执行开销。

### 版本变化

[测试](program/composition.test.ts)验证成功值 60、六条失败、同名 Timeout、局部恢复、跨模块加载顺序和资源恰好释放一次。每个输入仅模拟一条实际服务路径，未模拟并发多错。

| 改动 | 检查或执行结果 | 应采取的动作 |
|---|---|---|
| DatabaseError 增加 Busy | 缺少映射时报 incomplete_map，未产生可执行版本 | 明确选择是否复用 Storage 或增加新动作 |
| 补上 Busy => Storage | services.database、startup.detailed、startup.detail 的错误集合扩大。startup.initialize 的 AppError 集合不变 | 若还加载门面，应单独补齐 StartupError 到 PublicError 的映射 |
| 将数据库 Timeout 从 Storage 改到 Connection | 签名保持不变，[review.ts](program/review.ts)报告 conversion，附原目标和新目标 | 审查重试、告警和用户提示 |
| 仅打乱映射顺序 | 无语义变化报告 | 不必因排序重审 |
| 把两种超时都降为 Error.Failed | 调用者观察到相同值，调试记录仍可辨别来源 | 若调用方必须区分，应恢复具名标签 |

对照工具仅比较两版都存在的同名函数、所用直接规则及其声明集合。函数更名、改变同一函数内某个调用点的路由、只改实现条件、隐式语义变化仍可能漏报。没有证明所有调用者兼容。若旧映射不再覆盖全部成员，优先报告第一个检查错误，修复后再比较。

## 独立 Error 和 Exception 是否必要

| 设计问题 | 外部经验与本轮结论 |
|---|---|
| 统一转换是否要求共同基类 | [Rust From](https://doc.rust-lang.org/std/convert/trait.From.html)支持问号传播时转换，[thiserror](https://docs.rs/thiserror/latest/thiserror/)可从带标记的成员生成转换。用本机 rustc 1.100.0 执行[独立探针](program/composition-probe.rs)，两个未实现 std::error::Error 的枚举都能传播，两个 Timeout 与成功路径均通过。转换与诊断能力可解耦。 |
| 是否直接使用扁平错误集合 | [Zig 的错误集合](https://ziglang.org/documentation/master/#Error-Set-Type)支持合并，同名错误共享身份。Tenon 场景需要区分网络与数据库超时，故保留来源和成员名，主动映射时才允许丢弃区别。 |
| 是否需要 Error 能力 | [Rust Error::source](https://doc.rust-lang.org/std/error/trait.Error.html)提供可选下层原因。[Go 错误包装](https://go.dev/blog/go1.13-errors)提醒暴露下层原因会形成 API 承诺。建议后续试验可派生的 Error 诊断协议，提供稳定代码、按需格式化与可选原因。先解决跨模块日志、脱敏与原因生命周期，再决定是否限制 E。当前 Color.Red 也能放入错误位，证明原型只要求枚举。若确实需要防止误用，可单独试验标记约束。 |
| 是否需要具体的通用 Error 容器 | [Swift SE-0413](https://github.com/swiftlang/swift-evolution/blob/main/proposals/0413-typed-throws.md)区分具体错误与 any Error。封闭业务接口优先保留具体 E。动态插件等开放集合可能需要显式类型擦除。Error.Failed 实验只证明丢掉标签会影响区分，未否定保留动态类型的容器。 |
| 是否要独立 Exception 类型和传播通道 | [Kotlin Result](https://kotlinlang.org/api/core/kotlin-stdlib/kotlin/-result/)封装 Throwable，[异常规则](https://kotlinlang.org/docs/exceptions.html)不强制逐层声明。Tenon 已用同一类型化出口完成传播和局部恢复。暂不引入原生 Exception 对象层级或独立的隐式失败出口。外部异常可在 FFI 边界显式翻译，宿主异常对象的身份和释放仍待验证。 |

**重新评估条件**。若真实带载荷错误无法在不复制大对象的前提下保留原因，或跨语言调用要求保留外部异常身份，再对照借用诊断视图、拥有式载荷和类型擦除。若转换依赖操作上下文，评估显式转换函数，避免扩大自动搜索。尚未验证原生内存布局、异常展开、并发取消或 Agent 完成任务的成本。

## 离线复核

从 architecture/program 目录运行。Rust 探针独立于 Tenon 回归。

```bash
bun run.ts startup.detail examples/services.ten examples/startup.ten
bun run.ts startup.main examples/services.ten examples/startup.ten
bun run.ts facade.main examples/services.ten examples/startup.ten examples/facade.ten
bun composition-cost.ts
bash verify.sh
tmp=$(mktemp -d)
rustc --edition 2021 composition-probe.rs -o "$tmp/probe" && "$tmp/probe"
```
