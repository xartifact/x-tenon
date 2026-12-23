# x-tenon · 榫

**[Tenon 0.2.0 发行包与复验](compiler/release/0.2.0/README.md)** · [变更、升级步骤与已知边界](CHANGELOG.md) · macOS arm64 / Linux x86_64

新源码首选 **`.ten`**，例如 [main.ten](compiler/examples/main.ten)。显式文件列表和 `Tenon.pkg` 可混用 `.tenon`、`.xt`、`.tn`、`.xtn`、`.tnn`、`.te`、`.xn` 和 `.t`。模块身份由 `module` 声明决定。既有源码和历史实验无需改名。

**[0.2 会话内原生程序复用](compiler/bootstrap/product/execution/README.md)**　MS-089 显式使用 `tenon-contract --incremental --reuse-native main.ten`。只复用结构匹配的程序，按新快照绑定标量值，保留子进程隔离。

**[0.2 变化路径成本拆分](compiler/bootstrap/product/cost/README.md)**　MS-088 用 Tenon 一次打包检查输入。三模块六轮配对中，十次源码变化的中位总耗时从 2045 ms 降至 1576 ms。保留完整语义检查与 Clang -O1。

**[0.2 常驻语义内核](compiler/bootstrap/product/kernel/README.md)**　MS-087 在显式增量会话里复用已提交的声明和调用边表。Tenon 管理版本及双槽提交。同内容刷新不再新建进程或临时文件，内容变化仍完整检查。

**[0.2 共享语义节点与原生规划](compiler/bootstrap/product/shared/README.md)**　MS-086 每份变更只执行一次语义前端，Tenon 计算依赖失效、选择性执行与反例差分。双平台复现 22 条历史响应。

**[0.2 编辑后的增量契约会话](compiler/bootstrap/product/delta/README.md)**　MS-085 按已解析的调用关系重验契约，输出新增、消失、持续及退役反例。12 个有效版本与独立全量验证一致，35 个契约实例中复用 19 个。仅显式启用。

**[0.2 常驻验证与原生 JSON 证据](compiler/bootstrap/product/resident/README.md)**　MS-084 在同一进程中按请求重跑 256 个输入。Agent 可直接读取失败契约与影响区间。三例各运行三次，全部与完整证据一致。

**[0.2 全域验证与反例归并](compiler/bootstrap/product/compact/README.md)**　MS-083 默认跑完 256 个输入，按失败契约显示区间，支持复用已编译快照。Small 实测输入 Token 减少 86.2%，严格 JSON 正确数两组均为 5/9。

**[0.2 普通函数契约与自动边界](compiler/bootstrap/product/contracts/README.md)**　MS-082 在执行前检查可达观测的副作用。七个程序共采样 292 个输入，发现四个缺陷程序，覆盖完整枚举十个反例中的七个。

**[0.2 原生有限决策与行为契约](compiler/bootstrap/product/decision/README.md)**　MS-081 由 Tenon 前端枚举 94 个组合，21 个通过行为与历史记录一致。双平台生成的源码和观测证据逐字节相同。

**[0.2 多候选行为澄清](compiler/bootstrap/product/judgment/README.md)**　MS-080 覆盖 21 个可行行为。均分策略和带回退的 Small 都将平均澄清轮次从 3.00 降至 2.48，另测用户能回答哪些问题。

**[0.2 开放请求与按需澄清](compiler/bootstrap/product/inquiry/README.md)**　MS-079 用 8 条公开 PR 标题检验原文证据与编译器事实。按需调用由 24 次降至 9 次，事后唯一候选对照也全部通过。

**[0.2 原始声明与复合迁移](compiler/bootstrap/product/bundles/README.md)**　MS-078 用原限定名和最终名生成编译器验证过的改名与移动组合。受控样本中复合迁移从 9/12 提至 12/12，模型总 Token 增加。

**[0.2 多轮预览与单次授权](compiler/bootstrap/product/plans/README.md)**　MS-077 用编译器导出真实文件差异，独立审阅后交付。36 条模拟用户流程中，完整组正确交付 11/15，精简组 10/15，拒绝流程另计。

