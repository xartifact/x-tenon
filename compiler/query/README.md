# M5.1 · 绑定查询

PROD-034 · US-651 · MS-045 · TASK-1958 · [路线图](../../ROADMAP.md) · [SPEC](../../SPEC.md)

`tenon query FILE... [--format json]` 复用 `tenon check` 的同一次 `check_files`，不写文件，不链接。本片只列出绑定，不提供预览、修复或契约。

```bash
cargo build --offline --locked --manifest-path compiler/Cargo.toml
compiler/target/debug/tenon query \
  compiler/integration/tenon/reader.ten \
  compiler/integration/tenon/stream.ten \
  compiler/integration/tenon/scale.ten --format json
cargo test --offline --locked --manifest-path compiler/Cargo.toml --test query
```

成功时退出码 0，`status` 为 `ok`，`snapshot` 与同参数 `check` 逐字相同。`bindings` 只含 HIR 中的 `Op::Bind`，顺序为模块声明顺序，模块内按值下标；六种文件参数顺序下整份 JSON 相同。

| 字段 | 含义 |
|---|---|
| `module` | 绑定所在模块 |
| `function` | 绑定所在函数 |
| `name` | 绑定名 |
| `mutable` | 是否可变绑定（`var`、`edit` 参数） |
| `type` | 现有 `Type` 的序列化 |
| `span` | 该绑定值上的字节区间 |
| `file` | 对应 `SourceModule.file` |

检查失败时退出码与 `check` 相同（`invalid` 1、`unsupported` 2），JSON 带同一 `snapshot` 与同一诊断，`bindings` 缺省，不返回 `status: ok`。用法、路径、读取与 UTF-8 错误沿用 `usage` / `path` / `io` / `utf8`，退出码 3。

三模块样例中实际出现的绑定：

| 模块.函数 | 名字 | mutable | type |
|---|---|---:|---|
| reader.inspect | `empty`、`failed` | false | `Bool` |
| reader.inspect | `data`、`prefix` | false | `Bytes` |
| reader.inspect | `r` | false | `Result<Frame?, Fault>` 对应的 `RecordResult` |
| reader.inspect | `e` | false | `Enum` |
| reader.inspect | `item` | false | `MaybeRecord` |
| reader.inspect | `body` | false | `View` |
| reader.inspect | `raw` | false | `U64` |
| scale.advance | `self` | true | `Struct` |
| scale.advance | `delta` | false | `U64` |
| scale.readRank | `item` | false | `Bound` |
| scale.encode | `raw` | false | `U64` |
| scale.encode | `s` | true | `Struct` |
| stream.decode | `x`、`y` | false | `Bytes` |
| stream.decode | `empty`、`failed` | false | `Bool` |

`reader.inspect` 另含 `match` 失败分支的 `e` 和成功分支的 `item` 绑定；`data` 不可变，`scale.encode` 中 `s` 为可变。测试见 [query.rs](../tests/query.rs)。
