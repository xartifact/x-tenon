# Tenon 原生编译器

**[Tenon 0.2.0 发行包与复验](release/0.2.0/README.md)** · [变更、升级步骤与已知边界](../CHANGELOG.md) · macOS arm64 / Linux x86_64

新源码首选 **`.ten`**，例如 [main.ten](examples/main.ten)。显式文件列表和 `Tenon.pkg` 可混用 `.tenon`、`.xt`、`.tn`、`.xtn`、`.tnn`、`.te`、`.xn` 和 `.t`。模块身份由 `module` 声明决定。既有源码和历史实验无需改名。 运行 `tenon build examples/main.ten --entry app.start -o demo`，程序退出码为 42。

**[0.2 会话内原生程序复用](bootstrap/product/execution/README.md)**　MS-089 显式使用 `tenon-contract --incremental --reuse-native main.ten`。只复用结构匹配的程序，按新快照绑定标量值，保留子进程隔离。

**[0.2 变化路径成本拆分](bootstrap/product/cost/README.md)**　MS-088 用 Tenon 一次打包检查输入。三模块六轮配对中，十次源码变化的中位总耗时从 2045 ms 降至 1576 ms。保留完整语义检查与 Clang -O1。

**[0.2 常驻语义内核](bootstrap/product/kernel/README.md)**　MS-087 在显式增量会话里复用已提交的声明和调用边表。Tenon 管理版本及双槽提交。同内容刷新不再新建进程或临时文件，内容变化仍完整检查。

**[0.2 共享语义节点与原生规划](bootstrap/product/shared/README.md)**　MS-086 每份变更只执行一次语义前端，Tenon 计算依赖失效、选择性执行与反例差分。双平台复现 22 条历史响应。

**[0.2 编辑后的增量契约会话](bootstrap/product/delta/README.md)**　MS-085 按已解析的调用关系重验契约，输出新增、消失、持续及退役反例。12 个有效版本与独立全量验证一致，35 个契约实例中复用 19 个。仅显式启用。

**[0.2 常驻验证与原生 JSON 证据](bootstrap/product/resident/README.md)**　MS-084 在同一进程中按请求重跑 256 个输入。Agent 可直接读取失败契约与影响区间。三例各运行三次，全部与完整证据一致。

**[0.2 全域验证与反例归并](bootstrap/product/compact/README.md)**　MS-083 默认跑完 256 个输入，按失败契约显示区间，支持复用已编译快照。Small 实测输入 Token 减少 86.2%，严格 JSON 正确数两组均为 5/9。

**[0.2 普通函数契约与自动边界](bootstrap/product/contracts/README.md)**　MS-082 在执行前检查可达观测的副作用。七个程序共采样 292 个输入，发现四个缺陷程序，覆盖完整枚举十个反例中的七个。

**[0.2 原生有限决策与行为契约](bootstrap/product/decision/README.md)**　MS-081 由 Tenon 前端枚举 94 个组合，21 个通过行为与历史记录一致。双平台生成的源码和观测证据逐字节相同。

**[0.2 多候选行为澄清](bootstrap/product/judgment/README.md)**　MS-080 覆盖 21 个可行行为。均分策略和带回退的 Small 都将平均澄清轮次从 3.00 降至 2.48，另测用户能回答哪些问题。

**[0.2 开放请求与按需澄清](bootstrap/product/inquiry/README.md)**　MS-079 用 8 条公开 PR 标题检验原文证据与编译器事实。按需调用由 24 次降至 9 次，事后唯一候选对照也全部通过。

**[0.2 原始声明与复合迁移](bootstrap/product/bundles/README.md)**　MS-078 用原限定名和最终名生成编译器验证过的改名与移动组合。受控样本中复合迁移从 9/12 提至 12/12，模型总 Token 增加。

**[0.2 多轮预览与单次授权](bootstrap/product/plans/README.md)**　MS-077 用编译器导出真实文件差异，独立审阅后交付。36 条模拟用户流程中，完整组正确交付 11/15，精简组 10/15，拒绝流程另计。

**[0.2 Agent 提案与只读澄清](bootstrap/product/evidence76/README.md)**　MS-076 核对用户原文、语义角色和快照。精简上下文后总 Token 降低 82.1%，两组均完成 12/18 次编辑，另测二选一澄清。

**[0.2 原文约束与参数绑定](bootstrap/product/constraints/README.md)**　MS-075 分开测量原文提取、Small 编号选择与授权宿主直提。自然改写仅命中 1/8，保留澄清路径。

**[0.2 候选操作与编号提交](bootstrap/product/choices/README.md)**　MS-074 支持按函数名查询候选，由 Agent 选择编号和参数。记录 Small 同题对照与全部失败样本。

**[0.2 五类语义操作与 Small 实测](bootstrap/product/general/README.md)**　MS-073 将依赖规划迁入 Tenon，支持在同一事务中改名、交换参数、提取函数、追加参数和跨模块移动。分别评估编译器耗时与 Agent 端到端成功率。

**[0.2 可组合语义事务](bootstrap/product/composition/README.md)**　MS-072 允许 Agent 一次提交多个改名与参数交换。Tenon 核对每项修改和整个引用图，编译成功后原子更新会话草稿。增量验证默认关闭。

**[0.2 函数体增量解析与多文件事务](bootstrap/product/transactions/README.md)**　MS-071 允许 Agent 从调用点发起重命名或参数交换。Tenon 生成修改，编译器验证整个候选，失败时保留原草稿。增量验证仍需显式开启。

**[0.2 增量解析、链接与 Agent 预算](bootstrap/product/increment/README.md)**　MS-070 在受限编辑中跳过未变函数体，函数日志不再写临时文件。按调用和修复链限制 Small 消耗，增量验证默认关闭。

**[0.2 函数级语义验证与 Agent 编辑协议](bootstrap/product/functions/README.md)**　MS-069 测量检查成本，允许会话选择性复用函数验证和生成结果。保留完整链接与冷编译对照，默认关闭。

**[0.2 编辑后的语义会话](bootstrap/product/overlay/README.md)**　MS-068 支持会话内草稿、有限的位置迁移与关系复用。记录真实 Small 连续修复及失败，类型和所有权仍完整验证。

**[0.2 常驻编译器与 Agent 语义会话](bootstrap/product/session/README.md)**　MS-067 在单快照内跨请求复用声明与调用索引，实测批量 CLI、完整会话与精简回复。磁盘事实缓存继续默认关闭。

**[0.2 批量语义查询与缓存规模实验](bootstrap/product/scale/README.md)**　MS-066 支持单快照多位置查询和可选聚合存储。以树、共享调用图及编译器自身对照，事实缓存默认关闭，1.0.0 前继续迭代。

**[0.2 跨快照事实复用与 Agent 成本](bootstrap/product/snapshots/README.md)**　MS-065 增加只读事实的跨快照复用，保留每次发布重验。36 次 pi Small 实验分别记录通过率、Token、时间和磁盘。默认关闭，1.0.0 前继续调整。

**[0.2 语义事实与变换证明](bootstrap/product/certificates/README.md)**　MS-064 为提取、移动和追加参数增加独立验证。宿主可按授权和语义范围决定是否免复核，发布成功后可复用验证时的编译产物。1.0.0 前继续迭代。

**[0.2 Tenon 原生语义变换](bootstrap/product/transforms/README.md)**　MS-063 已将函数提取、跨模块移动和追加参数迁移到 Tenon。按绑定、类型、访问模式和调用图检查允许的函数体，当时三项均保留外部复核。

**[0.2 语义变换的行为保持检查](bootstrap/product/verified/README.md)**　MS-062 增加独立验证与精确授权。12 条 Small 历史样本配对回放中，9 次授权迁移复编一致，3 次暂缓。当时函数提取、移动与追加参数仍需复核，1.0.0 前继续迭代。

**[0.2 语义编辑与原子发布](bootstrap/product/intent/README.md)**　新增 `tenon refactor`。宿主绑定组完成 6/6 次真实参数迁移。保留未通过的意图协议与跨平台行为记录，1.0.0 前继续迭代。

**[0.2 按需语义查询与跨文件开发](bootstrap/product/cross/README.md)**　新增 `tenon query`。两项真实 API 迁移在隔离副本完成双平台自编译。保留首轮失败与独立补测，1.0.0 前继续试验。

**[0.2 编译器证据与分层复核](bootstrap/product/tiers/README.md)**　新增 `review --evidence`，记录候选试验与修改行。实验宿主按需求和证据完整度选择 Small、Plan 或转交，1.0.0 前继续迭代。

**[0.2 可信基线恢复与批次大小实测](bootstrap/product/adaptive/README.md)**　四项自举回归在可信 C 产物完全一致时免模型暂存。无基线时评估短响应和自适应复核，1.0.0 前继续迭代。

**[0.2 编译器编辑与 Agent 复核实测](bootstrap/product/review/README.md)**　新增 `review` 与 `stage`。四项一批将 12 次调用降到 3 次，一次超时影响 4 项。保留显式批准，1.0.0 前继续试验。

**[0.2 修复行为与三组成本实测](bootstrap/product/behavior/README.md)**　新增 E4/E7 拼写建议。36 次 Small 对照中，去掉代码围栏后三组均通过行为测试，结构化诊断组输出 token 最少。保留候选设计，1.0.0 前继续迭代。

**[0.2 稳定函数身份与修复建议](bootstrap/product/revision/README.md)**　支持变长编辑和移动后的函数复用。Agent 可请求经过完整 C 生成验证的局部建议，默认不改源码。1.0.0 前保留迭代空间。