**[0.2 Agent 提案与只读澄清](compiler/bootstrap/product/evidence76/README.md)**　MS-076 核对用户原文、语义角色和快照。精简上下文后总 Token 降低 82.1%，两组均完成 12/18 次编辑，另测二选一澄清。

**[0.2 原文约束与参数绑定](compiler/bootstrap/product/constraints/README.md)**　MS-075 分开测量原文提取、Small 编号选择与授权宿主直提。自然改写仅命中 1/8，保留澄清路径。

**[0.2 候选操作与编号提交](compiler/bootstrap/product/choices/README.md)**　MS-074 支持按函数名查询候选，由 Agent 选择编号和参数。记录 Small 同题对照与全部失败样本。

**[0.2 五类语义操作与 Small 实测](compiler/bootstrap/product/general/README.md)**　MS-073 将依赖规划迁入 Tenon，支持在同一事务中改名、交换参数、提取函数、追加参数和跨模块移动。分别评估编译器耗时与 Agent 端到端成功率。

**[0.2 可组合语义事务](compiler/bootstrap/product/composition/README.md)**　MS-072 允许 Agent 一次提交多个改名与参数交换。Tenon 核对每项修改和整个引用图，编译成功后原子更新会话草稿。增量验证默认关闭。

**[0.2 函数体增量解析与多文件事务](compiler/bootstrap/product/transactions/README.md)**　MS-071 允许 Agent 从调用点发起重命名或参数交换。Tenon 生成修改，编译器验证整个候选，失败时保留原草稿。增量验证仍需显式开启。

**[0.2 增量解析、链接与 Agent 预算](compiler/bootstrap/product/increment/README.md)**　MS-070 在受限编辑中跳过未变函数体，函数日志不再写临时文件。按调用和修复链限制 Small 消耗，增量验证默认关闭。

**[0.2 函数级语义验证与 Agent 编辑协议](compiler/bootstrap/product/functions/README.md)**　MS-069 测量检查成本，允许会话选择性复用函数验证和生成结果。保留完整链接与冷编译对照，默认关闭。

**[0.2 编辑后的语义会话](compiler/bootstrap/product/overlay/README.md)**　MS-068 支持会话内草稿、有限的位置迁移与关系复用。记录真实 Small 连续修复及失败，类型和所有权仍完整验证。

**[0.2 常驻编译器与 Agent 语义会话](compiler/bootstrap/product/session/README.md)**　MS-067 在单快照内跨请求复用声明与调用索引，实测批量 CLI、完整会话与精简回复。磁盘事实缓存继续默认关闭。

**[0.2 批量语义查询与缓存规模实验](compiler/bootstrap/product/scale/README.md)**　MS-066 支持单快照多位置查询和可选聚合存储。以树、共享调用图及编译器自身对照，事实缓存默认关闭，1.0.0 前继续迭代。

**[0.2 跨快照事实复用与 Agent 成本](compiler/bootstrap/product/snapshots/README.md)**　MS-065 增加只读事实的跨快照复用，保留每次发布重验。36 次 pi Small 实验分别记录通过率、Token、时间和磁盘。默认关闭，1.0.0 前继续调整。

**[0.2 语义事实与变换证明](compiler/bootstrap/product/certificates/README.md)**　MS-064 为提取、移动和追加参数增加独立验证。宿主可按授权和语义范围决定是否免复核，发布成功后可复用验证时的编译产物。1.0.0 前继续迭代。

**[0.2 Tenon 原生语义变换](compiler/bootstrap/product/transforms/README.md)**　MS-063 已将函数提取、跨模块移动和追加参数迁移到 Tenon。按绑定、类型、访问模式和调用图检查允许的函数体，当时三项均保留外部复核。

**[0.2 语义变换的行为保持检查](compiler/bootstrap/product/verified/README.md)**　MS-062 增加独立验证与精确授权。12 条 Small 历史样本配对回放中，9 次授权迁移复编一致，3 次暂缓。当时函数提取、移动与追加参数仍需复核，1.0.0 前继续迭代。

