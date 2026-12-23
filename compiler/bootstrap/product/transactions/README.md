# MS-071 · 函数体增量解析与多文件事务

US-684 · TASK-2130 至 TASK-2132。沿用 0.2 自举编译器，1.0.0 前继续试验，协议和语言特性均可调整。

## Agent 如何使用

在 [Python 客户端](../session/client.py) 中，以下三个例子分别从对应的当前快照出发。字节偏移来自对当前源码的查询。修改成功后读取新的 snapshot，重新查询后续位置。

```python
s.rename("caller", 53, "increase", expected=s.snapshot)
s.swap("library", 18, 1, 2, expected=s.snapshot)
s.transaction([("caller", 53, "add", "increase"),
               ("caller", 61, "add", "increase"),
               ("library", 18, "add", "increase")], expected=s.snapshot)
```

第一个例子让编译器找全调用方，第三个例子要求客户端自己列出。普通事务适合同时改变函数声明与调用约定，允许行为改变。交换参数要求函数有相应参数，且参数求值满足既有受限检查。只有包内闭合调用图适用，外部 ABI、耗时和资源耗尽不在证明范围内。详见[逐行协议与错误处理](../README.md)。

## 编译器做了什么

- **单函数体**。原有数字和行首注释快速路径之外，[Tenon](../query.ten) 以旧日志定位函数，检查 UTF-8、原签名和新源码的词法边界。原结束括号必须仍然与同一开始括号配对。即使编辑坐标在函数内部，也可能提前闭合函数并插入声明。遇到这种情况或签名变化时完整解析。
- **调用索引**。[适配器](../increment.h) 核对未改函数原文并重定位节点。[驱动](../driver.c) 从已验证的日志还原声明及调用，按源码位置整理嵌套调用。仍扫描全局声明、检查导入、依赖与调用环。mode=rebuild 表示需要重新查询坐标。skippedBodies 单独统计跳过解析与链接的函数数。--incremental 默认关闭。
- **事务**。每处修改都相对同一旧快照。原文守卫、范围、冲突通过后才组装新帧。一次验证完整候选，再更新查询索引和快照。失败丢弃候选及其日志。事务保留完整解析，允许复用通过依赖检查的函数生成结果。仅提交当前进程内存，原文件和锁文件不变，断开后草稿消失。
- **语义意图**。从声明或调用点解析函数身份。[Tenon 规划器](../query.ten) 负责选择引用、限制命名、生成重命名和交换的实际替换字节。与已有提取、移动、签名演进共用[载荷解码](../semantic.h)。会话本轮接入 rename 和 swap。[独立复核](../proof.h) 检查候选引用映射及求值约束，再进入统一事务验证。宿主仍负责帧、进程、索引重建及这部分复核。

## 测量与复验

[真实编译器重命名](compiler.py) 把 expr.node 改为 appendRecord，涉及两个文件中的一处声明和六处调用。显式 txn 和单条 intent 得到相同快照、调用记录和 C 摘要。反向改名恢复原快照，正反向都与冷编译 C 一致。包含快照与换行的编辑请求从 353 字节降到 98 字节，减少 72.2%。这里按线路字节计量，未计查询与响应，也未发起新模型调用。

macOS arm64，11 个自举模块、166 个函数。两版均开启增量验证。每轮交替先运行 MS-070 或 MS-071，对 lexer.ten 的一个返回表达式加入条件、注释和嵌套调用，再恢复原文。计时包含请求和响应，排除打开会话、额外查询及关闭。每步核对生成 C 摘要和调用关系，恢复后核对快照。测量期间另有回归任务运行。

| 12 轮配对 | 单次编辑中位数 | 两步合计中位数 | 每步跳过的函数体 |
|---|---:|---:|---:|
| MS-070 | 37.633 ms | 75.831 ms | 0 |
| MS-071 | 9.944 ms | 20.043 ms | 165 |

每轮两步总耗时降幅的中位数为 73.87%，12 轮均缩短。[原始记录](latency.jsonl) 只覆盖这组会话编辑，不能推算冷构建、任意事务或模型 Token 收益。

[冷编译差分](../increment/check.py) 覆盖 13 次变更。[事务回归](check.py) 覆盖部分迁移、反序输入、无效守卫、重叠、旧快照、作用域逃逸、循环、失效后的查询和继续编辑。[故障注入](../verified/mutations.sh) 让规划器漏改调用或交换错误的参数，验证可编译的错误候选也会被 H26 拦截。macOS 上另用 AddressSanitizer 与 UndefinedBehaviorSanitizer 跑过事务、增量与依赖检查。

从 compiler/ 运行以下命令。

```bash
d=bootstrap/product/transactions
python3 -B "$d/check.py" target/ms71/tenon
python3 -B "$d/compiler.py" target/ms71/tenon
python3 -B "$d/measure.py" --report
python3 -B "$d/measure.py" target/ms70/tenon-cli/tenon target/ms71/tenon > /tmp/new-measure.jsonl
bash verify.sh
```

[macOS arm64](macos.txt) 和 [Linux x86_64 离线容器](../linux/ms71.txt) 各自验证二代与三代 C、二进制逐字节一致。两平台产出的 compiler.c 也相同。[套件复验](platforms.txt) 和 [压缩包校验值](SHA256SUMS) 对应 target/ms71/。
