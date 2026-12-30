// Turns what GitHub answers into GitLab's shapes, which the view reads, and the view's positions into what GitHub
// wants back. Pure functions: no Herdr, no network.
//
// A discussion's id is `rc:<first comment>:<thread>` (on lines), `ic:<id>` (a conversation comment), `rv:<id>` (a review's
// text) or `ev:<id>` (an event, a system note as on GitLab).

export const OPINIONS = "latestOpinionatedReviews(first: 50) { nodes { id state author { login } } }";
export const ROLLUP = "commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }";

export const PR_FIELDS = `number title body url state isDraft mergedAt updatedAt headRefName baseRefName headRefOid baseRefOid isCrossRepository
  author { login ... on User { name } } mergeable mergeStateStatus totalCommentsCount ${ROLLUP}`;

const AUTHOR = "author { login ... on User { name } }";
export const THREAD_FIELDS = `id isResolved resolvedBy { login name } path line originalLine startLine originalStartLine diffSide startDiffSide
  comments(first: 100) { nodes { id databaseId body createdAt state ${AUTHOR} } }`;

export const TIMELINE_TYPES = "ISSUE_COMMENT, PULL_REQUEST_REVIEW, PULL_REQUEST_COMMIT, HEAD_REF_FORCE_PUSHED_EVENT, REVIEW_REQUESTED_EVENT, READY_FOR_REVIEW_EVENT, CONVERT_TO_DRAFT_EVENT, MERGED_EVENT, CLOSED_EVENT, REOPENED_EVENT";
const ACTOR = "id createdAt actor { login ... on User { name } }";
export const TIMELINE_FIELDS = `__typename
  ... on IssueComment { id databaseId body createdAt ${AUTHOR} }
  ... on PullRequestReview { id databaseId body createdAt state ${AUTHOR} }
  ... on PullRequestCommit { id commit { abbreviatedOid messageHeadline committedDate author { name user { login } } } }
  ... on ReviewRequestedEvent { ${ACTOR} requestedReviewer { ... on User { login } ... on Bot { login } ... on Team { slug } } }
  ... on HeadRefForcePushedEvent { ${ACTOR} } ... on ReadyForReviewEvent { ${ACTOR} } ... on ConvertToDraftEvent { ${ACTOR} }
  ... on MergedEvent { ${ACTOR} } ... on ClosedEvent { ${ACTOR} } ... on ReopenedEvent { ${ACTOR} }`;

export const SIDEBAR_FIELDS = `author { login } reviewDecision ${OPINIONS}
  latestReviews(first: 50) { nodes { state author { login ... on User { name } } } }
  reviewRequests(first: 50) { nodes { requestedReviewer { ... on User { login name } ... on Bot { login } ... on Team { slug name } } } }
  assignees(first: 20) { nodes { login name } } participants(first: 50) { nodes { login name } } labels(first: 50) { nodes { name color } }`;

export const CHECKS_FIELDS = `headRefOid commits(last: 1) { nodes { commit { statusCheckRollup { contexts(first: 100) { nodes { __typename
  ... on CheckRun { databaseId name status conclusion detailsUrl checkSuite { workflowRun { workflow { name } } } }
  ... on StatusContext { id context state targetUrl } } } } } } }`;

export const user = (u) => ({ username: u?.login ?? u?.slug ?? "ghost", name: u?.name || (u?.login ?? u?.slug ?? "ghost") });

const rollup = (n) => n.commits?.nodes?.[0]?.commit?.statusCheckRollup ?? null;
const STATE = { SUCCESS: "success", FAILURE: "failed", ERROR: "failed", PENDING: "running", EXPECTED: "running" };
const pipelineId = (sha) => String(sha).slice(0, 7);

const MERGE = { DIRTY: "conflict", DRAFT: "draft_status", CLEAN: "mergeable", HAS_HOOKS: "mergeable", BEHIND: "behind", BLOCKED: "blocked", UNSTABLE: "checks not green" };

export function pullRequest(n) {
  const checks = STATE[rollup(n)?.state];
  return {
    iid: n.number,
    title: n.title,
    description: n.body ?? "",
    web_url: n.url,
    state: n.state === "OPEN" ? "opened" : n.state === "MERGED" ? "merged" : "closed",
    draft: Boolean(n.isDraft),
    author: user(n.author),
    source_branch: n.headRefName,
    target_branch: n.baseRefName,
    source_project_id: n.isCrossRepository ? "fork" : "same",
    target_project_id: "same",
    sha: n.headRefOid,
    diff_refs: { base_sha: n.baseRefOid, start_sha: n.baseRefOid, head_sha: n.headRefOid },
    updated_at: n.updatedAt,
    merged_at: n.mergedAt ?? null,
    user_notes_count: n.totalCommentsCount ?? 0,
    has_conflicts: n.mergeable === "CONFLICTING",
    detailed_merge_status: MERGE[n.mergeStateStatus] ?? null,
    head_pipeline: checks ? { id: pipelineId(n.headRefOid), status: checks, web_url: `${n.url}/checks` } : null,
  };
}

