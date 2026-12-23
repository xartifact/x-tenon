# Tenon 语言规范 · v0.1-draft.3

2026-12-20 · Phase 2G · 评审草案 · [核心文法](grammar.ebnf) · [前端覆盖](architecture/types/frontend.md)

本版规定同步、静态绑定的语言核心。条款中的“必须”“禁止”和“允许”分别表示必要条件、非法程序和合法选择。未规定的行为不能作为可移植契约。文中以 S01 至 S12 标识条款，修订时保留编号。条款优先于示例和原型行为。草案尚未冻结，单个原型只实现其中一部分。

## S01 源文件和名称

源文件使用 UTF-8。空白分隔词元，双斜线注释延续到行尾。字符串内的空白和双斜线保留。核心标识符区分大小写，以 ASCII 字母开头，后续可含字母、数字或下划线。模块、函数、变量和字段以小写开头。类型、协议及用户定义的枚举成员以大写开头。语句无需分号，以语法结构结束。核心不使用隐式尾表达式返回。

每个文件先写 `module name`，随后是 `import lib`、可选的 `use lib.method` 和声明。每个输入模块名唯一。普通跨模块调用写作 `lib.f(args)`。跨模块引用要求导入且目标公开。导入的公开类型及其构造器使用唯一的类型短名。若 lib 导出 Point，写 `Point(2, 3)`。本版不接受 `lib.Point(2, 3)`，模块前缀仅用于普通函数调用。模块私有函数省略 pub。重复定义、不可见或歧义引用必须拒绝。局部绑定不能重复声明。

## S02 值、数据与函数

- `val x = expr` 创建不可重新赋值的局部绑定，`var x = expr` 创建可变绑定。绑定不改变值的所有权类别。非法拼写包括 let 和 Rust 式引用前缀。
- Bool 的值为 true 和 false。U64 的范围是 0 至 18446744073709551615。十进制字面量越界必须拒绝。加减按从左到右结合，溢出或下溢不得静默环绕。Unit 表示没有返回数据。Bool 与 U64 按值传递。
- `pub struct Point { x: U64, y: U64 }` 按声明顺序构造为 `Point(2, 3)`。字段读取写作 `p.x`。修改字段需要可写位置。结构体不自动获得深复制、共享身份或析构权限。
- `pub enum Status { Hit(value: U64), Empty }` 声明闭合变体集合。构造写作 `Status.Hit(7)` 或 `Status.Empty`。不同枚举中的同名变体有不同身份。
- `pub fn f(x: read Point, n: U64) -> U64 { return x.x + n }` 按位置传参。省略返回类型表示 Unit。其他函数的所有可达出口必须交付声明类型的值或终止。返回表达式先完成求值，再清理退出作用域。
- String 和 Bytes 表示拥有的文本和字节。核心字符串字面量用双引号包围，示例限单行无转义内容。只接受有明确目标类型的字面量解释。字节实验将作为缓冲区绑定的字面量按 UTF-8 编码，资源实验在已有 String 目标时将其绑定为 String。没有目标使用的字符串字面量没有默认类型，两侧都拒绝：原生检查的诊断码是 profile，消息是 literal requires byte context；参考检查的诊断码是 profile，消息是 literal requires a target type。

## S03 访问权限与调用顺序

| 形参 | 调用点 | 调用后的源位置 |
| --- | --- | --- |
| `x: read T` | `f(x)` 或 `f(read x)` | 保有原权限，受仍活跃的返回借用限制 |
| `x: edit T` | `f(edit x)` | 独占访问结束后可继续用 |
| `x: take T` | `f(take x)` | 所有权移交，旧位置失效 |

非复制资源与记录形参必须声明模式。只有已绑定目标要求 read 时允许省略调用前缀。禁止推断 edit、take、克隆或自动分配。val 拥有者允许移交，借入的参数不能移交。edit 需要可变位置。对同一重叠位置允许多个共享读，独占访问排斥其他活跃访问。

先求接收者，再按源码顺序求其余实参，每个表达式恰好一次。前一实参的借用持续至调用完成，包括后续实参求值。若 `merge` 需要共享源和独占目标，则 `merge(x, edit x)` 必须拒绝。临时拥有值可在当前调用内借出，或通过 `take factory()` 移交。修改临时值前须绑定 var。

## S04 静态方法与协议

首参名为 self 的非泛型函数可作为方法。点调用把接收者置于第一个实参位置。写法为 `c.size()`、`edit c.bump(2)`、`take s.finish()`。跨模块点调用需另写 `use lib.bump` 等激活声明。use 不改变可见性。

按静态类型、名称、作用域及协议约束确定唯一目标，再检查权限。不能按访问模式或预期返回类型挑选重载。歧义时使用限定的普通函数调用。链中每一步重新绑定。前缀只作用于标记的位置。按值返回的临时记录可继续调用只读方法。

