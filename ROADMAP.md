# Tenon 编译器设计与交付计划

**[Tenon 0.2.0 发行包与复验](compiler/release/0.2.0/README.md)** · [变更、升级步骤与已知边界](CHANGELOG.md) · macOS arm64 / Linux x86_64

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

**2026-12-22 决策**　[迭代规则及自举验收](EVOLUTION.md)取代下方历史记录中的早期冻结安排。1.0.0 前所有功能与特性都可调整。按合理性、AI 时代的必要性和稀缺性决定取舍，研发投入不设上限。

2026-12-20 · PROD-034 · US-646 / TASK-1935 · 路线图提案 · [语言规范](SPEC.md) · [架构原则](architecture/constitution.md) · [最新原型](architecture/types/linking.md)

**Phase 3A 已交付[独立检查器](compiler/README.md)。Phase 3B 已跑通[第一个原生程序](compiler/native/README.md)，Phase 3D 检验 Tenon 最有辨识度的所有权和跨模块能力。** 先用一个极小程序验证从源码到机器码的整条路径。每扩展一种语言能力，同步补语义、诊断、代码生成和反例。

## 起点与结束条件

- Phase 1 已留下[七组调研](research/README.md)。Phase 2 已有 draft.3、[文法](grammar.ebnf)、Bun 参考检查器、解释器、正反例和 pi Small 回放。当前 153 项程序测试、3,415 次断言。按模块链接的三模块样例可解释运行，这是阶段二结束时的基线。M2 已有原生编译器，仍未承诺稳定 ABI 或可安装发行版。
- 以上证据足够启动 M1。冻结整个语言、完成全部语法研究、确定自举方案均不阻塞开工。将剩余的函数级语义统一放进编译器，参考实现留作差分对照。遇到冲突先按规范裁决，规范未定义的行为先写决策和反例。
- v0.1 的产品目标是让开发者和 Agent 能离线检查、编译、测试、修改并跨工作树复用一个真实命令行项目。v1.0 评估能否长期维护系统项目。单个示例或基准领先不足以证明可全面替代 Rust。

## 里程碑与关键依赖

x-cart 活动 UA-095。原 M1–M10 对应 MS-041–MS-050，新增 M9.1、M9.2 对应 MS-051、MS-052，M1–M7 已完成阶段验收，M8 正在实施。表中是验收目标，状态以看板为准。各节点交付可复跑的输入、命令、输出和限制清单。

| 节点与故事 | 依赖 | 用户可观察的完成条件 |
|---|---|---|
| M1 · 3A · US-647 | 2G | 单文件标量程序通过正式 check，导出带类型函数。未知名称、越界字面量有源码位置。无后端也能检查 |
| M2 · 3B · US-648 | M1 | build 生成宿主可执行文件，脱离 Bun 运行。修改常量改变退出码。失败不会发布旧结果 |
| M3 · 3C · US-649 | M2 | 原生程序支持分支、提前退出、Bytes、视图、Option、Result。悬空借用静态拒绝。逐路径比对清理与分配 |
| M4 · 3D · US-650 | M3 | 三模块原生程序返回 102、37、91。移动辅助函数到调用模块仍通过。扩大来源、增加枚举成员、引入扩展歧义能定位受影响点 |
| M5 · 4A · US-651 | M4 | Agent 可离线查询绑定、预览接口修改、验证修复和有限契约。旧快照修复被拒绝。未知结论保留原因 |
| M6 · 4B · US-652 | M4 | 四工作树可并发构建同一锁定项目。共享对象按内容去重，输出隔离。增量和干净构建行为一致，可离线重建 |
| M7 · 4C · US-653 · v0.1 alpha | M5、M6 | 最小标准库支撑文件扫描 CLI，独立机器能安装、构建、测试和运行。错误输入有诊断，所有出口无资源泄漏 |
| M8 · 5A · US-654 · v0.1 beta | M7 | 第二目标复验，公布对照数据和设计迭代记录。每项纳入核心的规则有正反例及迁移说明 |
| M9 · 5B · US-655 · v0.1 | M8 | 说明当版行为、支持矩阵和迁移路径。可验证下载、安装、升级和回退。无已知发布阻断缺陷 |
| M9.1 · US-664 · 0.2.0 | M9 | [编译器自举](EVOLUTION.md)，脱离 Rust 种子连续编译自身两次，验证行为、诊断及工具依赖 |
| M9.2 · US-665 · 0.2 产品化 | M9.1 | [独立 CLI 与双平台复验](compiler/bootstrap/product/RESULTS.md)，跨前端验证六比较符候选、构建真实项目、复核 Linux 代际一致性 |
| M10 · 6 · US-656 · 1.0.0 评审 | M9.1 及后续版本 | 至少两个独立项目跨两个版本完成迁移。验证弃用、兼容、安全响应、性能回归和长期维护责任后决定是否发布 |

M1 → M2 → M3 → M4 是近期关键路径。M5 与 M6 可并行，共享快照和公开摘要格式。M7 汇合后进入试用期。文法补全、诊断、模糊测试和性能采样贯穿各阶段。阶段退出时复核下一阶段范围，再把远期故事细化为研发任务。

## M3 资源安全进度

- TASK-1946、TASK-1947 覆盖[单函数只读切片](compiler/views/README.md)、原生边界保护和跨语言成本。
- TASK-1948 已验证[单函数原地写入、读写区间冲突与所有权移交](compiler/edit/README.md)。可重入调用前须替换大缓冲区的全局可写存储。
- TASK-1949 已验证[分支、提前退出和逆序清理](compiler/flow/README.md)。原生跟踪可观察各路径的清理责任。
- TASK-1950 已核对[可选标量与 Result 三条原生出口](compiler/result/README.md)，覆盖同模块无参调用、惰性回退和传播清理。
- 当前验收采用静态和栈上字节存储。[US-658 资源安全验证](architecture/program/safety/README.md)覆盖循环回边、重复观察与清理自身失败。[US-661 原生标量循环](compiler/loops/README.md)已支持嵌套、提前返回和逐轮清理，含[六语言动态扫描](compiler/loops/bench/README.md)。循环入口存在同根视图时仍保守拒绝跨轮编辑。可失败清理由 US-662 追踪。

## M4 近期任务

US-650 · MS-044 · 以[三模块参考样例](architecture/types/linking.md)对照原生执行。

| 任务 | 验收重点 |
|---|---|
| [TASK-1951](compiler/modules/README.md) | 多文件快照、导入与声明身份，验证重命名、文件顺序、私有声明和歧义 |
| [TASK-1952](compiler/calls/README.md) | 跨函数参数、可写资源存储隔离及 read、edit、take 调用 |
| [TASK-1953](compiler/records/README.md) | 视图记录、解构、逐字段来源与跨模块返回 |
| [TASK-1954](compiler/patterns/README.md) | Option、Result 匹配、判空与枚举穷尽检查 |
| [TASK-1955](compiler/methods/README.md) | 静态方法、扩展、协议、泛型与冲突诊断 |
| [TASK-1956](compiler/integration/README.md) | 三模块按六种文件顺序返回 102、37、91，四组清理与参考一致；模块内移动和合并结果不变；三份 Small 答卷回放通过；七条构建路径完成 20 轮采样 |

## M5 阶段验收

US-651 · MS-045 · 以[查询命令](compiler/query/README.md)列出现有绑定。

| 任务 | 验收重点 |
|---|---|
 | [TASK-1958](compiler/query/README.md) | `tenon query FILE... [--format json]` 复用 check 快照与诊断，列出 HIR 中全部 `Op::Bind`；六种文件顺序输出相同；检查失败不返回 ok |
 | [TASK-1964](compiler/preview/README.md) | `tenon preview FILE... --change CHANGE.json [--format json]` 只在内存副本应用三类变更，不修改调用方文件；返回原快照、副本快照与副本检查影响；无法应用时退出码 2 并给出 `unknown` 原因 |
 | [TASK-1965](compiler/apply/README.md) | `tenon apply FIX.json FILE... --out DIR [--format json]` 复用预览的变更解析；过期快照退出码 1 并报 `stale_snapshot`，不创建 `DIR`；快照相符时仅在 `DIR` 写出副本，检查诊断与同参数预览一致；`DIR` 已存在退出码 3 |
 | [TASK-1966](compiler/prove/README.md) | `tenon prove FILE... [--format json]` 只读复用 check 快照与诊断，按固定规则 `byte_index` 判定 HIR 中每个 `Op::Byte`：常量下标字面量基址给 `verified` 或 `counterexample`，非常量下标给 `unknown`/`not_constant`，其他基址给 `unknown`/`unknown_length`，无站点退出码 2；任一反例退出码 1 且优先于未知；越界常量仍通过 `check` |
 | [TASK-1967](compiler/agent/README.md) | 三份 Small 回放保留原始答卷；样本数 3，实际通过 0 份；`replay.ts` 只重放 `raw.jsonl`，不调用模型 |
 | [TASK-1968](compiler/agent/README.md) | `compiler/verify.sh` 接入 `agent/data.sha256` 摘要校验与 `agent/replay.ts` 离线记分差分；Small 样本 3，通过 0 |

