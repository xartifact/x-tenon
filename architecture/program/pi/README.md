# Tenon Phase 2F · 系统 pi 验收

[Phase 2G 跨模块组合验收](../../types/linking.md) 覆盖来源扩大、错误传播和方法绑定。

[Phase 2G 统一前端验收](../../types/frontend.md) 使用完整 EBNF 与新版规范。

[统一规范验收](../../types/spec-review.md) 使用 [SPEC.md](../../../SPEC.md) 与[当前项目 Skill](../../../.pi/skills/tenon/SKILL.md)。下文早期接收者实验固定使用历史快照。

[类型收窄与模式匹配 Small 验收](../../types/narrowing.md) 涵盖判空、嵌套匹配和枚举升级。

[可选借用与 Result 的 Small 验收](../../types/optional-views.md) 包含短路、迁移与局部逃逸。

[记录参数与解构 Small 验收](../../types/record-parameters.md) 分开统计严格格式、程序正确性与反馈修复。

[借用结构体 Small 源码验收](../../types/view-records.md) 涵盖逐字段失效与 API 演进。

[控制流与可变切片的 Small 验收](../../types/control-flow.md) 使用控制流图修复题。

[借用返回值与切片的 Small 验收](../../types/view-origins.md) 使用独立的 views 实验配置。

US-629 · TASK-1895 / TASK-1896 · [Spec](legacy/tenon/references/spec.md) · [Tenon Skill](legacy/tenon/SKILL.md) · [前轮实验](../../types/default-read.md)

后续[Small 与 Plan 对照](small/README.md)单列严格 JSON 合约及去围栏后的程序结果。

下一轮见[多模块变更与诊断反馈](advanced/README.md)。从 2026-12-18 起，新采集显式指定 x-herald/Small，默认 high。下面的 Plan 数据保留历史采集条件。

后续见[链式调用与临时资源验收](../../types/temporary-access.md)。该候选使用独立 concise 配置。

## 本轮结果

2026-12-17，12 个完整批次均由系统 pi 1.8.0 返回 x-herald/Plan。未覆盖默认模型或思考级别。此标识只确认 pi 报告的路由，无法据此识别底层模型权重。[原始题面与最终回答](results.jsonl) · [离线评分](score.jsonl)

| 上下文 | 策略 | 生成 | 基础审查 | 片段审查 | 跨模块执行 |
|---|---|---:|---:|---:|---:|
| Spec | 全显式 | 12/12 | 12/12 | 8/8 | 4/4 |
| Spec | 默认只读 | 12/12 | 12/12 | 8/8 | 4/4 |
| Spec + Skill | 全显式 | 12/12 | 12/12 | 8/8 | 4/4 |
| Spec + Skill | 默认只读 | 12/12 | 12/12 | 8/8 | 4/4 |

两种上下文下的默认组都省略了 6 处读取前缀，修改和转移均正确显式标注。四份程序都返回 16、9、110、65，资源各释放一次。检查器拦截 48/48 次模拟签名升级。原型已有的 62 项测试单独运行，不计入模型分数。

各取 6 批，按 pi 的 input、cacheRead 和 cacheWrite 相加，仅 Spec 输入 8,001 token，带 Skill 输入 10,414，平均多约 402。对应的 output 分别是 7,221 和 4,718。输出统计取事件用量，并非可见代码长度。两次上游中断后重试，一次重复请求已终止，未完成请求不纳入分数和用量。批次之间有缓存和生成长度波动，不能从总量推断稳定节省或实际账单。

建议保留默认只读和显式 read 两种写法。短题优先给精简 Spec，迁移和诊断时按需使用 Skill。本轮没有观察到 Skill 提高正确率，题目均已满分，无法估计更复杂项目的差距。也不再依据小模型的单行成绩要求所有 Agent 先生成全显式版本。与上轮相比模型、提示、批处理及输出格式均变化，不能单独归因。

## 如何区分语言和工作流的影响

[Spec](legacy/tenon/references/spec.md)描述当前可以运行的子集，给出声明、接收者权限、位置生命期、导入、协议、歧义规则和独立例子。两种策略共享同一正文，用 selected profile 选择策略。Spec 明确保留普通参数的 read。Skill 单独描述查签名、还原调用、跟踪后续使用以及检查和执行的流程。两者都不包含题库答案。

Plan 历史批次使用当时的[采集程序](collect.ts)从系统 PATH 调用 pi，不指定 provider、model、thinking 或 system prompt。每次使用独立临时目录和临时会话，关闭项目上下文、工具、MCP、自动技能发现和提示模板。两组均传入完整 Spec。Skill 组额外用 --skill 指定项目文件并用 /skill:tenon 展开，在用户消息事件中检查正文标记。普通组检查同一标记不存在。保留实际模型标识、用量、传入题面、Skill 摘要和最终文本。内部推理、鉴权信息、完整会话事件均不写入资料。

这里测量的是提供明确上下文后的回答质量。禁用工具使两组无法读取评分代码，也意味着本轮没有测自动发现技能、主动调用工具、编译器反馈后自我修复或真实工程耗时。验收端独立执行生成的 Tenon 子集。

## 评分边界

[题目构造](tasks.ts)固定为两种策略 × 两种上下文 × 三类任务。每个组合各一次，批内共享上下文。不给模型通过率、参考代码或失败反馈。共 12 个批次。题目重复使用，不得把每个答案当成独立的模型样本。

- 生成和审查复用[上轮题库](../read-bench.ts)各 12 题。生成检查静态接受、对象、方法和权限。默认组允许合法的显式 read。审查包含 6 个合法、6 个非法请求。unsafe 只统计非法调用被判 YES。
- 跨模块程序通过 import 和 use 调用 store。填入真实回答后，用指定策略静态检查，再用四组输入分别执行。核对两次读取余额、修改、消费、旧余额与新余额之和及唯一资源释放。四次变换输入检验同一份答案。
- 同批另审查 8 个片段，覆盖接收者必须显式修改时的遗漏、重复消费、别名冲突、限定调用和默认读取。期望由原型独立编译计算，最后一题随策略变化。该批的 pass 仅统计片段，程序结果单列为 project。程序失败与片段评分分开。
- [离线评分器](score.ts)重建题面、核对 Skill 摘要与策略、复算每题并执行程序。原始用量来自 pi 事件，不按字符估计。若答案格式损坏则校验失败，不静默修正。

## 复现

在 x-tenon/architecture/program 下执行。离线回放不调用模型。

```bash
bun pi/score.ts | diff -u pi/score.jsonl -
bash verify.sh
```

重新采集会调用系统 pi 的 Small 模型，需已有可用配置。使用独立路径保留历史实测，只有相同规范和实验配置才应复用未完成的输出文件。

```bash
out=$(mktemp -d)
bun pi/collect.ts "$out/results.jsonl"
bun pi/score.ts "$out/results.jsonl"
```

项目开发时也可独立加载技能。以下用法会把选定文件作为上下文交给当前 pi 服务。

```bash
pi --skill pi/legacy/tenon/SKILL.md -p @../types/concise.tenon '/skill:tenon Review the supplied module using the default-read profile.'
```

生成结果还经过独立的升级回归。对每条通过的 read 回答分别把 self 签名替换成 edit、take，保留可变且拥有的原始 String，要求两次检查都报 receiver_mode。upgradesRejected 统计的是检查器拦截的次数，不能当成模型的升级审查得分。
