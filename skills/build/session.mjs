#!/usr/bin/env node
// Claude sessions in their own git worktree, in Rex or in Herdr: the one this runs in makes them.
import { execFile, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const USAGE = `usage:
  session.mjs new --branch <branch> [--name <name>] [--model <model>] [--effort <level>] [--from <folder in the repo>] < first-message
  session.mjs wait <session>            until it stops working; prints its state
  session.mjs read <session>            its screen
  session.mjs send <session> < message
  session.mjs close <session> <worktree>  ends it and removes the worktree; the branch stays`;
const AGENT_STARTS_WITHIN = 10 * 60 * 1000;
// Runs the setup steps where the user sees them, then becomes the agent.
const START = 'n=$1; shift; while [ "$n" -gt 0 ]; do sh -c "$1" || echo "worktree: setup step failed"; shift; n=$((n - 1)); done; exec "$@"';

export const slug = (branch) => branch.replace(/[^\p{L}\p{N}._-]+/gu, "-").replace(/^[-.]+|-+$/g, "");

const expand = (p, base) => path.resolve(base, p.replace(/^~(?=\/|$)/, os.homedir()));

/** Where the checkout goes and what runs around it: the project's settings, then the person's, as Herdr's New worktree. */
export function settingsFor(repo, mine = {}, project = {}) {
  const own = Object.entries(mine.repos ?? {}).find(([p]) => expand(p, repo) === repo)?.[1] ?? {};
  const folder = project.directory ?? own.directory;
  return {
    directory: folder ? expand(folder, repo) : path.join(expand(mine.directory ?? "~/.herdr/worktrees", repo), path.basename(repo)),
    setup: [mine.setup, project.setup ?? own.setup].filter(Boolean),
    teardown: [project.teardown ?? own.teardown, mine.teardown].filter(Boolean),
  };
}

/** What the agent does, from the statuses it reported. A sub-agent that waits for an answer blocks the whole session. */
export function stateOf(records) {
  if (!records.length) return "unknown";
  return records.some((r) => r.state === "blocked") ? "blocked" : records[0].state;
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { if (e.code === "ENOENT") return {}; throw new Error(`${file}: ${e.message}`); }
}

function settings(repo) {
  return settingsFor(repo, readJson(path.join(herdrHome(), "settings.json")).worktrees, readJson(path.join(repo, ".herdr/settings.json")).worktrees);
}

const run = (command, args) => new Promise((resolve, reject) => {
  execFile(command, args, { maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => (error ? reject(new Error(String(stderr || error.message).trim())) : resolve(stdout)));
});
const git = async (folder, ...args) => (await run("git", ["-C", folder, ...args])).trim();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const mainCheckout = async (folder) => path.dirname(await git(folder, "rev-parse", "--path-format=absolute", "--git-common-dir"));

const herdrHome = () => process.env.HERDR_APP_HOME ?? path.join(os.homedir(), ".config/herdr-app");

// A full block id also names the Rex session that holds it.
const block = (id) => ["-s", id, "-b", id];
const callBlock = async (id, method) => JSON.parse(await run("rex", ["block", "call", ...block(id), method]));

const rex = {
  status: async (id) => stateOf((await callBlock(id, "program_status")).records),
  folder: async (id) => (await callBlock(id, "process")).child?.cwd,
  read: (id) => run("rex", ["capture", ...block(id), "--trim"]),
  send: (id, message) => run("rex", ["send", "--submit", ...block(id), message]),
  end: (id) => run("rex", ["block", "close", "-s", id, id]),
};
const terminal = async (id) => JSON.parse(await run("hc", ["get", id, "--json"]));
const herdr = {
  status: async (id) => (await terminal(id)).status ?? "unknown",
  folder: async (id) => (await terminal(id)).cwd,
  read: (id) => run("hc", ["read", id]),
  send: (id, message) => run("hc", ["send", id, message]),
  end: (id) => run("hc", ["kill", id]),
};
const appOf = (id) => (id.startsWith("block:") ? rex : herdr);

const environment = (repo, checkout, branch) => ({ HERDR_WORKTREE_REPO: repo, HERDR_WORKTREE_PATH: checkout, HERDR_WORKTREE_BRANCH: branch });

async function addWorktree(repo, checkout, branch) {
  const exists = await git(repo, "rev-parse", "--verify", "--quiet", `refs/heads/${branch}`).then(() => true, () => false);
  if (exists) return git(repo, "worktree", "add", checkout, branch);
  await git(repo, "fetch", "origin");
  const base = await git(repo, "symbolic-ref", "--short", "refs/remotes/origin/HEAD");
  return git(repo, "worktree", "add", "--no-track", "-b", branch, checkout, base);
}

async function create(options, message) {
  if (!options.branch) throw new Error("--branch is required");
  if (!message || message.startsWith("-")) throw new Error("the first message comes on stdin, and can't start with a dash");
  if (process.env.REX_BLOCK) return createInRex(options, message);
  if (process.env.HC_TERMINAL_ID) return createInHerdr(options, message);
  throw new Error("run it from a terminal of Rex or Herdr");
}

/** Herdr's New worktree does it all: the checkout, the setup, the space and the agent. */
function createInHerdr(options, message) {
  const script = path.join(herdrHome(), "mods/worktree-sync/cli/request.sh");
  const args = Object.entries(options).flatMap(([key, value]) => [`--${key}`, value]);
  const done = spawnSync(script, args, { input: message, encoding: "utf8", stdio: ["pipe", "pipe", "inherit"] });
  if (done.status !== 0) throw new Error(done.error?.message ?? "Herdr did not make the worktree");
  console.log(done.stdout.trim().replace(/^terminal=/m, "session="));
}

async function createInRex({ branch, name, model, effort, from }, message) {
  const repo = await mainCheckout(from ?? process.cwd());
  const { directory, setup } = settings(repo);
  const checkout = path.join(directory, slug(branch));
  await addWorktree(repo, checkout, branch);

  const agent = ["claude", ...(model ? ["--model", model] : []), ...(effort ? ["--effort", effort] : []), message];
  const env = Object.entries(environment(repo, checkout, branch)).flatMap(([key, value]) => ["--env", `${key}=${value}`]);
  const made = JSON.parse(await run("rex", ["new", name ?? slug(branch), "-c", checkout, "--json", ...env, "--", "sh", "-c", START, "sh", String(setup.length), ...setup, ...agent]));
  const session = made.initial_windows[0].block_ids[0];
  console.log(`path=${checkout}\nsession=${session}`);

  for (const start = Date.now(); Date.now() - start < AGENT_STARTS_WITHIN; await sleep(1000)) {
    if ((await rex.status(session)) !== "unknown") return;
  }
  throw new Error("Claude did not start in 10 minutes: read its screen, the setup may have failed");
}

async function wait(session) {
  const app = appOf(session);
  let state = await app.status(session);
  while (state === "working") { await sleep(2000); state = await app.status(session); }
  console.log(state);
}

export async function send(session, message) {
  if (!message) throw new Error("the message comes on stdin");
  // Enter would pick an answer of the question that is open.
  if ((await appOf(session).status(session)) === "blocked") throw new Error("it waits for an answer on its screen: read it, and let the user answer there");
  await appOf(session).send(session, message);
}

async function close(session, folder) {
  const checkout = fs.realpathSync(folder);
  const repo = await mainCheckout(checkout);
  if (checkout === repo) throw new Error("this is the main checkout, not a worktree");
  if (await git(checkout, "status", "--porcelain")) throw new Error(`${checkout} has changes that are not committed: nothing was removed`);

  const runsIn = await appOf(session).folder(session).catch(() => null);
  if (runsIn && !`${runsIn}/`.startsWith(`${checkout}/`)) throw new Error(`${session} does not run in ${checkout}: nothing was removed`);
  const branch = await git(checkout, "branch", "--show-current");
  for (const step of settings(repo).teardown) {
    const done = spawnSync("sh", ["-c", step], { cwd: checkout, stdio: ["ignore", 2, 2], env: { ...process.env, ...environment(repo, checkout, branch) } });
    if (done.status !== 0) throw new Error("the teardown failed: nothing was removed");
  }
  if (runsIn) await appOf(session).end(session);
  await git(repo, "worktree", "remove", checkout);
}

const stdin = () => fs.readFileSync(0, "utf8").trim();

async function main([command, ...rest]) {
  const [session, folder] = rest;
  if (command === "new") {
    const text = { type: "string" };
    return create(parseArgs({ args: rest, options: { branch: text, name: text, model: text, effort: text, from: text } }).values, stdin());
  }
  if (command === "wait" && session) return wait(session);
  if (command === "read" && session) return console.log(await appOf(session).read(session));
  if (command === "send" && session) return send(session, stdin());
  if (command === "close" && folder) return close(session, folder);
  throw new Error(USAGE);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exitCode = 1; });
}
