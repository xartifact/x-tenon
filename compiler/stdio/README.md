# M7.1–M7.4 · 标准输出、标准错误、命令行参数与读取文件

PROD-034 · US-653 · MS-047 · TASK-1975、TASK-1976、TASK-1977、TASK-1978、TASK-1979、TASK-1980 · [路线图](../../ROADMAP.md) · [编译器](../README.md)

本片只在编译器中加入三个实验能力，不改变语言规范：

- `stdout(data)`：把 `data` 的字节原样写入标准输出，不附加换行。
- `stderr(data)`：把 `data` 的字节原样写入标准错误，不附加换行。

两者各接受一个 `read Bytes` 参数，调用结果是 `Unit`，可以出现在语句位置。字符串字面量可以直接传入；用户若定义了同名函数，调用用户函数，不使用内建。写入不改变程序返回值，返回值仍是进程退出码。写入失败时进程以非零状态结束，不会把失败当成退出码 0。

本片还加入实验性内建 `arg(index)`：

- `index` 是 `U64`；`arg(0)` 是程序名之后的第一个参数，不包含可执行文件路径。
- 结果是 `Bytes`，长度按参数字节数计算，不含结尾的 NUL。
- 下标越界或没有该参数时，向标准错误写入 `missing argument`，进程以 2 结束；不会向标准输出写入诊断，也不会返回空字节串冒充成功。
- 传入空参数时 `arg(0)` 仍是有效参数，结果长度为 0、退出码由程序决定。
- 用户若定义同名 `arg` 函数，调用用户函数，不使用内建。

本片还加入实验性内建 `read(path)`：

- `path` 是 `read Bytes`，结果是 `Bytes`。用户若定义了同名函数，使用用户函数。
- 普通文件返回全部字节；空文件长度为 0。读取完成后关闭句柄再继续执行。
- 路径不存在：向标准错误写入 `missing file`，进程以 3 结束，标准输出保持为空。
- 打开失败但不是不存在，或者路径是目录：关闭已打开的句柄，向标准错误写入 `unreadable file`，进程以 4 结束；不把目录内容当成文件字节。
- 无权限（打开失败且 errno 不是不存在）同样写入 `unreadable file` 并以 4 结束；打开失败时没有句柄需要关闭。
- 读取中途失败：关闭句柄，同样以 `unreadable file` 和 4 结束。
- 成功路径和打开之后的失败路径都执行关闭，诊断不写入返回的字节串。
- 常规文件在遇到结尾时，已读字节少于 `fstat` 给出的长度：关闭句柄并释放缓冲区，再向标准错误写入 `truncated file`，进程以 5 结束；标准输出保持为空。已读字节等于长度时仍按成功处理；空文件长度为 0，不是截断。
- `read` 返回后句柄已经关闭。同一程序可以再次 `read` 同一路径并得到相同字节。`read` 后提前 `return` 而不使用这些字节时，不留下未关闭的句柄。

## 文件关闭失败

TASK-2042 · 同步 `read` 独占一个描述符。打开失败不关闭，打开成功后每条退出路径只尝试关闭一次，失败不重试，以免误关已被系统复用的编号。

| 读取阶段 | 关闭失败时的退出码 | 标准错误 |
|---|---:|---|
| 已读完 | 6 | `close failed` |
| 读取、文件状态或分配失败 | 4 | `unreadable file` 后换行追加 `close failed` |
| 文件截断 | 5 | `truncated file` 后换行追加 `close failed` |

失败时释放当前缓冲区，本次字节不会交给调用者。已经完成的输出不会撤销。诊断最多追加 13 字节，标准错误写入尽力而为。此处直接终止进程，不做栈展开。当前调用之间不会同时持有两个打开的文件。

[故障测试](../tests/close.rs)只在测试生成的 LLVM 中替换系统调用，先实际关闭再注入错误。两个优化级别各覆盖九种组合，含第二次读取关闭失败。[参考执行器](../../architecture/program/safety/cleanup.test.ts)另测九次清理全失败仍逐项释放、只保留三条次级错误。未来引入可跨调用持有的原生句柄时，必须重验同时存活的资源。

## 读取成功后的缓冲区回收

TASK-2057 · 读取完整且关闭文件成功后，把最终缓冲区指针登记到当前函数的[清理槽](../bootstrap/storage/README.md)。函数退出时逆序释放，与 zeros 共享机制。移动和传参不会重复登记，局部存储视图不能逃逸。关闭或读取失败时当前缓冲区仍由原失败路径回收，致命退出不会向上展开调用栈。

[实测](../tests/close.rs)重定向测试程序的分配与释放函数，在 Debug 和 Release 对应的两个优化级别下，各运行 128 次辅助函数读取。每次下一轮申请前均要求上一轮受测存储已清零。普通文件路径同时包含 zeros、移动与 take，峰值 2 个受测分配，释放 256 次。空文件提前返回，峰值 1 个，释放 128 次。另分别注入读取失败与关闭失败，各释放 1 次。四种路径结束时受测存活数均为零。统计只覆盖测试程序主动申请的缓冲区，不代表进程 RSS。

## 三条真实输出

```tenon
module demo
pub fn start() -> U64 {
  stdout("ok")
  stderr("missing")
  return 42
}
```

在 x-tenon 根目录构建并运行：

