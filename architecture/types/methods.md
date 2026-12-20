# Phase 2F · 点调用、扩展与访问权限

PROD-034 · US-627 · TASK-1891 / TASK-1892 · ADR-046 proposed · [拟议条文](methods.json) · [前一轮数据建模](README.md) · [可执行示例](../program/examples/methods.tenon) · [回归](../program/methods.test.ts)

本页记录全显式基线。[ADR-047 默认只读实验](default-read.md)修订接收者省略与模块同名规则，旧策略可通过检查器的 `--explicit` 对照。

## 为什么用 trait

建议新样例试用 `trait`。之前选 `protocol` 是沿用 Swift 对一组类型要求的称呼。Tenon 所需的是“某个类型显式满足一组要求，泛型可依赖它”，与关键字拼写无关。保留中文术语“协议”，方便读懂前一轮设计。

| 拼写 | 字符数 | 对读者的提示与代价 |
|---|---:|---|
| trait | 5 | 和已有的 impl、泛型约束搭配直观。需说明不继承 Rust 的自动借用和全部实现规则 |
| proto | 5 | 和 trait 一样长，可能读成原型或序列化格式 |
| cap | 3 | 易与资源权限混淆。实现 Indexed 并不授予 edit 权限 |
| protocol | 8 | Swift 使用者熟悉，声明较长 |
| interface | 9 | Kotlin 使用者熟悉，最长 |

每个声明节省 3 个字符。`impl Indexed for Counter`、`T: Indexed`、`read x.index()` 都不变。字符数不能推断模型 token 或修复成功率。实验解析器接受两种声明拼写以回放旧样例，正式规范建议只留一种。关键字不进入 ADR。

## 一个调用如何被解释

```tenon
pub trait Indexed { index: U64 }
pub struct Counter { n: U64 }
impl Indexed for Counter { index = n }

fn bump(self: edit Counter, delta: U64) { self.n = self.n + delta }
fn size(self: read Counter) -> U64 { return self.n }
fn finish(self: take String) {}
fn position<T: Indexed>(x: read T) -> U64 { return read x.index() }
```

| 写法 | 等价的普通调用 | 检查结果 |
|---|---|---|
| `read counter.size()` | `size(read counter)` | 只读，可重复 |
| `edit counter.bump(2)` | `bump(edit counter, 2)` | 独占访问可变位置，调用结束后可继续用 |
| `take label.finish()` | `finish(take label)` | 所有权交给被调函数，原位置失效 |
| `read x.index()` | `Indexed.index(read x)` | 泛型体绑定声明的要求，调用方检查具体实现 |
| `read e.code()` | `Error.code(read e)` | 与 Indexed 同一路径，读取错误码不消费错误 |

样例把计数器从 7 改到 9，两条读取路径相加得到 18。label 的资源在 finish 中释放一次。普通调用和点调用运行结果一致。返回失败时，`read s.probe()?` 的问号作用于调用结果。保留 Kotlin 的“先写接收者再找成员”，显式标记放在接收者之前。字段读取仍可写 `counter.n`。首轮不接受裸方法调用，也不让一个前缀覆盖整条调用链。

## 三个容易造成误判的地方

### 同名方法能否让旧程序改变含义

