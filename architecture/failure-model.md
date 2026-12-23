# Phase 2E · 哪些失败需要写进签名

PROD-034 · US-623 · TASK-1883 / TASK-1884 · [ADR-042 提案](adr-042.md) · [执行样例](program/examples/failure.ten) · [实验断言](program/failure.test.ts)

后续实验见[错误组合、映射和接口演进](error-composition.md)。

## 建议

**向调用者交付可恢复错误时，在返回类型里写一次 E。** 以 `Result<T, E>` 作为边界，不再追加 throws。局部值和传播操作由编译器确定类型。成功返回 T 的函数可以在内部处理失败。签名没有 E 仅表示没有向外返回业务错误，不能推出一定成功、没有副作用或不会终止。

| 位置 | 当前子集与建议 |
|---|---|
| 公开函数、跨模块转发 | 显式保留 E。错误类型变化需要重新检查所有转发者。 |
| 私有具名函数 | 本轮同样显式。将来可对非递归且只有一个错误来源的辅助函数试验推断，先比较改动传播范围。 |
| 局部绑定和问号 | 从被调函数的返回值推导，无需重复书写 E。多个不同的 E 不自动合并，先匹配并转换到调用方自己的枚举。 |
| 局部 catch | 目前写明枚举类型，确定捕获范围。错误在此完全恢复时，外层可返回普通 T。 |
| 正常缺失 | T? 独立表达。Result<T?, E> 允许失败和缺失共存。 |
| 程序缺陷 | 未满足内部不变量时可以终止。禁止将可预期的输入错误随意转为 panic。后一句是设计建议，尚无自动判定。 |

```tenon
pub fn checked(id: U64) -> Result<U64, IndexError> {
    if id == 0 { return err(IndexError.Corrupt) }
    return ok(id)
}
```

声明集中在接口。调用处的 `val id = checked(raw)?` 由调用结果决定 E。若所在函数只返回 U64 且没有局部处理器，报 propagation。显式写出错误类型也有维护成本，包括内部转发和接口版本变更。可先让工具生成签名，保留可见契约。

## 四种机制的取舍

| 机制 | 证据、选择与限制 |
|---|---|
| throw | 已验证 `return err(e)` 能返回错误，`?` 能向最近匹配边界传播，catch 可以用 `err(e)` 保留原值。两者的目标不同。暂缓新增 throw。若以后需要在嵌套表达式中直接产生可捕获失败，应先验证如何确定成功类型与目标，避免新增隐式出口。 |
| Nothing | [Kotlin 的 throw 表达式](https://kotlinlang.org/docs/exceptions.html#the-nothing-type) 利用底类型表示不能正常产生值。原型将 panic 记为内部 Nothing。U64 与终止分支合并后仍是 U64，换成正常返回 Unit 的函数会报 type。当前没有公开 Nothing 签名、完整子类型规则或任意泛型推断。 |
| finally | [Kotlin 规范](https://kotlinlang.org/spec/expressions.html#try-expressions)规定了正常、捕获和继续传播时的执行顺序。Tenon 的拥有值已有逆序清理。暂不添加通用 finally。恢复临时配置、撤销外部注册仍需单独研究作用域守卫。可失败的提交、刷新必须显式观察结果。[Rust BufWriter](https://doc.rust-lang.org/std/io/struct.BufWriter.html) 展示了析构时忽略刷新错误的风险。 |
| panic | 试用仅接受字面量的终止操作，业务 catch 无权恢复。解释器报告源码位置和诊断，借助宿主清理模拟资源。[Rust 的 panic 策略](https://doc.rust-lang.org/book/ch09-01-unrecoverable-errors-with-panic.html) 和[析构规则](https://doc.rust-lang.org/reference/destructors.html#process-termination-without-unwinding)表明中止与展开的清理保证不同。原生策略待定，不能依赖 panic 保证刷盘、回滚或执行析构。 |

[Swift SE-0413](https://github.com/swiftlang/swift-evolution/blob/main/proposals/0413-typed-throws.md) 将具体错误类型与局部推断结合。Tenon 可借鉴其边界划分。已有 Result 时再维护一份 throws 列表会增加同步义务。当前不提供任意异常对象、异常继承或隐式错误转换。

## 对照结果

1. **类型变化**。在传播位置把 StorageError 送到只声明 LookupError 的出口，检查器拒绝。局部恢复后可直接返回 U64。不同模块的同名类型仍受当前全局短名称限制。
2. **枚举扩展**。对照给 catalog 增加 Timeout，并让编号 2 走新分支。原调用者编译通过，返回值从 2 变成 400。显式 E 固定了错误类型，未固定成员集合。[版本对照工具](program/review.ts) 标记 contract 和 wider_catch。后者只提示核查，不证明业务映射错误。仅比较两版都存在的同名函数及相同类型的捕获范围，无法判断某个成员实际可达，也不追踪重命名或只改变错误产生条件的修改。下一步优先验证按成员穷尽匹配。
3. **终止与清理**。failure.main 返回 2。failure.broken 在 trusted 内违反实验设定的非零不变量，外层 catch 未恢复。调用未进入 accept，模拟参数槽和 buffer 各释放一次。常规离开、提前返回、Optional 缺失和 Result 传播也有回归。[US-658 解释器实验](program/safety/README.md)验证了清理动作自身失败时保留主错误、继续逆序释放和限制次级诊断数量，原生策略仍待验证。建议将显式 finish 的失败返回给调用方，同时失败时保留主要错误和清理诊断，避免覆盖原因。
4. **可见性**。check.ts 的 errorContract 与 catches 列出声明集合。panicSites 是当前函数的显式终止位置，panicSources 沿调用图反向传播，包含递归。即便某次调用参数安全，也可能列出来源。空列表不能排除算术越界、解释器限额或未知外部代码。额外的图遍历成本未基准测试。

## 复现

在 architecture/program 运行。broken 预期返回非零退出码。验证脚本同时重放先前各阶段。下列命令只创建临时副本。

```bash
bun run.ts failure.main examples/failure.ten
bun run.ts failure.broken examples/failure.ten
bun check.ts examples/failure.ten
tmp=$(mktemp -d)
sed 's/Denied, Offline/Denied, Offline, Timeout/' examples/catalog.ten > "$tmp/catalog.ten"
bun review.ts examples/catalog.ten "$tmp/catalog.ten" examples/recovery.ten
bash verify.sh
```

命令行对照只增加声明。测试额外注入实际 Timeout 分支以验证运行结果。panic 和 Nothing 在程序实验前端中占用名称，现有同名声明需改名。上述选择属于研究候选，未使 ADR-042 生效。
