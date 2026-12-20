# 上游贡献规则与 Tenon 的治理选择

核对日期 2026-12-16。规则仅描述向特定项目或交流空间贡献时的约束，与本地开发、编译性能、第三方项目治理分别评价。

| 范围 | 官方原文摘录与来源 | 对 Agent 的含义 |
|---|---|---|
| rust-lang/rust、rust-lang/cargo 等已采纳仓库 | “conditionally allowed, when done with care.” [Rust Forge 政策及采纳名单](https://forge.rust-lang.org/policies/llm-usage.html) · [Cargo 更新记录](https://doc.rust-lang.org/cargo/CHANGELOG.html) | 有条件允许。区分辅助分析、生成贡献、议题与互动。生成变更的作者须满足测试、理解和披露等条款，涉及健全性的改动有额外限制。具体以目标仓库为准。 |
| Zig 在 Codeberg 的 ziglang 组织、Libera.chat 的 #zig 频道及项目开发 Zulip | “No LLM-generated content, whether it be code or prose.” [Zig 行为准则](https://ziglang.org/code-of-conduct/) | 所列空间还禁止改述、润色和翻译等 LLM 用法。独立社区可自行制定规则。 |

[Rust 团队的说明](https://blog.rust-lang.org/inside-rust/2026/08/05/rust-langrust-is-adopting-an-llm-policy/)把评审负担、作者责任和沟通质量列为政策动因。不能把特定仓库的条款扩大到所有用 Rust 或 Zig 编写的软件。本次只在本地构建和验证，未向上游发送内容。

**Tenon 建议**。允许 Agent 参与生成和验证，要求可追溯的负责人、可复现命令、测试结果与未验证假设。对内存安全、编译器优化、证明内核及包来源变更增加领域评审。用贡献质量与评审成本评估治理，用编译时延、产物正确性与空间衡量工具链。两套指标独立记录。
