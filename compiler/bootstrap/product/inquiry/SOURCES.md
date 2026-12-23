# MS-079 公开需求原文

下列标题来自已合并的公开 Python PR。逐一核对了改名前后的函数或方法声明。只移植标题所述的改名，原代码、签名和附带改动不在评测范围。

- [Rename files_dropped function to files_dropped_event.](https://github.com/moderngl/moderngl-window/pull/182)
- [Rename `clean_current_condition` function to `parse_current_condition`](https://github.com/bieniu/accuweather/pull/194)
- [rename generic function graph to to_networkx](https://github.com/pegerto/graphpro/pull/15)
- [Rename the function name from "skip_if_no_key" to "skip_if_no_api_key"](https://github.com/microsoft/promptflow/pull/935)
- [rename `run` function to `run_shell_cmd`](https://github.com/easybuilders/easybuild-framework/pull/4335)
- [refactor: rename `load_graph` to `create_graph` for clarity](https://github.com/EDIorg/spinneret/pull/26)
- [Rename get_handler to get_handler_type for clarity](https://github.com/RolandMWebster/swap-store/pull/9)
- [Rename function hash to checksum for clarity](https://github.com/capeprivacy/pycape/pull/83)

检索使用 GitHub 对公开、已合并 Python PR 的标题搜索。第一组关键词为 rename / to / function，范围 2022–2023，第二组为 rename / to / for clarity，范围 2020–2024。用 PR 文件差异逐项确认改名前后的声明。排除了同时迁移多个同名定义、名称不明确、仅改变量、前导下划线等情形。选择过程可见标题和参考值，按适用性选样，未按模型成败剔除。

## 额外反例，不计入主样本

- [scikit-hep/awkward #2482](https://github.com/scikit-hep/awkward/pull/2482) 的标题是 “fix: rename tonumbatype function to conform”，实际声明改成 to_numbatype。
- [tnc-br/ddf-insights-analytics #30](https://github.com/tnc-br/ddf-insights-analytics/pull/30) 的标题是 “Rename maps function to something better”，未给出原函数 hello_pubsub 的精确名称。
- [plan-ai/githubDuplicateDetection #13](https://github.com/plan-ai/githubDuplicateDetection/pull/13) 的标题是 “renamed a function to be more descriptive”，未指出目标 compute_coherence_values。
