# 0.2.0 自举实验四 · 扩展方法激活

TASK-2050 · US-664 · [Tenon 实现](../header/header.ten) · [种子规则](../../src/hir/methods.rs) · [模块头实验](../header/README.md)

## 支持范围

`header.start` 依旧在首个非 import 词元停止。`header.activate` 在同一次解析中沿用该字节偏移，逐个解析 `use 模块.方法`，再把下一条声明的起始位置交给后续阶段。两者共享词法、名称检查与导入解析，无需把词元写出再读回。

输入依次为源码路径、已知模块名和公开方法清单。清单使用 `use inc.advance use peek.advance` 形式，由调用方根据依赖接口提供。清单格式不合法时退出 3，无部分输出。名称列表和方法清单仍属外部输入，解析器还不能从依赖源码自行判断方法的公开性、接收者类型或泛型约束。

按源码顺序先完成语法检查，再验证模块和导入，最后校验激活声明。每项都要求直接导入来源、清单中有对应方法、同一模块和方法组合此前没有激活。不同来源的同名方法可同时激活。点调用是否歧义要由后续方法解析结合接收者判断。Tenon 自举解析器和种子仍共用 `extension_import`，定位到方法名。种子另附结构化原因，自举解析器目前只持有公开清单。

## 复验

在 compiler 目录运行下列命令。第二次查看故意去掉公开方法清单里的 peek.advance，预期退出 1。

```bash
cargo test --offline --locked --lib use_declarations_match_seed -- --nocapture
cargo build --offline --locked
out=$(mktemp -d)
target/debug/tenon build bootstrap/lexer.ten bootstrap/header/header.ten --entry header.activate --profile release -o "$out/activate"
bun bootstrap/header/inspect.ts "$out/activate" methods/client.ten "inc model peek" "use inc.advance use peek.advance"
bun bootstrap/header/inspect.ts "$out/activate" methods/client.ten "inc model peek" "use inc.advance"
```

[真实客户端](../../methods/client.ten)同时激活 inc.advance 和 peek.advance，成功时游标在第 7 行第 1 列，字节位置 83。移除后者后，错误指向第 6 行第 10 列的 advance，字节区间 [75, 82)。[检查工具](../header/inspect.ts)将原生跨度记录解码为 JSON，包括模块、导入、激活项和游标。它不参与名称判断。

## 结果

[原生差分](differential.rs)分别在 Debug 与 Release 下运行。两种模式各有 102 组对照，9 组接受、93 组拒绝，结果与 Rust 种子一致。检查名称原文、顺序、字节区间、行列和错误消息，覆盖所有保留字、跨行注释、漏点号、大小写、重复、来源、私有方法和普通函数。另测四份格式错误的清单，以及一份能成功激活但后续点调用歧义的源码。后者由 Rust 种子验证调用歧义，Tenon 验证激活成功。

[系统 pi 题目](trial.ts)用 x-herald/Small、high、完整 SPEC、文法和项目 Skill，禁工具。要求独立实现 `activated`，按同一条声明精确匹配来源和方法名。三份[首答](raw.jsonl)分别放回完整 Release 解析器，[逐份通过 27/27 例](score.jsonl)，未触发修复。[回放](replay.ts)以通过差分的 Tenon 实现为对照，若失败，保留源码、清单和结构化预期与实际位置。此次成绩范围仅为该函数。

```bash
bun bootstrap/activation/replay.ts target/debug/tenon
```

本实现仍会按声明重复扫描此前的词元和外部清单。[TASK-2051](../names/README.md) 已在导入检查中对照名称索引和重复扫描，核对首个错误的选择。扩展激活仍沿用扫描。

[TASK-2052](../exports/README.md) 已从真实依赖的函数签名生成公开方法清单并接入本实验。[TASK-2053](../diagnostics/README.md) 用相同修复任务对照统一诊断与分原因诊断。
