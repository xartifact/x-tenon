# TASK-1814 复现实验

[结论](README.md) · [原型设计](tenon.md)

2026-12-16，Apple M4 Pro，arm64，macOS 27.2.1，Bun 1.4.5。下列命令从本目录在 Bash 执行。D 指向独立临时目录，预装所列工具，另存输出以免覆盖仓库记录。计时单位均为 ms，各轮取中位数。没有清空操作系统文件缓存、固定 CPU 频率或测量能耗。只比较同一试验内的配置。

## 环境与命令

- 使用 [Unison UCM 2.0.2](https://github.com/unisonweb/unison/releases/download/release/2.0.2/ucm-macos-arm64.tar.gz)，归档 SHA-256 为 `b412164f26c2bae9187a7b22c4fe30928e590617571562d32b94a96b50cf29ee`。Salsa 使用稳定 rustc 1.100.0 和 [Cargo.lock](salsa/Cargo.lock)。Dafny 4.11.0 同[上一轮](../04-effects-and-verification/README.md)。
- 同一 nightly 的 rustc、标准库、rust-analyzer 与 Cranelift 见[下载地址与 SHA-256](evidence/rust-dist.txt)。分别解压并在各自目录运行 `./install.sh --prefix="$D/night" --disable-ldconfig`。实测 rustc 1.102.0-nightly 2c3183f9c，LLVM 23.1.7。
- [Nix 2.32.4 Linux arm64](https://releases.nixos.org/nix/nix-2.32.4/nix-2.32.4-aarch64-linux.tar.xz) 归档 SHA-256 为 `ee8541c595a283079a52ca14b1db7f88f2d927d6f46b61bcede5abfb104e5b57`。仅在一次性容器执行 [lab.sh](nix/lab.sh)，其中会运行垃圾回收。Ubuntu 镜像标签未固定摘要。

```bash
: "${D:?Set D to the absolute tool directory}"
(cd unison && HOME="$D" "$D/ucm/ucm" transcript identity.md)
CARGO_TARGET_DIR="$D/cargo" cargo run --locked -q --manifest-path salsa/Cargo.toml
DAFNY="$D/dafny/dafny" bun proof/check.ts > "$D/proof-run.json"
docker run --rm --network none -i -v "$D/nix-2.32.4-aarch64-linux/store:/nix/store:ro" ubuntu:24.04 bash < nix/lab.sh
for i in 1 2; do
  RA="$D/night/bin/rust-analyzer" bun analyzer/lsp.ts > "$D/ra-$i.json"
  RUSTC="$D/night/bin/rustc" bun backend/bench.ts > "$D/backend-$i.json"
done
RUSTC="$D/night/bin/rustc" bun backend/phases.ts > "$D/phases-run.json"
RUSTC="$D/night/bin/rustc" bun backend/disk.ts > "$D/disk-run.json"
```

UCM 会重写 transcript 输出，disk.ts 会更新两份反汇编文本。需要保留原文件时在研究目录副本执行。各脚本的临时构建目录独立。

## 身份、失效与查询

**Unison。** [输入](unison/identity.md)及[UCM 输出](unison/identity.output.md)。独立代码库中 negateBool 改名 flipped，再把 x 改为 other，定义短哈希一直为 #h22mi2u6bm，answer 为 #q4asv06e20。将取反改为恒等且在同一段再次提交 answer，分别变成 #rbr5fr30p1 与 #huvn37gdk4。这里只测试显式再次提交引用者的行为，未验证自动传播。

**Salsa 0.28.7。** [脚本](salsa/src/main.rs)把四个字段和注释作为微型语言，另外提供内联开关、目标和策略。每轮按固定次序读取五个结果并对照全新数据库。[原始轨迹](evidence/salsa.txt)中 1 表示执行对应查询体，位次见[矩阵](README.md)。改实现时四个投影都重新求值，但仅实现结果改变。切换内联使对象依赖由签名扩展到实现，关掉后下一次编辑不再重算调用方对象键。字符串仅模拟键的组成，生产实现须使用无歧义编码。实验没有调用真实编译后端或求解器。

**rust-analyzer。** [LSP 驱动](analyzer/lsp.ts)创建含 514 个函数的单文件工程，关闭 sysroot、构建脚本、过程宏及诊断。预热后每轮依次热读、加注释行、改常量、返回类型从 u32 改为 u64、恢复。每次全文 didChange 后立即在调用点 hover，断言类型文本。两个会话各 12 轮，共 120 个样本。

| 会话 | 热读 | 注释 | 实现 | 签名 | 恢复 |
|---|---:|---:|---:|---:|---:|
| [一](evidence/analyzer.json) | 0.142 | 1.573 | 1.540 | 1.572 | 1.520 |
| [二](evidence/analyzer-repeat.json) | 0.145 | 1.640 | 1.544 | 1.575 | 1.624 |

最大值 7.971。含客户端序列化、传输和请求等待。服务有本地配置文件缺失的监听警告，全部类型断言通过。签名变更时 client 仍声明 u32，此处仅确认看到了新类型。无法据此判断内部重算数量或工程诊断是否完成。

## 证明复用

[驱动](proof/check.ts)读取 [Window](../04-effects-and-verification/dafny/Window.dfy)、[Rollback](../04-effects-and-verification/dafny/Rollback.dfy)、[Weak](../04-effects-and-verification/dafny/Weak.dfy)。仅对此固定文本裁掉 Advance 实现和特定尾注释，将剩余文本、版本、策略一起散列。未命中运行单核 Dafny 过滤 Caller，只有成功结果进入进程内 Map。每轮另跑全量验证并核对调用方结果。[日志](evidence/proof.json)含键、耗时和每项结果。

| 变更 | 调用方命中 | 调用方 | 全量 |
|---|---|---|---|
| 初始 | 否 | 通过 | 通过 |
| 加注释、加法换序 | 各命中一次 | 通过 | 通过 |
| 破坏回滚 | 是 | 通过 | 拒绝 |
| 删除保证 | 否 | 拒绝 | 拒绝 |
| 恢复 | 是 | 通过 | 通过 |
| 更换策略标签 | 否 | 通过 | 通过 |
| 资源上限 1，连续两次 | 均未命中 | 未知 | 未知 |

策略标签用于模拟强制失效。命中 4/9 是这个特定序列的结果。驱动没有通用解析器，也没有导出可重放证明，不能用作生产验证缓存。每轮都做了全量校验，未据此估计节省时间。

## 代码生成与运行

[负载](backend/workload.ts)由 192 个禁止内联的算术函数串接，重复 10,000 次。另一段扫描 65,536 个 u32，预热三次再执行 256 次，含 wrapping_mul、旋转和累加。[驱动](backend/bench.ts)每轮轮换四种配置，两个会话各八轮。编辑只改 f0 的异或常量。检查跨配置输出，并比较编辑后增量与重新构建的校验值。校验值一致仅覆盖所测输入。

| 后端与优化级别 | 生成对象 | 完整构建 | 空增量目录 | 无修改重编 | 编辑后增量 | 扫描 | 调用链 | 可执行 B |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| LLVM 0 | 55.11 / 54.21 | 105.48 / 109.30 | 112.47 / 117.48 | 95.63 / 97.60 | 103.25 / 105.71 | 77.53 / 75.52 | 7.14 / 7.43 | 360128 |
| Cranelift 0 | 49.09 / 49.91 | 101.24 / 104.18 | 111.98 / 113.22 | 95.75 / 98.13 | 100.99 / 103.18 | 81.15 / 79.54 | 3.02 / 3.07 | 376656 |
| LLVM 3 | 92.84 / 96.78 | 152.63 / 157.76 | 169.41 / 170.67 | 105.16 / 105.20 | 156.84 / 160.30 | 1.682 / 1.357 | 2.951 / 2.415 | 360000 |
| Cranelift 3 | 58.81 / 56.16 | 108.25 / 111.17 | 113.55 / 118.44 | 94.19 / 100.52 | 104.06 / 106.97 | 47.188 / 44.092 | 2.407 / 2.395 | 376640 |

斜线左右为[会话一](evidence/backend.json)和[会话二](evidence/backend-repeat.json)，原始 scan、batch 为 ns。统一 panic abort、无调试、剥离符号。生成对象使用单代码生成单元，含前端、进程启动和写盘，不能当作纯后端时间。可执行使用八单元。相同优化等级不代表相同优化过程。无修改仍调用 rustc，未经过 Cargo 的新鲜度判断。0 级完整构建只差 4–5 ms。

[阶段实验](backend/phases.ts)独立轮换八轮，开启 -Ztime-passes。[结果](evidence/phases.json)中仅发射元数据、LLVM 默认 3 级、LLVM 关闭 LTO、Cranelift 3 级墙钟分别为 34.44、148.87、140.88、107.72。type_check_crate 均为 3，codegen_crate 分别为 0、11、11、11。默认 LLVM 的 LLVM_thinlto 为 35，关闭后墙钟仅减少约 8。阶段存在并行和重叠，标签可能沿用 LLVM 命名，不能求和或直接按差值分摊。[LLVM 对象](evidence/llvm-scan.txt)可见 mul.4s，[Cranelift 对象](evidence/cranelift-scan.txt)可见 bl。单单元反汇编只提示进一步检查向量化和调用开销，无法单独解释八单元运行时间。

## 存储

[Nix 输出](evidence/nix.txt)中相同名称与内容重复添加返回同一路径。两个不同名的 1 MiB 全零文件经 optimise 后共享 inode，链接数为 3。保留 alpha 根时回收 beta 释放 0 MiB，移除根后再回收释放 1 MiB。实验只涉及添加普通文件及硬链接，不推断所有派生构建的寻址规则。

[磁盘脚本](backend/disk.ts)在四个独立路径构建，前三份相同，第四份改一个常量。取 3 级优化、八单元，按 SHA-256 汇总可执行文件和增量目录普通文件，排除锁文件。[清单](evidence/disk.json)如下。

| 后端 | 原始 B | 唯一 B | 对象可省 | 状态可省 | 可执行可省 | 总可省 |
|---|---:|---:|---:|---:|---:|---:|
| LLVM | 7,166,632 | 6,151,582 | 55.52% | 3.97% | 50% | 14.16% |
| Cranelift | 7,065,348 | 6,140,155 | 60.26% | 0.04% | 50% | 13.09% |

四份 dep-graph.bin 分别合计 4,220,744 和 4,259,872 B。重映射路径后总比例在两位小数上相同。这里只统计事后可合并的相同整文件，未实际建立共享存储。未计工具链、源码、注册表、文件系统块、压缩和索引成本，不能替代真实工作树净增量。
