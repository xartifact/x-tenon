# 0.2.0 自举实验十五 · 标量推导与条件检查

TASK-2063 · US-664 · [Tenon 检查器](scalars.ten) · [种子差分](differential.rs) · [原生验收](verify.sh)

Tenon 现在能读入包括检查器自身在内的十个模块，根据声明和表达式推导标量类型，并拒绝条件、参数、返回值和赋值中的类型错误。生成原生程序仍需 Rust 种子。

## 从调用目标到表达式类型

```tenon
module app
import a
import b
fn run() -> U64 { return b.same(a.same(1 + 2)) }
```

差分用例中 a.same 接受 U64 并返回 Bool，b.same 接受 Bool 并返回 U64。内层加法和两次调用的结果依次是 U64、Bool、U64。把 1 + 2 改成 true 后，检查器会定位到 true 的首字节。即使调换文件顺序，调用仍然使用各自模块的签名。

- [局部绑定器](../bindings/bindings.ten)在已解析的引用节点上写入声明的文件内偏移。[链接器](../links/links.ten)复用索引、可见性和参数数量检查，将已解析调用的名字位置与声明的输入包偏移写回节点。内建函数用零标识。这个内部阶段重用原先存词元终点的字段，不改变语句块入口的输出。
- 表达式节点按后序执行类型推导。操作数栈只保存结果所在的源码位置。按位置寻址的类型表区分可变绑定与普通值。每份输入按最长文件额外预留每字节一字节的类型表，复用先前的作用域表和解析栈。当前每次调用仍扫描一次目标签名。
- 加减要求两个 U64。相等性比较允许两个同类型的 U64 或 Bool，关系比较只允许 U64。条件必须为 Bool，赋值要求目标为可变标量且类型不变。独立调用要求 Unit。整数以十进制文本检查 U64 上限，允许前导零。
- 返回路径按块处理。两个分支都返回才使外层后续语句不可达。循环可能不执行，不能单独满足非 Unit 的返回要求。

## 验收

Rust 侧从实际 HIR 取参数、声明、字面量、运算、索引、切片和调用的类型，以文件内容摘要和源码字节位置为键。普通变量引用参与推导，不重复作为独立输出。Debug 和 Release 各按文件正序和逆序比较完整集合，并拒绝重复记录。

| 默认文法，十个模块 | 位置数 |
|---|---:|
| U64 | 2,354 |
| Bool | 957 |
| Unit | 93 |
| Bytes 与 View 合并类别 | 617 |
| 合计 | 4,021 |

另有 5 组合法程序、29 组失败程序。失败核对状态、所属文件及首个错误的起始字节，覆盖跨文件同名调用、不可变赋值、整数越界、参数和返回类型、分支缺失返回、不可达语句等。没有比较完整报错文案。

[六比较符候选](../comparison/README.md)复用临时词法和表达式规则，扩展后的十份源码共 4,029 个位置。增加三组合法数字比较和三组非法布尔排序。仅在 comparison-full 下开启。

系统 pi 使用 x-herald/Small、high、完整 SPEC、EBNF 和项目 Skill，禁工具。[题目](trial.ts)限定替换二元运算类型判定函数。每份[答卷](raw.jsonl)先核对两类运算、四种左右类型以及两种相等性标记的全部 64 种组合，包含应指向左操作数、右操作数还是运算符。再编译候选检查器，处理同一组十份源码，逐字节比较原生输出。[三份首答](score.jsonl)均通过。成绩只适用于这一函数。

## 边界与输出

宿主 [pack.ts](../links/pack.ts) 接受 `--types`，将成功记录转成来源摘要、字节位置和类型。原生记录沿用 17 字节布局，成功时末尾 U32 存类型编号 1 至 4，依次对应上表。失败沿用原有状态，新增 13 类型错误、14 不可变赋值、15 缺少返回、16 字面量越界、17 不可达。出错前可能已有部分输出，消费方须检查退出状态。

以下边界记录 TASK-2063 当时的能力。当前 byte、slice、setByte 和内建调用只做基础类型检查。Bytes 与 View 合并，尚不能据此判断可写性、移动或借用安全。访问前缀保留给下一阶段。尚未覆盖泛型、记录、可选类型和错误传播等完整语义。多处错误并存时，绑定与后序推导的顺序可能影响首个诊断。[TASK-2065](../access/README.md) 已区分所有者与视图并验证调用访问模式。

## 离线复验

在 compiler 目录运行。

```bash
cargo test --offline --locked --lib scalars_match_seed -- --nocapture
cargo build --offline --locked
bash bootstrap/scalars/verify.sh target/debug/tenon
files=(bootstrap/{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks,bindings/bindings,links/links,scalars/scalars}.ten)
out=$(mktemp -d)
target/debug/tenon build "${files[@]}" --entry scalars.start --profile release -o "$out/types"
bun bootstrap/links/pack.ts "$out/types" --types "${files[@]}" > "$out/types.jsonl"
```
