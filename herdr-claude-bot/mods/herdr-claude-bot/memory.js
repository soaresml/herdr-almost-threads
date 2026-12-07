// The Memory tab's reading: what Claude remembers for a bot and for each of its projects, read as
// little as possible. A cache file keeps each memory file's description and time, so a file is read
// once, again only when the folder watch says it changed, and never while the tab is closed.
// It also keeps when the person last looked at each bot's memory ("new" counts from there).
// On another machine (`on`), where nothing can be watched, one program call reads all of a bot's
// memory folders there: each file's name, time and header (scanRemote).
// A folder not read yet is "reading", one whose read failed "failed" (it keeps what was read before);
// neither is "no memories".
import { appHome, readTextFile, writeTextFile } from "herdr";
import * as fs from "fs/promises";
import { memoryHead, timeless, fileTimed, headsCall, parseHeads } from "./core.js";
import { fileTimes } from "./bots.js";
import { reach, run } from "./place.js";

const FILE = () => `${appHome().replace(/\\/g, "/")}/data/herdr-claude-bot/memory.json`;
let cache = null, saved = null; // { dirs: { [dir]: { [name]: { title, at } } }, seen: { [botId]: time } }

async function loadCache() {
  if (cache) return;
  saved = await readTextFile(FILE()).catch(() => null);
  try { cache = JSON.parse(saved ?? "null"); } catch {}
  if (!cache?.dirs) cache = { dirs: {}, seen: {} };
}
async function save() {
  for (let tries = 0; tries < 3; tries++) {
    const text = JSON.stringify(cache);
    if (text === saved) return;
    try { await writeTextFile(FILE(), text, saved); saved = text; return; } catch {}
    // Another copy wrote meanwhile: keep what it wrote and lay ours over it.
    saved = await readTextFile(FILE()).catch(() => null);
    let theirs = null;
    try { theirs = JSON.parse(saved ?? "null"); } catch {}
    if (theirs?.dirs) cache = { dirs: { ...theirs.dirs, ...cache.dirs }, seen: { ...theirs.seen, ...cache.seen }, dots: { ...theirs.dots, ...cache.dots } };
  }
}

const isMemory = (n) => n.endsWith(".md") && n !== "MEMORY.md";
async function head(dir, name) {
  const text = await readTextFile(`${dir}/${name}`).catch(() => null);
  return text === null ? null : memoryHead(text);
}
/** The cache's name for a folder: its path here, "<machine>|<path>" on another machine. */
const slot = (dir, on) => (on ? `${on}|${dir}` : dir);
const states = new Map(); // slot -> "ok" | "failed" (not there yet: "reading")

/** Whether a folder was read: "reading" (not yet), "ok", or "failed" (what was read before stays). */
export const stateOf = (dir, on = null) => states.get(slot(dir, on)) ?? "reading";

/** Brings one folder of this computer up to date. `changed`: paths a watch reported (null: only look
 *  for new and gone files; containing the folder itself: read everything again). Another machine's
 *  folders go through scanRemote. */
export async function scan(dir, changed = null, on = null) {
  if (on) return scanRemote([dir], on);
  await loadCache();
  const at = slot(dir, on), known = (cache.dirs[at] ??= {}), low = norm(dir);
  const all = changed?.some((p) => norm(p) === low);
  const names = await fs.readdir(dir).then((l) => l.filter(isMemory)).catch(() => []);
  const again = new Set((changed ?? []).map(norm).filter((p) => p.startsWith(low + "/")).map((p) => p.slice(low.length + 1)));
  const here = new Set(names);
  for (const n of Object.keys(known)) if (!here.has(n)) delete known[n];
  for (const n of names) {
    if (known[n] && !all && !again.has(n.toLowerCase())) continue;
    const h = await head(dir, n);
    if (h) known[n] = h; else delete known[n];
  }
  // A memory Claude hasn't dated yet: when its file changed, one program call for the folder,
  // and only for files read just now (or never asked).
  const undated = timeless(known);
  if (undated.length) fileTimed(known, undated, (await fileTimes([dir]).catch(() => new Map())).get(low) ?? new Map());
  if (!names.length) delete cache.dirs[at];
  states.set(at, "ok");
  await save();
}

