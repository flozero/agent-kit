# agent-kit

How Florent works with Claude Code: the skills, and what makes them at home in two terminals.

| Folder | For | |
| --- | --- | --- |
| [`skills/`](skills) `hooks/` `statusline/` `florent/` | any terminal | `./install-skills.sh` |
| [`herdr/`](herdr/README.md) | the [Herdr app](https://herdr.dev) | `./install-herdr.sh` |
| [`rex/`](rex/README.md) | [Rex](https://www.superlogical.com/rex), and its Linux client dinorex | `./install-rex.sh` |
| [`excalidraw/`](excalidraw) | the drawing code and MCP server that Herdr and Rex share | comes with both |

Each one stops if its app is missing. Run them again after a `git pull`. A skill you edited in `~/.claude/skills` is kept. The skills this repo shipped before (`sdlc-*`, `workflow-*`) go to `~/.claude/skills-before`, and `./install-skills.sh --undo` brings them back.

## Skills

| Skill | |
| --- | --- |
| `build` | a change from the request or the Linear issue to its release |
| `idea` | a rough idea to a decision: go, park or kill |
| `grill` | questions in rounds until the need is clear |
| `code` | tests proposed first, then the code, then a review |
| `mr` | rebase, then open the merge request |
| `watch-mr` | pipelines and comments, then deploy and clean up |
| `linear` | every write to Linear |
| `teach` | a merge request or a subject, in short lessons |

Two scripts come with them:

- `skills/watch-mr/watch.mjs` waits for news on GitLab, then ends, which wakes the Claude that ran it in the background. It needs `glab`.
- `skills/build/session.mjs` makes a worktree with its own Claude, in Rex or in Herdr, and talks to it. The worktree settings are [Herdr's](herdr/mods/worktree-new/README.md#config) in both.

## Compaction

In `~/.claude/settings.json`, not set by the install:

```json
"autoCompactWindow": 200000,
"hooks": {
  "PreCompact": [{ "hooks": [{ "type": "command", "command": "sh \"$HOME/.claude/hooks/handoff-compact.sh\"" }] }],
  "SessionStart": [{ "matcher": "compact", "hooks": [{ "type": "command", "command": "sh \"$HOME/.claude/hooks/after-compact.sh\"" }] }]
}
```

A session compacts at 200k tokens instead of near the model's window. `handoff-compact.sh` makes the summary a handoff (goal, step, decisions, work, next action, open questions, pointers); `after-compact.sh` sends the agent back to the memory file and the current step's skill.

## Status line

In `~/.claude/settings.json`, not set by the install:

```json
"statusLine": { "type": "command", "command": "sh ~/.claude/statusline.sh", "refreshInterval": 5 }
```

One line, from what Claude Code sends the status line, with `jq`, `awk` and `git` (optional):

```
abcdef12 | Opus 5 (1M) medium | ━━●─────── 23% | cached:1.4M | ~/dev/app@my-branch +42 -7
```

The session id's first 8 characters, the model and effort, `sandboxed` in red when the session is (from `IS_SANDBOX` or `CLAUDE_CODE_SANDBOXED`: the status line's input has no sandbox field), the context filled out of the model's real window (1M too, not 200k), the cached tokens, and the folder, branch (or short SHA) and its staged and unstaged `+adds -dels`. A segment with nothing to show is left out. Without `jq` it prints an empty line. Edit `~/.claude/statusline.sh` to drop, reorder or add a segment: the next `./install-skills.sh` puts this one back.

## Tests

```sh
node --test tests/*.test.mjs rex/tests/*.test.mjs herdr/tests/*.test.mjs
```