// The latest approval or request for changes of each reviewer is what counts, not later plain comments.
const opinions = (n) => n.latestOpinionatedReviews.nodes.map((r) => ({ username: r.author?.login, state: REVIEW[r.state] }));
const REVIEW = { APPROVED: "APPROVED", CHANGES_REQUESTED: "REQUESTED_CHANGES", COMMENTED: "REVIEWED", DISMISSED: "UNAPPROVED" };

export function summary(n, me) {
  const state = opinions(n).find((r) => r.username === me)?.state ?? null;
  return { approved: state === "APPROVED", state, commented: n.mine.totalCount > 0 };
}

const isApproved = (n) => {
  const states = opinions(n).map((r) => r.state);
  return n.reviewDecision ? n.reviewDecision === "APPROVED" : states.includes("APPROVED") && !states.includes("REQUESTED_CHANGES");
};

// GitHub doesn't say how many approvals are missing: `left` is null.
export function status(n) {
  return { pipeline: STATE[rollup(n)?.state] ?? null, pipelinePath: `${new URL(n.url).pathname}/checks`, stages: [],
    approved: isApproved(n), left: null, conflicts: n.mergeable === "CONFLICTING" };
}

export function sidebar(n, me) {
  const said = new Map(n.latestReviews.nodes.map((r) => [r.author?.login, { ...user(r.author), state: REVIEW[r.state] ?? null }]));
  for (const r of opinions(n)) if (said.has(r.username)) said.get(r.username).state = r.state;
  for (const { requestedReviewer: r } of n.reviewRequests.nodes) if (r) said.set(r.login ?? r.slug, { ...user(r), state: "UNREVIEWED" });
  const reviewers = [...said.values()].filter((r) => r.username !== n.author?.login).map((r) => ({ ...r, approved: r.state === "APPROVED" }));
  const by = reviewers.filter((r) => r.approved).length;
  const count = `${by} approval${by === 1 ? "" : "s"}`;
  return {
    assignees: n.assignees.nodes.map(user),
    reviewers,
    participants: n.participants.nodes.map(user),
    labels: n.labels.nodes.map((l) => ({ title: l.name, color: `#${l.color}`, textColor: textOn(l.color) })),
    approved: isApproved(n),
    approvals: isApproved(n) ? `Approved · ${count}` : n.reviewDecision === "CHANGES_REQUESTED" ? "Changes requested"
      : n.reviewDecision === "REVIEW_REQUIRED" ? `Review required${by ? ` · ${count}` : ""}` : by ? count : "No approval required",
    approvedBy: reviewers.filter((r) => r.approved).map((r) => r.username),
    canApprove: n.author?.login !== me,
  };
}

// Black or white, the one that reads on the label's color.
function textOn(hex) {
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 150 ? "#1f2328" : "#ffffff";
}

const CONCLUSION = { SUCCESS: "success", FAILURE: "failed", TIMED_OUT: "failed", STARTUP_FAILURE: "failed", CANCELLED: "canceled",
  SKIPPED: "skipped", NEUTRAL: "skipped", STALE: "skipped", ACTION_REQUIRED: "manual" };

// The checks as a pipeline: a stage per workflow.
export function pipeline(n) {
  const checks = rollup(n)?.contexts.nodes;
  if (!checks) return null;
  const list = checks.map((c) => (c.__typename === "CheckRun"
    ? { id: c.databaseId, name: c.name, stage: c.checkSuite?.workflowRun?.workflow?.name ?? "Checks", web_path: c.detailsUrl,
      status: c.status === "COMPLETED" ? CONCLUSION[c.conclusion] ?? "skipped" : c.status === "IN_PROGRESS" ? "running" : "pending" }
    : { id: c.id, name: c.context, stage: "Checks", web_path: c.targetUrl, status: STATE[c.state] ?? "pending" }));
  return { id: pipelineId(n.headRefOid), list: list.map((j) => ({ ...j, allow_failure: false, downstream_path: null })) };
}

export function file(f) {
  return {
    old_path: f.previous_filename ?? f.filename,
    new_path: f.filename,
    diff: f.patch ?? "",
    new_file: f.status === "added",
    deleted_file: f.status === "removed",
    renamed_file: f.status === "renamed",
    collapsed: f.patch === undefined && (f.changes ?? 0) > 0,
    too_large: false,
  };
}

export const commit = (c) => ({ id: c.sha, short_id: c.sha.slice(0, 8), title: String(c.commit?.message ?? "").split("\n")[0],
  author_name: c.commit?.author?.name ?? null, created_at: c.commit?.committer?.date ?? null });

