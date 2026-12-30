import { exec, appHome } from "herdr";
import * as fs from "fs/promises";
import { position } from "./diff.js";
import { withBody, writePrivate } from "./cli.js";
import * as S from "./shape.js";

// Everything goes through the `gh` CLI, so it uses your own login and never a token of ours.

export const info = { name: "GitHub", sign: "#", what: "pull request", short: "PR", pipeline: "Checks", pending: "pending, on this computer", files: "files",
  read: (n) => [`gh pr view ${n} --comments`, `gh pr diff ${n}`], suggestion: () => "suggestion" };

async function gh(cwd, args) {
  const r = await exec("gh", args, { cwd });
  if (r.code !== 0) throw new Error((r.stderr || r.stdout || "").trim().split("\n").pop() || `gh exited with ${r.code}`);
  return r.stdout;
}

const get = async (cwd, path) => JSON.parse(await gh(cwd, ["api", path]));
const all = async (cwd, path) => JSON.parse(await gh(cwd, ["api", "--paginate", "--slurp", path])).flat();
const send = (cwd, method, path, body) => withBody(body, async (file) => {
  const text = await gh(cwd, ["api", "-X", method, "--input", file, path]);
  return text.trim() ? JSON.parse(text) : null;
});

async function graphql(cwd, query, variables = {}) {
  const d = await send(cwd, "POST", "graphql", { query, variables });
  if (d.errors?.length) throw new Error(d.errors.map((e) => e.message).join("; "));
  return d.data;
}

const repos = new Map();

export function project(cwd) {
  if (!repos.has(cwd)) {
    const found = gh(cwd, ["repo", "view", "--json", "nameWithOwner,owner,name,defaultBranchRef"]).then((text) => {
      const r = JSON.parse(text);
      return { path_with_namespace: r.nameWithOwner, owner: r.owner.login, name: r.name, default_branch: r.defaultBranchRef?.name ?? "main" };
    });
    repos.set(cwd, found);
    found.catch(() => repos.delete(cwd));
  }
  return repos.get(cwd);
}

const repoPath = async (cwd) => `repos/${(await project(cwd)).path_with_namespace}`;
const prPath = async (cwd, iid) => `${await repoPath(cwd)}/pulls/${iid}`;

export async function me(cwd) {
  const u = await get(cwd, "user");
  return { username: u.login, name: u.name ?? u.login };
}

async function repository(cwd, fields, variables = {}, declared = "") {
  const p = await project(cwd);
  const d = await graphql(cwd, `query($o: String!, $r: String!${declared}) { repository(owner: $o, name: $r) { ${fields} } }`, { o: p.owner, r: p.name, ...variables });
  return d.repository;
}

// One request for several pull requests: p12: pullRequest(number: 12) { ... }
async function many(cwd, iids, fields, variables, declared) {
  if (!iids.length) return [];
  const r = await repository(cwd, iids.map((n) => `p${Number(n)}: pullRequest(number: ${Number(n)}) { ${fields} }`).join("\n"), variables, declared);
  return iids.map((n) => r[`p${Number(n)}`]).filter(Boolean);
}

async function one(cwd, iid, fields) {
  const [n] = await many(cwd, [iid], fields);
  if (!n) throw new Error(`Pull request #${iid} not found`);
  return n;
}

async function search(cwd, queries) {
  const p = await project(cwd);
  const parts = queries.map((_, i) => `s${i}: search(query: $q${i}, type: ISSUE, first: 50) { nodes { ... on PullRequest { ${S.PR_FIELDS} } } }`);
  const declared = queries.map((_, i) => `$q${i}: String!`).join(", ");
  const d = await graphql(cwd, `query(${declared}) { ${parts.join("\n")} }`,
    Object.fromEntries(queries.map((q, i) => [`q${i}`, `repo:${p.path_with_namespace} is:pr is:open sort:updated-desc ${q}`])));
  const found = new Map(Object.values(d).flatMap((x) => x.nodes).map((n) => [n.number, n]));
  return [...found.values()].map(S.pullRequest).sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
}

// Those you were asked to review, and those you reviewed that are still open (GitHub drops the request once you review).
export const reviewing = (cwd, username) => search(cwd, [`review-requested:${username}`, `reviewed-by:${username} -author:${username}`]);
export const authored = (cwd, username) => search(cwd, [`author:${username}`]);

export async function mergeRequest(cwd, iid) {
  const n = await one(cwd, iid, `${S.PR_FIELDS} baseRef { compare(headRef: "refs/pull/${Number(iid)}/head") { behindBy } }`);
  return { ...S.pullRequest(n), diverged_commits_count: n.baseRef?.compare?.behindBy ?? 0 };
}

