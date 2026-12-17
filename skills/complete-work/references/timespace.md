# TimeSpace project restrictions

Check the project directory selected before isolation, the current checkout
and the primary checkout (first entry
in `git worktree list --porcelain`). Match both absolute and resolved paths
case-insensitively after normalising separators and dot segments. Match
`V:/TimeSpace` itself or any descendant, never a sibling such as `V:/TimeSpace2`.
Any match protects the project. If a location cannot be established, keep
these restrictions until you verify that the project lies outside TimeSpace.
Carry the decision, project path and scoped user
grants into every worker, skill, retry and resume, even in another checkout.

These rules take precedence over all skill grants, examples, completion gates
and automatic merge policies. Skill invocation alone grants none of these actions.

- Commit only when the user explicitly requests a commit. Include amendments,
  conflict-resolution commits and commits created indirectly by tools.
- Push only when the user explicitly requests a push, including initial branch
  publication, synchronisation and later fixes.
- Create a PR only when the user explicitly requests one. Always create it as a
  draft from the outset and leave it in draft. Never fall back to a ready PR.
- Never merge a PR, even on explicit request. Never enable auto-merge, enqueue,
  delegate a merge or trigger equivalent automation.

Immediately before any action that could complete a merge (including a push,
check rerun or thread resolution), check affected PRs for existing auto-merge,
queue entries and bot automation. If enrolled, withdraw only with authority
and verify removal before proceeding. If you cannot verify that the action is
safe, withhold it and report the blocker. A local manual policy alone cannot
prevent a server-side merge.

One instruction can name multiple actions. Each grant covers only the named work
and scope. A PR request alone cannot authorise a missing push or commit. Keep
all other safeguards and review requirements. Complete independent local work,
preserve the checkout and report the verified result and any withheld steps.
This is a valid handoff. Resume only within the user's actual grants.
