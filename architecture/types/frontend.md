# Phase 2G · 核心文法与统一检查入口

2026-12-20 · US-644 · TASK-1933 · ADR-057 proposed · [拟议条文](frontend.json) · [SPEC v0.1-draft.3](../../SPEC.md) · [核心 EBNF](../../grammar.ebnf) · [上一轮评审](spec-review.md)

## 直接检查一组文件

从 x-tenon 根目录运行。必须同时提供所有依赖模块，文件顺序不影响解析。无需选择接收者策略或指定入口函数来切换检查器。

```bash
bun check.ts architecture/program/frontend/app.tenon architecture/program/frontend/lib.tenon
```

[根入口](../../check.ts)输出 JSON。[示例报告](../program/frontend/example.json)中的 signatures 展示规范化签名，interfaces 展示具体检查器的语义摘要或分支轨迹。输入文件名和模块名允许不同，按源码中的模块声明链接。

| 退出码 | status | 处理方式 |
| --- | --- | --- |
| 0 | ok | 当前子集检查通过。单独读取 warnings 了解迁移建议 |
| 1 | invalid | 核心文法或已实现的语义规则拒绝输入。查看 error 中的文件、位置和原因 |
| 2 | unsupported | 当前实现无法完成检查。不要判为通过，也不要自动修改代码来绕开限制 |
| 3 | input_error | 无法读取文件或输入不是合法 UTF-8 |

## 只写一次 view

[库示例](../program/frontend/lib.tenon)同时构造直接借用记录与包装后的借用结果。

```tenon
pub view struct Pair { head: Bytes, tail: Bytes }

pub fn make(x: read Bytes, y: read Bytes) -> Pair from (head: x, tail: y) {
    return Pair(slice(x, 0, 2), slice(y, 2, 4))
}
```

- 记录声明决定是否持有借用。即使类型声明在函数后面，返回 Pair 时也必须检查字段来源。旧的 `-> view Pair` 仍通过，产生 redundant_view 和替换建议。旧签名和新签名的规范化输出、实际字段编号及借用轨迹必须相同。
- 普通 Bytes 可能拥有存储。直接借用返回仍写 `-> view Bytes`。未实现的拥有型 Bytes 返回会报告 unsupported，写 `-> Bytes from x` 则违反契约规则。
- lookup 用 `ok(some(make(right, left)))` 包装结果。make 的 tail 依赖第二个形参，故在 lookup 中依赖 left。[调用者](../program/frontend/app.tenon)可以先消费 right，再选择 tail 或 spare。交换实参而遗漏契约变更会触发 field_origin。扩大 tail 的来源会让原先的提前释放触发 conflict。

本轮没有删除形参 read、显式 edit、take 或裸字节返回的 view。这些标记仍传达无法单靠类型名称判断的权限。

## 文法和检查器如何配合

[文法识别器](../program/frontend/grammar.ts)读取 45 条产生式，检查重复、未定义和不可达的规则，并验证完整词元序列。起点 file。词法类别由代码识别。连续的 ?. 与 ?: 优先匹配，禁止同层混用比较与回退。模块注释和字符串内容不参与语义路径选择。

[统一入口](../program/frontend/check.ts)先验证 EBNF，再调用[源码解析器](../program/parse.ts)为每个文件构造一份 AST。EBNF 识别与 AST 构造仍是两个步骤。语义检查器共享该 AST，按声明、参数类型及表达式选择检查路径，不能靠尝试多个检查器直到有一个接受。

以下为 ADR-057 提交时的范围。后续[按声明链接 ADR-058](linking.md) 已解除示例名称限制，并新增 linked 路径。

| engine | 当时能验证的组合 | 主要未覆盖部分 |
| --- | --- | --- |
| ordinary | 普通记录、trait、方法及扩展、临时资源、Result，采用 concise | 尚未与借用记录共享完整的绑定与执行模型 |
| borrow | 字节切片、借用记录、字段来源、可选投影、带守卫的 Result，可混合裸返回和包装返回 | 包装组合仍受 Pair、Issue 等实验限制。跨模块消费可用，直接返回由外部定义的记录暂缓 |
| branches | 判空、具名解构、闭合枚举表达式、嵌套 Result 匹配 | 仍限定 app.run 及可选的 lib.lookup，单次稳定观察 |

当前入口是一组语义子集共用的检查命令。它尚未完成任意特性组合的类型推导。文法识别不证明无歧义，性能也未在大型项目上测量。错误分类覆盖明确的能力边界，尚未穷尽所有交叉组合。旧的 error、errors、map 和 protocol 实验继续保留独立回放，不进入本版核心。旧版 SPEC 与 Skill 已[归档](../program/conformance/draft2.json)。

## pi Small 复验

系统 pi，x-herald/Small，high。每题独立会话，禁用工具，提供本版 SPEC、完整 EBNF、项目 Skill、任务目标及模块。前三题沿用前轮输入，新题验证裸返回经函数调用包装成可选成功载荷。宿主先运行统一检查，再独立验证输出、权限、实际来源和清理事件。

| 题目 | 运行输入数 | 首轮 | 反馈后 |
| --- | ---: | --- | --- |
| submit 扩展方法与失败时的资源转移 | 5 | 通过 | 无需 |
| route 跨模块修复视图来源、缺失回退 | 8 | 通过 | 无需 |
| classify 嵌套匹配、判空与具名解构 | 12 | 通过 | 无需 |
| project 直接返回与包装返回共存 | 8 | 行为通过，保留旧写法 | 仅移除冗余 view，通过 |

四题首份答卷均通过行为检查。任务同时要求规范拼写，故首轮严格通过 3/4，一次诊断反馈后为 4/4。共 33 组不同任务输入，未把修复重跑重复计入。每题一次采样，不能据此推断一般任务的通过率，也不能断言输入完整 EBNF 能降低生成成本。[题目](../program/frontend/tasks.ts) · [原始问答](../program/frontend/results.jsonl) · [评分](../program/frontend/score.jsonl) · [反例](../program/frontend/frontend.test.ts)

在 architecture/program 下运行。前三行离线执行，后四行将调用 pi 重新采集。

```bash
bash verify.sh
bun test frontend/frontend.test.ts
bun frontend/replay.ts
trial=$(mktemp)
bun frontend/collect.ts "$trial"
bun frontend/repair.ts "$trial"
bun frontend/replay.ts "$trial"
```

后续[重命名与跨模块验证](linking.md)已完成。函数级语义统一见[编译器开发计划](../../ROADMAP.md)。
