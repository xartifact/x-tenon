# Tenon 原生编译器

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
compiler/target/debug/tenon check compiler/baseline/demo.tenon --format json
bash compiler/verify.sh
```

以上路径使用 Cargo 的默认 target 目录。最后一行是离线验收，另需 Bun、rustfmt、Clippy、shasum 和已缓存的依赖。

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
