# Tenon 0.2.0 自举验证

2026-12-23 · US-664 · MS-051 · TASK-2075

11 个 Tenon 模块可以从自己的源代码连续构建自身。macOS 27.2.1 arm64 上，第二代与第三代生成的 C 和编译器二进制分别逐字节一致。换用第三代作为起点，从这 11 个模块重新构建的结果仍一致。自举对象是 [emit.start](emit.ten) 及其依赖。完整 Rust 产品工具链的替换、版本发布与语言冻结独立评估。

## 构建过程

1. Rust 种子从 11 份 Tenon 源码构建第一代。源码包由 Bash 按原始字节加长度前缀，打包不解析 Tenon。
2. 第二代与第三代各使用新目录。初始目录中只有上一代编译器和相同源码包。运行上一代输出 C，再运行系统 Clang 生成本代 tenon。两条命令都使用空环境和空 PATH。生成器不调用旧前端。系统 SDK、链接器、C 库仍由 Clang 与操作系统提供。没有使用文件系统沙箱。
3. 第三代重新生成 C，逐字节比对。随后使用两代生成的词法器及类型检查器处理实际项目、错误输入和自身源码包。独立回放工具在构建完成后调用 Rust 和 Bun，核对旧诊断与 Agent 答卷。

在 compiler 目录执行下列命令，输出目录必须尚不存在。完整验收使用 [accept.sh](accept.sh)。独立复验只需 [selfhost.sh](selfhost.sh)、trace.h、11 份源码、一个已有的 Tenon 编译器或由其生成的 C，以及宿主工具。

```bash
cargo build --offline --locked
bash bootstrap/emit/accept.sh target/debug/tenon
bash bootstrap/emit/selfhost.sh --seed target/debug/tenon target/bootstrap-a
bash bootstrap/emit/selfhost.sh --from target/bootstrap-a/third/tenon target/bootstrap-b
cmp target/bootstrap-a/third/tenon target/bootstrap-b/third/tenon
bash bootstrap/emit/kit.sh target/bootstrap-b target/tenon-bootstrap.tar.gz
```

离线实验包还可以直接由 compiler.c 启动。见[包内说明](KIT.md)。本机使用 Apple Clang 21.0.0、C11、-O1、Clang cleanup 属性和 POSIX 接口，脚本依赖 Bash、标准文件工具及 shasum。本轮结果限于 macOS。后续 [TASK-2077](../product/linux/README.md) 单独验证 Linux x86_64 的可重复性。

## 验收结果

| 对象 | 第二代与第三代 |
|---|---|
| 输入包 | 118,915 字节，11 个模块 |
| 生成 C | 375,550 字节，完全相同 |
| 可执行文件 | 98,312 字节，完全相同 |
| lexer 扫描自身 | 7,727 字节，完全相同。非法 UTF-8 和文件缺失的结果一致 |
| scalars 检查 11 模块 | 6,274 个类型位置，106,658 字节，完全相同 |
| 诊断 | 7 种拒绝状态一致。6 类诊断另以 Rust 对照首位置与关联位置。调用环在生成器拒绝，仅有状态码 |
| 内存事件 | 单独为生成的 C 注入 [trace.h](trace.h)，两代均记录 965 个分配、扩容及释放事件，顺序一致，结束时尚未释放的分配数为零 |
| Agent 修改 | 两代分别编译 3 份首次答案和 3 份修复。与旧档一致，首次 0/3，修复后 2/3。原始第三份在不可变参数赋值处拒绝，第一份修复仍未正确写游标 |

[原始摘要](generations.txt)记录输入、编译器、词元、类型事实、诊断状态与事件的 SHA-256。初次实验使用不同输出名 g2、g3，两个 Mach-O 文件仅第 97,534 字节不同。codesign 显示链接器临时签名标识分别为 g2、g3。在不同目录中都以 compiler.c 和 tenon 为输入与输出名后，无需剥离签名或修改任何字节即可通过 cmp。

## 仍需保留的边界

- 该版本以 C 作为中间语言。使用本次生成的编译器或 C 可在没有 Rust 的情况下延续构建。若只有 Tenon 源文件，仍需先取得一个可信的启动编译器。代际相同不能证明实现没有共同缺陷。
- 自举 CLI 生成 C，构建脚本负责调用 Clang。Rust 版完整 build/check、包管理、缓存、原生后端和 JSON 诊断尚未迁移。可用范围见[实验记录](README.md)。
- 测试覆盖实际自编译路径的正常分配平衡。错误退出、分配失败和文件关闭失败仍需独立验证。追踪不包含宿主 C 库内部的分配。
- [比较运算符候选 TASK-2064](../compare02/README.md) 后续已完成跨工具链验证。1.0.0 之前允许继续修改语言设计和自举接口。