/** Reads memory folders on another machine in one program call: every file's name, time and
 *  header. A call that fails or runs out of time marks them "failed" and keeps what they had. */
export async function scanRemote(dirs, on) {
  await loadCache();
  const w = await reach(on);
  const r = w ? await run(...headsCall(dirs, w.windows), on, { timeout: 60000 }).catch(() => null) : null;
  const got = r?.code === 0 ? parseHeads(r.stdout, dirs.length) : null;
  dirs.forEach((dir, i) => {
    const at = slot(dir, on);
    if (!got) { states.set(at, "failed"); return; }
    const known = {};
    for (const [n, f] of got[i] ?? []) {
      if (!isMemory(n)) continue;
      const h = memoryHead(f.text);
      // Not dated by Claude yet: when its file changed.
      known[n] = h.at ? h : { ...h, at: f.at, byFile: true };
    }
    if (Object.keys(known).length) cache.dirs[at] = known; else delete cache.dirs[at];
    states.set(at, "ok");
  });
  await save();
}
// A watch may spell a path with backslashes or in another case (Windows).
const norm = (p) => p.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

/** Whether a folder is there (Herdr's fs has no stat: listing it says). */
export const exists = (dir) => fs.readdir(dir).then(() => true, () => false);

/** A folder's memories from the cache, newest first: [{ file, name, title, at }]. */
export function entries(dir, on = null) {
  const known = cache?.dirs[slot(dir, on)] ?? {};
  return Object.entries(known).map(([name, h]) => ({ file: `${dir}/${name}`, name, title: h.title || name.replace(/\.md$/, ""), at: h.at }))
    .sort((a, b) => b.at - a.at || a.name.localeCompare(b.name));
}

/** When the person last looked at a bot's memory; looking now moves it to now. */
export async function look(id) {
  await loadCache();
  const before = cache.seen?.[id] ?? 0;
  (cache.seen ??= {})[id] = Date.now();
  await save();
  return before;
}

// ---- The panel's unread dots ------------------------------------------------------------------
// What the person last saw of each bot's Tasks and Memory, kept with the cache so a reload or a
// restart keeps it: dots[id] = { tasks: { file: state }, mem: ms }. A bot met for the first time has
// none: then all it has counts as seen (core.js unread).

/** Reads the cache now (the dots need it before the Memory tab ever opens). */
export const ready = () => loadCache();
/** What was last seen of a bot's tab ("tasks" or "mem"), or undefined. */
export const seenOf = (id, tab) => cache?.dots?.[id]?.[tab];
/** Keeps what is seen now; written only when it changed. */
export function see(id, tab, value) {
  if (!cache) return;
  const d = ((cache.dots ??= {})[id] ??= {});
  if (JSON.stringify(d[tab]) === JSON.stringify(value)) return;
  d[tab] = value;
  save();
}

// When a bot's memory last changed (its newest memory file's time, MEMORY.md aside): asked of its
// folders at most every 30 s while its panel shows, one program call for all of them.
const latest = new Map(); // id -> { at, files: Map(path -> ms), asked }
/** The newest memory file's time for a bot, as last found (undefined: not yet). */
export const latestOf = (id) => latest.get(id)?.at;
/** Each memory file's time for a bot, as last found: Map(path with / -> ms), or undefined. */
export const filesOf = (id) => latest.get(id)?.files;
/** Looks again when due (or `now`); resolves to the time found. */
export async function pollLatest(id, dirs, on, now = false) {
  const l = latest.get(id);
  if (!now && l && Date.now() - l.asked < 30000) return l.at;
  latest.set(id, { at: l?.at, files: l?.files, asked: Date.now() });
  const got = await fileTimes(dirs, on).catch(() => null);
  if (!got) return l?.at;
  let at = 0;
  const files = new Map();
  for (const d of dirs) for (const [n, ms] of got.get(d.replace(/\\/g, "/").toLowerCase()) ?? []) if (isMemory(n)) { files.set(`${d}/${n}`, ms); if (ms > at) at = ms; }
  latest.set(id, { at, files, asked: Date.now() });
  return at;
}
