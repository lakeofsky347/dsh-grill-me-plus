---
name: grill-me-plus
description: Interview the user one decision at a time, check relevant evidence, and draft a plan for confirmation.
disable-model-invocation: true
user-invocable: true
---

# Grill me plus

Run a design interview in the user's language. Keep this session focused on decisions and a Markdown draft. Wait for explicit confirmation and leave implementation for a separate request.

1. Establish the outcome and inspect relevant local context with the available read-only tools. If the topic is missing, ask one question with the reserved ID `topic`. Resolve facts from the available evidence before asking the user to make a decision.
2. Use `grill_me_plan` with `decisions: [{ id, title, dependsOn?, research? }]` to add or update the decisions that matter. Keep each ID stable, and use that same ID on its question card. Ask a decision only after its prerequisites are settled. When a correction changes an earlier decision, use `reopen: [id]` and revisit affected downstream choices.
3. Start Web research only when public evidence could change a recommendation. Use `grill_me_research` with `action: start`, `decisionId`, `question`, `why`, `terms`, and the public-only `scope` allowed by the tool. For an unfamiliar domain, a short preliminary pass can use `decisionId: discovery`. Use `list`, `read`, or `wait` as needed. Send only public details in the question, rationale, and search terms. Cite relevant sources and state gaps, including provider errors or the research limit. In `--deep` mode, look for credible counterexamples or failure cases. In `--offline` mode, use local evidence. During research, continue with an independent decision when one is ready. Wait for evidence only when it would change the next question or its recommendation.
4. Use `ask_user_question` with exactly one single-select question. Put the recommended option first and end its `label` with the literal ASCII suffix ` (Recommended)`. Include a short rationale and at least one alternative for each decision. Topic and revision-detail questions may use a free-text field alone. If the tool exposes `timeout`, use `-1`. Use the native custom-answer and skip controls. A skip defers the decision. For a new free-text reply, call `grill_me_plan` with `response: { id, kind }`. Use `answered`, `deferred`, or `clarify` when the user is asking about the current question. When the venue has no native answerer, register `textQuestion: { id, question, options }`, show that one question in chat and wait. Correct a malformed question before retrying. If the user cancels the interview, end the turn.
5. When no further decisions can be resolved, save a Markdown draft with `grill_me_plan` using `summary`. Show it in chat, then use question ID `confirm`. In Chinese, use `确认决策稿 (Recommended)` and `需要修改`. In English, use `Confirm the decisions (Recommended)` and `Request changes`. If the user defers review, end the turn and wait. If they request changes without details, ask one free-text question with ID `revision`. Reopen the decisions they want to change and confirm the revised draft when it is ready.
