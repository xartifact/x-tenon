# 固定候选修复评测

[汇总结论](README.md) · [任务与候选](fixtures.ts) · [执行器](bench.ts) · [评分器](score.ts) · [首轮原始记录](evidence/runs.jsonl) · [复跑逐项记录](evidence/replay.jsonl)

## 研究范围

使用同一个小型本地模型，测量在已有四个补丁时，它能否从额外的类型与行为信息中选出正确补丁。研究单位是一次有上限的选项选择，模型没有自主读取仓库、调用工具或编写任意代码。仅由驱动预先查询工具，首轮失败后最多再选择一次。结果不能解释为开放式编程 Agent 的成功率。

**预先固定的条件**。Apple M4 Pro、macOS arm64、Bun 1.4.5、TypeScript 5.9.3、llama-server build 10621 c1d0e7a00。使用 [Qwen2.5-Coder-1.5B-Instruct GGUF 固定版本](https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF/tree/f86cb2c1fa58255f8052cc32aeede1b7482d4361) 的 Q4_K_M。固定 seed 42，温度 0，单槽，禁用提示缓存，语法约束为单个 A/B/C/D，最多两个输出 Token（含终止符）。每次请求断言用量不超过 768 Token，实测最大 402。每组最多两轮，第二轮使用新请求，重发题面并附上一次答案和第一条错误或失败输入。允许再次选同一项。

## 任务与对照组

六题改编自[同一 API 变更](../02-modern-languages/README.md)，缩至一个 TypeScript 源文件。每题的四种手写替换按循环移位生成四个次序，正确答案在 A/B/C/D 各出现一次。三个处理组的请求轮换顺序。每组 24 个观察值只有六个任务，循环移位没有穷尽全部排列，复跑也未增加独立样本。

| 任务 | 要保留的行为 | 容易误判的地方 |
|---|---|---|
| direct | 直接读取，缺失传播 | 空串兜底、真值判断 |
| guard | 保留已有保护 | 重写时把空姓名抹掉 |
| forward | 返回原用户或缺失 | 显式返回类型、伪造用户 |
| indirect | 经推断的中间层读取 | 本层没直接调用原 API |
| unrelated | 使用同名本地目录 | ID 0 应为 guest，其他姓名为空 |
| unstable | 只观察第一次 getter 返回值 | 第一次非空不保证第二次仍有值 |

三组都看到需求、原始源码、四个候选。docs 只给这些文字。types 增加 TypeScript 严格检查下的调用类型、声明类别和每个候选的诊断。preview 再给各候选在 ID 0、2 上的运行观察值，不标正确答案。提示长度随信息量增加，未做等长无关文本对照。不能把差异单独归因于信息质量。

[编译和行为证据](evidence/facts.json)由 TypeScript Compiler API 对 30 个变体求得，每题含原文件和四个候选。只有语法及语义检查通过的预写片段才执行，模型的输出仅用作数组索引。ID 1 为 Ada，2 为真实空姓名，0 为缺失，同名无关题有自己的规则。用序列化值或异常评分。ID 1 未在预览中展示，但可以从源码推断，也可能出现在第二轮反馈中。没有盲测未知需求。forward 比较对象字段值，未另验引用同一性。getter 的调用次数由样例的行为间接检验，未单独计数。禁止强制解包等规则靠固定候选限制。

## 两轮结果

[汇总 JSON](evidence/summary.json)中的 final 指一或两次内通过完整评分。回归指原本通过的 guard 或 unrelated 最终失败。重试为额外模型调用次数。Token 是服务返回的完整 prompt 与 completion，相同前缀重复计算，包含失败重试，不计工具内部计算。时间记录为单次本地模型请求耗时，不是端到端开发时间。

| 组 | 首次通过 | 首轮编译失败 | 首轮行为失败 | 最终通过 | 额外调用 | 回归 | 输入 + 输出 Token |
|---|---:|---:|---:|---:|---:|---:|---:|
| docs | 9 | 2 | 13 | 10 | 15 | 6/8 | 8,737 + 78 |
| types | 4 | 3 | 17 | 5 | 20 | 7/8 | 12,692 + 88 |
| preview | 3 | 2 | 19 | 3 | 21 | 7/8 | 15,763 + 90 |

| 最终通过 / 每题 4 次 | direct | guard | forward | indirect | unrelated | unstable |
|---|---:|---:|---:|---:|---:|---:|
| docs | 2 | 1 | 2 | 2 | 1 | 2 |
| types | 1 | 1 | 2 | 0 | 0 | 1 |
| preview | 1 | 1 | 1 | 0 | 0 | 0 |

docs 首选 B 达 16/24，types 首选 A 达 13/24，preview 首选 A 或 B 达 21/24。答案位置均衡仍不能消除模型偏好。固定同一进程、参数和输入完整复跑，72 组的逐轮字母、总 Token 和通过状态一致。缺少更大模型、自由生成、不同语言和独立仓库输入，无法由此得出“语义工具普遍有害”的结论。

## 确定性对照与反例

只做类型检查，24 个不同补丁中 20 个可编译。用既有约定检查 ID 0 和 2，每题只剩一个候选，再查 ID 1 都通过。这个结果受手工候选集合影响，只有六题。不能把它折算成自动修复成功率。

为检查该局限，在首轮后增加[反例](challenge.ts)。直接取名的第五个候选把姓名转成大写，缺失与空串样例仍通过。此时有两个候选符合可见样例，ID 1 将 Ada 错写为 ADA。[保留的输出](evidence/holdout.json)验证了这一点。即使只有一个剩余候选也只能称为已测用例通过，独立验收和未覆盖行为必须保留。

## 复现

从本目录运行。模型文件约 1.12 GB，放在仓库外。使用上述版本的 llama-server 和独立端口。若仅核验已有记录，安装依赖后直接运行 bun score.ts、bun challenge.ts 和 bun bench.ts facts-only --facts，无需模型。

```bash
pnpm install --offline --frozen-lockfile
D=$(mktemp -d)
url=https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF/resolve/f86cb2c1fa58255f8052cc32aeede1b7482d4361/qwen2.5-coder-1.5b-instruct-q4_k_m.gguf
curl -fLsS "$url" -o "$D/model.gguf"
echo "cc324af070c2ecbfd324a30884d2f951a7ff756aba85cb811a6ec436933bb046  $D/model.gguf" | shasum -a 256 -c -
llama-server -m "$D/model.gguf" --host 127.0.0.1 --port 18715 -c 4096 -np 1 &
pid=$!
until curl -fsS http://127.0.0.1:18715/health; do kill -0 "$pid" || exit 1; sleep 1; done
bun bench.ts "$D/run"
bun score.ts "$D/run"
bun challenge.ts
kill -TERM "$pid"
```

如本机尚未缓存 TypeScript，首次安装去掉 --offline。输出目录必须是新目录。首轮 JSONL 保留每项原始提示与模型选择，重试文本由执行器根据错误确定性生成。复跑记录每行依次是任务、位移、组别和每轮的字母、总 Token、是否通过。工具版本、推理后端或模板不同可能改变结果。