```bash
cargo build --offline --locked --manifest-path compiler/Cargo.toml
compiler/target/debug/tenon build /tmp/demo.ten --entry demo.start -o /tmp/demo
/tmp/demo > /tmp/tenon-stdout 2> /tmp/tenon-stderr
code=$?
printf 'stdout=%s\n' "$(cat /tmp/tenon-stdout)"
printf 'stderr=%s\n' "$(cat /tmp/tenon-stderr)"
printf 'exit=%s\n' "$code"
```

两条通道分别为：

```text
stdout=ok
stderr=missing
exit=42
```

参数调用示例：

```tenon
module demo
pub fn start() -> U64 {
  stdout(arg(0))
  return 0
}
```

```bash
/tmp/demo hello > /tmp/tenon-stdout 2> /tmp/tenon-stderr
code=$?
printf 'stdout=%s\n' "$(cat /tmp/tenon-stdout)"
printf 'stderr=%s\n' "$(cat /tmp/tenon-stderr)"
printf 'exit=%s\n' "$code"
```

有参数时标准输出为 `hello`、标准错误为空、退出码 0；无参数时标准输出为空、标准错误为 `missing argument`、退出码 2。仅传入 `""` 时标准输出为空、标准错误为空、退出码 0。

## 本机构建并运行

以下步骤只在编写时的这一台 Darwin arm64 机器上执行过，使用本机已安装的 Rust 工具链与系统 clang；没有第二台机器的执行结果。命令均从 x-tenon 根目录逐字复制运行，构建带 `--offline --locked`。不要运行 `rustup update`、`cargo fetch`，也不要去掉 `--offline` 或使用任何联网安装工具链的命令。

```bash
cargo build --offline --locked --manifest-path compiler/Cargo.toml
mkdir -p /tmp/tenon-m75-scan
compiler/target/debug/tenon build compiler/stdio/scan.ten --entry demo.start -o /tmp/tenon-m75-scan/scan
printf 'abc' > /tmp/tenon-m75-scan/abc.txt
: > /tmp/tenon-m75-scan/empty.txt
mkdir -p /tmp/tenon-m75-scan/adir
printf 'abc' > /tmp/tenon-m75-scan/denied.txt
chmod u-r /tmp/tenon-m75-scan/denied.txt
run() {
  /tmp/tenon-m75-scan/scan "$1" > /tmp/tenon-m75-scan/out 2> /tmp/tenon-m75-scan/err
  printf 'exit=%s stdout=' "$?"
  cat /tmp/tenon-m75-scan/out
  printf ' stderr='
  cat /tmp/tenon-m75-scan/err
  printf '\n'
}
run /tmp/tenon-m75-scan/abc.txt
run /tmp/tenon-m75-scan/empty.txt
run /tmp/tenon-m75-scan/nope.txt
run /tmp/tenon-m75-scan/adir
run /tmp/tenon-m75-scan/denied.txt
chmod u+r /tmp/tenon-m75-scan/denied.txt
```

期望结果：

| 输入 | 标准输出 | 标准错误 | 退出码 |
|---|---|---|---|
| 内容为 `abc` 的普通文件 | `abc` | 空 | 0 |
| 空文件 | 空 | 空 | 0 |
| 不存在的路径 | 空 | `missing file` | 3 |
| 目录 | 空 | `unreadable file` | 4 |
| 去掉所有者读权限的普通文件 | 空 | `unreadable file` | 4 |

当前用户为 root 时跳过最后一行，执行完上述命令后临时文件权限已改回。截断不是手工步骤：已有测试 `read_truncated_file_reports_truncated_file` 用动态库制造截断，覆盖 `truncated file` 与退出码 5，可运行下方 `--test stdio` 复验。

这些步骤仍未进入 [SPEC.md](../../SPEC.md)，US-653 与 MS-047 仍未完成。

`compiler/verify.sh` 在 Darwin arm64 上会复跑上述五行并与 `stdio/scan-expect.txt` 差分比对；其他系统只向标准错误写一行跳过说明。`cargo test` 已覆盖截断、双读、提前退出、参数与标准输出，不在验收脚本中重复执行。本机构建并运行只在编写时的这一台 Darwin arm64 机器上执行过，没有第二台机器的结果；文件诊断是固定字符串。以上均为实验能力，尚未进入 SPEC。

## 复跑测试

本片测试只在 Darwin arm64 运行，运行时清空环境：

```bash
cargo fmt --check --manifest-path compiler/Cargo.toml
cargo clippy --offline --locked --manifest-path compiler/Cargo.toml --all-targets -- -D warnings
cargo test --offline --locked --manifest-path compiler/Cargo.toml --test stdio
```

测试覆盖：`stdout("ok")` 后返回 42，标准输出为 `ok`、标准错误为空；`stderr("missing")` 后返回 1；同一函数先写标准输出再写标准错误时两路互不混入；用户定义 `stdout` 时内建不写入进程标准输出；`arg(0)` 在有参数、无参数、下标越界和空参数四种情形下的输出与退出码；`read` 在普通文件、空文件、路径不存在和目录四种情形下的输出与退出码；去掉所有者读权限后以 `unreadable file` 和 4 结束（root 下跳过）；仅对子进程注入动态库使 `read` 提前返回 0 时以 `truncated file` 和 5 结束；同一程序对同一文件连续 `read` 两次输出 `abcabc`；只 `read` 后提前返回 9 时标准输出、标准错误均为空。

## 本片边界

无权限、截断和提前退出已纳入本片测试，但本片仍未进入 [SPEC.md](../../SPEC.md)；标准输出、标准错误、命令行参数与读取文件目前只是编译器说明中的实验能力。不要据此认为 US-653 或 MS-047 已完成。
