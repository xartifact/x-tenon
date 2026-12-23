# x-tenon · 榫 | Tenon 调研索引

X-Artifact 生态 · FAM-002 · PROD-034 · US-606 / US-607

[源码短扩展名评估](06-compiler-and-tooling/source-extension.md) 比较 .xt 等八个候选的已有用途、工具识别与迁移影响。

Tenon 是面向 AI Agent 与开发者的通用系统级编程语言及工具链。通过可查询的程序语义、可验证的契约与增量构建，降低 Agent 理解、修改和验证系统软件的成本。可独立于 X-Artifact 使用，长期目标是在系统编程中提供可替代 Rust 的选择。

榫与卯靠精确的形状咬合。Tenon 借此表达通过类型、接口与契约组合程序的设计愿景。以下均为待验证的研究问题，尚未选定内存模型、编译后端或实现语言。

## 产品边界

Tenon 负责语言规范、编译器、标准库、包管理、构建和程序语义验证。x-artisan 执行 Agent 任务，x-arbiter 协调协作，x-sage 管理跨项目知识，x-scribe 管理版本历史，x-assayer 管理用例和缺陷，x-tinker 处理运行时故障。未来可通过接口协作，离线构建与测试无需这些产品或模型服务。

## 首期研究

[首期结论与证据对照](07-agent-benchmark/README.md) · [固定模型评测](07-agent-benchmark/experiments.md) · [第一个原型的验收方案](07-agent-benchmark/prototype.md)

| x-cart 任务 | 对象 | 要回答的问题 |
|---|---|---|
| TASK-1807 | [Rust、Cargo 与 Zig](01-build-costs/README.md) | 相同项目在冷构建、单函数编辑、多个工作树下各占多少空间和时间？社区贡献政策另列原文与适用范围。 |
| TASK-1808 | [Anomaly Blood 调研报告](05-agent-native/blood/README.md) | 哪些安全、语义查询和增量检查能力已有可复现实现？ |
| TASK-1809 | [Kotlin 与 Analysis API](02-modern-languages/kotlin/README.md) | 哪些调用需要修复，哪些已有安全检查？ |
| TASK-1810 | [C# 与 Roslyn](02-modern-languages/csharp/README.md) | 如何区分符号引用与真正引入风险的调用？ |
| TASK-1811 | [C++、Go、Swift、TypeScript](02-modern-languages/evolution/README.md) | 修改公共接口需要多少上下文和人工决策？ |
| TASK-1812 | [Hylo、Vale、Pony 与 Rust](03-memory-safety/README.md) | 引用逃逸、共享与跨线程传递分别需要哪些静态约束和运行时成本？ |
| TASK-1813 | [Koka、Dafny、Lean、Roc](04-effects-and-verification/README.md) | 哪些性质可以静态验证，哪些仍需运行时检查或测试？ |
| TASK-1814 | [Unison、rust-analyzer、Salsa、Nix、LLVM、Cranelift](06-compiler-and-tooling/README.md) | 修改实现和修改签名各会失效哪些缓存？分别测量检查与代码生成耗时。 |
| TASK-1818 | [Maven、Go Modules、Node.js 与 pnpm](01-build-costs/ecosystems/README.md) | 多工作树下复用哪些依赖和编译结果，如何避免同版本不同源码串用？ |
| TASK-1815 | [Agent 基准与比较报告](07-agent-benchmark/README.md) | 哪项收益必须依赖新语言语义？选择一个可证伪的原型目标。 |

[Roslyn 与 Kotlin Analysis API 实验对照及 Tenon 设计建议](02-modern-languages/README.md)

## 比较方法

统一 API 变更题。将跨模块的 findUser(id) 从返回 User 改为允许返回空值。准备直接读取姓名、已处理空值、仅转发结果三类调用方和一个同名无关函数。先人工标注预期影响，再记录工具定位、诊断、修复及行为测试。找不到用户时应保留缺失语义，禁止用强制解包或关闭警告代替修复。

保存版本、输入、命令、原始输出、耗时和复现限制。Agent 运行固定模型与预算，分别记录只给文档和开放语义工具时的成功率、Token、修复轮次与回归。构建实验区分共享缓存和工作树新增字节。无法复现的数据标为未知。
