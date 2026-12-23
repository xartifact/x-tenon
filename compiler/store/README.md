# M6.1 · 按内容保存一份构建产物与离线锁文件

PROD-034 · US-652 · MS-046 · TASK-1969 · [路线图](../../ROADMAP.md) · [编译器](../README.md)

`tenon store build --store DIR FILE... --entry MODULE.FUNCTION --out OUT` 复用 `tenon build` 的检查、lowering 与原生链接流程：先构建临时可执行文件，再按产物字节的完整 SHA-256 把对象放入 `DIR/objects/sha256/<hex>`。`OUT` 是指向该对象的硬链接，不复制内容。

```bash
cargo build --offline --locked --manifest-path compiler/Cargo.toml
compiler/target/debug/tenon store build --store /tmp/tenon-store compiler/baseline/demo.ten --entry demo.start --out /tmp/tenon-out-a
compiler/target/debug/tenon store build --store /tmp/tenon-store compiler/baseline/demo.ten --entry demo.start --out /tmp/tenon-out-b
ls -li /tmp/tenon-out-a /tmp/tenon-out-b
cargo test --offline --locked --manifest-path compiler/Cargo.toml --test store
```

## 输出与行为

- 标准输出 JSON 含 `status`、`snapshot`、`object`、`out`：`snapshot` 与同参数 `tenon check` 相同，`object` 是产物字节的完整 64 位十六进制 SHA-256，`out` 是传入的输出路径。
- 对象正式路径为 `DIR/objects/sha256/<hex>`。临时目录位于 `DIR/objects/sha256` 下，目标不存在时以原子改名发布；目标已存在时删除临时文件并保留原对象。并发发布不覆盖已有对象：目标已存在时丢弃临时文件，再硬链接到已有对象，同一内容只留下同一个对象文件。
- 同一内容两次构建到两个不同的 `OUT`：两个输出与对象 inode 相同，`DIR/objects/sha256` 下只有一个文件。运行任一输出，`demo.start` 返回 42；常量从 `40` 改为 `39` 后再次构建得到不同对象，两个对象都保留，新输出退出码 41。
- `OUT` 已存在时退出码 3，不覆盖，不新增对象。
- `tenon build FILE... --entry MODULE.FUNCTION -o OUTPUT` 保持原有行为，不创建 `objects` 目录。
- 检查失败沿用 `tenon check` 的退出码与 `snapshot`；lowering 或构建失败退出码 4。

## 锁文件

`tenon store lock --store DIR --lock LOCK FILE... --entry MODULE.FUNCTION --out OUT` 先完成一次 `store build`，再把 JSON 原子写入 `LOCK`。`LOCK` 已存在时退出码 3，不覆盖，也不新增对象，也不发布 `OUT`。锁的字段：

- `snapshot`：与同参数 `tenon check` 逐字相同的合并快照。
- `entry`：入口名 `MODULE.FUNCTION`。
- `object`：对象键，即产物字节的完整 64 位 SHA-256。
- `files`：数组，按调用时顺序列出每个文件的 `path` 及其 `snapshot`（该文件自身的 `sha256:` 快照）。

`tenon store update --store DIR --lock LOCK --out OUT` 比较锁中源文件的当前快照：

- 全部未变：行为与 `rebuild` 相同，把已存对象硬链接到 `OUT`，不调用 clang，不新增对象，不改写锁。
- 至少一个源文件改变：执行一次完整 `store build`，写出新的硬链接，并把锁改写成新快照、新对象键与逐文件快照；旧对象保留在对象库中，本片不回收旧对象。
- 一次函数常量修改后，增量 `update` 与空对象库上的全量 `store build` 得到相同的对象键、`check` 快照和运行退出码。
- 源文件不再变化时再次 `update`，对象数不增加，JSON 中 `updated` 为 `false`。
- `OUT` 已存在：退出码 3，不改锁，不新增对象。

```bash
compiler/target/debug/tenon store update --store /tmp/tenon-store --lock /tmp/tenon.lock --out /tmp/tenon-out-b
```

`tenon store rebuild --store DIR --lock LOCK --out OUT` 不调用 clang、不访问网络、不重新运行代码生成（空 `PATH` 下仍成功）：

- 重新计算锁中每个文件的快照；任一文件缺失或快照不同：退出码 1，`status` 为 `stale_lock`，不创建 `OUT`，不新增对象。
- 文件快照一致但对象文件不存在：退出码 1，`status` 为 `missing_object`，不创建 `OUT`。
- 快照和对象齐全：把对象硬链接到 `OUT`，成功 JSON 含 `status`、`snapshot`、`object`、`out`。
- `OUT` 已存在：退出码 3，不覆盖。

