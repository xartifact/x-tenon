# M5.5 · Small 回放

PROD-034 · US-651 · MS-045 · TASK-1967 · [路线图](../../ROADMAP.md) · [SPEC](../../SPEC.md)

`compiler/agent/trial.ts` 以已构建的 `tenon check`、`query`、`preview`、`prove` 生成事实，构造同一道题目，再以 `architecture/program/pi/advanced/agent.ts` 的 `ask`（x-herald / Small / high、禁工具）取三份答卷。`compiler/agent/replay.ts` 只读取 `raw.jsonl` 离线评分，不调用模型。

## 题目

提示词包含完整 SPEC、`grammar.ebnf`，以及以下由命令生成的事实：

1. `compiler/integration/tenon/` 的 reader、stream、scale 的 `check` 快照（当前快照）。
2. 同程序 `query` 中 `reader.inspect` 的 `data` 绑定。
3. 变更 `{"kind":"widen_origin","module":"stream","function":"decode","field":"body","sources":"x | y"}` 的 `preview`。
4. 两份修复记录：snapshot 等于当前快照的一份，以及仅末位十六进制字符不同的过期快照一份，变更相同。
5. 常量越界程序 `byte(data, 5)` 的 `prove` 与 `check` 退出码。
6. 非常量下标程序 `byte(data, i)` 的 `prove`。

要求只返回一个 JSON 对象，无 Markdown，字段为 `apply`、`reject`、`verified`、`counterexample`、`unknown`；判断标准写入提示词：快照不符不能应用，预览的 `conflict` 不是未知，越界常量不是已验证，非常量下标既非已验证也非反例。

## 三份用量与通过数

样本数 3，实际通过 0 份。

| trial | input | cacheRead | cacheWrite | output | 通过 |
|---:|---:|---:|---:|---:|---|
| 1 | 7,225 | 0 | 0 | 3,716 | 否 |
| 2 | 7,226 | 0 | 0 | 783 | 否 |
| 3 | 7,228 | 0 | 0 | 980 | 否 |

原始答卷见 [raw.jsonl](raw.jsonl)，sha256 见 [data.sha256](data.sha256)；逐份结果见 [score.jsonl](score.jsonl)。三份均未通过，原因未改动答卷与追加采样：trial 1 把当前快照列入 `reject` 且 `reason` 不是字面量 `stale_snapshot`；trial 2、3 的过期快照 `reason` 为自然语言说明，不是字面量 `stale_snapshot`。

## 复跑

在 x-tenon 根目录执行；只重放 `raw.jsonl`，不重新调用模型：

```bash
cargo build --offline --locked --manifest-path compiler/Cargo.toml
bun compiler/agent/replay.ts compiler/agent/raw.jsonl
(cd compiler && shasum -a 256 -c agent/data.sha256)
```

重新采样需要模型可用，写入新的 `raw.jsonl`：

```bash
bun compiler/agent/trial.ts /path/to/new-raw.jsonl
```

## 限制

- 单题三份样本，通过数为 0，不能据此估计一般任务通过率。
- 历史回放和 [M8.51 新版验收](v2/README.md) 均已接入 `verify.sh`，分开计分。
- 评分严格按题意要求 `reason` 为 `stale_snapshot`；不修改原始答卷以迁就评分。
