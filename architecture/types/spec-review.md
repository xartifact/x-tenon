# Tenon 语言规范评审与实现覆盖

2026-12-20 · US-643 · TASK-1932 · ADR-056 proposed · [拟议条文](spec-review.json) · [语言规范 v0.1-draft.2](../program/conformance/draft2.json) · [下一轮统一入口](frontend.md)

**现在可以写规范，也应当开始用规范约束后续实验。** 目前已经能从函数签名推导调用权限、返回来源和错误出口，并能用反例区分不同设计。等到原生后端就绪再整理，会让解析器的偶然行为变成默认规则。当前版本可用于评审和开发原型。[版本策略](../../EVOLUTION.md)明确 1.0.0 前不冻结任何特性。

## 文档分工

- [SPEC.md](../../SPEC.md) 给出语言使用者可以依赖的草案规则。条款编号用于连接反例、诊断和后续变更。遇到未规定行为应报告缺口。
- [项目 Skill](../../.pi/skills/tenon/SKILL.md) 描述检查及修复流程。旧版普通实参限制保存在[历史快照](../program/pi/legacy/tenon/references/spec.md)，只用于旧试验。
- ADR 解释取舍。ADR-041 至 ADR-056 目前均属提案。新增规范入口不改变 x-cart 的生效状态。模型不能批准语言规则。

## 收敛结果与证据

| 条款 | 本轮采用的约定 | 可复核证据与边界 |
| --- | --- | --- |
| S01、S02 | 模块函数带模块名，构造器用唯一类型短名。保留 val、var、struct、enum | [解析器](../program/parse.ts)、[示例测试](../program/conformance/spec.test.ts)。字符串字面量默认类型仍依赖实验上下文 |
| S03、S04 | 声明显式写资源访问模式，普通调用与点调用都可省略 read，edit 与 take 显式。采用 trait | [普通调用与临时资源](temporary-access.md)、[静态绑定](methods.md)。普通检查器须选择 concise，旧默认仍只省略接收者 read |
| S05、S06 | 以可达的最后一次使用为界。来源按实参位置代换，切片相对当前区间 | [控制流测试](../program/flow/check.test.ts)、[视图测试](../program/views/model.test.ts)。循环与独占区间仍使用中间表示 |
| S07 | 按字段追踪根，完整传参要求所有字段有效，解构只访问选中的字段 | [记录](view-records.md)、[参数](record-parameters.md)、[收窄后解构测试](../program/conformance/spec.test.ts)。仅支持有限字段类型 |
| S08 | 正常缺失使用 T?，失败使用 Result。安全访问与回退不吞错误 | [可选视图](optional-views.md)、[可恢复错误](../failure-model.md)。两侧尚未共享全部表达式及错误类型 |
| S09 | 稳定局部判空可收窄。match 必须穷尽，绑定限于分支 | [分支实验](narrowing.md)。[原生重复观察](../../compiler/tests/patterns.rs)覆盖编辑、移交和重新求值，匹配表达式只返回 U64 |
| S10 | 先固定有冲突的词元及来源子句 | [签名解析](../syntax/parse.ts)、[程序解析](../program/parse.ts)。完整词法、优先级和错误恢复尚未统一 |
| S11、S12 | 可见接口变更必须重查依赖。保留修订前的证据 | [跨模块验收](../program/conformance/replay.ts)、[分支 API 升级](../program/projections/projections.test.ts)。尚无统一增量编译器 |

裸返回的 `view Pair` 与类型声明的 `view struct Pair` 暂时并存。前者使调用边界可见，后者定义字段存储约束。包装后的 `Result<Pair?, Issue>` 沿用已经验证的无外层 view 拼写。若消除裸返回的 view，应先确认跨模块读签名时能区分拥有值与借用值，且格式化、兼容性检查和迁移工具都不丢失借用信息。

## 草案验收发现了什么

两个版本都使用系统 pi 的 x-herald/Small、high，每题独立会话，禁用工具、外部上下文及隐式技能。只注入项目 Skill、对应版本的完整规范、[任务目标与初始文件](../program/conformance/tasks.ts)和返回格式。没有逐题追加语法讲解。失败时追加上一份回答及原始检查器诊断，最多三轮。采集器核对实际路由和用户消息中的规范正文。首次采集校验误用了 Skill 的 front matter 描述，丢弃该批后改用实际展开的正文及完整问题校验，两批正式记录均使用修正后的校验。

