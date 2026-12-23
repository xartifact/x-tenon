# 0.2.0 自举实验十二 · 局部名称绑定

TASK-2060 · US-664 · [Tenon 实现](bindings.ten) · [Rust 差分](differential.rs) · [语句块](../blocks/README.md)

## 一处使用对应哪条声明

`bindings.start` 在同一份 UTF-8 源码内扫描顶层函数。每个函数通过 `blocks.body` 生成语句和表达式节点，绑定阶段直接遍历它们。函数参数先进入可见表，进入块时压入零标记，退出时弹出至对应标记。下一个函数从空表开始。节点区、解析栈和可见表在文件内复用。

```tenon
module demo
fn choose(flag: Bool, x: U64) -> U64 {
    var result = x
    if flag { val n = x + 1 result = n }
    else { val n = x + 2 result = n }
    return result
}
```

两个分支中的 n 各自指向同一分支的声明，三处 result 的使用都指向外层 var。离开分支后使用 n 会失败。可见的外层变量和参数均禁止被同名局部变量遮蔽，兄弟块可复用名称。新声明先检查是否重复，到下一条语句或块边界才生效，因此 `val x = x` 在没有外层 x 时报告未定义，有外层 x 时报告重复并关联到旧声明。

当前表为逆向线性扫描，每槽存一个小端 U32 源码位置。零可作块标记，因为有效源码先有模块头。表容量按每个源码字节 4 字节预留，深作用域和大量局部变量可能导致二次查找开销。源码上限沿用 1 MiB。位置仅在该快照内有效。

## 输出与边界

标准输出每条 9 字节，依次为状态字节、使用或错误的起点、目标声明起点。两个位置均为零起点小端 U32。状态 0 表示引用，4 表示未定义且目标位置填零，5 表示重复声明且给出前一声明。赋值目标、setByte 目标、release 参数、byte 和 slice 的基址也计入引用。

按节点顺序流式输出。byte 和 slice 的基址在下标后出现，故同一语句内有多个未定义名称时取源码位置最早的一个。失败后停止，之前可能已输出有效引用。消费者须检查退出状态后再提交结果。语法与输入错误沿用上游入口的状态，模块头或签名失败不保证产生绑定记录。

只检查当前语句子集的参数和局部名称。没有判断赋值是否可变、调用目标、所有权、类型或返回值正确性。仍由 Rust 种子构建原生程序。

## 差分与 Small

- Debug、Release 各检查 8 份自举源码，包含绑定器自身。仅在测试构建中记录 Rust 语义检查器 lookup 实际访问的声明。按文件去重种子重复查询，TASK-2060 共比对 **2,425** 对使用与声明位置，同时要求 Tenon 不重复输出。后续[跨文件绑定](../links/README.md)增加局部接收者检查后，同一组八份源码为 2,443 对。[标量推导](../scalars/README.md)新增节点标注后为 2,446 对。另有 18 份程序验证分支、循环、嵌套重名、参数冲突、前向使用、跨函数隔离与错误关联。错误样本只对照首个错误类别和位置、关联位置。
- 系统 pi 使用 x-herald/Small、high、完整 SPEC、文法和项目 Skill，禁工具。[题目](trial.ts)要求实现逆向查找。把答卷装回真实模块，对照 18 个原生样本的退出状态、标准输出和诊断。[三份首答](raw.jsonl)有一份通过，[一次反馈](repairs.jsonl)后共三份通过。[成绩](score.jsonl)与 Rust 差分分开统计。
- 前两次均写出 `while i > 0` 形式。现有比较语法只接受 `<`、`==`、`!=`，两次编译均提示缺少左花括号。[单独对照](reverse-zero.jsonl)只将原答卷的纯变量与零比较改写为 `0 < i`，两份均通过 18 项。此结果定位了这道题的失败来源，不能直接外推到其他任务。涉及副作用时交换操作数可能改变行为。TASK-2062 将比较语法与诊断方案。

## 离线复验

在 compiler 目录运行。

```bash
cargo test --offline --locked --lib bindings_match_seed -- --nocapture
cargo build --offline --locked
bun bootstrap/blocks/replay.ts target/debug/tenon --bindings
bun bootstrap/blocks/replay.ts target/debug/tenon --bindings --reverse-zero
out=$(mktemp -d)
target/debug/tenon build bootstrap/{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks,bindings/bindings}.ten --entry bindings.start --profile release -o "$out/bindings"
"$out/bindings" bootstrap/bindings/bindings.ten > "$out/links.bin"
```
