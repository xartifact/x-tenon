# C# Roslyn · 从解决方案快照追踪接口变更

2026-12-16 · TASK-1810 · [对照结论](../README.md) · [源码](Program.cs) · [运行记录](results.txt)

**Tenon 最值得借鉴的是在同一个版本上联合查询符号、引用、流状态和诊断。** 这让 Agent 可以先枚举可能受到影响的位置，再决定是否要改。可空注解、控制流推断和行为保证需要分开呈现。

## 实验路径

1. 创建 AdhocWorkspace，建立 Api 和 Client 两个内存项目，用 ProjectReference 表达依赖。通过 Solution.WithDocumentText 生成候选版本，不改工作树。[Workspace 模型](https://learn.microsoft.com/en-us/dotnet/csharp/roslyn-sdk/work-with-workspace)适合承载修改预演。生产项目还要正确加载目标框架、生成代码、条件编译和分析器。
2. 从 Api 的 Compilation 获取 Users.FindUser 的方法符号。对每个候选版本重新取符号，再运行 [SymbolFinder.FindReferencesAsync](https://learn.microsoft.com/en-us/dotnet/api/microsoft.codeanalysis.findsymbols.symbolfinder.findreferencesasync)。五个版本均命中 Client 的第 2、4、7 行。位置只用于展示，符号解析决定归属。
3. 在 Client 对应语法树上取 [SemanticModel](https://learn.microsoft.com/en-us/dotnet/csharp/roslyn-sdk/work-with-semantics)。GetSymbolInfo 说明调用目标，ReturnNullableAnnotation 说明声明，GetTypeInfo 的 [Nullability.FlowState](https://learn.microsoft.com/en-us/dotnet/api/microsoft.codeanalysis.nullabilityinfo.flowstate) 说明当前位置的推断。候选变更后调用返回 Annotated / MaybeNull，第 5 行局部值则从 MaybeNull 收窄到 NotNull。
4. 分别获取两个项目的诊断，将程序集发射到内存。每个版本用独立 AssemblyLoadContext 加载并执行行为断言。启用 NullableContextOptions.Enable，未把警告视为错误。没有挂载额外分析器。测试用例和反射调用在宿主侧，不参与引用计数。

## 逐点核对

| Client 行 | 人工预期与目标 | apiOnly 结果 | 修复及缺失输入 |
|---|---|---|---|
| 2 Direct | Users.FindUser，必须改 | CS8602，实际解引用抛出 NullReferenceException | 用 ?.Name，缺失返回 null |
| 4–5 Guarded | Users.FindUser，保留 | 检查局部值后可安全取名，无警告 | 不改，返回 null |
| 7 Forward | Users.FindUser，向上传播 | CS8603，方法仍可返回 null，与声明矛盾 | 返回类型改为 User?，保留 null |
| 8 Unrelated | Other.FindUser，排除 | 未被 SymbolFinder 计入 | 始终返回 other |

## 两个不能从零诊断推出的结论

**同一属性的两次求值可能不同。** 在 changed 版本，额外加入第 13 行可变自动属性和第 18 行有状态 getter。两处第二次读取都推断为 NotNull。自动属性在本次单线程样例中正常。另一个 getter 第一次返回 Ada，第二次返回 null，确定性触发空引用异常，且该行无警告。即使将已有警告升级成错误，也不会给这处增加诊断。

**一个合法字符串不一定是合法结果。** bad 和 fixed 均无编译警告。bad 用空串代替 null，仅缺失用户断言失败。fixed 保留 null，空姓名仍为真实空串。产物能加载与业务正确分开记录。

## 对系统语言的补充观察

以下为文档研究，未在本例中测量。

- [using](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/statements/using)将释放绑定到作用域退出。Tenon 可把正常退出、提前返回、错误退出作为同一资源的三条测试路径。
- [ref struct](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/builtin-types/ref-struct) 和 Span&lt;T&gt; 展示了对值逃逸施加限制的做法。Tenon 的诊断应指出值从哪个作用域泄出，以及哪一步存储或捕获要求更长生命期。
- [Native AOT](https://learn.microsoft.com/en-us/dotnet/core/deploying/native-aot/)限制运行时生成代码和动态加载。这个探针依赖动态发射与加载，不能据此推断 AOT 部署可行。Tenon 应区分开发期分析宿主和目标产物依赖。

## 复现

macOS arm64，.NET SDK 10.0.405，Roslyn 5.9.0.0。项目直接引用该 SDK 自带 dotnet-format 目录中的程序集，路径见 [Tenon.csproj](Tenon.csproj)。其他 SDK 的打包布局可能不同。在本目录运行下列命令。

```bash
export DOTNET_GENERATE_ASPNET_CERTIFICATE=false DOTNET_NOLOGO=1 DOTNET_CLI_TELEMETRY_OPTOUT=1
dotnet --version
dotnet run -p:UseSharedCompilation=false > observed.txt
diff -u results.txt observed.txt
```

一次已备好依赖的五版本运行约 2.42 秒，含宿主构建和运行。程序断言预期的诊断、引用、异常及行为，预设的错误修复必须失败才能通过实验。