// A fork's branch can have the same name: only the branches of the repository count.
async function byBranch(cwd, filter, branch) {
  const r = await repository(cwd, `pullRequests(${filter}: $b, states: OPEN, first: 50) { nodes { ${S.PR_FIELDS} } }`, { b: branch }, ", $b: String!");
  return r.pullRequests.nodes.filter((n) => !n.isCrossRepository).map(S.pullRequest);
}
export const forBranch = (cwd, branch) => byBranch(cwd, "headRefName", branch);
export const intoBranch = (cwd, branch) => byBranch(cwd, "baseRefName", branch);

export const diffs = async (cwd, iid) => (await all(cwd, `${await prPath(cwd, iid)}/files?per_page=100`)).map(S.file);
export const commits = async (cwd, iid) => (await all(cwd, `${await prPath(cwd, iid)}/commits?per_page=100`)).map(S.commit).reverse();
export const commitDiff = async (cwd, sha) => ((await get(cwd, `${await repoPath(cwd)}/commits/${sha}`)).files ?? []).map(S.file);

export async function raw(cwd, path, ref) {
  const at = path.split("/").map(encodeURIComponent).join("/");
  return gh(cwd, ["api", "-H", "Accept: application/vnd.github.raw+json", `${await repoPath(cwd)}/contents/${at}?ref=${encodeURIComponent(ref)}`]);
}

export async function discussions(cwd, iid) {
  const page = (name, fields) => `${name} { pageInfo { hasNextPage endCursor } nodes { ${fields} } }`;
  const every = async (name, args, fields) => {
    const nodes = [];
    for (let after = null; ;) {
      const r = await repository(cwd, `pullRequest(number: $n) { ${page(`${name}(first: 100, after: $after${args})`, fields)} }`, { n: Number(iid), after }, ", $n: Int!, $after: String");
      const got = r.pullRequest[name];
      nodes.push(...got.nodes);
      if (!got.pageInfo.hasNextPage) return nodes;
      after = got.pageInfo.endCursor;
    }
  };
  const [threads, timeline] = await Promise.all([
    every("reviewThreads", "", S.THREAD_FIELDS),
    every("timelineItems", `, itemTypes: [${S.TIMELINE_TYPES}]`, S.TIMELINE_FIELDS),
  ]);
  return S.discussions(threads, timeline);
}

export async function sidebar(cwd, _path, iid) {
  const n = await one(cwd, iid, S.SIDEBAR_FIELDS);
  return S.sidebar(n, (await meOnce(cwd)).username);
}

let known = null;
const meOnce = async (cwd) => (known ??= await me(cwd));

export async function mrPipeline(cwd, _path, iid) {
  return S.pipeline(await one(cwd, iid, S.CHECKS_FIELDS));
}

export async function reviewSummary(cwd, _path, iids, username) {
  const list = await many(cwd, iids, `number ${S.OPINIONS} mine: reviews(first: 1, author: $me) { totalCount }`, { me: username }, ", $me: String!");
  return Object.fromEntries(list.map((n) => [n.number, S.summary(n, username)]));
}

export async function mrStatus(cwd, _path, iids) {
  const list = await many(cwd, iids, `number url mergeable reviewDecision ${S.OPINIONS} ${S.ROLLUP}`);
  return Object.fromEntries(list.map((n) => [n.number, S.status(n)]));
}

export async function users(cwd, search) {
  const r = await repository(cwd, "assignableUsers(query: $q, first: 20) { nodes { login name } }", { q: search }, ", $q: String!");
  return r.assignableUsers.nodes.map(S.user);
}

// Pending comments. GitHub keeps a pending review on its side, but it cannot hold a comment on the whole
// pull request, so the pending list lives here, in a file, until you submit it as one review.
const pendingFile = () => `${appHome()}/mods/review/.cache/pending.json`;
const pendingKey = async (cwd, iid) => `${(await project(cwd)).path_with_namespace}#${iid}`;
let writing = Promise.resolve();

async function readPending() {
  try { return JSON.parse(await fs.readFile(pendingFile(), "utf8")) ?? {}; } catch { return {}; }
}

function changePending(cwd, iid, change) {
  const run = writing.then(async () => {
    const key = await pendingKey(cwd, iid);
    const everything = await readPending();
    const next = change(everything[key] ?? []);
    if (next.length) everything[key] = next; else delete everything[key];
    await writePrivate(pendingFile(), everything);
  });
  writing = run.catch(() => {});
  return run;
}

export async function drafts(cwd, iid) {
  await writing;
  return (await readPending())[await pendingKey(cwd, iid)] ?? [];
}

export async function addDraft(cwd, iid, draft) {
  const made = { id: `d${Date.now()}${Math.random().toString(36).slice(2, 6)}`, note: draft.note,
    position: draft.position ?? null, discussion_id: draft.in_reply_to_discussion_id ?? null };
  await changePending(cwd, iid, (list) => [...list, made]);
  return made;
}

