import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { host } from "./fixtures/review-host/host.mjs";

const stub = new URL("./fixtures/review-host/host.mjs", import.meta.url).href;
registerHooks({ resolve: (name, context, next) => (["herdr", "gpui-kit", "gpui-base"].includes(name) ? { url: stub, shortCircuit: true } : next(name, context)) });
const { default: Review } = await import("../mods/review/main.js");
const { isGithub } = await import("../mods/review/forge.js");
const S = await import("../mods/review/shape.js");

const PATCH = "@@ -1,2 +1,3 @@\n one\n-two\n+deux\n+trois";
const ok = (value) => ({ code: 0, stderr: "", stdout: typeof value === "string" ? value : JSON.stringify(value) });

// A review window on a repository whose origin is `origin`; `answer(path, body)` is what the CLI gives back.
async function open(origin, cli, answer) {
  host.home = mkdtempSync(join(tmpdir(), "review-"));
  host.props = { cwd: "/repo", overlay: "o1" };
  const sent = [];
  host.exec = async (command, args) => {
    if (command === "git") return ok(args.includes("get-url") ? origin : args.includes("--show-toplevel") ? "/repo" : "");
    if (command !== cli) return { code: 1, stdout: "", stderr: `${command} is not expected` };
    const input = args.indexOf("--input"), at = args.indexOf("-X");
    const query = args.find((a) => a.startsWith("query="));
    const body = input >= 0 ? JSON.parse(readFileSync(args[input + 1], "utf8")) : query ? { query } : null;
    const path = args.includes("graphql") ? "graphql" : args[0] === "api" ? args.at(-1) : args.join(" ");
    if (at >= 0 && !(body?.query && !body.query.startsWith("mutation"))) sent.push({ method: args[at + 1], path, body });
    return ok(answer(path, body) ?? {});
  };
  const pending = new Set();
  const cx = {
    focus_handle: () => ({ focus() {}, is_focused: () => true }), timer: { after() {}, every() {} }, notify() {}, stop_propagation() {}, open_url() {},
    write_to_clipboard() {}, spawn(fn) { const p = Promise.resolve(fn(cx)).finally(() => pending.delete(p)); pending.add(p); },
  };
  const settle = async () => { while (pending.size) await Promise.all(pending); };
  const view = new Review();
  view.init({}, cx);
  await settle();
  const show = () => { host.texts = []; view.render(); return host.texts.join("\n"); };
  return { view, cx, settle, show, sent };
}

const WHO = { login: "ana", name: "Ana" };
const PR = { number: 12, title: "Say it in French", body: "See #3", url: "https://github.com/o/r/pull/12", state: "OPEN", isDraft: false, updatedAt: "2026-12-01T10:00:00Z", headRefName: "french",
  baseRefName: "main", headRefOid: "abcdef1234", baseRefOid: "0000000", isCrossRepository: false, author: WHO, mergeable: "MERGEABLE", mergeStateStatus: "BLOCKED", totalCommentsCount: 2,
  commits: { nodes: [{ commit: { statusCheckRollup: { state: "FAILURE", contexts: { nodes: [
    { __typename: "CheckRun", databaseId: 5, name: "lint", status: "COMPLETED", conclusion: "FAILURE", detailsUrl: "https://ci.dev/5", checkSuite: { workflowRun: { workflow: { name: "Lint" } } } }] } } } }] } };
const pages = (nodes) => ({ pageInfo: { hasNextPage: false }, nodes });
const none = { nodes: [] };

function github(path, body) {
  if (path.startsWith("repo view")) return { nameWithOwner: "o/r", owner: { login: "o" }, name: "r", defaultBranchRef: { name: "main" } };
  if (path === "user") return { login: "me", name: "Me" };
  if (path.includes("/files")) return [[{ filename: "a.txt", status: "modified", patch: PATCH, changes: 3 }]];
  if (path.includes("/commits")) return [[{ sha: "abcdef1234", commit: { message: "French\n\nwhy", author: { name: "Ana" }, committer: { date: "2026-12-01T09:00:00Z" } } }]];
  if (path !== "graphql") return {};
  const q = body.query, repository = (x) => ({ data: { repository: x } });
  if (q.startsWith("mutation")) return { data: {} };
  if (q.includes("search(")) return { data: { s0: { nodes: [PR] } } };
  if (q.includes("reviewThreads(")) return repository({ pullRequest: { reviewThreads: pages([{ id: "PRRT_1", isResolved: false, path: "a.txt", line: 2, diffSide: "RIGHT",
    comments: { nodes: [{ id: "PRRC_1", databaseId: 71, body: "Why deux?", createdAt: "2026-12-01T10:00:00Z", state: "SUBMITTED", author: { login: "bob", name: "Bob" } }] } }]) } });
  if (q.includes("timelineItems(")) return repository({ pullRequest: { timelineItems: pages([
    { __typename: "PullRequestReview", id: "PRR_1", databaseId: 81, body: "", createdAt: "2026-12-01T11:00:00Z", state: "APPROVED", author: { login: "bob", name: "Bob" } },
    { __typename: "IssueComment", id: "IC_1", databaseId: 91, body: "Thanks all", createdAt: "2026-12-01T12:00:00Z", author: { login: "me", name: "Me" } }]) } });
  if (q.includes("pullRequests(")) return repository({ pullRequests: none });
  return repository({ p12: { ...PR, headRefOid: PR.headRefOid, reviewDecision: "REVIEW_REQUIRED", latestOpinionatedReviews: { nodes: [{ id: "PRR_9", state: "APPROVED", author: { login: "bob" } }] },
    latestReviews: { nodes: [{ state: "APPROVED", author: { login: "bob", name: "Bob" } }] }, reviewRequests: { nodes: [{ requestedReviewer: { login: "me", name: "Me" } }] },
    assignees: none, participants: none, labels: { nodes: [{ name: "ui", color: "ffffff" }] }, mine: { totalCount: 0 } } });
}

