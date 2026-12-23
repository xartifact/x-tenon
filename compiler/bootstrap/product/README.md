# Tenon 0.2.0 · 独立工具链

新源码首选 **`.ten`**，例如 `main.ten`。显式文件列表和 `Tenon.pkg` 可混用 `.tenon`、`.xt`、`.tn`、`.xtn`、`.tnn`、`.te`、`.xn` 和 `.t`。模块身份由 `module` 声明决定。旧项目无需批量改名。

在解压目录执行 `./tenon --version` 应显示 `tenon 0.2.0`。运行 `shasum -a 256 -c SHA256SUMS` 校验包内文件。宿主需要 /usr/bin/clang、平台 SDK、链接器与 POSIX C 库。构建过程不需要 Rust、Cargo、Bun 或 shell 脚本。若没有预编译的 tenon，可先运行 `bash bootstrap/product/build.sh compiler.c tenon`。

```bash
./tenon build examples/main.ten --entry app.start -o demo
# demo returns 42
./tenon build bootstrap/lexer.ten --entry lexer.start -o lexer
./lexer bootstrap/lexer.ten >tokens
./tenon build bootstrap/lexer.ten bootstrap/header/header.ten --entry header.start -o header
./tenon build bootstrap/lexer.ten bootstrap/*/*.ten --entry scalars.start -o checker
./tenon emit bootstrap/{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks,bindings/bindings,links/links,scalars/scalars,emit/emit}.ten --entry emit.start -o rebuilt.c
cmp compiler.c rebuilt.c
bash bootstrap/product/verify.sh compiler.c
```

build 和 emit 接受显式源码列表。文件顺序不影响入口解析，可能改变生成文本。每个文件声明一个模块，入口为公开无参 MODULE.start，返回 U64。总帧上限 1 MiB。以 `--` 结束选项解析可以传递以短横线开头的文件名。保留原有单文件和 TNP1 包输出 C 的位置参数接口。错误通过标准错误及退出码报告，check、build 和 emit 可追加 --format json。check 也要求 --entry，验证到生成 C 为止，不调用链接器。错误时按同一快照运行 Tenon scalars 检查器，仅在错误码一致时输出 primary 和 related，byte 为从零开始的文件内字节位置。没有可靠位置时返回 null。路径要求 UTF-8。宿主错误另见 stderr。

Tenon 实现词法、解析、绑定、类型检查和 C 生成。driver.c 提供命令行参数、源码帧打包、子进程和原子重命名。输出父目录下创建私有临时目录，Clang 成功后才发布，拒绝目录、符号链接及输入硬链接。正常构建和测试中的失败均清除中间文件。被强制终止可能留下临时目录。构建 emit.start 得到语言核心，若要再生成带 build 的 CLI，须将生成的 C 与 driver.c 链接。该版本尚未接管 Rust 的包管理、缓存、完整语法和诊断。

在仓库 compiler 目录，使用 `bash bootstrap/product/kit.sh target/repeat75/third/compiler.c target/tenon-cli.tar.gz` 打包。首个参数可改为任意固定点验证通过的同版 compiler.c。自举步骤见 ../emit/SELFHOST.md。

## 本地包草案 · MS-053

在工作树根目录创建 Tenon.pkg。首行入口，之后每行一个相对路径，按编译顺序列出本地模块。使用 LF，清单小于 64 KiB，最多 1024 个普通文件，不允许路径含 ..、末级符号链接或解析到树外。仅用于可信的本地项目，尚无注册表和版本求解。

```bash
printf 'header.start\nbootstrap/lexer.ten\nbootstrap/header/header.ten\n' >Tenon.pkg
./tenon lock
./tenon check --locked --format json
./tenon build --locked -o header
```

Tenon.lock 保存清单和有序 TNP1 输入的 SHA-256。提交两份文件即可在相同源码的其他工作树复验。源码也受锁定，编辑时可先用显式文件列表，审阅后运行 lock 刷新。lock 只登记快照，语义由 check 验证。Linux 需要 libcrypto.so.3，macOS 使用 CommonCrypto。重新链接 CLI 时需同时保留对应版本的 bootstrap 源文件，以生成内嵌检查器。

## 可选的本机缓存

```bash
mkdir -m 700 "$HOME/tenon-cache"
export TENON_CACHE="$HOME/tenon-cache" TENON_TRACE=1
export TENON_TOOLCHAIN=local-sdk-1
./tenon build --locked -o header
```

仅使用当前用户私有的绝对目录。默认关闭。指定目录后缓存生成 C，另设 TENON_TOOLCHAIN 才复用原生程序。此值由调用者管理，升级 Clang、SDK、链接器或改变构建环境后务必更换。共享范围限同机可信工作树，校验和只用于识别损坏。无驱逐策略，停用后可清理专用目录。

