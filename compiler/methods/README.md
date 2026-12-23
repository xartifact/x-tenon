# M4.5 · 静态方法、扩展与受约束泛型

Phase 3D · US-650 · TASK-1955 · [SPEC S03–S04](../../SPEC.md) · [路线图](../../ROADMAP.md)

[原版 scale](scale.ten) 已在原生编译器运行。它构造 Score，通过 edit 方法修改 points，再通过泛型 readRank 读取 Ranked 要求。M4.4 使用的简化模块保留在 [patterns](../patterns/README.md) 供历史回放。

```tenon
pub trait Ranked { rank: U64 }
pub struct Score { points: U64 }
impl Ranked for Score { rank = points }

fn advance(self: edit Score, delta: U64) {
    self.points = self.points + delta
}
fn readRank<T: Ranked>(item: read T) -> U64 {
    return item.rank()
}
```

## 方法如何绑定

[检查器](../src/hir/methods.rs)根据静态类型、成员名、当前模块、use 激活的公开扩展和可见协议要求收集候选。首参为 self 的非泛型函数才可作为方法。候选唯一后才检查接收者权限和实参。省略前缀表示只读，edit 需要可写位置，take 移交后禁止再次使用。链式调用的每一步都根据上一步返回类型重新解析。

[inc](inc.ten) 和 [peek](peek.ten) 都提供 advance。即使只有前者使用 edit，激活两者后写 `edit s.advance(5)` 仍会得到 ambiguous_method，列出两个候选。[client](client.ten) 用 `inc.advance(edit s, 5)` 消除歧义。单独 import 不激活扩展，use 不能公开私有函数。

[model](model.ten) 中 Score 的字段顺序为 id、points。impl 只能在类型所属模块声明，每对类型和协议只允许一个完整实现。泛型体只可访问约束保证的要求。编译器在调用点将具体字段按协议要求顺序排列，向共享的泛型函数传入字段地址。改变字段顺序或实现映射后重新编译即可，无需运行时查询实现表。

[MIR](../src/mir.rs)检查字段存储的读写权限和定义路径。[原生后端](../src/native.rs)通过调用方分配的空间返回值结构体。[测试](../tests/methods.rs)检查四模块例子的 LLVM IR 含两个直接辅助函数调用，未出现间接函数调用或 malloc。这只说明本样例的生成方式，无法据此推算实际吞吐量。

## 验收与限制

- SPEC 示例 A 暴露 main 为公开入口后返回 15。将 var 改成 val 得到 immutable。另测了临时值链、跨实参冲突、take 后访问、重复和缺失实现、同一泛型函数读取两种布局，以及多要求逆序映射。
- [三模块参考程序](../../architecture/program/linking/) 的四组布尔输入均通过。原生端使用同一份 reader、stream 及原版 scale，补无参入口。命中返回 102，缺失返回 37，失败和同时缺失且失败均返回 91。清理顺序逐项对照参考执行器。
- 本轮值结构体和协议要求限定为非空 U64 字段列表。impl 提供者为字段映射。每个泛型函数支持一个类型参数、一个协议约束和一个对应的 read 参数。临时结构体接收者支持只读链。暂未实现多重约束、任意嵌套值类型、通用协议方法体或运行时动态分派。

## pi Small

[迁移题](trial.ts)加载完整 SPEC、EBNF 和项目技能，固定 x-herald/Small、high、禁工具。要求保留两个同名扩展，修复可变性、调用限定、实现映射和泛型访问。[三份独立首答](raw.jsonl)中两份直接通过。第三份将协议要求写成 item.rank。编译器返回 constraint 并提示使用括号。[重试请求](repair.ts)附真实诊断和原回答，[修复](repairs.jsonl)改为 item.rank()，消耗 5667 输入、1554 输出 token。

[回放](replay.ts)核对目标词元和参考执行器 concise 模式的结果。三份最终程序各验证三组配置，共九次原生执行，另各自恢复歧义点调用并确认拒绝。[完整记录](score.jsonl)包含分次用量和三模块结果。重复同一道题无法估计一般任务的首答通过率。

| rank 映射 | 增量 | 退出码 |
|---|---:|---:|
| points | 5 | 42 |
| points | 29 | 66 |
| id | 5 | 11 |

在 compiler 目录执行，原生回放平台为 macOS arm64。

```bash
cargo build --offline --locked
target/debug/tenon check methods/{model,inc,peek,client}.ten
cargo test --offline --locked --test methods
bun methods/replay.ts | diff -u methods/score.jsonl -
bash verify.sh
```

M4.6 已完成阶段验收、函数移动复验和六语言七条构建路径的性能采样，见[三模块验收记录](../integration/README.md)。
