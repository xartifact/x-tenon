# 阶段二 E 设计输入 · Kotlin 异常处理

PROD-034 · US-621 · TASK-1880

用户更喜欢 Kotlin 的异常处理体验。优先以 Kotlin 为参照，尚未选定具体传播规则。阶段二 D 的[参考解释器](program/execution.md)继续执行 Optional、Result 和单层 try。

根据 [Kotlin 官方异常处理文档](https://kotlinlang.org/docs/exceptions.html)，下列选择可以独立评估。

- 表达式。try 与匹配的 catch 都可产生值，适合直接初始化 val。throw 的类型是 Nothing，抛出分支无需提供占位值。
- 传播。Kotlin 默认不要求显式声明或捕获异常。若 Tenon 也允许省略声明，需验证 Agent 能否通过语义查询得知可能失败的调用、捕获位置和未处理的出口。跨模块未知行为必须保留为未知。
- 清理。finally 可执行额外动作。已有确定性资源清理的情形，先验证是否还需要手写 finally。清理本身失败时如何保留原始错误另议。

## 同一场景的对照

以下是 Kotlin 示例。仅数字格式错误使用默认值，其他异常继续传播。

```kotlin
val port = try {
    text.toInt()
} catch (e: NumberFormatException) {
    8080
}
```

Tenon 现有的 `try lookup(id)` 把失败送回调用方。Kotlin 的 `try { … } catch …` 在本地恢复。直接复用关键字会让两种相反的控制流看起来接近。先比较显式 match、对 Result 的局部恢复表达式和跨函数异常捕获，再决定是否增加语法。

复用[提前返回案例](program/examples/cleanup.tenon)。第一个参数已经移动，第二个参数失败时，若在调用外捕获，目标函数应未执行，待传入资源应释放一次，捕获作用域外仍存活的 buffer 应可继续使用。若错误继续离开函数，buffer 也应释放一次。分别记录捕获点、资源事件、未处理出口和引入的额外控制流。对照结果已记录在 [ADR-042 配套实验](adr-042.md)。