生成键包括有序源码帧、入口、编译器与驱动指纹及平台。原生键包括生成 C、平台、驱动版本和工具链标识。每项单文件原子发布，读时校验后复制。锁检查总在复用之前。粒度为整个编译步骤，改一个函数仍需重新生成 C。无缓存时保留原先的构建路径。

## 函数复用实验 · MS-054

设置私有 TENON_CACHE 后，另设 TENON_INCREMENTAL=1 与 TENON_TRACE=1。未命中整包 C 时，按入口和编译器版本读取最近一次成功生成的记录。按模块名与函数名索引，每个函数重新绑定，核对函数文本、直接调用目标及签名，匹配才跳过标量、访问检查和 C 函数体生成。每次重建全局调用图并排除递归。改变签名会使直接调用方重新检查，整体移动函数和重排输入仍可复用。

缓存存储原始源码，限可信私有目录。不同工作树同一入口可能互相替换最近一次记录。旧记录损坏按未命中处理。当前实验不会增量链接，Clang 仍需重编变更后的整体 C。编译本版驱动时使用对应版本的 compiler.c。生成方式从 compiler 目录运行 bash bootstrap/emit/selfhost.sh --from 已有编译器 新目录，取新目录的 third/compiler.c。

## Agent 协议草案

在 check、emit 或 build 使用 --format agent。标准输出包含 schema（tenon.agent/0.2-draft1）、snapshot 和 report。report 保留 status/error 结构，primary 和 related 为 null 或定位对象。byte 是从零起算的文件内偏移，line 和 byteColumn 从 1 起算，换行按 LF，列按字节。excerpt 是出错行，超过 512 字节、无效 UTF-8 或含 NUL 时可为空。请按源码敏感程度处理日志。原 --format json 继续保留。

snapshot 为编译器身份、入口、按顺序传入的 UTF-8 路径及帧内容的组合 SHA-256。未取得快照时为空。应用补丁前，用原参数再运行 check 并追加 --expect-snapshot 摘要。退出 22、phase=snapshot、code=H22 表明当前输入已变化，需重新定位。核对通过时原编译错误仍会返回。此检查不锁工作树，写入者仍需原子校验待替换内容。修改后重新取快照。

## 验证修复候选 · MS-055

```bash
./tenon check app.ten --entry app.start --format agent --suggest
```

在 check、emit 或 build 上显式使用 --format agent --suggest。返回原诊断和退出码，最外层 suggestions 数组包含零或一个候选。文件路径对应本次输入，start、end 是从零起的半开字节区间。先核对顶层 snapshot 和区间内的 expected，再在副本应用 replacement。requiresReview 始终为 true。验证使用原始帧和入口，不读缓存，重新生成完整 C。可用 emit 复验 verified.cSha256。该证据仅表明通过生成，不保证链接、运行结果或修改意图。不会覆盖源文件、旧产物或锁文件。编辑受锁定项目后需审阅并刷新锁。

支持 E14 局部 val 改 var 和 E18 简单首实参补 edit。MS-056 新增 E4 未知绑定、E7 未知函数的近似名建议。不会猜测其他参数或放宽 API 可见性。仍有编译错误则不返回候选。快照校验不能代替写入时检查并发修改。此接口在 1.0.0 前继续迭代。

对长度 3–64 字节的未知标识符，在同次输入的 ASCII 单词中查找单字符增删、替换或相邻换位的近似拼法。最多验证 12 个不同候选，超限全部放弃。只有一个拼法能让整个项目生成 C 才返回，仍需人工或调用者复核。扫描也可能计入注释和字面量里的单词。建议范围不包括工作树外的 API。

## 编辑复核与暂存 · MS-057

```bash
./tenon review app.ten --entry app.start
./tenon stage app.ten --entry app.start --expect-snapshot "$snapshot" --approve "$id" -o reviewed.ten
```

review 默认输出 Agent JSON，并保留原诊断的退出码。调用方保存 snapshot 及获准的 suggestions[0].id。也可用 --locked 代替文件列表和入口。标识包含快照、文件序号、字节范围、原文、替换和编译结果摘要，用于匹配编辑，不证明审批人身份。复核系统负责授权和记录决策。

stage 重新读取并编译当前项目，不读取缓存或模型补丁。快照失效退出 22，找不到匹配候选退出 23，目标已存在退出 3。成功时原子创建新的单个完整源码文件，需要文件系统支持硬链接。旧源文件和锁文件保持不变。暂存后应在隔离副本中执行项目行为测试。合并前仍需检查原件是否改变。--suggest 继续返回旧格式。

## 用可信的历史产物恢复回归

```bash
./tenon stage app.ten --entry app.start --expect-snapshot "$snapshot" --restore-c trusted.c -o recovered.ten
```

