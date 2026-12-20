# TASK-1818 复现实验

[结果与解释](README.md) · [主实验 JSONL](evidence/runs.jsonl) · [依赖图 JSONL](evidence/graph.jsonl) · [本地模块校验](evidence/isolation.txt)

Apple M4 Pro，macOS 27.2.1 arm64，Git 2.55.0，Bun 1.4.5，Go 1.26.3，Zulu JDK 21.0.2，Maven 3.9.11，Node.js 26.8.1，pnpm 12.18.0。Maven 来自 [Central 归档](https://repo.maven.apache.org/maven2/org/apache/maven/apache-maven/3.9.11/apache-maven-3.9.11-bin.tar.gz)，核对[SHA-512](evidence/maven.sha512)。Java 插件沿用该 Maven 的默认生命周期版本。四棵 Git 工作树来自同一临时实验提交。工作树目录按 Git 提交创建，自己项目的源码和构建目录不参与。

[setup.sh](setup.sh) 创建实验工作树。[lab.ts](lab.ts) 先构建树一，随后并行构建树二至四，再四路重复、分别改 tag 为 20 至 23、再重复。每批在所有命令结束后逐一执行并校验。Maven 运行 target/classes 加 Commons Lang，Go 运行 app，Node 运行 dist/main.js。语义测试只覆盖标记。Maven 另有两次顺序 install 后独立构建消费者，读取编译进消费者的常量。[isolation.sh](isolation.sh) 在这四个临时副本中创建新的聚合 POM 与 go.work，替换测试源文件，因此仅在专用临时工作树执行一次。

Go 从本机已校验模块下载缓存预取 UUID v1.6.0，复现缺少本地缓存时可用默认代理。Maven 在临时本地仓库提前安装样例，pnpm 在一次性源码副本预热 store。主实验各组离线进行。Node 的 install 与构建分开，默认组不指定链接策略。硬链接与复制组关闭全局虚拟存储并显式选择导入方式。全局组显式打开全局虚拟存储。[graph.ts](graph.ts) 另用独立的已预热 store，在实验树下新建 graph 副本。各策略之间删除自己生成的 node_modules，禁止安装脚本，每轮校验包版本与 TypeScript 解析位置。只测锁定图，没有覆盖原生扩展、安装脚本、冲突的 peer 版本及大规模依赖升级。

复现时在当前目录使用 Bash，安装上述工具并确认版本。脚本需要独立临时目录，目录名同时用于构造新的工作树路径。

```bash
export D=$(mktemp -d /tmp/tenon1811.XXXXXX)
cp -R fixture/lib "$D/seed"
(cd "$D/seed" && mvn -B -Dmaven.repo.local="$D/m2" install)
(cd fixture/go && GOMODCACHE="$D/mod" go mod download github.com/google/uuid)
cp -R fixture/node "$D/ns"
(cd "$D/ns" && pnpm install --store-dir="$D/store" --frozen-lockfile)
cp -R graph "$D/graphseed"
(cd "$D/graphseed" && pnpm install --ignore-scripts --store-dir="$D/graphstore" --frozen-lockfile)
bash setup.sh
bun lab.ts go go-trim maven node node-hardlink node-copy node-global > "$D/runs.jsonl"
bash isolation.sh
bun graph.ts > "$D/graph.jsonl"
```

记录单位为 ms 和 B。第一棵、后三棵、四树并行分别是单次批次墙钟，包含工具启动，不含数据采集和输出校验。Go -x 保留编译与链接命令计数。Maven compiled 匹配单文件编译提示。扫描 st_blocks × 512，先共享后私有，硬链接按设备号与 inode 去重，不跟随符号链接。额外普通文件数只含首次遇到的 inode。未统计用户配置、工具链、Git、源码与系统缓存。数字用于同工具同负载的机制对照，不能跨语言排名。实验结束后仅清理此次临时副本与缓存。
