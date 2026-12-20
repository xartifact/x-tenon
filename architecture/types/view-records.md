# Phase 2F · 结构体持有借用视图

2026-12-20 · US-639 · TASK-1928 · ADR-052 proposed · [拟议条文](view-records.json) · [返回来源](view-origins.md) · [控制流](control-flow.md)

**建议试用只读的 view struct。调用者读取哪个字段，就保护那个字段可能借用的所有输入。** 公开接口有多个候选输入时明确字段来源。单输入和私有函数允许推导。先验证局部读取和跨模块返回，暂缓通用生命周期参数。

## 可运行的例子

[库](../program/records/lib.tenon)返回两个借用切片。字段按声明顺序构造，from 按字段名匹配。这里的 Bytes 在 view struct 内只能表示只读借用。

```tenon
pub view struct Pair { head: Bytes, tail: Bytes }

pub fn make(x: read Bytes, y: read Bytes) -> view Pair
    from (head: x, tail: y) {
    return Pair(slice(x, 0, 2), slice(y, 1, 4))
}
```

[调用方](../program/records/app.tenon)反转实参，故 head 借用 b，tail 借用 a。

```tenon
val a = "abcd"
val b = "wxyz"
val p = lib.make(b, a)
release(take b)
val child = slice(p.tail, 1, 3)
val n = byte(child, 0)
release(take a)
return n
```

结果为 99，即字节 c。释放 b 后，读取 p.head 必须失败。child 继续借用 a，直到 byte 将首字节读成独立标量。若两个实参都是 b，任一字段后续被读取都会阻止提前释放 b。

## 安全条件与实现代价

1. [解析器](../program/parse.ts)仅在实验配置下允许公开借用结构体。每个字段都要有非空来源。公开多输入不能漏写字段、重名、引用标量或少报来源。允许保守多报。即使下游从未读某字段，也必须先拒绝该字段从局部变量或临时量逃逸。
2. [检查器与执行器](../program/views/model.ts)对构造表达式只求值一次。每个字段单独代换参数位置和实际根，生成独立借用。私有转发函数交换实参时同步交换映射。调用结果绑定为 val 时，执行器把字段拆开存放。修改或消费拥有者时移除所有依赖它的字段。对子切片的约束由原有最后使用分析保留。
3. 独立失效的前提是后续操作无需读取其余字段。原型一律拒绝已绑定记录的整体复制、传参与再次整体返回。原生降级时应在字段仍有效时拆出描述符，只将活跃字段带到后续位置。禁止把含失效引用的对象整体加载、比较、打印、析构或跨 ABI 传递。此条件需在后端验证。
4. 若上游将 tail 从 y 改为 x | y，整值来源仍同为两个输入。只比较来源并集会漏掉破坏性变化。接口缓存键应包括记录身份、布局和每个字段对应的规范化参数位置集合。修改任一映射需重查相关投影、转发和子借用。当前全量检查，尚无增量缓存。
5. view struct 字段只允许 Bytes，不含永久存储、所有权字段或自定义清理。把拥有者与指向自身的视图塞入同一结构会带来移动后地址变化和修改失效问题。可先保存拥有者与经校验的偏移范围，在访问时短暂借用，内容发生变化后重新校验。需要泛型容器时还要说明容器能否延长借用、保存元素或跨暂停点，本轮不开放。嵌套、可变字段、回调捕获和并发也未覆盖。

## 同一份程序的对照

[Rust E0106](https://doc.rust-lang.org/error_codes/E0106.html)展示了包含引用字段的结构体如何声明生命周期参数。[C# ref struct](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/builtin-types/ref-struct)通过限制装箱等操作约束逃逸。Tenon 借鉴其存储限制，并把返回来源映射放在构造函数的接口上，同一结构体可由不同函数绑定不同来源。

[本机 Rust 探针](../program/records/proxy.rs)固定两个 Vec 和构造函数体，先使用 head，再尝试 drop(b)。四种组合的[实测记录](../program/records/proxy.txt)如下。

| Rust 返回类型 | 先取出 tail 再释放 b | 先释放 b 再取 p.tail |
| --- | --- | --- |
| 两个字段共享生命周期 | E0505 | E0505 |
| 字段生命周期独立 | 通过 | E0505 |

通过的一例确认两个切片指针对应原存储，子切片内容为 cd，本机 Pair 大小为 32 字节。结果仅对应这份代码和 rustc 1.100.0。Tenon 实验把提前拆字段的工作交给实现。解释器共享字节存储，宿主仍分配对象。未测原生 Tenon 吞吐量、布局或分配次数。

[对照实验](../program/records/report.ts)遍历两个字段各 3 种来源、2 个被读字段、2 个操作目标及 edit 和 take，共 72 种组合。按所选字段的实际候选根判断合法性。两个模型都接受的程序和仅逐字段接受的程序均执行两个布尔分支，核对字节值。

| [结果](../program/records/report.json) | 数量 |
| --- | ---: |
| 两者均通过 | 8 |
| 仅逐字段通过，整值规则误拒绝 | 16 |
| 两者均拒绝，操作与后续读取冲突 | 48 |

这是有限组合检查。两种模式共用解析与检查实现，不能把数量外推为真实应用的误拒绝率。尤其对同一缓冲区的两个字段，本轮按整个根保护。ADR-051 的静态区间互斥实验尚未与跨模块返回来源联合分析。

## pi Small 源码验收

系统 pi 使用 x-herald/Small、high。每题独立会话，禁用工具，加载 Tenon Skill 和[实验规则与题面](../program/records/tasks.ts)。模型返回完整模块。宿主[评分器](../program/records/replay.ts)核验严格 JSON、允许变更的文件、函数签名、字段映射、语法树语句保留、执行值和存储偏移。首份完整答案 3/3 通过，未提供追加修复反馈。

| 题目 | 初始问题与修复 | 输出 token |
| --- | --- | ---: |
| project | 补齐跨模块字段映射，在构造后立即释放 b，再读取 tail，得到 99 | 3,904 |
| escape | 消除局部 tmp 逸出，保留 pick，声明 tail 来自 x 或 y | 294 |
| upgrade | 适配来源扩大，仅重排调用方，两个分支分别返回 121、99 | 788 |

每题另有 8 组探针，覆盖 4、13、4096、1048576 字节和非零起始偏移。验证字段长度、偏移、输入存储身份及未新增字节拥有者。每题只收集一次，题面明确提供语法和规则。尚未比较不带规则时的成功率。

[原始答卷](../program/records/results.jsonl) · [离线评分](../program/records/score.jsonl) · [测试与反例](../program/records/records.test.ts)

在 architecture/program 下运行。最后三行用于重新采集，使用新文件保护原始记录。

```bash
bash verify.sh
bun records/run.ts
bun records/report.ts
bash records/proxy.sh
trial=$(mktemp)
bun records/collect.ts "$trial"
bun records/replay.ts "$trial"
```

下一步优先验证分支合流与记录解构。若两个分支交换 head 和 tail 的来源，合流时必须分别合并每个字段的候选根。提前返回的一侧无需影响后继。应先用源码反例确认这些规则，再考虑开放借用记录作为函数参数。