`pub trait Indexed { index: U64 }` 声明只读要求，`impl Indexed for Counter { index = n }` 将要求映射到该记录的 U64 字段。泛型 `fn position<T: Indexed>(x: read T) -> U64 { return x.index() }` 只能使用约束保证的要求。新代码使用 trait。Error 是可选的诊断协议，不构成错误继承树。

### 示例 A · 权限与静态分派

```tenon
module meter
pub struct Counter { n: U64 }
fn bump(self: edit Counter, step: U64) { self.n = self.n + step }
fn size(self: read Counter) -> U64 { return self.n }
fn sum(a: read Counter, b: read Counter) -> U64 { return a.n + b.n }
fn main() -> U64 {
    var c = Counter(3)
    edit c.bump(2)
    return sum(c, c) + c.size()
}
```

预期返回 15。把 var 改为 val 后，修改调用必须被拒绝。

## S05 生命周期与清理

一个根是被借用的原始拥有者或输入位置。视图不拥有底层存储。子视图继承其来源。读取独立标量后，标量不携带借用。借用持续到当前可达路径上最后一次使用，包括子视图的使用。读视图存活时不得修改或移交冲突根。不得把局部或临时拥有者的视图返回给调用者。

合流后使用的位置必须在每条到达路径都有效。循环须检查回边和零次执行的路径。提前退出路径不再进入合流。已证明不相交的静态字节区间允许独立编辑，无法证明时保守拒绝。独占切片的源码接口仍待定。

每个资源恰有一个清理责任方。显式移交使原绑定不再负责清理。求值中已移交但尚未进入被调函数的实参由临时槽持有。后续实参提前传播失败时，先逆序清理待交付的资源，再按逆序清理各退出作用域中仍拥有的资源。不得重复释放。借用记录及其投影无需调用 release。

## S06 视图、切片及来源

`slice(data, lo, hi)` 按当前视图的字节半开区间建立共享视图，要求 `0 <= lo <= hi <= len(data)`。允许末尾空切片。`byte(data, i)` 要求 i 小于长度，返回 U64。禁止越界访问、静默截断或偏移环绕。切片共享原字节存储，不承诺描述符大小或分配次数。`release(take data)` 是实验中的显式消费操作。边界失败的正式库接口待定。

直接借用返回值使用 `-> view Bytes`。唯一候选输入可以省略来源。公开多来源写 `-> view Bytes from a | b`，竖线表示可能来源的并集。私有无环函数可以从实现推导。所有实际来源必须包含在声明中。调用方按形参位置将声明来源代换成实参的根，合并重复项。即使实现只用其中一个，调用方仍保护全部声明来源。

## S07 借用记录

`pub view struct Pair { head: Bytes, tail: Bytes }` 声明只读借用字段，构造顺序与声明一致。直接返回写 `-> Pair from (head: x, tail: y)`。记录声明的 view 决定借用属性，签名解析后必须能查到该声明。旧写法 `-> view Pair` 仅供迁移。Bytes 本身能拥有存储，返回借用仍须显式写 `-> view Bytes`。公开多输入契约须逐字段给出全部可能来源。同类型转发的 `from p` 代表所有同名字段分别来自 p 的对应字段，不能用于交换字段。单个字段可写 `-> view Bytes from p.tail`。

读取 `p.tail` 或具名解构 `val { tail } = p` 只借用选中的字段。其余字段失效不影响独立的活跃字段。作为完整实参传给 `p: read Pair` 或整体返回时所有字段都必须仍有效。禁止对部分失效记录做整值访问。不得借此形成自引用、转移底层资源或逃逸到未经验证的存储。

## S08 正常缺失与业务错误

`T?` 表示一层可选值，构造为 `some(value)` 或 `none`。本版对借用记录接受等价的 `Option<Pair>`，首选 `Pair?`。有值的空区间仍是 some。对具名可选记录，`p?.tail` 只在有值时读取字段。表达式 `left ?: right` 先求左侧一次，仅在缺失时求右侧。若结果是视图，合流后保护两侧可能来源。

`Result<T, E>` 明确公开可恢复错误 E，构造为 `ok(value)` 或 `err(error)`。`Result<Pair?, Issue>` 区分有值、缺失和失败。包装后的 from 只描述成功且有值的借用字段，外层不加 view。若返回类型声明已标为借用记录，可以直接写 `ok(some(make(x, y)))`，检查器须将 make 的逐字段来源代入外层契约。后缀 `?` 解开成功值或向最近匹配的恢复边界或兼容函数出口传播错误，跳过尚未执行的语句。不能用 `?:` 吞掉错误。核心示例先绑定传播结果，再做安全投影，避免紧邻的问号产生歧义。

