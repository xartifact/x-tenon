# Tenon 研究 04 · 副作用、契约与验证

2026-12-16 · PROD-034 / US-607 / TASK-1813 · [调研索引](../README.md) · [实验方法与证据](experiments.md) · [Tenon 原型设计](tenon.md)

**建议首先让 Agent 看清三件事：函数会请求哪些外部操作、允许修改哪部分状态、成功和失败分别保证什么。** 把简单证明交给编译器，把未完成的义务按原因返回。优先做可静态检查的效果集合、字段写入范围和有限算术契约。通用续延和交互式证明语言可暂缓。

## 一道能区分四种能力的题

游标位置 p 与缓冲区长度 n 取无符号 32 位值。从 p 开始能否完整读取 32 字节？可读就前进 32，失败则保持位置，任何分支都不能改长度。外部长度只能通过授权入口获得。实验只判定长度或更新游标，没有访问真实内存，因而没有证明缓冲区的实际存活与并发安全。

规格在数学整数域写为 `ok ↔ nat(p) + 32 ≤ nat(n)`。实现先判断 `p ≤ n`，再短路计算 `32 ≤ n - p`。先做机器整数加法会在上界出错，直接做减法也要防止下溢。输入 (8,40)、(9,40)、(2³²−1,2³²−1)、(0,32)、(41,40) 的答案依次为真、假、假、真、假。

| 观察 | 最能说明问题的实测 | 给 Tenon 的启示 |
|---|---|---|
| 外部依赖会沿回调传播 | Koka 拒绝剩余 size 和处理器新引入的 console，Roc 拒绝把有作用回调包成纯函数 | 在公开边界声明上限，内部推导并提供调用路径 |
| 纯函数也可能算错 | Koka 的严格小于版运行成功，Roc 同一改动通过 check 却失败两条 expect | 纯度、正确性、资源成本分别报告 |
| 只检查实现会漏掉破坏性变更 | Dafny 删除失败保证后，方法局部验证通过，调用方失败 | 对摘要变更沿使用过该保证的依赖边重验 |
| 全部证明通过也可能遗漏需求 | Dafny 单向蕴含版本通过，且同时证明恰好够长的窗口被拒 | 固定独立验收样例，并对契约做弱化测试 |
| 自动证明失败有不同原因 | Lean 的 omega 单独失败，按减法前提拆分后可证。Dafny 预算不足另报资源耗尽 | 先区分程序反例、事实缺口和资源不足 |
| 可验证不必增加热路径指令 | Lean 两版的原生判定函数汇编完全相同，Dafny 生成的方法没有 ghost 快照 | 擦除证明材料，保留外部输入检查，逐个函数验证代码生成 |

## Koka · 跟踪操作经过哪一层

[正例](koka/window.kk)中 read-window 依赖 size，apply 的参数与返回效果共享变量 e。固定长度处理器让外层 fixed 满足 total。移掉处理器时，[编译器报告 size](evidence/k-leak.log)。把打印放进处理器，[未处理效果变成 console](evidence/k-noisy.log)。如果只搜索业务函数里有没有 I/O，两次都可能漏判。

