# Tenon 研究 03 · 把借用推理限制在局部

2026-12-16 · PROD-034 / US-607 / TASK-1812 · [调研索引](../README.md) · [实验方法与复现](experiments.md) · [Tenon 候选规则与验收题](tenon.md)

**先试一种局部视图。** 让 Agent 在调用点就能判断谁拥有数据、谁能修改、临时读取何时结束。普通同步路径由编译器静态拒绝悬空和冲突。需要把视图带出函数时，接口才声明数据来源。长期可删除的图节点另用可失效句柄，跨任务默认移动。

最强证据来自一个小型代码生成实验。取较长切片的首字节时，Rust 的显式生命周期版本与限制视图逃逸的回调版本被优化成同一函数。后者少暴露一个跨参数生命周期关系，同时限制了 API 的用途。它支持下一步试验，尚不能证明任何 Tenon 实现的安全性、性能或 Agent 收益。

## 四种模型分别要求作者理解什么

| 模型 | 必须掌握的局部事实 | 仍需跨边界追踪 | 成本出现在哪里 |
|---|---|---|---|
| Rust | 持有者、共享或独占访问、最后使用、移动 | 返回引用来源、结构体中的借用、线程边界和 trait 约束 | 普通借用静态检查。复制、Arc、锁、动态借用按实际选择付费 |
| Hylo | 读、原位改、消费，访问哪一部分 | 投影可能来自哪些值，最后使用到哪里 | 独占冲突可静态拒绝。副本、投影实现和容器布局仍需检查 |
| Vale 历史版 | 仍要区分拥有者与借用者 | 谁可能销毁对象，失效时选择什么行为 | 实测有些错误推迟到回收或读取时。检查和元数据不能忽略 |
| Pony | 当前引用能否读、写、转让 | 可达对象的别名、能力组合、actor 消息边界 | 类型检查限制分享方式，运行时负责调度和垃圾回收 |

### Rust · 保留基准中的强项

