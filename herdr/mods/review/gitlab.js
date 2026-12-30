import { exec } from "herdr";
import { withBody } from "./cli.js";
import { position } from "./diff.js";
import { parsePages } from "./pages.js";

export const info = { name: "GitLab", sign: "!", what: "merge request", short: "MR", pipeline: "Pipeline", pending: "pending on GitLab", files: "diffs",
  read: (n) => [`glab mr view ${n} --comments`, `glab mr diff ${n}`], suggestion: (above) => `suggestion:-${above}+0` };

// glab renews an expired OAuth token itself, with a refresh token that works once: when calls run at the same time, the
// first renews it and the others fail with invalid_grant. They are run again once the new token is saved.
const RENEW_RETRIES = 3;
async function glab(cwd, args) {
  let r = await exec("glab", args, { cwd });
  for (let i = 0; i < RENEW_RETRIES && r.code !== 0 && /invalid_grant/.test(r.stderr || r.stdout || ""); i++) {
    await exec("sleep", [String(0.5 * (i + 1))]);
    r = await exec("glab", args, { cwd });
  }
  if (r.code !== 0) {
    const said = (r.stderr || r.stdout || "").split("\n").map((l) => l.trim()).filter((l) => l && l !== "ERROR").join(" ");
    throw new Error(said || `glab exited with ${r.code}`);
  }
  return r.stdout;
}

const parsed = (text) => (text.trim() ? JSON.parse(text) : null);
const get = async (cwd, path) => JSON.parse(await glab(cwd, ["api", path]));
const all = async (cwd, path) => parsePages(await glab(cwd, ["api", "--paginate", path]));

const send = (cwd, method, path, body = {}) => withBody(body, async (file) =>
  parsed(await glab(cwd, ["api", "-X", method, "-H", "Content-Type: application/json", "--input", file, path])));

async function graphql(cwd, query, variables) {
  const args = ["api", "graphql", "-f", `query=${query}`, ...Object.entries(variables).flatMap(([k, v]) => ["-f", `${k}=${v}`])];
  const d = JSON.parse(await glab(cwd, args));
  if (d.errors?.length) throw new Error(d.errors.map((e) => e.message).join("; "));
  return d.data;
}

const mrPath = (iid) => `projects/:id/merge_requests/${iid}`;

export const project = (cwd) => get(cwd, "projects/:id");
export const me = (cwd) => get(cwd, "user");
export const reviewing = (cwd, username) =>
  all(cwd, `projects/:id/merge_requests?state=opened&reviewer_username=${encodeURIComponent(username)}&order_by=updated_at&per_page=100`);
export const mergeRequest = (cwd, iid) => get(cwd, `${mrPath(iid)}?include_diverged_commits_count=true`);
export const forBranch = (cwd, branch) =>
  get(cwd, `projects/:id/merge_requests?state=opened&source_branch=${encodeURIComponent(branch)}`);
export const intoBranch = (cwd, branch) =>
  get(cwd, `projects/:id/merge_requests?state=opened&target_branch=${encodeURIComponent(branch)}&per_page=100`);
export const diffs = (cwd, iid) => all(cwd, `${mrPath(iid)}/diffs?per_page=100`);
export const discussions = (cwd, iid) => all(cwd, `${mrPath(iid)}/discussions?per_page=100`);
export const drafts = (cwd, iid) => all(cwd, `${mrPath(iid)}/draft_notes?per_page=100`);

export const comment = (cwd, iid, body) => send(cwd, "POST", `${mrPath(iid)}/notes`, { body });
export const discussion = (cwd, iid, body, position) => send(cwd, "POST", `${mrPath(iid)}/discussions`, { body, position });
export const reply = (cwd, iid, discussionId, body) => send(cwd, "POST", `${mrPath(iid)}/discussions/${discussionId}/notes`, { body });
export const lineComment = (cwd, iid, refs, file, row, body, from = null) =>
  send(cwd, "POST", `${mrPath(iid)}/discussions`, { body, position: position(refs, file, row, from) });

