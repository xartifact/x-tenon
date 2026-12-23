# M4.3 · 跨模块视图记录和逐字段来源

Phase 3D · US-650 · TASK-1953 · [SPEC S06–S07](../../SPEC.md) · [路线图](../../ROADMAP.md)

[stream](stream.ten) 返回 Frame，meta 借用 prefix，body 借用 data。[relay](relay.ten) 通过 `from p` 逐字段转发记录。[reader](reader.ten) 在最后一次整值调用后释放 prefix，继续解构 body 并读取字节。

```tenon
val frame = stream.decode(prefix, data)
val item = relay.forward(frame)
release(take prefix)
val { body } = item
val n = byte(body, 1)
release(take data)
return n
```

## 调用方何时需要改动

| 改动 | 检查结果 | 依据 |
|---|---|---|
| 只扩大 meta 的来源为 x 或 y | 通过 | 释放后仅使用 body |
| 扩大 body 的来源为 x 或 y | conflict | prefix 仍可能支撑 body，即使实现只返回 y |
| 扩大 body 来源并将 prefix 的释放移到读取后 | 通过 | 标量 n 不再借用资源 |
| 释放 prefix 后再次转发 item | conflict | 整值要求所有字段有效 |
| 转发时交换字段并保留 from p | source | 同名字段的来源映射被改变 |
| 从局部缓冲区返回视图 | local_escape | 局部资源不能支撑返回值 |

[来源检查](../src/hir/views.rs)按声明顺序保存每个结果字段对应的形参编号和输入字段编号。公开多来源函数须写明契约，唯一来源可省略。无环私有函数支持从全部返回分支推导。调用点按实参代换来源并去重，子切片继承全部可能的根。失效诊断的 span 指向提前释放或冲突写入，related 指向后续访问。每次 check 重验全部输入，尚无增量失效索引。

[MIR](../src/mir.rs)检查描述符定义与使用的控制流关系。[原生后端](../src/native.rs)把只读记录参数展开成多个指针和字节长度，返回对应的 LLVM 描述符数组。[测试](../tests/records.rs)检查该样例生成的 IR 不含 malloc、memcpy、memmove 或可写全局变量。描述符按值传递，底层字节共享。该检查不测量最终机器码吞吐量。

## 验收与复跑

在 compiler 目录执行。原生测试平台为 macOS arm64。

```bash
cargo build --offline --locked
target/debug/tenon check records/*.ten
out=$(mktemp -d)
target/debug/tenon build records/*.ten --entry reader.start -o "$out/demo" --trace-cleanup
"$out/demo" || echo "exit $?"
cargo test --offline --locked --test records
bun records/replay.ts | diff -u records/score.jsonl -
```

[pi 测试题](trial.ts)加载完整 SPEC、EBNF 和项目技能，固定 x-herald/Small、high，禁用工具。[三次独立首答](raw.jsonl)中两份通过。第二份将已有的 relay 模块重复写进 stream 文件。编译器在第 7 行给出 grammar 和 expected fn。[修复请求](repair.ts)附实际诊断，并额外提醒每个文件只有一个模块且已提供 relay。[重试](repairs.jsonl)成功，消耗 5719 输入和 870 输出 token。该结果只衡量这道迁移题，不能证明模型仅凭诊断就能自行修复。

[回放](replay.ts)逐份核对原答、修复、目标词元、退出码、资源事件和契约扩大后的拒绝结果。[三份最终答案](score.jsonl)各运行三组输入，frame、abcde、aéxy 分别返回 97、99、169。第三例按 UTF-8 字节取值。九次都先输出 take prefix，再输出 take data。三次扩大 body 来源均在 reader 报 conflict。

旧参考前端对跨模块返回外部定义的记录报告 foreign_record。为对照行为，参考执行时将 forward 移到 stream 模块。原生回放保持三模块结构，核对与参考合并版相同的值、清理顺序和来源扩大诊断。

本阶段支持非空、仅含 Bytes 字段的只读视图记录、直接 view Bytes 返回及具名解构。跨调用按来源根保守检查，未推导跨函数的精确字节区间。Option 和 Result 包装记录、match 与判空收窄留给 M4.4。完整三模块 102、37、91 和六语言性能复测属于 M4.6。

## M8.54 · 返回类型迁移

[两端回归](migration.ts)按 S06、S07 验证以下写法。

| 返回形式 | 检查结果 |
|---|---|
| `-> view Bytes from x` | 直接借用，保留 view |
| `-> Frame from (meta: x, body: y)` | Frame 的声明已标记 view，采用此形式 |
| `-> view Frame from (meta: x, body: y)` | 兼容旧源码，报告 redundant_view，建议移除多余标记 |
| `-> view U64`、`-> view P`（普通结构体） | view_type |
| `-> Bytes` | 当前实现尚不支持拥有型字节返回 |

原生 `tenon check` 通过 warnings 给出文件、限定函数名、诊断码、UTF-8 字节半开区间和替换内容。无警告时省略该字段。对含有行注释的签名只删 view 关键字，保留注释。[原生测试](../tests/records.rs)覆盖跨模块转发。参考前端目前仅支持本模块声明的视图记录直接返回。未改变返回值布局或运行时清理。