## M6 已完成阶段验收

US-652 · MS-046 · 以[内容寻址存储](compiler/store/README.md)开始实施。

| 任务 | 验收重点 |
|---|---|
| [TASK-1969](compiler/store/README.md) | `tenon store build --store DIR FILE... --entry MODULE.FUNCTION --out OUT` 复用现有构建，按产物字节 SHA-256 存入 `DIR/objects/sha256/<hex>`，`OUT` 为指向该对象的硬链接；同内容两次构建到不同 `OUT` 共享 inode，存储目录只有一个对象；`OUT` 已存在退出码 3；改常量后对象键改变；不带 `store` 的 `tenon build -o` 不变 |
| [TASK-1970](compiler/store/README.md) | `tenon store lock --store DIR --lock LOCK FILE... --entry MODULE.FUNCTION --out OUT` 完成一次 `store build` 后以原子方式写锁，锁含 `snapshot`、`entry`、`object` 与逐文件 `snapshot`；`LOCK` 已存在退出码 3 且不覆盖、不新增对象；`tenon store rebuild --store DIR --lock LOCK --out OUT` 重新计算文件快照，任一文件缺失或改变退出码 1 且 `status` 为 `stale_lock`，快照一致但对象缺失退出码 1 且 `status` 为 `missing_object`，二者均不创建 `OUT`、不新增对象；快照和对象齐全时仅硬链接对象到 `OUT`，空 `PATH` 下仍退出码 0，不调用 clang、不联网、不重跑代码生成；`OUT` 已存在退出码 3 |
| [TASK-1971](compiler/store/README.md) | `tenon store fanout --store DIR --lock LOCK --out A --out B --out C --out D` 要求四个互不相同的输出；先按 `rebuild` 规则核对锁与对象，锁过期或对象缺失时不创建任何输出；任一输出已存在退出码 3 且四个输出保持原样、不新增对象；四个都可用时依次硬链接，中途失败删除本次已创建链接并保留对象库原对象、退出码非 0；成功时四个输出与对象同一 inode，JSON 含 `snapshot`、`object` 与 `outs`。并发发布不覆盖已有对象；四个进程同时 `store build` 到不同输出后对象数为 1、四输出同 inode 且运行退出码 42，其中一个输出事先存在时仅该进程失败，其余三条仍发布 |
| [TASK-1972](compiler/store/README.md) | `tenon store update --store DIR --lock LOCK --out OUT`：锁内文件快照都未变时行为同 `rebuild`，不调用 clang、不新增对象；至少一个源文件变化时做一次完整 `store build`，写出新的硬链接并把锁改写成新快照与新对象键，旧对象留在库里；变与不变两种结果都与空对象库对同一批源文件做的全量 `store build` 在对象键、快照和运行退出码上一致；源文件不再变化时再次 `update` 不增加对象数；`OUT` 已存在退出码 3，不改锁、不新增对象；本片不回收旧对象 |
| [TASK-1973](compiler/store/README.md) | `tenon store gc --store DIR --lock LOCK`：锁无法解析或锁指向的对象不存在时退出码 1、`status` 为 `missing_object` 且不删除任何文件；否则删除 `DIR/objects/sha256` 下名字为 64 位十六进制且不等于锁对象的普通文件，目录（含 `.tenon-store-*` 临时目录）一律保留，成功 JSON 含 `object` 与 `removed` 对象键数组；回收后空 `PATH` 的 `rebuild` 仍得到同一对象、同一退出码 |
| [TASK-1974](compiler/store/README.md) | M6.6 接入验收：`compiler/verify.sh` 通过既有 `cargo test` 覆盖上述存储测试，并跑一次完整验收；不重跑性能基准，不把 US-652 或 MS-046 标为完成 |

已取证：`demo.ten` 的 `demo.start` 连续两次构建字节相同（sha256 `2d092806293d31896cd9228da900159f33464efde63c38381d4ce35df56c3878`），运行退出码 42。锁文件写与离线重建已由 `compiler/tests/store.rs` 覆盖：重建输出与对象 inode 相同且运行退出码 42，空 `PATH` 重建退出码 0，改常量返回 `stale_lock`、删对象返回 `missing_object`、既有输出与既有锁均拒绝覆盖。四工作树并发发布已由 `store fanout` 与并发 `store build` 测试覆盖：对象发布改用不可覆盖的硬链接，四个输出共享对象 inode，中途失败回滚本批链接，独立进程失败不回滚其他进程。回收旧对象已由 `store gc` 覆盖：只删未被锁引用的 64 位十六进制普通文件，保留锁对象与临时目录，锁缺失对象时退出码 1 不删文件，回收后空 `PATH` 重建对象与退出码不变，重建与回收并发后锁对象仍在。本片不包含增量对比；US-652 与 MS-046 未完成。

## M7 已完成阶段验收

US-653、MS-047 已由本机验收关闭。本片任务如下：

| 任务 | 验收重点 |
|---|---|
| [TASK-1975](compiler/stdio/README.md) | 实验性 `stdout`/`stderr` 内建：各接受一个 `read Bytes`，原样写各自通道且不附加换行，返回值仍为程序退出码；用户同名函数优先；写入失败非零结束；本片不读文件、不接收命令行参数，也还没有进入 SPEC |
| [TASK-1976](compiler/stdio/README.md) | 实验性 `arg(index)` 内建：`index` 为 `U64`，`arg(0)` 是程序名之后的第一个参数且不含可执行文件路径；结果为 `Bytes`，长度为参数字节数且不含结尾 NUL；下标越界或缺少参数时向标准错误写入 `missing argument`、进程以 2 结束，不写标准输出也不返回空字节串；用户定义同名函数时使用用户函数；空参数仍为有效参数；本片不读文件、未进入 SPEC |
| [TASK-1977](compiler/stdio/README.md) | 实验性 `read(path)` 内建：`path` 为 `read Bytes`，结果为 `Bytes`，普通文件返回全部字节、空文件长度为 0，读取后关闭句柄；路径不存在向标准错误写入 `missing file` 并以 3 结束；打开失败但不是不存在、路径为目录或读取中途失败时关闭句柄后向标准错误写入 `unreadable file` 并以 4 结束；用户定义同名函数时使用用户函数；无权限、截断与提前退出的完整矩阵尚未覆盖，未进入 SPEC |
| [TASK-1978](compiler/stdio/README.md) | 实验性 `read(path)` 的无权限、截断和提前退出：无权限打开失败写入 `unreadable file` 并以 4 结束；常规文件读到结尾时少于 `fstat` 长度先释放缓冲区并关闭句柄，再写入 `truncated file` 并以 5 结束、标准输出为空；再次读取同一路径得到相同字节；提前 `return` 不留下未关闭的句柄；本片仍未进入 SPEC |
| [TASK-1979](compiler/stdio/README.md) | M7.5 写出可独立执行的构建说明：新增 `compiler/stdio/scan.ten`，在 `compiler/stdio/README.md` 的「本机构建并运行」用已安装 Rust 与系统 clang 并带 `--offline --locked` 记录本机逐字命令与五种输入期望，注明只在本机执行且未进入 SPEC、US-653 与 MS-047 未完成；截断仅指向已有测试；`compiler/README.md` 指向该节，不改 M1 测量数字 |
| [TASK-1980](compiler/stdio/README.md) | M7.6 接入验收并记录标准库限制：`compiler/verify.sh` 在 Darwin arm64 上复跑扫描程序五行并与 `stdio/scan-expect.txt` 比对，非 Darwin arm64 写一行跳过；文档记录实验能力、未入 SPEC、仅本机、无第二台机器与固定诊断字符串；不改 SPEC，不把 M7 或相关故事标为完成 |

## M8 正在实施

US-654 · MS-048 尚未完成。当前只列入本片：

