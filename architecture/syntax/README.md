# Tenon 阶段二 B · 类型、函数接口与候选语法

PROD-034 · US-611 · TASK-1823 / TASK-1824 · 2026-12-16

**下一轮默认试用 `fn rename(user: edit User, name: take String)`。** 函数保留声明标记 fn，参数沿用字段的“名称在前”结构，访问模式紧邻类型。调用时把模式放在值前，写作 `rename(edit account, take new_name)`。这是可撤回的设计选择。没有冻结 v0.1，也没有修改 ADR-041 的状态。

[完整样例](examples/typed.tenon) · [语法与检查范围](grammar.md) · [生成和修复对照](comparison.md) · [阶段二 A 值语义](../core/README.md)

## 第一份可以检查的 Tenon 源文件

```tenon
struct User {
    id: U64,
    name: String
}

enum LookupError {
    PermissionDenied,
    Unavailable
}

opaque Database

fn lookup(db: read Database, id: U64) -> Result<User?, LookupError>
fn find_user(db: read Database, id: U64) -> Result<User?, LookupError> { lookup(read db, id) }

fn user_id(user: read User) -> U64 { user.id }
fn user_name(user: read User) -> view String from user { user.name }
fn rename(user: edit User, name: take String) { user.name = name }

fn choose(a: read Bytes, b: read Bytes) -> view Bytes from a | b
fn checksum(bytes: read Bytes) -> U64
fn enqueue(bytes: take Bytes)
fn identity<T: Copy>(x: T) -> T { x }
```

- **查找有三类结果。** 成功且有用户、成功但缺失、查询失败。空姓名属于第一类。Result 的成功载荷是 User?，错误是 LookupError。改成 Result<User, LookupError> 会删掉成功但缺失的可能，检查器会指出转发接口不匹配。
- **读取不等于取得所有权。** user_id 可以按值返回标量。user_name 只能返回受 user 约束的只读视图。若接口希望独立持有姓名，必须另行声明取得所有权的方式，不能从 read 参数中隐式搬走 String。
- **调用者可以看见资源转移。** rename 独占修改 user，消费传入的 name。旧字段值应在替换时清理。当前只检查访问模式和赋值类型，尚未生成析构代码。
- **视图来源是公开接口。** choose 的结果可能来自任一输入。在最后一次使用前，调用者须保留所有可能来源。收窄来源要有实现依据，扩大来源则要重查转发层，即使它一字未改。
- **泛型仅验证最小约束。** identity 的 T 满足 Copy 才允许按值读取。暂未设计通用 trait、实例选择和泛型调用推导。

## 为什么试用这一版

| 写法 | 生成通过 | 纠正预置错误通过 | 12 个参考签名 Token |
|---|---:|---:|---:|
| [前置模式](examples/prefix.tenon) `fn length(read bytes: Bytes)` | 7/12 | 9/12 | 159 |
| [名称在前](examples/typed.tenon) `fn length(bytes: read Bytes)` | 8/12 | 8/12 | 158 |
| [省略 fn](examples/bare.tenon) `length(bytes: read Bytes)` | 8/12 | 7/12 | 147 |

前两种都通过 16/24。选名称在前是为了让结构体和参数列表有一致的前缀，便于审查字段与签名对照。保留 fn 让声明起点可直接识别，便于未来给不完整文件划分错误恢复范围。人类评审时间与恢复性能均未测量。省略 fn 在本组签名上节省 11 个 Token，仍保留为候选。三种写法分别解析，不允许在同一个文件中自由混用。

## 在本地试用

从本目录执行，只需要 Bun。最后一条命令可将第二个路径换成编辑后的副本。

```bash
bun check.ts typed examples/typed.tenon
bun check.ts typed examples/typed.tenon examples/typed.tenon
bash verify.sh
```

第一条命令打印[接口、依赖与未验证声明](evidence/interface.json)。第二条对比快照。完整验证包括三种源文件、每种 25 个负例、五组变更和已保存的模型回答。它不需要模型服务或网络。

**边界**。当前是声明与单表达式函数体的实验性前端。lookup、choose、checksum 和 enqueue 只有签名，列入 unverified。实验没有执行 Tenon 程序，未生成机器码，尚未把语法树接入阶段二 A 的完整路径实验。下一阶段应先用真实分支消费 Result<User?, LookupError>，验证成功、缺失、失败在转发时不会混淆。
