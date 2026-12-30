import * as gitlab from "./gitlab.js";
import * as github from "./github.js";

// The view talks to one of these two modules: same functions, same shapes (GitLab's, as its REST API gives them).
// GitHub when origin is on a host with "github" in its name, else GitLab.
export async function forgeOf(exec, cwd) {
  const r = await exec("git", ["-C", cwd, "remote", "get-url", "origin"]).catch(() => null);
  return isGithub(r?.stdout) ? github : gitlab;
}

export function isGithub(url) {
  const host = String(url ?? "").trim().replace(/^[a-z+]+:\/\//, "").replace(/^[^@/]*@/, "").split(/[:/]/)[0];
  return host.includes("github");
}

export { gitlab };
