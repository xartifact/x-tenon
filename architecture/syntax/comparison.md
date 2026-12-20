# 三种接口写法的生成与修复对照

[设计选择](README.md) · [实验驱动](bench.ts) · [离线计分](score.ts) · [分项结果](evidence/score.json)

## 哪个更容易写对

| 候选 | 生成首次 / 最终 | 修复首次 / 最终 | 两组累计通过 | 参考签名 Token | 生成总 Token | 修复总 Token |
|---|---:|---:|---:|---:|---:|---:|
| prefix | 7 / 7 | 9 / 9 | 16/24 | 159 | 2,995 | 2,917 |
| typed | 8 / 8 | 8 / 8 | 16/24 | 158 | 2,821 | 3,119 |
| bare | 8 / 8 | 7 / 7 | 15/24 | 147 | 2,711 | 3,169 |

分母均为每组每种写法 12 题。生成组从文字需求开始。修复组有意给出错误的现有签名。两组首轮不通过时允许一次重试，重发原题、上次答案及第一个诊断。所有重试均未挽回失败。统计使用格式化后的标准签名分词数，生成与修复总量包含问题、示例、输出和重试。参考签名只算一次，不能和模型调用总量相加。

**选择依据**。typed 和 prefix 总成绩相同，不能据此证明哪种风格更好。typed 的名称位置与字段声明相同，选择它便于下一轮用同一方式审阅字段和参数。prefix 的模式在参数最前，且与调用点排列一致，仍值得保留。bare 两组总用量最少，但相比 typed 只少 60 Token，且这 12 题未测编辑器恢复和更复杂文件的上下文成本。

**比方言更值得优先解决的失败**。三种写法在 search 题的两组中都未保留要求的简单可缺失返回值。示例里只有 Result<Item?, Fault>，模型在多份答案里照搬该外层包装。在生成 get_user 时，prefix 和 typed 的答案都漏写内层问号。下轮应平衡展示 T?、Result<T,E>、Result<T?,E>，并区分三种诊断。不能把提示样例的覆盖问题解释为问号语法本身有缺陷。

另有 typed 与 bare 的 length 生成答案仅把参数 bytes 命名为 data，访问模式和类型匹配。计入严格失败但单列 namingOnly。输出材料见[生成日志](evidence/model.jsonl)与[修复日志](evidence/repair.jsonl)。

## 实验协议

- 2026-12-16，Apple Silicon macOS，Bun 1.4.5，本机 llama-server build 10621。沿用[首期模型和校验值](../../research/07-agent-benchmark/experiments.md)的 Qwen2.5-Coder-1.5B-Instruct Q4_K_M，温度 0，seed 42，单槽 4096 上下文，关闭提示缓存。仅在本机推理。
- 相同的 12 道手写需求、相同顺序的 5 个示例，各自转换为目标方言。题目覆盖无参数、标量、read、edit、take、组合访问、缺失、错误、返回来源和最小泛型。各题轮换三种写法的请求顺序。第二组沿用题面，每题增加一份按相同语义损坏的签名。修复实验在查看生成结果后补充，属于探索性对照。
- 每次自由生成最多 80 个输出 Token，不用候选字母或语法约束。仅去掉首尾空白。解析为恰好一个无函数体的签名，比较函数名、类型参数、形参名与顺序、模式、类型、返回和来源集合。只比较解析后的结构，未执行生成内容，也未给独立题目补齐外部类型环境。失败反馈由评分器生成，并非完整编译器诊断。
- 36 个生成请求组加 36 个修复请求组。用同一进程完整复跑一次，两份 JSONL 分别与首轮逐字节一致。[摘要](evidence/replay.sha256)用于检查归档文件完整性。共用题目、相同模型、固定种子，复跑不增加独立样本。没有测跨文件自主编程、模型家族差异、人类审查时长或统计显著性。

## 复现方法

仅复核现有证据时执行 bash verify.sh。重新推理需要按首期方法获取并校验模型文件，将 MODEL 设为本地绝对路径。先确保 18716 端口空闲。在本目录运行以下 Bash 命令。

```bash
set -e
: "${MODEL:?set MODEL to the verified GGUF path}"
out=$(mktemp -d)
llama-server -m "$MODEL" --host 127.0.0.1 --port 18716 -c 4096 -np 1 >"$out/server.log" 2>&1 &
pid=$!
trap 'kill -TERM "$pid" 2>/dev/null || true' EXIT
until curl -fsS http://127.0.0.1:18716/health; do kill -0 "$pid"; sleep 1; done
bun bench.ts "$out/model.jsonl"
bun bench.ts "$out/repair.jsonl" repair
bun score.ts "$out"
diff -q evidence/model.jsonl "$out/model.jsonl"
diff -q evidence/repair.jsonl "$out/repair.jsonl"
```

不同推理版本、模板或硬件可能改变结果。输出文件要求不存在。实验脚本对日志只写新增记录，不会覆盖已有证据。若想比较新跑分，可将 score.ts 的输入目录参数指向新目录。