export const addDraft = (cwd, iid, draft) => send(cwd, "POST", `${mrPath(iid)}/draft_notes`, draft);
export const deleteDraft = (cwd, iid, id) => send(cwd, "DELETE", `${mrPath(iid)}/draft_notes/${id}`);

export const setState = (cwd, iid, event) => send(cwd, "PUT", mrPath(iid), { state_event: event });
export const raw = (cwd, path, ref) =>
  glab(cwd, ["api", `projects/:id/repository/files/${encodeURIComponent(path)}/raw?ref=${encodeURIComponent(ref)}`]);

export async function setDraft(cwd, projectPath, iid, draft) {
  const d = await graphql(cwd, `mutation($p: ID!, $i: String!) { mergeRequestSetDraft(input: { projectPath: $p, iid: $i, draft: ${draft ? "true" : "false"} }) { errors } }`,
    { p: projectPath, i: String(iid) });
  const errors = d.mergeRequestSetDraft?.errors ?? [];
  if (errors.length) throw new Error(errors.join("; "));
}


export const users = (cwd, search) => get(cwd, `projects/:id/users?per_page=20&search=${encodeURIComponent(search)}`);



export async function sidebar(cwd, projectPath, iid) {
  const d = await graphql(cwd, `query($p: ID!, $i: String!) { project(fullPath: $p) { mergeRequest(iid: $i) {
    assignees { nodes { username name } }
    reviewers { nodes { id username name mergeRequestInteraction { reviewState approved } } }
    participants { nodes { username name } }
    labels { nodes { title color textColor description } }
    approvalsLeft approvalsRequired approvedBy { nodes { username } } userPermissions { canApprove }
  } } }`, { p: projectPath, i: String(iid) });
  const m = d.project?.mergeRequest;
  if (!m) return null;
  return {
    assignees: m.assignees?.nodes ?? [],
    reviewers: (m.reviewers?.nodes ?? []).map((r) => ({ id: r.id, username: r.username, name: r.name, state: r.mergeRequestInteraction?.reviewState ?? null, approved: Boolean(r.mergeRequestInteraction?.approved) })),
    participants: m.participants?.nodes ?? [],
    labels: m.labels?.nodes ?? [],
    approvalsLeft: m.approvalsLeft ?? null,
    approvalsRequired: m.approvalsRequired ?? null,
    approvedBy: (m.approvedBy?.nodes ?? []).map((u) => u.username),
    canApprove: m.userPermissions?.canApprove ?? null,
  };
}

// The head pipeline with its jobs by stage, in one GraphQL call (the REST jobs list is paged and much slower).
// Each job is shaped as the REST one (status, allow_failure, stage) with paths instead of URLs.
export async function mrPipeline(cwd, projectPath, iid) {
  const d = await graphql(cwd, `query($p: ID!, $i: String!) { project(fullPath: $p) { mergeRequest(iid: $i) { headPipeline {
    id path stages { nodes { name jobs(first: 100) { nodes { id name status allowFailure webPath retried downstreamPipeline { path } } } } }
  } } } }`, { p: projectPath, i: String(iid) });
  const pipe = d.project?.mergeRequest?.headPipeline;
  if (!pipe) return null;
  const list = [];
  for (const stage of pipe.stages?.nodes ?? []) {
    for (const j of stage.jobs?.nodes ?? []) {
      if (j.retried) continue;
      list.push({
        id: Number(String(j.id).split("/").pop()),
        name: j.name,
        stage: stage.name,
        status: String(j.status ?? "created").toLowerCase(),
        allow_failure: Boolean(j.allowFailure),
        web_path: j.webPath ?? null,
        downstream_path: j.downstreamPipeline?.path ?? null,
      });
    }
  }
  return { id: Number(String(pipe.id).split("/").pop()), path: pipe.path, list };
}



