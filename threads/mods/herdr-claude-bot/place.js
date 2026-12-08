// Where a bot's files and programs are: this computer, or another machine Herdr is connected to.
// A mod runs where Herdr's window is, so a machine reached from afar (Settings → Machines) is
// read and written only through herdr-core: readTextFile and exec with `on`, and its file.write
// and terminal.run (`api`). `on` is a machine's name, null for this computer.
import { home, appHome, exec, readTextFile, writeTextFile, machines, window } from "herdr";
import * as fs from "fs/promises";
import { shortId, homeFrom, b64, native, listCall, parseList, scanCall, parseScan } from "./core.js";

const opts = (on) => (on ? { on } : undefined);
const known = new Map(); // on -> { home, windows }
const asking = new Map(); // on -> { p: Promise<{ home, windows } | null>, at }
// Its two calls end within 40 s; one asked by a copy that closed may never end: after this, ask again.
const REACH_LOST = 45000;

/** The machines whose bots are shown: this computer, then each other one whose layout Herdr has. */
export const machinesNow = () => [null, ...machines().filter((m) => m.name && m.layout === "ready").map((m) => m.name)];

/** A machine's home (with /) and whether it runs Windows; null until `reach` found out. */
export function where(on) {
  if (!on) return { home: home().replace(/\\/g, "/").replace(/\/+$/, ""), windows: window()?.platform === "windows" };
  return known.get(on) ?? null;
}

/** Finds out a machine's home and system, once (again after a failure, or when the asking never ended). Null when it can't be reached. */
export function reach(on) {
  if (!on) return Promise.resolve(where(null));
  if (known.has(on)) return Promise.resolve(known.get(on));
  const now = Date.now(), had = asking.get(on);
  if (had && now - had.at < REACH_LOST) return had.p;
  const mine = { at: now, p: null };
  mine.p = (async () => {
    // Windows first: a Unix machine has no cmd and refuses at once.
    const w = await exec("cmd", ["/d", "/c", "echo", "%USERPROFILE%"], { on, timeout: 20000 }).catch(() => null);
    let found = w?.code === 0 && /^[A-Za-z]:/.test(homeFrom(w.stdout)) ? { home: homeFrom(w.stdout), windows: true } : null;
    if (!found) {
      const u = await exec("sh", ["-c", 'printf %s "$HOME"'], { on, timeout: 20000 }).catch(() => null);
      if (u?.code === 0 && homeFrom(u.stdout).startsWith("/")) found = { home: homeFrom(u.stdout), windows: false };
    }
    if (found) known.set(on, found);
    if (asking.get(on) === mine) asking.delete(on);
    return found;
  })();
  asking.set(on, mine);
  return mine.p;
}

/** Calls herdr-core's API (`hc connect`). A mod can't write to a program's input, so the request
 *  goes through a file. Rejects with the core's message when it fails. */
export async function api(method, params) {
  const dir = `${appHome().replace(/\\/g, "/")}/data/herdr-claude-bot`, file = `api-${shortId()}.json`;
  await fs.mkdir(dir, { recursive: true }).catch(() => {});
  await writeTextFile(`${dir}/${file}`, JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) + "\n", null);
  try {
    const win = window()?.platform === "windows";
    const r = await exec(...(win ? ["cmd", ["/d", "/c", `hc connect < ${file}`]] : ["sh", ["-c", `hc connect < ${file}`]]), { cwd: dir, timeout: 60000 });
    const reply = r.stdout.split("\n").map((l) => { try { return JSON.parse(l); } catch { return null; } }).find((x) => x?.id === 1);
    if (!reply) throw new Error((r.stderr || r.stdout).trim().split("\n")[0] || "herdr-core didn't answer.");
    if (reply.error) throw new Error(reply.error.data?.message ?? reply.error.message);
    return reply.result;
  } finally { await fs.unlink(`${dir}/${file}`).catch(() => {}); }
}

/** Runs a program there. */
export const run = (cmd, args, on, more = {}) => exec(cmd, args, { ...more, ...(on ? { on } : {}) });

/** A text file there, or null. */
export const readText = (path, on) => readTextFile(path, opts(on)).catch(() => null);

/** Writes a file there only if it still holds `expected` (null: it isn't there); throws otherwise.
 *  There, the check and the write are two steps. */
export async function writeText(path, text, expected, on) {
  if (!on) return writeTextFile(path, text, expected);
  const w = await reach(on);
  if (!w) throw new Error(`${on} can't be reached.`);
  if ((await readText(path, on)) !== expected) throw new Error("It changed meanwhile.");
  await api("file.write", { path: native(path, w.windows), data: b64(text), on });
  return null;
}

/** Writes a file there whole without reading it first: for one the mod alone writes, once the
 *  caller knows it differs. */
export async function writeOver(path, text, on) {
  if (!on) return writeTextFile(path, text, await readText(path, null));
  const w = await reach(on);
  if (!w) throw new Error(`${on} can't be reached.`);
  await api("file.write", { path: native(path, w.windows), data: b64(text), on });
  return null;
}

/** Writes a file whole; false when it changed meanwhile. */
export async function put(path, text, on) {
  const old = await readText(path, on);
  if (old === text) return true;
  try { await writeText(path, text, old, on); return true; } catch { return false; }
}

/** What is in each folder there: its names, or null for one that isn't there. One program call for all. */
export async function lists(dirs, on) {
  if (!dirs.length) return [];
  if (!on) return Promise.all(dirs.map((d) => fs.readdir(d).catch(() => null)));
  const w = await reach(on);
  if (!w) throw new Error(`${on} can't be reached.`);
  const r = await run(...listCall(dirs, w.windows), on, { timeout: 30000 });
  if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().split("\n")[0] || `Couldn't list folders on ${on}.`);
  return parseList(r.stdout, dirs.length);
}
export const names = async (dir, on) => (await lists([dir], on).catch(() => [null]))[0] ?? [];
export const exists = async (dir, on) => (await lists([dir], on).catch(() => [null]))[0] !== null;

/** The bots' folder there (`root`): { bots: Map(bot -> the files in its work/), trash: [removed bots' folders] },
 *  and on another machine `texts`, the files a read needs (core.js scanCall), from the same call.
 *  Throws when the machine can't be reached, so its bots stay as last read. */
export async function scan(root, on) {
  if (!on) {
    const bots = new Map();
    for (const id of await fs.readdir(`${root}/bots`).catch(() => [])) bots.set(id, await fs.readdir(`${root}/bots/${id}/work`).catch(() => []));
    return { bots, trash: await fs.readdir(`${root}/trash`).catch(() => []) };
  }
  const w = await reach(on);
  if (!w) throw new Error(`${on} can't be reached.`);
  const r = await run(...scanCall(root, w.windows), on, { timeout: 30000 });
  if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().split("\n")[0] || "Couldn't list the bots there.");
  return parseScan(r.stdout);
}
