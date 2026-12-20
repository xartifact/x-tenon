# 复现与成本 · TASK-1812

[返回研究报告](README.md) · macOS 27.2.1，Apple M4 Pro，Clang 21.0.0，Zulu JDK 21.0.2。测试在临时目录构建，日志保留关键诊断、运行输出和预期失败。39 个脚本检查项包含同一源码的不同模式，不是 39 个独立问题。每种语言按其类型模型选取可比反例，不做综合分数。

## 工具与输入

| 版本 | 分发文件 | SHA-256 |
|---|---|---|
| Rust 1.100.0 | 本机 rustc，提交 0ef1bc386 | 未另下载 |
| [Hylo 新编译器](https://github.com/hylo-lang/hylo-new/releases/tag/v0.0.11) | hylo-v0.0.11-macos-arm64.tar.zst | 15a66150b5633ca99c3016bb9b9e44da8e9a92009a3d8a0abd161f35afb419d2 |
| [Pony 0.78.2](https://github.com/ponylang/ponyc/releases/tag/0.78.2) | ponyc-arm64-apple-darwin.tar.gz | ff532b402f67572c5a62da840f5008b43865cd33f6bf7afc64dc476c5ad0c582 |
| [Vale v0.2.0](https://github.com/ValeLang/Vale/releases/tag/v0.2.0) | Vale-Mac-0.2.0.28.zip | c292140329db8465f46b9cff33d1ac776f1133a45e275694ea54647457c1612b |

Hylo 与 Pony 哈希对照 GitHub 发行元数据。Vale 哈希为实测记录。Vale 的后端生成 x86_64，使用 Rosetta，脚本将 Clang 链接目标限定为 x86_64。避免与原生 ARM64 比速度。先将 HC、PONYC 指向解压后的绝对可执行文件路径，VALE_HOME 指向包含 valec 的目录。hc 在本机还有同名程序。

```bash
bash run.sh rust
bash run.sh hylo
bash run.sh pony
bash vale/run.sh
```

[主脚本](run.sh)和[Vale 脚本](vale/run.sh)要求预期拒绝的样例命中特定诊断或退出路径。Rust 13 项、Hylo 8 项、Pony 6 项、Vale 4 份输入 × 3 个模式。两次结果逐字节一致。Rust 正例内含多条断言。测试范围不包含多线程内存模型证明、分配器正确性、FFI 或所有权编译器的完备性。

## 是否能缩小推理范围而不增加运行成本

[projection.rs](rust/projection.rs) 的 origin 通过显式来源返回较长切片，再取首字节。scoped 在同步回调内读首字节，只带出数值。对空、单字节、双字节的九个组合验证输出一致。[callback_escape.rs](rust/callback_escape.rs) 验证把该回调参数作为结果带出会被拒绝。Rust 的闭包参数仍能表达对外部其他值的借用，限制针对传入的局部视图。

```bash
tmp=$(mktemp -d)
rustc --edition=2024 -O --test rust/projection.rs -o "$tmp/check"
"$tmp/check"
rustc --edition=2024 -O --crate-type=lib --emit=asm rust/projection.rs -o "$tmp/projection.s"
rustc --edition=2024 -C opt-level=3 -C target-cpu=native rust/cost.rs -o "$tmp/cost"
"$tmp/cost"
```

[保存的 ARM64 汇编](rust/projection.s)末行把 scoped 绑定到 origin。同一个函数体，没有额外回调调用或堆分配。该证据限于可内联、单态化、同步、无捕获的具体函数。跨动态边界、挂起和需要保存借用的 API 仍须另测。

## 代号比较每次要付多少成本

[微基准](rust/cost.rs) · [原始数据 A](rust/cost.txt) · [原始数据 B](rust/repeat.txt)

在安全 Rust 中比较三种求和循环。0 用 u32 索引和 u32 值。1、2 均用 8 字节 Key 和 8 字节 Slot，仅模式 2 比较代号并在失效时返回 None。模式 1 只作全有效输入的实验对照，不能作为可失效句柄的实现。模式 2 在计时前断言错误代号会被拒。保留数组边界检查。每轮 4,194,304 次访问，先预热一轮，再轮换三种模式的顺序，记录 15 轮中位数。表中各格为两个批次的纳秒/访问，属于循环摊销时间。

| 元素与顺序 | 0 紧凑 | 1 同布局不比较 | 2 同布局比较 | 2 相对 1 |
|---|---:|---:|---:|---:|
| 4,096 顺序 | 0.299 / 0.255 | 0.349 / 0.297 | 0.444 / 0.375 | +27% / +26% |
| 4,096 打乱 | 0.258 / 0.261 | 0.297 / 0.301 | 0.378 / 0.379 | +27% / +26% |
| 1,048,576 顺序 | 0.271 / 0.270 | 0.320 / 0.313 | 0.407 / 0.403 | +27% / +29% |
| 1,048,576 打乱 | 0.606 / 0.606 | 0.657 / 0.654 | 0.897 / 0.896 | +36% / +37% |

同布局对照包含额外读取、比较、控制流和编译器优化差异。它不隔离单条指令成本。两组大数组有效载荷分别为 8 MiB 与 16 MiB。没有测无效命中比例、并发回收、分配、缓存污染、功耗和业务吞吐，也没有锁频或固定核心。结果只支持优先验证“一次解析、多次局部访问”，不可直接外推给 Vale、Tenon 或所有指针。
