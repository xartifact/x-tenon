# Tenon 0.2.0 自举实验包

本包提供当前可自编译的 Tenon 子集。含 11 份 Tenon 源码、第三代编译器、生成的 compiler.c 和复验脚本。已在 arm64 macOS 27.2.1、Apple Clang 21.0.0 验证。无需 Rust、Cargo、Bun、网络或旧前端。使用系统 Bash、标准文件工具、shasum、Clang、SDK、链接器及 POSIX C 运行库。请在解压后的目录中运行，输出目录须为新目录。

```bash
shasum -a 256 -c SHA256SUMS
bash bootstrap/emit/selfhost.sh --from ./tenon result
cmp result/second/tenon result/third/tenon
```

也可以从包里的 C 文件启动。C 来自 Tenon 编译器生成，仅用于打破首次构建的循环依赖。重新生成时使用当前目录下的 Tenon 源码。

```bash
/usr/bin/clang -std=c11 -O1 compiler.c -o local
bash bootstrap/emit/selfhost.sh --from ./local via-c
cmp compiler.c via-c/third/compiler.c
```

试编译一个单文件程序。编译器接收源码路径，成功时向标准输出写 C，失败时返回非零状态。入口限定为公开无参 start，返回 U64。

```bash
printf '%s\n' 'module demo pub fn start()->U64 { val b="hello" stdout(b) return 0 }' > demo.ten
./tenon demo.ten > demo.c && /usr/bin/clang -std=c11 -O1 demo.c -o demo && ./demo
```

自编译包使用 TNP1 前缀，后接一系列 U32 小端字节长度和源码。第二个命令行参数指定入口模块，例为 `./tenon result/source.pack emit > rebuilt.c`。词法器可直接执行 `result/third/lexer demo.ten`，输出二进制词元表。类型检查器读取去掉前缀的帧串，`result/third/scalars result/frames` 输出二进制类型记录。单文件上限 65,535 字节，帧串上限 1 MiB。

这份工具用于复核自举。未覆盖完整 SPEC、Rust 版 build/check 命令、完整 JSON 诊断、包管理或多平台发行。已验证 U64、Bool、字节读写、视图、循环、非递归函数与多模块。暂不支持 take、递归、通用泛型、Result 等。不要用它直接运行不受信任的源码。
