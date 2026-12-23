# MS-067 · 常驻编译器与 Agent 语义会话

US-680 · TASK-2118 至 TASK-2120。0.2 实验，接口在 1.0.0 前继续调整。

## 实测结果

| 查询形式 | 总耗时中位数 ms | 握手 ms | 每次请求 ms | 响应 Token | 持久缓存 B |
| --- | ---: | ---: | ---: | ---: | ---: |
| 一次批量查 16 个位置 | 57.724 | — | 57.717 | 3,705 | 0 |
| 八次启动 CLI，每次两个位置 | 462.350 | — | 58.110 | 4,174 | 0 |
| 完整会话，八轮 | 59.755 | 56.833 | 0.154 | 3,804 | 0 |
| brief 会话，八轮 | 60.314 | 57.670 | 0.138 | 1,435 | 0 |

同样八轮，完整会话总耗时中位数之比为 7.74 倍。预知全部位置时一次批量查询仍比完整会话少 2.031 ms。精简输出降低了传输量，未观察到总耗时改善。单次启动约占完整会话总耗时的 95%，频繁编辑重开会削弱复用收益。

另开一个完整会话，握手后以及第 1、10、100、500、1,000 次查询后主进程 RSS 均为 3,024 KiB，约 2.95 MiB。独立 CLI 退出后无常驻进程。仅验证这一规模和采样长度，不能由此推断任意大项目或长时间会话的内存上限。

[32 条计时记录](raw.jsonl) · [RSS、源码位置与快照](memory.json)

## 如何选用

- 已知全部位置时用一次批量 query。需要依据前一轮结果继续定位调用方时，使用 serve。
- 只需声明、可见性、参数数量与调用关系时可选 brief。判断代码行为或选取具体修改点时再请求完整摘录或读取源文件。
- 仅在任务期间保留一个进程。会话跨请求复用索引，编辑后重新打开。没有开启磁盘事实缓存。

## 运行与失效

[宿主](../driver.c) 启动时运行自举编译器和 Tenon 语义查询，装载一次源码帧、声明位置和反向调用索引，释放关系临时文件并删除输入包与生成的 C。之后每次请求核对原文件的全部字节，锁定包另核对清单与锁文件。保留了随输入长度增长的读成本。不会因 mtime 相同而误用旧结果。进程内只保留一个不可变版本。

从 compiler 目录对自举编译器的词法模块试用 [Python 客户端](client.py)，标准库即可运行。

```bash
PYTHONPATH=bootstrap/product/session python3 -B - <<'PY'
from client import Session
with Session("target/ms67/tenon-cli/tenon", ["bootstrap/lexer.ten", "--entry", "lexer.start"]) as s:
    print(s.snapshot)
    site = ("bootstrap/lexer.ten", 95)
    symbol = s.query([site], brief=True)[0]
    print(symbol)
    if symbol["calls"]:
        c = symbol["calls"][0]
        print(s.query([(c["file"], c["byte"])]))
PY
```

[线协议](../README.md) 使用独占的标准输入输出管道，单行最长 8,191 字节，LF 结尾。文件编号按首行 files 从 1 计，名称首字节从 0 计。完整模式返回与逐查相同的符号对象，brief 省略行、列、摘录。快照随握手传输一次，客户端须与每次结果关联。关闭输入结束会话。没有监听端口、共享写权限或自动应用编辑。

[隔离用例](check.py) 验证两棵工作树、同长度替换、清单变动、锁删除、陈旧快照、重开与 256 项上限。非法行整批 H24 且可继续，变更 H22 终止。文件逐一检查，并发写入仍可能发生在检查之后。编辑发布必须另走快照和候选验证，不能依赖查询授权。

## 成本口径

[计时脚本](measure.py) 在 Apple M4 Pro 的 macOS arm64 上使用发布包和编译器 11 个模块，取分布在源码中的 16 个不同声明。每轮四组交替轮转并反序，共八轮。逐轮比对语义，brief 与删除三个展示字段后的结果一致。模拟八轮各查两个位置，也测预知全部位置时的一次批量。位置序列固定，未计实际模型等待。总耗时包含启动、通信、解析和退出。请求耗时先取每轮中位数再跨轮取中位数，常驻组单次请求不含握手。

响应 Token 取每条紧凑 JSON（含会话首行）按 o200k_base 单独编码后求和，不含客户端请求。实际模型用量另测。常驻内存用 ps 采样主进程 RSS，不覆盖启动子进程峰值。磁盘统计专用缓存目录内持久文件的分配块数，另检查工作树没有新增文件，不含构建包、实验记录和系统临时 I/O。

## pi Small 复核

[试题](trial.ts) 从真实编译器查询 node、append、offset、slot，要求找出文件外调用位置最多的声明，返回字节偏移。三次轮换选项顺序，每种格式各独立调用三次系统 pi，x-herald/Small high，启用 Tenon Skill，禁工具，限时 90 秒。模型只接收题目和符号数组。两组均为 3/3，均选中偏移 2247。输入中位数从 4,248 降到 1,897（减少 55.3%），输出中位数从 208 降到 194，缓存读写为零。收益来自回复裁剪。只有一道题的三种排列，不能外推到编写代码的正确率。

[模型原始记录](small.jsonl) · [评分](score.jsonl) · [macOS 自举](macos.txt) · [Linux 断网自举](../linux/ms67.txt) · [双包迁移](platforms.txt) · [发布包摘要](SHA256SUMS)

## 复验

在 compiler 目录执行。历史记录离线回放。重新计时写入独立文件。

```bash
d=bootstrap/product/session
cli=target/ms67/tenon-cli/tenon
python3 -B "$d/check.py" "$cli"
bun "$d/trial.ts" "$cli" | diff -u "$d/score.jsonl" -
shasum -a 256 -c "$d/data.sha256"
python3 -B "$d/measure.py" --report "$d/raw.jsonl"
uv run --no-project --with tiktoken==0.14.0 python -B "$d/measure.py" "$cli" >target/ms67/new.jsonl 2>target/ms67/new-memory.json
bash bootstrap/product/intent/platforms.sh target/ms67
bash verify.sh
```
