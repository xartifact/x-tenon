# M4.2 · 跨函数参数和资源存储

Phase 3D · MS-044 · US-650 · TASK-1952 · [路线图](../../ROADMAP.md) · [SPEC S03](../../SPEC.md)

在 compiler 目录执行。原生路径在 macOS arm64 验证。

```bash
cargo build --offline --locked
target/debug/tenon check calls/*.tenon
out=$(mktemp -d)
target/debug/tenon build calls/*.tenon --entry reader.start -o "$out/demo" --trace-cleanup
"$out/demo" || echo "exit $?"
cargo test --offline --locked --test calls
bun calls/replay.ts | diff -u calls/score.jsonl -
```

## 如何观察调用隔离

[reader](reader.tenon) 两次调用 [worker.step](worker.tenon)。每次进入 step 时，scratch 都从字节 A（65）开始。第一次把它改为输入字节，第二次由 change 决定是否改写。step 通过 [buffer.put](buffer.tenon) 把当前字节写入调用方的 output，返回本次改写前的字节。最后 reader 把 output 移交给 buffer.finish。

| 输入 | 第二次 change | 原生退出码 | 计算 |
|---|---|---:|---|
| B | false | 195 | 65 + 65 + 65 |
| B | true | 196 | 65 + 65 + 66 |
| F | true | 200 | 65 + 65 + 70 |

若第一次改写的 B 泄漏到第二次调用，首行就会得到 197。每次运行按顺序输出 drop scratch、drop scratch、move output、drop payload、drop input。move 标记所有权交接，接收方通过 payload 清理同一资源。合并成单模块后也验证了前两行。

## 实现与安全边界

- [语法和签名](../src/parse.rs)支持按值传 U64、Bool，Bytes 形参须写 read、edit 或 take。调用点允许省略 read。支持省略 Unit 返回类型和独立 Unit 调用。原生入口仍要求无参。
- [静态检查](../src/hir.rs)按源码顺序检查参数。共享借用可共存，独占访问持续到实参求值结束，覆盖后续嵌套调用。edit 只接受 var 拥有者或 edit 形参，调用可能写入整个缓冲区。take 只接受拥有者。若后续实参通过 ? 提前退出，尚未进入被调函数，调用方负责清理。惰性回退分支中的移交在合流时保留条件清理。
- [MIR](../src/mir.rs)检查实参定义是否支配调用点，追踪本地写入及经 edit、take 传出的潜在写入。[LLVM 生成](../src/native.rs)以 i64 传标量，以指针和字节长度传缓冲区及只读切片，辅助函数返回标签和载荷。内部约定尚未冻结。调用方和接收方共享底层字节。
- 辅助函数的可写字面量按次在栈上初始化。按 16 字节对齐后每个辅助函数合计上限为 4096 字节，超出时报 helper_storage。只读常量可共享。take 可能在下游重新绑定为 var，因此保守地按可写存储处理。
- [回归测试](../tests/calls.rs)检查本样例无追踪 LLVM IR 中没有 malloc、memcpy、memmove 或可写全局变量。该检查仅覆盖生成的 IR，不代表机器码复制次数或吞吐量测量。测试还覆盖只读切片边界、越界写值、转移后访问、别名冲突、借入参数非法转移与错误提前返回。
- 当前 Bytes 实参须先绑定到名称。临时拥有值、递归、借用记录返回尚未覆盖。M4.3 继续验证逐字段来源，M4.6 才复测完整三模块工作负载及六语言七条构建路径。

## pi Small 验收

[同一迁移题](trial.ts)独立作答三次。使用 pi 的 x-herald/Small、high、禁工具，加载完整 SPEC、EBNF 和项目技能。任务要求固定 buffer 接口，修复 worker 和 reader 的调用权限、可变性、别名冲突和最后一次移交。

[三份首答](raw.jsonl)中两份直接满足严格 JSON。第三份带 Markdown 围栏，JSON 读取失败。[重试](repair.ts)提供实际解析错误和原回答，得到[格式修复](repairs.jsonl)。去除围栏后比较，修复前后两个源码字符串完全一致。此次重试使用 5,778 输入和 14,502 输出 token。编译器诊断修复能力不能由这次格式修复推断。

[回放](replay.ts)核对模型、提示词、修订摘要、目标词元、退出码和完整清理顺序。[记录](score.jsonl)显示严格首答 2/3，一次重试后 3/3，三组输入共 9/9 次原生运行通过。样本只覆盖这道题。
