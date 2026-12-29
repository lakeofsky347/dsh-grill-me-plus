<div align="center">

<img src="./icon.svg" alt="Grill Me Plus" width="76" />
<h1>Grill Me Plus</h1>

<p><strong>Turn fuzzy ideas into a confirmable design spec — one dependency-ordered decision at a time, with verified public research inside DeepSeek Harness.</strong></p>

<p>
  <a href="https://github.com/lakeofsky347/dsh-grill-me-plus/releases/latest"><img src="https://img.shields.io/github/v/release/lakeofsky347/dsh-grill-me-plus?style=flat-square" alt="Release" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" alt="License: MIT" /></a>
  <a href="https://github.com/lakeofsky347/dsh-grill-me-plus/stargazers"><img src="https://img.shields.io/github/stars/lakeofsky347/dsh-grill-me-plus?style=flat-square" alt="Stars" /></a>
</p>

<p>
  <a href="./README.md">简体中文</a> · <strong>English</strong>
</p>

<p>
  <a href="#-quick-start">Quick Start</a> ·
  <a href="#-why-grill-me-plus">Why</a> ·
  <a href="#-features">Features</a> ·
  <a href="#-how-it-works">How It Works</a> ·
  <a href="#-roadmap">Roadmap</a>
</p>

</div>

---

## ⚡ Quick Start

Run it in under 30 seconds — zero extra config, reusing your existing DeepSeek Harness (DSH) model and web search setup:

1. **Install the plugin:** Open **Plugins → Add plugin** in DSH and paste the latest release package URL (or select a local clone of this repo):

   ```text
   https://github.com/lakeofsky347/dsh-grill-me-plus/releases/download/v1.1.0/dsh-grill-me-plus-1.1.0.tgz
   ```

2. **Start an interview:** Send a command in a DSH chat session (supports both the default **Agent Mode** and **Legacy Mode**):

   ```text
   # Default mode: runs background public research only when facts could change a recommendation
   /grill-me-plus Add rate limiting to the bookmarks API

   # Deep mode: actively checks counterexamples, edge limits, and known failure modes
   /grill-me-plus --deep Evaluate migrating cron jobs to a message queue

   # Offline mode: uses local project context only; makes zero external web calls
   /grill-me-plus --offline Design the rollback strategy for export jobs
   ```

**Expected output:**

```text
[Card 1/4 · Rate-limit Scope] Should a user's mobile and desktop sessions share one quota?
  ● Share quota per user ID across devices (Recommended)
    └ Prevents trivial multi-device bypass and matches the existing bookmark auth model.
  ○ Count per device / IP independently
  ○ Custom answer / Skip (keep as open question)

  → Your reply: Share per user, but limit writes only for now. Final req/min threshold TBD after load tests.
  ↳ State update: Settled "Rate-limit Scope", deferred "Write Threshold", moving to "Over-limit Response"…

──────────────────────────────────────────────────────────────
[Final Handoff · Markdown Decision Draft]
  - Goal: Add write rate limiting to protect core bookmarks API endpoints
  - Decisions: Shared per-user quota across devices; writes only (reads unaffected); return 429 + Retry-After
  - Open items: Exact per-minute write cap (pending load testing)
  - Sources: RFC 9110 §10.2.3 (verbatim excerpt verified)

[Confirmation Card] Confirm the decisions (Recommended)  |  Request changes
```

---

## 🎯 Why Grill Me Plus?

Asking an AI to design a feature usually hits one of two traps: either it makes silent assumptions and starts editing files immediately, or it dumps a wall of eight unfocused questions that mix foundational choices with minor details.

- **Problem:** Debating details before settling prerequisites (e.g., picking a requests-per-minute cap before deciding per-user vs. per-team scoping) forces entire design threads to be redone.
- **Gap:** Ad-hoc chat and prompt-only interview skills rely entirely on soft prompt compliance — changing an earlier answer leaves stale downstream assumptions, external research risks hallucinated citations or stalls the chat, and nothing stops the model from modifying code prematurely.
- **Fix:** `Grill Me Plus` turns design interviews into a native, **read-only state-machine protocol** in DSH — enforcing a decision dependency graph, blocking write tools until confirmation, and running isolated background research with programmatic verbatim-excerpt verification.

| Capability | Ad-hoc AI Chat | Prompt-only Interview Skills | **Grill Me Plus** |
| :--- | :---: | :---: | :---: |
| One question at a time + native choice card with rationale | ❌ | ⚠️ | ✅ |
| Explicit decision DAG + automatic downstream reopen on changes | ❌ | ❌ | ✅ |
| Enforced read-only guard (blocks file edits until confirmed) | ❌ | ❌ | ✅ |
| Isolated background research + verbatim citation verification | ❌ | ❌ | ✅ |
| Zero extra config; reuses existing DSH model & web search | ✅ | ✅ | ✅ |

---

## ✨ Features

