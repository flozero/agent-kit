---
name: code
description: "Implement an agreed change: tests proposed first and validated by the user, a tracer bullet, then a review by three fresh sub-agents."
disable-model-invocation: true
argument-hint: "[ID]"
---

# Code

What to build is agreed (`[spec]` in the memory file, or the user's request): ask him nothing but the tests and the commit. Read `style.md` first.

1. A tracer bullet: the thinnest path through every layer the change touches, then widen it.
2. ✋ **Tests**, before writing any: one line per test, with the behavior it checks, its kind (unit, integration, e2e) and where it goes. What needs no test says how it is checked instead. Write only the ones he validates.
3. The validated tests first where there is a seam: red, green, next. Type checker and the single test files as you go.
4. The spec doesn't fit the code: the smallest change that keeps its intent, noted under **Deviations**. Something out of scope: under **Follow-ups**, not done.
5. **Review**: `steps/review.md`, and fix what is real.
6. ✋ **Commit**: leave the changes uncommitted so he reviews them (`tuicr` shows them and takes his comments). Give the files changed and the message, then wait. Don't push.

Done when each acceptance criterion has a passing test or a check, and it is committed after his go.
