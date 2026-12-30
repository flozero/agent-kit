import { exec, appHome } from "herdr";
import * as fs from "fs/promises";

const cacheDir = () => `${appHome()}/mods/review/.cache`;

// A file only you can read, replaced in one go.
export async function writePrivate(file, value) {
  const tmp = `${file}.${Date.now()}-${Math.random().toString(36).slice(2)}.tmp`;
  await exec("sh", ["-c", 'mkdir -p "$1" && chmod 700 "$1"', "sh", cacheDir()]);
  await fs.writeFile(tmp, JSON.stringify(value));
  const r = await exec("mv", ["-f", tmp, file]);
  if (r.code !== 0) throw new Error(r.stderr.trim());
}

// Runs `use(file)` with the body in a file: it never shows in the process list.
export async function withBody(body, use) {
  const file = `${cacheDir()}/body-${Date.now()}-${Math.random().toString(36).slice(2)}.json`;
  await writePrivate(file, body);
  try { return await use(file); } finally { await exec("rm", ["-f", file]).catch(() => {}); }
}