- **Dependency-ordered, one card at a time** — Maps decision prerequisites first and presents a single DSH native choice card with a leading recommendation and trade-off rationale (automatically falling back to chat Q&A when native cards are unavailable).
- **Change your mind without stale assumptions** — Revising an earlier decision automatically reopens every dependent downstream choice and invalidates outdated research; skipped questions stay cleanly tracked as open items.
- **Isolated background research with verified excerpts** — Spawns a read-only researcher subagent only when public facts could change a recommendation so you can keep answering independent questions; every citation is verified verbatim against fetched pages or search snippets, with local paths and credentials stripped automatically.
- **Hard read-only guardrails until sign-off** — Locks the session to read-only tools while inspecting your codebase, then delivers a structured Markdown spec (goals, settled decisions, constraints, open items, and sources) for explicit confirmation before implementation starts in a separate turn.

---

## 🏗 How It Works

```mermaid
flowchart LR
    A["Topic"] --> B["Read Repo & Build Decision DAG"]
    B --> C["Native Single-Choice Card"]
    B -.->|Needs external facts| D["Isolated Researcher & Excerpt Verifier"]
    D -.->|Verified evidence| C
    C --> E["Markdown Decision Draft"]
    E -->|Request changes| C
    E -->|Confirmed| F["End Read-Only Interview"]
```

A DSH session projection maintains the decision state machine (`grill_me_plan`) and read-only tool guard; whenever a decision depends on external facts, an isolated read-only subagent runs public queries and validates every submitted quote verbatim.

Inspired by [Google Antigravity's `/grill-me`](https://antigravity.google/docs/commands/grill-me.md) single-question recommendation cards and [Matt Pocock's Grilling skill](https://github.com/mattpocock/skills/blob/main/skills/productivity/grilling/SKILL.md) for dependency-ordered questioning.

---

## ⚙️ Commands & Research

Type `/` in the DSH chat input to pick a command:

| Command / Flag | Mode | Description |
| :--- | :--- | :--- |
| `/grill-me-plus [topic]` | `auto` (default) | Start an interview; triggers background research only when public facts could change a recommendation. Prompts for a topic if omitted. |
| `/grill-me-plus --deep [topic]` | `deep` | Deep research mode: cross-checks counterexamples, version limits, and common failure modes. |
| `/grill-me-plus --offline [topic]` | `offline` | Offline mode: disables all external web research while still inspecting local repository files. |
| `/grill-me-plus-status` | — | Show interview phase, settled decision count, active question, and background research status. |
| `/grill-me-plus-stop` | — | Stop the active interview immediately and cancel all running research tasks. |

**Built-in budget, privacy, and compatibility guardrails:**

- **Research budget:** Up to **2** concurrent and **12** total research tasks per interview; each task is capped at **90s**, **3** web searches, and **8** total web calls. Verified evidence is cached per session for **7 days**.
- **Privacy & sources:** Public research uses your configured DSH model and Web Search Provider. Outbound queries automatically strip local paths, emails, and credentials; direct fetches are restricted to a built-in allowlist of established first-party HTTPS docs, while other sites contribute attributed search snippets only.
- **Compatibility:** No hard-pinned DSH version range — supports both the default **Agent Mode (PTC)** and **Legacy Mode**, keeping the internal research preset hidden from the mode picker (`availability: hidden`), across DSH releases that preserve the preset, command, tool guard, session projection, and native question-card interfaces ([all releases](https://github.com/lakeofsky347/dsh-grill-me-plus/releases)).

<details>
<summary>💡 How do I dismiss, reopen, or cancel a question card blocking the chat input?</summary>

Click the close button in the top-right corner of the card to dismiss it, then send `/grill-me-plus-stop` if you want to end the interview. To resume instead, click the reopenable question tool entry in chat history (older DSH presets without card reopen support cancel the interview when the card is closed).

</details>

---

## 🗺 Roadmap

- [x] **v1.0.0** — Decision DAG, native single-choice cards, isolated public research, and Markdown decision drafts
- [x] **v1.0.1** — Removed fixed DSH version constraint for broader cross-version compatibility
- [x] **v1.1.0** — Added DSH Agent Mode (PTC / `run_code`) support, hidden research preset (`availability: hidden`), and final JSON output verification for research subagents
- [ ] **Voice input** — Answer design questions via speech
- [ ] **Full-duplex voice interviews** — Natural real-time spoken design walkthroughs *(PRs & ideas welcome!)*

---

## 🤝 Contributing

Issues and PRs are welcome! Feel free to open an [issue](https://github.com/lakeofsky347/dsh-grill-me-plus/issues) or submit a Pull Request:

1. Fork the repo and create a branch from `main`.
2. Add or update tests and verify the suite passes locally:

   ```bash
   npm ci && npm test
   ```

3. Open a Pull Request describing before/after behavior (for interview flow changes, include the trigger command and a sanitized transcript snippet).

---

## 📄 License

[MIT](./LICENSE) © 2026 [SkyLake (lakeofsky347)](https://github.com/lakeofsky347)

---

<p align="center">
  If Grill Me Plus saved you a redesign or a wasted sprint, consider giving it a ⭐!
</p>
