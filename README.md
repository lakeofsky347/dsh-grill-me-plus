# Grill Me Plus

在 DeepSeek Harness（DSH）里把一个提案聊成可以确认的决策稿。访谈先梳理决策依赖，再逐题讨论。每题给出推荐答案和取舍。需要核实外部事实时，可以查阅公开来源。

## 安装到 DSH

本插件不声明固定的 `engines.dsh` 版本范围。它依赖 DSH 提供并保持兼容的核心接口，包括 skill 注册、tools 注册与 guard、session projections、commands、system prompt、subagents、web search/fetch，以及原生 `ask_user_question`。只要这些接口和字段保持兼容，插件就可以跨 DSH 版本使用。安装前仍建议在目标 DSH 版本运行随包测试。

在 DSH 打开 **Plugins → Add plugin**，粘贴发布包的 `.tgz` 下载链接，或选择本地项目目录。安装后，从 DSH 标准预设的聊天输入框开始访谈。[GitHub Releases](https://github.com/lakeofsky347/dsh-grill-me-plus/releases)

## 开始访谈

在标准预设的输入框里输入 `/` 并选择 `grill-me-plus`，或直接发送 `/grill-me-plus [--deep|--offline] 主题`。

```text
/grill-me-plus 给书签 API 加上按用户计数的请求限流
/grill-me-plus --deep 评估将定时任务迁移到队列的方案
/grill-me-plus --offline 梳理现有导出流程的回滚方案
```

省略主题时，访谈先问你想讨论什么。可以用斜杠命令查询进度或结束访谈。

| 命令 | 用途 |
| --- | --- |
| `/grill-me-plus-status` | 查看当前访谈进度 |
| `/grill-me-plus-stop` | 结束当前访谈 |

DSH 原生提问卡每次显示一题。首项是预选的推荐答案，提交后才算作你的选择。你也可以选择其他选项、填写自定义答案或跳过。跳过的决策保留为待定项。卡片不可用时，访谈会在聊天中提出同一道题。修改已经回答的决策时，依赖它的选择会重新进入访谈。

展开的卡片占用输入框。点击右上角关闭后，可以从聊天记录中的提问工具行重新打开带标识的卡片。要结束整场访谈，收起卡片后发送 `/grill-me-plus-stop`。部分旧版预设的卡片没有重开入口，关闭会直接中止访谈。

访谈收尾时，聊天中会显示 Markdown 决策稿，请你确认或修订。稿件包含目标、已确认决策、约束、待定项和相关来源。跳过审阅会保留未确认的决策稿。实施请另行发起。

## 公开资料研究

- 默认模式会按需要核实可能影响决策的公开事实。
- `--deep` 会进一步寻找反例、适用限制和失败场景。
- `--offline` 跳过 Web 研究，仍可读取当前项目的本地资料。

主访谈沿用 DSH 标准预设。只读研究员通过独立预设发起额外的模型请求，并复用 DSH 配置的 Web Search Provider。对外查询只应包含公开信息。研究员可抓取一组公开的一手 HTTPS 来源，其他站点可使用检索返回的来源摘录。知识库记录链接、出处、核验过的摘录和查阅时间，并区分页面正文、检索摘要和研究员综合判断。

每次访谈最多并行 2 个研究任务、累计 12 个任务。每个任务最多搜索 3 次、共 8 次 Web 请求、运行 90 秒。研究证据按会话保存 7 天。研究回报进入当前访谈的证据库，已打开的题继续等你回答。

语音输入和全双工语音访谈留待后续版本。

## 设计参考

- 一次一题与首项推荐的交互。[Google Antigravity 的 `/grill-me` 文档](https://antigravity.google/docs/commands/grill-me.md)
- 先解决前置决策，再进入它影响的分支。[Matt Pocock 的访谈技能原文](https://github.com/mattpocock/skills/blob/main/skills/productivity/grilling/SKILL.md)
