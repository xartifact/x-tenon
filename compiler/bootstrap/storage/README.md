# 0.2.0 自举实验九 · 显式定长字节缓冲区

TASK-2056 · US-664 · [建表入口](../tree/tree.ten) · [故障注入](../../tests/zeros.rs)

## 解决的问题

[上一轮](../tree/README.md)的命令行程序要读两次额外的文件才能获得工作区和输出区。现在只读一次源码。两个缓冲区各自显式申请，保留独占写入和切片边界检查。

```tenon
val src = read(arg(0))
var work = zeros(len(src))
var out = zeros(len(src))
val size = build(src, edit work, edit out, true)
if size == 4294967295 { return 1 }
stdout(slice(out, 0, size))
return 0
```

`zeros(n)` 仅为种子实验内建，允许同名本地函数遮蔽。参数为一个无模式 U64，结果是独占、不可变长、初始字节全零的 Bytes。长度零合法，底层申请一个字节，逻辑长度仍为零。为验证索引方案，暂定上限 4,294,967,295 字节。越限或 calloc 失败时输出 `tenon: buffer allocation failed`，退出 76。这项实验尚未确定通用分配 API、上限和可恢复错误模型。

## 资源与限制

[HIR](../../src/hir.rs)复用现有所有者、移动和视图规则。拒绝在可重复执行的循环体和条件中直接分配。可以在循环外申请后重复写入，也可以逐次调用内部自行申请并退出的函数。

[原生实现](../../src/native.rs)为每个分配点保留空指针槽，只记录本函数成功申请的存储。正常返回、当前函数分配失败、算术或字节检查失败时，按逆序释放本层存储。每个函数调用独立持有槽。Move、take 和 release 改变逻辑所有权，实际存储保留到申请函数退出。当前语言禁止把局部存储的视图返回给调用者。被调函数直接终止整个进程或 I/O 致命失败时，仍由系统回收剩余内存，不做跨栈展开。[TASK-2057](../../stdio/README.md#读取成功后的缓冲区回收) 也将 read(path) 的成功缓冲区纳入本层清理。

每条 import 至少占四个源字节，tree.start 因此以源文件长度分别作为工作区与输出区容量。实际仅写出每个名称的四字节偏移。tree.checkPair 对平面清单使用 2 × 字节长度 + 2 的上界。两者不需要预先统计词元。正文很长而导入很少时会过量预留，按真实名称数分配与预扫描成本仍待测量。TASK-2054 的性能数字来自已知容量的进程内实验，不能代替新入口的端到端测量。

## 复验

- 两个优化级别各注入 6 条路径，覆盖零长度、超限、越界、首次与第二次分配失败、成功移动及 take。记录非空指针的真实释放顺序。另测 9 个拒绝用例和同名函数遮蔽。
- [系统 pi 题目](trial.ts)使用 x-herald/Small、high、完整 SPEC、EBNF 和项目 Skill，禁工具，独立重写 tree.start。[三份首答](raw.jsonl)各通过[67 例](score.jsonl)，包括原有 63 组排序输入和 4 个无效输入。逐份检查均只读一次，使用两个独立的 zeros，先检查失败再构造输出切片。
- 原 TASK-2054 的排序题保留原答卷，曾用单参数入口复跑。TASK-2058 新增公开声明后，该题按最初快照回放以复现失败位置。另有 283 张表与 Rust 比较，Debug 和 Release 的 checkPair 均在真实客户端接受完整依赖清单并拒绝缺项。

在 compiler 目录复验。

```bash
cargo test --offline --locked --test zeros
cargo build --offline --locked
bun bootstrap/tree/replay.ts target/debug/tenon --storage
bash bootstrap/tree/run.sh --test-only
out=$(mktemp -d)
target/debug/tenon build bootstrap/{lexer,header/header,names/names,tree/tree}.ten --entry tree.checkPair --profile release -o "$out/check"
echo 'inc model peek' > "$out/modules"
"$out/check" methods/client.ten "$out/modules"
```
