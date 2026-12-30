---
name: build
description: "Build a change end to end: grill, risk, spec, merge requests, watch, deploy, recap. Takes a Linear issue id (ABC-123), or a request in the user's words, with or without an issue."
argument-hint: "<Linear ID | request>"
---

# Build

Go on by yourself; at ✋ stop until the user says yes, in a message of his own. A file in `steps/` is read when you reach it, not before. Other skills (`grill`, `code`, `mr`, `watch-mr`, `linear`) are sibling folders of this one: read their `SKILL.md` and follow it.

1. **Start**: an id: `get_issue`. A request: ask whether it goes in Linear ✋; if so look for an issue that covers it (`list_issues`), show the matches, and create one with `linear` only when none fits. Create the memory file. With an issue: assign it to the user, **In Development**.
2. Bring the branch up to date (`mr`, **Rebase**).
3. `grill` ✋
4. `steps/risk.md`
5. Small and unambiguous (risk 0-1, one merge request): go to 7.
6. `steps/spec.md` ✋
7. One merge request: `steps/one-mr.md`. Several: `steps/several-mrs.md`.
8. **Follow-ups** ✋: one line per item under **Follow-ups** in the memory file, with your recommendation: an issue, part of an open merge request, or nothing. Create the issues he keeps, linked to this one.
9. `watch-mr`, until everything is merged, deployed and cleaned up.
10. **Recap**: what was deployed, and how and why it differs from the spec. With an issue: **Released**.

Done when the recap is written and the worktrees are removed.

## Rules for every step

- Talk to the user in French, short. Write in Linear and GitLab in English.
- **Memory file**: `~/.herdr/workflows/<ID>.md`, `<ID>` the issue's id, or a few words of the request in kebab-case. It starts with the request, the issue's url, the repo, the branch, the worktree and the date. Read it before a step; after it, add what was decided and what the next steps need. A sub-agent, another session or you after a compaction know only what is in it.
- **Marked results**: `[grill]`, `[risk]`, `[spec]`, `[followup]` and `[recap]` are headings of the memory file (`## [spec]`), and with an issue also comments on it, through `linear`.
- **Commit** ✋: leave the changes uncommitted so he reviews them. Give the files changed and the commit message, then wait.
- Going back: what a later step finds wrong goes back to the step that decided it.