调用方先用同一入口的正常版本执行 emit，独立保管可信 C。只有需求仍要求恢复原有行为时才选择这个选项。不可把待修复候选自行生成的 C 当作基线。此选项与 --approve 互斥。快照来自 review。CLI 对唯一候选重新生成整个程序的 C，比较长度和每个字节，成功返回 identical-c、长度、摘要和编辑 ID。没有候选或存在任何差异时返回 23，基线无法读取时返回 3。沿用过期检查与新文件暂存。

证明限定为恢复同一编译产物。在相同构建环境、运行时、输入及定义良好的执行语义下，这保证处理的是同一程序。它无法判定旧版本本身是否正确，也不涵盖环境变化。有意改变功能或无可信基线时使用人工或 Agent 复核。

## 查看编辑证据

`./tenon review --evidence app.ten --entry app.start` 保留原退出码、快照和编辑 ID，在编译诊断旁附加 evidence。默认 review 不变。risk 描述该修复可能改变的访问或名称选择。change 给出原行、修改后行和字节列，长于 512 字节的行省略文本。trials 逐项记录尝试的替换和整个项目能否生成 C，null 表示验证未完成。

搜索仅限当前规则。unique 表示范围内唯一通过，ambiguous 在第二个候选成功时停止，none 表示已搜索但没有通过项。超过 12 个近似词时标记 truncated，无法完成验证时为 incomplete，规则不适用时为 unavailable。只有 unique 可生成建议。近似词可以来自注释，编译验证会淘汰未绑定的名称。intentVerified 始终为 false。证据不执行程序，也不代表符合外部需求。

## 按函数位置查询语义关系

```bash
./tenon query app.ten lib.ten --entry app.start --at app.ten 53
./tenon query --locked --at lib.ten 18 --expect-snapshot "$snapshot"
```

--at 指定输入列表中的原路径和函数名首字节（UTF-8，从 0 开始）。可以从声明或调用反查。成功时 symbol 返回声明、公开性、参数个数及所有已解析调用点。行和字节列从 1 开始。模块前缀、内建函数、注释、局部变量和非首字节位置返回 24。过期快照返回 22。项目须能完整生成 C，编译失败时保留原诊断。快照绑定入口、文件路径与顺序、内容及编译器版本。

查询进程按需调用由自举编译器构建的 query.ten，复用 links.prepare 和 links.checkBody。返回目标的引用集合，内部仍检查整个项目并扫描关系记录，无常驻索引。独立工具不依赖 Rust 或模型。

## 预览语义编辑

```bash
./tenon refactor app.ten lib.ten --entry app.start --at lib.ten 18 --rename subtract
./tenon refactor app.ten lib.ten --entry app.start --at lib.ten 18 --swap 1 2
```

位置遵循 query。参数交换使用从 1 开始的两个递增位置，多次交换可组成其他排列，每次按新快照重新定位。Tenon 链接器按声明身份寻找调用，词法器定位参数。CLI 输出基于原始文件的半开字节区间、原文和替换，并返回候选 TNP1 内容摘要。整个候选须重新生成 C。未提供发布目录时不写入源码。

保守拒绝入口 start 的重命名、内建目标名、名称冲突、重叠区间和无变化编辑。交换覆盖区间内的实际参数只支持简单值及比较，拒绝调用、字符串、加减、edit 和 take 等可能影响求值顺序或访问的情况。拒绝返回 25。仅覆盖输入闭包中的引用，不能替包外依赖者迁移。生成 C 成功不保证符合外部需求。

## 原子发布一份迁移后的工程

```bash
./tenon refactor --locked --at lib.ten 18 --swap 1 2 \
  --expect-snapshot "$snapshot" --candidate "$candidate" --publish migrated
(cd migrated && ../tenon build --locked -o app)
```

从预览结果取得 snapshot 和 plan.candidate。发布时重复全部解析与编译验证，原始快照失效返回 22，候选不符返回 23。候选摘要用于匹配内容，授权由调用方管理。使用同文件系统上的临时目录，按原输入顺序生成一层源码文件、新 Tenon.pkg 与 Tenon.lock，最后再次核对输入并独占重命名。原工作树不变。目标存在、文件名冲突、源为符号链接或无法发布时拒绝操作。源文件以 basename 写出，保留不了嵌套目录，不包含非源码资源。

原子性只覆盖新目录的可见性。它不锁定原工作树，也不保证断电持久性。独立 CLI 不执行用户程序。发布后在隔离环境验证行为，合并前重新检查原始快照。

## MS-062 受限行为保持检查

`refactor` 返回 `plan.preservation.verified`。仅在所有调用方都在包内、宿主已授权具体变换、快照、目标、候选及目录时，免复核路径才允许发布。给现有发布命令追加 `--require-proof`，CLI 会重建变换、重查引用和标量求值条件。证明不足返回 H26。授权由宿主管理，普通发布仍需外部复核。

## MS-063 Tenon 语义变换实验