[Koka 手册](https://koka-lang.github.io/koka/doc/book.html)中的效果行支持开放尾部、多态和处理器。Tenon 初版只需一组有名字的操作和回调效果变量，按调用关系求并集。处理器实现引入的操作要继续传播。处理本身不会授予权限，也不会自动撤销已发生的写入。实现不能把处理器等同于从字符串集合中减去一个名字。递归使用同名效果、嵌套处理和可重复恢复的续延需要更完整的语义。

[分配反例](koka/alloc.kk)把新建列表节点的函数标为 fip。该版本实际发出[警告并返回成功](evidence/k-alloc.log)。[生成的 C 摘录](evidence/k-handler.txt)仍有处理器调用，不能仅凭高级语法断言最终机器码是否分配。Tenon 若允许用户承诺 noalloc，就应单独验证，无法确定时不得显示已满足。Koka 用 int，本例仅以非负输入观测边界，不能验证其 32 位回绕行为。

## Roc · 给普通调用点一个易读的信号

[Window.roc](roc/Window.roc)通过带效果的函数参数模拟外部读，未执行真实平台 I/O。把回调包装器的返回箭头由 => 改为 ->，得到[纯度错误](evidence/r-leak.log)。把 echo! 放进 expect，[检查阶段拒绝](evidence/r-expect.log)。把 ≤ 改为 <，类型检查成功，但两个恰好 32 字节的例子失败。

[Roc 的函数规则](https://roc-lang.org/docs/stable/langref/functions/)与[平台边界](https://roc-lang.org/docs/stable/langref/platforms/)值得分开借鉴。Agent 可以先按纯计算与外部操作分组，需要审查时再展开到具体来源。仅知道某个函数有作用，不能判断本次更新是否从读取文件扩大到访问网络。平台提供的实现和权限授予需要另外审查。实验结论限定在 0.1.0。

## Dafny · 把失败分支和写入范围作为公开接口

[游标实现](dafny/Window.dfy)将 U32 约束到机器范围，规格使用数学整数。modifies 限定只写 pos，old 表达入口状态，ghost 变量只为调用者保存证明依据。无需交互式证明，默认验证通过。分别引入 [off-by-one](evidence/d-strict.log)、[可能溢出](evidence/d-overflow.log)、[越权写 size](evidence/d-frame.log) 和 [失败时重置游标](evidence/d-rollback.log)，四个版本都未通过。报告指出不同的义务。验证失败本身并不总能说明实现有错。

有两个更重要的对照。

1. [Weak.dfy](dafny/Weak.dfy)只删掉失败后置条件。方法实现不变，单独验证 [Advance 通过](evidence/d-local.log)，[调用者失去未修改的证明](evidence/d-weak.log)。只重测改过的方法会给 Agent 假信心。应先恢复或评审接口保证，不能据此改写调用者。
2. [BlindSpot.dfy](dafny/BlindSpot.dfy)把等价改为单向蕴含，只约束成功时空间足够。错误的严格小于实现通过验证，甚至能证明 Fits(8,40) 为假。禁止 Agent 同时弱化规格和修复实现，或至少单列差异并要求独立验收。

[循环](dafny/Loop.dfy)按 32 字节计数。删掉位置等于计数乘以 32 的不变式后，工具无法推出出口条件。Agent 最有用的提示是出口目标缺少哪个跨迭代关系。参见 [Dafny 语言参考](https://dafny.org/latest/DafnyRef/DafnyRef)及[验证优化指南](https://dafny.org/dafny/VerificationOptimization/VerificationOptimization)。

## Lean · 为高价值规则建立可检查的依据

[单用 omega](evidence/l-auto.log)无法自动连接无符号减法与自然数减法。其“可能的反例”描述的是策略掌握的约束，不是可直接回放的输入。[完整证明](lean/Window.lean)按 p ≤ n 分支，先用 UInt32.toNat_sub_of_le 将无下溢时的机器减法转换为自然数减法，再用 omega 完成。结果覆盖所有 UInt32 输入。相反，[严格小于版](evidence/l-strict.log)在具体输入上被 decide 直接证伪。[回绕样例](lean/Overflow.lean)证明最大值加 32 的机器比较给出错误的真值。

[位向量证明](lean/Machine.lean)验证另一条相关命题，减法判定等价于带防回绕条件的加法判定。该版本 bv_decide 的 [axioms 输出](evidence/l-machine.log)包含额外的 _native 依赖。[自然数规格证明](evidence/l-window.log)列出 propext、Classical.choice 和 Quot.sound，没有 sorryAx。两条命题及信任基础应分别标注。依据 [Lean 的证明核验说明](https://lean-lang.org/doc/reference/latest/ValidatingProofs/)，不能把能编译、没有占位证明、依赖哪些公理混为一个状态。

建议先为高频且易错的规则维护一小组经审查的定理，如无符号边界转换和不重叠切片。仍需验证 Tenon 的真实语义和生成代码与模型一致，不能直接把 Lean 定理当作 Tenon 编译器的安全证明。