export const deleteDraft = (cwd, iid, id) => changePending(cwd, iid, (list) => list.filter((x) => x.id !== id));

// Writing to GitHub.
export const comment = async (cwd, iid, body) => send(cwd, "POST", `${await repoPath(cwd)}/issues/${iid}/comments`, { body });

// GitHub threads only review comments: a reply to a conversation comment or a review is a new comment.
export async function reply(cwd, iid, discussionId, body) {
  const [kind, id] = String(discussionId).split(":");
  return kind === "rc" ? send(cwd, "POST", `${await prPath(cwd, iid)}/comments/${id}/replies`, { body }) : comment(cwd, iid, body);
}

export const discussion = async (cwd, iid, body, position) =>
  send(cwd, "POST", `${await prPath(cwd, iid)}/comments`, { commit_id: position.head_sha, ...S.lineComment(position, body) });
export const lineComment = (cwd, iid, refs, file, row, body, from = null) => discussion(cwd, iid, body, position(refs, file, row, from));

const EVENT = { approve: "APPROVE", changes: "REQUEST_CHANGES" };

// Sends the pending comments, with the verdict: replies one by one, then lines and general text as ONE review.
// What went through leaves the pending list at once, so a failure in the middle keeps only what was not sent.
export async function finish(cwd, _path, iid, then) {
  const { replies, lines, general } = S.plan(await drafts(cwd, iid));
  const event = EVENT[then] ?? "COMMENT";
  const body = general.map((x) => x.note).join("\n\n");
  if (event === "REQUEST_CHANGES" && !body && !lines.length) throw new Error("GitHub wants a comment with a request for changes");
  for (const x of replies) { await reply(cwd, iid, x.discussion_id, x.note); await deleteDraft(cwd, iid, x.id); }
  if (lines.length || body || event !== "COMMENT") {
    const head = lines.find((x) => x.position.head_sha)?.position.head_sha;
    await send(cwd, "POST", `${await prPath(cwd, iid)}/reviews`, { event, ...(head ? { commit_id: head } : {}), ...(body ? { body } : {}),
      comments: lines.map((x) => S.lineComment(x.position, x.note)) });
    const sent = new Set([...lines, ...general].map((x) => x.id));
    await changePending(cwd, iid, (list) => list.filter((x) => !sent.has(x.id)));
  }
  if (then === "unapprove") await dismiss(cwd, iid);
}

async function dismiss(cwd, iid) {
  const { username } = await meOnce(cwd);
  const n = await one(cwd, iid, S.OPINIONS);
  const mine = n.latestOpinionatedReviews.nodes.find((r) => r.author?.login === username && r.state === "APPROVED");
  if (!mine) throw new Error("you have no approval to revoke");
  await graphql(cwd, "mutation($id: ID!) { dismissPullRequestReview(input: { pullRequestReviewId: $id, message: \"Approval revoked\" }) { clientMutationId } }", { id: mine.id });
}

export const setState = async (cwd, iid, event) => send(cwd, "PATCH", await prPath(cwd, iid), { state: event === "reopen" ? "open" : "closed" });

export async function setDraft(cwd, _path, iid, draft) {
  const { id } = await one(cwd, iid, "id");
  await graphql(cwd, `mutation($id: ID!) { ${draft ? "convertPullRequestToDraft" : "markPullRequestReadyForReview"}(input: { pullRequestId: $id }) { clientMutationId } }`, { id });
}

export async function resolveDiscussion(cwd, _iid, discussionId, resolved) {
  const id = String(discussionId).split(":")[2];
  await graphql(cwd, `mutation($id: ID!) { ${resolved ? "resolveReviewThread" : "unresolveReviewThread"}(input: { threadId: $id }) { clientMutationId } }`, { id });
}

// A comment on a line or on the conversation, by the start of its id.
export const editNote = (cwd, _iid, note, body) => graphql(cwd, note.node.startsWith("PRRC_")
  ? "mutation($id: ID!, $b: String!) { updatePullRequestReviewComment(input: { pullRequestReviewCommentId: $id, body: $b }) { clientMutationId } }"
  : "mutation($id: ID!, $b: String!) { updateIssueComment(input: { id: $id, body: $b }) { clientMutationId } }", { id: note.node, b: body });
export const deleteNote = (cwd, _iid, note) => graphql(cwd,
  `mutation($id: ID!) { ${note.node.startsWith("PRRC_") ? "deletePullRequestReviewComment" : "deleteIssueComment"}(input: { id: $id }) { clientMutationId } }`, { id: note.node });

export async function create(cwd, base) {
  const push = await exec("git", ["push", "-u", "origin", "HEAD"], { cwd });
  if (push.code !== 0) throw new Error(push.stderr.trim().split("\n").pop() || "git push failed");
  await gh(cwd, ["pr", "create", "--fill", "--draft", ...(base ? ["--base", base] : [])]);
}
