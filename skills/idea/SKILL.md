---
name: idea
description: "Take a rough idea to a decision: grill, explore, options, a proof of concept when the doubt is technical, then go (a Linear issue ready to build), park or kill. Use when the user has an idea, in any repo."
argument-hint: "<the idea>"
---

# From an idea to a decision

Talk to the user in French, short. Go on by yourself; at ✋ stop until he says yes. `grill`, `linear` and `build` are sibling folders of this one: read their `SKILL.md`.

1. **Capture**: the memory file, `~/.herdr/ideas/<repo>/worktrees/<slug>.md` (`<slug>` a few words of the idea), with the idea in his words, the repo and the date. Each step writes its result there.
2. `grill` ✋
3. **Explore**, facts and not decisions, with sub-agents in parallel when the parts are independent: the **code** that already does part of it and what it would touch; the **Linear** issues that overlap it, open and closed (one that covers it: say so first); the **constraints** (infrastructure, data, people who own that code); how it is done **elsewhere**, when that helps. Each with its pointers. Give him five lines.
4. **Options** ✋: two or three that differ in kind, doing nothing included when it is a real choice. For each: how (three lines), cost (a day, a week, more) and what it adds to maintain, risk 0 to 4 (`../build/steps/risk.md`), what it leaves out, the doubt left. Recommend one, with why. He picks.
5. The doubt left is technical: `steps/poc.md`.
6. ✋ **Go, park or kill**, with the option and the proof of concept in front of him.
   - **Kill**: write why in the memory file, which stays as the record.
   - **Park** or **go**: ask the Linear team, then create the issue with `linear` (park: **Backlog**; go: **Todo**). For someone who was not there: **Problem**, **Expected result**, **Out of scope**, **Chosen option** and the others with why not, **POC** and its branch, the drawings' names. Then delete the memory file: the issue holds everything.
7. Go: say the issue is ready, and offer to start `build` on it.