`bootstrap/product/transform.ten` 实现 `--extract NAME`、`--move MODULE` 和 `--add-param NAME NUMBER`。仅接受一元 U64 或 read Bytes 输入、U64 结果，允许不可变局部量、加减法和只读字节访问。提取与追加参数允许通过检查的纯调用链。移动要求没有函数依赖且调用方已导入目的模块，追加参数仅处理简单实参。只有提取允许选择私有目标。MS-064 已为三项操作增加独立证明。分析预算为 32 轮，未能确认时拒绝变换。1.0.0 前继续调整。

## MS-064 闭包变换证明和增量构建

在包含全部调用方的包内，`refactor` 对提取、移动、追加参数返回 `closed-body-v1`，成功时附带检查的函数数、输入类型、只读效果和迁移调用数。宿主必须独立确认授权及操作参数，发布时使用 `--expect-snapshot SHA --candidate SHA --publish NEW_DIR --require-proof`。不满足条件返回 H26，不能自动降级。证明不覆盖外部 ABI、资源耗尽、调试信息或性能。

如需复用本次验证的 C 和函数记录，设置 `TENON_INCREMENTAL=1` 及 `TENON_CACHE`，后者指向当前用户独占的绝对目录。强制证明从空记录开始，发布成功后才写缓存。后续构建用同一环境，仅在重新匹配后复用。缓存没有授权效力。

## MS-065 跨快照语义事实实验

在预览提取、移动或追加参数时，同时设置 `TENON_FACTS=1` 和 `TENON_CACHE`（可信的私有绝对目录）。缓存按模块、函数、工具版本和移动限制保留最近一次成功的可达函数集合摘要，每个槽位逻辑大小 128 字节。预览中的 `plan.preservation.reuse` 报告复用和可达函数数。整个集合匹配才复用语义前提，调用位置和具体编辑始终重新核对。发布不读取事实缓存，也不沿用旧授权。此功能默认关闭。

## MS-066 批量查询与聚合存储实验

`tenon query` 可重复指定 `--at FILE BYTE`，最多 256 项。单项保持 `symbol`，多项返回按请求顺序排列的 `symbols`，保留重复位置。一处无效即整批拒绝，H24 不返回部分结果。一次调用只加载一份快照和一份链接结果。批量接口只读，`refactor` 仍然只接受一个位置。

事实缓存继续默认关闭。设置可信私有绝对目录 `TENON_CACHE` 后，`TENON_FACTS=1` 沿用单记录文件，`TENON_FACTS=packed` 启用聚合文件。聚合模式保存最近写入的 1,024 个槽位，命中不调整顺序。锁文件协调写入，读者检查完整摘要，数据损坏时按未命中处理，下一次成功写入会重建。仅用于本机预览，发布仍重新验证。

## 常驻语义会话（0.2 草案）

`./tenon serve --locked` 或 `./tenon serve FILE... --entry MODULE.start` 通过标准输入输出提供只读查询。可附加 `--expect-snapshot SHA256`。首行 JSON 给出 snapshot 和 files。每行输入 1 至 256 个以单个空格分隔的「文件序号:字节偏移」，文件序号从 1 开始，偏移从 0 开始。例子 `1:18 2:53`，加前缀 `brief ` 可省略源码摘录、行和列。每行响应的 symbols 顺序与请求一致。请让单一客户端独占连接，始终将结果与首行快照一起使用。

H24 表示整行无效，可以继续。每次查询前核对输入内容，变化时返回 H22 并退出，需重开并重新定位。并发修改期间不能保证文件系统原子快照，发布修改仍需校验快照。关闭标准输入即可退出。无需打开磁盘缓存。

## 会话内编辑（0.2 草案）

在 serve 连接发送一行 `patch SHA256 FILE START END HEX`，各字段用单个空格隔开。SHA256 为当前会话快照，FILE 是从 1 开始的文件编号，[START, END) 为文件内字节范围，HEX 为替换内容的小写十六进制，删除时保留最后一个空格。整行最多 8191 字节。接受后返回新的 snapshot、mode 和 reusedRows。原文件和锁文件不变，关闭进程丢弃草稿。

默认重新验证完整候选。独立十进制数字替换和行首单行 ASCII 注释插入可复用声明和调用关系（rebase），其余重建（rebuild），重建后客户端需丢弃旧位置。H24 表示帧或范围无效，H25 表示候选未通过验证，均保留旧版。快照不符或基线漂移触发 H22 并关闭。没有发布能力。

## 函数级验证与原文校验（0.2 草案）

