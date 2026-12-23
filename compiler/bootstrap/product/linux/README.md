# Linux x86_64 自举 · TASK-2077

在 Apple Silicon 主机上使用 Docker linux/amd64 仿真。容器运行 Debian 12 amd64 用户空间与该平台的 Clang 14，readelf 检查 ELF64 和机器类型。此记录验证目标平台功能，不能作为原生 x86 机器性能成绩。

先构建工具镜像，再用禁网、没有 Rust/Cargo/Bun 的新容器执行。输入只有 11 份 Tenon、上一阶段生成的 C、宿主驱动、摘要和脚本。镜像固定 Debian 根文件系统，apt 安装时的包版本见 [报告](report.txt)。命令从 compiler 目录执行，最后一个参数必须是新目录。

```bash
DOCKER_BUILDKIT=0 docker build --platform linux/amd64 -t tenon-bootstrap:linux-amd64-2077 bootstrap/product/linux
bash bootstrap/product/linux/run.sh target/repeat75/third/compiler.c target/verify-linux
```

如已安装 buildx，也可用 docker buildx build --load 构建同名镜像。compiler.c 可取自同版离线包。镜像安装依赖需要网络，后续复验不需要。run.sh 只删除自己启动的临时容器和工作目录，保留宿主输出与工具镜像。

[验收脚本](inside.sh)用 Clang 编译启动 C，再让 Linux 编译器从相同源码包构建二代和三代。逐字节比较生成 C、ELF、词元、类型记录、诊断、资源事件及单独链接的 CLI。使用带驱动的第三代 CLI 作为起点重复整条流程。最后验证独立发行目录下的 CLI 能生成词法器。跨平台只比较[可移植结果](portable.sha256)，不要求不同指令集的二进制相同。诊断文件包含主位置和关联位置。
