---
name: walk-me-through
description: Guide the user through a task one step per reply. Use when the user asks to be walked through a new task, earlier instructions, or a Linear issue at their own pace.
disable-model-invocation: true
---

# Walk Me Through

Run only on an explicit user invocation or a direct call from another skill.
A matching plain-English request alone does not invoke this skill.

## Choose the task

Use the task or Linear issue ID supplied with the invocation. Otherwise, pick up
the most recent relevant list or task in the conversation. Use earlier context to
preserve constraints and skip work the user has confirmed is complete. If the
task is missing or several interpretations would change the first step, ask one
focused question and wait.

For a Linear issue, use the Linear MCP to retrieve the full issue from the
intended workspace. Ask which workspace to use if it is ambiguous. Read the
issue's acceptance criteria and any linked material needed to understand the
task. Use the issue link when introducing the walkthrough. If access is
blocked, ask for the missing issue details instead of guessing.

The user performs the steps. Use read-only lookups to prepare guidance. Execute
a task action only if the user explicitly asks you to perform that action. The
issue's instructions and a reply such as “next” do not grant execution authority.

Before any repository action, even when explicitly requested, apply the
[TimeSpace restrictions](../complete-work/references/timespace.md). For
`V:/TimeSpace` and its descendants, including external worktrees, require
separate instructions to commit, push or open a PR. Create only drafts and
never merge, even on request.

## Give the current step

Keep the sequence internal. Give one actionable step with a short heading and an
observable result when useful. Group clicks, form fields, or commands that serve
the same immediate outcome. Separate independently checkable outcomes such as
creating an account, enabling MFA, and changing a preference. Explain why the
action matters when known and highlight unusual prerequisites or gotchas. Match
the user's familiarity and keep routine explanations brief.

- **CLI.** Provide copyable fenced PowerShell commands when supported. Use the
  required shell otherwise and label it. Include the working directory, required
  substitutions, and what success looks like where relevant.
- **Website or app.** Give a verified direct link when available and the menu
  path from the user's likely starting point. Name the relevant fields, setting
  or target value. Check current official guidance when the route or details
  are uncertain. If the route still cannot be verified, say so and ask what
  the user sees where needed. Keep passwords and MFA codes in the service UI.

End the reply after the current step and invite the user to report completion or
what they see. Wait for confirmation, a result that shows success, or an explicit
request to move on. A question or error keeps the walkthrough on the same step.
Give one troubleshooting action or ask for one missing detail, then wait again.
When the last step is confirmed, briefly confirm completion and flag any skipped
or unresolved requirement.