`tenon serve --locked --incremental` 或显式源文件模式加 `--incremental`，只保留上一成功版本的函数日志。未指定时关闭。每次核对声明、导入和调用环。受限的 rebase 编辑可跳过源码一致的未改函数体解析与链接，skippedBodies 给出实际跳过数。结构变更完整解析绑定。函数的模块与名称、函数源码、直接被调方身份和签名一致时跳过该函数的标量检查和 C 函数体生成。每次成功编辑额外返回 functions（reused、checked、journalBytes）和 cSha256。日志由子进程继承，新记录经管道返回，不读写日志临时文件或 TENON_CACHE。源码输入、查询和生成的 C 仍可能使用临时文件。

替换非空区间可发送 `replace SHA256 FILE START END OLDHEX NEWHEX`，其余规则同 patch。OLDHEX 必须是被替换字节的小写十六进制。原文不符返回 H27，保留当前版本，重新查询后再决定。快照不符仍返回 H22 并结束会话。

### MS-071 会话事务草案

在同一 serve 连接发送一行，沿用 8191 字节上限与当前快照。文件编号从 1 开始，文件内 UTF-8 字节偏移从 0 开始。

- `txn SHA256 FILE BYTE OLDHEX NEWHEX [FILE BYTE OLDHEX NEWHEX ...]` 在原快照上同时应用 1 至 256 项编辑。空串用 `-`，其余用小写十六进制。H27 表示原文不符，H28 表示范围重叠或起点重复。
- `intent SHA256 FILE:BYTE rename NAME` 与 `intent SHA256 FILE:BYTE swap LEFT RIGHT` 从声明或调用的名称起点选择函数。参数序号从 1 开始且 LEFT 小于 RIGHT。Tenon 生成所有替换字节。独立的闭包内引用和求值条件复核不足时返回 H26。

以上命令按整个候选编译，成功后仅切换内存草稿，客户端应丢弃旧位置。普通 txn 允许行为改变。H24、H25、H26、H27、H28 保留已接受草稿，H22 关闭过期会话。未指定 --incremental 时不启用增量验证。指定后，单项 patch 或 replace 在词法边界可证的函数体内允许复用其他函数，跨文件事务仍完整解析。协议与范围在 1.0 前可调整。

### MS-072 多意图事务草案

在 serve 中发送一行 `compose SHA256 FILE:BYTE rename NAME;FILE:BYTE swap LEFT RIGHT`。用分号分隔 1 至 32 个意图，不在分号两侧加空格。沿用 8191 字节上限。所有位置都指向同一旧快照，可混用声明和调用。每个函数最多改名一次、交换一次。调度器先安排交换和名称腾让，再安排依赖它们的改名。名称循环、重复目标、占用未解除和重叠写入返回 H28。

Tenon 独立复核每项实际替换和对求值顺序的限制，并核对合并后的全部引用。证明失败返回 H26。候选通过编译后才一次切换整个内存草稿，不会改动磁盘文件。单项 intent 使用相同流程。只适用于所有调用方在包内的情形，不能据此推断外部 ABI 不变。增量验证仍默认关闭。

### MS-073 通用语义事务草案

在 compose 中还可使用 `FILE:BYTE extract HELPER`、`FILE:BYTE add-param NAME NUMBER` 和 `FILE:BYTE move MODULE`。每项仍指向初始快照上的函数。追加参数限 U64，调用点追加十进制字面量。提取限原有单参数函数体，移动限不依赖其他函数的公开单参数函数，调用方需已导入目标模块。沿用单项 refactor 的效果、访问方式及可证明性限制。

Tenon 规划依赖，先处理交换及名称腾让，再提取、追加参数、移动。同一目标不能同时移动与提取或追加参数。每个结构阶段用当前私有快照重新验证，最后才一次提交内存草稿。中途失败保留原草稿。宿主继续负责协议传输、位置重映射和提交。默认仍关闭增量验证。

### MS-074 操作候选与编号提交

在同一 serve 会话发送 `choices SHA256 lib.calc diff`，按 1 至 32 个函数名查询。裸名必须唯一，允许 module.function。成功返回 snapshot 与 choices，每项包含 id、target、op、arity。候选依赖当前声明、参数数目、可见性和单参数函数体检查。具体交换位置、目标模块、名称冲突和调用方是否可迁移仍需提交时验证。

`pick SHA256 ID ARG [ARG];ID ARG` 使用当前快照最近一次成功查询给出的编号。只交给模型选择编号与必要参数，宿主持有快照。rename 和 extract 接收名称，move 接收已有模块名，swap 接收两个从 1 开始的升序位置，add-param 接收名称与十进制 U64 字面量。沿用 compose 的批量限制和原子验证。未知或未查询的编号返回 H24，旧快照返回 H22 并关闭会话。提交成功后须重新查询。编号不是跨版本的声明身份，菜单也不代替宿主授权。

### MS-075 原文约束与参数绑定

套件附带可选 Python 3 宿主适配器。从套件根目录导入 `from session.client import Session`。独立 CLI 构建和自举仍不需要 Python。仅将原始用户指令交给受信任宿主，模型只接收原文、源码上下文和候选，不能接触会话对象。示例假设 s 是已打开的会话。

