# Debug 与 Release 实测

TASK-2046 · 2026-12-22 · [Apple M4 Pro 环境](tools.txt) · [48 条记录](samples.jsonl) · [汇总](summary.jsonl)

在 compiler 目录执行以下命令，输出路径须为可写目录中的文件。

```bash
cargo build --offline --locked
target/debug/tenon build loops/bench/scan.ten --entry scan.start -o scan --profile release
```

`--profile debug` 是默认值，生成目标代码时用 clang -O0，`release` 用 -O2。这里的模式仅选择目标程序优化级别，不为 Debug 增加调试符号。两者保留溢出、边界和清理检查。[文件关闭](../stdio/README.md#文件关闭失败)在两档各注入九组情形。循环题复用同一批 [Small 答卷](../loops/expected.jsonl)，两档均复现首答 2/3 和第三份修复成功，保留首答错误，未重新抽样。

`store build` 与 `store lock` 可指定模式。锁含 profile，旧锁缺此字段按 debug 读取。`rebuild`、`update`、`fanout` 继承锁定值，显式要求另一模式会在发布前拒绝，切换请另建锁。锁是本地受信输入，模式不参与源码摘要，产物仍按字节摘要共享。详见[测试](../tests/profiles.rs)。

## 同源对照

| 模式 | 全量构建 ms | 运行 ms | 逻辑 MiB/s | 锁定重建 ms | 四路硬链接 ms | 文件字节 |
|---|---:|---:|---:|---:|---:|---:|
| Debug | 63.506 | 28.477 | 281 | 2.307 | 2.578 | 33,608 |
| Release | 65.910 | 16.278 | 491 | 2.305 | 2.578 | 33,608 |

表中耗时为中位数。预热两轮后交替顺序串行跑 24 对。每次用新目录编译并链接，系统缓存未清空。每对使用相同动态参数，按[六语言扫描题](../loops/bench/README.md)扫描 16 KiB 共 512 次，逐次核验退出值。每个程序预跑一次，再计启动至退出时间。运行 P95 分别为 31.057 和 21.605 ms。Release 在这个负载上吞吐约为 Debug 的 1.75 倍，全量构建多 2.404 ms。单个循环不代表编译器自举或一般应用，历史六语言数据也非本轮同批采集。

用同卷四个目录模拟工作树输出。两种模式分别独立构建四次，各占 144 KiB。按设备与 inode 去重，库对象及全部硬链接共 36 KiB，另有一个锁 4 KiB，合计 40 KiB。以 stat.blocks × 512 计文件分配量，不含目录、源码、工具链及临时峰值。未测试跨卷共享。

## 复验

在 compiler 目录执行 `bash verify.sh` 离线核对摘要、原始数据与汇总。重新采样时保留历史数据，使用新文件。

```bash
cargo build --offline --locked
out=$(mktemp -d)
bun profiles/bench.ts > "$out/samples.jsonl"
bun profiles/report.ts "$out/samples.jsonl"
```
