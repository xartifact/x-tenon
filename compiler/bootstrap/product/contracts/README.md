# MS-082 · 普通函数、行为契约和自动边界

US-695 · TASK-2167 至 TASK-2169。0.2 验证前端实验，语法和语义可继续修改。基础编译器的 build 入口和历史 SPEC 保持原状。实验文件使用 .contract 和 .decision 后缀，避免普通模块解析测试把扩展输入误作基础 Tenon。

## 从一个已有函数开始

[运费例子](rates.contract)保留了一元普通函数的签名和实现。开发者声明两个具名后置条件。result 是本次调用返回值，n 是实际参数。correct 是同一模块内的普通公开函数。

```tenon
module rates
pub fn member(n: U64) -> U64
    ensures ceiling = result < 7;
    ensures eligible = rates.correct(n, result);
{
    if n < 60 { return 6 }
    return 0
}

pub fn correct(amount: U64, fee: U64) -> Bool {
    if amount < 60 { return fee == 6 }
    return fee == 0
}
```

在 compiler 目录运行以下命令。只运行可信源码。

```bash
kit=target/ms82b/tenon-cli
d=bootstrap/product/contracts
"$kit/tenon-contract" --lower auto "$d/rates.contract"
"$kit/tenon-contract" --run auto "$d/rates.contract"
"$kit/tenon-contract" --run 59,60,61 "$d/rates.contract"
"$kit/tenon-contract" --run all "$d/rates.contract"
bash "$d/verify.sh" "$kit/tenon"
bash "$d/platforms.sh" target/ms82b
python3 -B "$d/measure.py" "$kit"
```

把业务阈值改成 61，契约不变。自动模式会打印下面这条反例，第一项仍成立，只有免邮资格检查失败。

```text
choose.n=60    observe.result=6    require.ceiling=true    require.eligible=false    false
```

原始字段用 Tab 分隔。false 表示发现反例。命令非零退出表示验证过程失败，不发布部分证据。命令不会修改源文件，也不会为普通生产构建插入运行时断言。

## 编译路径与限制

1. [contract.ten](../contract.ten) 读取快照，在一个模块内定位一个附有 ensures 的公开一元 U64 → U64 函数。它生成去掉契约的业务模块和调用原函数的 [decision](../decision/README.md) 声明。多个条件均需返回 Bool。引用函数须用模块名限定，参数名不能为 result。语法诊断还未映射回原始文件位置。
2. auto 只扫描目标函数体。对参数与 0–255 常数直接进行的 <、==、!= 比较，含反向写法，取阈值及左右相邻值，加 0 和 255，截断到域内、去重并排序。括号、调用或无法识别的分支使整个函数退回 256 个值。all 始终覆盖这一有限域。显式列表适用于复现单个反例。
3. [tenon-explore](../tenon-explore) 固定输入副本，使用相同文件构建和审计。[audit.ten](../audit.ten) 使用自举链接器的绝对声明位置追踪调用，从生成的入口出发检查实际可达的业务函数和契约函数。仅生成的策略和随包证据写入器可执行输出。业务侧拒绝 I/O、edit、take、字节写入、循环、递归和超过 64 轮的分析。未调用的日志函数可以存在。检查保守，局部编辑也可能拒绝。它不提供沙箱，不证明算术不会溢出。
4. 本轮减少了逐个列举验证输入和手写调用探针的工作。仍需开发者声明正确行为和选择验证目标。auto 不分析后置条件内部的阈值，不能证明任意输入的正确性。函数返回值、参数和决策参数都是 U64，但验证空间仍限于 0–255。

## 自动采样与完整枚举

[修改前](before.txt)和[修改后](after.txt)均保留。[对照程序](bounds.sh)逐行比较自动输入在完整枚举中的证据。三组原始函数和四个有缺陷的变体是本地构造案例，未进行盲测。

| 场景 | 自动输入 | 自动反例 | 全枚举反例 |
|---|---:|---:|---:|
| 运费 | 5 | 0 | 0 |
| 试用期额度 | 8 | 0 | 0 |
| 0 和 255 端点、反向及重复比较 | 5 | 0 | 0 |
| 免邮阈值减少 1 | 5 | 1 | 1 |
| 免邮阈值增加 1 | 5 | 1 | 1 |
| 中段额度误设为 0 | 8 | 4 | 7 |
| 辅助函数在 42 处返回非法值 | 256 | 1 | 1 |
| 合计 | 292 | 7 | 10 |

第一次实现只检查目标函数的分支，[间接调用](hidden.contract)只测了 0 和 255，漏掉 42。现在遇到调用就枚举整个有限域。两种模式在这组样例中都识别出四个有缺陷的程序。自动输入减少 83.7%，仍漏掉额度错误区间中的三个输入。需要完整反例集时应选 all。没有测量人工工时或模型 Token。

## 复验记录

- [自举 macOS arm64](macos.txt) 与 [离线 Linux x86_64](../linux/ms82.txt) 分别比较第二、三代生成的 C 和二进制。两个平台的 compiler.c 也相同。
- [发行包校验](SHA256SUMS)和[两平台重建](platforms.txt)覆盖 contract、audit、生成的验证程序、自动与全枚举证据摘要。原有四组决策的 94 行输出保持逐字节一致。
- [迁移回归](migration.txt)与[本地验证](verification.txt)覆盖原有编译器重构、跨模块间接副作用、同名函数、未调用的日志、契约类型错误、边界回退。首次全量回归在 headers_match_seed 发现旧版 .ten 样例的语法混用，调整文件后缀后保留原扫描器重跑。

## 端到端成本

[计时脚本](measure.py)在其他构建结束后使用 macOS arm64 发行包，四轮交替顺序，每轮每种模式各跑七个程序，每次独立启动 CLI、生成、构建、检查并执行。计时包含读取全部输出。[原始数据](timing.json)保留首轮和全部波动。自动模式中位 1831.92 ms，全枚举 1838.18 ms，差约 0.34%，远小于轮间波动。未观察到可信的端到端提速。

在当前 256 个输入的范围内，建议验收用 all。下一步可将执行覆盖和证据展示分开，后台完整枚举，仅向 Agent 返回按失败契约和连续区间归并的反例，保留原始行供复核。另需拆分构建与执行耗时，验证编译一次、重复运行的价值。
