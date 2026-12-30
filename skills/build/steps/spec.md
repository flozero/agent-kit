# Spec

From `[grill]`, `[risk]` and the code, write under `[spec]`:

- **Goal**: what exists or behaves differently when it is done, two lines.
- **Acceptance criteria**: a checklist, each item checkable by a test or a look.
- **Fanout**: one merge request, several independent ones, or a **stack**. Split when a part can ship and be reviewed alone, when the risk differs between parts (the risky part small and alone), or when one would be too long to review. Per merge request: title, what it does, files, tests, what it waits for.
- **Not doing**: from the grill.

✋ Change it until the user says yes.

Several merge requests: then one part each, listed under **Parts** in the memory file with its id, its branch and what it waits for. With an issue, a part is a sub-issue (title, its piece of the spec, its risk label, assigned to the user) and its branch is the sub-issue's `gitBranchName`; without one, `<ID>-<n>` and `<current branch>-<n>`.
