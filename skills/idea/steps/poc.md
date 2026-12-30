# Proof of concept

1. Write the **question** it answers ("does X hold under Y", "what does Z cost") and the **limit** (a time or a size) in the memory file. ✋
2. Already in a worktree on a `poc/…` branch: use it. Otherwise make one, with its own Claude session:
   ```sh
   node <the build skill's folder>/session.mjs new --branch poc/<slug> --name poc-<slug> <<'MSG'
   <the question, the limit, "Follow <absolute path of this file> from step 3", the memory file's path>
   MSG
   ```
   Write its `path=` and `session=` in the memory file, then `session.mjs wait <session>` in the background: it wakes you when that session stops.
3. Build only what answers the question: no other tests, no cleanup, no merge request, never pushed. Each piece that works: ✋ commit, so the branch keeps it.
4. Past the limit: stop and say where it stands.

Done when the memory file has the answer (yes, no, or what it costs), what surprised you and the branch, and the user has it in three lines. Then `session.mjs close <session> <path>`, only for a worktree made here: the branch stays.