**[0.2 语义编辑与原子发布](compiler/bootstrap/product/intent/README.md)**　新增 `tenon refactor`。宿主绑定组完成 6/6 次真实参数迁移。保留未通过的意图协议与跨平台行为记录，1.0.0 前继续迭代。

**[0.2 按需语义查询与跨文件开发](compiler/bootstrap/product/cross/README.md)**　新增 `tenon query`。两项真实 API 迁移在隔离副本完成双平台自编译。保留首轮失败与独立补测，1.0.0 前继续试验。

**[0.2 编译器证据与分层复核](compiler/bootstrap/product/tiers/README.md)**　新增 `review --evidence`，记录候选试验与修改行。实验宿主按需求和证据完整度选择 Small、Plan 或转交，1.0.0 前继续迭代。

**[0.2 可信基线恢复与批次大小实测](compiler/bootstrap/product/adaptive/README.md)**　四项自举回归在可信 C 产物完全一致时免模型暂存。无基线时评估短响应和自适应复核，1.0.0 前继续迭代。

**[0.2 编译器编辑与 Agent 复核实测](compiler/bootstrap/product/review/README.md)**　新增 `review` 与 `stage`。四项一批将 12 次调用降到 3 次，一次超时影响 4 项。保留显式批准，1.0.0 前继续试验。

**[0.2 修复行为与三组成本实测](compiler/bootstrap/product/behavior/README.md)**　新增 E4/E7 拼写建议。36 次 Small 对照中，去掉代码围栏后三组均通过行为测试，结构化诊断组输出 token 最少。保留候选设计，1.0.0 前继续迭代。

**[0.2 稳定函数身份与修复建议](compiler/bootstrap/product/revision/README.md)**　支持变长编辑和移动后的函数复用。Agent 可请求经过完整 C 生成验证的局部建议，默认不改源码。1.0.0 前保留迭代空间。

**[0.2 函数级复用与 Agent 诊断](compiler/bootstrap/product/loop/README.md)**　自举编译器可先绑定再复用已验证函数，按依赖签名失效。新增带源码快照的诊断协议及六模块修复盲测。接口均为候选。

**[0.2 自举开发循环](compiler/bootstrap/product/LOOP.md)**　独立 CLI 支持 JSON 诊断、本地包离线锁和跨工作树两阶段缓存。用 pi Small 对照真实编译器源码修复。1.0.0 前继续迭代。

**[版本与设计策略](EVOLUTION.md)**　0.2.0 以编译器自举为目标。1.0.0 前不冻结任何功能或特性。

**[0.2 独立 CLI](compiler/bootstrap/product/RESULTS.md)**　支持多模块直接构建。macOS arm64 和 Linux x86_64（Docker 仿真）已分别验证二代、三代逐字节一致。[使用方式](compiler/bootstrap/product/README.md)

**[0.2.0 自举验证](compiler/bootstrap/emit/SELFHOST.md)**　Tenon 已能连续编译自身。在 macOS arm64 上，第二代与第三代的 C 代码和可执行文件均逐字节一致。当前自举子集可用已有 Tenon 或生成的 C 启动，完整 Rust 工具链仍用于产品功能和外部差分。

Tenon 是面向 AI Agent 与开发者的系统级编程语言及工具链项目。长期目标是在系统编程中提供可替代 Rust 的选择。当前工作集中在如何让一次公共接口修改保持安全、行为正确、成本可解释。