```python
from session.intent_binding import Clarify

try:
    request = s.bind("给 lib.calc 追加 U64 参数 mode，调用时传入 7。", expected=s.snapshot)
    # request.options 列出目标上的所有候选。模型仅返回空格分隔的编号或 ?
    result = request.submit(model_answer)
except Clarify as reason:
    print(reason)
```

支持显式的改名、移动、提取、交换和追加 U64 参数。每个子句重复目标名，用分号分隔，最多 32 项。可用 `Rename lib.calc to compute`、`Move lib.fee to dest`、`Extract helper plusThree from lib.calc`、`Swap parameters 1 and 2 of lib.diff`。不完整、歧义、冲突或未识别的原文要求澄清。只接受完整匹配的编号集合，宿主从原文填入参数。重新绑定或更新菜单会使旧请求失效。绑定只约束此宿主接口，原始 pick 接口仍可独立使用。提交只更新内存草稿，增量验证默认关闭。

[原文提取准确率、Small 配对与双平台复验](constraints/README.md)

### MS-076 Agent 原文证据

可选 Python 3.9+ 宿主可在模型调用前运行 session.grounding.recognize，命中后用 proposal 得到确定性回复。未命中时可让模型提出操作或澄清。模型只接触文本，调用者持有原文与快照。以下示例仅适用于已获授权的内存草稿。

```python
from session.grounding import Question, Clarify, apply_verified

try:
    draft = s.ground(original_text, model_reply, expected=original_snapshot)
    if isinstance(draft, Question):
        print(draft.field, draft.alternatives)  # 等待用户重述完整请求
    else:
        result = apply_verified(draft)
except Clarify as reason:
    print(reason)
```

例如原文「lib.calc 改叫 compute。」对应 `rename lib.calc compute`。多项操作按原文顺序用英文分号连接。对 `Rename lib.calc to compute or sum.` 可返回 `? name compute sum` 或仅 `?`。问题没有执行权限，须让用户明确重述，再按当前快照验证。未知句式即便包含所有字段也拒绝自动执行。详见源码树 evidence76/README.md。

对二选一请求，另有只读的 `session.clarification.question(s, original_text, answer, expected=original_snapshot)`。例如 `Should shop.price be called baseFee or netAmount?` 可让模型返回 `? shop.price baseFee netAmount`。宿主核对全文、函数和操作可用性，只展示问题。备选项仅为引用，未证明其可用。用户仍需明确重述完整请求，不能将备选项作为已授权的编辑。

### MS-077 预览与单次确认

在受信任的单用户界面中持有 Review。模型只能提出结构化操作。原文与项目文件列表由宿主提供，模型回复没有授权权限。

```python
from session.approval import Review

review = Review(cli, project, ["main", "store", "rates"], "app.start")
document = review.propose("把 shop.price 换个名字叫 invoice", "rename shop.price invoice")
# 展示完整的 document。拒绝时调用 review.reject()，修订时重新 propose。
# 仅当用户通过独立界面明确确认此版本时才调用下一行。
files = review.approve(document["approvalId"], document)
```

交付物是原路径与已审字节组成的不可变文件集，不覆盖工作树。请在展示时转义不可信文本。摘要标识内容，不能代替身份验证。授权仅在当前 Review 中有效，修改方案、拒绝或一次确认尝试都会废弃之前的确认。确认时检查列出的文件和 CLI 内容。外部写回需另行处理并发更新。可选 trusted_sample=True 会在临时目录实际运行前后两个程序，限已信任的测试项目，默认关闭。退出码和输出相同只表示该次执行一致。

Review 会对完全识别的原文强制比对操作和参数，并要求先澄清已支持的二选一问题。对规则之外的表述，界面应把提案视为未经核实的解释，必须由用户对照原文和差异决定。单独调用 preview 只产生隔离预览，不提供交付授权。

### MS-078 复合迁移

```python
from session.migration import MigrationReview

review = MigrationReview(cli, project, ["main", "store", "rates"], "app.start")
text = "Move shop.price over to fees and call it billItem there. Keep callers working."
doc = review.propose(text, "shop.price fees.billItem")
# 在受信任界面展示完整差异和 doc["intent"]。仅收到对应用户确认后调用。
files = review.approve(doc["approvalId"], doc)
```

该入口只接受能完整解析的原文。模型仅提供原始限定名和最终限定名，单独改名时第二个字段为新短名。原文中的名称、模块或目标与提案冲突时拒绝，未支持句式要求完整重述。在同一原声明上，编译器生成改名、移动的组合并试编译，再与独立预览核对快照。声明编号仅在原始快照内有效。普通 Review 仍保留开放式人工审阅入口，不应在严格模式失败后自动降级。详见源码树 bundles/README.md。

### MS-079 按需询问