test("GitHub: the list, a pull request, then a review sent in one go", async () => {
  const r = await open("git@github.com:o/r.git", "gh", github);
  assert.match(r.show(), /#12[\s\S]*Say it in French/);
  assert.match(r.show(), /CHECKS/);
  r.view.open(12, r.cx);
  await r.settle();
  const overview = r.show();
  for (const text of ["See [#3](https://github.com/o/r/issues/3)", "Why deux?", "approved", "Thanks all", "Checks failed", "Review required · 1 approval", "ui", "a.txt:2"]) assert.ok(overview.includes(text), text);
  assert.ok(!/GitLab|merge request|undefined/i.test(overview), overview);
  assert.equal(r.view.jobUrl(r.view.jobs[12].list[0]), "https://ci.dev/5");

  r.view.setTab("changes", r.cx);
  assert.match(r.show(), /trois/);
  const d = r.view.details[12], file = d.files[0], rows = file.rows;
  const add = async (target, text) => { r.view.target = target; r.view.draft.set_value(text); r.view.addToReview(r.cx); await r.settle(); };
  await add({ kind: "line", file, row: rows[4], fromRow: rows[3], index: 4 }, "Both?");
  await add({ kind: "reply", discussionId: d.threads[0].id, who: "@bob" }, "Because");
  await add({ kind: "general" }, "Nice");
  assert.equal(d.drafts.length, 3);
  assert.deepEqual(r.sent, [], "nothing leaves before the review is sent");
  r.show();
  await r.view.submit("approve", r.cx, null);
  assert.deepEqual(r.sent.map((x) => [x.method, x.path, x.body]), [
    ["POST", "repos/o/r/pulls/12/comments/71/replies", { body: "Because" }],
    ["POST", "repos/o/r/pulls/12/reviews", { event: "APPROVE", commit_id: "abcdef1234", body: "Nice",
      comments: [{ path: "a.txt", line: 3, side: "RIGHT", body: "Both?", start_line: 2, start_side: "RIGHT" }] }],
  ]);
  assert.equal(d.drafts.length, 0);
  assert.match(r.view.flash.text, /^#12: 3 comments published, approved$/);
});

test("GitHub: resolve, edit, draft and close go to the right place", async () => {
  const r = await open("https://github.com/o/r", "gh", github);
  r.view.open(12, r.cx);
  await r.settle();
  const d = r.view.details[12];
  r.view.toggleResolve(d.threads.find((x) => x.id.startsWith("rc:")), r.cx);
  await r.settle();
  assert.match(r.sent.at(-1).body.query, /resolveReviewThread/);
  assert.equal(r.sent.at(-1).body.variables.id, "PRRT_1");
  r.view.editNote(d.threads.find((x) => x.id === "ic:91").notes[0], r.cx);
  r.view.noteDraft.set_value("Thanks!");
  r.view.saveNote(r.cx);
  await r.settle();
  assert.match(r.sent.at(-1).body.query, /updateIssueComment/);
  assert.deepEqual(r.sent.at(-1).body.variables, { id: "IC_1", b: "Thanks!" });
  r.view.toggleDraft(r.cx);
  await r.settle();
  assert.match(r.sent.at(-1).body.query, /convertPullRequestToDraft/);
  assert.equal(r.view.details[12].mr.title, "Say it in French");
  r.view.setMrState("close", r.cx);
  await r.settle();
  assert.deepEqual([r.sent.at(-1).method, r.sent.at(-1).body], ["PATCH", { state: "closed" }]);
  await r.view.submit("changes", r.cx, null);
  assert.match(r.view.flash.text, /wants a comment/);
});

const MR = { iid: 7, title: "Rename it", description: "See !3", web_url: "https://gitlab.com/g/p/-/merge_requests/7", state: "opened", draft: false, author: { username: "ana", name: "Ana" },
  source_branch: "rename", target_branch: "main", source_project_id: 1, target_project_id: 1, sha: "abc", diff_refs: { base_sha: "b", start_sha: "s", head_sha: "abc" }, updated_at: "2026-12-01T10:00:00Z", user_notes_count: 1 };

function gitlab(path, body) {
  if (path === "user") return { username: "me", name: "Me" };
  if (path === "projects/:id") return { path_with_namespace: "g/p", default_branch: "main" };
  if (path.includes("/draft_notes") && body) return path.endsWith("bulk_publish") ? "" : { id: 1, ...body };
  if (path.includes("/draft_notes")) return [];
  if (path.includes("/diffs")) return [{ old_path: "a.txt", new_path: "a.txt", diff: PATCH }];
  if (path.includes("/discussions")) return [{ id: "d1", notes: [{ id: 5, body: "Why?", author: { username: "bob", name: "Bob" }, created_at: "2026-12-01T10:00:00Z", resolvable: true, resolved: false }] }];
  if (path.includes("/commits")) return [];
  if (path.includes("/merge_requests/7?")) return MR;
  if (path.includes("merge_requests?")) return /source_branch|target_branch/.test(path) ? [] : [MR];
  if (path !== "graphql") return {};
  const nodes = [];
  return { data: { mergeRequestRequestChanges: { errors: [] }, project: { mergeRequests: { nodes: [{ iid: "7", approvalsLeft: 1, approvedBy: { nodes } }] }, mergeRequest: { assignees: { nodes }, reviewers: { nodes }, participants: { nodes },
    labels: { nodes }, approvalsLeft: 1, approvalsRequired: 2, approvedBy: { nodes }, userPermissions: { canApprove: true } } } } };
}

test("GitLab: the same view, its own words and calls", async () => {
  const r = await open("git@gitlab.com:g/p.git", "glab", gitlab);
  assert.match(r.show(), /!7[\s\S]*Rename it[\s\S]*1 left/);
  r.view.open(7, r.cx);
  await r.settle();
  const overview = r.show();
  for (const text of ["See [!3](https://gitlab.com/g/p/-/merge_requests/3)", "Why?", "1 of 2 approvals · 1 more needed"]) assert.ok(overview.includes(text), text);
  assert.ok(!/GitHub|pull request|undefined/i.test(overview), overview);
  r.view.draft.set_value("Nice");
  r.view.addToReview(r.cx);
  await r.settle();
  await r.view.submit("approve", r.cx, null);
  const mr = "projects/:id/merge_requests/7";
  assert.deepEqual(r.sent.map((x) => [x.method, x.path, x.body]), [["POST", `${mr}/draft_notes`, { note: "Nice" }], ["POST", `${mr}/draft_notes/bulk_publish`, {}], ["POST", `${mr}/approve`, {}]]);
  assert.match(r.view.flash.text, /^!7: 1 comment published, approved$/);
});

test("the branch's review, without a request yet, on both", async () => {
  for (const [origin, cli, answer, short] of [["git@github.com:o/r.git", "gh", github, "PR"], ["git@gitlab.com:g/p.git", "glab", gitlab, "MR"]]) {
    const r = await open(origin, cli, answer);
    r.view.local = true;
    r.view.iid = "local";
    r.view.details.local = { mr: { iid: "local", state: "local", source_branch: "x", target_branch: "origin/main", diff_refs: {} }, files: [], threads: [], events: [], drafts: [], commits: [], base: "origin/main", status: { pushed: true } };
    assert.ok(r.show().includes(`Open a draft ${short}`));
    r.view.tab = "description";
    r.show();
  }
});

test("origin tells which forge it is", () => {
  for (const url of ["git@github.com:o/r.git", "https://github.com/o/r", "ssh://git@github.acme.dev/o/r", "git@github-work:o/r.git"]) assert.equal(isGithub(url), true, url);
  for (const url of ["git@gitlab.com:github/r.git", "https://git.acme.dev/github/r", ""]) assert.equal(isGithub(url), false, url);
});

test("an outdated thread keeps its line but isn't put on today's diff; pushed commits are one event", async () => {
  const { onRow } = await import("../mods/review/diff.js");
  const position = S.threadPosition({ path: "a.txt", line: null, originalLine: 4, diffSide: "RIGHT" });
  assert.equal(position.new_line, 4);
  assert.equal(onRow(position, { new_path: "a.txt", old_path: "a.txt" }, { kind: "add", new: 4 }), false);
  const commit = (n) => ({ __typename: "PullRequestCommit", id: `c${n}`, commit: { abbreviatedOid: `sha${n}`, messageHeadline: `Do ${n}`, committedDate: "2026-12-01T10:00:00Z", author: { name: "Ana" } } });
  const [event, ...rest] = S.discussions([], [commit(1), commit(2)]);
  assert.equal(rest.length, 0);
  assert.match(event.notes[0].body, /^added 2 commits\n<ul><li>sha1 - Do 1<\/li><li>sha2 - Do 2/);
});
