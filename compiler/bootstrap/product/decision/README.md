# MS-081 · Tenon 有限决策与行为契约草案

US-694 · TASK-2164 至 TASK-2166。0.2 实验扩展，1.0 前可重做。基础语言的历史 SPEC、EBNF 和 Small 回放输入不变。

[分成示例](split.decision)中，用户尚未决定商家与平台的分配比例。开发者明确可选金额、可观察的业务结果和两条必须成立的条件。编译器生成全部组合，保留拒绝原因。通过契约仍有六种选择，需由用户决定偏好。

```tenon
module policy
import rates
import reserve
decision {
    choose seller = [2,3,4,6,7,8,10];
    choose platform = [0,2,3,4,5,6,7,8];
    observe merchant = rates.share(seller);
    observe service = reserve.share(platform);
    observe total = merchant + service;
    require conserved = total == 10;
    require floor = 1 < service;
}
```

从 compiler 目录运行。仅对可信源码使用 --run。

```bash
d=bootstrap/product/decision
kit=target/ms81/tenon-cli
"$kit/tenon-explore" --lower "$d/split.decision" "$d"/{rates,reserve}.ten
"$kit/tenon-explore" --run "$d/split.decision" "$d"/{rates,reserve}.ten
bash "$d/verify.sh" "$kit/tenon"
bash "$d/platforms.sh" target/ms81
```

## 实现和边界

[decision.ten](../decision.ten) 复用自举 lexer 和 header，解析一个 policy 模块、零到多个 import 和一个 decision 块。按顺序声明 1–4 个 choose、至少一个 observe、至少一个 require，合计至多 32 个不重名字段，声明以分号结束。输入上限 16 KiB。choose 的列表为严格递增、无前导零的 0–255 十进制整数，笛卡尔积最多 256 行。zz 前缀供内部计数器使用，evidence 是运行库模块。

每个维度生成一层循环，最后一个维度变化最快。每行依次求值所有 U64 观测和 Bool 契约，允许引用先前字段和调用导入模块的函数。表达式保留自举子集的算术、比较和调用规则。普通编译器负责绑定和类型检查，定位仍指向生成源码。[Bash 命令](../tenon-explore) 仅编排前端、构建和显式运行。--lower 同样经过构建检查。基础 tenon build 仍只接受降级后的程序。

[evidence.ten](../evidence.ten) 将数值和布尔值写入制表符分隔的行。各字段名带 choose、observe 或 require 前缀，末列为所有 require 的合取。无解时所有末列均为 false，执行成功。编译或运行失败时命令不会发布部分行。对商家 10、平台 0 的组合，总额守恒为真，最低分成为假。

这是指定有限域上的运行证据。调用方仍须提供领域边界、代表性输入、业务函数和契约。前端拒绝表达式中直接使用 I/O，尚未证明间接调用无副作用。导入代码需确定、终止且不写输出。命令执行本机代码，无沙箱。当前没有自动改写原业务源码、推导用户偏好或生成不限输入的正确性证明。

## 验收

[原始证据](rows.tsv)由四个程序分别构建一次并运行。[独立核对](check.py)只在执行后读取[前一阶段记录](../judgment/domains.jsonl)，比较全部通过行的观测向量及重复次数。业务执行不读取 Python 规则、答案或逐候选编辑列表。

| 程序 | 全部组合 | 通过 | 拒绝 |
|---|---:|---:|---:|
| [会员运费](shipping.decision) | 10 | 5 | 5 |
| [单环节限额](limits.decision) | 16 | 4 | 12 |
| [跨模块分成](split.decision) | 56 | 6 | 50 |
| [试用期额度](trial.decision) | 12 | 6 | 6 |
| 合计 | 94 | 21 | 73 |

21 个通过行为与历史记录完全一致。这里重写了业务函数的参数接口，复用已知场景，未做盲测。旧版枚举源码编辑，含编译失败项，新版枚举参数积，拒绝比例不可直接比较。旧版均分策略仅使用新观测向量，模拟逐个目标回答共 52 次，平均 2.48 轮，与上轮一致。本轮未新增模型调用，也无 Token 降幅结论。

[本地回归](verification.txt)覆盖类型和名称错误、无解、换序、篡改、256 组合边界等。只将最低分成提高到 4 后，56 行的选择、观测和守恒结果逐字节保持，合格数降至 4。[跨平台复验](platforms.txt)检查各自重建的前端二进制和跨平台降级源码、证据。[macOS 自举](macos.txt)与 [Linux 自举](../linux/ms81.txt)分别检查二、三代产物。发行包摘要见 [SHA256SUMS](SHA256SUMS)。

下一步优先验证现有业务函数能否直接绑定决策参数，并让编译器检查观测调用的副作用。这样可进一步减少手工参数化和测试输入，同时保留明确的授权边界。