[日志](rust/results.txt) · [正例](rust/ok.rs) · [两种来源](rust/source.rs) · [生命周期省略](https://doc.rust-lang.org/reference/lifetime-elision.html) · [拆分借用](https://doc.rust-lang.org/nomicon/borrow-splitting.html)

- Rust 已能省略许多标注。单个借用输入可确定输出来源，局部读完后允许写入，两个不同字段可同时独占。将其描述成每个引用都需要标注，会选错优化目标。
- 两个借用参数可能共同决定返回值时，未标明关系的 choose 报 E0106。共享一个生命周期参数要求结果可用期同时受两者约束，并不要求两个原对象同一时刻销毁。若只依赖第一个参数，精确签名允许先释放第二个。改动从“只返回 a”到“可能返回 b”会影响调用方。
- 对同一数组的两个下标直接传可变引用，即使写成 0 和 1，本例仍报 E0499。split_at_mut 的安全接口允许按区间拆分。给 Agent 一个能说明不重叠的标准库操作，比建议克隆数组更有用。
- 普通 spawn 捕获局部借用时报 E0373，即便随后立刻 join。使用 [thread::scope](https://doc.rust-lang.org/std/thread/fn.scope.html) 可让借用任务在外层返回前结束。跨线程传 Rc 报 E0277，Arc&lt;String&gt; 可共享。Arc 只解决共享所有权，内部值仍要满足线程安全约束，参见 [Send 与 Sync](https://doc.rust-lang.org/nomicon/send-and-sync.html)。

### Hylo · 把访问方式写在接口上

[日志](hylo/results.txt) · [绑定](https://hylo-lang.org/docs/user/language-tour/bindings/) · [函数约定](https://hylo-lang.org/docs/user/language-tour/functions-and-methods/) · [下标投影](https://hylo-lang.org/docs/user/language-tour/subscripts/)

- 在本次版本中，let 可以建立只读投影。对照 [live](hylo/live.hylo) 与 [stale](hylo/stale.hylo)，只交换两行，读完再写通过，先写后读被拒。inout 在调用处有可见的 &，sink 消费后再访问被拒。可变值语义仍然需要别名分析。
- [同一位置传两次](hylo/alias.hylo)被拒，[不同字段](hylo/disjoint.hylo)通过。独占检查可以精确到路径，从而避免将整个聚合对象锁死。
- [局部 yield](hylo/yield.hylo) 能运行，因为提供方暂停，把访问临时交给使用方。它没有把已结束函数中的栈地址返回给外部。[双来源投影](hylo/choose.hylo)无需命名生命周期，但[提前改 b](hylo/blocked.hylo)仍被拒。即使样例常量选择的是 a，接口也没承诺永远只来自 a。Rust [同题](rust/blocked.rs)也拒绝。
- 取舍在于诊断。Hylo 这个版本指出非法访问位置，Rust 这道题同时指出借用起点、冲突点和后续使用。Tenon 应同时保留简洁调用形式与完整因果链。此结论限于这些样例，不代表所有诊断质量。

### Vale · 把“可能失效”变成显式边界

[日志](vale/results.txt) · [历史发行页](https://github.com/ValeLang/Vale/releases/tag/v0.2.0) · [项目状态](https://github.com/ValeLang/Vale/blob/3e985c624074fdce1b59c971b339cc83db67825d/README.md) · [代际引用设计](https://verdagon.dev/blog/generational-references)

Vale 已归档，作者转向 Valen。下表只针对 macOS 归档包。下载名为 0.2.0.28，内置版本文本是 0.2.0.27。帮助文件写默认 assist，实际省略参数时后端报告 resilient-v3。保留这三条证据，避免把一个历史版本推广到新项目。

| 用例 | 不传参数 / resilient-v3 | 显式 assist |
|---|---|---|
| [存活时经另一名称修改](vale/live.vale) | 读到 43 | 读到 43 |
| [直接使用已移动变量](vale/moved.vale) | 编译拒绝 | 编译拒绝 |
| [销毁后读借用](vale/stale.vale) | 已执行销毁后的标记，读时退出 14 | 未到达销毁后标记，退出 1 |
| [返回局部借用](vale/escape.vale) | 已回到调用方，读时退出 14 | 未到达返回后标记，退出 1 |

代际引用携带期望代号，使用时与对象代号比较。本次未优化 IR 中可见 32 位相等比较。一次失败被拦截不能证明代号永不重复，也不能代表并发释放安全。观察到的终止行为会中断当前进程。Tenon 的可恢复场景应使用显式失效结果，并限制在图、实体表、缓存等确有长期身份需求的结构。未验证后续区域借用方案，未把它当成已有零开销优化。

### Pony · 利用传递能力约束并发

[日志](pony/results.txt) · [引用能力](https://tutorial.ponylang.io/reference-capabilities/reference-capabilities.html) · [传递与共享](https://tutorial.ponylang.io/reference-capabilities/passing-and-sharing.html) · [垃圾回收](https://tutorial.ponylang.io/runtime-basics/garbage-collection.html)

- 同一 actor 内两个 ref 可指向同一对象并观察写入。将 ref 用作消息参数会被拒。经 recover 建立 iso，consume 后发送给 Worker，可以修改为 43，发送方再读则编译失败。直接保留一个可写 ref 别名也被拒。
- val 可跨 actor 共享，发送方和接收方均读到 42。tag 可传递身份，但不提供字段读取权。trn 表示可向不可变状态过渡的写能力，box 提供只读视角，不能由此推出对象全局不可变。后面三项为文档观察。
- 运行时管理每个 actor 的堆，在行为之间执行本地回收。引用能力约束了可达图的共享，并未消除对象回收成本。Tenon 可借鉴传输约束，同时独立评估回收机制。仅凭这组消息测试不能推断尾延迟或吞吐。

## 证据如何转化为决策

推荐把所有权转移、只读、独占修改作为首版核心。允许作用域投影和显式来源的返回视图。同步借用本身不增加堆分配或动态借用计数。通过接口公开转移与复制，不能让编译器为了通过借用检查自动采用深拷贝。暂缓默认 GC、全局代际引用和完整六能力语法。

还要防止错误归因。没有生命周期字符不代表无需推理。能编译也不代表借用在运行时始终有效。具体运行成本、证据边界见[复现实验](experiments.md)，下一轮可否决本建议的条件见[原型验收题](tenon.md)。
