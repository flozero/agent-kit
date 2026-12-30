import test from "node:test";
import assert from "node:assert/strict";
import { check, formatTarget, parseTarget, watch } from "../skills/watch-mr/watch.mjs";

const AT = "2026-12-29T12:00:00.000Z";
const LATER = "2026-12-29T13:00:00.000Z";
const target = (text = `group/sub/app!7@${AT}`) => parseTarget(text);
const note = (username, created_at, system = false) => ({ system, created_at, author: { username } });

function gitlab({ mr = {}, notes = [], pipelines = [], pipeline } = {}) {
  return async (path) => {
    assert.ok(path.startsWith("projects/group%2Fsub%2Fapp/"), path);
    if (path.includes("/notes?")) return notes;
    if (path.includes("/merge_requests/")) return { state: "opened", target_branch: "main", ...mr };
    if (path.includes("/pipelines?")) return pipelines;
    return pipeline;
  };
}
const news = (state, t = target()) => check(t, { api: gitlab(state), me: "florent", now: Date.parse(LATER) });

test("a target reads back as it was written", () => {
  for (const text of [`group/app!7@${AT}`, `group/app!7@${AT}+42`, "group/app#42"]) assert.equal(formatTarget(parseTarget(text)), text);
  assert.equal(parseTarget("group/app!7", AT).since, AT);
  for (const bad of ["app!7", "group/app", "group/app!x", "group/app!7; rm -rf ~"]) assert.throws(() => parseTarget(bad));
});

test("nothing new says nothing", async () => {
  assert.deepEqual(await news(), { lines: [], next: target() });
});

test("comments of others are news once, not mine nor the system's", async () => {
  const notes = [note("ana", LATER), note("florent", LATER), note("bob", LATER, true), note("ana", AT)];
  const r = await news({ notes });
  assert.match(r.lines[0], /1 new comment\(s\) from ana/);
  assert.equal(r.next.since, LATER);
  assert.deepEqual((await news({ notes }, r.next)).lines, []);
});

test("a name can't bring its own text", async () => {
  assert.doesNotMatch((await news({ notes: [note("a\n[x]<b>", LATER)] })).lines[0], /[\n[<]/);
});

test("each pipeline of an open merge request is reported once", async () => {
  const mr = { head_pipeline: { id: 42, status: "failed" } };
  const r = await news({ mr });
  assert.match(r.lines[0], /pipeline 42 is failed/);
  assert.deepEqual((await news({ mr }, r.next)).lines, []);
  assert.deepEqual((await news({ mr: { head_pipeline: { id: 43, status: "running" } } }, r.next)).lines, []);
});

test("a merge waits for its pipeline, or ten minutes when there is none", async () => {
  const mr = { state: "merged", merge_commit_sha: "abc", merged_at: AT };
  assert.deepEqual((await news({ mr, pipelines: [{ id: 9, status: "running" }] })).lines, []);
  const done = await news({ mr, pipelines: [{ id: 9, status: "success" }] });
  assert.match(done.lines[0], /merged, its pipeline 9 is success/);
  assert.equal(done.next, null);
  assert.match((await news({ mr })).lines[0], /no pipeline ran/);
  assert.deepEqual((await news({ mr: { ...mr, merged_at: LATER } })).lines, []);
});

test("a closed merge request and a settled pipeline are over", async () => {
  assert.equal((await news({ mr: { state: "closed" } })).next, null);
  const r = await news({ pipeline: { status: "manual" } }, target("group/sub/app#42"));
  assert.deepEqual(r, { lines: ["pipeline group/sub/app#42 is manual"], next: null });
});

test("it waits until there is news, and keeps the targets that go on", async () => {
  let rounds = 0;
  const api = (path) => gitlab({ pipeline: { status: rounds < 2 ? "running" : "success" } })(path);
  const r = await watch([target(), target("group/sub/app#42")], { api, me: "florent", every: 1, sleep: async () => { rounds++; } });
  assert.equal(rounds, 2);
  assert.deepEqual(r.next, [target()]);
});

test("it gives up when GitLab keeps failing", async () => {
  const api = async () => { throw new Error("401 Unauthorized"); };
  await assert.rejects(watch([target()], { api, me: "florent", every: 1, sleep: async () => {} }), /5 times in a row: 401/);
});
