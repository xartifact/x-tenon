# MS-084 · 常驻验证会话与原生 JSON 证据

US-697 · TASK-2173 至 TASK-2175。0.2 实验入口，1.0 前可调整。延续[普通函数契约](../contracts/README.md)和[反例归并](../compact/README.md)。仍限于单个 U64 输入在 0–255 上的枚举。不会默认开启缓存或后台服务。

## 使用

在 compiler 目录运行，--prepare 需要一个新目录。只运行受信任的程序和快照。

```bash
kit=target/ms84/tenon-cli
src=bootstrap/product/compact/overlap.contract
"$kit/tenon-contract" --json "$src"
"$kit/tenon-contract" --prepare target/order84 "$src"
"$kit/tenon-contract" --repeat target/order84 --json
printf 'run\nrun\nstats\nquit\n' | "$kit/tenon-contract" --session target/order84
```

每次 run 直接返回一行 JSON，与 --json 的结构一致。

```json
{"failed":79,"contracts":{"ceiling":[[12,86]],"nonzero":[[0,2],[255,255]],"fixed":[[0,2],[12,86],[255,255]]}}
```

failed 是所有失败输入去重后的数量。contracts 仅列出失败契约，每项为有序、不相邻的最大闭区间，每对端点均包含在内。首段左端点可作为最小反例。没有失败时精确返回 {"failed":0,"contracts":{}}。完整返回值仍由 --repeat DIR --full 提供。

## 进程边界

- [启动脚本](../tenon-contract)将程序和快照复制到私有目录、核对清单，然后启动一个验证进程。首行含 ready、pid 和 snapshot，后者为降级后源码包的 SHA-256。启动后的磁盘变化不进入当前会话。修改源码后请准备新目录并重开。校验检测意外变化，无法认证程序来源。旧快照仍支持 --repeat，启动会话需要新版 --prepare。
- [原生宿主](../resident.c)使用标准输入输出，无监听端口。每个请求为单行小写 ASCII，以 LF 结尾。run 重新执行审核过的整个验证入口并在内存中生成证据。stats 返回同一 pid 和成功的 runs 数量。quit 或完整行后的 EOF 正常关闭。未知命令返回 error，超过 15 字节、内含 NUL 或不完整的帧终止会话。请求按序处理，不支持并发复用同一输入流。
- 验证程序和 [Tenon 归并器](../compact.ten)分别编译。宿主交换两个可复用的内存缓冲区，各自上限 16 MiB。只有两阶段均成功才发送结果。计算异常终止进程，不能将断流、error 或非零退出解释为通过。C [适配层](../encode.c)调用自举器当前生成的函数符号，发行包内的 encode.o 与平台和生成 ABI 绑定。每次重建发行包都重新生成并检查它。
- [直接消费示例](consume.py)校验字段、端点类型、区间规范性和并集数量。调用方应先核对握手，再按请求读取一行。结果无需模型重新统计。此处公开固定结构的验证事实，尚未处理编辑后热更新或跨项目共享。

## 正确性与成本口径

[独立参考](reference.py)从完整 TSV 逐点还原失败集合。覆盖全通过、全失败、离散和 30 个契约等输入，另有五组非法证据必须拒绝。[会话测试](session.py)交替驱动两个快照，各 64 次，检查同一进程、替换隔离、无效命令、异常帧、EOF 和执行中途下溢。

[直接读取记录](score.txt)来自重叠、单点失败、全部通过三个固定程序，每个重复三次。九次原生事实与参考完全一致，转录步骤调用模型零次。上阶段[真实 pi Small 记录](../compact/responses.jsonl)采用相同结构要求，两组分别为 5/9 严格正确，九次输入加输出各为 62,253 和 13,138 Token。本轮离线核对历史响应，未重新调用模型。三个独立案例的重复运行用于检查一致性，不能估计其他业务需求的模型准确率。若后续把 JSON 交给模型做业务判断，仍会产生 Token 成本。

[压力测试](stress.py)在 macOS arm64 单个会话连续运行 10,000 次，逐次对照完整行，合计 2,560,000 个输入。[原生进程 RSS](stress.json)从首次的 1,824 KiB 到第 10 次的 1,888 KiB，其后四个采样点均为 1,888 KiB。不包含外层 shell 和客户端，也不代表峰值或所有程序的长期内存上界。

## 复验

```bash
d=bootstrap/product/resident
bash "$d/verify.sh" target/ms84/tenon
bash "$d/platforms.sh" target/ms84
python3 -B "$d/measure.py" target/ms84/tenon-cli
python3 -B "$d/stress.py" target/ms84/tenon-cli
```

[macOS 自举](macos.txt)、[Linux x86_64 自举](../linux/ms84.txt)、[发行包复验](platforms.txt)、[包摘要](SHA256SUMS)。两平台分别复现二三代 C 和二进制。每个平台从包内源文件重建 encode.o、执行 100 次常驻请求、检查中途下溢。两平台原生 JSON 逐字节一致。

## 冷暖成本

完整回归结束后在 macOS arm64 发行包上单独运行[计时脚本](measure.py)。三个程序轮换、各五轮，单次和常驻调用交替排序。每个会话 51 次请求，所有返回值与独立 TSV 参考一致。计时含客户端读取、解析和校验 JSON，准备时间另列。[原始数据](timing.json)保留全部 750 次后续延迟。

| 操作 | 中位时间 |
|---|---:|
| 准备新快照 | 163.62 ms |
| 从既有快照执行一次 --repeat --json | 121.36 ms |
| 会话启动到收到 ready | 154.94 ms |
| ready 后首个请求 | 0.472 ms |
| 后续请求 | 0.373 ms |
| 启动、单次请求和关闭 | 159.89 ms |
| 启动、51 次请求和关闭 | 179.27 ms |

后续请求 P95 为 0.554 ms，快照文件合计中位 49,455 字节。整批时间为各轮启动、实际请求和关闭时间之和的中位数，不含用于核对次数的 stats 请求。只验证一次时 --repeat 较快。按中位数估算，同一快照约从第二次验证开始适合常驻。每次验证仍执行全部输入，单纯重复相同确定性请求不会发现新行为。此次计时不涉及编辑后的重新构建，也不推断 Linux 性能。[完整回归摘录](regression.txt)。
