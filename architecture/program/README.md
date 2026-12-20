# Tenon 阶段二 C · 跨模块程序的静态检查

PROD-034 · US-612 · TASK-1825 / TASK-1826 · 2026-12-16

[调用方](examples/app.tenon) · [查询实现](examples/catalog.tenon) · [所有权样例](examples/ownership.tenon) · [反例](tests.ts)

**建议试用单层 `try` 和穷尽式 `match`。** 查询返回 `Result<User?, LookupError>`。调用者可以把权限错误交给上层处理，同时决定遇到空记录是否继续计数。若直接把两类情况压成一个空值，调用者可能把查询失败报告为零条记录。

```tenon
val found = try catalog.lookup(id)
match found {
    some(user) => { if user.id == id { hits = hits + 1 } }
    none => {}
}
```

这里每轮只查询一次。删掉 `try` 后，检查器要求先覆盖 `ok` 和 `err`。删掉 `none` 后，检查器要求补齐缺失分支。两处均报告 `coverage` 和期望的模式。另一条路径见 catalog.normalize，函数返回 Optional 时允许从 Optional 提前返回缺失。禁止从 Optional 自动跳到 Result，也不隐式转换两个不同的错误枚举。

## 离线复核

从本目录运行，只需 Bash、Bun 和系统命令。

```bash
bun check.ts examples/app.tenon examples/catalog.tenon
bun check.ts examples/ownership.tenon
bash verify.sh
```

第一条命令输出各函数的静态路径。count 有五条，分别对应循环零次、失败、缺失、命中且编号一致、命中但编号不一致。检查器不内联调用，不能判定哪些路径实际可达。按样例逻辑推算，1 至 101 中只有 2 至 99 计入，预期结果为 98。[阶段二 D 的参考解释器](execution.md)已验证该数值。

第二条命令展示转移和清理。将 ownership 第 9 行改为 `inspect(read buffer, edit buffer)`，第二个实参会报 `conflict`。将第 12 行改为 `consume(take label)` 会报 `ended`。错误包含文件、行、列和操作。第三条命令检查正反例，再复核阶段二 A 的案例与矩阵以及阶段二 B 的完整回归。

## 实验边界

- [解析器](parse.ts)沿用[阶段二 B](../syntax/README.md)的 typed 签名。每个文件一个 module，import 直接依赖，跨模块函数须带模块名和 pub 声明。公开类型按短名称导入，整个输入禁止同名类型。暂不支持私有类型和传递导入。
- [检查器](check.ts)把每个签名及可见类型交给 2B 校验。仅支持 U64、Bool、U64 字段的记录、无载荷枚举、单层 Optional 和以枚举为错误的 Result。记录按字段顺序构造。单个 `T: Copy` 从实参推断，具体实例限 U64 和 Bool。String 仅供局部资源及 read、edit、take 参数实验。没有接入 2B 的返回视图。
- `val` 不可重新赋值，`var` 可赋值，String 暂不支持整体重赋值。分支局部名称不能逃逸或遮蔽外层名称。非 Unit 函数所有路径须显式返回。条件限 Bool，算术及比较限 U64。静态检查字面量范围，参考解释器在溢出时报告诊断。
- 源码的 `val` 对应阶段二 A 测试中间表示的 `let`。旧源码声明会提示改用 `val`。每条路径发给[阶段二 A](../core/README.md)检查。调用期间所有引用实参同时有效，调用后结束。移动到形参用临时槽模拟。drops 表示模型内每个资源在路径结束前恰好清理一次，不能据此推断跨函数析构时刻、堆分配次数或实际运行成本。
- 每函数最多 64 条路径。while 静态展开零次和一次。阶段二 D 已加入回边检查，允许消费每轮新建的资源。尚未证明终止性或完整内存安全。

语法和 ADR-041 均未冻结。下一轮应将 `try` 与显式两层 match 放在相同查询变更任务下，比较错误传播、遗漏缺失分支和修复次数。若没有可复现收益，保留显式 match 即可。
