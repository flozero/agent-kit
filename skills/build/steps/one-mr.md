# One merge request

1. `code`: write it, test it, review it.
2. **What the CI runs**, locally, for these changes (`.gitlab-ci.yml`, `Makefile`, `package.json`, `pyproject.toml`): build, linters, type checker, the whole test suite. A failure from this change goes back to `code`; one that is also on the default branch is noted, not fixed.
3. `mr`: rebase, then open it.

Done when the merge request is open, and its link and the result of each command are in the memory file.