**[0.2 函数级复用与 Agent 诊断](bootstrap/product/loop/README.md)**　自举编译器可先绑定再复用已验证函数，按依赖签名失效。新增带源码快照的诊断协议及六模块修复盲测。接口均为候选。

**[0.2 自举开发循环](bootstrap/product/LOOP.md)**　独立 CLI 支持 JSON 诊断、本地包离线锁和跨工作树两阶段缓存。用 pi Small 对照真实编译器源码修复。1.0.0 前继续迭代。

**[0.2 独立 CLI](bootstrap/product/RESULTS.md)**　支持多模块直接构建。macOS arm64 和 Linux x86_64（Docker 仿真）已分别验证二代、三代逐字节一致。[使用方式](bootstrap/product/README.md)

**[0.2.0 自举验证](bootstrap/emit/SELFHOST.md)**　Tenon 已能连续编译自身。在 macOS arm64 上，第二代与第三代的 C 代码和可执行文件均逐字节一致。当前自举子集可用已有 Tenon 或生成的 C 启动，完整 Rust 工具链仍用于产品功能和外部差分。

[分支与循环所有权](bootstrap/branches/README.md) · [视图范围与写入](bootstrap/ranges/README.md) · [原生代码生成](bootstrap/emit/README.md) · [访问模式](bootstrap/access/README.md) · [标量推导](bootstrap/scalars/README.md) · [比较语法与诊断](bootstrap/comparison/README.md) · [跨文件函数绑定](bootstrap/links/README.md) · [局部名称绑定](bootstrap/bindings/README.md) · [语句块与错误恢复](bootstrap/blocks/README.md) · [函数体表达式](bootstrap/expr/README.md) · [显式定长存储](bootstrap/storage/README.md) · [跨文件迁移复验](bootstrap/migration/README.md) · [Tenon 自行建表](bootstrap/tree/README.md) · [扩展激活诊断](bootstrap/diagnostics/README.md) · [公开方法清单](bootstrap/exports/README.md) · [导入名称索引](bootstrap/names/README.md) · [扩展方法激活](bootstrap/activation/README.md) · [模块头与导入](bootstrap/header/README.md) · [Tenon 词法器与自举差分](bootstrap/README.md) · [构建模式与实测](profiles/README.md) · [文件关闭失败](stdio/README.md#文件关闭失败) · [0.2.0 自举目标和 0.x 迭代规则](../EVOLUTION.md)。下方 M8 各片的冻结条件仅保留为历史记录。

[原生循环](loops/README.md)支持标量变量更新、嵌套和提前返回，包含 Small 首答与反例修复。[动态扫描基准](loops/bench/README.md)比较六语言运行吞吐量和峰值内存。

## 存储

[内容寻址存储](store/README.md)按产物字节的完整 SHA-256 保存对象，输出为对象的硬链接。限制如下：

- 相同可执行文件只存一份，两个输出是同一 inode。
- 锁不一致或对象缺失时不创建输出。
- 一批四个输出全部成功，或全部不留。独立进程只有失败的那一条不发布。
- 改一个函数后的对象键、快照和退出码与空库全量构建相同。源未变时不新增对象。
- 回收只删除锁没有指向的 64 位十六进制普通文件。临时目录保留。输出硬链接不是引用根。锁对象缺失时不删除其他对象。

## M5 接入验收

[查询](query/README.md)、[预览](preview/README.md)、[修复](apply/README.md)、[证明](prove/README.md)与 [Agent 回放](agent/README.md)已接入；Small 样本 3，通过 0。

[M4.5 静态方法与受约束泛型](methods/README.md)已运行原版三模块程序，覆盖扩展冲突和协议字段映射。

[M4.4 嵌套匹配与判空](patterns/README.md)支持包装视图记录、枚举穷尽检查和分支清理。

[M4.3 视图记录与逐字段来源](records/README.md)支持跨模块借用返回、具名解构和来源扩大检查。

[M4.2 跨函数参数与资源存储](calls/README.md)支持标量、只读借用、独占写入和所有权移交。

[M4.1 多文件快照与模块导入](modules/README.md)支持显式文件列表、跨模块无参调用和错误声明身份检查。

[六语言基准与复跑入口](result/wide/README.md)覆盖 Tenon、Go、Rust、Zig、C 和 C++。

[M3.5 可选标量与 Result](result/README.md)已支持同模块无参查询、惰性回退和错误传播。

[M3.4 分支与原生清理跟踪](flow/README.md)覆盖提前返回与分支合流。

[M3.3 原地写入与移交](edit/README.md)提供实验字节接口和同机基准。

[M3 单函数只读切片](views/README.md)已进入原生编译器。

[Phase 3B 原生构建与运行](native/README.md)已交付。以下为 M1 的功能和测量记录。

Phase 3A · MS-041 · US-647 · TASK-1936–1940 · [路线图](../ROADMAP.md) · [宿主基线](baseline/README.md) · [语言规范](../SPEC.md)

在 x-tenon 根目录运行。构建需要 Rust 2024 工具链。首次构建可能下载锁文件中的依赖。直接执行生成的 tenon 无需 Bun、模型或 LLVM。

```bash
cargo build --locked --manifest-path compiler/Cargo.toml
compiler/target/debug/tenon check compiler/baseline/demo.ten --format json
bash compiler/verify.sh
```

以上路径使用 Cargo 的默认 target 目录。最后一行是离线验收，另需 Bun、rustfmt、Clippy、shasum 和已缓存的依赖。

标准输出、标准错误、命令行参数与读取文件的[本机构建并运行](stdio/README.md#本机构建并运行)步骤使用已安装的 Rust 与系统 clang，带 `--offline --locked`。Darwin arm64 的 `verify.sh` 会复跑这个扫描程序。

## beta 缺口

最新 [M8.51 Agent 验收](agent/v2/README.md) 保留 M5.5 历史成绩 0/3，并加入新协议和单语句修复实测 3/3。下文按阶段记录当时证据。

M7 的扫描复跑只在这一台 Darwin arm64 上取证。`compiler/stdio/scan-expect.txt` 有五行，非 root 比对这五行；`id -u` 为 0 时跳过说明写到标准错误，只比对前四行。截断、双读、提前退出、参数和标准输出在 `compiler/tests/stdio.rs`，由 `cargo test` 覆盖。没有第二台机器的结果。第二目标仍是路线图里的候选 Linux x86_64，尚未执行。

`architecture/types/spec-review.md` 的冻结条件还不是强制门禁。本片不冻结语言，不补正反例。Agent 回放仍是已记录的 0/3，不重新采集。

细节见[标准库本机取证与限制](stdio/README.md)与[语言规范评审与实现覆盖](../architecture/types/spec-review.md)。

M8.5 已连接机器的系统记录（非回放；Tenon 测试没有在这些机器上运行）：

```
$ hc exec --on x99 -- uname -sm
Linux x86_64
exit 0

$ hc exec --on dp20pro -- uname -sm
Linux x86_64
exit 0

$ hc exec --on 5090 -- uname -sm
Linux x86_64
exit 0

$ hc exec --on tpx201 -- uname -sm
Linux x86_64
exit 0

$ hc exec --on x99 -- rustc -V
rustc 1.92.0 (ded5c06cf 2025-12-08)
exit 0

$ hc exec --on x99 -- cargo -V
cargo 1.92.0 (344c4567c 2025-10-21)
exit 0

$ hc exec --on x99 -- clang --version
{"error":{"hint":"","kind":"spawn_failed","message":"cannot start clang: No such file or directory (os error 2)"}}
exit 1
```

x99 家目录没有名为 `x-tenon` 的目录。Linux x86_64 回放没有执行。

M8.6 只查找已有 clang（非回放；没有在这些机器上构建或运行 Tenon，Linux x86_64 回放没有执行）：

```
$ hc exec --on dp20pro -- rustc -V
rustc 1.100.0 (0ef1bc386 2026-11-09) (Arch Linux rust 1:1.100.0-1)
exit 0

$ hc exec --on dp20pro -- cargo -V
cargo 1.100.0 (3acc79c0c 2026-11-05) (Arch Linux rust 1:1.100.0-1)
exit 0

$ hc exec --on dp20pro -- clang --version
clang version 23.1.5
exit 0

$ hc exec --on 5090 -- rustc -V
rustc 1.97.1 (8bab26f4f 2026-07-14)
exit 0

$ hc exec --on 5090 -- cargo -V
cargo 1.97.1 (c980f4866 2026-06-30)
exit 0

$ hc exec --on 5090 -- clang --version
{"error":{"hint":"","kind":"spawn_failed","message":"cannot start clang: No such file or directory (os error 2)"}}
exit 1

$ hc exec --on tpx201 -- rustc -V
{"error":{"hint":"","kind":"spawn_failed","message":"cannot start rustc: No such file or directory (os error 2)"}}
exit 1

$ hc exec --on tpx201 -- cargo -V
{"error":{"hint":"","kind":"spawn_failed","message":"cannot start cargo: No such file or directory (os error 2)"}}
exit 1

$ hc exec --on tpx201 -- clang --version
{"error":{"hint":"","kind":"spawn_failed","message":"cannot start clang: No such file or directory (os error 2)"}}
exit 1

$ hc exec --on x99 -- bash -lc 'command -v clang; clang --version'
bash: line 1: clang: command not found
exit 127
```

只有 dp20pro 的默认 PATH 有 clang。5090 与 tpx201 的默认 PATH 找不到 clang；tpx201 也找不到 rustc 与 cargo。x99 的登录 shell 同样找不到 clang。没有安装任何软件，没有在这些机器上构建或运行 Tenon，Linux x86_64 回放没有执行。

M8.7 在 dp20pro 离线构建成功，但扫描程序构建被平台检查拒绝（非回放；Linux x86_64 回放没有执行）：

```
$ tar czf - compiler/Cargo.toml compiler/Cargo.lock compiler/src compiler/stdio/scan.ten | ssh tailscale.dp20pro.local 'rm -rf /tmp/tenon-m87 && mkdir -p /tmp/tenon-m87 && tar xzf - -C /tmp/tenon-m87'

$ ssh tailscale.dp20pro.local 'cd /tmp/tenon-m87/compiler && cargo build --offline --locked'
   Compiling tenon v0.1.0-dev (/tmp/tenon-m87/compiler)
    Finished `dev` profile [unoptimized] target(s) in 5.65s
exit 0

$ ssh tailscale.dp20pro.local 'cd /tmp/tenon-m87 && ./compiler/target/debug/tenon build compiler/stdio/scan.ten --entry demo.start -o /tmp/tenon-m87/scan'
{"entry":"demo.start","error":{"code":"toolchain","message":"expected macOS arm64"},"file":"compiler/stdio/scan.ten","snapshot":"sha256:353b32515ee5467e56923de8fab6b9a58c39802cd5629cea06f4c98e13907c1e","status":"build_error"}
exit 4
```

`tenon build` 在 `src/native.rs` 的 `Toolchain::detect` 要求 `macos` 与 `aarch64`，dp20pro 为 Linux x86_64，故未生成 `/tmp/tenon-m87/scan`。仅构建步骤成功；五次运行未执行，因此没有扫描程序输出，不是完整验收，`verify.sh` 没有跑。该限制不在本片修改范围。

编译、磁盘和运行的既有对照在[六语言基准](result/wide/README.md)，本片不重测。M1 的编译器构建成本仍是下文[验收记录](#验收记录)已有的那句实测，此处不再抄数字。

Small 的原始记录是 `baseline/score.jsonl`、`native/score.jsonl`、`result/score.jsonl`、`agent/score.jsonl`；其中只有 `agent/score.jsonl` 已验收记为 0/3，其余三份不复述通过率。这些记录都不是 Linux x86_64，第二目标仍未执行。

## 如何读 M1 单文件结果

[驱动](src/main.rs)一次读取一个 UTF-8 文件，输出一份 JSON。省略 --format json 结果相同。[快照](src/lib.rs)持有不可变文本、行索引和原始内容的 SHA-256。file 单独标识输入路径，同内容换路径不会改变 snapshot。该摘要不包含工具版本，不能单独作为缓存有效性依据。

| 退出码 | status | 结果 |
|---|---|---|
| 0 | ok | hir 包含模块和按声明顺序排列的函数 |
| 1 | invalid | 首个语法、名称、范围或类型错误 |
| 2 | unsupported | 超出 M1 支持范围，不能据此推断程序是否合法 |
| 3 | input_error | 参数、路径、文件读取或 UTF-8 错误，尚无快照 |

源码诊断中的 line 和 column 从 1 开始，列按 Unicode 标量计。span 是从 0 开始、右端不含的 UTF-8 字节区间，重复声明附 related 原始区间。错误时不导出部分 HIR。当前在首个问题处停止，尚未实现多错误恢复。

[解析器](src/parse.rs)支持单模块内多个无参函数、可选 pub、显式 U64 和 Bool 返回、val、标量字面量、局部引用和左结合加减。每个函数以 return 表达式结束。[类型检查](src/hir.rs)按函数隔离局部绑定，初始化表达式不能读取尚未定义的绑定。每个函数的 values 索引从 0 开始，引用指向先前定义，output 指向返回值。整数按十进制字符串传输，避免 JavaScript 丢失精度。

[示例](baseline/demo.tenon)的 values 依次为整数 40、绑定 base、读取绑定、整数 2 和加法。output 为 4，代表最后一个操作的索引。M1 不执行该加法。越界字面量静态拒绝，运行时算术溢出将由 M2 处理。var、参数、调用、复合类型、导入及控制流仍在支持集之外。完整语言实验仍可通过 [Bun 入口](../check.ts)运行。

## 验收记录

- [离线脚本](verify.sh)检查格式、Clippy、9 项 Rust 测试、[14 个静态差分样例](baseline/cases.jsonl)及 Small 回放。子进程清空 PATH。7 个静态通过、6 个非法、1 个暂不支持。参考解释器单独核对运行结果。macOS 上 otool -L 仅显示 libSystem。
- [Small 题目与评分](baseline/small.ts)固定 draft.3、EBNF 和项目 Skill。系统 pi 使用 x-herald/Small、high，禁工具，独立执行同一道双函数修复题三次。检查最大整数、名称、减法顺序、布尔返回和引用绑定，再用参考解释器核对两项结果。[首轮 3/3](baseline/score.jsonl)，[原始记录](baseline/small.jsonl)。没有触发修复轮次，不能据此评估自主修复率或复杂任务通过率。
- [实测](baseline/measure.json)使用本机 macOS arm64、Rust 1.100.0、dev 构建，关闭调试信息和增量，依赖已缓存。临时工作区空 target 构建 2.720 秒，无变更 29.3 毫秒，修改驱动一处错误文案后 140.2 毫秒，各一次。二进制 1,083,040 字节，target 占 54,096 KiB。检查 demo 首次 406.8 毫秒，随后 20 次中位数 2.49 毫秒、P95 5.32 毫秒。含进程创建和输出，不代表大型项目表现。用 [测量脚本](baseline/measure.ts)在 compiler 目录运行 `bun baseline/measure.ts` 可重新采样。

M1 只验证静态检查。M2 已接入控制流验证和原生代码生成。

M8.8 在 dp20pro（Linux x86_64）用系统 clang 核对 C 布局并构建扫描程序（非回放，不是 `verify.sh` 结果；Linux x86_64 回放没有执行）：

```
$ ssh tailscale.dp20pro.local 'printf "#include <stdio.h>\n#include <stddef.h>\n#include <sys/stat.h>\nint main(void){printf(\"%zu %zu %zu\n\", offsetof(struct stat, st_mode), offsetof(struct stat, st_size), sizeof(struct stat)); return 0;}" > /tmp/tenon-stat-probe.c && clang /tmp/tenon-stat-probe.c -o /tmp/tenon-stat-probe && /tmp/tenon-stat-probe'
24 48 144
exit 0

$ ssh tailscale.dp20pro.local 'cd /tmp/tenon-m87/compiler && cargo build --offline --locked'
    Finished `dev` profile [unoptimized] target(s) in 5.71s
exit 0

$ ssh tailscale.dp20pro.local 'cd /tmp/tenon-m87 && ./compiler/target/debug/tenon build compiler/stdio/scan.ten --entry demo.start -o /tmp/tenon-m87/scan'
{"clang":"clang version 23.1.5","entry":"demo.start","file":"compiler/stdio/scan.ten","output":"/tmp/tenon-m87/scan","sdk":"","snapshot":"sha256:353b32515ee5467e56923de8fab6b9a58c39802cd5629cea06f4c98e13907c1e","status":"ok","target":"x86_64-pc-linux-gnu","trace_cleanup":false}
exit 0
```

三个数为 `offsetof(struct stat, st_mode)` = 24、`offsetof(struct stat, st_size)` = 48、`sizeof(struct stat)` = 144，满足 24、48、不超过 144 的前置条件。`Toolchain::detect` 现接受 Linux x86_64；该机器无 SDK，`clang` 不传 `-isysroot`，仍传 `-target`。读取文件的 Linux IR 使用 `__errno_location`、`st_mode` 偏移 24、`st_size` 偏移 48；macOS IR 与检测未变。

五次实际输出：

```
[1] exit=0 stdout=abc stderr=
[2] exit=0 stdout= stderr=
[3] exit=3 stdout= stderr=missing file
[4] exit=4 stdout= stderr=unreadable file
[5] exit=4 stdout= stderr=unreadable file
```

运行后已恢复 `denied.txt` 权限。这是 Linux x86_64 本机一次取证，不是 `verify.sh` 结果，也不是回放；US-654 与 MS-048 未完成。

M8.9 在 dp20pro（Linux x86_64）的 `/tmp/tenon-m87/compiler` 只跑库测试（非回放，不是 `verify.sh` 结果；Linux x86_64 回放没有执行）：

```
$ hc exec --on dp20pro --cwd /tmp/tenon-m87/compiler --timeout 600 cargo test --offline --locked --lib
test result: ok. 8 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
```

这是库单元测试结果，不含 `compiler/tests` 下的集成测试，也不是完整回放；US-654 与 MS-048 未完成。

M8.10 在 dp20pro（Linux x86_64）的 `/tmp/tenon-m87/compiler` 跑集成测试（同步本地 `compiler` 排除 `target`，沿用远程已有 `target`；非回放，不是 `verify.sh` 结果；Linux x86_64 回放没有执行），退出码 101，1 条失败：

```
$ ssh tailscale.dp20pro.local 'cd /tmp/tenon-m87/compiler && cargo test --offline --locked --tests'
unittests src/lib.rs
test result: ok. 8 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
unittests src/main.rs
test result: ok. 0 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
tests/apply.rs
test result: ok. 5 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.02s
tests/calls.rs
test result: ok. 3 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
tests/driver.rs
test result: ok. 4 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.01s
tests/edit.rs
test result: ok. 4 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.07s
tests/flow.rs
test result: ok. 5 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.01s
tests/methods.rs
test result: ok. 4 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
tests/modules.rs
test result: ok. 6 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.02s
tests/native.rs
test result: ok. 0 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
tests/patterns.rs
test result: ok. 5 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
tests/preview.rs
test result: ok. 6 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.02s
tests/prove.rs
test result: ok. 8 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
tests/query.rs
test result: ok. 4 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.04s
tests/records.rs
test result: ok. 6 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
tests/result.rs
test result: ok. 4 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
tests/stdio.rs
test result: FAILED. 15 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.15s
tests/store.rs
test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
tests/views.rs
test result: ok. 5 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
```

`tests/stdio.rs` 共运行 16 条，失败 1 条：`read_truncated_file_reports_truncated_file`，首条断言 `assert!(build.status.success(), "{build:?}")`（`tests/stdio.rs:59:5`）失败，`clang -dynamiclib` 在 Linux x86_64 上报 `undefined reference to main`，动态库未生成。该失败照实记录，未改测试或期望。这是集成测试本机一次执行记录，不是 `verify.sh`，也不是完整回放；US-654 与 MS-048 未完成。完整输出见 `/tmp/tenon-m810-evidence.md`。

M8.11 让 `read_truncated_file_reports_truncated_file` 的零读取库在 Linux 装入：macOS 仍用 `__DATA,__interpose`、`clang -dynamiclib` 与 `DYLD_INSERT_LIBRARIES`；Linux 改用同名 `read` 返回 0、`clang -shared -fPIC` 与 `LD_PRELOAD`。断言不变：标准输出空，标准错误 `truncated file`，退出码 5。本机 macOS 与 dp20pro（Linux x86_64）各跑 `cargo test --offline --locked --test stdio`：

```
$ cargo test --offline --locked --manifest-path compiler/Cargo.toml --test stdio
test result: ok. 16 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 1.52s

$ hc exec --on dp20pro --cwd /tmp/tenon-m87/compiler cargo test --offline --locked --test stdio
test result: ok. 16 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.20s
```

这是本机与 dp20pro 各一次集成测试记录，不是 `verify.sh`，也不是完整回放；US-654 与 MS-048 未完成。完整输出见 `/tmp/tenon-m811-evidence.md`。
M8.12 在 dp20pro（Linux x86_64）的 `/tmp/tenon-m87/compiler` 重跑全部集成测试（同步本地 `compiler` 排除 `target`，沿用远程已有 `target`；非回放，不是 `verify.sh` 结果；Linux x86_64 回放没有执行），退出码 0，各 `test result` 行全为通过（`tests/native.rs` 为 0 条、`tests/store.rs` 为 1 条跳过桩，均为既有行为）：

```
$ cargo test --offline --locked --tests
unittests src/lib.rs: test result: ok. 8 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
unittests src/main.rs: test result: ok. 0 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
tests/apply.rs: test result: ok. 5 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.02s
tests/calls.rs: test result: ok. 3 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
tests/driver.rs: test result: ok. 4 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.01s
tests/edit.rs: test result: ok. 4 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.07s
tests/flow.rs: test result: ok. 5 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.01s
tests/methods.rs: test result: ok. 4 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
tests/modules.rs: test result: ok. 6 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.01s
tests/native.rs: test result: ok. 0 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
tests/patterns.rs: test result: ok. 5 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
tests/preview.rs: test result: ok. 6 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.02s
tests/prove.rs: test result: ok. 8 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
tests/query.rs: test result: ok. 4 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.04s
tests/records.rs: test result: ok. 6 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
tests/result.rs: test result: ok. 4 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
tests/stdio.rs: test result: ok. 16 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.22s
tests/store.rs: test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
tests/views.rs: test result: ok. 5 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
```

这是集成测试一次执行记录，不是 `verify.sh`，也不是完整回放；US-654 与 MS-048 未完成。完整输出见 `/tmp/tenon-m812-evidence.md`。

M8.13 在 dp20pro（Linux x86_64）对同步后的 `/tmp/tenon-m87/compiler`（同步本地 `compiler` 排除 `target`，保留远程已有 `target`）只运行一次 `bash /tmp/tenon-m87/compiler/verify.sh`。退出码 101，停在 `cargo clippy --offline --locked --all-targets -- -D warnings`：`src/native.rs:837:9` 未使用导入 `super::*` 触发 `-D warnings` 编译失败。脚本停在此处，后续 `cargo test`、`cargo build` 与各基线比对未执行；Darwin arm64 段落未执行到，不记为通过。这不是完整回放，US-654 与 MS-048 未完成。完整输出见 `/tmp/tenon-m813-evidence.md`。
M8.14 给四处仅 Linux 上未使用的测试导入加上与既有测试相同的 `#[cfg(all(target_os = "macos", target_arch = "aarch64"))]`：`src/native.rs` 的 `mod tests` 内 `use super::*;`；`tests/modules.rs` 的 `native`（`mir` 保留）；`tests/patterns.rs` 的 `mir` 与 `native`（`SCALE` 保留）；`tests/methods.rs` 的 `const SCALE`（`mir` 与 `native` 保留）。未删测试，未用 `allow`。独立复跑时同一条 clippy 还拒绝了 `modules.rs` 的 `native`、`patterns.rs` 的 `mir` 与 `native`、`methods.rs` 的 `SCALE`。本机 macOS 运行 `cargo clippy --offline --locked --manifest-path compiler/Cargo.toml --all-targets -- -D warnings` 退出码 0。同步 `compiler`（`rsync -az --exclude target/`，保留远程 `target`）到 dp20pro 的 `/tmp/tenon-m87/compiler/` 后只运行一次 `bash /tmp/tenon-m87/compiler/verify.sh`，退出码 1，停在 `cargo fmt --check`（`tests/modules.rs` 的 `use tenon::native;` 与合并导入的排序）。后续步骤与 Darwin arm64 段落均未执行到，不记为通过。这不是完整回放，US-654 与 MS-048 未完成。完整输出见 `/tmp/tenon-m814-evidence.md`。

M8.15 在本机只运行 `cargo fmt --manifest-path compiler/Cargo.toml`（退出码 0），仅重排 `compiler/tests/modules.rs` 一处导入：`#[cfg(all(target_os = "macos", target_arch = "aarch64"))] use tenon::native;` 排到 `use tenon::{Snapshot, check_files, mir};` 之前，其余文件未改。本机 `cargo fmt --manifest-path compiler/Cargo.toml --check` 退出码 0，`cargo clippy --offline --locked --manifest-path compiler/Cargo.toml --all-targets -- -D warnings` 退出码 0。同步 `compiler`（`rsync -az --exclude target/`，保留远程 `target`）到 dp20pro 的 `/tmp/tenon-m87/compiler/` 后只运行一次 `bash /tmp/tenon-m87/compiler/verify.sh`，退出码 1，停在 `bun baseline/compare.ts "$cli" | diff -u baseline/cases.jsonl -`：`Cannot find module '../../architecture/program/frontend/check' from '/tmp/tenon-m87/compiler/baseline/compare.ts'`。脚本此前 `cargo fmt --check`、`cargo clippy`、`cargo test`、`cargo build` 均过；停在基线比对后，其后的 `shasum`、各 replay 与 Darwin arm64 段落均未执行到，不记为通过。这不是完整回放，US-654 与 MS-048 未完成。完整输出见 `/tmp/tenon-m815-evidence.md`。

M8.16 按设计文档同步所需源码到 dp20pro 的 `/tmp/tenon-m87/`，使 `architecture/` 与 `compiler/` 并列：`architecture/` → `/tmp/tenon-m87/architecture/`，`SPEC.md`、`grammar.ebnf` → `/tmp/tenon-m87/`，`.pi/skills/tenon/SKILL.md` → `/tmp/tenon-m87/.pi/skills/tenon/`，`compiler/`（`rsync -az --exclude target/`，保留远程 `target`）→ `/tmp/tenon-m87/compiler/`。均未修改 `SPEC.md`、`grammar.ebnf`、`.pi/skills/`、`verify.sh`、Rust 源码或任何对照文件。同步后远程存在 `architecture/program/frontend/check.ts` 与 `compiler/target`。随后只运行一次 `bash /tmp/tenon-m87/compiler/verify.sh`，退出码 127，停在 `verify.sh` 第 11 行 `shasum -a 256 -c baseline/small.sha256`：`shasum: command not found`。脚本在到达该行前已通过 `cargo fmt --check`、`cargo clippy --offline --locked --all-targets -- -D warnings`、`cargo test --offline --locked`、`cargo build --offline --locked` 与 `bun baseline/compare.ts "$cli" | diff -u baseline/cases.jsonl -`。停住后其后的步骤未执行，Darwin arm64 段落未执行到、不记为通过。这不是完整回放，US-654 与 MS-048 未完成。完整输出见 `/tmp/tenon-m816-evidence.md`。

M8.17 在 dp20pro 上确认默认非登录 `PATH` 仍找不到 `shasum`（`command -v shasum` 无输出），`/usr/bin/core_perl/shasum` 存在且可执行，并在 `/tmp/tenon-m87/compiler` 下通过 `baseline/small.sha256` 校验（`baseline/small.jsonl: OK`）。随后只运行一次 `ssh -o BatchMode=yes tailscale.dp20pro.local 'PATH="/usr/bin/core_perl:$PATH" bash /tmp/tenon-m87/compiler/verify.sh'`，仅把已有的 `/usr/bin/core_perl` 加进该进程的 `PATH`：退出码 0，没有停住的命令。标准错误打印两行跳过：`M2 native replay requires macOS arm64; skipped` 与 `stdio scan rerun requires Darwin arm64; skipped`，并打印 `agent/replay.ts` 的汇总 `{"passed":0,"total":3}`（与基线一致，比对通过）。Darwin arm64 段落未执行、不记为通过。未安装软件，未做符号链接，未改 `verify.sh`、基线、`SPEC.md`、`grammar.ebnf`、`.pi/skills`、Rust 源码或任何对照文件。退出码 0 只表示这次加了已有 `shasum` 之后的脚本结果；默认非登录 `PATH` 仍然找不到 `shasum`，这不是完整回放，US-654 与 MS-048 未完成。完整输出见 `/tmp/tenon-m817-evidence.md`。

M8.18 在 `compiler/verify.sh` 与 `compiler/result/wide/run.sh` 加入同一 `checksum` 函数（有 `shasum` 用 `shasum -a 256`，否则用 `sha256sum`）。`verify.sh` 中 13 处 `shasum -a 256` 改为 `checksum`；`run.sh` 只改无参数分支的 `data.sha256` 校验，`--measure` 分支未动；未改任何 `.sha256` 文件、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`。本机运行 `bash compiler/verify.sh`，退出码 0。随后以 `rsync -az --exclude target/` 同步 `compiler/` 到 `/tmp/tenon-m87/compiler/` 并保留远程 `target`；在 dp20pro 上以非登录 ssh 确认 `command -v shasum` 无输出，只运行一次 `bash /tmp/tenon-m87/compiler/verify.sh`，退出码 0（由 `sha256sum` 分支完成校验），无停住命令。标准错误打印两行跳过：`M2 native replay requires macOS arm64; skipped` 与 `stdio scan rerun requires Darwin arm64; skipped`，并打印 `agent/replay.ts` 的汇总 `{"passed":0,"total":3}`（与基线一致，比对通过）。远程退出码 0 只表示默认非登录 `PATH` 下这次脚本的结果；扫描五行与 Darwin replay 仍未执行，Darwin 段落不记为通过，这不是完整回放，US-654 与 MS-048 未完成。完整输出见 `/tmp/tenon-m818-evidence.md`。
M8.19 去掉 `compiler/verify.sh` 末尾扫描五行的 Darwin arm64 判断和 `stdio scan rerun requires Darwin arm64; skipped` 跳过行，保留 `id -u` 为 0 时只比对前四行的逻辑；未动 `M2 native replay`、`views`、`edit`、`flow`、`result`、`modules`、`calls`、`records`、`patterns`、`methods`、`integration` 的 Darwin 判断，未改 `stdio/scan-expect.txt`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`。本机运行 `bash compiler/verify.sh`，退出码 0。以 `rsync -az --exclude target/` 同步 `compiler/` 到 `/tmp/tenon-m87/compiler/` 并保留远程 `target`；在 dp20pro 上以非登录 ssh 确认 `command -v shasum` 无输出后只运行一次 `bash /tmp/tenon-m87/compiler/verify.sh`，退出码 0，无停住命令。标准错误只保留 `M2 native replay requires macOS arm64; skipped`，不再打印 `stdio scan rerun requires Darwin arm64; skipped`，并打印 `agent/replay.ts` 的汇总 `{"passed":0,"total":3}`。扫描五行已在 dp20pro 上执行比对；M2 与其余 Darwin replay 仍未执行，不记为通过，这不是完整回放，US-654 与 MS-048 未完成。完整输出见 `/tmp/tenon-m819-evidence.md`。

M8.20 在 dp20pro（Linux x86_64）的 `/tmp/tenon-m87/compiler` 用非登录 `ssh ... bash -s` 只运行一次 `sha256sum -c native/small.sha256` 与 `bun native/replay.ts target/debug/tenon | diff -u native/score.jsonl -`（`cd` 置于 bash 脚本内），退出码 0，标准输出仅 `native/small.jsonl: OK`，diff 为空。未修改 `native/score.jsonl` 或 `native/small.sha256`，未去 Darwin 判断，未运行 `verify.sh`。这只说明本次脚本外探测的 diff 为空，不是完整回放；`verify.sh` 中的 M2 Darwin arm64 判断仍在，Linux 上的验收脚本仍会跳过它，其余 Darwin replay 仍未执行。
M8.21 只去掉 `compiler/verify.sh` 中 M2 native replay 的 `if [[ "$(uname -sm)" == "Darwin arm64" ]]` 判断和 `M2 native replay requires macOS arm64; skipped` 跳过行，让 `checksum -c native/small.sha256` 与 `bun native/replay.ts "$cli" | diff -u native/score.jsonl -` 在所有平台执行；`views`、`edit`、`flow`、`result`、`modules`、`calls`、`records`、`patterns`、`methods`、`integration` 的 Darwin 判断、扫描五行与 `checksum` 函数未动，未改 `native/score.jsonl`、`native/small.sha256`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`。本机 `bash compiler/verify.sh` 退出码 0。以 `rsync -az --exclude target/` 同步 `compiler/` 到 `/tmp/tenon-m87/compiler/` 并保留远程 `target`；在 dp20pro 上以非登录 ssh 确认 `command -v shasum` 无输出后只运行一次 `bash /tmp/tenon-m87/compiler/verify.sh`，退出码 0，无停住命令，标准错误不再打印 `M2 native replay requires macOS arm64; skipped`；仍打印 `agent/replay.ts` 的汇总 `{"passed":0,"total":3}`（与基线一致，比对通过）。M2 的两条命令已在本次 Linux `verify.sh` 中执行并通过；其余 Darwin replay 仍未执行，不记为通过；这不是完整回放，US-654 与 MS-048 未完成。完整输出见 `/tmp/tenon-m821-evidence.md`。
M8.22 在 dp20pro（Linux x86_64）的 `/tmp/tenon-m87/compiler` 用非登录 `ssh ... bash -s` 只运行一次 `bun views/replay.ts target/debug/tenon | diff -u views/score.jsonl -`（`cd` 置于 bash 脚本内），退出码 0，diff 为空。未修改 `views/score.jsonl`、`views/small.jsonl`、`views/small.sha256`、`compiler/verify.sh`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`，未去掉 Darwin 判断，未运行 `verify.sh`。这只说明本次脚本外探测的 diff 为空，不是完整回放；`verify.sh` 中 `views` 的 Darwin 判断仍在，Linux 上的验收脚本仍会跳过它，`edit`、`flow`、`result`、`modules`、`calls`、`records`、`patterns`、`methods`、`integration` 仍未执行。完整输出见 `/tmp/tenon-m822-evidence.md`。
M8.23 只去掉 `compiler/verify.sh` 中 `views/replay.ts` 外的 `if [[ "$(uname -sm)" == "Darwin arm64" ]]` 判断，让 `bun views/replay.ts "$cli" | diff -u views/score.jsonl -` 在所有平台执行；`edit`、`flow`、`result`、`modules`、`calls`、`records`、`patterns`、`methods`、`integration` 的 Darwin 判断、M2、扫描五行与 `checksum` 函数未动，未改 `views/score.jsonl`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`。本机 `bash compiler/verify.sh` 退出码 0（rc=0）。以 `rsync -az --exclude target/` 同步 `compiler/` 到 `/tmp/tenon-m87/compiler/` 并保留远程 `target`；在 dp20pro 上以非登录 ssh 确认 `command -v shasum` 无输出（rc=1）后只运行一次 `bash /tmp/tenon-m87/compiler/verify.sh`，退出码 0（rc=0）。views 回放已在 Linux `verify.sh` 中执行并通过；其余 Darwin replay 仍未执行、不记为通过；不是完整回放，US-654 与 MS-048 未完成。完整输出见 `/tmp/tenon-m823-evidence.md`。

M8.24 在 dp20pro（Linux x86_64）的 `/tmp/tenon-m87/compiler` 用非登录 `ssh ... bash -s` 只运行一次 `bun edit/replay.ts target/debug/tenon | diff -u edit/score.jsonl -`（`cd` 置于 bash 脚本内），退出码 0，diff 为空。未修改 `edit/score.jsonl`、`edit/small.jsonl`、`compiler/verify.sh`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`，未去掉 Darwin 判断，未运行 `verify.sh`。这只说明本次脚本外探测的 diff 为空，不是完整回放；`verify.sh` 中 `edit` 的 Darwin 判断仍在，Linux 上的验收脚本仍会跳过它，`flow`、`result`、`modules`、`calls`、`records`、`patterns`、`methods`、`integration` 仍未执行。完整输出见 `/tmp/tenon-m824-evidence.md`。

M8.25 只去掉 `compiler/verify.sh` 中 `edit/replay.ts` 外的 `if [[ "$(uname -sm)" == "Darwin arm64" ]]` 判断，让 `bun edit/replay.ts "$cli" | diff -u edit/score.jsonl -` 在所有平台执行；`flow`、`result`、`modules`、`calls`、`records`、`patterns`、`methods`、`integration` 的 Darwin 判断、M2、views、扫描五行与 `checksum` 函数未动，未改 `edit/score.jsonl`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`。本机 `bash compiler/verify.sh` 退出码 0（rc=0）。以 `rsync -az --exclude target/` 同步 `compiler/` 到 `/tmp/tenon-m87/compiler/` 并保留远程 `target`；在 dp20pro 上以非登录 ssh 确认 `command -v shasum` 无输出（rc=1）后只运行一次 `bash /tmp/tenon-m87/compiler/verify.sh`，退出码 0（rc=0），无跳过行，仍打印 `{"passed":0,"total":3}`。edit 回放已在 Linux `verify.sh` 中执行并通过；`flow`、`result`、`modules`、`calls`、`records`、`patterns`、`methods`、`integration` 的 Darwin replay 仍未执行、不记为通过；不是完整回放，US-654 与 MS-048 未完成。完整输出见 `/tmp/tenon-m825-evidence.md`。

M8.26 在 dp20pro（Linux x86_64）的 `/tmp/tenon-m87/compiler` 用非登录 `ssh ... bash -s` 只运行一次 `bun flow/replay.ts target/debug/tenon | diff -u flow/score.jsonl -`（`cd` 置于 bash 脚本内），退出码 0，diff 为空。未修改 `flow/score.jsonl`、`flow/small.jsonl`、`compiler/verify.sh`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`，未去掉 Darwin 判断，未运行 `verify.sh`。这只说明本次脚本外探测的 diff 为空，不是完整回放；`verify.sh` 中 `flow` 的 Darwin 判断仍在，Linux 上的验收脚本仍会跳过它，`result`、`modules`、`calls`、`records`、`patterns`、`methods`、`integration` 仍未执行。完整输出见 `/tmp/tenon-m826-evidence.md`。

M8.27 只去掉 `compiler/verify.sh` 中 `flow/replay.ts` 外的 `if [[ "$(uname -sm)" == "Darwin arm64" ]]` 判断，让 `bun flow/replay.ts "$cli" | diff -u flow/score.jsonl -` 在所有平台执行；`result`、`modules`、`calls`、`records`、`patterns`、`methods`、`integration` 的 Darwin 判断、M2、views、edit、扫描五行与 `checksum` 函数未动，未改 `flow/score.jsonl`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`。本机 `bash compiler/verify.sh` 退出码 0（rc=0）。以 `rsync -az --exclude target/` 同步 `compiler/` 到 `/tmp/tenon-m87/compiler/` 并保留远程 `target`；在 dp20pro 上以非登录 ssh 确认 `command -v shasum` 无输出（rc=127）后只运行一次 `bash /tmp/tenon-m87/compiler/verify.sh`，退出码 0（rc=0），无跳过行，仍打印 `{"passed":0,"total":3}`。`flow` 回放已在 Linux `verify.sh` 中执行并通过；其余 Darwin replay 仍未执行、不记为通过；不是完整回放，US-654 与 MS-048 未完成。完整输出见 `/tmp/tenon-m827-evidence.md`。

M8.28 在 dp20pro（Linux x86_64）的 `/tmp/tenon-m87/compiler` 用非登录 `ssh ... bash -s` 只运行一次 `bun result/replay.ts target/debug/tenon | diff -u result/score.jsonl -`（`cd` 置于 bash 脚本内，未另给 jsonl 参数，脚本使用默认 `result/small.jsonl` 与 `result/repairs.jsonl`），退出码 0，标准输出与标准错误均为空，diff 为空。未修改 `result/score.jsonl`、`result/small.jsonl`、`result/repairs.jsonl`、`compiler/verify.sh`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`，未去掉 Darwin 判断，未运行 `verify.sh`。这只说明本次脚本外探测的 diff 为空，不是完整回放；`verify.sh` 中 `result` 的 Darwin 判断仍在，Linux 上的验收脚本仍会跳过它，`modules`、`calls`、`records`、`patterns`、`methods`、`integration` 仍未执行。完整输出见 `/tmp/tenon-m828-evidence.md`。


M8.29 只去掉 `compiler/verify.sh` 中 `result/replay.ts` 外的 `if [[ "$(uname -sm)" == "Darwin arm64" ]]` 判断，让 `bun result/replay.ts "$cli" | diff -u result/score.jsonl -` 在所有平台执行（未另给 jsonl 参数）；`modules`、`calls`、`records`、`patterns`、`methods`、`integration` 的 Darwin 判断、M2、views、edit、flow、扫描五行与 `checksum` 函数未动，未改 `result/score.jsonl`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`。本机 `bash compiler/verify.sh` 退出码 0（rc=0）。以 `rsync -az --exclude target/` 同步 `compiler/` 到 `/tmp/tenon-m87/compiler/` 并保留远程 `target`；在 dp20pro 上以非登录 ssh 确认 `command -v shasum` 无输出（rc=1）后只运行一次 `bash /tmp/tenon-m87/compiler/verify.sh`，退出码 0（rc=0），无跳过行，仍打印 `{"passed":0,"total":3}`。`result` 已进入 Linux 的 `verify.sh`；其余 Darwin replay 仍未执行、不记为通过；这不是完整回放，US-654 与 MS-048 未完成。完整输出见 `/tmp/tenon-m829-evidence.md`。

M8.30 在 dp20pro（Linux x86_64）的 `/tmp/tenon-m87/compiler` 用非登录 `ssh ... bash -s` 只运行一次 `bun modules/replay.ts target/debug/tenon | diff -u modules/score.jsonl -`（`cd` 置于 bash 脚本内，未另给 jsonl 参数），退出码 0，diff 为空。未修改 `modules/score.jsonl`、`compiler/verify.sh`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`，未去掉 Darwin 判断，未运行 `verify.sh`。这只说明本次脚本外探测的 diff 为空，不是完整回放；`verify.sh` 中 `modules` 的 Darwin 判断仍在，Linux 上的验收脚本仍会跳过它，`calls`、`records`、`patterns`、`methods`、`integration` 仍未执行。完整输出见 `/tmp/tenon-m830-evidence.md`。

M8.31 只去掉 `compiler/verify.sh` 中 `modules/replay.ts` 外的 `if [[ "$(uname -sm)" == "Darwin arm64" ]]` 判断，让 `bun modules/replay.ts "$cli" | diff -u modules/score.jsonl -` 在所有平台执行（未另给 jsonl 参数）；`calls`、`records`、`patterns`、`methods`、`integration` 的 Darwin 判断、M2、views、edit、flow、result、扫描五行与 `checksum` 函数未动，未改 `modules/score.jsonl`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`。本机 `bash compiler/verify.sh` 退出码 0（rc=0）。以 `rsync -az --exclude target/` 同步 `compiler/` 到 `/tmp/tenon-m87/compiler/` 并保留远程 `target`；在 dp20pro 上以非登录 ssh 确认 `command -v shasum` 无输出（rc=127）后只运行一次 `bash /tmp/tenon-m87/compiler/verify.sh`，退出码 0（rc=0），无跳过行，仍打印 `{"passed":0,"total":3}`。`modules` 已进入 Linux 的 `verify.sh`；其余 Darwin replay 仍未执行、不记为通过；这不是完整回放，US-654 与 MS-048 未完成。完整输出见 `/tmp/tenon-m831-evidence.md`。

M8.32 在 dp20pro（Linux x86_64）的 `/tmp/tenon-m87/compiler` 用非登录 `ssh -o BatchMode=yes tailscale.dp20pro.local bash -s` 只运行一次 `bun calls/replay.ts target/debug/tenon | diff -u calls/score.jsonl -`（`cd` 置于 bash 脚本内，未另给 jsonl 参数，脚本使用默认 `calls/raw.jsonl` 与 `calls/repairs.jsonl`），退出码 0，标准输出与标准错误均为空，diff 为空。未修改 `calls/score.jsonl`、`calls/raw.jsonl`、`calls/repairs.jsonl`、`compiler/verify.sh`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`，未去掉 Darwin 判断，未运行 `verify.sh`。这只说明本次脚本外探测的 diff 为空，不是完整回放；`verify.sh` 中 `calls` 的 Darwin 判断仍在，Linux 上的验收脚本仍会跳过它，`records`、`patterns`、`methods`、`integration` 仍未执行，US-654 与 MS-048 未完成。完整输出见 `/tmp/tenon-m832-evidence.md`。

M8.33 只去掉 `compiler/verify.sh` 中 `calls/replay.ts` 外的 `if [[ "$(uname -sm)" == "Darwin arm64" ]]` 判断，让 `bun calls/replay.ts "$cli" | diff -u calls/score.jsonl -` 在所有平台执行（未另给 jsonl 参数）；`records`、`patterns`、`methods`、`integration` 的 Darwin 判断、M2、views、edit、flow、result、modules、扫描五行与 `checksum` 函数未动，未改 `calls/score.jsonl`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`。本机 `bash compiler/verify.sh` 退出码 0（rc=0）。以 `rsync -az --exclude target/` 同步 `compiler/` 到 `/tmp/tenon-m87/compiler/` 并保留远程 `target`；在 dp20pro 上以非登录 ssh 确认 `command -v shasum` 无输出（rc=127）后只跑一次 `bash /tmp/tenon-m87/compiler/verify.sh`，退出码 0（rc=0），无跳过行；calls 已进入 Linux 的 `verify.sh`，其余 Darwin replay（`records`、`patterns`、`methods`、`integration`）仍未执行，`{"passed":0,"total":3}` 仍出现，这不是完整回放，US-654 与 MS-048 未完成。完整输出见 `/tmp/tenon-m833-evidence.md`。

M8.34 在 dp20pro（Linux x86_64）的 `/tmp/tenon-m87/compiler` 用非登录 `ssh -o BatchMode=yes tailscale.dp20pro.local bash -s` 只运行一次 `bun records/replay.ts target/debug/tenon | diff -u records/score.jsonl -`（`cd` 置于 bash 脚本内，未另给 jsonl 参数，脚本使用默认 `records/raw.jsonl` 与 `records/repairs.jsonl`），ssh 退出码 0（管道两段均 0），标准输出与标准错误均为空，diff 为空。未修改 `records/score.jsonl`、`records/raw.jsonl`、`records/repairs.jsonl`、`compiler/verify.sh`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`，未去掉 Darwin 判断，未运行 `verify.sh`。这只说明本次脚本外探测的 diff 为空，不是完整回放；`verify.sh` 中 `records` 的 Darwin 判断仍在，Linux 上的验收脚本仍会跳过它，`patterns`、`methods`、`integration` 仍未执行，US-654 与 MS-048 未完成。完整输出见 `/tmp/tenon-m834-evidence.md`。

M8.35 只去掉 `compiler/verify.sh` 中 `records/replay.ts` 外的 `if [[ "$(uname -sm)" == "Darwin arm64" ]]` 判断，让 `bun records/replay.ts "$cli" | diff -u records/score.jsonl -` 在所有平台执行（未另给 jsonl 参数）；`patterns`、`methods`、`integration` 的 Darwin 判断、M2、views、edit、flow、result、modules、calls、扫描五行与 `checksum` 函数未动，未改 `records/score.jsonl`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`。本机（工作目录 `/Users/binzhan/Documents/ChatGPT/调研/x-tenon`）`bash compiler/verify.sh` 退出码 0（rc=0）。以 `rsync -az --exclude target/` 同步 `compiler/` 到 `/tmp/tenon-m87/compiler/` 并保留远程 `target`；在 dp20pro 上以非登录 ssh 确认 `command -v shasum` 无输出后只运行一次 `ssh -o BatchMode=yes tailscale.dp20pro.local bash /tmp/tenon-m87/compiler/verify.sh`，退出码 0（rc=0），无跳过行，仍打印 `{"passed":0,"total":3}`；`verify.sh` 中 `patterns`、`methods`、`integration` 的 Darwin 判断仍在 Linux 上打印跳过、未执行到，不记为通过；records 已进入 Linux 的 `verify.sh`，其余 Darwin replay（`patterns`、`methods`、`integration`）仍未执行，这不是完整回放，US-654 与 MS-048 未完成。完整输出见 `/tmp/tenon-m835-evidence.md`。

M8.36 在 dp20pro（Linux x86_64）的 `/tmp/tenon-m87/compiler` 用非登录 `ssh -o BatchMode=yes tailscale.dp20pro.local bash -s` 只运行一次 `bun patterns/replay.ts target/debug/tenon | diff -u patterns/score.jsonl -`（`cd` 置于 bash 脚本内，未另给 jsonl 参数，脚本使用默认 `patterns/raw.jsonl`），出口退出码 0（管道两段均 0），标准输出与标准错误均为空，diff 为空。未修改 `patterns/score.jsonl`、`patterns/raw.jsonl`、`compiler/verify.sh`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`，未去掉 Darwin 判断，未运行 `verify.sh`。这只说明本次脚本外探测的 diff 为空，不是完整回放；`verify.sh` 中 `patterns` 的 Darwin 判断仍在且没有 else 跳过行，Linux 上的验收脚本仍不执行它，`methods` 与 `integration` 仍未执行，US-654 与 MS-048 未完成。完整输出见 `/tmp/tenon-m836-evidence.md`。

M8.37 只去掉 `compiler/verify.sh` 中 `patterns/replay.ts` 外的 `if [[ "$(uname -sm)" == "Darwin arm64" ]]` 判断，让 `bun patterns/replay.ts "$cli" | diff -u patterns/score.jsonl -` 在所有平台执行（未另给 jsonl 参数）；`methods`、`integration` 的 Darwin 判断与 M2、views、edit、flow、result、modules、calls、records、扫描五行及 `checksum` 函数未动，未改 `patterns/score.jsonl`、`methods/score.jsonl`、`integration/score.jsonl`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`。本机（工作目录 `/Users/binzhan/Documents/ChatGPT/调研/x-tenon`）`bash compiler/verify.sh` 退出码 0（rc=0）。以 `rsync -az --exclude target/` 同步 `compiler/` 到 `/tmp/tenon-m87/compiler/` 并保留远程 `target`；在 dp20pro 上以非登录 ssh 确认 `command -v shasum` 无输出（rc=127）后只跑一次 `bash /tmp/tenon-m87/compiler/verify.sh`，退出码 0（rc=0），无跳过行，`{"passed":0,"total":3}` 仍出现。diff 为空，未改对照。`methods` 与 `integration` 仍未执行，不是完整回放；US-654 与 MS-048 未完成。完整输出见 `/tmp/tenon-m837-evidence.md`。
M8.38 在 dp20pro（Linux x86_64）的 `/tmp/tenon-m87/compiler` 用非登录 `ssh -o BatchMode=yes tailscale.dp20pro.local bash -s` 只运行一次 `bun methods/replay.ts target/debug/tenon | diff -u methods/score.jsonl -`（`cd` 置于 bash 脚本内，启用 `set -o pipefail`，未另给 jsonl 参数，脚本使用默认 `methods/raw.jsonl` 与 `methods/repairs.jsonl`），退出码 0，标准输出与标准错误均为空，diff 为空。未修改 `methods/score.jsonl`、`methods/raw.jsonl`、`methods/repairs.jsonl`、`compiler/verify.sh`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`，未去掉 Darwin 判断，未运行 `verify.sh`。这只说明本次脚本外探测的 diff 为空，不是完整回放；`verify.sh` 中 `methods` 的 Darwin 判断仍在且没有 else 跳过行，Linux 上的验收脚本仍不执行它，`integration` 仍未执行，US-654 与 MS-048 未完成。完整输出见 `/tmp/tenon-m838-evidence.md`。

M8.39 只去掉 `compiler/verify.sh` 中 `methods/replay.ts` 外的 `if [[ "$(uname -sm)" == "Darwin arm64" ]]` 判断，让 `bun methods/replay.ts "$cli" | diff -u methods/score.jsonl -` 在所有平台执行（未另给 jsonl 参数）；`integration` 的 Darwin 判断、M2、views、edit、flow、result、modules、calls、records、patterns、扫描五行与 `checksum` 函数未动，未改 `methods/score.jsonl`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`。本机（工作目录 `/Users/binzhan/Documents/ChatGPT/调研/x-tenon`）`bash compiler/verify.sh` 退出码 0（rc=0）。以 `rsync -az --exclude target/` 同步 `compiler/` 到 `/tmp/tenon-m87/compiler/` 并保留远程 `target`；在 dp20pro 上以非登录 `ssh -o BatchMode=yes tailscale.dp20pro.local bash /tmp/tenon-m87/compiler/verify.sh` 只跑一次，确认 `command -v shasum` 无输出，未给 `PATH` 加目录，退出码 0（rc=0），无跳过行，`{"passed":0,"total":3}` 仍出现。`methods` 已进入所有平台的 `verify.sh` 并执行；`integration` 仍未执行、不记为通过。这不是完整回放，US-654 与 MS-048 未完成。完整输出见 `/tmp/tenon-m839-evidence.md`。

M8.40 在 dp20pro（Linux x86_64）的 `/tmp/tenon-m87/compiler` 用非登录 `ssh -o BatchMode=yes tailscale.dp20pro.local bash -s` 只运行一次 `bun integration/replay.ts target/debug/tenon integration/raw.jsonl | diff -u integration/score.jsonl -`（`cd` 置于 bash 脚本内，启用 `set -o pipefail`，显式传入 `integration/raw.jsonl`），退出码 0，标准输出与标准错误均为空，diff 为空。未修改 `integration/score.jsonl`、`integration/raw.jsonl`、`compiler/verify.sh`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`，未去掉 Darwin 判断，未运行 `verify.sh`。这只说明本次脚本外探测的 diff 为空，不是完整回放；`verify.sh` 中 `integration` 的 Darwin 判断仍在且没有 else 跳过行，Linux 上的验收脚本仍不执行它，`methods` 已进入 Linux 的 `verify.sh`，US-654 与 MS-048 未完成。完整输出见 `/tmp/tenon-m840-evidence.md`。

M8.41 只去掉 `compiler/verify.sh` 中 `integration/replay.ts` 外的 `if [[ "$(uname -sm)" == "Darwin arm64" ]]` 判断，让 `bun integration/replay.ts "$cli" integration/raw.jsonl | diff -u integration/score.jsonl -` 在所有平台执行（保留显式 `integration/raw.jsonl` 参数）；`verify.sh` 已无 `Darwin arm64`，其余命令、`checksum` 函数、M2、views、edit、flow、result、modules、calls、records、patterns、methods、agent、扫描五行未动，未改 `integration/score.jsonl`、`integration/raw.jsonl`、`SPEC.md`、`grammar.ebnf` 或 `.pi/skills`。本机（工作目录 `/Users/binzhan/Documents/ChatGPT/调研/x-tenon`）`bash compiler/verify.sh` 退出码 0（rc=0）。以 `rsync -az --exclude target/` 同步 `compiler/` 到 `/tmp/tenon-m87/compiler/` 并保留远程 `target`；在 dp20pro 上以非登录 `ssh -o BatchMode=yes tailscale.dp20pro.local` 确认 `command -v shasum` 无输出（rc=127）后只运行一次 `bash /tmp/tenon-m87/compiler/verify.sh`，退出码 0（rc=0），无跳过行，`{"passed":0,"total":3}` 仍出现。这次 `verify.sh` 在两边都跑完同一串命令（含 integration 回放并 diff 为空，未改对照），不是完整回放，US-654 与 MS-048 未完成。完整输出见 `/tmp/tenon-m841-evidence.md`。

M8.42 按 US-654 的三条验收对照现状（只对照文档与既有记录，不重跑 `verify.sh`，不改 `architecture/types/spec-review.md`）：

1. 第二目标平台回放：`compiler/verify.sh` 已无 `Darwin arm64`。本机与 dp20pro 的 `bash compiler/verify.sh` 在 TASK-2021 的独立复跑里都是退出码 0，标准错误只有 `{"passed":0,"total":3}`，两边都打印 `integration/raw.jsonl: OK`。这是同一串验收命令，Small 仍是 0/3；不是完整回放。
2. 公布编译、磁盘、运行和 Small 任务对照：沿用已有链接（[六语言基准](result/wide/README.md)、[M1 实测](#验收记录)与 `baseline/score.jsonl`、`native/score.jsonl`、`result/score.jsonl`、`agent/score.jsonl`），本片不重测。
3. 核心条款有正反例及冻结评审记录：`architecture/types/spec-review.md` 的「已有正反例清点」里 S12 两格仍是「没有找到」，「冻结条件对照」四行仍是「尚未满足」，负责人尚未确认。没有改那个文件。

US-654 与 MS-048 未完成。完整输出见 `/tmp/tenon-m842-evidence.md`。

M8.43 只补上既有测试的引用：`architecture/types/spec-review.md`「冻结条件对照」的「可追溯的变更」事实栏引用 `projection across expanded origins rejects an unchanged caller`（S11 反例）、`architecture/program/chains.test.ts` 的 `upgrades never synthesize a transfer or an edit, and spelling is not a semantic diff`（诊断码 `mode`）、`compiler/tests/patterns.rs` 的 `enum_growth_and_origin_expansion_locate_different_uses`（诊断码 `exhaustive`）与 `compiler/tests/methods.rs` 的 `method_selection_precedes_mode_and_arity`（诊断码 `ambiguous_method`）；这些引用没有覆盖归档旧规范与 Skill、独立采集和禁止改历史答卷。四行状态仍是「尚未满足」，S12 两格仍是「没有找到」，负责人尚未确认。没有改测试，没有跑 `verify.sh`；US-654 与 MS-048 未完成。证据路径 `/tmp/tenon-m843-evidence.md`。
M8.44 只补上同一次检查的引用：`architecture/types/spec-review.md`「冻结条件对照」的「同一检查入口」事实栏引用 `compiler/tests/preview.rs` 的 `widen_origin_matches_copy_check`，该测试对 `compiler/integration/tenon/reader.ten`、`stream.ten`、`scale.ten` 做一次 `tenon check`，退出码断言为 0；reader 有 `match` 和 `val { body } = item`，stream 的 `decode` 返回 `Result<Frame?, Fault> from (meta: x, body: y)`，scale 有 `edit s.advance(5)` 与 `item.rank()`；这次检查没有实验配置开关。该测试没有证明字面量类型、构造器可见性和 view 返回拼写已经统一。四行状态仍是「尚未满足」，S12 两格仍是「没有找到」，负责人尚未确认。没有改测试，没有跑 `verify.sh`；US-654 与 MS-048 未完成。证据路径 `/tmp/tenon-m844-evidence.md`。
M8.45 只补上 `architecture/program/frontend/frontend.test.ts` 的 `migration is semantic and declaration order independent` 测试引用：该测试对 `architecture/program/frontend/lib.ten` 同时接受 `-> Pair from` 和改写后的 `-> view Pair`，后者警告 `redundant_view`、替换建议 `-> Pair`，`lookup` 的签名含 `Result<Pair?, Issue>`；view 返回的两种写法仍都被接受，字面量类型和构造器可见性仍未证明已统一。四行仍是「尚未满足」，S12 仍是「没有找到」，负责人尚未确认。没有改测试，没有跑 `verify.sh`，US-654 与 MS-048 未完成。证据路径 `/tmp/tenon-m845-evidence.md`。
M8.46 只补上 `architecture/program/conformance/replay.ts` 的 `replay` 只读回放引用：`--legacy` 下 `replay` 用 `conformance/draft1.json` 的 spec 与 skill 哈希核对答卷 `revision`，并用 `conformance/baseline.json` 核对第一轮诊断；draft1 哈希与 baseline 首轮诊断已由只读回放核对，独立采集仍未做；四行仍是「尚未满足」，S12 仍是「没有找到」，负责人尚未确认；没有跑回放，没有跑 `verify.sh`，US-654 与 MS-048 未完成。证据路径 `/tmp/tenon-m846-evidence.md`。
M8.47 只补 `SPEC.md` 原句：`SPEC.md` 写明字符串字面量只接受有明确目标类型的解释；字节实验把缓冲区绑定的字面量按 UTF-8 编码，资源实验绑定为 String；无上下文的默认类型仍待统一。字面量默认类型仍待统一；构造器可见性仍未证明已统一；四行仍是「尚未满足」；S12 仍是「没有找到」；负责人尚未确认；没有改 `SPEC.md`，没有跑 `verify.sh`；US-654 与 MS-048 未完成。证据路径 `/tmp/tenon-m847-evidence.md`。
M8.48 只补上述三处已有测试引用：`architecture/types/spec-review.md`「冻结条件对照」的「可判定的语法和语义」事实栏引用 `architecture/program/frontend/frontend.test.ts` 的 `core syntax catches malformed tokens, precedence and unrelated comparisons`（`1 < 2 < 3` 等被 `recognize` 拒绝）、`compiler/tests/driver.rs` 的 `scopes_and_duplicate_locations`（`18446744073709551616` 的诊断码 `range`）、`compiler/tests/native.rs` 的 `isolated_native_results`（`U64 overflow` 与 `U64 underflow` 的退出码都是 70，该文件只在 macOS arm64 编译）；清理失败没有找到可核对的测试。S12 仍是「没有找到」，四行仍是「尚未满足」，负责人尚未确认；没有改测试，没有跑 `verify.sh`；US-654 与 MS-048 未完成。证据路径 `/tmp/tenon-m848-evidence.md`。
M8.49 只加上述两个测试：`compiler/src/parse.rs` 的 `draft_scope_rejects_non_core_forms` 锁住 `class`、`protocol` 兼容拼写、前缀 `try`、显式生命周期变量四段非核心语法的现有拒绝（`class`、`protocol` 与显式生命周期是 `grammar`，前缀 `try` 是 `profile`，消息是 `outside the current compiler subset`）；`architecture/program/conformance/spec.test.ts` 的 `archived draft inputs keep their recorded revision` 核对 `conformance/results.jsonl` 每行 `revision` 仍等于 `conformance/draft1.json` 的 `spec` 与 `skill` 的 sha256，答卷只读。`architecture/types/spec-review.md` 的 S12 两格改为这两处，不再写「没有找到」；清理失败仍然没有找到可核对的测试；四行仍是「尚未满足」，负责人尚未确认；没有改 `SPEC.md`，没有跑完整 `verify.sh`，没有调用模型；US-654 与 MS-048 未完成。证据路径 `/tmp/tenon-m849-evidence.md`。
M8.50 让没有目标使用的字符串字面量在两侧都没有默认类型。原生侧 `compiler/tests/driver.rs` 的 `string_literal_without_a_target_is_rejected` 拒绝 `val s = "hi"` 之后直接 `return 1`，诊断码 `profile`，消息 `literal requires byte context`，没有 hir；`return byte(s, 0)` 仍接受，hir 里有 `bytes`。参考侧 `architecture/program/check.ts` 在绑定槽没有出现在 `let`/`var` 以外的操作里时给出 `profile`，消息 `literal requires a target type`。`architecture/program/frontend/frontend.test.ts` 的 `a string literal with no target use has no default type` 锁住未使用绑定被拒绝，`take label.finish()` 与 `eat(take "hi")` 仍接受。`SPEC.md` 只改了这一句的末尾。`architecture/types/spec-review.md`「同一检查入口」的事实栏改为这条拒绝规则，状态格仍是「尚未满足」；view 返回的两种写法仍都被接受，构造器可见性仍未证明已统一，清理失败仍然没有找到。四行仍是「尚未满足」，负责人尚未确认。原先只绑定、随后被释放的样例改为先 `read` 再保留：`examples/startup.ten` 的 `guard`、`examples/failure.ten` 与 `examples/cleanup.ten` 的 `buffer`。`composition-cost.json` 的绝对词法数因此增加，相对差距仍是单函数少 36、十函数少 33、适配函数每个少 6。`pi/score.ts` 的片段探针在判断前执行 `take receipt.seal()`，避免脚手架上的 `receipt` 把历史 YES/NO 改掉；`pi/score.jsonl` 未改。`bash architecture/program/verify.sh` 退出码 0，含 `conformance/replay.ts conformance/results.jsonl --legacy`。没有跑 `compiler/verify.sh`，没有重测 Small。US-654 与 MS-048 未完成。证据路径 `/tmp/tenon-m850-evidence.md`。
