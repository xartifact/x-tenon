# 实验方法与复现

[结论](README.md) · [Tenon 提案](tenon.md) · [按组汇总](evidence/summary.jsonl)

## 实验设置

2026-12-16，Apple M4 Pro，12 核，24 GiB，macOS 27.2.1，arm64，Git 2.55.0，Bun 1.4.5。rustc 1.100.0 (0ef1bc386)，LLVM 23.1.5，Cargo 1.100.0 (3acc79c0c)，Zig [0.17.1 macOS arm64 包与校验值](evidence/zig.json)。采用本机开发配置，每个命令 -j2，四路并发上限与单路不同。没有固定 CPU 频率、清空系统文件缓存或做大样本显著性检验。原始记录使用 ms 与 B，报告按 2²⁰ B 折算 MiB。

- **同题程序**。[Rust](fixture/src/main.rs) 通过 [锁定的 sha2 0.10.9](fixture/Cargo.lock) 和 [Zig](fixture/src/main.zig) 通过标准库计算 65,536 个相同字节的 SHA-256。仅修改 tag 函数常量。独立用 Bun 的 node:crypto 检查摘要。程序功能相同，编译器、标准库、外部包数量、调试模式均不同。不能据此排名语言。
- **真实项目**。[ripgrep 15.1.0 发布源码](https://github.com/BurntSushi/ripgrep/releases/tag/15.1.0)，使用归档原有 Cargo.lock。仅构建默认功能 rg 二进制。在 main 入口插入树专属 stderr 标记，运行 rg --version 检查版本、退出码和标记。源码归档与测试程序装入同一临时 Git 仓库，build.rs 读取的是该实验提交。没有运行全部上游测试，正确性结论限于探针。
- **四棵工作树**。[setup.sh](setup.sh) 在独立仓库创建同一 HEAD 的四个 detached Git worktree。无论是否共享，中间构建目录按组重新创建，最终输出始终每树独立。工作树和缓存都在同一台机器的本地磁盘。所有变体复用已预取的同一个临时 CARGO_HOME 或同一个已预热 Zig 全局目录。没有使用用户的既有 target。
- **冷启动**。Cargo 锁定依赖已预取，使用 --frozen。冷表示无该组编译输出，下载延迟未知。Zig 另测全局与本地同时清空的[独立复跑](evidence/cold.txt)，对照[首轮](evidence/cold-overlap.txt)。首轮末尾与 zig-local-0 的 tree1 重叠，所以该 tree1 仅保留原始值，比较本地冷构建采用随后三棵树的中位数。项目归档下载、工具安装和 Git checkout 不计入构建。

## 测量协议

[bench.ts](bench.ts) 为主驱动。每条命令结束后执行程序检查结果，再统计目录。秒表包括进程启动和等待，不含源码写入、输出验证与空间扫描。并行计时从派发到最后一个构建进程返回，四份程序在整批结束后依次运行。每组末尾恢复源码。实际命令和环境变量由驱动生成。

| 组别 | 目录与选项 |
|---|---|
| local | Cargo 每棵树的 CARGO_BUILD_BUILD_DIR 与 CARGO_TARGET_DIR 指向同一私有目录。Zig --cache-dir 及 --prefix 各树独立。 |
| share | 只将中间目录改为组内共享。Cargo 共用 CARGO_BUILD_BUILD_DIR，Zig 共用 --cache-dir。所有目标输出仍独立。 |
| lean | ripgrep 私有目录，CARGO_PROFILE_DEV_DEBUG=0。 |
| noinc | ripgrep 私有目录，CARGO_INCREMENTAL=0。 |
| clone | 从 rg-local-0 恢复基线后的 out0 顺序执行四次 macOS /bin/cp -cpR，然后四树各自构建。seedMs 只计一次，基线制作成本另算。 |

- **序号 0**。按顺序构建树 1 至 4，均使用相同内容。然后在树 1 完成三轮无修改与单函数编辑，值为 11、12、13，最后恢复 10。表中的后续树为 2–4 中位数。warm0 包含切回树 1 的影响。
- **序号 1、2、3**。空目录同时构建四份相同源码，随后三轮各树改为不同值 20–23、24–27、28–31。每轮立即无修改重复，再统一恢复。编辑、重复报告各三批中位数，首批只有一次。Rust 小程序共享组最初遇到错误即触发断言退出，未纳入汇总。改用完整记录后用两个新目录重跑为 2、3。
- **证据格式**。Cargo JSON 的 compiler-artifact 按 fresh 和非 fresh 计数，包含构建脚本等，不能等同于 crate 数或 rustc 内部查询命中。锁等待字段只表示打印过提示，不能据此推算等待时长。Zig 保留 --summary all 文本。早期 Zig 和 rust-local、rust-share-0 由断言校验，未序列化逐次摘要。后续记录含 checks，错误保留在结果中。汇总的 errors 为观察到的错误数，count 为执行验证的程序数。
- **磁盘口径**。扫描最终输出和中间目录，按设备与 inode 去重，blocks 为 st_blocks × 512，含目录，bytes 为普通文件逻辑长度。跨目录硬链接只归给先遍历到的位置，分类不可独立相加两次。total 不含 global、工具链、源代码、Git 元数据、临时峰值或预置种子。global 是该时刻单份共享目录的独立统计。macOS 克隆可共享底层块，按 inode 统计无法扣除全部共享区间。不能将它直接当作物理新增量或清理收益。
- **追加对照**。[freshness.ts](freshness.ts) 串行构建两份预先写好的不同源码，只更新第二份 mtime 后再切回第一份。[inspect.ts](inspect.ts) 对恢复后的目录逐个文件计算 SHA-256，报告组内逻辑唯一字节。[watch.ts](watch.ts) 在单独源码副本中用 25 ms 防抖和 10 ms 轮询，直到新程序输出正确。该时间包含执行与校验，不与单次 CLI 墙钟直接比较。

## 复现顺序

在本目录的独立副本运行。预先安装所列版本并将 zig 放入 PATH。需要 Bash、Bun、Git、Cargo、curl、tar、shasum 和 macOS 的 cp。保留约 10 GiB 临时空间。网络只用于准备依赖，首次使用的 Cargo 镜像由本机配置决定。准备脚本校验 ripgrep 归档并创建四棵实验工作树。

```bash
export D=$(mktemp -d /tmp/tenon1807.XXXXXX)
bash prepare.sh
export ZIG_GLOBAL_CACHE_DIR="$D/zcold"
(cd "$HOME/.codex/worktrees/$(basename "$D")-1/tenon-lab/fixture" && zig build -j2 --summary all)
bun bench.ts zig-local-0 zig-share-0 zig-local-1 zig-share-1
bun bench.ts rust-local-0 rust-share-0 rust-local-1 rust-share-2 rust-share-3
bun bench.ts rg-local-0 rg-share-0 rg-local-1 rg-share-1 rg-lean-1 rg-noinc-1 rg-clone-1
bun watch.ts -fincremental
bun watch.ts -fno-incremental
bash cold.sh
bun freshness.ts
bun inspect.ts rg-local-1 rg-noinc-1 rg-lean-1 rg-share-1 rg-clone-1 rust-local-1 zig-local-1 zig-share-1
bun report.ts "$D"
```

[prepare.sh](prepare.sh) 将准备过程合并为脚本，复现时直接用已保存的锁文件。首轮预热改为顺序执行以消除重叠。显式增量模式若失败，单独记录错误后继续其余命令。原始各组 JSONL 写到 D，目录要求为空，每组只运行一次。[cold.sh](cold.sh) 强制使用另一套空缓存。[report.ts](report.ts) 不传路径即可核对所附数据。实验结束后仅移除此次创建的工作树和临时目录，不执行全局清理。
