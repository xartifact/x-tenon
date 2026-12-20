# Phase 2F · 只省略点调用接收者的 read

PROD-034 · US-628 · TASK-1893 / TASK-1894 · [ADR-047 拟议条文](default-read.json) 修订 [ADR-046](methods.md)，两者均为 proposed。

**建议允许省略 read，保留全显式写法。** 省略等价于调用者写下 read，签名没有权力填入更强的模式。小模型实验支持把生成、存储和审查分开。先让 Agent 生成全显式调用，再由检查器提供紧凑代码和显式审查视图。直接要求模型省略前缀的结果较差。

后续[系统 pi 默认模型对照](../program/pi/README.md)加入可执行子集 Spec 和项目 Skill。下文小模型结果只适用于原始实验条件。

## 一条局部规则

| 操作 | 全显式 | 默认只读 | 普通函数形式 |
|---|---|---|---|
| 读 | `read counter.size()` | `counter.size()` | `size(read counter)` |
| 修改 | `edit counter.bump(2)` | `edit counter.bump(2)` | `bump(edit counter, 2)` |
| 消费 | `take label.finish()` | `take label.finish()` | `finish(take label)` |
| 泛型要求 | `read x.index()` | `x.index()` | `Indexed.index(read x)` |
| 错误码 | `read e.code()` | `e.code()` | `Error.code(read e)` |

[完整显式样例](../program/examples/methods.tenon)和[紧凑样例](concise.tenon)在统一模块名后返回相同结果 18，执行步数和资源事件一致。声明仍写 `self: read Counter`，普通函数实参仍写 `position(read counter)`。接收者只读仅约束该位置的访问，函数仍可能通过其他参数修改数据、触发副作用或失败。它不承诺函数纯度或深层不可变性。

## 绑定与演进

1. [检查器](../program/check.ts)先区分命名位置和模块。局部变量与导入模块同名时，裸调用报 receiver_collision。显式前缀选择局部变量，重命名局部变量可恢复模块限定调用。这个例外会拒绝过去依靠模块优先级的少量源码。
2. 沿用 ADR-046 的静态候选集。局部方法、显式激活的扩展和可见协议要求共同参与。泛型体只看声明约束。同名 read 与 take 并存时，两种顺序都报 ambiguous_method。写 read 也不能参与重载选择。
3. 唯一目标确定后，检查其声明模式是否等于源码模式，缺省固定为 read。原来可用的 `s.inspect()` 在库升级为 edit 或 take 后报 receiver_mode，即便 s 是可变且拥有的值。不得自动补强权限。若只剩一个同名的其他只读目标，版本审查仍需检查目标变化。
4. 复用普通参数的借用和转移检查。`s.pair(edit s)` 与 `s.pair(take s)` 在接收者借用期间报 conflict。已消费位置再读报 ended。问号作用于方法返回值。当前不支持调用链、临时接收者或通用可变协议要求。
5. 绑定报告同时给出有效 mode 与源码是否 implicit。[语义差异](../program/review.ts)忽略位置和省略标志，保留目标、模式与静态类型。只删除 read 不产生绑定变化，切换同名扩展的来源仍产生 receiver_binding，非法升级直接返回失败快照。此审查不证明任意函数体等价。

[双向转换](../program/read-view.ts)只从检查通过的绑定位置展开或收起 read。保留字符串、声明、普通参数、模块同名消歧以及前缀与接收者间含注释或换行的特殊写法。转换后再检查并比较绑定，失败不输出修改后的代码。CLI 只将首文件的视图写入标准输出，不改写源文件。当前多次全量检查，未测编辑器延迟。

## 真实本机模型对照

[实验代码](../program/read-bench.ts) · [144 条逐次记录](../program/read-model.jsonl) · [评分器](../program/read-score.ts) · [分项统计](../program/read-score.json) · [权限与演进反例](../program/read.test.ts)

每组 12 题，6 个 read、3 个 edit、3 个 take。声明和局部 String 变量给定，方法名 check 分别出现于三种权限下。生成要求只输出调用，嵌入程序静态检查并核对目标调用，允许默认只读组保留显式 read。审查要求判断调用与声明是否匹配，6 个合法、6 个非法。两组对错误的只读请求分别写显式 read 与裸调用。审查答案严格计 YES 或 NO，忽略大小写和首尾空白。每题一次，不自动修复。表内均为全显式 / 默认只读。

| 实验 | 生成通过 /12 | 审查正确 /12 | 错误放行 /6 | 生成输入 token | 生成输出 token | 审查输入 token |
|---|---|---|---|---|---|---|
| 聊天，简短示例 | 0 / 0 | 8 / 6 | 4 / 6 | 1068 / 1068 | 68 / 103 | 1080 / 1074 |
| 聊天，成对示例 | 0 / 0 | 9 / 7 | 0 / 5 | 1320 / 1320 | 300 / 384 | 2100 / 2070 |
| 单行补全，成对示例 | 12 / 8 | 8 / 8 | 4 / 4 | 972 / 972 | 48 / 39 | 1752 / 1722 |

- **书写量**。12 行正确参考调用共 207 → 177 字符，48 → 42 token，后者减少 12.5%。按 12 个完整微型文件统计为 336 → 330 token，只少 1.8%。每个省略点固定省 5 个 ASCII 字符。分词收益取决于模型与上下文。
- **生成可靠性**。聊天模式常返回 Rust 代码块、函数定义或普通函数，均未严格通过。改用单行补全后，默认只读组漏掉 file.close 的 take、row.reset 和 stream.flush 的 edit，另一次输出 digest data。检查器拒绝了这四条。39 个输出 token 包含失败答案，不能算作交付节省。全显式补全的 12 份正确答案经工具收起并重新展开，全部与对应源码逐字一致。
- **审查可靠性**。三组审查输出各策略均为 24 token。默认只读减少少量审查输入，正确率没有提升。单行组两种策略都错放 4 个非法调用。必须由静态检查裁定权限。建议审查界面默认列出权限和目标发生变化的调用，按需展开其余 read，避免把全文件和全量绑定同时放入模型上下文。
- **适用范围**。沿用[首期本机模型](../../research/07-agent-benchmark/experiments.md) Qwen2.5-Coder-1.5B-Instruct Q4_K_M，llama-server build 10621，温度 0、seed 42、上限 32 token、关闭提示缓存，按题轮换策略先后。单行模式遇换行停止。原始聊天失败后追加成对示例和单行补全，属于探索性对照。相同题目重复使用，144 次请求不代表 144 个独立样本。没有测量更大模型、复杂项目、人类审查时间、端到端重试费用或原生运行性能。

## 复现

在本目录运行。两个样例定义相同的 Indexed，须分开检查。

```bash
cd ../program
bun check.ts --explicit examples/methods.tenon
bun check.ts ../types/concise.tenon
bun run.ts concise.main ../types/concise.tenon
bun read-view.ts --compact examples/methods.tenon
bun read-view.ts ../types/concise.tenon
bash verify.sh
```

离线回放校验日志摘要、逐题重建题面、重判答案、复查转换和汇总用量。token 计数取自归档，不离线重新分词。重新推理时按首期方法设置 MODEL 为已校验的本地 GGUF 路径，确保 18716 空闲，运行 `bash read-replay.sh "$(mktemp -d)/run.jsonl"`。脚本只监听本机并核对模型摘要。不同推理环境可能改变输出。

下一步优先用跨文件变更任务对比“仅给源码”“显式展开”“仅给绑定变化”三种审查输入，分别记漏报、错误授权、重试和总 token。现有结果支持试用省略规则，尚不支持强制格式化或进一步省略普通参数的 read。
