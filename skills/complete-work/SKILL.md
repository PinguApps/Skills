---
name: complete-work
description: Implement supplied work in an isolated branch/worktree, commit coherent chunks, verify and review it with the shared model policy before opening a PR, then finish CI/feedback and merge unless human review or a manual handoff was requested.
disable-model-invocation: true
---

# Complete Work

Run only on an explicit user invocation or a direct call from another skill.
A matching plain-English request alone does not invoke this skill.

> **TimeSpace overrides all workflow defaults.** Before setup or delegation, check
> the [project restrictions](../complete-work/references/timespace.md) for each
> project. Only for `V:/TimeSpace` and its descendants (including their external
> worktrees), apply the following exceptions. Require separate
> explicit user instructions to commit, push or open a PR. Draft only. Never merge.
>
> Local branch setup suffices without push permission. Skip remote prerequisites
> for local work. Implement, verify and inspect the full diff. Run formal review
> only on a complete committed snapshot. Stop at the authorised local or draft
> handoff even if the continuation contract would normally require publication.

## Continuation and stopping contract

Invoking this implementation workflow creates one active objective: the full
authorized lifecycle through verified merge or the explicit manual handoff.
Discovery, planning, setup, implementation, verification and delegated review
complete phases only. Reading a skill starts its procedure; it does not execute it.
At every phase boundary, consume the result and begin the next required action in
the same ongoing task. Downstream returns transfer control to their caller, which
continues the objective. Standalone invocations retain their narrower scope.

Treat unfinished setup, unresolved errors, failed checks, locally obtainable
prerequisites, long-running work and complexity as pending work to resolve.
Publication gates govern progression: finish missing work or establish an external
blocker; keep incomplete work unpublished, including drafts.

Before declaring an external blocker, record the exact required action that cannot
proceed, observed failure/missing-prerequisite evidence, reasonable in-scope remedies
already attempted, the specific user input or external change needed, and remaining
independent work. Ask for needed input promptly while continuing independent work;
pause dependent actions. Exhaustive retries, unsafe workarounds and bypassing
authorization, approvals, merge protections or publication gates are never required.

Permit a final handoff only for verified workflow completion; an explicit user stop,
cancellation or manual handoff boundary; a demonstrated external blocker requiring
user input or an external change after independent work is exhausted; or a required asynchronous handoff
under the host's actual monitoring/execution rules. A manual merge hold still requires
all authorized implementation, verification and CI/review work before that hold.
Repair/review caps remain binding: when exhausted, identify the external decision or
change needed to proceed safely instead of resetting them or claiming completion.

For context transfer or a host-required yield, preserve the active objective, phase,
evidence locations, constraints/merge policy, pending ownership and next executable
action in durable resumable state. Resume that action without another user instruction
when the host resumes execution. A transfer is not completion and cannot bypass
platform limits or promise execution after the run has actually ended.

Before any final response, reconcile the requested outcome against actual results.
If required work remains and an authorized next action is available, take it.
Otherwise identify the permitted stopping condition and the evidence supporting it,
with the next action and owner. Truthfully reporting incompleteness is not itself
permission to stop.

For any authorized PR feedback response, follow the shared
[Copilot policy](../finish-pr/references/copilot.md): submit the fix or an
evidence-backed explanation of why it cannot or should not be fixed, then resolve
the Copilot thread ourselves immediately. Treat its review as one-time; expect
no reply or re-review of our changes. This adds no GitHub write authority.

Take the supplied task through implementation, pre-PR review, PR completion and permitted merge. Capture `merge policy: automatic` by default, or `manual` for any user-requested human review/no-merge handoff. Preserve that choice across child tasks, resumes and the PR body; a manual hold never expires merely because checks pass.

## 1. Establish scope and create a branch

Recover the requested work and acceptance criteria from the accompanying instructions and conversation. When the supplied work is a Linear issue or ticket, read its full requirements and acceptance criteria, including referenced material needed to establish scope; a title or summary alone is insufficient. Without a Linear ticket, use the complete user request and conversation as the scope. Read applicable `AGENTS.md` files and repository requirements. If no task was supplied, ask for it before creating a branch.

If an issue with performing the task requires decisions from the user—such as material ambiguity, conflicting requirements, unresolved tradeoffs, or implementation risk—invoke `$grilling` and complete its interview before creating the branch or beginning implementation. Proceed only after the user confirms the shared understanding. This is a conditional aid, not a mandatory phase: skip it when the request and acceptance criteria are clear and executable, and handle purely operational blockers through the normal workflow.

Inspect the current worktree, branch and remotes. Continue an explicitly assigned task worktree/branch after verifying its ownership and base; do not create another checkout or branch. Otherwise create an isolated worktree and descriptive `agent/` branch directly from the freshly fetched intended default branch, using `--no-track`. Discover the base repository/default branch from metadata rather than assuming origin/main. Preserve unrelated changes/commits and verify a newly created branch starts at the fetched base. Resolve ambiguous repository/base/ownership and failed fetches through available metadata and safe remedies; keep branch creation and edits gated until the base and ownership are verified; classify any remaining gap under the continuation contract.