| 入口 | 读完可以判断什么 |
|---|---|
| [自举实验十九 · 原生代码生成](compiler/bootstrap/emit/README.md) | 独立生成 C、Clang 编译与种子行为对照 |
| [自举实验十八 · 视图范围与写入](compiler/bootstrap/ranges/README.md) | 切片别名、半开区间和写后读取 |
| [自举实验十七 · 分支与循环所有权](compiler/bootstrap/branches/README.md) | 互斥分支、提前返回和循环消费诊断 |
| [自举实验十六 · 访问模式](compiler/bootstrap/access/README.md) | 所有者、借用、隐式复制和移动后使用 |
| [自举实验十五 · 标量推导](compiler/bootstrap/scalars/README.md) | 十个模块的 4,021 个类型位置、跨文件签名和返回路径 |
| [自举实验十四 · 比较语法与诊断](compiler/bootstrap/comparison/README.md) | 对照三种编译器、六份历史答卷、六份新答卷和副作用顺序 |
| [自举实验十三 · 跨文件函数绑定](compiler/bootstrap/links/README.md) | 889 处调用的实际目标、文件重排与依赖快照变化 |
| [自举实验十二 · 局部名称绑定](compiler/bootstrap/bindings/README.md) | 核对 2,425 处引用的声明位置、作用域边界与 Small 比较语法失败 |
| [自举实验十一 · 语句块](compiler/bootstrap/blocks/README.md) | 对照整份源码的函数体、错误恢复与 Small 换行转义失败 |
| [自举实验十 · 函数体表达式](compiler/bootstrap/expr/README.md) | 对照后序节点、参数模式、下标和首个错误位置 |
| [自举实验九 · 定长存储](compiler/bootstrap/storage/README.md) | 显式申请索引工作区，核对资源释放和故障路径 |
| [跨文件迁移复验](compiler/bootstrap/migration/README.md) | 对照两种诊断与依赖上下文，用隐藏调用方验证 Small 修改 |
| [自举实验八 · Tenon 自行建表](compiler/bootstrap/tree/README.md) | 对比扫描和两种建表路径，检查循环写入与快照失效 |
| [自举实验七 · 扩展激活诊断](compiler/bootstrap/diagnostics/README.md) | 对照统一错误和五类具体原因，检查 Small 的首轮修复和误改 |
| [自举实验六 · 公开方法清单](compiler/bootstrap/exports/README.md) | 直接从依赖源码提取扩展方法并核对跨模块激活 |
| [自举实验五 · 导入名称索引](compiler/bootstrap/names/README.md) | 360 条配对样本对照重复扫描、建表与查询，核对首个错误位置 |
| [自举实验四 · 扩展方法激活](compiler/bootstrap/activation/README.md) | 核对 use 的来源、重复激活、跨模块同名和错误位置 |
| [自举实验三 · 模块头与导入](compiler/bootstrap/header/README.md) | 复验原生解析、重复与缺失诊断、Small 词元匹配和导入规模实测 |
| [自举实验一 · Tenon 词法器](compiler/bootstrap/README.md) | 对照 Rust 种子的词元、字节跨度和 Unicode 行列，复核 Small 的真实失败样本 |
| [原生 while 与 Small](compiler/loops/README.md) · [六语言动态扫描](compiler/loops/bench/README.md) | 核对循环回边、逐轮清理、反例修复，以及默认和优化后端的实际运行成本 |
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
| [规范评审与验收 ADR-056](architecture/types/spec-review.md) | 实现覆盖、两轮 Small 验收与迭代评审 |
| [设计哲学与非目标](architecture/README.md) | 安全、性能与 Agent 成本冲突时怎样选择 |
| [技术宪法提案 ADR-041](architecture/constitution.md) | 哪些约束跨实现成立，哪些选择仍可撤回 |
| [离线回放与阶段二入口](architecture/replay/README.md) | 哪些证据可以复用，哪些需要重验 |
| [值语义与局部访问候选](architecture/core/README.md) | 复制、转移、视图与清理在什么条件下合法 |
| [稳定读取与分配成本对照](architecture/core/comparison.md) | 哪些能力已有工具可以覆盖，何时需要新增语言规则 |
| [首份 Tenon 源文件](architecture/syntax/examples/typed.ten) | 如何声明缺失、失败、独占访问与返回视图 |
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

Phase 3C 已支持字节切片、原地写入、显式移交、分支清理和单模块可选标量查询与错误传播。阶段二 G 的参考前端仍可在本目录运行 `bun check.ts architecture/program/linking/*.ten`。参考入口覆盖的语言特性仍多于原生编译器。Tenon 可独立使用是设计目标。x-artisan 可执行任务，x-sage 可索引证据，x-scribe 可保留版本历史，这些服务不参与程序有效性的裁决。
