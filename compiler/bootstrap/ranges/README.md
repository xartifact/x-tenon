# 0.2.0 自举实验十八 · 视图范围与写入

TASK-2067 · [Tenon 实现](../scalars/scalars.ten) · [差分测试](../scalars/differential.rs)

每个视图保存根、相对原缓冲区的半开范围、创建时的事件位置。使用时逆序查找同根且可能重叠的写入，错误指向写入并关联本次使用。互斥分支暂时隐藏另一侧的写入，提前返回的分支丢弃事件。直接在 setByte 的右侧读取 byte 时，只给已知不重叠的直接来源放行，嵌套下标仍受独占约束。

字面量按字节计数，嵌套切片平移边界。空视图不与任何下标冲突。可变下标、未知父范围、无法证明合法的切片和整缓冲区编辑保守处理。每个源码位置从 12 增至 24 字节，范围和常量以实际值加一编码，零表示未知。当前常量折叠只精确到 4294967294，超过该值的 U64 或中间结果可能比 Rust 多报冲突。范围信息不替代运行期越界检查。

Debug 与 Release 各核对 11 个合法和 13 个非法程序，包括错误主位置和关联位置。默认文法下十个模块共 5,068 个类型位置。测试暴露了标量复制误继承借用根、同一次写入内重叠读取漏检，均已修正。

系统 pi 使用 x-herald/Small、high、完整 SPEC、EBNF 和项目 Skill，禁工具。三份[原答卷](raw.jsonl)首次均通过 182 个区间判断和十模块回放。[成绩](score.jsonl)只评价 overlaps 函数。

在 compiler 下运行 `cargo test --offline --locked --lib scalars_match_seed` 和 `bun bootstrap/scalars/replay.ts target/debug/tenon --ranges`。