| 题目 | draft.1 原始首轮 | 原答卷在修正后检查器 | draft.2 新会话首轮 |
| --- | --- | --- | --- |
| submit 从空函数体补齐扩展调用、校验与资源转交 | unknown，使用 lib.Gauge | 仍拒绝 | 通过，5 个输入 |
| route 跨模块修复局部逃逸、来源映射与惰性回退 | 通过 | 通过 | 通过，8 个输入，另测底层存储与偏移 |
| classify 嵌套 Result 匹配、判空、提前释放与字段读取 | identifier，收窄后具名解构未接通 | 原样通过 | 通过，12 个输入 |

第一版原始首轮 1/3，收到诊断后两道题均在第二轮通过。修正后的原型复验原始首轮为 2/3。第二版新采集首轮 3/3。题目相同，模型有采样波动，规范与工具同时变化。不能将差值归因于提示词，也不能用三道题判断语言已具备一般可用性。

- **规范缺口**。draft.1 提到短名可用，但遗漏模块限定构造器是否合法。draft.2 的 S01 明确构造器使用唯一短名，符合现有解析器和绑定器。原实验失败记录保留。
- **实现缺口**。原 classify 答卷在 `if item == none { return 37 }` 后写 `val { head } = item`。字段规则与判空规则都允许该组合。现已在[分支原型](../program/narrowing/model.ts)接通并追踪解构别名的最后使用。增加反例验证缺失守卫、读取失效字段和读前释放都被拒绝。
- **题面范围**。草案示例已经展示过类似功能，测试覆盖迁移与组合能力。向前兼容、跨目录大型工程和没有规范上下文的表现仍未知。

[第一版输入快照](../program/conformance/draft1.json) · [原始首轮诊断](../program/conformance/baseline.json) · [第一版答卷](../program/conformance/results.jsonl) · [双检查器回放](../program/conformance/initial-score.jsonl) · [第二版答卷](../program/conformance/revision.jsonl) · [第二版评分](../program/conformance/score.jsonl)

## 本地复验

从 architecture/program 运行以下命令。第一行包括历史验收、当前 SPEC 的全部 Tenon 代码块、负例与两版模型回放。复验无需联网。最后四行会启动新的 pi 会话。

```bash
bash verify.sh
bun test conformance/spec.test.ts
bun conformance/replay.ts conformance/results.jsonl --legacy
bun conformance/replay.ts
trial=$(mktemp)
bun conformance/collect.ts "$trial"
bun conformance/repair.ts "$trial"
bun conformance/replay.ts "$trial"
```

普通结构体和方法使用 `bun check.ts --concise app.ten lib.ten`。借用程序按实验范围选择 `bun records/run.ts`、`bun projections/run.ts`、`bun optional/run.ts` 或 `bun narrowing/run.ts`，默认运行相应目录内置示例，入口签名固定。不能把单个入口不支持的语法直接判为违反规范。

## 0.x 如何评审设计

以下是建议的评审条件，尚未成为项目强制门禁。

1. **同一检查入口。** 同一组跨文件模块可同时使用点调用、带借用的 Result、匹配和解构，不再靠人工切换实验配置。统一字面量类型、构造器可见性和 view 返回拼写。
2. **可判定的语法和语义。** 补全词法、表达式优先级、类型推导边界、越界和溢出、清理失败规则。每条核心规则至少有一个正例和一个反例，明确哪些属于实现暂不支持。
3. **可追溯的变更。** 验证签名与来源扩大、枚举新增成员、同名扩展引入三类下游失效。新版本先归档旧规范与 Skill，再更新输入摘要并独立采集。保留旧诊断及回放，禁止修改历史答卷适配新规则。
4. **独立评审。** 由项目负责人确认核心范围、兼容承诺和保留项后再发布稳定文本。1.0.0 前只记录每版可观察语义，不承诺后续兼容。二进制接口及性能保证需要独立证据。

## 已有正反例清点

