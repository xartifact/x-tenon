# MS-083 · 完整验证、反例归并和程序复用

US-696 · TASK-2170 至 TASK-2172。0.2 实验，1.0 前保持可变。继承[普通函数契约](../contracts/README.md)的一元 U64 输入和 0–255 有限域。这里的完整验证只指枚举这 256 个值。

## 读取证据

在 compiler 目录执行以下命令。

```bash
kit=target/ms83/tenon-cli
src=bootstrap/product/compact/overlap.contract
"$kit/tenon-contract" "$src"
"$kit/tenon-contract" --full "$src"
```

[示例函数](overlap.contract)有三条后置条件，默认输出如下。

```text
checked=256 failed=79
require.ceiling sample=12 ranges=12..86
require.nonzero sample=0 ranges=0..2,255
require.fixed sample=0 ranges=0..2,12..86,255
```

三条契约分别失败 75、4、79 次，合计 158 次，涉及 79 个不同输入。每行 sample 是该契约最小失败输入。ranges 保存升序最大连续闭区间，单点写一个数字。没有失败时仅显示 checked=256 failed=0。失败契约和输入的关系可以完全还原。通过的契约名称和实际返回值留在 --full 的 TSV 中。命令退出 0 表示证据生成成功，审查方仍需检查 failed。

[原生归并器](../compact.ten)在完整执行结束后验证行序、列名、U64 数值、每条判定及合取一致性，在 30×256 字节标记表中记录失败位置，再按契约扫描连续区间。它不重新计算业务表达式。输入损坏、缺行、运行中途下溢或纯度审计失败都不会发布部分摘要。离散失败很多时摘要也会增长，当前没有截断。原有 --run 和 --lower 仍保留显式输入模式。

## 编译一次，重复验证

```bash
"$kit/tenon-contract" --prepare target/order-check "$src"
"$kit/tenon-contract" --repeat target/order-check
"$kit/tenon-contract" --repeat target/order-check --full
```

--prepare 只接受不存在的新目录。它构建、检查可达调用并保存原生程序、降级后的源码包和 SHA-256 清单。--repeat 对复制后的固定文件核对清单，再执行全部输入，重建证据。不会读取当前工作树，也不使用旧的验证输出。修改源码后要准备新目录。校验只能发现意外改动，清单与程序放在一起，不提供来源认证。仅在同一平台运行可信产物。没有默认打开增量验证或持久缓存。

[复用回归](reuse.sh)删除临时源文件，使用只有命令脚本和归并器的目录运行三次，摘要一致，完整 TSV 与原调用逐字节一致。拒绝覆盖、快照损坏和副作用。独立[反向核对](check.py)覆盖全通过、全失败、交替、重叠和 30 条契约，并拒绝 11 种损坏输入。

## Small 阅读实测

[采集和回放](trial.py)对重叠、单点失败和全部通过三个案例各运行三轮。每轮用相同问题、相同已编译程序，交替呈现完整或摘要证据。每次调用系统 pi 的 x-herald/Small，high，独立会话，工具禁用，载入项目 Skill，响应上限 4096，24 秒进程超时。要求输出 JSON 格式的失败输入总数和每条契约的完整区间，以完整行独立计算答案。全部 18 条[原始响应](responses.jsonl)保留，不重试、不补写。

| 指标，分别合计 9 次 | 完整 TSV | 默认摘要 |
|---|---:|---:|
| 证据字节 | 176,367 | 681 |
| 输入 Token，含缓存读写 | 54,675 | 7,556 |
| 输出 Token | 7,578 | 5,582 |
| 模型调用墙钟时间，含 pi 启动 | 42.460 秒 | 26.873 秒 |
| 严格 JSON 且答案完全正确 | 5/9 | 5/9 |
| 事后仅允许剥离一层 JSON 代码围栏 | 8/9 | 6/9 |

[评分](score.txt)显示输入 Token 减少 86.2%，输入与输出合计减少 78.9%。Token 使用 pi 返回的用量，包含提示和 Skill，不等于实际账单。三条摘要响应包含工具调用文本，没有执行工具。完整组有一次遗漏 nonzero 在 255 的失败。只测了三个构造案例，无法据此外推模型准确率。区间统计适合由程序直接读取，模型更适合解释缺陷或选择下一步。禁止把模型格式错误视为契约通过。

## 复验

```bash
bash bootstrap/product/compact/verify.sh target/ms83/tenon
bash bootstrap/product/compact/platforms.sh target/ms83
python3 -B bootstrap/product/compact/measure.py target/ms83/tenon-cli
```

常规验证仅离线回放 Small 归档。两平台日志见 [macOS](macos.txt)、[Linux](../linux/ms83.txt)、[发行包复验](platforms.txt)和[摘要清单](SHA256SUMS)。

## 分项计时

[主测试](measure.py)在 macOS arm64 的完整回归结束后独立运行，三例轮换、五轮。每个新快照先预热并核对完整证据和摘要，再重复五次，分别记录下列操作的墙钟中位数。[原始计时](timing.json)包含每项记录。各行独立测量，不可相加。

| 操作 | 样本数 | 中位毫秒 |
|---|---:|---:|
| --prepare 降级、编译、审计、保存清单 | 15 | 155.13 |
| 直接运行已预热的原生程序，读取 256 行 | 75 | 4.37 |
| 单独启动归并器，读取完整行并返回摘要 | 75 | 3.08 |
| --repeat 校验、执行、返回摘要 | 75 | 174.72 |
| 从源码重新构建、验证并返回摘要 | 15 | 237.25 |

快照内文件逻辑大小中位 43,317 字节。单次复用比重新构建耗时低 26.4%。按中位数估算，含准备成本约从第 3 次验证开始有收益。未计模型时间，未在 Linux 上推断相同加速。

[独立拆测](overhead.py)对重叠场景创建 12 个新副本。[结果](overhead.json)显示复制中位 4.69 ms，清单计算 15.67 ms，新副本首次启动 141.77 ms，再次启动同一副本 7.43 ms，原始程序 6.78 ms。主要时间花在新副本首次执行上，具体系统原因尚未确认。后续可测量一次核验后复用同一私有快照的批量执行，并验证快照隔离。完整回归摘录见 [regression.txt](regression.txt)。
