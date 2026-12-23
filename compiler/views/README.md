# M3.1–M3.2 · 单函数借用与原生只读切片

MS-043 · US-649 · TASK-1946、TASK-1947 · [规范 S05–S06](../../SPEC.md) · [上轮标量基准](../native/compare/README.md)

[示例](demo.ten)用两层半开区间，从 UTF-8 字面量中选择 B。索引以字节为单位，榫占前三个字节。读取返回的 U64 不再借用原缓冲区，因此可以在 return 前消费 data。

```tenon
module packet
pub fn start() -> U64 {
    val data = "榫ABC"
    val tail = slice(data, 3, 6)
    val field = slice(tail, 1, 3)
    val n = byte(field, 0)
    release(take data)
    return n
}
```

在 x-tenon 根目录运行。原生构建目前支持 macOS arm64。

```bash
cargo build --locked --manifest-path compiler/Cargo.toml
compiler/target/debug/tenon check compiler/views/demo.ten
compiler/target/debug/tenon build compiler/views/demo.ten --entry packet.start -o compiler/target/packet &&
  compiler/target/packet
echo "$?"
```

## 如何判断一次释放是否安全

[检查器](../src/hir.rs)为字面量绑定创建拥有者编号。切片和视图别名一直保留同一个根。直线程序中，遇到消费时记录位置，若后续仍有视图读取则回报释放点，并用 related 标出后续使用。实际实现无需运行时引用计数。提前读取成独立标量后，后续使用标量不会继续保护原拥有者。

| 源码变化 | 结果 |
|---|---|
| 把 release 提到读取 field 前 | conflict，构建在探测工具链前中止 |
| 消费 data 后直接读 data 或再消费一次 | moved，关联首次消费 |
| 消费借用的 field | ownership，只有拥有者负责清理 |
| 用 view Bytes 返回局部拥有者的视图 | local_escape |
| 允许父视图长度为 1，子视图请求 2 字节 | 构建通过，执行时标出越界并退出 72 |
| 在末尾建立空切片 | 建立合法，读取第一个字节越界 |

[语法](../src/parse.rs)当前仅接收具名缓冲区及视图，索引已扩展为 [U64 表达式](../bootstrap/index/README.md)，支持直接计算偏移。支持显式 read 和省略 read，消费要求 take。未确定字节上下文的独立字面量和拥有者的隐式复制返回 unsupported。当前遇到内建函数同名声明也返回 unsupported。

## 生成与成本

[中间表示](../src/mir.rs)验证标量和视图的定义顺序。[LLVM 生成器](../src/native.rs)为每个字面量生成一个只读常量。每个 slice 先验证 lo ≤ hi ≤ 当前视图长度，再派生起始指针和新长度。byte 在索引严格小于长度后加载一个字节并零扩展。运行时越界向标准错误写入 tenon: byte out of range。正常程序也可返回 72，应结合标准错误判读。

[回归测试](../tests/views.rs)检查示例只有一份六字节常量、一次字节加载，没有堆分配、栈缓冲区或载荷复制指令。对正常退出，HIR 在返回值求出后按逆序补全尚未消费的拥有者清理。字面量使用静态存储，release 只改变静态权限，无原生释放操作。此证据限于该类程序，不覆盖可变堆缓冲区、析构副作用、分支合流和失败清理。

## 验收与复现

[题目](trial.ts)固定 draft.3、EBNF 和 Skill。系统 pi 使用 x-herald/Small、high、禁工具，独立生成三次。要求同时修复 ASCII 迁移至 UTF-8 后的切片偏移和提前消费。题目限制语句和名称，[评分](replay.ts)核对词元、参考解释器事件和三个输入的原生退出码。结果反映单题修复能力，未测通用通过率。[答卷](small.jsonl) · [评分记录](score.jsonl)

从 compiler 目录执行。复验使用离线答卷。重新测量需要 Go 和 rustup，采样结果另存。

```bash
bash verify.sh
trial=$(mktemp)
bun native/compare/bench.ts target/debug/tenon 20 views > "$trial"
bun views/report.ts "$trial"
```

三次首轮答卷均通过，对每份答卷替换载荷并运行三个入口输入，共 9 次原生执行，退出码依次为 66、89、48。将示例中的 release 提至读取前，编译器在第 6 行第 18 列报 conflict，关联后续 field 读取，未发布文件。全部 20 项 Rust 测试及历史基线回放通过。

## 同机对照

Apple M4 Pro、macOS arm64，Go 1.26.3、Rust 1.100.0。沿用 [M2 驱动](../native/compare/bench.ts)和各工具默认开发配置。每轮按相同字节偏移读取榫ABC 的 B，改成榫ACC 后读取 C，校验 66 和 67。Go 用字符串字节切片，Rust 用只读字节切片。4 条路径各轮换执行 20 轮。时间为毫秒，内存为运行进程峰值 RSS 中位数。

| 指标 | Tenon | Go | rustc | Cargo |
|---|---:|---:|---:|---:|
| 空构建缓存 | 79.28 | 1317.48 | 68.20 | 177.54 |
| 无修改构建 | 65.02 | 38.57 | 70.60 | 126.80 |
| 编辑后构建 | 66.38 | 85.98 | 69.60 | 176.00 |
| 编辑后构建并运行 | 153.56 | 191.37 | 167.12 | 496.74 |
| 编辑后构建并运行 P95 | 220.46 | 304.24 | 245.63 | 553.08 |
| 运行 RSS，MiB | 1.66 | 4.02 | 1.81 | 1.80 |
| 产物字节 | 33,432 | 2,214,658 | 468,152 | 470,600 |
| 工作目录净增，KiB | 36 | 34,388 | 460 | 1,176 |

Go 空缓存包含重建标准库，缓存可共享。Tenon 无改动时仍重新链接。测试输入是固定短字面量，工具链可能折叠表达式。当前数据可评估开发延迟和最小进程开销，无法比较持续切片吞吐或推断通用内存安全的代价。[Go](demo.go) · [Rust](demo.rs) · [样本](raw.jsonl) · [汇总](summary.jsonl) · [统计脚本](report.ts)