下表只清点仓库内已有的正反例，不新增示例，也不是冻结记录。路径均为相对仓库根的路径，并附测试名或标题便于打开核对；找不到可核对的条目写「没有找到」。

| 条款 | 正例 | 反例 |
| --- | --- | --- |
| S01 | [architecture/program/examples/catalog.ten](architecture/program/examples/catalog.ten)（`architecture/program/execution.test.ts` 的 `checked calls point to typed cross-module targets`） | [compiler/tests/modules.rs](compiler/tests/modules.rs) 的 `import_and_visibility` |
| S02 | [compiler/baseline/demo.ten](compiler/baseline/demo.ten)（`compiler/tests/driver.rs` 的 `no_backend_and_repeatable`） | [compiler/tests/driver.rs](compiler/tests/driver.rs) 的 `scopes_and_duplicate_locations` |
| S03 | [compiler/calls/buffer.ten](compiler/calls/buffer.ten)（`compiler/tests/calls.rs` 的 `call_abi_and_storage`） | [compiler/tests/calls.rs](compiler/tests/calls.rs) 的 `parameter_and_call_contracts` |
| S04 | [compiler/methods/model.ten](compiler/methods/model.ten)（`compiler/tests/methods.rs` 的 `direct_calls_and_static_mapping`） | [compiler/tests/methods.rs](compiler/tests/methods.rs) 的 `method_selection_precedes_mode_and_arity` |
| S05 | [compiler/flow/demo.ten](compiler/flow/demo.ten)（`compiler/tests/flow.rs` 的 `native_nested_control`） | [compiler/tests/flow.rs](compiler/tests/flow.rs) 的 `continuing_paths_must_agree_on_validity` |
| S06 | [compiler/views/demo.ten](compiler/views/demo.ten)（`compiler/tests/views.rs` 的 `root_survives_projection_and_alias`） | [compiler/tests/views.rs](compiler/tests/views.rs) 的 `rejects_resource_misuse` |
| S07 | [compiler/records/stream.ten](compiler/records/stream.ten)（`compiler/tests/records.rs` 的 `contract_preserves_field_identity`） | [compiler/tests/records.rs](compiler/tests/records.rs) 的 `detects_missing_duplicate_and_unknown_contracts` |
| S08 | [compiler/result/demo.ten](compiler/result/demo.ten)（`compiler/tests/result.rs` 的 `acyclic_calls_and_tagged_returns`） | [compiler/tests/result.rs](compiler/tests/result.rs) 的 `wrong_envelopes_and_mismatched_error_identity` |
| S09 | [architecture/program/narrowing/guard.ten](architecture/program/narrowing/guard.ten)（`architecture/program/narrowing/narrowing.test.ts` 的 `standalone examples and statement/value alternatives`） | [architecture/program/narrowing/narrowing.test.ts](architecture/program/narrowing/narrowing.test.ts) 的 `an absence path that falls through cannot justify a read after the join` |
| S10 | [SPEC.md](SPEC.md)（`architecture/program/frontend/frontend.test.ts` 的 `all SPEC blocks go through one API independent of file names and ordering`，该测试通过 `architecture/program/conformance/tasks.ts` 读取 SPEC.md 里的 tenon 代码块） | [architecture/program/frontend/frontend.test.ts](architecture/program/frontend/frontend.test.ts) 的 `core syntax catches malformed tokens, precedence and unrelated comparisons` |
| S11 | [architecture/program/linking/stream.ten](architecture/program/linking/stream.ten)（`architecture/program/linking/link.test.ts` 的 `renaming and changing input order preserve branch results and diagnostic ownership`） | [architecture/program/linking/link.test.ts](architecture/program/linking/link.test.ts) 的 `projection across expanded origins rejects an unchanged caller` |
| S12 | [architecture/program/conformance/spec.test.ts](architecture/program/conformance/spec.test.ts) 的 `archived draft inputs keep their recorded revision`（`conformance/draft1.json` 的 spec 与 skill 的 sha256 与 `conformance/results.jsonl` 每行 `revision` 相等，答卷只读） | [compiler/src/parse.rs](compiler/src/parse.rs) 的 `draft_scope_rejects_non_core_forms`（`class`、`protocol` 兼容拼写与显式生命周期 `<'a>` 诊断码 `grammar`，前缀 `try` 诊断码 `profile`） |

