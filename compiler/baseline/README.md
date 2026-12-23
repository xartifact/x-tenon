# M1.1 · 编译器宿主、目标工具与标量基线

US-647 · TASK-1936 · [ADR-059 proposed](host-adr.json) · [开发计划](../../ROADMAP.md)

建议先用 Rust 实现独立检查器。TypeScript 能直接复用参考前端，开发速度有优势，但通过 Bun 独立分发需携带运行时。保留 Bun 作为对照，M1.5 重新测量正式检查器的启动、完整构建、增量构建、产物与 Cargo 目录占用。若独立分发收益消失或维护两份语义的差分成本过高，重新评审。

## 宿主实验

[探针](probe.ts)分别启动进程，读取同一份[源码](demo.ten)，验证 UTF-8 并报告字节数。[原始数据](host.json)保留首次执行和后续 20 次耗时，单位毫秒。构建各一次，未清空系统缓存，文件大小为逻辑字节。

| 方式 | 单次构建 | 独立文件字节 | 首次启动 | 后续中位数 | P95 |
|---|---:|---:|---:|---:|---:|
| Rust 1.100.0 优化并去符号 | 378 | 360,192 | 776.175 | 2.847 | 5.137 |
| Bun 1.4.5 直接执行 | 无 | 依赖已安装的 Bun | 11.432 | 5.281 | 6.274 |
| Bun 独立打包 | 171 | 89,160,066 | 803.478 | 5.211 | 8.704 |

首次运行两个新二进制都较慢，成因未隔离。这些数值仅代表最小文件读取程序，不能推断完整编译器速度。Rust 探针直接使用 rustc，未测 Cargo 缓存。

Apple clang 21.0.0、macOS SDK 27.3、arm64-apple-darwin27.2.0。默认 SDK 查询指向缺失路径，显式选用 macosx。手写 LLVM IR 经过对象生成和链接，运行返回 42。Rust 内置 LLVM 23.1.5 与 clang 版本不同，后续应以消费 IR 的工具验证。此步骤没有编译 Tenon 源码。

## 差分契约

[14 个样例](cases.jsonl)中当前 8 个通过静态检查，含两个必须在执行期报告 overflow 的表达式。6 个拒绝样例覆盖数值越界、未知名、重复绑定、类型和语法错误。最后一个 var 样例在 M1 报告 unsupported，[US-661](../loops/README.md) 后检查通过且原生返回 1。期望由[测试代码](compare.ts)独立指定，不能直接从参考结果更新。

在项目根目录运行。第一行离线回放，第二行在 macOS 上重新测量，临时产物退出时清理。

```bash
bun compiler/baseline/compare.ts | diff -u compiler/baseline/cases.jsonl -
bun compiler/baseline/probe.ts
```

M1.5 已完成[检查器验收](../README.md)。使用 `bun compiler/baseline/compare.ts /path/to/tenon`。该模式清空子进程 PATH，比较 check 的退出码、状态、错误分类及两个关键位置。M1.1 只运行了参考端。M2 才能对比原生运行结果。
