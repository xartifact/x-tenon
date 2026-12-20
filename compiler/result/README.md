# M3.5 · 可选值、错误传播与三条原生出口

MS-043 · US-649 · TASK-1950 · [规范 S08](../../SPEC.md) · [上一轮分支清理](../flow/README.md) · [完整程序](demo.tenon)

## 运行示例

从 x-tenon 根目录运行。当前原生目标为 macOS arm64。跟踪模式把资源事件写入标准错误。示例正常退出码为 66。

```bash
cargo build --locked --manifest-path compiler/Cargo.toml
compiler/target/debug/tenon build compiler/result/demo.tenon --entry packet.start -o compiler/target/result --trace-cleanup &&
  compiler/target/result
echo "$?"
```

```tenon
pub fn start() -> Result<U64, Issue> {
    val header = "xy"
    val backup = "K"
    val item = lookup()?
    release(take header)
    val n = item ?: byte(backup, 0)
    release(take backup)
    return ok(n)
}
```

lookup 返回 Result<U64?, Issue>。外层 Result 区分查询成功和业务失败，内层可选值区分命中和缺失。问号只解开外层，回退操作只处理缺失。两次操作都不会重新调用 lookup。

| lookup 的输入 | 查询结果 | 回退次数 | 调用方结果 | 资源事件顺序 |
|---|---|---:|---|---|
| ABC | ok(some(66)) | 0 | ok(66) | drop input → take header → take backup |
| ZBC | ok(none) | 1 | ok(75) | drop input → take header → take backup |
| @BC | err(Issue.Bad) | 0 | err(Issue.Bad) | drop input → drop backup → drop header |

返回值先求出，再清理被调用函数内的 input。失败沿问号出口立即返回，跳过两条显式消费语句。调用方按声明逆序清理剩余资源。故意把回退索引从 0 改成 99，命中和失败仍返回原结果，只有缺失触发越界。

## 实现与边界

- [解析](../src/parse.rs)和[类型检查](../src/hir.rs)覆盖 U64?、Option<U64>、Result<U64, E>、Result<U64?, E>，以及同模块不带参数的非递归查询。先收集签名再检查调用，允许前向声明。错误类型取自显式声明的公开无载荷枚举。不同错误类型即使有同名成员也不能直接传播。
- [MIR](../src/mir.rs)为问号建立失败清理边，成功边继续执行。回退右侧只在缺失边求值。[原生生成器](../src/native.rs)用两个 64 位整数传递标签与载荷。标签 0 表示有值，1 表示缺失，2 起按枚举成员顺序表示错误。0、74 和最大 U64 仍能作为普通载荷。演示程序的回退暂用栈槽，生成的 IR 无堆分配或载荷复制调用。内部布局未承诺稳定 ABI。
- 公开入口接受 U64 或 Result<U64, E>。未处理业务失败写入 `tenon: err packet.Issue.Bad` 并退出 74。成功值 74 也可作为退出码，应同时检查标准错误。算术和越界故障仍是独立终止路径。当前资源为静态或栈上字节，跟踪的是清理责任，未验证可失败析构。
- 仅生成入口可达的辅助函数。辅助函数会被多次调用，写入对象需独立存储。当前若辅助函数包含写入，全部字面量按 16 字节对齐合计超过 4 KiB 时构建拒绝，避免复用共享可写存储。跨模块借用记录、通用参数、递归、带载荷错误、match 和 try/catch 尚未进入这一原生子集。没有修改 SPEC、EBNF 或项目 Skill。

## 复验与模型表现

[原生测试](../tests/result.rs)覆盖错误身份、前向调用、多层传播、极值、惰性回退、重复调用、错误出口和不完整类型包装。扩展 [Bun 参考解释器](../../architecture/program/views/model.ts)的可选标量与比较，补上[模型反例](../../architecture/program/optional/optional.test.ts)。编译器 37 项 Rust 测试与参考前端 154 项测试、3,427 次断言通过。

