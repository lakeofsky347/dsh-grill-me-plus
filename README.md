<div align="center">

<img src="./icon.svg" alt="Grill Me Plus" width="76" />
<h1>Grill Me Plus</h1>

<p><strong>把模糊想法聊成可确认的设计决策稿——在 DeepSeek Harness 里按依赖逐题追问，按需后台查证，先定方案再动代码。</strong></p>

<p>
  <a href="https://github.com/lakeofsky347/dsh-grill-me-plus/releases/latest"><img src="https://img.shields.io/github/v/release/lakeofsky347/dsh-grill-me-plus?style=flat-square" alt="Release" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" alt="License: MIT" /></a>
  <a href="https://github.com/lakeofsky347/dsh-grill-me-plus/stargazers"><img src="https://img.shields.io/github/stars/lakeofsky347/dsh-grill-me-plus?style=flat-square" alt="Stars" /></a>
</p>

<p>
  <strong>简体中文</strong> · <a href="./README.en.md">English</a>
</p>

<p>
  <a href="#-快速开始">快速开始</a> ·
  <a href="#-为什么用-grill-me-plus">为什么用</a> ·
  <a href="#-核心特性">核心特性</a> ·
  <a href="#-工作原理">工作原理</a> ·
  <a href="#-路线图">路线图</a>
</p>

</div>

---

## ⚡ 快速开始

30 秒上手——零额外配置，直接复用 DeepSeek Harness（DSH）现有的模型与搜索设置：

1. **安装插件**：打开 DSH 的 **Plugins → Add plugin**，粘贴最新发布包链接（或选择本地克隆目录）：

   ```text
   https://github.com/lakeofsky347/dsh-grill-me-plus/releases/download/v1.1.0/dsh-grill-me-plus-1.1.0.tgz
   ```

2. **开始访谈**：在 DSH 聊天输入框中发送命令（支持默认的**智能体模式**与**传统模式**）：

   ```text
   # 默认模式：仅在公开事实可能改变建议时，后台联网核实
   /grill-me-plus 给书签 API 加上限流

   # 深度模式：主动排查反例、适用边界与常见失败场景
   /grill-me-plus --deep 评估将定时任务迁移到队列的方案

   # 离线模式：仅结合当前本地项目上下文，不发任何外网请求
   /grill-me-plus --offline 梳理导出流程的回滚方案
   ```

**访谈效果预览：**

```text
[提问卡 1/4 · 限流维度] 同一用户在手机和电脑上访问时，限流额度如何计算？
  ● 按用户 ID 跨设备共享额度 (Recommended)
    └ 避免多端绕过，且与当前书签服务的账号体系一致。
  ○ 按单设备 / IP 独立计数
  ○ 自定义回答 / 跳过（保留为待定项）

  → 你的回答：共用，但先只限制写入；每分钟具体阈值等压测后再定。
  ↳ 状态机更新：已定「限流维度」，自动标记「写入阈值」为待定项，继续追问「超限响应策略」……

──────────────────────────────────────────────────────────────
[最终交付 · Markdown 决策稿]
  - 目标：为书签 API 增加写入限流，保障核心接口稳定性
  - 已定决策：按用户 ID 跨设备计数；仅限写入，读请求放行；超限返回 429 + Retry-After
  - 待定项：每分钟写入上限（待压测后确定）
  - 参考来源：RFC 9110 §10.2.3（已逐字核验原文摘录）

[确认卡] 确认决策稿 (Recommended)  |  需要修改
```

---

## 🎯 为什么用 Grill Me Plus？

让 AI 帮忙做技术设计时，常见两种耗时陷阱：要么 AI 还没问清前提就直接动手改代码，要么一口气抛出七八个杂乱问题，把底层假设和表面细节搅在一起。

- **痛点：** 前置决策没拍板就讨论细节（例如还没定「按用户还是按团队限流」，就先聊「每分钟几次」），往往聊完一轮全得推倒重来。
- **现有不足：** 普通对话和纯 Prompt 访谈技能全靠模型“自觉”——中途改主意时下游旧结论不会联动失效；查外部资料容易夹带幻觉引用或卡住主对话；也没有硬性边界阻止 AI 提前改写代码。
- **Grill Me Plus 的解法：** 把设计访谈做成 DSH 原生的**只读状态机协议**——用依赖图管控提问顺序，用工具守卫锁死写操作，并用隔离的后台研究员做摘录级核验，直到你显式确认决策稿再交付下一轮实施。

| 能力 | 直接与 AI 自由对话 | 纯 Prompt 访谈技能 | **Grill Me Plus** |
| :--- | :---: | :---: | :---: |
| 一次一题 + 原生单选卡（含推荐与取舍） | ❌ | ⚠️ | ✅ |
| 显式决策依赖图 + 改主意自动重审下游 | ❌ | ❌ | ✅ |
| 强制只读守卫（确认前禁止修改项目文件） | ❌ | ❌ | ✅ |
| 后台隔离查证 + 摘录逐字核验防幻觉 | ❌ | ❌ | ✅ |
| 零额外配置，复用 DSH 现有模型与搜索 | ✅ | ✅ | ✅ |

---

## ✨ 核心特性