使用 `from session.inquiry import Inquiry`，以 `q = Inquiry(cli, project, files, entry, original_text)` 核对当前文件集。调用 `q.prompt()` 仅在非空时给模型一次机会，用 `q.suggest(reply)` 提交单个原文名称。模型看不到授权接口。若 `q.field()` 非空，界面只询问该字段，展示 `q.options()`，再通过独立的用户输入调用 `q.answer(field, value)`。原文没有给出的名称和二选一意图必须交给用户处理。冲突或快照变化时停止并重新核对。

字段齐备后由 `doc = q.preview()` 构建预览，检查原文证据、用户补充以及实际差异。用户独立确认后才能调用 `q.approve(doc["approvalId"], doc)` 取回文件集，或 `q.reject()`。适用于单函数改名与受限的移动并改名。对开放表述仍需人工核实意图，样例运行默认关闭。

对自由英文描述末尾形如 to 加普通小写词的短语，宿主要求用户明确提供名称，避免把目的误判成新名。严格的 Rename 原名 to 新名 指令仍可直接识别。这是保守的局部处理，不能证明开放式语义无歧义。

### MS-080 多候选行为澄清

可选宿主 session.decisions 接受开发者提供的有限事务集、命令行观察点与跨函数规则。evaluate 仅能对可信项目、候选及测试运行，必须显式传入 trusted=True，会在用户授权前执行原生程序。各观察点以单个命令行参数触发，约定程序静默并以 0 到 63 的退出码表达数值。临时目录不提供安全隔离。

使用 Decision(domain, request) 开始单用户审阅。模型最多建议一个观察点编号和数值上界，ask 校验它能区分剩余候选后生成问题。用户通过 answer 提供问题编号与布尔值，可用 reject 终止。无法区分时不得交付。唯一方案可用 preview 展示实际行为变化、文件差异和约束，再经独立用户确认调用 approve 返回文件集。仅适用于列明的样例和候选，无法保证穷尽业务目标。

## MS-081 · 有限决策实验

发行包内另附 Bash 命令 `./tenon-explore --lower policy.ten` 与 `./tenon-explore --run policy.ten [模块文件 ...]`。前者打印通过构建的降级源码，后者运行可信代码。两者都由 Tenon 编写的 decision 前端生成候选程序。

```tenon
module policy
decision {
    choose units = [2,4,6];
    observe price = units + units;
    require affordable = price < 10;
}
```

每个组合输出一行，按声明顺序用制表符分隔命名选择、观测、各项判定和最终合取。1 至 4 个严格递增的 0 至 255 整数列表，至多 256 个组合。至少一个 U64 观测和一个 Bool 契约。检查限于列出的输入，导入模块须可信、确定、无输出。基础 build 不直接接受 decision 块。实验语法在 1.0 前保持可调整。

## MS-082 · 普通函数验证实验

将以下源码保存为 rates.contract，执行 `./tenon-contract --run auto rates.contract`。使用 `all` 枚举 0 到 255，或以 `59,60,61` 指定输入。改用 `--lower` 查看生成的验证程序。额外依赖文件按顺序附加在命令末尾。

```tenon
module rates
pub fn member(n: U64) -> U64
    ensures ceiling = result < 7;
{
    if n < 60 { return 6 }
    return 0
}
```

每个扩展文件支持一个公开的一元 U64 函数附加命名后置条件。auto 只分析目标函数体内形如 if 参数 < 常量 的直接比较，也接受反向、== 和 !=。生成域端点与各阈值及相邻点，遇到调用、括号或不支持的分支形态时自动回退到 0–255 枚举。后置条件本身不参与输入生成。结果只覆盖列出的输入，不保证所有 U64 值成立。

tenon-contract 和 tenon-explore 在执行前沿链接结果检查可达业务调用，拒绝 I/O、编辑、循环及无法确认的调用。仍仅运行可信程序。行为证据中 false 表示契约失败，命令非零退出表示验证过程失败。1.0 前语法和范围继续调整。

## MS-083 · 全域验证与反例摘要

```bash
./tenon-contract rates.contract
./tenon-contract --full rates.contract
./tenon-contract --prepare run1 rates.contract
./tenon-contract --repeat run1
./tenon-contract --repeat run1 --full
```

省略选项时始终执行 0–255 的全部 256 个输入。第一行报告检查数和失败输入的并集大小，后续每个失败契约一行，sample 为最小失败输入，ranges 是排序去重的闭区间列表，单点直接写数字。--full 显示完整 TSV。原有 --run 和 --lower 保留。

--prepare 在新目录保存通过纯度检查的原生验证程序、已降级源码快照和摘要。--repeat 只重跑该快照，源码修改后需重新准备到新目录。校验用于发现意外变化，只使用可信目录。不要运行来源不明的原生程序。无隐式持久缓存。非零退出表示过程失败，成功退出仍需查看 failed。