export async function reviewSummary(cwd, projectPath, iids, username) {
  if (!iids.length) return {};
  const list = iids.map((i) => `"${Number(i)}"`).join(",");
  const d = await graphql(cwd, `query($p: ID!) { project(fullPath: $p) { mergeRequests(iids: [${list}], first: 100) { nodes {
    iid commenters { nodes { username } } reviewers { nodes { username mergeRequestInteraction { reviewState approved } } } } } } }`, { p: projectPath });
  return Object.fromEntries((d.project?.mergeRequests?.nodes ?? []).map((n) => {
    const me = (n.reviewers?.nodes ?? []).find((r) => r.username === username)?.mergeRequestInteraction;
    return [n.iid, {
      approved: Boolean(me?.approved),
      state: me?.reviewState ?? null,
      commented: (n.commenters?.nodes ?? []).some((c) => c.username === username),
    }];
  }));
}

export const authored = (cwd, username) =>
  all(cwd, `projects/:id/merge_requests?state=opened&author_username=${encodeURIComponent(username)}&order_by=updated_at&per_page=100`);

// With the head pipeline's stages; if GitLab refuses the bigger query, without them.
export async function mrStatus(cwd, projectPath, iids) {
  if (!iids.length) return {};
  const list = iids.map((i) => `"${Number(i)}"`).join(",");
  const query = (pipeline) => `query($p: ID!) { project(fullPath: $p) { mergeRequests(iids: [${list}], first: 100) { nodes {
    iid headPipeline { ${pipeline} } approved approvalsLeft approvedBy { nodes { username } } conflicts } } } }`;
  let d;
  try {
    d = await graphql(cwd, query("status path stages { nodes { name detailedStatus { group } } }"), { p: projectPath });
  } catch {
    d = await graphql(cwd, query("status path"), { p: projectPath });
  }
  return Object.fromEntries((d.project?.mergeRequests?.nodes ?? []).map((n) => [n.iid, {
    pipeline: n.headPipeline?.status?.toLowerCase() ?? null,
    pipelinePath: n.headPipeline?.path ?? null,
    stages: (n.headPipeline?.stages?.nodes ?? []).map((st) => ({ name: st.name, status: stageGroup(st.detailedStatus?.group) })),
    approved: Boolean(n.approved),
    left: n.approvalsLeft ?? 0,
    by: (n.approvedBy?.nodes ?? []).map((u) => u.username),
    conflicts: Boolean(n.conflicts),
  }]));
}

// GitLab's status group (success-with-warnings, waiting-for-resource...) as the job statuses the icons use.
function stageGroup(group) {
  const g = String(group ?? "created").replace(/-/g, "_");
  return g === "success_with_warnings" ? "warning" : g;
}


export const commits = (cwd, iid) => all(cwd, `projects/:id/merge_requests/${iid}/commits?per_page=100`);
export const commitDiff = (cwd, sha) => all(cwd, `projects/:id/repository/commits/${sha}/diff?per_page=100`);

export const resolveDiscussion = (cwd, iid, discussionId, resolved) => send(cwd, "PUT", `${mrPath(iid)}/discussions/${discussionId}`, { resolved });
export const editNote = (cwd, iid, note, body) => send(cwd, "PUT", `${mrPath(iid)}/notes/${note.id}`, { body });
export const deleteNote = (cwd, iid, note) => send(cwd, "DELETE", `${mrPath(iid)}/notes/${note.id}`);

// Publishes the pending comments, then gives the verdict.
export async function finish(cwd, projectPath, iid, then, count) {
  if (count) await send(cwd, "POST", `${mrPath(iid)}/draft_notes/bulk_publish`);
  try {
    if (then === "approve") await send(cwd, "POST", `${mrPath(iid)}/approve`);
    if (then === "unapprove") await send(cwd, "POST", `${mrPath(iid)}/unapprove`);
    if (then === "changes") {
      const d = await graphql(cwd, "mutation($p: ID!, $i: String!) { mergeRequestRequestChanges(input: { projectPath: $p, iid: $i }) { errors } }", { p: projectPath, i: String(iid) });
      const errors = d.mergeRequestRequestChanges?.errors ?? [];
      if (errors.length) throw new Error(errors.join("; "));
    }
  } catch (e) {
    throw count ? new Error(`the comments are published, then: ${e.message}`) : e;
  }
}

export const create = (cwd, base) => glab(cwd, ["mr", "create", "--fill", "--draft", "--yes", "--push", ...(base ? ["--target-branch", base] : [])]);
