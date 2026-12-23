# M4.1 · 多文件快照与模块导入

Phase 3D · MS-044 · US-650 · TASK-1951 · [路线图](../../ROADMAP.md) · [SPEC S01](../../SPEC.md)

在 compiler 目录执行。check 无需后端，原生构建与离线回放在 macOS arm64 验证。

```bash
cargo build --offline --locked
target/debug/tenon check modules/*.ten --format json
out=$(mktemp -d)
target/debug/tenon build modules/*.ten --entry reader.start -o "$out/demo" --trace-cleanup
"$out/demo" || echo "exit $?"
cargo test --offline --locked --test modules
bun modules/replay.ts | diff -u modules/score.jsonl -
```

## 三个文件的职责

- [faults](faults.ten) 声明唯一的 Issue。错误身份由模块和声明决定。
- [packet](packet.ten) 导入 faults，公开 lookup，返回 Result<U64?, Issue>。
- [reader](reader.ten) 同时导入 packet 和 faults。入口通过 packet.lookup()? 传播失败，缺失时才读取备用字节。

[驱动](../src/main.rs)显式接收整组文件，不扫描目录。每个文件独立解析和定位。[快照](../src/lib.rs)对单文件保留原 SHA-256，多文件对域前缀 tenon-files-v1、一个零字节和按字典序排列的全部固定长度 sha256:… 字符串计算 SHA-256。摘要保留重复输入，不含路径和工具链版本，不能单独用作构建缓存键。

[检查器](../src/hir.rs)先按模块名建表，再注册枚举和函数签名，最后检查每个函数体，包括入口不可达的文件。成功时 hir.modules 列出路径、内容摘要和直接导入，functions 和 errors 带声明模块。程序内编号按模块名和声明顺序分配，仅在当前快照内使用。多文件成功时顶层 file 为空，失败时指向出错文件。文件名变化只改变路径元数据。声明改名需要更新引用。

[回归测试](../tests/modules.rs)覆盖六种输入排列、改路径、改上游内容、未导入或传递导入、私有函数、同名函数与错误、歧义、重复导入与模块、跨文件递归、未使用文件的诊断及输出覆盖输入或硬链接。原生标量测试让辅助函数返回 300，调用方运算后得到 90 和 91，只有直接作为入口才触发退出码范围保护。

## pi Small 验收

[题目](trial.ts)包含完整 SPEC、EBNF 和项目技能，固定 x-herald/Small、high、禁工具。三次独立作答，修复同一项跨文件迁移。允许改导入、lookup 可见性和 item 初始化。三份[首答](raw.jsonl)均与目标词元一致，均通过真实构建，无需诊断重试。单题重复不能估算一般任务通过率。

| 输入 | 原生退出码 | 清理顺序 | 错误 |
|---|---:|---|---|
| ABC | 66 | drop input → take header → take backup | 无 |
| ZBC | 75 | drop input → take header → take backup | 无 |
| @BC | 74 | drop input → drop backup → drop header | faults.Issue.Bad |

[离线回放](replay.ts)对每份回答执行三次构建和运行，核对[九条记录](score.jsonl)。旧参考前端在多模块组合中无法识别 byte，故以 [M3.5 合并版本](../result/demo.ten)核对值、回退次数和清理事件，原生错误名按迁移后的声明位置单独断言。参考执行器的回退计数只描述合并版本。

目前支持无参 U64、Bool、U64? 及已有 Result 子集的调用，递归、参数传递、借用返回和扩展方法仍在支持范围外。[六语言七路径基准](../result/wide/README.md)保留 M3.5 采样，M4.6 再以完整三模块负载复测。

## M8.53 · 构造器可见性

[双端测试](visibility.ts)将 18 组模块分别按正序、逆序交给参考前端和原生 check。两端都接受本地或直接导入的公开结构体构造器，未导入模块中的同名 Point 不影响解析。直接使用 `Point(2)`，拒绝 `lib.Point(2)`、传递导入、多个可见候选以及私有工厂函数。文法要求结构体声明带 pub，不存在单独的私有结构体构造器语法。

跨模块签名使用定义所在模块的声明身份。即使两个 Point 字段相同，也不能在声明的返回值或参数位置互换。参考实现按模块缓存可见声明，在调用点比对定义对象，不对每次调用重建目录。反例检查了错误所属文件和行列，诊断码与措辞还未逐项统一。

### M8.55 · 工厂结果与声明身份

TASK-2040 采用的 S01 解释是，直接导入约束源码中写出的名字。假设 bridge 导入 lib，并公开返回 lib 中声明的 Point。app 只导入 bridge 时，可以写 `val p = bridge.make()`，可以读取 `p.x`，也可以把 p 传回 `bridge.get(p)`。这些操作保留了原有声明身份。它们不会把 Point 构造器自动加入 app 的作用域。

若另一个直接导入的模块也声明了 Point，构造器解析到该模块，p 仍使用原始声明。两份 Point 分别实现 Ranked，字段分别为 x、y。正序、逆序下参考执行和原生执行都取到 2 加 40，退出值为 42。删掉第二个实现会导致检查失败。此处只验证普通结构体直接返回。包装结果仍要求内部类型在调用处可见，同名枚举以及同时引入两个同名但未使用的类型仍未统一。