以下各项用于寻找下一轮实验，不阻止 0.x 继续迭代。

S12 补充边界见[资源安全验收](../program/safety/README.md)。参考解释器可验证循环与清理失败。[原生驱动](../../compiler/loops/README.md)已支持标量 while，跨轮修改外部字节缓冲区仍拒绝。宿主释放回调未进入语言核心。

<a id="冻结条件对照"></a>

## 迭代评审对照

下表只对照[0.x 如何评审设计](#0x-如何评审设计)的四条条件，不是冻结记录。四行均为「尚未满足」。

| 条件 | 状态 | 已核对事实 |
| --- | --- | --- |
| 同一检查入口 | 尚未满足 | [M8.53](../../compiler/modules/README.md) 及 M8.55 已对照 18 组构造器与工厂结果的声明身份，正序和逆序一致。包装结果及同名枚举仍需单独验证。[M8.54](../../compiler/records/README.md) 规定记录直接返回采用 `-> Frame`，旧写法两端均发出 redundant_view。直接字节借用保留 `-> view Bytes`。两端拒绝无目标使用的字符串字面量。跨模块借用记录转发在参考端仍受限。 |
| 可判定的语法和语义 | 尚未满足 | S12 的正例是归档答卷仍对得上 draft1 的哈希，见 `architecture/program/conformance/spec.test.ts` 的 `archived draft inputs keep their recorded revision`；S12 的反例是 `class`、`protocol` 兼容拼写、前缀 `try`、显式生命周期变量这四段非核心语法被拒绝，见 `compiler/src/parse.rs` 的 `draft_scope_rejects_non_core_forms`（`class`、`protocol` 与显式生命周期是 `grammar`，前缀 `try` 是 `profile`，消息是 `outside the current compiler subset`）。优先级见 `architecture/program/frontend/frontend.test.ts` 的 `core syntax catches malformed tokens, precedence and unrelated comparisons`（`1 < 2 < 3` 等被 `recognize` 拒绝）。越界字面量见 `compiler/tests/driver.rs` 的 `scopes_and_duplicate_locations`（`18446744073709551616` 的诊断码 `range`）。溢出见 `compiler/tests/native.rs` 的 `isolated_native_results`（`U64 overflow` 与 `U64 underflow` 的退出码都是 70）；该文件只在 macOS arm64 编译。[US-658 清理失败实验](../program/safety/cleanup.test.ts)已覆盖保留主错误与禁止重复释放。[原生同步文件关闭](../../compiler/stdio/README.md#文件关闭失败)已覆盖失败退出、截断和次级诊断，尚未验证跨调用存活的多个文件句柄。因此这一行仍是尚未满足。 |
| 可追溯的变更 | 尚未满足 | S11 的反例是 `architecture/program/linking/link.test.ts` 的 `projection across expanded origins rejects an unchanged caller`（来源扩大后拒绝未改的调用方）。签名从 read 改为 take 或 edit 见 `architecture/program/chains.test.ts` 的 `upgrades never synthesize a transfer or an edit, and spelling is not a semantic diff`（诊断码 `mode`）。新增枚举成员 Timeout 见 `compiler/tests/patterns.rs` 的 `enum_growth_and_origin_expansion_locate_different_uses`（诊断码 `exhaustive`）。同名扩展见 `compiler/tests/methods.rs` 的 `method_selection_precedes_mode_and_arity`（诊断码 `ambiguous_method`）。上述三处测试没有覆盖归档旧规范与 Skill，也没有覆盖独立采集。`architecture/program/conformance/replay.ts` 的 `replay` 在 `--legacy` 下用 `conformance/draft1.json` 的 spec 与 skill 哈希核对答卷 `revision`，并用 `conformance/baseline.json` 核对第一轮诊断；答卷只读、不写回。因此归档的旧规范、旧 Skill 和首轮诊断已由只读回放核对。独立采集仍未做。这一行仍是尚未满足 |
| 独立评审 | 尚未满足 | 负责人尚未确认 |
