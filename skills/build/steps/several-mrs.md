# Several merge requests

Each part gets its own worktree and Claude session, made by the script in this skill: never the Agent tool, never a bare `git worktree add`.

```sh
node <this skill's folder>/session.mjs new --branch <branch> --name <part id> --model opus --effort <medium|high> <<'MSG'
<the first message>
MSG
```

It runs the project's worktree setup, starts Claude in its own Rex session or Herdr space, and prints `path=` and `session=`. Write both in the memory file. Effort by risk: `medium` for 0-2, `high` for 3-4.

The **first message**: the part's id, its piece of `[spec]`, the memory file's path, and:
- "First add `cd <this worktree> && claude --resume <id>` under **Sessions** in the memory file, the id from `printenv CLAUDE_CODE_SESSION_ID`."
- "Follow <absolute path of `steps/one-mr.md`>, with the rules of <absolute path of this skill's `SKILL.md`>."
- "A question or a merge request proposal: end your turn with it and wait."

Independent parts run in parallel. In a stack, each starts once the one below has its merge request: `git branch <branch> <the branch below>` first, and the script checks it out.

Follow each one with `session.mjs wait <session>` **in the background**: it ends when that session stops working, which wakes you, and prints its state. Then `session.mjs read <session>`:
- a question, or a merge request to validate: ✋ ask the user, then `session.mjs send <session>` with his answer on stdin;
- `blocked`: a permission or a choice is open on its screen, and `send` refuses. Tell the user which session, he answers there.

He may answer in that session himself: read it before asking him.

Done when every part has its merge request, and the user has one line for each: link, risk, confidence.
