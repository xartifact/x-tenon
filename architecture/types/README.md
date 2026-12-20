# Phase 2F · 数据形状、对象身份与统一协议

[Phase 2G 按声明链接 ADR-058](linking.md)

PROD-034 · US-626 · TASK-1889 / TASK-1890 · ADR-045 proposed · [拟议条文](principles.json) · [执行样例](../program/examples/model.tenon) · [三语言实测](probes/observed.txt)

**首版建议保留 struct 和带载荷的 enum，暂缓 class。** 先判断一个值由哪些字段组成，再判断它有几种互斥状态。共享身份、访问权限和行为约束分别表达。延续[阶段二 A 的访问规则](../core/README.md)，不能从 struct 推出允许复制或所有字段都不含别名。

[Phase 2G 核心文法与统一检查入口 ADR-057](frontend.md)

[语言规范与实现覆盖 ADR-056](spec-review.md)

[类型收窄与模式匹配 ADR-055](narrowing.md)

[可选借用与错误传播 ADR-054](optional-views.md)

[借用参数与具名解构 ADR-053](record-parameters.md)

[借用结构体与逐字段来源 ADR-052](view-records.md)

[控制流借用与清理 ADR-051](control-flow.md)

[借用返回值、视图与切片 ADR-049](view-origins.md)

[实参省略、链式调用与临时资源 ADR-048](temporary-access.md)

[默认只读实验与双向审查视图 ADR-047](default-read.md)

后续研究见[点调用与短关键字 ADR-046](methods.md)。新实验试用 `trait`，本页保留首轮拼写。

## 一、三个问题，三组编译器对照

同一场景包含行记录 Row、可变会话 Session、封闭问题集 Issue 和读取行号的 Located。所有正例执行断言。反例脚本现场注入修改并核对编译器失败原因。[Kotlin](probes/Model.kt) · [Rust](probes/model.rs) · [Swift](probes/model.swift) · [记录](probes/observed.txt)

| 观察 | Kotlin/JVM 2.5.0 | Rust 1.100.0 | Swift 6.4.4 |
|---|---|---|---|
| 外层记录 | data class，直接赋值后修改别名，原行号从 7 到 8。copy 后修改副本，原行号仍是 8 | 非 Copy 记录直接移动后再访问触发 E0382。显式 clone 后原行号仍是 7 | struct 赋值后修改副本，原行号仍是 7 |
| 内部会话 | copy 后仍引用同一 Session | Rc<Cell<u64>> 克隆后共享同一分配 | struct 内的 final class 实例仍然共享 |
| 新增 Offline | sealed interface 的 when 被拒绝 | enum 的 match 报 E0004 | enum 的 switch 被拒绝 |
| 同名辅助函数 | 具体调用 2，泛型调用 1 | 具体调用 2，泛型调用 1 | 具体调用 2，泛型调用 1 |
| 协议明确要求的成员 | 泛型调用 2 | 泛型调用 2 | 泛型调用 2 |

### 外层独立并不能保证内部独立

