# TASK-1813 实验记录与复现

[研究结论](README.md) · [主脚本](run.sh) · [首轮](evidence/times.tsv) · [复跑](evidence/repeat.tsv)

macOS 27.2.1，Apple M4 Pro，Apple Clang 21。使用发布包中的命令行工具，未全局安装。以下为原始下载文件 SHA-256，已与各 GitHub Release 资产摘要核对。

| 发布页 | 文件 | SHA-256 |
|---|---|---|
| [Koka 3.2.9](https://github.com/koka-lang/koka/releases/tag/v3.2.9) | koka-v3.2.9-macos-arm64.tar.gz | b71fe2237b5f6b11116e296497b9756136a6d2a2514dcbf022aa9f620f04c088 |
| [Roc 0.1.0](https://github.com/roc-lang/roc/releases/tag/0.1.0) | roc-macos_apple_silicon-0.1.0.tar.gz | 6143ed7eb2b5bebaefa6c4b48f97dede0e97644d4fde076b6258076cbecfc504 |
| [Dafny 4.11.0](https://github.com/dafny-lang/dafny/releases/tag/v4.11.0) | dafny-4.11.0-arm64-macos-13.zip | c90c75e7d5db9c6ccbb7127840dfe43f0ac938b039a7ebed146d8ead383a572f |
| [Lean 4.37.0](https://github.com/leanprover/lean4/releases/tag/v4.37.0) | lean-4.37.0-darwin_aarch64.tar.zst | c2873ef9f2c3432ce57ae33a5a177cc5bb3a1e7d566c154ba3af5b85f0c68676 |

将四个工具所在目录加入 PATH，保留各自的相对目录结构。Dafny 使用随包解析的求解器。脚本指定系统 Clang，输出目录默认 observed。计时表每行是探针名、进程退出码、墙钟秒数，含进程启动和相应的编译或测试。每一轮生成新的 Koka 构建目录，轮内共享，Roc 显式关闭缓存。负例必须命中指定诊断。31 条命令不是 31 道独立问题。

```bash
bash run.sh observed
diff -u <(cut -f1,2 evidence/times.tsv) <(cut -f1,2 observed/times.tsv)
cmp observed/plain.s observed/window.s
```

## 证据入口

| 范围 | 输入 | 实测与限制 |
|---|---|---|
| Koka 5 条 | [正例](koka/window.kk)、[漏处理](koka/leak.kk)、[额外输出](koka/noisy.kk)、[严格边界](koka/strict.kk)、[分配](koka/alloc.kk) | C 后端 -O2。确认两处效果错误、一次分配警告及两版输出。未测多次恢复、真实 I/O 和处理器吞吐 |
| Roc 6 条 | [正例](roc/Window.roc)、[边界](roc/Strict.roc)、[标注冲突](roc/Leak.roc)、[有作用的断言](roc/EffectTest.roc) | check 和 test 单列。五个 expect 在正例通过，严格边界失败两条。外部行为只做静态检查 |
| Dafny 14 条 | [正例](dafny/Window.dfy)、[循环](dafny/Loop.dfy)、[变异样本](dafny) | 检查算术、写集、回滚、调用者、弱规格、循环和预算。只翻译到 C#，没有运行生成的程序集 |
| Lean 6 条 | [完整证明](lean/Window.lean)、[无定理版本](lean/Plain.lean)、[位向量](lean/Machine.lean)、[其余样本](lean) | 比较证明依赖、具体反例与生成代码。没有证明整个编译器或真实内存操作 |

## 验证开销

两轮退出码与下表资源计数一致。资源数为逐项 Overall resource count 求和，单批峰值取各项 Maximum assertion batch resource count 的最大值。同工具版本、单核、相同输入内观察，不跨版本比较。

| 验证范围 | 总资源单位 | 单批峰值 | 两次墙钟秒 |
|---|---:|---:|---|
| [默认分组](evidence/d-window.log) | 50,441 | 13,542 | 0.537 / 0.571 |
| [逐项拆分](evidence/d-isolated.log) | 184,862 | 12,284 | 0.689 / 0.663 |
| [仅定位第 30 行](evidence/d-focus.log) | 17,562 | 9,589 | 0.536 / 0.602 |

拆分降低单批峰值，总资源约为 3.66 倍。第 30 行只检查该位置的两个断言，覆盖面不同。局部求解没有稳定降低命令总时间，不能保证交互时延。强制资源上限为 1 时，[摘要](evidence/d-budget.log)显示 0 个错误却有 6 项资源耗尽。仅统计 errors 会误判。

## 运行期开销

[Lean 带证明](evidence/window.s)与[不带证明](evidence/plain.s)的未装箱 l_fits 函数由系统 Clang -O3 生成相同的四条 ARM64 指令，保留短路条件的等价判定。提取范围仅该函数，不包括装箱、初始化、调用方或整份二进制。[Dafny C# 方法](evidence/d-methods.txt)中保留 uint 比较、减法与游标更新，没有执行 ghost 快照或验证断言。Koka 的中间 C 和 Roc 的检查结果不足以证明效果抽象零成本。没有对四种语言做性能排名，也没有实测模型修复成本下降。
