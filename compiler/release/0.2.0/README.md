# Tenon 0.2.0 独立工具链

[变更及升级说明](../../../CHANGELOG.md) · [SHA-256 清单](SHA256SUMS) · [命令手册](../../bootstrap/product/README.md)

| 平台 | 发行包 | 字节 |
|---|---|---:|
| macOS arm64 | [tenon-0.2.0-cli-macos-arm64.tar.gz](tenon-0.2.0-cli-macos-arm64.tar.gz) | 505,031 |
| Linux x86_64 | [tenon-0.2.0-cli-linux-x86_64.tar.gz](tenon-0.2.0-cli-linux-x86_64.tar.gz) | 485,080 |

### 校验和首次构建

在空目录中放入所选压缩包及 SHA256SUMS，按宿主选择包。解压后在包内构建第一个程序。构建要求对应平台的 Clang、SDK 和链接器。

```bash
set -eo pipefail
case "$(uname -sm)" in
  'Darwin arm64') pkg=tenon-0.2.0-cli-macos-arm64.tar.gz ;;
  'Linux x86_64') pkg=tenon-0.2.0-cli-linux-x86_64.tar.gz ;;
  *) echo 'Unsupported host' >&2; exit 1 ;;
esac
awk -v f="$pkg" '$2==f {print; found=1} END {exit !found}' SHA256SUMS | shasum -a 256 -c -
tar -xzf "$pkg"
cd tenon-cli
shasum -a 256 -c SHA256SUMS
./tenon --version
./tenon check examples/main.ten --entry app.start
./tenon build examples/main.ten --entry app.start -o demo
rc=0
./demo || rc=$?
test "$rc" = 42
```

两个包都解压到 `tenon-cli/`，请分别解压。在 Linux 上也可用 `sha256sum -c` 校验。包内包含生成的 C、自举源码、宿主代码和示例。直接使用包内 CLI 不需要 Rust 或 Cargo。

### 复验发布结果

在本版仓库根目录运行下列命令。双平台脚本使用 macOS arm64、Apple Clang 21、Bash、Python 3、Docker 和本地离线镜像 `tenon-bootstrap:linux-amd64-2077`。可通过 `TENON_LINUX_IMAGE` 指定已准备的等效镜像。镜像未随包分发。工具版本和路径会影响二进制或压缩结果，逐字节复验限同等环境。重建目标目录须不存在。

```bash
set -euo pipefail
shasum -a 256 -c compiler/release/0.2.0/sources.sha256
cd compiler
bundle=release/0.2.0
bash release/verify.sh "$bundle"
work=$(mktemp -d)
tar -xzf "$bundle/tenon-0.2.0-cli-macos-arm64.tar.gz" -C "$work"
bash release/build.sh "$work/tenon-cli/compiler.c" "$work/rebuilt"
cmp "$bundle/SHA256SUMS" "$work/rebuilt/SHA256SUMS"
for pkg in "$bundle"/*.tar.gz; do cmp "$pkg" "$work/rebuilt/$(basename "$pkg")"; done
```

- [迁移清单](sources.sha256)记录原先 92 份源码的内容摘要及新路径，不含之前已使用 `.ten` 的示例。
- [macOS 自举](macos.txt)和 [Linux 自举](linux.txt)均验证二、三代固定点。跨平台比较生成的 C，同平台比较原生二进制。
- [发行包回归](platforms.txt)覆盖版本、示例退出码 42、九种后缀混用、包内重建、跨文件迁移、22 条历史响应及 1,792 行验证输出。
- [回归摘录](regression.txt)来自仓库根目录的 `bash architecture/program/verify.sh` 和 compiler 目录的 `bash verify.sh`。仓库级回归额外需要 Bun、Rust 与本地已缓存的 Cargo 依赖。溢出提示来自预期陷阱测试。
