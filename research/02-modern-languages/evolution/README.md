# 谁来承担接口变更的修复成本

TASK-1811 · 2026-12-16 · [C# 与 Kotlin 的同题研究](../README.md) · [探针结果](results.jsonl)

**建议 Tenon 允许局部推断，要求公开接口明确表达缺失，并把推断出的接口变化也纳入影响分析。** 只统计当前文件报错数，会漏掉向下游传播的变化和可编译的空值错误。

## 同一变更，四种表现

查找用户从必定存在改为可能缺失。ID 1 为 Ada，2 为真实空姓名，0 为缺失。直接取名和转发都必须保留缺失，已有保护的调用和同名无关函数应保持行为。另加一个读取转发结果姓名的下游文件，独立检查，不参与主程序修复。

| 工具链与表示 | 只改提供方 apiOnly | 改完主程序后，原下游直接读姓名 | Agent 还要检查什么 |
|---|---|---|---|
| C++20，User → std::optional&lt;User&gt; | 直接取名失败，auto 转发自动改变类型 | 编译失败 | 诊断建议把点改成箭头，但这样没有证明值存在。必须补缺失分支。 |
| Swift，User → User? | 直接取名与显式转发返回值各报错 | 类型检查失败 | 直接取名可选链，转发签名需明确放宽。 |
| TypeScript 严格模式，User → User 或 undefined | 直接取名报 TS2532，转发静默推断为联合类型 | 类型检查失败 | 比较变更前后的声明输出。宽松配置会丢失这层保护。 |
| Go，User → *User | 只在显式转发类型处报错，直接取字段仍合法 | 编译通过 | 仅修改转发类型后，ID 0 在 Direct 触发 nil 指针 panic。 |

C++ 用头文件与命名空间划分源接口，没有测试 C++20 命名模块或 ABI。Swift 使用独立 Api 模块，Go 使用独立包，TypeScript 使用 ES 源模块。Go 的指针路径专门测试隐式解引用；保护样例通过类型分支同时接受值与指针，不能解释为对所有 Go API 风格的评价。Go 展示结果用 string 加 bool 明确区分空串与缺失。参见 [C++ optional](https://eel.is/c%2B%2Bdraft/optional.optional)、[Swift 可选链](https://docs.swift.org/latest/documentation/the-swift-programming-language/optionalchaining/)、[TypeScript strictNullChecks](https://www.typescriptlang.org/tsconfig/strictNullChecks.html) 与 [Effective Go 多返回值](https://go.dev/doc/effective_go)。

## 诊断、引用和修复是三种证据

1. **基线绑定。** 四个同名调用中三个引用目标，一个无关。Clang 的 DeclRefExpr 中前三个函数标识相同，第四个不同。该标识只在一次进程输出内比较。Swift 的 declref_expr 按调用位置去重，Go 的 [go/types 探针](probe.go) 按对象所属包识别，TypeScript 通过 getResolvedSignature 找声明文件。
2. **错误快照并不完整。** Swift 的 apiOnly AST 摘录只保留已保护调用和无关调用的已解析记录，直接与转发仍有诊断。重复记录也可能指向同一个位置。Agent 应合并基线引用、候选绑定和诊断，对未恢复的绑定标记未知。这个结论仅涉及本次 dump-ast 过滤方式。
3. **推断可能把成本移到下一层。** C++ 的 forward 源码未改，AST 的返回类型从 User 变为 optional。TypeScript 的 forward 源码也没改，修复后导出的 d.ts 多了 undefined。下游必须按语义签名变更重新检查，不能按修改行数截断。
4. **通过编译仍可能错误。** 四种语言的 bad 都把缺失伪装成有效空姓名，四种都能编译，四种都在行为断言失败。fixed 均通过三个 ID 的断言。额外的 TypeScript loose 关闭 strictNullChecks 后，编译放行，在运行时读取 undefined.name 失败。Go pointer 对照只放宽转发类型，同样编译通过后失败。

## 给 Tenon 的最小设计

- 以模块、声明及快照恢复符号。返回 direct、guarded、forward 和 unrelated 的判断依据，区分“引用目标”“需要修改”“无需改文本但接口变了”“无法绑定”。向下游追踪到公开语义摘要稳定为止，衔接[增量计算研究](../../06-compiler-and-tooling/README.md)。
- 缺失类型必须显式处理。允许已判定的稳定局部值安全取用。提议自动修复时列出传播缺失、返回领域错误、应用业务默认值三种可能。没有契约时不能替用户选择默认值。
- 影响预览同时返回类型差异与行为反例。将 ID 0 与 2 配对，避免只测试正常输入。依据既定契约允许自动传播，改变公开承诺时报告涉及的下游与兼容性选择。
- 现有前端已经可以获得引用、类型与大部分诊断。优先把跨快照预览做成工具对照实验。强制缺失检查和公开接口规则才是语言候选。这里没有实测模型自主修复成功率或 Token 节省。

## 复现与局限

Apple Silicon macOS，Apple Clang 21.0.0，Swift 6.4.2，Go 1.26.3，TypeScript 5.9.3，Node.js 26.8.1，Bun 1.4.5，pnpm 12.18.0。当前目录运行以下命令，Swift 测试入口使用 Darwin。

```bash
pnpm install --frozen-lockfile
bun run.ts > replay.jsonl
```

[样例生成器](cases.ts)与[运行器](run.ts)保存所有输入与断言。每个阶段用全新临时目录，base 只测 1 和 2，apiOnly 只改提供方及测试输入，bad 和 fixed 按预写修复对照。pointer 和 loose 为独立负例。共 18 个组合。记录包含命令、退出码、毫秒耗时、筛选后的 AST、诊断与测试输出，路径和内存地址已归一化，长输出截取前 22 条。计时包含进程启动，各前端工作范围不同，不做速度排名。主程序测试通过不代表另测的下游已修复。所有样例均预先知道候选位置，不测大型项目查全率。
