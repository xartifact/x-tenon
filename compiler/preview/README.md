# M5.2 · 只读预览

PROD-034 · US-651 · MS-045 · TASK-1964 · [路线图](../../ROADMAP.md) · [SPEC](../../SPEC.md)

`tenon preview FILE... --change CHANGE.json [--format json]` 在内存副本上应用变更并复用 `check_files` 检查；不修改调用方文件，也不写 `CHANGE` 指向的路径。

```bash
cargo build --offline --locked --manifest-path compiler/Cargo.toml
compiler/target/debug/tenon preview \
  compiler/integration/tenon/reader.ten \
  compiler/integration/tenon/stream.ten \
  compiler/integration/tenon/scale.ten \
  --change /tmp/change-widen.json --format json
compiler/target/debug/tenon preview \
  compiler/integration/tenon/reader.ten \
  compiler/integration/tenon/stream.ten \
  compiler/integration/tenon/scale.ten \
  --change /tmp/change-rename.json --format json
cargo test --offline --locked --manifest-path compiler/Cargo.toml --test preview
```

变更只接受三种：

```json
{"kind":"widen_origin","module":"stream","function":"decode","field":"body","sources":"x | y"}
{"kind":"add_variant","module":"stream","enum":"Fault","variant":"Timeout"}
{"kind":"param_mode","module":"lib","function":"consume","name":"data","from":"read","to":"take"}
```

`param_mode` 本片只允许 `read` 改为 `take`。定位必须落在该函数该参数的模式关键字上。`widen_origin` 只改该函数 `from` 子句里这个字段的来源。`add_variant` 只在该枚举的成员列表末尾加入一个新成员。零处命中或多处命中不猜测，返回 `unknown`。

| 字段 | 含义 |
|---|---|
| `snapshot` | 原文件快照，与同参数 `tenon check` 相同 |
| `candidate` | 内存副本快照，与 `snapshot` 不同 |
| `change` | 原样回显变更对象 |
| `impacts` | 副本检查的诊断，至多一条；字段同 `check` 的 `error` 并带 `file` |
| `status` | 副本检查结果；合法为 `ok`，否则与对应 `check` 相同 |

一条真实影响：把 `stream.decode` 的 `body` 来源改成 `x | y`，退出码 1，`impacts[0]` 为 `code: "conflict"`，主 span 是 `reader` 中的 `prefix`，`related` 是 `body`：

```json
{"status":"invalid","snapshot":"sha256:67b365…","candidate":"sha256:1f8edd…","change":{"kind":"widen_origin","module":"stream","function":"decode","field":"body","sources":"x | y"},"impacts":[{"code":"conflict","message":"cannot consume prefix before the last view use","line":11,"column":17,"span":{"start":252,"end":258},"related":{"start":302,"end":306},"file":"reader.ten"}]}
```

一条 `unknown`：`{"kind":"rename"}` 退出码 2，`status` 为 `unknown`、`reason` 为 `unsupported_change`，不带 `impacts` 或 `candidate`：

```json
{"status":"unknown","snapshot":"sha256:67b365…","change":{"kind":"rename"},"reason":"unsupported_change"}
```

无法应用时原因只用 `unsupported_change`、`missing_declaration`、`ambiguous_edit`、`mode_mismatch`；这不是“没有影响”。本片不应用修复、不实现契约或 Small，也不证明契约成立；检查器仍只返回首个错误，因此 `impacts` 长度为 0 或 1。测试见 [preview.rs](../tests/preview.rs)，覆盖与临时副本 `check` 逐字段对照，并要求原文件字节不变。
