# M5.3 · 拒绝过期快照

PROD-034 · US-651 · MS-045 · TASK-1965 · [路线图](../../ROADMAP.md) · [预览](../preview/README.md) · [SPEC](../../SPEC.md)

`tenon apply FIX.json FILE... --out DIR [--format json]` 复用 `tenon preview` 的变更解析与内存编辑。先按与 `tenon check` 相同的方式对 `FILE...` 取快照，再与 `FIX.json` 的 `snapshot` 比较；相符后仅在 `DIR` 下写出编辑后的副本并检查该副本，不修改源文件。

```bash
cargo build --offline --locked --manifest-path compiler/Cargo.toml
compiler/target/debug/tenon apply /tmp/fix-widen.json \
  compiler/integration/tenon/reader.ten \
  compiler/integration/tenon/stream.ten \
  compiler/integration/tenon/scale.ten \
  --out /tmp/tenon-apply-out --format json
compiler/target/debug/tenon apply /tmp/fix-stale.json \
  compiler/integration/tenon/reader.ten \
  compiler/integration/tenon/stream.ten \
  compiler/integration/tenon/scale.ten \
  --out /tmp/tenon-apply-stale --format json
cargo test --offline --locked --manifest-path compiler/Cargo.toml --test apply
```

`FIX.json` 的 `change` 只接受预览已接受的三种；`DIR` 必须尚不存在。

| 情形 | 退出码 | `status` | 输出目录与源文件 |
|---|---:|---|---|
| 快照相符且变更可应用 | 同副本 `check`（`ok` 0、`invalid` 1、`unsupported` 2） | 同副本 `check` | 写出副本；源文件字节不变 |
| 快照与 `FIX.json` 不同 | 1 | `stale_snapshot`，带实际 `snapshot` | 不创建 `DIR`；源文件字节不变 |
| 快照相符但变更无法应用 | 2（同 `preview` 的 `unknown`） | `unknown`，带 `reason` | 不创建 `DIR`；源文件字节不变 |
| `DIR` 已存在 | 3 | `input_error`，`error.code` 为 `usage` | 不覆盖 `DIR` 内文件 |

快照相符时标准输出包含原 `snapshot`、`candidate`、`change` 与 `impacts`；`impacts` 与同参数 `preview --change` 逐字段相同。成功应用 `stream.decode` 的 `body` 来源扩大，退出码 1，`impacts[0]` 为 `code: "conflict"`：

```json
{"candidate":"sha256:1f8edd0a9b4f25ba8fe01c8023d98169d61c40a9e57973286caed50a481c702e","change":{"field":"body","function":"decode","kind":"widen_origin","module":"stream","sources":"x | y"},"impacts":[{"code":"conflict","column":17,"file":"compiler/integration/tenon/reader.ten","line":11,"message":"cannot consume prefix before the last view use","related":{"end":306,"start":302},"span":{"end":258,"start":252}}],"snapshot":"sha256:67b36583027b0abca4b01655f28b62644b9572fd63a41a2c28c414e298330ed1","status":"invalid"}
```

同一份 `FIX.json` 改动 `snapshot` 末字符后的过期快照，退出码 1，不创建输出目录：

```json
{"change":{"field":"body","function":"decode","kind":"widen_origin","module":"stream","sources":"x | y"},"snapshot":"sha256:67b36583027b0abca4b01655f28b62644b9572fd63a41a2c28c414e298330ed1","status":"stale_snapshot"}
```

`{"kind":"rename"}` 等无法应用的变更返回 `unknown` 且不创建 `DIR`。本片不实现契约或 Small。测试见 [apply.rs](../tests/apply.rs)，覆盖三类变更与预览对照、过期快照、已有 `DIR` 与不支持变更。