[Kotlin 扩展](https://kotlinlang.org/docs/extensions.html)按扩展接收者的静态类型选择，适用的同名成员优先。成员扩展还有独立的分派接收者，不能推断所有调用都静态分派。[本机 Kotlin/JVM 实验](probes/Methods.kt)中成员返回 1，扩展返回 2，实际得到 1，编译器对扩展发出遮蔽警告。可见库升级新增成员后，重新编译可能改变目标。另一个扩展能把 val 指向对象的字段从 1 改到 2。Tenon 的 val 对这个记录位置禁止 edit，不能照搬 Kotlin 的可变引用习惯。

[Rust 的查找顺序](https://doc.rust-lang.org/reference/expressions/method-call-expr.html)先建立解引用和自动借用后的候选接收者序列，在每一层考虑固有方法和可见 trait。[本机 Rust 实验](probes/methods.rs)中即使变量可变，b.size() 也先命中接受 &self 的 trait 方法，得到 1。显式 Buffer::size(&mut b) 得到 2。消费 b 后再次调用报 E0382。Tenon 保留可展开的普通函数形式，不让候选顺序或调用者现有权限决定行为。

### 能否把修改权限藏进声明

[Swift 方法](https://docs.swift.org/swift-book/documentation/the-swift-programming-language/methods/)用 mutating 表达对值类型自身的修改。[扩展](https://docs.swift.org/swift-book/documentation/the-swift-programming-language/extensions/)可以补方法或声明遵循协议。[SE-0377](https://github.com/swiftlang/swift-evolution/blob/main/proposals/0377-parameter-ownership-modifiers.md)区分借用和消费，复制能力也会影响传值结果。[本机 Swift 实验](probes/methods.swift)把 var 改为 let 后调用 bump 被拒绝。声明能约束合法性，但审查单行 diff 时看不出 bump 修改了接收者。Tenon 在声明和调用处双写权限，用检查器验证一致性。代价是频繁的只读调用也要多写 read。

### 泛型调用能否依赖恰好存在的扩展

[Swift 协议](https://docs.swift.org/swift-book/documentation/the-swift-programming-language/protocols/)区分协议要求及其默认实现与仅在扩展提供的辅助函数。复跑 [Kotlin](probes/Model.kt)、[Rust](probes/model.rs)、[Swift](probes/model.swift) 的同形对照，具体类型调用辅助方法得到 2，泛型得到 1，明确列为要求的成员在泛型中得到 2。Rust 探针使用另一 trait 的通用实现。三者查找规则不同，结果一致只限这组程序。[编译器版本、断言与反例](probes/observed.txt)

因此，T: Indexed 只允许依赖 index。即使当前所有调用者都有 size，泛型体调用 size 仍报 unknown_method。需要可定制行为就把它声明为要求。新增要求时沿用 ADR-045 的实现覆盖检查。扩展函数不能自动使一个类型满足协议。

## 静态解析和版本审查

1. [解析器](../program/parse.ts)保留前缀和源位置。当前只支持命名位置。首参名为 self 且显式指定模式的非泛型函数可作为本模块方法。它遵循普通函数可见性，没有额外字段访问权。这个约定使首参改名成为潜在的源码兼容性变化。
2. 跨模块先 import 模块，再用 `use a.rank` 逐个激活公开接收者函数。单独 import 仍允许 `a.rank(read s)`。私有函数及普通首参函数不能激活。协议按原有模块可见性查找，import 可能引入协议要求。显式前缀指向局部位置，无前缀的模块限定调用保留原义。
3. [检查器](../program/check.ts)按静态类型和成员名收集本地函数、激活的扩展、可见且有实现的协议要求。泛型仅看声明约束。零个候选报 unknown_method，多个报 ambiguous_method 并列出限定写法。没有按权限、参数数量或返回类型重载。即使一方是 read、一方是 take，也必须先消歧。
4. 唯一目标确定后才核对模式。错误前缀报 receiver_mode，禁止自动将 read 提升到 edit 或 take。将接收者还原为第一个参数，复用普通调用的检查与执行。接收者借用保持到实参求值完成，所以 `edit c.merge(read c)` 会因别名冲突被拒绝。Agent 可以展示所需权限，但不能把升级权限当作无条件安全修复。
5. 每个函数报告接收者、静态类型、成员、模式、来源、目标与位置。[版本审查](../program/review.ts)比较忽略偏移量的绑定序列。只把 `use a.rank` 改为 `use b.rank`，调用文本不变，输出从 1 到 2，receiver_binding 报告两个目标。两个 use 并存会拒绝编译。若实现映射改变而要求不变，复用 implementation 差异。函数体内部逻辑变化需另行审查。

增量计算建议记录静态类型和成员名对应的候选集合，含此前为空的来源。只缓存胜出函数会漏掉新增同名方法导致的歧义。若泛型要求身份和签名不变，仅具体实现变化，可优先重验具体绑定及依赖实现内容的优化或证明。当前原型全量重查，尚未实现这项缓存。

## 证据边界和下一轮

在本目录运行以下命令。

```bash
bash probes/run.sh
cd ../program
bun run.ts methods.main examples/methods.tenon
bun check.ts examples/methods.tenon
bun test methods.test.ts
bash verify.sh
```

本轮记录支持 U64 字段的 read 和 edit，String 资源支持 read、edit、take，实际字段修改仅在记录上演示。协议要求限于只读无额外参数的 U64 或 Code 投影。没有实现通用可变协议方法、记录消费、链式调用、自动解引用或运行时类型搜索。[解释器](../program/run.ts)给泛型调用传入已核实的成员表。静态可解析不承诺已消除原生间接调用，也没有测量机器码性能。

下一轮优先比较全显式与只省略 read 两种写法。固定 edit 和 take 必须显式，重放新增同名扩展、只读签名变为消费、泛型缺要求三类修改，记录误绑定次数、越权修复次数、首次通过率与输入 token。若省略 read 导致绑定漂移或隐式消费，淘汰该方案。
