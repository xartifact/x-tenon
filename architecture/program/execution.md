# Tenon 阶段二 D · 参考执行

PROD-034 · US-620 · TASK-1878 / TASK-1879

[调用方](examples/app.tenon) · [查询模块](examples/catalog.tenon) · [清理样例](examples/cleanup.tenon) · [执行器](run.ts) · [回归测试](execution.test.ts)

从本目录使用 Bun 离线运行。命令行第一个参数是无参入口的模块名与函数名，后续参数列出源文件。

```bash
bun run.ts app.main examples/app.tenon examples/catalog.tenon
bun run.ts cleanup.success examples/cleanup.tenon examples/catalog.tenon
bun run.ts cleanup.failure examples/cleanup.tenon examples/catalog.tenon
bash verify.sh
```

| 入口 | 实测结果 | 应复核的行为 |
|---|---|---|
| app.main | U64，98 | 101 轮，编号 1 被过滤，100 与 101 缺失，2 到 99 命中 |
| cleanup.success | ok(3) | 每轮创建一个独立资源，三个资源均由 consume 各清理一次 |
| cleanup.failure | err(LookupError.Denied) | 第二个参数提前返回，调用者先释放第一个参数，再释放 buffer |

将 main 中的上限换成 4 后，结果为 3。测试还直接对编号 0、1、2 的查询结果断言，分别得到拒绝、成功但缺失、成功且包含用户。主程序从 1 开始遍历，本身不会触发拒绝路径。

## 检查与执行共用的事实

[compile](check.ts) 先检查所有模块，成功后交付进程内的类型化语法树。Plan 中的 functions 按完整名称索引函数，facts 按表达式节点记录类型、已解析的调用目标和记录构造字段顺序。执行器使用同一批节点，无需重新解析或查找导入。此表示依赖对象身份，不可直接持久化，尚未降低为后端指令。

静态检查对每个 while 保留入口时的外部资源槽和各条路径的操作起点。检查到达下一轮的每条路径，含条件求值。当前 String 无法重新赋值，所以入口已有的所有者一旦被移动，回边上的状态一定改变，报 loop_move。每轮新建的局部值可移动，提前返回的路径也可消费外部值。嵌套循环分别检查。若以后允许补回资源或跨调用存活的借用，需要改为比较完整状态。路径预算仍为每函数 64 条。

## 资源与失败

实参从左到右求值。take 将所有权交给待调用的参数槽，所有实参就绪后才交给被调函数。若后续实参中的 try 传播失败，先逆序清理待调用槽，再逐层逆序清理作用域。read 和 edit 不接收所有权。事件中同一 id 表示同一模拟资源，create、own、take、drop 可跨函数关联。重复释放与退出时遗留资源都会使解释器自检失败。

Tenon 程序继续只使用 Optional、Result 和单层 try。解释器内部用宿主语言控制信号退出当前函数，用 finally 清理作用域。这里没有定义 Tenon 的 throw、catch、panic、取消或原生栈展开行为。事件只验证解释模型，不能证明实际堆分配、析构性能或完整内存安全。

## Agent 接口与实验上限

`run(files, entry, fuel)` 与 CLI 输出同一 JSON 结构。正常执行含 ok、entry、type、value、iterations、steps、events。U64 编码为十进制字符串以保留全部精度。程序返回 err 时 ok 仍为 true，业务结果看 value.tag。检查失败、入口不合法、运行超限分别标记 check、entry、run，CLI 返回非零退出码。源码诊断包含 file、line、column、code 和 message。

参考执行采用精确整数，U64 加减越界停止并报告 overflow。默认最多 100000 次函数、语句与表达式求值计数，调用深度限制为 64 层。超限报告 fuel 或 depth。这些是解释实验的保护措施，未决定语言级异常策略。当前仅覆盖[阶段二 C 子集](README.md)，不产生机器码。
