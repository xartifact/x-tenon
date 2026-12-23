# M5.4 · 有限契约证明

PROD-034 · US-651 · MS-045 · TASK-1966 · [路线图](../../ROADMAP.md) · [SPEC](../../SPEC.md)

`tenon prove FILE... [--format json]` 只读运行一次与 `tenon check` 相同的 `check_files`，不写文件，不链接。检查成功后遍历 HIR 中全部 `Op::Byte`，只判定固定规则 `byte_index`，状态区分已验证、反例与未知。

```bash
cargo build --offline --locked --manifest-path compiler/Cargo.toml
compiler/target/debug/tenon prove compiler/integration/tenon/reader.ten \
  compiler/integration/tenon/stream.ten \
  compiler/integration/tenon/scale.ten --format json
cargo test --offline --locked --manifest-path compiler/Cargo.toml --test prove
```

输出字段：

| 字段 | 含义 |
|---|---|
| `snapshot` | 与同参数 `tenon check` 逐字相同 |
| `status` | `verified`、`counterexample`、`unknown`；检查失败时同 `check` 的 `invalid` / `unsupported` |
| `rule` | 固定为 `byte_index` |
| `reason` | 整体为 `unknown` 时给出首个未知原因；无 `byte` 站点时为 `no_sites` |
| `error` | 源程序检查失败时与 `check` 同一诊断，不带 `sites` |
| `sites` | 检查成功后的每个 `Op::Byte`，按函数与值顺序；每项含 `file`、`function`、`span`、`verdict`、`reason` |

`byte_index` 的三条判定：

| 情形 | `verdict` | `reason` |
|---|---|---|
| 下标为常量，基址为字符串字面量，下标小于字面量字节长度 | `verified` | `constant_in_range` |
| 下标为常量，基址为字符串字面量，下标大于或等于字面量字节长度 | `counterexample` | `constant_out_of_range` |
| 基址为字符串字面量，下标非常量 | `unknown` | `not_constant` |
| 其他基址（参数、切片、字段等） | `unknown` | `unknown_length` |

长度按字面量内容的字节数计，不含引号。常量和字面量随 `val` 绑定及 `read` 追踪。[TASK-2048](../bootstrap/index/README.md) 在下标中增加可确定长度的 `len` 与经检查的 U64 加减。变量加载、普通函数调用和溢出的计算保持未知。`moveBytes` 转发的字面量也按字面量计。

整体 `status` 与退出码：

| 站点情形 | `status` | 退出码 |
|---|---|---:|
| 全部 `verified` | `verified` | 0 |
| 任一 `counterexample`（即使另有 `unknown`） | `counterexample` | 1 |
| 无 `counterexample`，有 `unknown` | `unknown`，`reason` 为首个未知原因 | 2 |
| 没有任何 `byte` 站点 | `unknown`，`reason` 为 `no_sites` | 2 |

源程序本身检查失败时，退出码与 `check` 相同（`invalid` 1、`unsupported` 2、`input_error` 3），带同一 `snapshot` 和同一诊断，不带 `sites`；不会报告为已验证。

## 反例仍能通过 check

下标越界的常量程序当前被 `check` 接受，越界保留到原生执行时的 `bounds`；`prove` 才把它报为 `counterexample`：

```tenon
module m
pub fn f() -> U64 {
  val data = "frame"
  return byte(data, 5)
}
```

```bash
tenon check /tmp/prove-oob.ten --format json; echo "$?"   # 0，status ok
tenon prove /tmp/prove-oob.ten --format json; echo "$?"   # 1，status counterexample
```

`prove` 不改变 `check`、`query`、`preview`、`apply` 或 `build` 的接受集和诊断。

## 边界

本片只判定 `byte_index` 一条规则；不覆盖切片后的下标（基址为切片时报 `unknown_length`），不证明一般程序的属性，也不估计一般程序的证明能力。测试见 [prove.rs](../tests/prove.rs)，覆盖上述判定、反例优先于未知、无站点、语法错误与 `snapshot` 对照。