`try { f()? } catch (e: Issue) { 0 }` 只恢复显式传播的匹配错误。未被传播的普通 Result 不自动触发 catch。panic 表示终止，不能由业务 catch 恢复。具体错误枚举无需实现 Error。额外的错误组合、显式映射和诊断载荷属于[实验扩展](architecture/error-composition.md)，不默认进行转换或分配原因链。

### 示例 B · 借用成功值与失败出口

```tenon
module packet
pub view struct Pair { head: Bytes, tail: Bytes }
pub enum Issue { Bad }
pub fn find(x: read Bytes, y: read Bytes, absent: Bool, broken: Bool) -> Result<Pair?, Issue> from (head: x, tail: y) {
    if broken { return err(Issue.Bad) }
    if absent { return ok(none) }
    return ok(some(Pair(slice(x, 0, 1), slice(y, 1, 3))))
}
```

```tenon
module app
import packet
pub fn run(absent: Bool, broken: Bool) -> Result<U64, Issue> {
    val x = "hi"
    val y = "abcd"
    val backup = "Z"
    val p = packet.find(x, y, absent, broken)?
    release(take x)
    val selected = p?.tail ?: backup
    val n = byte(selected, 0)
    return ok(n)
}
```

命中返回 ok(98)，缺失返回 ok(90)，失败返回 err(Issue.Bad)。若把 x 的释放改为释放 y，后续读取将不安全。

## S09 判空与模式匹配

判空事实只绑定到同一次稳定求值。对不可变局部 p，`if p == none { return 0 }` 之后可以直接访问 p 的字段。`if p != none` 的真分支同理。若缺失分支也能到达读取，必须拒绝。重新执行函数、可变位置或失效的借用不能继承该证明。存在性不能恢复已经失去的所有权。收窄后可以按 S07 具名解构。新绑定沿用字段的借用，其最后使用仍约束原拥有者。

闭合类型的 match 必须逐一覆盖变体，禁止遗漏、重复、错误载荷和通配符。Optional 使用 `some(q)` 与 `none`，Result 使用 `ok(item)` 与 `err(e)`。例如 `match r { ok(item) => { return 1 } err(e) => { return 0 } }`。可在块内继续匹配 item。绑定仅在本分支有效。解构借用不转移拥有者。表达式各臂须产生相同类型，只执行选中臂。

### 示例 C · 枚举表达式

```tenon
module app
pub enum Packet { Count(n: U64), End }
pub fn run(packet: Packet) -> U64 {
    val size = match packet { Count(k) => k End => 0 }
    return size
}
```

## S10 语法边界

[核心 EBNF](grammar.ebnf) 的起点为 file。逗号连接，竖线选择，方括号可选，花括号重复，双引号包围终结符，问号包围词法类别。类型与权限约束仍按 S01 至 S09 检查。每个文件一个模块，导入先于扩展激活，声明顺序不决定借用属性。语句块可为空，非 Unit 的可达出口仍需返回。

源文件词法采用最长匹配。标识符后可跟 ASCII 字母、数字或下划线。小写标识符排除以下完整保留字。

`module import use pub fn val var let if else while return match read edit take try catch panic true false some none ok err struct enum trait impl for from view`

类型位置的问号构造一层可选类型。表达式内连续的 `?.` 和 `?:` 各是单一操作符，单独的后缀问号用于传播。调用、访问和后缀先于加减，加减先于比较或回退。比较不可串联，回退右结合。当前核心禁止在同一表达式层级混合比较与回退，须先绑定中间结果。match 表达式仅出现在 val 初始化位置。模式只绑定单层载荷，更多层次用嵌套语句。while 的循环体受 S05 约束。

## S11 接口演进与诊断

可见声明、字段布局、参数和接收者模式、返回种类、每个字段的来源、枚举成员与载荷、协议要求以及扩展绑定均参与兼容性检查。来源扩大、read 改成 take 或新增闭合变体时，必须重验受影响的调用点。只比较名称、返回类型或所有字段的来源并集不足以判定兼容。

检查器应报告位置、失败规则、冲突对象及可用的相关位置，例如后续读取或缺失变体。无法验证的程序不得标为已验证。实现不支持的特性与程序违反规则应分别报告。模型答案不构成语言有效性的证据。

## S12 草案范围与变更

本版未承诺原生 ABI、二进制兼容、通用容器中借用的安全性、异步挂起、并发、FFI、异常展开、完整数字体系或通用证明系统。class、protocol 兼容拼写、前缀 try 传播、显式生命周期变量不进入本版核心。错误映射、独占切片和循环的实验结果不能推导出完整源码支持。

规范变更须说明受影响条款、合法与非法示例、下游重验范围及原型差距。修订草案时保留旧版测试输入。按[版本策略](EVOLUTION.md)，1.0.0 之前不冻结任何功能或特性。0.2.0 的目标是编译器自举。每次[迭代评审](architecture/types/spec-review.md)都可以据证据修改或移除现有设计。