Confirm that the `create-pr` and `finish-pr` skills are available and GitHub CLI authentication supports the target repository. Resolve missing prerequisites through available tools/configuration; use the continuation contract for any remaining external dependency.

Before editing, identify the push remote for the intended head repository (which may differ from the base repository for a fork), then create the same-named remote branch with `git push --set-upstream <head-remote> HEAD:refs/heads/<branch-name>`. Verify that `git rev-parse --abbrev-ref "@{upstream}"` resolves to `<head-remote>/<branch-name>` and compare the SHA returned by `git ls-remote --exit-code --heads <head-remote> refs/heads/<branch-name>` with `git rev-parse HEAD` to verify the remote branch matches local HEAD. Branch setup is complete only when both branches exist with the same name and the local branch tracks that remote branch. If publishing or verification fails, diagnose and attempt reasonable authorized remedies, then retry verification; apply the continuation contract if an external dependency remains.

## 2. Implement and commit incrementally

Implement the supplied task, keeping changes within its scope. Commit at meaningful checkpoints as coherent pieces are completed and verified; do not defer all commits until the end of a multi-step task. A small task may need only one commit. Stage only the changes belonging to this task, inspect each staged diff, and use descriptive commit messages.

Maintain the concise [review context](../create-pr/references/review-context.md) from the settled task: requirements, decisions, exclusions and verification evidence. Carry it through PR creation and `finish-pr`; use it to expose requirement gaps rather than restating the whole conversation.

Choose actual verification using [review-work's proof requirements](../review-work/references/proof.md), including real consumer/deployment paths and browser exercises where applicable. Keep the observed evidence for the PR handoff. The implementation agent owns the initial proof and supplies review-work's runtime-check handoff so reviewers can independently exercise the work safely. Passing AI review does not replace tests or real integration evidence.

Before publishing implementation commits, review the complete diff against the intended base. Account for every requirement and acceptance criterion in the supplied Linear ticket, or every part of the user request when no Linear ticket was supplied, with the implementation and verification evidence that satisfies it. Run the relevant tests and repository-required checks, fix failures caused by the work, and inspect for accidental changes or omissions.

Advance to step 3 only when the work fully satisfies that scope, relevant verification passes, and all task changes are committed. Complete any remaining work within scope before proceeding. Resolve missing verification and locally obtainable prerequisites. For required external information, access or decisions, ask under the continuation contract and continue independent work while dependent progression waits. Reporting a blocker or limitation does not satisfy this gate. Do not create or reuse a PR for partial work, including a draft PR: proceeding to PR creation is your assertion that everything requested is accounted for and complete.

## 3. Complete pre-PR review

Invoke [$review-work](../review-work/SKILL.md) once with the completed task, actual worktree, committed range, requirements, verification and every associated implementation ticket's identifier and verified Linear destination. Its mandatory opening step manually moves In Progress tickets to Pre-PR Review before review work starts. It is the source of truth for that transition, observed proof, pre-PR reviewers, routing, incremental fixes, accounting and child cleanup. Return to this workflow only with its complete coverage receipt, proof record and rendered report; do not duplicate its review loop here.

Consume the review receipt and begin step 4 when it satisfies the task; otherwise resolve its gaps under the continuation contract. Do not publish a PR until that handoff satisfies the task. Preserve proof, round-by-round accounting, final reviewed scope, evidence-backed dispositions and merge policy for the next steps.

## 4. Push and open the PR

Push the completed commits without force using the explicit destination `git push <head-remote> HEAD:refs/heads/<branch-name>`. Before writing the PR body, read and follow `test-changes` to produce the manual verification handoff for the completed work. Then load and follow `$create-pr` ([SKILL.md](../create-pr/SKILL.md)) to create or reuse the PR against the intended base, using its Linear ticket title-prefix, template selection, categorisation, brief plain-language user story, and submission verification rules. Ensure the story is understandable to readers without a technical background, including when adapting an original story. Supply the task intent, original user story when available, identifiers of Linear tickets that informed the task and which the PR fully completes, final diff, verification results, base/head repositories and branches, and full handoff. Always include that handoff in a literal `## Test changes` section: use that section when the template already contains it, otherwise append it after the template even if another testing section exists.

An invocation requesting this workflow authorizes its scoped commits, pre-PR review calls and associated In Progress → Pre-PR Review status transitions, push, PR creation, feedback replies and normal protected merge, unless the user requested a manual/human-review handoff or a narrower restriction applies. Carry authorized steps through without redundant confirmation.

## 5. Complete the PR with finish-pr

Load and follow `$finish-pr` for the newly created PR in the same run. Carry forward the task intent, decisions, verification, and known limitations. Continue through its conflict, CI, feedback, and review-convergence workflow until its definition of done is met or a permitted stopping condition under the continuation contract applies. Creating the PR alone does not complete this workflow.

Pass the merge policy explicitly. `finish-pr` handles post-publication fixes without additional delegated AI review rounds. Under automatic policy it merges only after its complete current-head gate passes, respecting protections/queues and verifying the merge. Under manual policy it leaves the ready PR unmerged. Report the verified outcome, PR URL, proof, review costs and any blocker; never count queue admission as a completed merge.
