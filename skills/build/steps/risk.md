# Complexity and risk

From `[grill]` and the code it touches, write under `[risk]`:

- **Complexity**: what changes, where, how much. **Small and unambiguous** when it is one merge request with one obvious way and nothing left to decide.
- **Risk**, from what breaks if it is wrong and how hard it is to undo:
  - `0` 🔵 nothing runs differently: docs, comments, a typo;
  - `1` 🟢 a two-way door: local, covered by tests, easy to revert;
  - `2` 🟡 shared code, data or behavior others rely on;
  - `3` 🟠 a one-way door (migration, data deletion, infrastructure, security), narrow blast radius;
  - `4` 🔴 a one-way door, wide blast radius.
- **Work type**: one of the team's `type` labels (without an issue: feature, fix, refactor, chore or docs).
- **Confidence** (low, medium, high) that the plan holds, with why.

With an issue, set the `risk-N` and type labels too.