- **按依赖逐题推进，告别问题墙** — 先梳理决策依赖图再按序提问，每张 DSH 原生卡片只聚焦一个关键抉择，首项给出推荐方案与理由并附清晰备选（无卡片环境自动无缝降级为聊天问答）。
- **随时反悔，自动联动重审** — 修改已确认的前置决策时，插件会自动重开所有受影响的下游问题并作废过期查证；暂时拿不准的问题可直接跳过，自动归入待定项。
- **后台隔离查证，拒绝幻觉引用** — 仅在公开事实可能改变建议时派出只读研究员子代理，查证期间可继续讨论其他独立问题；所有引用均经程序与原文或搜索摘要逐字核验，并自动脱敏本地路径与凭证。
- **强制只读护栏，先定方案再动手** — 访谈期间通过工具守卫锁定只读权限，可检索当前项目上下文但绝不修改文件；收尾时输出结构化 Markdown 决策稿（目标、已定决策、约束、待定项与来源），确认后由你在下一条消息另行发起实施。

---

## 🏗 工作原理

```mermaid
flowchart LR
    A["输入主题"] --> B["查阅项目 & 构建决策依赖图"]
    B --> C["原生单选卡逐题决策"]
    B -.->|需要外部事实| D["隔离研究员查证 & 摘录核验"]
    D -.->|回填可信证据| C
    C --> E["生成 Markdown 决策稿"]
    E -->|需要修改| C
    E -->|确认交付| F["结束只读访谈"]
```

主访谈通过 DSH 会话投影维护决策依赖图（`grill_me_plan`）与只读工具守卫；当某项决策依赖外部事实时，后台派发隔离的只读研究员子代理，仅用公开查询词检索并对引用摘录做程序化核验。

交互与方法论参考了 [Google Antigravity `/grill-me`](https://antigravity.google/docs/commands/grill-me.md) 的单题推荐卡片，以及 [Matt Pocock 的 Grilling 访谈法](https://github.com/mattpocock/skills/blob/main/skills/productivity/grilling/SKILL.md) 按依赖顺序逐层追问的设计思路。

---

## ⚙️ 命令与研究机制

在 DSH 聊天输入框输入 `/` 即可选择命令：

| 命令 / 参数 | 模式 | 说明 |
| :--- | :--- | :--- |
| `/grill-me-plus [主题]` | `auto`（默认） | 开始访谈；仅在公开事实可能改变建议时启动后台查证，省略主题会先询问讨论目标。 |
| `/grill-me-plus --deep [主题]` | `deep` | 深度查证模式：主动交叉核实反例、适用边界与常见失败场景。 |
| `/grill-me-plus --offline [主题]` | `offline` | 离线模式：完全禁用 Web 查证，仅结合当前本地项目上下文进行访谈。 |
| `/grill-me-plus-status` | — | 查看当前访谈阶段、已答决策数、当前问题与后台研究进度。 |
| `/grill-me-plus-stop` | — | 立即结束当前访谈，并取消所有进行中的后台研究任务。 |

**内置预算、隐私与兼容性边界：**

- **研究预算：** 单场访谈最多并行 **2** 个研究任务、累计 **12** 个；单任务限时 **90 秒**，最多 **3** 次搜索与 **8** 次 Web 请求，核验后的证据按会话保留 **7 天**。
- **隐私与来源：** 公开查证会使用 DSH 已配置的模型与 Web Search Provider；对外查询会自动过滤本地路径、邮箱与密钥等敏感字段，直接抓取限定在内置白名单的一手公开 HTTPS 文档站点，其余站点仅采纳带出处的搜索摘要。
- **版本兼容：** 插件未锁定固定 DSH 版本，兼容新版默认**智能体模式（PTC）**与**传统模式**，内置研究预设通过 `availability: hidden` 隐藏于模式选择器外；只要目标 DSH 版本保持预设、命令、工具守卫、会话投影与原生提问卡接口兼容即可使用（[查看全部发布包](https://github.com/lakeofsky347/dsh-grill-me-plus/releases)）。

<details>
<summary>💡 提问卡占住输入框时，如何收起、恢复或中止访谈？</summary>

点击卡片右上角关闭按钮即可收起卡片；如需结束整场访谈，随后发送 `/grill-me-plus-stop`。若想继续回答，可点击聊天记录中带重开标识的提问工具行恢复卡片（部分旧版 DSH 预设不支持重开，关闭卡片会直接中止访谈）。

</details>

---

## 🗺 路线图

- [x] **v1.0.0** — 决策依赖图、原生单选卡访谈、隔离式公开资料查证与 Markdown 决策稿
- [x] **v1.0.1** — 移除固定 DSH 版本约束，提升跨版本兼容性
- [x] **v1.1.0** — 适配 DSH 新版智能体模式（PTC / `run_code`）、隐藏内部研究预设（`availability: hidden`）并迁移至子代理最终 JSON 输出核验
- [ ] **语音输入** — 支持语音口述回答设计问题
- [ ] **全双工语音访谈** — 更自然的实时对话式方案推演 *(欢迎 PR 与讨论)*

---

## 🤝 参与贡献

欢迎提交 [Issue](https://github.com/lakeofsky347/dsh-grill-me-plus/issues) 或 Pull Request！

1. Fork 本仓库并从 `main` 创建分支。
2. 为行为变更补充或更新测试，并确保本地测试通过：

   ```bash
   npm ci && npm test
   ```

3. 提交 Pull Request，简述改动前后的行为差异（若涉及访谈流程，建议附上复现命令与脱敏对话片段）。

---

## 📄 许可证

[MIT](./LICENSE) © 2026 [SkyLake (lakeofsky347)](https://github.com/lakeofsky347)

---

<p align="center">
  如果 Grill Me Plus 帮你少走了弯路，欢迎点个 ⭐ 支持一下！
</p>
