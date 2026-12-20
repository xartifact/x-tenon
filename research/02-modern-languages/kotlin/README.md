# Kotlin Analysis API · 哪些非空结论还能继续用

2026-12-16 · TASK-1809 · [对照结论](../README.md) · [分析探针](Probe.kt) · [原始记录](results.txt)

**Tenon 应让 Agent 区分“此刻推断为非空”和“下次读取仍可沿用这个事实”。** Kotlin 的局部值、可变属性和自定义 getter 在同一条控制流里给出了可观察的不同结果。

## 实验路径

1. 通过 [Standalone 模式](https://analysis-api.kotlinlang.org/topics/Standalone/)创建独立分析环境。显式建立 JDK、stdlib、api 源模块与 app 源模块，app 单向依赖 api。[模块配置](https://analysis-api.kotlinlang.org/topics/Standalone-Project-Structure/)决定解析可见性。省略依赖会把环境缺失混进业务诊断。
2. 在两个文件的 analyze 会话中遍历 PSI，按 findUser 的名称筛选候选，再对 KtCallExpression 调用 resolveSuccessfulSymbol，读取 callableId、returnType 和 isNullable。五版均解析到三个 api/findUser 和一个 app/Other.findUser。本例限定为直接具名调用。别名、函数引用、扩展、重载及隐式调用需要进一步处理。callableId 本身也不能区分所有重载。
3. 查询 expressionType 和 smartCastInfo.isStable，按文件收集 diagnostics().directOnly(false)。只输出纯文本事实，不把会话中的符号对象交给下一版。生产实现可参考 [KaSymbolPointer](https://analysis-api.kotlinlang.org/api/analysis-api/org.jetbrains.kotlin.analysis.api.symbols.pointers/-ka-symbol-pointer/)，恢复失败时要求重新解析，不可假定它是永久 ID。
4. 每个版本另用 K2 将 api 编成 jar，再将 app 对该 jar 编译。探针分析的两个源文件与编译器的模块边界一致，运行断言位于探针范围之外。对失败样例，Analysis API 与命令行编译器给出的错误类别和位置一致。

## 逐点核对

| Client 行 | 预期 | apiOnly 诊断 | 修复及缺失输入 |
|---|---|---|---|
| 3 direct | api/findUser，必须改 | UNSAFE_CALL | 使用 ?.name 返回 null |
| 5–6 guarded | api/findUser，保留 | 无，局部 val 从可空收窄，stableCast=true | 不改，返回 null |
| 8 forward | api/findUser，传播 | RETURN_TYPE_MISMATCH | 签名改为 User?，返回 null |
| 10 unrelated | app/Other.findUser，排除 | 无 | 始终返回 other |

apiOnly 编译失败，表中缺失输入为 fixed 实测。基线局部变量显式写为 User?，即使输入非空，探针在判空前仍报告可空。两种语言的局部推断策略不能从显示的类型名直接互译。

## 稳定性实验

changed 中的 Box.current 是 var，第 12 行第二次读取报告 stableCast=false。第 14 行额外使用带自定义 getter 的 val，它也不稳定。K2 在两处均报 SMARTCAST_IMPOSSIBLE。即使没有并发，getter 本身也可以每次返回不同值。规则见 [Kotlin 智能转换](https://kotlinlang.org/docs/typecasts.html)与[稳定性规范](https://kotlinlang.org/spec/type-inference.html#smart-cast-sink-stability)。

```kotlin
val snapshot = current
return if (snapshot != null) snapshot.name else null
```

在 bad 和 fixed 中，局部快照的第二处使用均给出 stableCast=true，变值 getter 返回 Ada。这个修复保留了“一次读取”语义。如果业务确实需要第二次读取最新值，则必须再次判空。智能转换不能替代并发同步。输出中的 stableCast=null 仅表示没有拿到智能转换记录。

## API 选择与资源边界

- [KSP](https://kotlinlang.org/docs/ksp-overview.html)适合读取声明和生成代码，不能检查表达式或语句，无法独自判断上述两次读取。本例使用 Analysis API 2.5.0 与部分实验接口，升级时应重跑固定样例。
- [协程取消与清理](https://kotlinlang.org/docs/reference/coroutines/cancellation-and-timeouts.html)属于独立的文档观察。取消是协作式的，应让取消继续传播，在 finally 中释放已取得的资源。需要挂起的清理应单独界定不可取消范围。Tenon 后续可在获取前、获取后及挂起中分别触发取消，断言无重复释放、无泄漏。本实验未运行协程。

## 复现

macOS arm64，Zulu JDK 21.0.2、Gradle 9.8.2、Kotlin 2.5.0。Gradle 仅解析 [Maven 依赖](build.gradle)。[脚本](run.sh)生成两个模块，独立启动探针和编译器，再执行[行为断言](Test.kt)。本目录运行下列命令。

```bash
GRADLE=gradle bash run.sh > observed.txt 2>&1
diff -u results.txt observed.txt
```

相同环境连续两次约 28.44 和 28.52 秒，包含多个 JVM 的启动、源码生成、分析、编译与测试。更换 JDK 时日志头会改变。两个预期无法编译的阶段须检查日志中的错误类别，脚本退出成功仅表示符合实验预期。
