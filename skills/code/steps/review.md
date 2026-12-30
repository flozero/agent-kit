# Review

Three sub-agents in parallel, with fresh contexts. Give each the diff command (`git diff <base>`, plus the untracked files):

- **Spec**: what was agreed: missing, partial, not asked for, or done but wrong, with the line it comes from.
- **Standards**: the repository's (`CONTRIBUTING.md`, `AGENTS.md`, `CLAUDE.md`, linter configs), then `../style.md`. The repository wins; skip what tooling enforces.
- **Security**: secrets, injection, unchecked input, permissions, data in logs or errors.

Write in the memory file, or say, the **confidence** (low, medium, high) that it does what was agreed and breaks nothing, with why, and each finding you leave with its reason.
