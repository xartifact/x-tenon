# 技术宪法提案 ADR-041

2026-12-16 · PROD-034 · US-609 · [精确条文](principles.json) · [设计哲学](README.md)

x-cart 中的 ADR-041 为 agent_inferred 提案。登记时状态为 proposed，六条 MUST 是拟议强度，当前没有已生效原则。适用范围为全产品，未选择技术栈或建立实现模块。项目生效约束以 x-cart 当前态为准。此处记录解释、证据与反例，避免重复维护条文。

## 六条原则如何接受检验

| 条款 ID | 证据和取舍 | 哪种设计会违反它 |
|---|---|---|
| local-core | [产品边界](../research/README.md)与[模型评测](../research/07-agent-benchmark/README.md)。本地检查能稳定重放，模型输出不具备语言裁决权。代价是需要维护可独立运行的工具入口。 | 已具备源码、依赖和工具链，仍因模型服务离线而无法判定类型。显式依赖网络的用户程序不受此例约束。 |
| observable-boundaries | [推断的下游变化](../research/02-modern-languages/evolution/README.md)与[回调效应](../research/04-effects-and-verification/README.md)。公开摘要增加维护成本，但可以减少反复读取实现。 | 只比较源码文本，漏掉转发函数的推断变化；把未解析的外部调用报告为无效应。 |
| sound-access | [局部视图与逃逸](../research/03-memory-safety/tenon.md)和[二次 getter 读取](../research/07-agent-benchmark/evidence/facts.json)。保守拒绝有误拒风险，动态保护有运行成本。 | 用第一次读取的非空事实直接访问一个可变化的新值，或把已过期的视图交给另一个任务。 |
| visible-cost | [内存代价](../research/03-memory-safety/README.md)与[后端实验](../research/06-compiler-and-tooling/README.md)。优先提供操作来源和未知项，动态输入决定的次数无需伪造精确上限。 | 为消除借用冲突暗中引入堆复制并继续声称零分配，或为提速关闭必要检查。 |
| scoped-evidence | [弱化契约](../research/04-effects-and-verification/README.md)、[失效证明](../research/06-compiler-and-tooling/evidence/proof.json)。条件证明可以复用，假设仍需独立核验。 | 依赖实现破坏了回滚保证，却因调用方证明命中而宣称程序已验证。 |
| snapshot-isolation | [双树串用](../research/01-build-costs/evidence/freshness.json)与[同坐标安装](../research/01-build-costs/ecosystems/README.md)。记录输入清单增加开销，能分开处理缓存复用和输出归属。 | 用同一版本号、路径或时间戳替代内容有效性核验，或用迟到的旧诊断覆盖新代码。 |

## 最小架构边界

- **输入与解析**构造不可变快照，记录源码、有效依赖映射、目标、工具与规则版本。工作树保存当前指针，快照标识服务于归属判断。
- **语义分析**从快照产生公开摘要及声明绑定。调用方按需读取。若绑定不完整，输出未覆盖范围。分析不能依赖特定模型或代码生成后端。
- **验证**将义务绑定到摘要、实现和假设。按类型检查、行为样例、形式证明分别给出结论。求解超时不能解释为反例，未检查也不等于没有风险。
- **生成与存储**只在请求产物时启动。可跨快照复用内容不变的动作，需验证实际读集和策略。复用后仍须在当前快照下重新确认发布资格。原子发布时比较期望版本，旧结果只能留作历史记录。
- **交互**向人和 Agent 暴露同一份事实。默认只呈现新增义务、最小反例和缺口，按需展开完整来源。候选补丁不拥有改变验收标准的权限。

这是责任划分，不强制拆成五个进程。第一版可以是单进程本地命令。模型只消费结果并提出候选，不直接写入有效性记录。

## 核查与修订

```bash
export XCART_WORKSPACE_ID=WS-000
xcart adr show ADR-041 --format json
xcart adr review ADR-041 --format json
xcart adr current --product PROD-034 --format json
```

比较本目录 principles.json 与 show 返回的 changes；review 展示提案影响，current 展示已生效约束。修改提案时追加修订并保留原始依据。不要通过改写本地副本声称已改变项目约束。
