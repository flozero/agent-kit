#!/usr/bin/env node
// Waits for news on GitLab merge requests and pipelines, prints it and exits. Run it in the background: the agent that
// started it wakes up when it ends. Needs only glab, no terminal app.
import { execFile } from "node:child_process";
import { pathToFileURL } from "node:url";

const PROJECT = "([\\w.-]+(?:/[\\w.-]+)+)";
const MR = new RegExp(`^${PROJECT}!(\\d+)(?:@(\\d{4}-\\d\\d-\\d\\dT[\\d:.]+Z))?(?:\\+(\\d+))?$`);
const PIPELINE = new RegExp(`^${PROJECT}#(\\d+)$`);
const SETTLED = new Set(["success", "failed", "canceled", "skipped", "manual"]);
// A merge whose target branch runs nothing never gets a pipeline.
const NO_PIPELINE_AFTER = 10 * 60 * 1000;
const MAX_FAILURES = 5;

/** `group/project!7`, with the last comment seen (`@date`) and the last pipeline reported (`+id`), or `group/project#42`. */
export function parseTarget(text, now = new Date().toISOString()) {
  const mr = text.match(MR);
  if (mr) return { kind: "mr", project: mr[1], number: mr[2], since: mr[3] ?? now, pipeline: Number(mr[4] ?? 0) };
  const pipeline = text.match(PIPELINE);
  if (pipeline) return { kind: "pipeline", project: pipeline[1], number: pipeline[2] };
  throw new Error(`expected <group/project>!<merge request> or <group/project>#<pipeline>, got ${text}`);
}

export function formatTarget(t) {
  if (t.kind === "pipeline") return `${t.project}#${t.number}`;
  return `${t.project}!${t.number}@${t.since}${t.pipeline ? `+${t.pipeline}` : ""}`;
}

export function newNotes(notes, since, me) {
  return notes.filter((n) => !n.system && n.created_at > since && n.author?.username !== me).sort((a, b) => a.created_at.localeCompare(b.created_at));
}

// Names are written by other people and end up in the agent's context.
const plain = (name) => String(name ?? "someone").replace(/[^\p{L}\p{N} .,_-]/gu, "");

/** News on one target: `lines` to report, and `next`, the target to go on with (null when it is over). */
export async function check(t, { api, me, now = Date.now() }) {
  const project = `projects/${encodeURIComponent(t.project)}`;
  if (t.kind === "pipeline") {
    const pipeline = await api(`${project}/pipelines/${t.number}`);
    return SETTLED.has(pipeline.status) ? { lines: [`pipeline ${formatTarget(t)} is ${pipeline.status}`], next: null } : { lines: [], next: t };
  }

  const ref = `${t.project}!${t.number}`;
  const mr = await api(`${project}/merge_requests/${t.number}`);
  if (mr.state === "closed") return { lines: [`merge request ${ref} was closed without merging`], next: null };

  const next = { ...t };
  const lines = [];
  const notes = newNotes(await api(`${project}/merge_requests/${t.number}/notes?sort=desc&order_by=created_at&per_page=100`), t.since, me);
  if (notes.length) {
    const who = [...new Set(notes.map((n) => plain(n.author?.username)))].join(", ");
    lines.push(`merge request ${ref} has ${notes.length} new comment(s) from ${who}, since ${t.since}`);
    next.since = notes.at(-1).created_at;
  }

  if (mr.state === "merged") {
    const pipeline = await mergePipeline(project, mr, api);
    if (pipeline && SETTLED.has(pipeline.status)) return { lines: [...lines, `merge request ${ref} is merged, its pipeline ${pipeline.id} is ${pipeline.status}`], next: null };
    if (!pipeline && now - Date.parse(mr.merged_at) > NO_PIPELINE_AFTER) return { lines: [...lines, `merge request ${ref} is merged, no pipeline ran for it`], next: null };
    return { lines, next };
  }

  const head = mr.head_pipeline;
  if (head && head.id !== t.pipeline && SETTLED.has(head.status)) {
    lines.push(`merge request ${ref}: its pipeline ${head.id} is ${head.status}`);
    next.pipeline = head.id;
  }
  return { lines, next };
}

async function mergePipeline(project, mr, api) {
  for (const sha of [mr.merge_commit_sha, mr.squash_commit_sha, mr.sha].filter(Boolean)) {
    const list = await api(`${project}/pipelines?sha=${sha}&ref=${encodeURIComponent(mr.target_branch)}`);
    if (list.length) return list[0];
  }
  return null;
}

function glab(path) {
  return new Promise((resolve, reject) => {
    execFile("glab", ["api", path], { maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) return reject(new Error(String(stderr || error.message).trim()));
      try { resolve(JSON.parse(stdout)); } catch { reject(new Error(`glab api ${path}: not JSON`)); }
    });
  });
}

/** Returns once something happened. A target that ended is left out of `next`. */
export async function watch(targets, { api, me, every, sleep }) {
  for (let failures = 0; ;) {
    const results = [];
    let error = null;
    for (const target of targets) {
      try { results.push(await check(target, { api, me })); } catch (e) { error = e; results.push({ lines: [], next: target }); }
    }
    const lines = results.flatMap((r) => r.lines);
    if (lines.length) return { lines, next: results.map((r) => r.next).filter(Boolean) };
    failures = error ? failures + 1 : 0;
    if (failures >= MAX_FAILURES) throw new Error(`GitLab failed ${failures} times in a row: ${error.message}`);
    await sleep(every * 1000);
  }
}

async function main(argv) {
  const at = argv.indexOf("--every");
  const every = at < 0 ? 60 : Number(argv.splice(at, 2)[1]);
  if (!argv.length || !(every > 0)) throw new Error("usage: watch.mjs [--every <seconds>] <group/project>!<merge request> | <group/project>#<pipeline> ...");
  const targets = argv.map((a) => parseTarget(a));
  const me = (await glab("user")).username;
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const { lines, next } = await watch(targets, { api: glab, me, every, sleep });
  for (const line of lines) console.log(line);
  console.log(next.length ? `Go on with: ${next.map((t) => `'${formatTarget(t)}'`).join(" ")}` : "Nothing left to watch.");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exitCode = 1; });
}
