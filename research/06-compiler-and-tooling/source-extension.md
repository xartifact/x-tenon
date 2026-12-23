# Tenon 源码短扩展名评估

2026-12-23 · US-702 · TASK-2188 · 选型时尚未改名。[0.2.0](../../CHANGELOG.md) 已迁移仓库中的 92 份旧源码。语言名 Tenon、产品名 x-tenon、命令 tenon 均保持原样。

**建议优先试用 `.ten`。若限定两字符，选 `.xt`。** Tenon 可以独立于 X-Artifact 使用。前三个字母能从文件名直接联想到语言，`parser.ten` 与 `tenon build` 的对应关系也比 `parser.xt` 清楚。另一条思路是用 `.xtn` 强调产品族，比 `.xt` 更能区分 Tenon，但需要记住缩写规则。字符数不能直接换算为模型 Token 数，本次没有测量模型分词。

## 选型结果 · US-704 / TASK-2192

用户选定 `.ten` 为首选。其余七个短后缀与旧 `.tenon` 均可在显式输入与包清单中混用。[新示例](../../compiler/examples/main.ten)使用首选后缀。以下为决策前的评估记录。

## 占用与取舍

扩展名可以共用。优先规避会在同一代码仓库中出现的其他源码、测试与配置格式，其次考虑编辑器内置匹配，最后考虑领域软件的专用数据文件。未发现登记不等同全球未使用。

| 文件名 | 优势 | 已查到的用途与风险 |
|---|---|---|
| `main.ten` | Tenon 前三字母，易读易拼，独立品牌清晰 | [Steema TeeChart .NET](https://www.steema.com/docs/teechart/net/tutorials/html/TeeChartProNetTutorialsContentsTutorial12-ExportingandImportingCharts.htm) 图表模板。与源文件共存时要区分模板目录。 |
| `main.xt` | x-tenon 两个首字母，短且符合产品命名 | [Xdebug](https://xdebug.org/docs/trace) 默认跟踪文件后缀，[Xpect](https://www.xpect-tests.org/) 用于 `mytest.dmodel.xt` 等测试文件。全仓库 `**/*.xt` 会同时匹配这些文件。 |
| `main.xtn` | X 加 Tenon 的首尾字母，产品族识别度高 | [格式目录](https://datatypes.net/ext/xtn) 列出 OSLib Program。未获上游确认，保留为弱证据。 |
| `main.tnn` | Tenon 去掉元音，保留辅音顺序 | [File.org](https://file.org/extension/tnn) 只有用户提交的 Tree Notes 关联，未核实。容易漏掉一个 n，误写成已有源码格式 `.tn`。 |
| `main.tn` | Tenon 首尾字母，不依赖产品前缀 | [Turn](https://www.turn-lang.dev/docs/modules) 和 [Tern](https://ternlang.dev/docs/cli.html) 均使用该源码后缀，另有 [LG 手机图片](https://fileinfo.com/extension/tn)。 |
| `main.te` | 两字母前缀，容易补全 | [GitHub Linguist](https://github.com/github-linguist/linguist/blob/ebda35ed17a8c60935e25f0a9845507b1417e479/lib/linguist/languages.yml#L7409) 已映射到 SELinux Policy，系统项目有共存风险。 |
| `main.xn` | x-tenon 的首尾字母 | [XMOS XTC](https://www.xmos.com/download/Describe-a-target-platform%28X8433B%29.pdf) 用于 XML 硬件平台描述，嵌入式工程可能共存。 |
| `main.t` | 最短 | Linguist 列入 Perl、Raku、Terra、Turing，本机 VS Code 内置 Perl 也匹配。 |

## 本地核验与迁移边界

- 在 [Linguist 固定提交](https://github.com/github-linguist/linguist/blob/ebda35ed17a8c60935e25f0a9845507b1417e479/lib/linguist/languages.yml) 检查扩展名条目，八项中仅 `.te` 和 `.t` 命中。本机 VS Code 1.148.0 的 95 份内置扩展清单中，仅 `.t` 命中 Perl。未覆盖第三方插件、用户配置和其他文件内容识别规则。这些检查不意味着 GitHub 或 VS Code 已支持 Tenon。
- macOS arm64 上对八个候选和现有 `.tenon` 分别执行 MS-088 独立 CLI 的两文件显式路径 check、build 及运行，九组均成功并返回 42。复现时在 compiler 目录执行以下命令。
- 当前工作区按 `rg --files -g '*.tenon' -g '!**/target/**'` 统计为 92 个文件，其中 architecture 35 个、compiler 57 个。[差分测试收集器](../../compiler/bootstrap/differential.rs#L72) 只扫描 tenon，[自举脚本](../../compiler/bootstrap/emit/selfhost.sh) 也列有固定路径。改名需覆盖测试收集、包清单、脚本、文档及编辑器配置，避免测试被静默漏扫。保留历史实验原始记录。
- 试用期建议新示例仅使用一个短后缀，旧 `.tenon` 继续兼容。通过显式源清单或限定源码目录发现文件，避免仅凭扩展名遍历整个仓库。编辑器可在提供 Tenon 语言支持后按[工作区文件关联](https://code.visualstudio.com/docs/languages/overview)配置。此次未修改源码发现规则或语言规范。

```bash
set -eu
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
cli=target/ms88/tenon-cli/tenon
for ext in ten xt xtn tnn tn te xn t tenon; do
  echo 'module app import math pub fn start() -> U64 { return math.answer() }' >"$d/main.$ext"
  echo 'module math pub fn answer() -> U64 { return 42 }' >"$d/math.$ext"
  "$cli" check "$d/main.$ext" "$d/math.$ext" --entry app.start --format json
  "$cli" build "$d/main.$ext" "$d/math.$ext" --entry app.start -o "$d/run-$ext"
  rc=0
  "$d/run-$ext" || rc=$?
  test "$rc" = 42
done
```