三者都能让行号独立，但通过副本修改会话计数后原对象也观察到 1。Kotlin 的 [data class copy](https://kotlinlang.org/docs/data-classes.html#copying) 为浅复制，[value class](https://kotlinlang.org/docs/inline-classes.html) 还涉及装箱条件。Rust 的 [Rc](https://doc.rust-lang.org/std/rc/index.html) 显式表达共享所有权。Swift 将[结构体与类](https://docs.swift.org/swift-book/documentation/the-swift-programming-language/classesandstructures/)区分为值和引用。

Tenon 应让接口分别说明复制权限和内部共享。建议普通记录没有自动深拷贝，只有字段都满足要求且明确允许时派生 Copy。相等、哈希、打印也应分别选择，避免自动把共享状态、密钥或诊断路径纳入。当前只实现标量 Copy 约束，此处没有验证布局、生成代码或并发安全。

### 封闭状态优先用 enum

[Kotlin sealed](https://kotlinlang.org/docs/sealed-classes.html) 适合收拢受控的类型层级，[Rust enum](https://doc.rust-lang.org/book/ch06-01-defining-an-enum.html) 与 [Swift enum](https://docs.swift.org/swift-book/documentation/the-swift-programming-language/enumerations/) 可以按分支携带不同数据。对于有固定分支的解析结果、语法节点和协议消息，直接声明分支比维护多个可空字段更容易排除无效组合。实验检查的是同一源码集中的穷尽性，没有模拟动态库升级、未知网络标签或其他模块未来扩展。开放输入应先在边界解码并决定如何保留未知值。

### 泛型只能依赖可见要求

实测数字 1 代表通用辅助实现，2 代表具体类型实现。Kotlin 为[静态解析的扩展函数](https://kotlinlang.org/docs/extensions.html#extensions-are-resolved-statically)，Swift 为[协议扩展](https://docs.swift.org/swift-book/documentation/the-swift-programming-language/protocols/)中未列作要求的方法，Rust 为具体类型固有方法与另一个 blanket trait 的组合。三者机制不同。对同一个声明在接口内且已被实现的成员，泛型都调用了 2。

因此 Tenon 先要求显式的协议限定调用。若开放默认实现，建议默认体只能补全协议里已有的要求。一般扩展函数保留静态含义。对 Agent 来说，新增同名帮助函数不应在无变更报告时改变旧调用。后续应复核默认方法冲突、二义性和跨版本绑定。

## 二、class 能否省掉

| 需求 | 第一选择 | 代价或反例 |
|---|---|---|
| 固定字段、资源所有者 | struct，按访问模式 read、edit、take 传递 | 记录类型本身不保证可复制 |
| 有限的互斥状态 | enum 加穷尽 match | 跨包增加成员可能要求下游修改 |
| 同一操作适用于开放的类型集合 | 协议与受约束泛型 | 尚不能存储运行时异构集合 |
| 多个组件指向同一活动实体 | 拥有者管理的句柄，临时访问时解析 | 额外查表，失效和代际回绕必须处理 |
| 对端要求稳定对象地址、弱引用或宿主虚方法 | 先隔离到互操作边界，再评估受限引用类型 | 句柄未必满足外部 ABI |

[身份探针](probes/identity.rs)在 Rust 中把索引和代号存入一个 8 字节句柄。两份句柄访问同一会话，槽位换代后旧句柄被拒绝。访问由表的唯一可变借用控制。探针使用单表、单线程和手动换代。真实实现还要解决跨表混用、代号耗尽、并发与销毁。这个结果只支持先测试显式身份，不证明所有 class 场景都能由句柄高效替代。Tenon 尚未实现句柄或共享引用。

**重新评估 class 的条件**。在 UI 对象图、循环引用和 FFI 回调三个案例中比较句柄、受限引用和 class。记录访问次数、分配、弱引用失效、销毁顺序、需要查看的非局部状态和生成代码。如果前两者无法安全表达外部身份，或实测成本显著更高，优先试验 final 引用类型。实现继承和虚派发另行决策。Kotlin 的 [object](https://kotlinlang.org/docs/object-declarations.html) 也不必和类层级一起引入，全局共享可变状态仍需明确初始化顺序和并发边界。

## 三、统一协议的可执行子集

```tenon
pub protocol Located { line: U64 }

pub struct Row { index: U64 }
impl Located for Row { line = index }

pub enum Change { Insert(line: U64), Reset }
impl Located for Change { line = { Insert => line, Reset => 0 } }

pub error Issue { Invalid(line: U64) = "ROW001" }
impl Located for Issue { line = line }

pub fn position<T: Located>(x: read T) -> U64 {
    return Located.line(read x)
}
```

样例把 Reset 的位置选为 0，只用于验证分派。真实接口如果允许没有位置，宜返回 Optional。普通枚举本轮仅支持每个成员零或一个命名 U64 字段。带资源的错误仍复用[阶段二 E](../error-payloads.md)的专用构造和释放路径。普通枚举尚未覆盖多字段或资源解构。

[解析](../program/parse.ts) → [协议检查](../program/protocol.ts) → [调用位置绑定](../program/check.ts) → [执行](../program/run.ts)。每个协议要求都生成可检查的实现记录，包含协议、目标类型、成员、返回类型、是否派生、按分支选择的字段或常量。调用点先确定具体类型和唯一实现，再将只读成员表传给解释器中的泛型函数。解释器使用表不构成原生 ABI 决策。

- 采用显式名义实现。同名字段本身不授予能力。每个类型和协议组合最多一个实现。首轮仅允许类型所属模块提供实现。它比 [Rust 的孤儿规则](https://doc.rust-lang.org/reference/items/implementations.html#trait-implementation-coherence)更严格，可减少跨模块冲突，但第三方需要包装类型。若已有类型无法修改且包装成本明显，下一步再比较允许协议所有者实现的方案。
- 原型支持只读 U64 和 Code 成员，以及单个 read T 参数的受约束函数。协议主体不能存储状态。可对照 [Kotlin 接口](https://kotlinlang.org/docs/interfaces.html)与 [Swift 关联类型](https://docs.swift.org/swift-book/documentation/the-swift-programming-language/generics/)。通用方法、关联类型、多重约束、泛型间转发、默认实现和动态存在类型尚未实现。
- 建议后续用关联类型表达由实现唯一确定的结果，例如迭代器的 Item。若不同调用可选择不同返回类型，优先使用类型参数。引入动态容器前须单独检查可动态调用的成员、返回 Self、资源生命周期和分派成本，参考 [Rust dyn 兼容规则](https://doc.rust-lang.org/reference/items/traits.html#dyn-compatibility)。本轮没有给每条记录添加运行时对象头。
- 当前编译输入中的类型和协议使用唯一短名称，导入只看直接依赖。Code 是实验性保留类型。没有测试完整的包级名称解析或两个库定义同名协议的迁移体验。

## 四、Error 如何复用

内建 Error 的当前要求等价于 `protocol Error { code: Code }`。声明 pub error 时，从每个成员的错误码生成实现，经过与手写 impl 相同的覆盖、类型和唯一性检查。普通枚举也可主动实现它。

```tenon
pub enum Status { Offline, Busy }
impl Error for Status {
    code = { Offline => "NET001", Busy => "NET002" }
}

pub fn identify<T: Error>(x: read T) -> Code {
    return Error.code(read x)
}
```

泛型 identify 与 Agent 诊断使用同一份错误码选择记录，避免两份映射漂移。普通枚举仍可作为 Result 的 E，不强制实现 Error。实现 Error 不授予隐式抛出能力。诊断字段导出、原因链限制和隐私策略仍由[诊断模块](../program/diagnostic.ts)负责。普通结构体也可提供代码，但当前 Result 仍限制错误位为枚举。带数据的普通枚举尚不可直接用作错误位。

这与 [Swift Error](https://docs.swift.org/swift-book/documentation/the-swift-programming-language/errorhandling/) 的协议思路相近。[Rust Error](https://doc.rust-lang.org/std/error/trait.Error.html) 还提供 source。Tenon 不宜一开始强制每个错误实现消息分配、堆栈采集或拥有式因果链。应先验证只读诊断视图和生命周期约束。

## 五、演进与复现

[回归用例](../program/protocol.test.ts)验证新增 Delete 时先报 impl_coverage，补全协议映射后旧 match 仍报 coverage。新增协议必需成员会使旧实现失效。把 Row.line 的实现从 index 改为 0，函数签名不变，main 从 31 变为 24。[版本审查](../program/review.ts)能输出 implementation、前后选择规则和直接用户。它保守记录泛型调用所需的成员集合，不是精确的全程序行为差异分析。未提供全量增量失效或二进制兼容保证。

在本目录执行以下命令。Bun 复核 Tenon 子集无需模型服务。三语言探针独立运行，需要 rustc、swiftc、Java 和 kotlinc。没有 kotlinc 时脚本尝试用本机 Gradle 与此前缓存的 Kotlin 2.5.0 离线编译。

```bash
bash probes/run.sh
cd ../program
bun check.ts examples/model.tenon
bun run.ts model.main examples/model.tenon
bun run.ts model.issue_code examples/model.tenon
bun run.ts --diagnose model.unavailable examples/model.tenon
bash verify.sh
```

main 对三种类型分别取到 7、11、13，总和 31。issue_code 返回 ROW001。unavailable 诊断产生 NET001。对已有 FileError 执行两个只读泛型调用后仍能重新返回原错误，拥有的路径只释放一次。
