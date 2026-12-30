import test from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import { settingsFor, slug, stateOf } from "../skills/build/session.mjs";

test("a branch gives a folder name", () => {
  assert.equal(slug("me/ABC-123 fix"), "me-ABC-123-fix");
  assert.equal(slug("../../etc"), "etc");
});

test("without settings, worktrees go under ~/.herdr/worktrees/<repo>", () => {
  assert.deepEqual(settingsFor("/dev/app"), { directory: `${os.homedir()}/.herdr/worktrees/app`, setup: [], teardown: [] });
});

test("the project's settings win, and both setups run, the person's first", () => {
  const mine = { directory: "/trees", setup: "mine", teardown: "mine-down", repos: { "/dev/app": { directory: "own", setup: "own" } } };
  assert.equal(settingsFor("/dev/other", mine).directory, "/trees/other");
  assert.deepEqual(settingsFor("/dev/app", mine), { directory: "/dev/app/own", setup: ["mine", "own"], teardown: ["mine-down"] });
  assert.deepEqual(settingsFor("/dev/app", mine, { directory: ".trees", setup: "theirs", teardown: "theirs-down" }),
    { directory: "/dev/app/.trees", setup: ["mine", "theirs"], teardown: ["theirs-down", "mine-down"] });
});

test("a question anywhere in the session blocks it", () => {
  assert.equal(stateOf([]), "unknown");
  assert.equal(stateOf([{ state: "done" }]), "done");
  assert.equal(stateOf([{ state: "working" }, { id: "sub", state: "blocked" }]), "blocked");
});