## MS-084 · 常驻验证和结构化事实

```bash
./tenon-contract --json rates.contract
./tenon-contract --prepare run2 rates.contract
./tenon-contract --repeat run2 --json
printf 'run\nrun\nstats\nquit\n' | ./tenon-contract --session run2
```

新快照支持会话，旧快照仍可用 --repeat。进程核对私有副本后输出含 ready、pid 和降级源码包摘要 snapshot 的一行 JSON。每个 run 都重新执行全部 256 个输入，直接返回 JSON 对象。failed 是不同失败输入数，contracts 是失败契约名到闭区间对数组的映射。stats 返回 pid 和成功次数 runs。quit 或完整行后的 EOF 正常结束。每个请求为一行 ASCII，响应按顺序逐行读取。计算异常关闭会话，调用者必须检查退出码，不能把缺失响应视为成功。源码更新后请准备新快照并重开会话。

会话仅在显式启动时存在。只执行可信程序。业务、纯度审计、区间归并和 JSON 生成由 Tenon 实现。C 宿主负责进程循环、缓冲输出及协议。已生成的 encode.o 与本机平台和当前自举 ABI 绑定，需与同包编译器一起使用。

## MS-085 · 显式增量契约会话

在上述 rates.contract 示例上运行 `./tenon-contract --incremental rates.contract`，其他模块按文件顺序附加。此模式使用 /usr/bin/perl、JSON::PP、Digest::SHA、Encode 和 File::Temp。没有常驻服务或持久缓存自动开启。

首行是 revision 1 的全域结果。随后每行输入一个 JSON 请求。例如修改磁盘后发送 `{"op":"refresh","base":1}`，或者直接提交完整 UTF-8 源文件内容 `{"op":"edit","base":1,"files":{"0":"module rates pub fn member(n: U64)->U64 ensures ceiling = result < 7; { return 8 }"}}`。文件编号从零开始。提交只在会话内生效，refresh 会以磁盘内容覆盖会话副本。用 `{"op":"status"}` 读取当前已接受版本，EOF 结束。

每次基于当前 revision 提交。plan 列出受影响函数、失效契约、实际执行及复用项。facts 等同全量 JSON，delta 以契约名给出 added、resolved、persisting 和 retired 的闭区间。删除契约不算修复。失败返回 error 和原 revision，诊断在标准错误。快照文件列表固定，需增加模块时重新打开。仅对可信项目使用。

## MS-086 · 共享检查结果与原生规划

--incremental 的调用方式保持不变。每份变化的源码由自举前端一次生成已检查节点记录和 C。审计与依赖提取读取同份节点，Tenon 的 plan 模块负责跨版本失效、执行选择和区间差分。只在有契约需执行时编译这份 C，并由运行时选择哪些谓词求值。每次变更仍检查整个程序。临时节点记录随请求清理，默认关闭增量验证和持久缓存。兼容性实验延续至 1.0 前。

## MS-087 · 常驻语义内核

显式 --incremental 会话启动一次 kernel，额外使用 Perl 标准模块 IPC::Open2 和 IO::Handle。Tenon 管理版本、摘要判定和双槽提交。宿主按请求读文件或接收内存编辑。同内容请求只推进版本，复用证据，无新临时文件或进程。变化时复用上一版已验证的声明和依赖边索引，仍完整执行前端检查。失败不提交，内核失联请重新打开。关闭会话后释放两槽，增量验证与持久缓存仍默认关闭。

可在解压根目录用 `bash bootstrap/product/worker.sh .` 重建 kernel。此命令会写入 plan.c 并在成功后删除它，建议使用新解压的副本。

## MS-088 · 编辑后的源码打包

显式增量验证的检查路径使用自举的 frames 一次读入策略、证据输出模块和业务文件。每份快照使用四字节小端长度和原始文件内容，包含长度字段的总量上限为 1 MiB。每次变化仍完整执行语义检查，包外无需安装其他工具。仅需重验时才用 Clang -O1 构建临时程序。增量验证与持久缓存仍默认关闭。

在解压目录运行以下命令重建打包工具。

```bash
./tenon build bootstrap/{lexer,header/header,names/names,tree/tree}.ten bootstrap/product/frames.ten --entry frames.start -o rebuilt
cmp frames rebuilt
```

## MS-089 · 复用会话内的原生程序

`./tenon-contract --incremental --reuse-native main.ten` 显式开启。仅适用于可信项目。与普通增量模式共用快照、事务与输出协议。每次变化照常检查。对支持的 C 标量字面量声明，验证器将值与程序结构分开，在新的子进程里运行已编译的相同结构。当前快照、执行掩码与结构标识不匹配会拒绝执行。只保留最近四个已成功提交的临时程序，正常关闭会话时释放。不跨会话共享，不开启持久缓存。未命中可能增加开销，去掉 --reuse-native 即回到原路径。
