# Phase 2G · 按声明链接借用查询、分支和普通函数

2026-12-20 · US-645 · TASK-1934 · ADR-058 proposed · [拟议条文](linking.json) · [统一入口](frontend.md) · [编译器计划](../../ROADMAP.md)

**统一入口已能检查并解释执行三个模块组合的程序。** 程序重命名后应保持行为，扩大返回字段来源则可能使调用者失效。本轮落实 [SPEC draft.3](../../SPEC.md) S03–S09、S11，规范、EBNF 和项目 Skill 保持不变。

## 一次接口改动如何影响调用者

[stream.decode](../program/linking/stream.tenon) 返回 `Result<Frame?, Fault>`。其签名中的 `from (meta: x, body: y)` 允许 [reader.inspect](../program/linking/reader.tenon) 在成功分支提前释放 prefix，因为后续只读取来自 data 的 body。[scale.encode](../program/linking/scale.tenon) 接收读出的 U64，执行 edit 方法及泛型协议调用。

| 输入 | 退出结果 | 按顺序发生的资源事件 |
|---|---:|---|
| 命中 | 97 + 5 = 102 | 显式消费 prefix，读取后消费 data |
| 缺失 | 37 | 显式消费 prefix，退出时清理 data |
| 失败，含两个标志同时为真 | 91 | 退出时先清理 prefix，再清理 data |

把 body 的契约扩大为 `x | y`，即使函数体仍只选 y，调用方也必须按公开契约重查。实际升级题中 [诊断](../program/linking/report.json) 指向 reader 第 11 行第 4 列，显示 prefix 与 data 都可能被 r.body 引用。把 prefix 的消费移动到最后一次读取之后，缺失分支则自动清理两个拥有者。若实现超出了声明的来源，错误应落在生产者。

## 实现与边界

- [统一入口](../program/frontend/check.ts) 共享模块 AST，按声明、依赖与分支特征选择检查路径。[链接器](../program/linking/link.ts) 检查全部输入，含未被调用的函数和额外模块。分支按模块和函数的限定名调用，允许多个入口。旧实验单独执行时仍保留兼容路径。
- [借用检查器](../program/views/model.ts) 提供已解析的可选性、失败能力和逐字段来源。[分支检查器](../program/narrowing/model.ts) 把来源位置映射到实参。记录形参的内部字段槽不能充当公开参数列表，当前跨组传入这类参数报告 unsupported。
- [错误解析](../program/optional/types.ts) 按声明区分公开无载荷枚举。未导入的同名类型不干扰，多个可见同名候选报 ambiguous，未声明成员报 variant。传播要求错误身份一致。解释器用内部标记区分缺失与失败，stats.failure 保存完整成员名，例如 stream.Fault.Malformed。
- 分支可查询借用模块。借用和分支模块可调用已导入、公开、非泛型、所有参数及返回均为 U64 的普通函数。interfaces.edges 仅列出这类标量调用。普通模块内部的方法和泛型由[既有执行器](../program/run.ts)复用检查结果运行。将增量从 5 改成 29 后结果变为 126，缺失和失败路径均未调用该函数。
- 仍按模块分组。当前不覆盖任意同模块混合、直接跨组泛型或资源传递、多次独立查询、带载荷的查询错误及原生代码生成。后续在函数级语义表示中统一，避免继续叠加模块特例。

## 验收

[变换矩阵](../program/linking/report.ts) 同时替换模块、入口、查询、类型、字段和标量函数的名字。4 组名称 × 6 种文件次序 × 4 组布尔输入，共 96 次执行，核对结果、清理和标量调用。24 组来源扩大均拒绝且定位到调用方文件。[反例](../program/linking/link.test.ts) 另含私有函数、漏导入、错误参数、同名错误、坏模块与评分器检查。

系统 pi 使用 x-herald/Small、high，独立会话、禁工具，提供统一 SPEC、EBNF、Skill 及题目。[题目](../program/linking/tasks.ts) · [原始问答](../program/linking/results.jsonl) · [判分逻辑](../program/linking/grade.ts) · [复验结果](../program/linking/score.jsonl)

| 任务 | 输入组数 | 首轮严格验收 | 输出 token |
|---|---:|---|---:|
| compose 补齐分支、方法及泛型调用 | 8 | 通过 | 13,316 |
| widen 仅移动一次释放，适配来源扩大 | 16 | 通过 | 779 |
| propagate 保留错误身份并惰性回退 | 8 | 通过 | 11,526 |

共 3/3，32 组输入，无需反馈修复。前两题还约束词元集合与绑定，成绩仅适用于指定重构。上轮 3/4 首轮严格通过，题目不同且各采样一次，不能推断模型能力提升或平均成本下降。

从 x-tenon 根目录离线复跑。

```bash
bun check.ts architecture/program/linking/*.tenon
cd architecture/program
bun linking/report.ts
bun linking/replay.ts
bash verify.sh
```