```bash
compiler/target/debug/tenon store lock --store /tmp/tenon-store --lock /tmp/tenon.lock compiler/baseline/demo.ten --entry demo.start --out /tmp/tenon-out-a
env -i PATH= compiler/target/debug/tenon store rebuild --store /tmp/tenon-store --lock /tmp/tenon.lock --out /tmp/tenon-out-b
ls -li /tmp/tenon-out-a /tmp/tenon-out-b /tmp/tenon-store/objects/sha256/*
```

第一条退出码 0；第二条在空 `PATH` 下退出码 0，两个输出与对象 inode 相同，运行退出码 42。把 `val base = 40` 改成 `39` 后重建退出码 1、`status` 为 `stale_lock`；删除对象后重建退出码 1、`status` 为 `missing_object`。

## 回收无引用对象

`tenon store gc --store DIR --lock LOCK` 只以锁里的 `object` 为引用根，工作树中的输出硬链接不是根；仍被 `LOCK` 指向的对象以及 `DIR/objects/sha256` 下的目录（包括正在写入的 `.tenon-store-*` 临时目录）一律保留。

- 锁无法解析，或锁指向的对象不存在：退出码 1，`status` 为 `missing_object`，不删除任何文件。
- 否则删除 `DIR/objects/sha256` 下名字为 64 位十六进制、且不等于锁对象的普通文件；非十六进制名字、符号链接与目录都不触碰。
- 成功时 JSON 含 `status`、`object`、`removed`（被删除的对象键数组）。
- 回收后对象库只剩锁指向的对象，空 `PATH` 的 `tenon store rebuild` 仍得到同一对象键与同一退出码。

```bash
compiler/target/debug/tenon store gc --store /tmp/tenon-store --lock /tmp/tenon.lock
env -i PATH= compiler/target/debug/tenon store rebuild --store /tmp/tenon-store --lock /tmp/tenon.lock --out /tmp/tenon-out-c
ls /tmp/tenon-store/objects/sha256
```

回收前后对象列表示例（两次不同常量的构建，锁指向新对象）：

| 阶段 | `objects/sha256` 下的对象键 |
|---|---|
| 回收前 | `799b081662e80604990cef8f996ddff268981205de767aa9ccd6f43c72b447db`（锁对象，保留）、`2d092806293d31896cd9228da900159f33464efde63c38381d4ce35df56c3878`（旧对象，待删） |
| 回收后 | `799b081662e80604990cef8f996ddff268981205de767aa9ccd6f43c72b447db`（锁对象） |

`removed` 仅列出本次删除的旧对象键。并发 `rebuild` 期间回收不会删除锁对象，最后一次重建的退出码与回收前一致。

## 四工作树与并发

`tenon store fanout --store DIR --lock LOCK --out A --out B --out C --out D` 要求正好四个互不相同的输出：

- 先按 `rebuild` 的规则核对锁和对象；锁过期或对象缺失时，四个输出都不创建。
- 任一输出已存在：退出码 3，四个输出保持原样，不新增对象。
- 四个都可用：依次硬链接。中途失败时删除本次已经创建的链接，保留对象库里的原对象，退出码非 0。
- 成功时四个输出与对象是同一 inode，JSON 含 `status`、`snapshot`、`object` 和 `outs`（四个输出路径）。

独立进程不受这一批的回滚约束：四个进程同时对同一存储执行 `tenon store build`，输出路径各不相同，结束后对象数为 1，四条输出都链到它且运行退出码 42；其中一条输出事先存在时，只有该进程退出码 3 失败，另外三条仍发布，对象数仍为 1。本片不包含增量对比或垃圾回收。

## 复跑与限制

在 x-tenon 根目录执行。测试 [`tests/store.rs`](../tests/store.rs) 覆盖同内容共享对象与硬链接、修改常量得到新对象、`OUT` 已存在拒绝、不创建存储目录的普通 `tenon build`，以及锁写入、空 `PATH` 重建、过期锁、缺对象、既有锁与既有输出拒绝覆盖、四个输出的 `fanout`、中途失败回滚、四个进程并发 `store build` 及其中一个因既有输出单独失败、两文件 `store update` 与空对象库全量 `store build` 的对象键/快照/退出码一致且连续 `update` 不增对象、`OUT` 已存在拒绝，以及 `store gc` 删除旧对象后空 `PATH` 重建一致、保留 `.tenon-store-*` 临时目录、锁对象缺失退出码 1 且不删其他对象、并发重建与回收后锁对象仍在且退出码不变。

原生构建只在 Darwin arm64 上运行；其他平台跳过测试并说明。本片不包含增量对比；不读取网络。
