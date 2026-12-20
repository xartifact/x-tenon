# M4.4 · 嵌套匹配、判空和穷尽检查

Phase 3D · US-650 · TASK-1954 · [SPEC S08–S09](../../SPEC.md) · [路线图](../../ROADMAP.md)

[stream](stream.tenon) 返回 `Result<Frame?, Fault>`。[reader](reader.tenon) 先匹配 Result，再释放只与 meta 相关的 prefix。缺失路径提前返回后，剩余路径可以解构 body。只要缺失路径也能到达解构点，检查器就拒绝这次访问。

原生程序使用[简化的 scale](scale.tenon) 计算 raw + 5。参考前端执行[原版三模块样例](../../architecture/program/linking/)，其中 scale 使用方法、协议和泛型。两边使用同一份 reader 与 stream 词元。原生版的协议与泛型在 M4.5 验证，完整负载及六语言七条构建路径在 M4.6 复测。

| empty | failed | 退出码 | 清理顺序 |
|---|---|---:|---|
| false | false | 102 | take prefix → take data |
| true | false | 37 | take prefix → drop data |
| false | true | 91 | drop prefix → drop data |
| true | true | 91 | drop prefix → drop data |

take 表示程序显式消费，drop 表示作用域退出时自动清理。两个条件同时为真时，stream 先检查失败。

## 调用方演进

[模式检查](../src/hir/patterns.rs)按声明检查遗漏、重复、未知模式和载荷。分支绑定只在当前臂可见。只合并可继续执行的分支，合流处保留这些路径共有的判空事实。事实依附不可变绑定，第二次调用须重新检查。匹配标签不会重新获得已释放或写入失效的借用。

- 给 Fault 新增 Timeout 后，只匹配 ok 和 err 的 reader 仍然合法。逐一处理具体故障的嵌套 match 收到 `exhaustive` 诊断，指出遗漏的 Timeout。
- 把 body 的来源扩大到 x 和 y 后，reader 收到 `conflict`，同时标出提前释放 prefix 和后续解构 body 的位置。
- [原生测试](../tests/patterns.rs)覆盖 SPEC 示例 B 合并模块后的 98、90、74 三条路径、未选中的越界回退、空值传播、分支条件清理及示例 C 的 Count 和 End。来源和枚举演进目前都通过完整重检验证。

[中间表示](../src/mir.rs)和 [LLVM 后端](../src/native.rs)把成功、缺失、错误分别编码为 0、1、2 起的标签。包装记录通过标签和指针长度描述符数组返回，缺失和错误路径将描述符清零。可选字段的回退按需执行，合流后保留两侧可能的借用来源。

当前 match 支持语句和 `val n = match ...` 形式的 U64、Bool 结果。普通闭合枚举成员可无载荷或携带一个 U64。Result 的错误枚举限无载荷，成功类型支持 U64 或只读视图记录及其一层可选包装。尚未支持任意泛型嵌套、守卫或通配符。

## pi Small 与复跑

[题目](trial.ts)使用完整 SPEC、EBNF 和项目技能。pi 固定 x-herald/Small、high，禁工具，三次独立作答。要求修复提前释放、缺少判空和新增 Offline 后的嵌套匹配。[三份首答](raw.jsonl)均直接通过，无重试。每份运行上表四组输入，再将故障改为 Offline，按题目要求返回 92，沿用失败路径清理顺序。第五组退出码由题目定义。另对每份答案分别注入 Timeout 和来源扩大，六次均按预期拒绝。单道题重复三次不能推断一般任务成功率。

在 compiler 目录执行。原生回放要求 macOS arm64 和 Apple Clang。[回放脚本](replay.ts)自动为带参 inspect 补无参入口，并核对[记录](score.jsonl)。

```bash
cargo build --offline --locked
target/debug/tenon check patterns/*.tenon
cargo test --offline --locked --test patterns
bun patterns/replay.ts | diff -u patterns/score.jsonl -
bash verify.sh
```
