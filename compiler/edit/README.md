# M3.3 · 字节写入、重叠访问与移交

MS-043 · US-649 · TASK-1948 · [S03、S05、S06](../../SPEC.md) · [只读视图](../views/README.md) · [区间实验](../../architecture/types/control-flow.md)

结论适用于单文件、无参、直线控制流的字节程序。为验证权限模型，原型增加两个实验内建调用。名称和接口未冻结，SPEC、EBNF 及原有 Small 问答不变。

- `setByte(edit owner, index, value)` 在指定字节上进行独占写入，要求拥有者绑定为 var。index 在 [TASK-2048](../bootstrap/index/README.md) 中扩展为 U64 表达式。value 还可直接使用 byte 调用。只读视图没有写权限。
- `moveBytes(take owner)` 将原存储移交给新绑定。原位置和旧视图随之失效。新绑定用 val 可读取和移交，用 var 还可写入。此操作只改变静态绑定，不复制载荷。

## 为什么两次写入的顺序不同

[完整示例](demo.ten)中，榫占三个 UTF-8 字节。tail 对应根区间 [3,6)，field 是它的子视图，对应 [4,5)。创建 field 后不再使用 tail。

```tenon
var data = "榫ABC"
val tail = slice(data, 3, 6)
val field = slice(tail, 1, 2)
setByte(edit data, 3, byte(read field, 0))
val n = byte(field, 0)
setByte(edit data, 4, 0)
val next = moveBytes(take data)
val result = byte(next, 3) + byte(next, 4)
release(take next)
return result
```

第一次写入位置 3 时，读取 field 与写入不相交，即使读取是同一调用的后续实参也合法。第二次写入位置 4 会覆盖 field，必须等它最后一次读取结束。若将清零语句上移一行，诊断 conflict 指向第 7 行第 18 列的 data，related 给出后续 field 使用的字节区间。构建在调用 Clang 前失败。交换存储所有者后，next 中两个字节分别为 66 和 0。

[检查器](../src/hir.rs)追踪根、绑定顺序、根相对半开区间及写入位置。视图别名保留来源，子视图逐层折算偏移。检查视图读取时只考虑创建后发生的同根写入。已知空区间不占字节，移交依然保护整个根。索引无法由字面量或不可变标量别名确定时保守处理。当前没有运行时别名检查，也不支持任意函数参数、可变切片返回或分支合流。长函数中反向扫描写记录的最坏成本仍待测。

## 原生执行与存储

[控制流表示](../src/mir.rs)要求 Store 的目标是前序拥有者缓冲区，索引和值是已定义的标量。[LLVM 生成器](../src/native.rs)先检查索引，再检查值不超过 255，最后截取低 8 位写入。越界向标准错误报告并返回 72，值越界返回 73。合法程序也能返回这两个数字，测试同时检查标准错误。

最初为所有写入对象使用私有可写全局存储，六字节载荷触发 Mach-O 新增 16 KiB 的 __DATA 段。调整后示例从 49,944 B 降到 33,432 B，少 16,512 B，包含链接元数据变化。[调整前](before.txt) · [调整后](after.txt) · [首轮数据](before.jsonl)

现在实际写入且长度不超过 64 B 的缓冲区优先在栈上直接初始化。每项按 16 字节向上计费，累计 4 KiB 预算仅约束这部分载荷。阈值是实现选择。其余写入对象仍用私有可写全局存储，只适用于当前执行一次的入口。支持可重入函数或并发前需改为按调用实例分配。读取路径保持只读常量。示例 IR 有一次栈初始化和两次单字节写，无 malloc、memcpy 或 memmove，移交没有额外分配。release 只转移或结束静态清理责任，没有执行堆析构。

## 测试与复跑

[测试](../tests/edit.rs)枚举 8 字节的 45 个区间、8 个写入位置、原视图和别名两种形式，共 720 组，以实际字节集合核对结果。另测动态索引、同一调用中的重叠、只读位置、失效位置、重复消费、移交后责任、边界与存储预算。

系统 pi 使用 x-herald/Small、high，三次独立会话禁用工具，提供 draft.3、EBNF、Skill、实验接口及[修复题](trial.ts)。[评分器](replay.ts)允许第二处读显式标注或省略 read，检查其余词元、HIR 中的绑定、移交和唯一消费，再替换输入做原生验收。题目明确提示应移动的语句，只衡量受约束修复能力。[原始答卷](small.jsonl) · [评分](score.jsonl)

在 compiler 目录运行。最后两行重新测量，需本机 macOS arm64、Go 和 rustup 工具链。

```bash
bash verify.sh
target/debug/tenon build edit/demo.ten --entry packet.start -o target/edited && target/edited
echo "$?"
trial=$(mktemp)
bun native/compare/bench.ts target/debug/tenon 20 edit > "$trial"
bun views/report.ts "$trial"
```

本轮 25 项 Rust 测试及历史回放通过。Small 同一道题首轮 3/3，每份答卷三组输入共 9 次原生执行，退出码分别为 66、89、48。第三条语义检查要求只有 next 被最终消费。旧参考解释器尚不包含这两个实验操作，本轮使用固定期望与真实编译结果验证。

## 原地修改的同机对照

沿用 [M2 方法](../native/compare/README.md)及[采样脚本](../native/compare/bench.ts)，Apple M4 Pro、macOS arm64，Go 1.26.3、Rust 1.100.0。每种配置 20 轮，比较将字面量榫ABC 的 B 写入相邻位置、清零原位置、换绑定读取的结果。把载荷改为榫ACC 后退出码由 66 变为 67。[Rust](demo.rs) 使用 split_at_mut 分离源与目标，[Go](demo.go) 使用可写字节切片。三种写法的所有权保障不同，比较范围限于相同输入输出下的构建与进程成本。

| 指标 | Tenon | Go | rustc | Cargo |
|---|---:|---:|---:|---:|
| 空缓存构建 ms | 77.94 | 1336.52 | 70.93 | 184.86 |
| 无改动构建 ms | 66.36 | 38.71 | 73.63 | 128.64 |
| 编辑后构建 ms | 66.02 | 86.06 | 72.40 | 179.63 |
| 编辑后构建并运行 ms | 159.38 | 192.93 | 164.82 | 500.38 |
| 编辑后构建并运行 P95 ms | 228.44 | 295.01 | 242.46 | 560.41 |
| 运行进程 RSS MiB | 1.66 | 4.01 | 1.81 | 1.80 |
| 可执行文件字节 | 33,432 | 2,214,658 | 469,000 | 473,272 |
| 编辑后目录净增 KiB | 36 | 34,388 | 460 | 1,312 |

除 P95 外均为中位数。Go 空缓存含标准库重建。Tenon 从全局初始化改用小对象栈初始化后，编辑构建从 66.57 到 66.02 ms，编辑并运行从 147.86 到 159.38 ms。两次独立测量只能确认文件体积下降，运行时间有波动。短程序可能被常量折叠，无法推断持续写入吞吐或堆内存性能。[首轮汇总](before-summary.jsonl) · [最终数据](raw.jsonl) · [最终汇总](summary.jsonl)
