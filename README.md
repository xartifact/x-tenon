# x-tenon · 榫

Tenon 是面向 AI Agent 与开发者的系统级编程语言及工具链项目。长期目标是在系统编程中提供可替代 Rust 的选择。当前工作集中在如何让一次公共接口修改保持安全、行为正确、成本可解释。

| 入口 | 读完可以判断什么 |
|---|---|
| [M4.5 静态方法与受约束泛型](compiler/methods/README.md) | 验证扩展冲突、实现选择、链式调用及原版三模块行为 |
| [M4.4 嵌套匹配与判空](compiler/patterns/README.md) | 检查枚举升级、可选借用记录、分支清理和 Small 迁移结果 |
| [M4.3 视图记录与逐字段来源](compiler/records/README.md) | 验证跨模块借用、部分失效、来源扩大及 Small 诊断修复 |
| [M4.2 跨函数参数与资源存储](compiler/calls/README.md) | 检查 read、edit、take、重复调用隔离及 Small 迁移成本 |
| [M4.1 多文件与模块导入](compiler/modules/README.md) | 复核文件顺序、声明身份、跨模块错误传播与 Small 迁移测试 |
| [六语言同机对照](compiler/result/wide/README.md) · [交互表](compiler/result/wide/compare.html) | 对比 Tenon、Go、Rust、Zig、C、C++ 的构建、启动、内存与磁盘 |
| [M3.5 可选值与错误传播](compiler/result/README.md) | 核对命中、缺失、失败三条原生出口及 Small 诊断修复 |
| [M3.4 分支与原生清理跟踪](compiler/flow/README.md) | 检查提前返回、条件移交和各出口的清理顺序 |
| [M3.3 字节写入与移交](compiler/edit/README.md) | 复核重叠访问拒绝、可写存储成本和原生执行 |
| [M3 只读切片与原生访问](compiler/views/README.md) | 检查借用来源、最后一次使用和 UTF-8 字节区间 |
| [Tenon、Go、Rust 综合基准](compiler/native/compare/README.md) | 对比编译、链接、启动、内存、磁盘和缓存复用 |
| [原生编译器 M2](compiler/native/README.md) | 在 macOS arm64 上构建并运行第一个 Tenon 程序 |
| [Rust 编译器 M1](compiler/README.md) | 构建并运行独立的单文件标量检查器 |
| [编译器设计与开发计划](ROADMAP.md) | Phase 3A 开工、首个原生程序、v0.1 与 v1.0 里程碑 |
| [按声明链接 ADR-058](architecture/types/linking.md) | 借用查询、分支、方法与泛型组合的可执行边界 |
| [语言规范 v0.1-draft.3](SPEC.md) | 语言核心、示例和未冻结的边界 |
| [核心 EBNF](grammar.ebnf) · [统一检查入口 ADR-057](architecture/types/frontend.md) | 检查源码、区分错误与未支持的组合 |
| [规范评审与验收 ADR-056](architecture/types/spec-review.md) | 实现覆盖、两轮 Small 验收与冻结条件 |
| [设计哲学与非目标](architecture/README.md) | 安全、性能与 Agent 成本冲突时怎样选择 |
| [技术宪法提案 ADR-041](architecture/constitution.md) | 哪些约束跨实现成立，哪些选择仍可撤回 |
| [离线回放与阶段二入口](architecture/replay/README.md) | 哪些证据可以复用，哪些需要重验 |
| [值语义与局部访问候选](architecture/core/README.md) | 复制、转移、视图与清理在什么条件下合法 |
| [稳定读取与分配成本对照](architecture/core/comparison.md) | 哪些能力已有工具可以覆盖，何时需要新增语言规则 |
| [首份 Tenon 源文件](architecture/syntax/examples/typed.tenon) | 如何声明缺失、失败、独占访问与返回视图 |
| [类型、函数接口与三种语法](architecture/syntax/README.md) | 如何检查接口、预览变更以及复核生成与修复结果 |
| [跨模块查询与静态检查](architecture/program/README.md) | 如何区分失败与缺失，如何从源码检查移动和借用 |
| [参考解释器与执行验证](architecture/program/execution.md) | 如何运行查询程序和核对提前返回时的资源释放 |
| [统一错误语义提案 ADR-042](architecture/adr-042.md) | 如何追踪传播、局部恢复与清理边界 |
| [错误声明、终止与清理](architecture/failure-model.md) | 哪些失败进入接口，怎样审查错误集合的变化 |
| [错误组合与演进提案 ADR-043](architecture/error-composition.md) | 如何减少转换代码并发现映射变化 |
| [错误载荷与诊断提案 ADR-044](architecture/error-payloads.md) | 如何转移错误数据、追踪起因并核对原生代理成本 |
| [数据建模与统一协议 ADR-045](architecture/types/README.md) | 何时需要共享身份，Error 如何复用协议检查 |
| [点调用与扩展 ADR-046](architecture/types/methods.md) | 如何追踪接收者权限、处理同名冲突和比较 trait 拼写 |
| [类型收窄与模式匹配 ADR-055](architecture/types/narrowing.md) | 判空守卫、枚举演进与分支清理 |
| [可选借用与错误传播 ADR-054](architecture/types/optional-views.md) | 安全投影、惰性回退与退出清理 |
| [借用参数与具名解构 ADR-053](architecture/types/record-parameters.md) | 整值调用、分支汇合与泛型边界 |
| [借用结构体与逐字段来源 ADR-052](architecture/types/view-records.md) | 跨模块零拷贝返回与字段独立失效 |
| [控制流借用与清理 ADR-051](architecture/types/control-flow.md) | 分支、循环、提前退出与可变切片 |
| [借用返回值与切片 ADR-049](architecture/types/view-origins.md) | 来源推导、派生视图与零拷贝验收 |
| [实参省略、链与临时资源 ADR-048](architecture/types/temporary-access.md) | 哪些模式能省略，提前返回时谁负责清理 |
| [默认只读与显式权限 ADR-047](architecture/types/default-read.md) | 省略 read 节省多少输入，Agent 如何生成和审查 |
| [多模块变更与自动修复](architecture/program/pi/advanced/README.md) | Small 能否在 API 升级和所有权迁移中修复检查失败 |
| [系统 pi 验收与 Tenon Skill](architecture/program/pi/README.md) | 同一模型在有无 Skill 时如何生成和审查两种权限语法 |
| [首期研究与原始记录](research/README.md) | 各项建议来自哪些实测，局限在哪里 |
| [首个原型的验收方案](research/07-agent-benchmark/prototype.md) | 如何比较普通开发工具与语义预览的收益 |

Phase 3C 已支持字节切片、原地写入、显式移交、分支清理和单模块可选标量查询与错误传播。阶段二 G 的参考前端仍可在本目录运行 `bun check.ts architecture/program/linking/*.tenon`。参考入口覆盖的语言特性仍多于原生编译器。Tenon 可独立使用是设计目标。x-artisan 可执行任务，x-sage 可索引证据，x-scribe 可保留版本历史，这些服务不参与程序有效性的裁决。
