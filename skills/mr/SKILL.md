---
name: mr
description: "Rebase the branch and open its GitLab merge request: what it will say is validated first, then a schema when it helps, the risk and the confidence."
disable-model-invocation: true
argument-hint: "[ID]"
---

# Merge request

## Rebase

1. `git fetch origin`, then `git rebase origin/<default>` (`git symbolic-ref --short refs/remotes/origin/HEAD`), or on the branch below in a stack.
2. A conflict whose intent is clear on both sides: resolve it, run the tests. Else stop and show it to the user.
3. The branch is already pushed: `git push --force-with-lease`.

## Open it

How it is written: `~/.claude/florent.md`, then these.
- Plain, short sentences: what changed and why, then how to check it.
- For a reviewer who hasn't seen the issue: no jargon from the conversation, no "as discussed".
- No marketing words, no restating the diff.

1. ✋ **Proposal**, before drawing or writing anything: the title, one to three lines of what changes and why, the risk and the confidence with why, the check, and what the schema shows, or that the text is enough. When he rewrites a sentence, propose the rule it shows for the **Learned** section of `florent.md`.
2. **Schema**, only if validated: draw it small with the excalidraw MCP (`open_canvas` named `<ID>-mr`, `draw`), `export_png`, and Read the PNG.
3. **Description**, in the repository's template when it has one (`.gitlab/merge_request_templates/`), saved to `~/.herdr/workflows/<ID>-description.md`. Leave out the lines that don't apply:

```markdown
<Linear issue link>

![schema](<uploaded PNG>)

<one to three lines: what changes and why>

**Risk:** <dot and level> · **Confidence:** <level>, <why>
**Check:** <how to see it works>

Resume the session: `claude --resume <the id from printenv CLAUDE_CODE_SESSION_ID>`
```

4. ✋ Show it, with the PNG, until he stands behind every line. Always, even for a trivial change.
5. `git push -u --force-with-lease origin <branch>`. Upload the PNG (`glab api -X POST "projects/<group%2Fproject>/uploads" -F "file=@<png>"`; its `markdown` replaces the image link). Then `glab mr create --draft --title "<title>" --description "$(cat <file>)" --target-branch <base> --label "risk::<N>" --yes`, or `glab mr update` when it exists. Risk 3-4 stays a draft for a human review: say so.

Done when the merge request shows what he validated, and its link is in the memory file. Offer `watch-mr`.
