<div align="center">

<img src="./icon.svg" alt="" width="80" />
<h1>Grill Me Plus</h1>

<p><strong>在 DeepSeek Harness 里一次讨论一个设计问题，把提案整理成一份可确认的 Markdown 决策稿。</strong></p>

<p>
  <a href="https://github.com/lakeofsky347/dsh-grill-me-plus/releases/latest"><img src="https://img.shields.io/github/v/release/lakeofsky347/dsh-grill-me-plus?style=flat-square" alt="最新版本" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" alt="MIT 许可证" /></a>
  <a href="https://github.com/lakeofsky347/dsh-grill-me-plus/stargazers"><img src="https://img.shields.io/github/stars/lakeofsky347/dsh-grill-me-plus?style=flat-square" alt="GitHub Stars" /></a>
</p>

<p>
  <a href="#-快速开始">快速开始</a> ·
  <a href="#-为什么用-grill-me-plus">为什么用</a> ·
  <a href="#-功能">功能</a> ·
  <a href="#-工作流程">工作流程</a> ·
  <a href="#-命令与研究模式">命令与研究模式</a> ·
  <a href="#-路线图">路线图</a>
</p>

</div>

> **访谈示例**　给书签 API 加上限流
>
> **Grill Me Plus**　同一用户在手机和电脑上访问时，两个设备要共用额度吗？
>
> **你**　共用，但先只限制写入。每分钟的上限等压测后再定。
>
> **决策稿摘录**　写入请求按用户 ID 跨设备计数。读取请求不受影响。每分钟写入上限待压测后确定。

---

## ⚡ 快速开始

1. 打开 DeepSeek Harness（DSH）的 **Plugins → Add plugin**，粘贴下方安装包地址。也可以选择克隆到本地的项目目录。

   ```text
   https://github.com/lakeofsky347/dsh-grill-me-plus/releases/download/v1.0.1/dsh-grill-me-plus-1.0.1.tgz
   ```

2. 在 DSH 标准预设的聊天输入框中发送一条命令。

   ```text
   /grill-me-plus 给书签 API 加上限流
   ```

3. 在提问卡里选择答案、补充自己的想法，或跳过暂时拿不准的问题。访谈结束时，在聊天里审阅决策稿，选择 **确认决策稿** 或 **需要修改**。

确认后，决策稿留在聊天中。要开始实施，请在下一条消息中另行提出。跳过审阅会保留未确认的草稿。

[查看最新发布包](https://github.com/lakeofsky347/dsh-grill-me-plus/releases/latest) · 插件没有锁定 DSH 版本，实际兼容性取决于目标版本提供的预设、命令、工具和会话接口。

---

## 🎯 为什么用 Grill Me Plus？

“每分钟允许多少次请求？”听起来很具体，但同一个数字用在每位用户、每台设备或整个团队上，影响完全不同。Grill Me Plus 会先问清额度归谁，再讨论上限。中途改主意时，它会重新检查受影响的答案。

| 访谈中的变化 | 接下来会发生什么 |
| :--- | :--- |
| 从按用户限流改为按团队限流 | 重新讨论团队共享额度和上限，保留与计数方式无关的决定。 |
| 还没有压测结果 | 把上限列为待定项，继续讨论超限时客户端如何处理。 |
| 想确认客户端是否支持某种重试策略 | 按需查阅公开文档，在决策稿中标明出处和仍需核实的部分。 |

---

## ✨ 功能

- **一次一题** — 提问卡把推荐答案放在首位，并说明理由和其他选项的取舍。提交后才记录选择。卡片不可用时，访谈会在聊天里继续。
- **随时修订** — 修改前置决策后，插件会重新讨论受影响的问题，并重新核实相关资料。跳过的问题保留为待定项。
- **边查边聊** — 研究员在后台核实公开资料时，你可以继续讨论其他独立问题。研究结果会区分网页原文、搜索摘要和研究员的判断。
- **只读访谈** — 插件可以查阅当前项目，访谈期间不会修改项目文件。决策稿汇总目标、已定事项、约束、待定项和相关来源。

---

## 🏗 工作流程

```mermaid
flowchart LR
    A[提出主题] --> B[查阅项目并梳理决策依赖]
    B --> C[逐题讨论]
    B -->|需要外部证据| D[核实公开资料]
    D --> C
    C --> E[审阅决策稿]
    E -->|需要修改| C
    E -->|确认| F[结束访谈]
```

设计参考了 [Google Antigravity 的单题访谈](https://antigravity.google/docs/commands/grill-me.md) 和 [Matt Pocock 按依赖顺序追问的访谈方法](https://github.com/mattpocock/skills/blob/main/skills/productivity/grilling/SKILL.md)。

---

## ⚙ 命令与研究模式

在聊天输入框输入 `/` 可选择命令。省略主题时，插件会先问你想讨论什么。

| 命令 | 用途 |
| :--- | :--- |
| `/grill-me-plus 主题` | 开始访谈。默认仅在公开事实可能改变建议时开展研究。 |
| `/grill-me-plus --deep 主题` | 深入查找反例、适用限制和失败场景。 |
| `/grill-me-plus --offline 主题` | 跳过 Web 研究，仍可查阅本地项目资料。 |
| `/grill-me-plus-status` | 查看已回答的决策数、当前问题和研究进度。 |
| `/grill-me-plus-stop` | 结束当前访谈。 |

**研究范围与用量**

公开研究会发起额外的模型请求，并使用 DSH 配置的 Web Search Provider。对外查询只应包含公开信息。`--offline` 只关闭 Web 研究，访谈仍使用 DSH 配置的模型。

每场访谈最多同时运行 2 个研究任务，累计最多 12 个。单个任务限时 90 秒，最多发出 8 次 Web 请求，其中搜索最多 3 次。研究证据按会话保留 7 天。

<details>
<summary>提问卡占用输入框时，如何收起或结束访谈？</summary>

点击卡片右上角的关闭按钮，再发送 `/grill-me-plus-stop` 即可结束访谈。若想继续，可从聊天记录中带有重开标识的提问工具行恢复卡片。部分旧版预设没有重开入口，关闭卡片会直接中止访谈。

</details>

---

## 🗺 路线图

- [x] v1.0.0 · 逐题访谈、公开资料研究和 Markdown 决策稿
- [x] v1.0.1 · 移除固定的 DSH 版本约束
- [ ] 语音输入
- [ ] 全双工语音访谈

---

## 🤝 参与贡献

欢迎[反馈问题](https://github.com/lakeofsky347/dsh-grill-me-plus/issues)或提交 Pull Request。

1. Fork 仓库，从 `main` 创建分支。
2. 为行为变更补充测试，在项目根目录运行以下命令。

   ```bash
   npm ci
   npm test
   ```

3. 在 Pull Request 中说明改动前后的行为。涉及访谈流程时，请附上能复现问题的命令和脱敏后的对话片段。

---

## 📄 许可证

[MIT](./LICENSE) © 2026 [SkyLake (lakeofsky347)](https://github.com/lakeofsky347)

---

<p align="center">如果 Grill Me Plus 帮你理清了一个方案，欢迎在 <a href="https://github.com/lakeofsky347/dsh-grill-me-plus">GitHub</a> 上点个 ⭐。</p>