系统 pi，x-herald/Small，high，独立会话，禁工具，固定 draft.3、EBNF、Skill 和[修复题](trial.ts)。原题包含有意遗漏的 some。三份首轮答卷均保留了该错误。编译器在第 8 行第 20 列拒绝，未发布文件。分别从相同的三份首轮答卷出发，各追加一次真实编译诊断。

| 反馈条件 | 通过 | 输出 token 记录 | 中位数 |
|---|---:|---|---:|
| 首轮，无反馈 | 0/3 | 2620、2659、3703 | 2659 |
| 原诊断 expected Optional, found U64 | 3/3 | 7172、1719、2794 | 2794 |
| 新诊断明确 U64?，提示 some(value) 与 none | 3/3 | 1004、2052、867 | 1004 |

两组修复均成功，原诊断先执行，新诊断后执行。每组仅三次，样本和顺序不足以证明成本降低。保留显式包装，优先让诊断直接说明缺失的类型层。新增提示是在看到首轮错误后设计的，后续需用未见题独立检验。

[首轮](small.jsonl) · [修复记录](repairs.jsonl) · [反馈脚本](repair.ts) · [回放](replay.ts) · [评分](score.jsonl)。每份修复答卷核对词元及 4 组输入的原生跟踪，再对标准样例复验 3 组普通构建，共 27 次原生执行。解释器独立记录调用与回退次数，原生侧比较退出值、错误身份及清理事件，另用越界回退和 IR 调用数验证求值行为。

## 跨语言对照

[新增 Zig、C、C++ 的同机对照](wide/README.md)覆盖七条构建路径。下表保留此前的四路径数据，未与新样本混合。

沿用 [M2 方法](../native/compare/README.md)。Apple M4 Pro，macOS arm64，Go 1.26.3，Rust 1.100.0。默认开发配置，[Go](demo.go) 用显式状态，[Rust](demo.rs) 用 Result、Option 及惰性回退。每种配置构建 20 轮，命中输入 ABC 改为 ACC，要求退出码从 66 变为 67。关闭清理跟踪。下表时间为毫秒，除 P95 外为中位数。

| 指标 | Tenon | Go | rustc | Cargo |
|---|---:|---:|---:|---:|
| 空缓存构建 | 79.68 | 1330.85 | 70.53 | 184.88 |
| 无改动构建 | 66.72 | 38.58 | 71.81 | 130.48 |
| 编辑后构建 | 66.58 | 88.47 | 71.73 | 178.41 |
| 编辑后构建并执行 | 155.86 | 199.41 | 168.13 | 513.24 |
| 编辑后构建并执行 P95 | 206.39 | 273.55 | 227.82 | 571.12 |
| 可执行文件字节 | 33,480 | 2,214,658 | 471,016 | 475,288 |
| 命中固定产物启动 | 0.979 | 1.583 | 1.175 | 1.171 |
| 缺失固定产物启动 | 0.990 | 1.632 | 1.196 | 1.193 |
| 失败固定产物启动 | 0.990 | 1.579 | 1.201 | 1.189 |

Go 空缓存包含重建标准库。另对每条出口分别生成固定程序，预热后各轮换执行 100 次，共 1,200 次，核对完整标准错误和退出码。固定输入可能被折叠，启动时间包含进程创建，不能推算每次传播开销。Tenon 三种路径的进程 RSS 中位数均为 1.66 MiB。构建采样在改进错误文案和整理内部字段前完成，后者没有改变被测程序的执行路径。

[构建样本](raw.jsonl) · [构建汇总](summary.jsonl) · [三路径脚本](paths.ts) · [启动样本](paths.jsonl) · [启动汇总](paths-summary.jsonl)

在 compiler 目录执行，前两行离线回放，后续命令重新测量并保留既有数据。

```bash
bash verify.sh
bash ../architecture/program/verify.sh
trial=$(mktemp -d)
bun native/compare/bench.ts target/debug/tenon 20 result > "$trial/build.jsonl"
bun views/report.ts "$trial/build.jsonl"
bun result/paths.ts > "$trial/paths.jsonl"
bun result/stats.ts "$trial/paths.jsonl"
```