const at = (line, side) => (side === "LEFT" ? { old_line: line, new_line: null } : { new_line: line, old_line: null });

// An outdated thread keeps the line it was on, but that line isn't in today's diff.
export function threadPosition(t) {
  const end = t.line ?? t.originalLine;
  const start = t.startLine ?? t.originalStartLine;
  const side = t.diffSide ?? "RIGHT";
  return {
    old_path: t.path,
    new_path: t.path,
    ...at(end, side),
    ...(start != null && start !== end ? { line_range: { start: at(start, t.startDiffSide ?? side), end: at(end, side) } } : {}),
    outdated: t.line == null,
  };
}

const note = (c, extra = {}) => ({ id: c.databaseId, node: c.id, body: c.body ?? "", author: user(c.author), created_at: c.createdAt,
  system: false, resolvable: false, resolved: false, ...extra });
const event = (e, body, author = user(e.actor), created_at = e.createdAt) => ({ id: `ev:${e.id}`, notes: [{ id: e.id, body, author, created_at, system: true }] });

const VERDICT = { APPROVED: "approved", CHANGES_REQUESTED: "requested changes", DISMISSED: "had their review dismissed" };
const EVENTS = { HeadRefForcePushedEvent: "force-pushed the branch, commits changed", ReadyForReviewEvent: "marked this as ready", ConvertToDraftEvent: "marked this as a draft",
  MergedEvent: "merged this", ClosedEvent: "closed this", ReopenedEvent: "reopened this" };

export function discussions(threads, timeline) {
  const out = [];
  for (const t of threads) {
    // The comments of a review you started on GitHub's site and didn't submit are left there.
    const said = t.comments.nodes.filter((c) => c.state !== "PENDING");
    if (!said.length) continue;
    const position = threadPosition(t);
    const by = t.isResolved ? user(t.resolvedBy) : null;
    out.push({ id: `rc:${said[0].databaseId}:${t.id}`, notes: said.map((c) => note(c, { position, resolvable: true, resolved: Boolean(t.isResolved), resolved_by: by })) });
  }
  let pushed = null;
  for (const e of timeline) {
    if (e.__typename === "PullRequestCommit") {
      const c = e.commit;
      if (!pushed) out.push(pushed = event(e, "", { username: c.author?.user?.login ?? c.author?.name ?? "ghost", name: c.author?.name }, c.committedDate));
      (pushed.commits ??= []).push(c);
      const n = pushed.commits.length;
      pushed.notes[0].body = `added ${n} commit${n > 1 ? "s" : ""}\n<ul>${pushed.commits.map((x) => `<li>${x.abbreviatedOid} - ${x.messageHeadline.replace(/</g, "‹")}</li>`).join("")}</ul>`;
      continue;
    }
    pushed = null;
    if (e.__typename === "IssueComment") out.push({ id: `ic:${e.databaseId}`, notes: [note(e)] });
    else if (e.__typename === "PullRequestReview") {
      if (e.state === "PENDING") continue;
      if (VERDICT[e.state]) out.push(event(e, VERDICT[e.state], user(e.author)));
      if (e.body?.trim()) out.push({ id: `rv:${e.databaseId}`, notes: [note(e, { fixed: true })] });
    } else if (e.__typename === "ReviewRequestedEvent") out.push(event(e, `requested a review${e.requestedReviewer ? ` from @${user(e.requestedReviewer).username}` : ""}`));
    else if (EVENTS[e.__typename]) out.push(event(e, EVENTS[e.__typename]));
  }
  return out.sort((a, b) => String(a.notes[0].created_at).localeCompare(String(b.notes[0].created_at)));
}

const hasLine = (p) => Boolean(p) && (p.new_line != null || p.old_line != null);
const edge = (e) => (e.new_line != null ? ["RIGHT", e.new_line] : ["LEFT", e.old_line]);

// A position of the view as the review comment GitHub takes: a line, or a range from start_line to line.
export function lineComment(position, body) {
  const [side, line] = edge(position);
  const out = { path: position.new_path ?? position.old_path, line, side, body };
  if (!position.line_range) return out;
  const [startSide, startLine] = edge(position.line_range.start);
  if (startSide === side && startLine === line) return out;
  if (startSide === side && startLine > line) return { ...out, line: startLine, start_line: line, start_side: side };
  return { ...out, start_line: startLine, start_side: startSide };
}

// What to send for a list of pending comments: replies one by one, the rest as one review.
export function plan(notes) {
  return {
    replies: notes.filter((x) => x.discussion_id),
    lines: notes.filter((x) => !x.discussion_id && hasLine(x.position)),
    general: notes.filter((x) => !x.discussion_id && !hasLine(x.position)),
  };
}