| 任务 | 验收重点 |
|---|---|
| [TASK-1981](compiler/README.md#beta-缺口) | M8.1 记录 beta 缺口：更新路线图状态与 M8 待办，在编译器说明中记录标准库本机取证范围与规范冻结状态；不冻结语言，不补正反例 |
| [TASK-1982](compiler/README.md#beta-缺口) | M8.2 指向已有对照：在 beta 缺口链接六语言基准、M1 实测与四份 Small 原始记录；不复抄毫秒、字节或通过率，本片不重测 |
| [TASK-1983](architecture/types/spec-review.md#已有正反例清点) | M8.3 清点 S01–S12 已有正反例：在规范评审文档末尾列出各条款已有正反例路径，缺失项写「没有找到」，不改 SPEC、grammar.ebnf 或 `.pi/skills`；不新增示例，不把清点写成冻结完成 |
| [TASK-1984](architecture/types/spec-review.md#冻结条件对照) | M8.4 对照四条冻结条件：改正 S10 正例文件为 SPEC.md，在清点节后列出四条条件对照且四行均为「尚未满足」；不改 SPEC 正文、grammar.ebnf 或 `.pi/skills`，不宣布冻结，不把 US-654 或 MS-048 标成完成 |
| [TASK-1985](compiler/README.md#beta-缺口) | M8.5 只记录已连接机器的系统：四台各一次 `uname -sm` 与第一台 Linux x86_64 的 `rustc`、`cargo`、`clang --version` 原样输出；非回放，没有在那些机器上运行 Tenon 测试；Linux x86_64 回放没有执行 |
| [TASK-1986](compiler/README.md#beta-缺口) | M8.6 只查找已有 clang：对 dp20pro、5090、tpx201 各跑 `rustc -V`、`cargo -V`、`clang --version`，对 x99 跑登录 shell 的 `command -v clang; clang --version`，原样记录退出码与输出；不安装软件，不构建或运行 Tenon，Linux x86_64 回放没有执行 |
| [TASK-1987](compiler/README.md#beta-缺口) | M8.7 在 dp20pro 离线构建扫描程序：只打包指定源码到 `/tmp/tenon-m87`，`cargo build --offline --locked` 退出 0；生成的 `tenon` 构建 `stdio/scan.ten` 报 `expected macOS arm64` 退出 4，未生成 `scan`，五次运行未执行；不改 SPEC、grammar.ebnf 或 `.pi/skills` |
| [TASK-1988](compiler/README.md#beta-缺口) | M8.8 让 Linux x86_64 宿主构建扫描程序：先在 dp20pro 核对 `struct stat` 三数（24、48、不超过 144 才续），`Toolchain::detect` 接受 Linux x86_64 且无 SDK 不传 `-isysroot`，Linux IR 用 `__errno_location` 与偏移 24/48，macOS 检测与 IR 不变；在 `/tmp/tenon-m87` 离线构建并跑五次扫描，原样记录输出；不是 `verify.sh` |
| [TASK-1989](compiler/README.md#beta-缺口) | M8.9 在 dp20pro 的 `/tmp/tenon-m87/compiler` 只跑 `cargo test --offline --locked --lib`，记录实际 `test result` 行（8 通过）；不是 `verify.sh`，不是完整回放，未改代码、未跑集成测试 |
| [TASK-1990](compiler/README.md#beta-缺口) | M8.10 在 dp20pro 的 `/tmp/tenon-m87/compiler` 跑 `cargo test --offline --locked --tests`，记录各 `test result` 行：`tests/stdio.rs` 运行 16 条、15 通过、1 失败（`read_truncated_file_reports_truncated_file`，`clang -dynamiclib` 在 Linux x86_64 报 `undefined reference to main`），其余测试二进制通过，退出码 101；删除 `tests/stdio.rs` 既有平台门控一行，未改测试逻辑或期望；不是 `verify.sh`，不是完整回放 |
| [TASK-1991](compiler/README.md#beta-缺口) | M8.11 截断测试零读取库跨平台：macOS 仍用 `__DATA,__interpose`/`clang -dynamiclib`/`DYLD_INSERT_LIBRARIES`，Linux 用同名 `read` 返回 0、`clang -shared -fPIC` 与 `LD_PRELOAD`，断言不变（标准输出空、`truncated file`、退出码 5）；本机 macOS 与 dp20pro 的 `cargo test --offline --locked --test stdio` 均为 `16 passed`；不是 `verify.sh`，不是完整回放 |
| [TASK-1992](compiler/README.md#beta-缺口) | M8.12 在 dp20pro 的 `/tmp/tenon-m87/compiler` 重跑 `cargo test --offline --locked --tests`，退出码 0，各 `test result` 行全部通过（`tests/native.rs` 0 条、`tests/store.rs` 1 条跳过桩）；同步 `compiler` 排除 `target` 并保留远程 `target`；不是 `verify.sh`，不是完整回放，US-654 与 MS-048 未完成 |
| [TASK-1993](compiler/README.md#beta-缺口) | M8.13 在 dp20pro 的 `/tmp/tenon-m87/compiler` 只跑 `bash /tmp/tenon-m87/compiler/verify.sh`，退出码 101，停在 `cargo clippy --offline --locked --all-targets -- -D warnings`（`src/native.rs:837:9` 未使用导入 `super::*`），Darwin arm64 段落未执行到、不记为通过；同步 `compiler` 排除 `target` 并保留远程 `target`；不是完整回放，US-654 与 MS-048 未完成 |
| [TASK-1994](compiler/README.md#beta-缺口) | M8.14 给四处测试导入加 macOS arm64 cfg：`src/native.rs` 的 `use super::*;`、`tests/modules.rs` 的 `native`、`tests/patterns.rs` 的 `mir` 与 `native`、`tests/methods.rs` 的 `const SCALE`；本机 clippy 退出码 0；同步 `compiler` 排除 `target` 并保留远程 `target` 后在 dp20pro 只跑一次 `verify.sh`，退出码 1，停在 `cargo fmt --check`（`tests/modules.rs` 导入排序）；Darwin arm64 段落未执行到、不记为通过；不是完整回放，US-654 与 MS-048 未完成 |
| [TASK-1995](compiler/README.md#beta-缺口) | M8.15 本机只跑 `cargo fmt --manifest-path compiler/Cargo.toml`，仅重排 `tests/modules.rs` 一处导入（`#[cfg]` 的 `use tenon::native;` 排到 `use tenon::{Snapshot, check_files, mir};` 前）；本机 `cargo fmt --check` 与 `cargo clippy --offline --locked --all-targets -- -D warnings` 退出码均 0；同步 `compiler` 排除 `target` 并保留远程 `target` 后在 dp20pro 只跑一次 `verify.sh`，退出码 1，停在 `bun baseline/compare.ts`（`Cannot find module '../../architecture/program/frontend/check'`）；Darwin arm64 段落未执行到、不记为通过；不是完整回放，US-654 与 MS-048 未完成 |
| [TASK-1996](compiler/README.md#beta-缺口) | M8.16 同步 `architecture/`、`SPEC.md`、`grammar.ebnf`、`.pi/skills/tenon/SKILL.md` 到 dp20pro 的 `/tmp/tenon-m87`（与 `compiler/` 并列），`compiler/` 排除 `target` 并保留远程 `target`；只跑一次 `verify.sh`，退出码 127，停在 `shasum -a 256 -c baseline/small.sha256`（`shasum: command not found`，`verify.sh:11`），此前 `cargo fmt --check`、`clippy`、`test`、`build` 与 `bun baseline/compare.ts` 均已通过；Darwin arm64 段落未执行到、不记为通过；不是完整回放，US-654 与 MS-048 未完成 |
| [TASK-1997](compiler/README.md#beta-缺口) | M8.17 确认默认非登录 `PATH` 仍找不到 `shasum`，`/usr/bin/core_perl/shasum` 存在且可执行、通过 `baseline/small.sha256`；只跑一次 `PATH="/usr/bin/core_perl:$PATH" bash /tmp/tenon-m87/compiler/verify.sh`（仅该进程加路径），退出码 0，无停住命令；标准错误打印 `M2 native replay requires macOS arm64; skipped`、`{"passed":0,"total":3}`、`stdio scan rerun requires Darwin arm64; skipped`；Darwin arm64 段落未执行到、不记为通过；未安装、未做符号链接、未改 `verify.sh`、基线、`SPEC.md`、`grammar.ebnf`、`.pi/skills`；不是完整回放，US-654 与 MS-048 未完成 |

| [TASK-1998](compiler/README.md#beta-缺口) | M8.18 在 `compiler/verify.sh` 与 `compiler/result/wide/run.sh` 加入同一 `checksum`（有 `shasum` 用 `shasum -a 256`，否则 `sha256sum`）；`verify.sh` 13 处与 `run.sh` 无参数分支改用它，`--measure` 分支未动，未改 `.sha256`；本机 `bash compiler/verify.sh` 退出码 0；同步 `compiler` 排除 `target` 并保留远程 `target`，确认默认非登录 `PATH` 下 `command -v shasum` 无输出后只跑一次 `bash /tmp/tenon-m87/compiler/verify.sh`，退出码 0，无停住命令，标准错误打印 `M2 native replay requires macOS arm64; skipped` 与 `stdio scan rerun requires Darwin arm64; skipped`；Darwin 段落未执行到、不记为通过；扫描五行与 Darwin replay 未执行，不是完整回放，US-654 与 MS-048 未完成 |

| [TASK-1999](compiler/README.md#beta-缺口) | M8.19 去掉 `compiler/verify.sh` 末尾扫描五行的 Darwin arm64 判断与 `stdio scan rerun requires Darwin arm64; skipped` 跳过行，保留 `id -u` 为 0 只比对前四行；未动 `M2 native replay` 与 `views`、`edit`、`flow`、`result`、`modules`、`calls`、`records`、`patterns`、`methods`、`integration` 的 Darwin 判断，未改 `stdio/scan-expect.txt`；本机 `bash compiler/verify.sh` 退出码 0；同步 `compiler` 排除 `target` 并保留远程 `target`，确认默认非登录 `PATH` 下 `command -v shasum` 无输出后只跑一次 `bash /tmp/tenon-m87/compiler/verify.sh`，退出码 0，无停住命令，标准错误只打印 `M2 native replay requires macOS arm64; skipped`，不再打印扫描跳过，并打印 `{"passed":0,"total":3}`；扫描五行已在 Linux 上比对，M2 与其余 Darwin replay 未执行，不记为通过，不是完整回放，US-654 与 MS-048 未完成 |
| [TASK-2000](compiler/README.md#beta-缺口) | M8.20 在 dp20pro 的 `/tmp/tenon-m87/compiler` 用非登录 `ssh ... bash -s` 只运行一次 `sha256sum -c native/small.sha256` 与 `bun native/replay.ts target/debug/tenon | diff -u native/score.jsonl -`（`cd` 置于 bash 脚本内），退出码 0，标准输出仅 `native/small.jsonl: OK`，diff 为空；未改 score.jsonl、small.sha256，未去掉 Darwin 门，未跑 `verify.sh`；只是脚本外探测，不是完整回放，US-654 与 MS-048 未完成 |
| [TASK-2001](compiler/README.md#beta-缺口) | M8.21 只去掉 `compiler/verify.sh` 中 M2 native replay 的 Darwin arm64 判断与 `M2 native replay requires macOS arm64; skipped` 跳过行，让 `checksum -c native/small.sha256` 与 `bun native/replay.ts "$cli" | diff -u native/score.jsonl -` 在所有平台执行；未动 `views`、`edit`、`flow`、`result`、`modules`、`calls`、`records`、`patterns`、`methods`、`integration` 的 Darwin 判断与扫描五行，未改 `score.jsonl`、`small.sha256`；本机 `bash compiler/verify.sh` 退出码 0；同步 `compiler` 排除 `target` 并保留远程 `target`，确认默认非登录 `PATH` 下 `command -v shasum` 无输出后只跑一次 `bash /tmp/tenon-m87/compiler/verify.sh`，退出码 0，无停住命令，标准错误不再打印 M2 跳过行，仍打印 `{"passed":0,"total":3}`；M2 两条命令已在 Linux `verify.sh` 中执行并通过，其余 Darwin replay 仍未执行、不记为通过；不是完整回放，US-654 与 MS-048 未完成 |

| [TASK-2002](compiler/README.md#beta-缺口) | M8.22 在 dp20pro 的 `/tmp/tenon-m87/compiler` 用非登录 `ssh ... bash -s` 只运行一次 `bun views/replay.ts target/debug/tenon | diff -u views/score.jsonl -`（`cd` 置于 bash 脚本内），退出码 0，diff 为空；未改 `views/score.jsonl`、`small.jsonl`、`small.sha256`、`verify.sh`，未去掉 Darwin 判断，未跑 `verify.sh`；只是脚本外探测，不是完整回放，`edit`、`flow`、`result`、`modules`、`calls`、`records`、`patterns`、`methods`、`integration` 仍未执行，US-654 与 MS-048 未完成 |


| [TASK-2003](compiler/README.md#beta-缺口) | M8.23 只去掉 `compiler/verify.sh` 中 `views/replay.ts` 外的 Darwin 判断，让 `bun views/replay.ts "$cli" | diff -u views/score.jsonl -` 在所有平台执行；未动 `edit`、`flow`、`result`、`modules`、`calls`、`records`、`patterns`、`methods`、`integration` 的 Darwin 判断与 M2、扫描五行，未改 `views/score.jsonl`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`；本机 `bash compiler/verify.sh` 退出码 0；同步 `compiler` 排除 `target` 并保留远程 `target`，确认默认非登录 `PATH` 下 `command -v shasum` 无输出后只跑一次 `bash /tmp/tenon-m87/compiler/verify.sh`，退出码 0；views 已在 Linux `verify.sh` 中执行并通过，其余 Darwin replay 仍未执行、不记为通过；不是完整回放，US-654 与 MS-048 未完成 |
| [TASK-2004](compiler/README.md#beta-缺口) | M8.24 在 dp20pro 的 `/tmp/tenon-m87/compiler` 用非登录 `ssh ... bash -s` 只运行一次 `bun edit/replay.ts target/debug/tenon | diff -u edit/score.jsonl -`（`cd` 置于 bash 脚本内），退出码 0，diff 为空；未改 `edit/score.jsonl`、`compiler/verify.sh`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`，未去掉 Darwin 判断，未跑 `verify.sh`；只是脚本外探测，不是完整回放，`edit` 仍未进入 Linux 的 `verify.sh`，`flow`、`result`、`modules`、`calls`、`records`、`patterns`、`methods`、`integration` 仍未执行，US-654 与 MS-048 未完成 |
| [TASK-2005](compiler/README.md#beta-缺口) | M8.25 只去掉 `compiler/verify.sh` 中 `edit/replay.ts` 外的 Darwin 判断，让 `bun edit/replay.ts "$cli" | diff -u edit/score.jsonl -` 在所有平台执行；未动 `flow`、`result`、`modules`、`calls`、`records`、`patterns`、`methods`、`integration` 的 Darwin 判断与 M2、views、扫描五行，未改 `edit/score.jsonl`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`；本机 `bash compiler/verify.sh` 退出码 0；同步 `compiler` 排除 `target` 并保留远程 `target`，确认默认非登录 `PATH` 下 `command -v shasum` 无输出后只跑一次 `bash /tmp/tenon-m87/compiler/verify.sh`，退出码 0，无跳过行；edit 已进入 Linux 的 `verify.sh`，其余 Darwin replay 仍未执行、不记为通过；不是完整回放，US-654 与 MS-048 未完成 |
| [TASK-2006](compiler/README.md#beta-缺口) | M8.26 在 dp20pro 的 `/tmp/tenon-m87/compiler` 用非登录 `ssh ... bash -s` 只运行一次 `bun flow/replay.ts target/debug/tenon | diff -u flow/score.jsonl -`（`cd` 置于 bash 脚本内），退出码 0，diff 为空；未改 `flow/score.jsonl`、`compiler/verify.sh`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`，未去掉 Darwin 判断，未跑 `verify.sh`；只是脚本外探测，不是完整回放，`flow` 仍未进入 Linux 的 `verify.sh`，`result`、`modules`、`calls`、`records`、`patterns`、`methods`、`integration` 仍未执行，US-654 与 MS-048 未完成 |
| [TASK-2007](compiler/README.md#beta-缺口) | M8.27 只去掉 `compiler/verify.sh` 中 `flow/replay.ts` 外的 Darwin 判断，让 `bun flow/replay.ts "$cli" | diff -u flow/score.jsonl -` 在所有平台执行；未动 `result`、`modules`、`calls`、`records`、`patterns`、`methods`、`integration` 的 Darwin 判断与 M2、views、edit、扫描五行，未改 `flow/score.jsonl`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`；本机 `bash compiler/verify.sh` 退出码 0；同步 `compiler` 排除 `target` 并保留远程 `target`，确认默认非登录 `PATH` 下 `command -v shasum` 无输出后只跑一次 `bash /tmp/tenon-m87/compiler/verify.sh`，退出码 0，无跳过行；flow 已进入 Linux 的 `verify.sh`，其余 Darwin replay 仍未执行、不记为通过；不是完整回放，US-654 与 MS-048 未完成 |
| [TASK-2008](compiler/README.md#beta-缺口) | M8.28 在 dp20pro 的 `/tmp/tenon-m87/compiler` 用非登录 `ssh ... bash -s` 只运行一次 `bun result/replay.ts target/debug/tenon | diff -u result/score.jsonl -`（`cd` 置于 bash 脚本内，未另给 jsonl 参数），退出码 0，diff 为空；未改 `result/score.jsonl`、`result/small.jsonl`、`result/repairs.jsonl`、`compiler/verify.sh`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`，未去掉 Darwin 判断，未跑 `verify.sh`；只是脚本外探测，不是完整回放，`result` 仍未进入 Linux 的 `verify.sh`，`modules`、`calls`、`records`、`patterns`、`methods`、`integration` 仍未执行，US-654 与 MS-048 未完成 |
| [TASK-2009](compiler/README.md#beta-缺口) | M8.29 只去掉 `compiler/verify.sh` 中 `result/replay.ts` 外的 Darwin 判断，让 `bun result/replay.ts "$cli" | diff -u result/score.jsonl -` 在所有平台执行（未另给 jsonl 参数）；`modules`、`calls`、`records`、`patterns`、`methods`、`integration` 的 Darwin 判断、M2、views、edit、flow、扫描五行与 `checksum` 函数未动，未改 `result/score.jsonl`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`；本机 `bash compiler/verify.sh` 退出码 0（rc=0）；同步 `compiler` 排除 `target` 并保留远程 `target`，确认默认非登录 `PATH` 下 `command -v shasum` 无输出（rc=1）后只跑一次 `bash /tmp/tenon-m87/compiler/verify.sh`，退出码 0（rc=0），无跳过行，仍打印 `{"passed":0,"total":3}`；result 已进入 Linux 的 `verify.sh`，其余 Darwin replay 仍未执行、不记为通过；不是完整回放，US-654 与 MS-048 未完成 |
| [TASK-2010](compiler/README.md#beta-缺口) | M8.30 在 dp20pro 的 `/tmp/tenon-m87/compiler` 用非登录 `ssh ... bash -s` 只运行一次 `bun modules/replay.ts target/debug/tenon | diff -u modules/score.jsonl -`（`cd` 置于 bash 脚本内，未另给 jsonl 参数），退出码 0，diff 为空；未改 `modules/score.jsonl`、`compiler/verify.sh`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`，未去掉 Darwin 判断，未跑 `verify.sh`；只是脚本外探测，不是完整回放，`modules` 仍被 `verify.sh` 的 Darwin 判断跳过，`calls`、`records`、`patterns`、`methods`、`integration` 仍未执行，US-654 与 MS-048 未完成 |
| [TASK-2011](compiler/README.md#beta-缺口) | M8.31 只去掉 `compiler/verify.sh` 中 `modules/replay.ts` 外的 Darwin 判断，让 `bun modules/replay.ts "$cli" | diff -u modules/score.jsonl -` 在所有平台执行（未另给 jsonl 参数）；未动 `calls`、`records`、`patterns`、`methods`、`integration` 的 Darwin 判断与 M2、views、edit、flow、result、扫描五行及 `checksum` 函数，未改 `modules/score.jsonl`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`；本机 `bash compiler/verify.sh` 退出码 0（rc=0）；同步 `compiler` 排除 `target` 并保留远程 `target`，确认默认非登录 `PATH` 下 `command -v shasum` 无输出（rc=127）后只跑一次 `bash /tmp/tenon-m87/compiler/verify.sh`，退出码 0（rc=0），无跳过行，仍打印 `{"passed":0,"total":3}`；modules 已进入 Linux 的 `verify.sh`，其余 Darwin replay 仍未执行、不记为通过；不是完整回放，US-654 与 MS-048 未完成 |
| [TASK-2012](compiler/README.md#beta-缺口) | M8.32 在 dp20pro 的 `/tmp/tenon-m87/compiler` 用非登录 `ssh ... bash -s` 只运行一次 `bun calls/replay.ts target/debug/tenon | diff -u calls/score.jsonl -`（`cd` 置于 bash 脚本内，未另给 jsonl 参数），退出码 0，标准输出与标准错误均为空，diff 为空；未改 `calls/score.jsonl`、`calls/raw.jsonl`、`calls/repairs.jsonl`、`compiler/verify.sh`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`，未去掉 Darwin 判断，未跑 `verify.sh`；只是脚本外探测，不是完整回放，`calls` 仍被 `verify.sh` 的 Darwin 判断跳过，`records`、`patterns`、`methods`、`integration` 仍未执行，US-654 与 MS-048 未完成 |
| [TASK-2013](compiler/README.md#beta-缺口) | M8.33 只去掉 `compiler/verify.sh` 中 `calls/replay.ts` 外的 Darwin 判断，让 `bun calls/replay.ts "$cli" | diff -u calls/score.jsonl -` 在所有平台执行（未另给 jsonl 参数）；未动 `records`、`patterns`、`methods`、`integration` 的 Darwin 判断与 M2、views、edit、flow、result、modules、扫描五行及 `checksum` 函数，未改 `calls/score.jsonl`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`；本机 `bash compiler/verify.sh` 退出码 0（rc=0）；同步 `compiler` 排除 `target` 并保留远程 `target`，确认默认非登录 `PATH` 下 `command -v shasum` 无输出（rc=127）后只跑一次 `bash /tmp/tenon-m87/compiler/verify.sh`，退出码 0（rc=0），无跳过行；calls 已进入 Linux 的 `verify.sh`，其余 Darwin replay（`records`、`patterns`、`methods`、`integration`）仍未执行、这不是完整回放，US-654 与 MS-048 未完成 |
| [TASK-2014](compiler/README.md#beta-缺口) | M8.34 在 dp20pro 的 `/tmp/tenon-m87/compiler` 用非登录 `ssh ... bash -s` 只运行一次 `bun records/replay.ts target/debug/tenon | diff -u records/score.jsonl -`（`cd` 置于 bash 脚本内，未另给 jsonl 参数，脚本使用默认 `records/raw.jsonl` 与 `records/repairs.jsonl`），ssh 退出码 0（管道两段均 0），标准输出与标准错误均为空，diff 为空；未改 `records/score.jsonl`、`records/raw.jsonl`、`records/repairs.jsonl`、`compiler/verify.sh`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`，未去掉 Darwin 判断，未跑 `verify.sh`；只是脚本外探测，不是完整回放，`verify.sh` 中 `records` 的 Darwin 判断仍在，Linux 上的验收脚本仍会跳过它，`patterns`、`methods`、`integration` 仍未执行，US-654 与 MS-048 未完成 |
| [TASK-2015](compiler/README.md#beta-缺口) | M8.35 只去掉 `compiler/verify.sh` 中 `records/replay.ts` 外的 Darwin 判断，让 `bun records/replay.ts "$cli" | diff -u records/score.jsonl -` 在所有平台执行（未另给 jsonl 参数）；未动 `patterns`、`methods`、`integration` 的 Darwin 判断与 M2、views、edit、flow、result、modules、calls、扫描五行及 `checksum` 函数，未改 `records/score.jsonl`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`；本机 `bash compiler/verify.sh` 退出码 0（rc=0）；同步 `compiler` 排除 `target` 并保留远程 `target`，确认默认非登录 `PATH` 下 `command -v shasum` 无输出后只跑一次 `bash /tmp/tenon-m87/compiler/verify.sh`，退出码 0（rc=0），无跳过行，仍打印 `{"passed":0,"total":3}`；records 已进入 Linux 的 `verify.sh`，其余 Darwin replay（`patterns`、`methods`、`integration`）仍未执行、不记为通过；不是完整回放，US-654 与 MS-048 未完成 |
| [TASK-2016](compiler/README.md#beta-缺口) | M8.36 在 dp20pro（Linux x86_64）的 `/tmp/tenon-m87/compiler` 用非登录 `ssh -o BatchMode=yes tailscale.dp20pro.local bash -s` 只运行一次 `bun patterns/replay.ts target/debug/tenon | diff -u patterns/score.jsonl -`（`cd` 置于 bash 脚本内，未另给 jsonl 参数，脚本使用默认 `patterns/raw.jsonl`），退出码 0（管道两段均 0），标准输出与标准错误均为空，diff 为空；未改 `patterns/score.jsonl`、`patterns/raw.jsonl`、`compiler/verify.sh`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`，未去掉 Darwin 判断，未跑 `verify.sh`；只是脚本外探测，不是完整回放，`verify.sh` 中 `patterns` 的 Darwin 判断仍在且没有 else 跳过行，Linux 上的验收脚本仍会执行其他段落但不执行它，`methods` 与 `integration` 仍未执行，US-654 与 MS-048 未完成 |
| [TASK-2017](compiler/README.md#beta-缺口) | M8.37 只去掉 `compiler/verify.sh` 中 `patterns/replay.ts` 外的 Darwin 判断，让 `bun patterns/replay.ts "$cli" | diff -u patterns/score.jsonl -` 在所有平台执行（未另给 jsonl 参数）；未动 `methods`、`integration` 的 Darwin 判断与 M2、views、edit、flow、result、modules、calls、records、扫描五行及 `checksum` 函数，未改 `patterns/score.jsonl`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`；本机 `bash compiler/verify.sh` 退出码 0（rc=0）；同步 `compiler` 排除 `target` 并保留远程 `target`，确认默认非登录 `PATH` 下 `command -v shasum` 无输出后只跑一次 `bash /tmp/tenon-m87/compiler/verify.sh`，退出码 0（rc=0），无跳过行，patterns 已进入 Linux 的 `verify.sh`，`methods` 与 `integration` 仍未执行；不是完整回放，US-654 与 MS-048 未完成 |
| [TASK-2018](compiler/README.md#beta-缺口) | M8.38 在 dp20pro 的 `/tmp/tenon-m87/compiler` 用非登录 `ssh -o BatchMode=yes tailscale.dp20pro.local bash -s` 只运行一次 `bun methods/replay.ts target/debug/tenon | diff -u methods/score.jsonl -`（`cd` 置于 bash 脚本内，启用 `set -o pipefail`，未另给 jsonl 参数，脚本使用默认 `methods/raw.jsonl` 与 `methods/repairs.jsonl`），退出码 0，标准输出与标准错误均为空，diff 为空；未改 `methods/score.jsonl`、`methods/raw.jsonl`、`methods/repairs.jsonl`、`compiler/verify.sh`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`，未去掉 Darwin 判断，未跑 `verify.sh`；只是脚本外探测，不是完整回放，`verify.sh` 中 `methods` 的 Darwin 判断仍在且没有 else 跳过行，Linux 上的验收脚本仍不执行它，`integration` 仍未执行，US-654 与 MS-048 未完成 |
| [TASK-2019](compiler/README.md#beta-缺口) | M8.39 只去掉 `compiler/verify.sh` 中 `methods/replay.ts` 外的 Darwin 判断，让 `bun methods/replay.ts "$cli" | diff -u methods/score.jsonl -` 在所有平台执行（未另给 jsonl 参数）；`integration` 的 Darwin 判断与 M2、views、edit、flow、result、modules、calls、records、patterns、扫描五行及 `checksum` 函数未动，未改 `methods/score.jsonl`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`；本机 `bash compiler/verify.sh` 退出码 0（rc=0）；同步 `compiler` 排除 `target` 并保留远程 `target`，确认默认非登录 `PATH` 下 `command -v shasum` 无输出后只跑一次 `bash /tmp/tenon-m87/compiler/verify.sh`，退出码 0（rc=0），无跳过行，仍打印 `{"passed":0,"total":3}`；methods 已进入 Linux 的 `verify.sh` 并执行，`integration` 仍未执行、不记为通过；不是完整回放，US-654 与 MS-048 未完成 |
| [TASK-2020](compiler/README.md#beta-缺口) | M8.40 在 dp20pro 的 `/tmp/tenon-m87/compiler` 用非登录 `ssh -o BatchMode=yes tailscale.dp20pro.local bash -s` 只运行一次 `bun integration/replay.ts target/debug/tenon integration/raw.jsonl | diff -u integration/score.jsonl -`（`cd` 置于 bash 脚本内，启用 `set -o pipefail`，显式传入 `integration/raw.jsonl`），退出码 0，标准输出与标准错误均为空，diff 为空；未改 `integration/score.jsonl`、`integration/raw.jsonl`、`compiler/verify.sh`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`，未去掉 Darwin 判断，未跑 `verify.sh`；只是脚本外探测，不是完整回放，`verify.sh` 中 `integration` 的 Darwin 判断仍在且没有 else 跳过行，Linux 上的验收脚本仍不执行它，`methods` 已进入 Linux 的 `verify.sh`，US-654 与 MS-048 未完成 |
| [TASK-2021](compiler/README.md#beta-缺口) | M8.41 只去掉 `compiler/verify.sh` 中 `integration/replay.ts` 外的 Darwin 判断，让 `bun integration/replay.ts "$cli" integration/raw.jsonl | diff -u integration/score.jsonl -` 在所有平台执行（保留显式 `integration/raw.jsonl` 参数）；`verify.sh` 已无 `Darwin arm64`，其余命令、`checksum` 函数、M2、views、edit、flow、result、modules、calls、records、patterns、methods、agent、扫描五行未动，未改 `integration/score.jsonl`、`integration/raw.jsonl`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`；本机 `bash compiler/verify.sh` 退出码 0（rc=0）；同步 `compiler` 排除 `target` 并保留远程 `target`，确认默认非登录 `PATH` 下 `command -v shasum` 无输出后只跑一次 `bash /tmp/tenon-m87/compiler/verify.sh`，退出码 0（rc=0），无跳过行，仍打印 `{"passed":0,"total":3}`；两个退出码均为 0 只说明验收脚本在两边跑完同一串命令，不是完整回放，US-654 与 MS-048 未完成 |
| [TASK-2022](compiler/README.md#beta-缺口) | M8.42 按 US-654 的三条验收写现状：`compiler/verify.sh` 已无 `Darwin arm64`，本机与 dp20pro 的 `bash compiler/verify.sh` 在 TASK-2021 的独立复跑里均为退出码 0、标准错误只有 `{"passed":0,"total":3}`、两边都打印 `integration/raw.jsonl: OK`，Small 仍是 0/3；公布编译、磁盘、运行和 Small 任务对照沿用已有链接、本片不重测；`architecture/types/spec-review.md` 里 S12 两格仍是「没有找到」、冻结条件四行仍是「尚未满足」、负责人尚未确认；不改 `spec-review.md`，不重跑 `verify.sh`，不把评审写成完成，不宣布冻结，US-654 与 MS-048 未完成 |
| [TASK-2023](compiler/README.md#beta-缺口) | M8.43 只补上已有测试的引用：`architecture/types/spec-review.md`「冻结条件对照」的「可追溯的变更」事实栏引用 S11 反例 `projection across expanded origins rejects an unchanged caller`、`architecture/program/chains.test.ts` 的 `upgrades never synthesize a transfer or an edit, and spelling is not a semantic diff`（诊断码 `mode`）、`compiler/tests/patterns.rs` 的 `enum_growth_and_origin_expansion_locate_different_uses`（诊断码 `exhaustive`）与 `compiler/tests/methods.rs` 的 `method_selection_precedes_mode_and_arity`（诊断码 `ambiguous_method`）；这些引用没有覆盖归档旧规范与 Skill、独立采集和禁止改历史答卷；四行状态仍是「尚未满足」，S12 两格仍是「没有找到」，负责人尚未确认；没有改测试，没有跑 `verify.sh`，US-654 与 MS-048 未完成；证据路径 `/tmp/tenon-m843-evidence.md` |
| [TASK-2024](compiler/README.md#beta-缺口) | M8.44 只补上同一次检查的引用：`architecture/types/spec-review.md`「冻结条件对照」的「同一检查入口」事实栏引用 `compiler/tests/preview.rs` 的 `widen_origin_matches_copy_check`，该测试对 `compiler/integration/tenon/reader.ten`、`stream.ten`、`scale.ten` 做一次 `tenon check`，退出码断言为 0；reader 有 `match` 和 `val { body } = item`，stream 的 `decode` 返回 `Result<Frame?, Fault> from (meta: x, body: y)`，scale 有 `edit s.advance(5)` 与 `item.rank()`；这次检查没有实验配置开关，没有证明字面量类型、构造器可见性和 view 返回拼写已统一；四行状态仍是「尚未满足」，S12 两格仍是「没有找到」，负责人尚未确认；没有改测试，没有跑 `verify.sh`，US-654 与 MS-048 未完成；证据路径 `/tmp/tenon-m844-evidence.md` |
| [TASK-2025](compiler/README.md#beta-缺口) | M8.45 只补 `architecture/program/frontend/frontend.test.ts` 的 `migration is semantic and declaration order independent` 测试引用：对 `architecture/program/frontend/lib.ten` 同时接受 `-> Pair from` 和改写后的 `-> view Pair`，后者警告 `redundant_view`、替换建议 `-> Pair`，`lookup` 的签名含 `Result<Pair?, Issue>`；view 返回的两种写法仍都被接受，字面量类型和构造器可见性仍未证明已统一；四行仍是「尚未满足」，S12 仍是「没有找到」，负责人尚未确认；没有改测试，没有跑 `verify.sh`，US-654 与 MS-048 未完成；证据路径 `/tmp/tenon-m845-evidence.md` |
| [TASK-2026](compiler/README.md#beta-缺口) | M8.46 只补 `architecture/program/conformance/replay.ts` 的 `replay` 只读回放引用：`--legacy` 下 `replay` 用 `conformance/draft1.json` 的 spec 与 skill 哈希核对答卷 `revision`，并用 `conformance/baseline.json` 核对第一轮诊断；draft1 哈希与 baseline 首轮诊断已由只读回放核对，独立采集仍未做；四行仍是「尚未满足」，S12 仍是「没有找到」，负责人尚未确认；没有跑回放，没有跑 `verify.sh`，US-654 与 MS-048 未完成；证据路径 `/tmp/tenon-m846-evidence.md` |
| [TASK-2027](compiler/README.md#beta-缺口) | M8.47 只补 `SPEC.md` 原句：`SPEC.md` 写明字符串字面量只接受有明确目标类型的解释；字节实验把缓冲区绑定的字面量按 UTF-8 编码，资源实验绑定为 String；无上下文的默认类型仍待统一。字面量默认类型仍待统一；构造器可见性仍未证明已统一；四行仍是「尚未满足」；S12 仍是「没有找到」；负责人尚未确认；没有改 `SPEC.md`，没有跑 `verify.sh`；US-654 与 MS-048 未完成；证据路径 `/tmp/tenon-m847-evidence.md` |
| [TASK-2029](compiler/README.md#beta-缺口) | M8.48 只补三处已有测试引用：`architecture/types/spec-review.md`「冻结条件对照」的「可判定的语法和语义」事实栏引用 `architecture/program/frontend/frontend.test.ts` 的 `core syntax catches malformed tokens, precedence and unrelated comparisons`（`1 < 2 < 3` 等被 `recognize` 拒绝）、`compiler/tests/driver.rs` 的 `scopes_and_duplicate_locations`（`18446744073709551616` 的诊断码 `range`）与 `compiler/tests/native.rs` 的 `isolated_native_results`（`U64 overflow` 与 `U64 underflow` 的退出码都是 70，该文件只在 macOS arm64 编译）；清理失败没有找到可核对的测试。S12 仍是「没有找到」，四行仍是「尚未满足」，负责人尚未确认；没有改测试，没有跑 `verify.sh`；US-654 与 MS-048 未完成；证据路径 `/tmp/tenon-m848-evidence.md` |
| [TASK-2030](compiler/README.md#beta-缺口) | M8.49 只加两个测试：`compiler/src/parse.rs` 的 `draft_scope_rejects_non_core_forms` 锁住 `class`、`protocol` 兼容拼写、前缀 `try`、显式生命周期变量四段非核心语法的现有拒绝（`class`、`protocol` 与显式生命周期是 `grammar`，前缀 `try` 是 `profile`，消息是 `outside the current compiler subset`）；`architecture/program/conformance/spec.test.ts` 的 `archived draft inputs keep their recorded revision` 核对 `conformance/results.jsonl` 每行 `revision` 仍等于 `conformance/draft1.json` 的 `spec` 与 `skill` 的 sha256，答卷只读，不调用模型；`architecture/types/spec-review.md` 的 S12 两格改为这两处，清理失败仍然没有找到可核对的测试，四行仍是「尚未满足」，负责人尚未确认；没有改 `SPEC.md`，没有跑完整 `verify.sh`；US-654 与 MS-048 未完成；证据路径 `/tmp/tenon-m849-evidence.md` |
| [TASK-2031](compiler/README.md#beta-缺口) | M8.50 让没有目标使用的字符串字面量在两侧都没有默认类型。`compiler/tests/driver.rs` 的 `string_literal_without_a_target_is_rejected` 拒绝未使用的 `val s = "hi"`，诊断码 `profile`，消息 `literal requires byte context`，没有 hir；`byte(s, 0)` 仍接受。`architecture/program/check.ts` 对未出现在 `let`/`var` 以外操作中的字面量槽给出 `profile`，消息 `literal requires a target type`；`frontend.test.ts` 锁住该拒绝，并保持 `take label.finish()` 与 `eat(take "hi")` 接受。`SPEC.md` 只改了这一句的末尾。`spec-review.md`「同一检查入口」事实栏改为这条规则，状态格仍是「尚未满足」。view 两种写法仍都接受，构造器可见性仍未证明，清理失败仍然没有找到。四行仍是「尚未满足」，负责人尚未确认。`startup` 的 `guard`、`failure` 与 `cleanup` 的 `buffer` 先 `read` 再保留；`composition-cost.json` 绝对词法数增加，相对差距不变。`pi/score.ts` 的片段探针先 `take receipt.seal()`，`pi/score.jsonl` 未改。`bash architecture/program/verify.sh` 退出码 0。没有跑 `compiler/verify.sh`，没有重测 Small。US-654 与 MS-048 未完成；证据路径 `/tmp/tenon-m850-evidence.md` |
| [TASK-2032](compiler/agent/v2/README.md) | M8.51 审计历史 Small 0/3，单独验证候选写入、冲突分类与语句移动。新版三份答卷均通过，各有四组原生退出码。两套题分开计分。 |
| [TASK-2037](architecture/program/frontend/replay.ts) | M8.52 前端及链接题按采集时的 SPEC 复核，原始题面、文法、Skill、答案和成绩保持不变。 |
| [TASK-2038](compiler/modules/README.md) | M8.53 双端验证 12 组构造器可见性与类型身份。隐式工厂返回另记 TASK-2040。 |
| [TASK-2039](compiler/records/README.md) | M8.54 统一直接字节借用和借用记录的规范写法，原生 check 增加可定位的迁移建议。 |
| [TASK-2040](compiler/modules/README.md) | M8.55 保留工厂结果的声明身份，隐式绑定不引入构造器，同名结构体的 trait 各自解析。 |
| [TASK-2042](compiler/stdio/README.md#文件关闭失败) | 同步读取关闭失败保留原错误，原生故障注入检查每个已打开的描述符只关闭一次。 |
| [TASK-2045](EVOLUTION.md) | 0.x 按可复现实验迭代。0.2.0 目标为编译器自举。 |
| [TASK-2046](compiler/profiles/README.md) | 比较 Debug 与 Release，验证产物锁、运行检查与多工作树存储。 |

**本轮评审。** 第二平台沿用 TASK-2021 的历史回放，当前新增路径仍须在第二平台重验。[旧题与新题](compiler/agent/v2/README.md)分别保留，避免用换题掩盖 0/3。[TASK-2047](compiler/bootstrap/README.md) 已用 Tenon 扫描自身并对照 Rust 种子，[TASK-2048](compiler/bootstrap/index/README.md) 使用旧答卷和独立采样检验索引表达式。[TASK-2049](compiler/bootstrap/header/README.md) 已解析模块头和导入。[TASK-2050](compiler/bootstrap/activation/README.md) 已从模块头游标继续解析 use 并对照外部公开方法清单。[TASK-2051](compiler/bootstrap/names/README.md) 已验证大批导入时索引可降低检查耗时，小输入仍有扫描优势。[TASK-2052](compiler/bootstrap/exports/README.md) 已用 Tenon 从依赖源码提取公开方法清单并驱动扩展激活。[TASK-2053](compiler/bootstrap/diagnostics/README.md) 在 Rust 种子中增加五类诊断详情并配对测试 Small。[TASK-2054](compiler/bootstrap/tree/README.md) 已由 Tenon 自行建表并拒绝过期偏移。[TASK-2055](compiler/bootstrap/migration/README.md) 在跨文件接口迁移上复验诊断，12 次首答有 3 次格式失败。[TASK-2056](compiler/bootstrap/storage/README.md) 已移除占位文件，[TASK-2057](compiler/stdio/README.md#读取成功后的缓冲区回收) 将成功读取的存储纳入函数返回清理。[TASK-2058](compiler/bootstrap/expr/README.md) 已在六份自举源码上对照表达式节点与结束位置。[TASK-2059](compiler/bootstrap/blocks/README.md) 已从同一份源码连续解析多个函数体并对照错误恢复。[TASK-2060](compiler/bootstrap/bindings/README.md) 在八份自举源码中核对了 2,425 对局部使用与声明位置。[TASK-2061](compiler/bootstrap/links/README.md) 已核对九份自举源码的 889 处调用目标和文件顺序独立性。[TASK-2062](compiler/bootstrap/comparison/README.md) 验证了六比较符候选和定向诊断，保留默认文法。[TASK-2063](compiler/bootstrap/scalars/README.md) 已核对十个模块的 4,021 个类型位置。[TASK-2065](compiler/bootstrap/access/README.md) 已区分字节所有者、视图与调用访问模式。[TASK-2066](compiler/bootstrap/branches/README.md) 已验证分支和循环的消费状态。[TASK-2067](compiler/bootstrap/ranges/README.md) 已核对嵌套切片和最后一次使用。[TASK-2068](compiler/bootstrap/emit/README.md) 已打通独立标量代码生成。TASK-2069 已验证循环条件重算和分支。TASK-2070 已直接编译 overlaps。TASK-2071 已验证只读字节与 tokenEnd。TASK-2072 已完成整份词法器的独立编译与行为核对。[TASK-2073 至 TASK-2075](compiler/bootstrap/emit/SELFHOST.md) 已验证可写字节、11 模块自编译和二代三代逐字节一致性。[TASK-2064](compiler/bootstrap/compare02/README.md) 已核对六比较符候选，保留默认文法。[TASK-2076、2077](compiler/bootstrap/product/RESULTS.md) 已验证独立构建和 Linux x86_64 自编译。若只能退回 Rust 完成关键处理，或两端对同一输入给出不同源码位置，先定位能力缺口，再决定改语言、标准库还是工具。

## 首个可运行目标

以下是 M2 已通过的测试程序。入口名称通过驱动显式传入，避免把示例名字固化到语义分析。check 与 build 已可运行。构建检查器见[使用说明](compiler/README.md)。

```tenon
module demo
pub fn start() -> U64 {
  val base = 40
  return base + 2
}
```

```bash
tenon check demo.ten --format json
tenon build demo.ten --entry demo.start -o demo
./demo
echo "$?"
```

期望退出码 42。改为 39 后得到 41。测试入口暂限无参 U64，宿主适配层仅将 0–255 映射为进程退出码，超范围单独报告，完整 U64 通过测试驱动核对。字面量超界在检查时拒绝。动态加减溢出检查失败时走明确终止路径，不得静默环绕。入口映射与终止细节在 M2 记录为实验约定，不承诺稳定 ABI。

### 已排入近期的 9 项任务

| x-cart | 工程交付与验收 | 估算单位 |
|---|---|---:|
| TASK-1936 | 对比宿主方案，探测目标工具链，记录 ADR。固定合法、非法、未支持样例和参考结果 | 3 |
| TASK-1937 | 建立工作区、驱动、UTF-8 快照、源码区间与 JSON 诊断。重复执行输出一致 | 3 |
| TASK-1938 | 实现 module、pub fn、val、return、标量和加减的解析，验证注释、边界、错误恢复 | 4 |
| TASK-1939 | 建立声明表和带类型函数表示，验证重复绑定、未知名称、范围与返回类型 | 4 |
| TASK-1940 | 与参考实现差分，隔离后端后运行 check，登记 Small 基线和未覆盖项 | 3 |
| TASK-1941 | 定义控制流表示、验证器、入口与溢出路径。拒绝无定义值及缺失终结指令 | 4 |
| TASK-1942 | 生成 LLVM IR 和目标文件，分别验证正常、上溢和下溢路径 | 4 |
| TASK-1943 | 链接宿主程序，临时目录构建后原子发布。链接失败不能让 run 误用旧产物 | 3 |
| TASK-1944 | 无 Bun 环境运行，核对返回值与故障，记录构建耗时、磁盘和 Small 结果 | 3 |

估算按 x-cart 的 Agent 研发工时口径，M1 合计 17，M2 合计 14。它们是工作量估算，无法直接换算成连续 31 小时或发布日期。M1 结束后按实际执行、等待、返工与评审耗时修订 M2。M2 结束后用首轮全流程记录预测 M3、M4，保留区间和风险。未假设固定团队人数或每天可用时间。

## 编译器架构与设计决策

**第一版采用本地命令和可调用的编译器库。** 建议先用 Rust 实现宿主，Bun 保留参考解释器与测试驱动，首个目标为本机 macOS arm64，第二目标候选 Linux x86_64。Rust 的枚举、模式匹配及工具链适合维护多种中间表示，代价是开发编译器本身要承受 Cargo 构建成本。M1.1 应比较 Rust 与复用 TypeScript 前端的原型成本、冷启动、构建占用和独立分发，再记录选型。区分宿主开发依赖和 Tenon 用户依赖。尚未锁定实现语言、平台或后端。

| 层 | 输入与输出 | 要守住的边界 |
|---|---|---|
| 驱动与快照 | 文件、依赖、选项 → 不可变快照、源码映射 | 检查和构建使用同一份输入。诊断绑定快照，旧任务不能覆盖新输出 |
| 词法与语法 | UTF-8 → 带位置语法树 | 文法和错误恢复分开验证。错误节点可供编辑器显示，禁止流入代码生成 |
| 声明与类型 | 模块、导入、可见性 → 声明身份、签名和带类型函数 HIR | 先收集接口再分析函数体。点调用静态解析，记录接收者权限、扩展来源、泛型约束及实现 |
| 控制流与安全 | HIR → 基本块、位置、读写、移动、借用、清理边组成的 MIR | 每条出口检查最后使用、条件初始化与析构责任。循环求不动点。无法证明安全时拒绝或报告能力缺口 |
| 语义查询 | 已检查函数 → 字段来源、错误、效应、绑定与依赖摘要 | check、编辑器和 Agent 共用事实。语义检查不运行链接器，也不依赖模型 |
| 布局与生成 | 验证后的 MIR → 具体类型实例、目标布局、LLVM IR、对象文件 | 首轮静态实例化。对齐、枚举标签、切片长度、算术及边界检查有可核对布局。未经证明不得添加别名优化承诺 |
| 链接与执行 | 目标对象、入口适配、运行库 → 独立产物与构建清单 | 链接失败保留诊断。run 只消费当前成功构建。产物能脱离参考解释器运行 |

**后端建议。** M2 先输出可检查的 LLVM IR，通过匹配版本的 clang 生成对象并链接。记录目标三元组、数据布局、SDK、编译选项和工具版本，先做无 LTO 基线。[已有 Rust 实验](research/06-compiler-and-tooling/README.md)中 Cranelift 的构建更快，扫描负载却明显变慢。等 Tenon 有真实负载后再按构建加运行总时间判断是否维护第二后端。遇到 LLVM 版本不匹配先固定工具版本，避免绕过 MIR 安全验证。

**内存与错误。** M3 先实现单函数读、改、取、分支合流和提前返回，再处理切片投影与跨调用来源。将传播和正常返回展开成可审查的清理边。每个仍拥有的资源恰好清理一次，已移交资源不重复清理。缺失与失败保持不同分支。运行时终止、清理失败、越界及异常展开的边界应在相关功能进入支持集前单独评审。M4 将协议与方法绑定、实例化和借用来源放入同一函数管线，撤掉参考前端的模块分组要求。

**Agent 与验证。** 从 M1 保留诊断码、主位置、相关位置、规则编号及快照标识。M4 建立接口差异和调用方索引。M5 提供查询、修改预览、验证三个操作，先覆盖权限改变、字段来源扩大与枚举演进。选择一个可判定契约，例如切片索引有界，关联具体分支和假设。区分已证、反例、未知。超时或证明失效不得标为已验证，保留运行时保护。复用时校验语义输入、假设、求解器和规则版本。[验证研究](research/04-effects-and-verification/README.md) · [Agent 基准](research/07-agent-benchmark/prototype.md)

**构建与包管理。** M1 起记录查询依赖，M6 再持久化。先支持本地工作区、固定来源和离线锁文件。依赖源、语义结果、目标对象分层存储，工作树只保存当前清单与输出引用。语义键含规范版本、编译器版本、规范化输入和读取的接口事实。代码生成追加具体函数体、泛型实例、目标、布局和优化配置。链接再加入对象、运行库与 SDK。正文变更若未改变公开事实可复用调用方检查，内联及实例化需另查函数体。来源扩大必须重验相应调用方。并发写入用临时文件和原子发布，活动构建持租约，按预算回收无引用数据。[多工作树研究](research/01-build-costs/README.md)

**工具链与生态。** M4 起提供基础格式化和测试入口，M5 接入编辑器诊断、跳转和重命名预览。M7 提供参数、字节、文件、标准输出、错误格式化和确定性关闭。首个项目扫描文件并报告结果及错误位置，覆盖空文件、无权限、截断输入与提前退出。先用窄的宿主运行库适配系统调用，单独审查边界。M8–M9 补文档、示例、安装包、支持平台和迁移工具。通用 FFI、并发与异步、包注册服务、形式化全程序证明、第二后端和自举分别立项，按真实项目的阻塞程度排序。自举是 0.2.0 的目标，允许提前开展实验。

## 质量、性能与风险控制

1. **每次变更**维护“规范条款 → 正例和反例 → 参考结果 → 编译器结果”的覆盖表。支持集之外返回 unsupported。差分覆盖返回值、错误、访问、清理与诊断位置。随机生成和最小化失败程序，保存回归。原生路径增加地址与未定义行为检测及不同优化级别对照。
2. **每个里程碑**沿用系统 pi 的 x-herald/Small、high，固定 SPEC、文法和 Skill 的版本，隔离会话。独立评分首轮通过率、一次诊断后的修复率、错误接受、耗时与 token。保留无工具题，另设可调用编译器组。关键题至少重复三次并公布样本数，旧答卷只回放。模型不可用时记录缺测。
3. **性能观测** [M2 同机基准](compiler/native/compare/README.md)记录了 Go、rustc、Cargo 和 Tenon 的分项成本。后续按相同输入持续比较，单独跟踪无改动时是否重写产物。从 M2 保存冷构建、热检查、无改动、单函数修改、接口修改、链接、运行、峰值内存和实际分配字节。M6 加 1、2、4 棵工作树及并发测试。固定机器、依赖、缓存状态、优化级别与等价负载，按 [M3.5 扩展基准](compiler/result/wide/README.md)保留 Tenon、Go、rustc、Cargo、Zig、C、C++ 七条路径。直接编译与项目构建分别报告。每组建议至少 20 次，公布原始值、中位数与 P95。暂定同机中位数回退超过 10% 时复测并解释，M2 后按噪声校准。硬性检查包括无改动不重编对象、相同内容只存一份、清缓存后可复建。
4. **迭代与发布**按[规范评审条件](architecture/types/spec-review.md)补齐词法、优先级、溢出、清理与 API 演进。变更前归档旧规范和 Skill。1.0.0 才开始考虑稳定承诺。内存不安全、错误代码生成、静默误验、缓存串用及不可恢复升级阻断发布。出现问题先禁用相关优化或缓存并全量重验，无法隔离则缩小公开支持范围或推迟发布。

## 进度核对

```bash
export XCART_WORKSPACE_ID=WS-000
xcart milestone list --project PROD-034
xcart task summary --project PROD-034
xcart task next --project PROD-034
xcart story info US-647
```

## Phase 2A–2G 交接核查

2026-12-20 按 x-cart 活动 UA-094 核查。排除首期研究 US-606、US-607，架构准备 US-609 和路线图 US-646，阶段二 US-610 至 US-645 范围内实际登记 26 个故事，均为 accepted，38 项任务均为 done。core、syntax、program 三套 verify.sh 通过。ADR-041 至 ADR-058 共 18 份仍为 proposed。上述交付覆盖设计与验证，未承诺所有语言能力均已实现。

| 尚未闭合的问题 | 后续验证 |
|---|---|
| 词法、错误恢复、类型推导范围、越界及溢出 | M1–M2，以 [M1.1 标量基线](compiler/baseline/README.md) 为起点 |
| 清理动作本身失败时如何保留主错误，循环和多次观察的借用安全 | M3 已覆盖错误传播与分支退出。[US-658](architecture/program/safety/README.md)已完成参考验证和原生重复观察测试 |
| 同模块混合方法、泛型、借用记录及带载荷错误，统一检查接口演进 | M4，超出支持范围的组合显式列为保留项。M6 重验增量与全量一致性 |
| 每条核心规则的正反例、提案取舍、兼容承诺与负责人确认 | M8 依[迭代评审记录](architecture/types/spec-review.md)逐项审查，M9 确认发布范围 |

Phase 3A 已完成独立检查器验收。ADR-059 为新增的阶段三提案，独立于上述统计。
