// The Memory tab's reading: what Claude remembers for a bot and for each of its projects, read as
// little as possible. A cache file keeps each memory file's description, time and content sum, so a
// file is read again only when it is new, its time changed (an edit made while nothing watched it)
// or a watch reported it, and nothing is read while the panel is closed.
// It also keeps what the person last saw of each bot's memory: each file's content sum, so a memory
// written since is "new", one changed since "edited", and one only written again or touched neither.
// On another machine (`on`), where nothing can be watched, one program call reads all of a bot's
// memory folders there: each file's name, time, content sum and header (scanRemote).
// A folder not read yet is "reading", one whose read failed "failed" (it keeps what was read before);
// neither is "no memories".
import { appHome, readTextFile, writeTextFile } from "herdr";
import * as fs from "fs/promises";
import { memoryEntry, toRead, headsCall, parseHeads, cleanCache } from "./core.js";
import { fileTimes } from "./bots.js";
import { reach, run } from "./place.js";

const FILE = () => `${appHome().replace(/\\/g, "/")}/data/herdr-claude-bot/memory.json`;
let cache = null, saved = null; // { dirs: { [dir]: { [name]: { title, at, mtime, sig } } }, dots: { [botId]: { tasks, mem } } }

async function loadCache() {
  if (cache) return;
  saved = await readTextFile(FILE()).catch(() => null);
  let j = null;
  try { j = JSON.parse(saved ?? "null"); } catch {}
  // Only what has the right kind (core.js cleanCache); this also drops `seen`, when the tab was last
  // opened, kept before 0.1.5 (the dots say it now).
  cache = cleanCache(j);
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
    if (theirs?.dirs) cache = { dirs: { ...theirs.dirs, ...cache.dirs }, dots: { ...theirs.dots, ...cache.dots } };
  }
}

const isMemory = (n) => n.endsWith(".md") && n !== "MEMORY.md";
async function read(dir, name, mtime) {
  const text = await readTextFile(`${dir}/${name}`).catch(() => null);
  return text === null ? null : memoryEntry(text, mtime);
}
/** The cache's name for a folder: its path here, "<machine>|<path>" on another machine. */
const slot = (dir, on) => (on ? `${on}|${dir}` : dir);
const states = new Map(); // slot -> "ok" | "failed" (not there yet: "reading")

/** Whether a folder was read: "reading" (not yet), "ok", or "failed" (what was read before stays). */
export const stateOf = (dir, on = null) => states.get(slot(dir, on)) ?? "reading";

/** Brings one folder of this computer up to date: a file is read again when it is new, its file's
 *  time is not the one read (edited while nothing watched it), or a watch reported it (`changed`;
 *  containing the folder itself: all). `times`: its files' times (name -> ms) when the caller asked
 *  already (one program call for several folders; null: not known), else asked here. Another
 *  machine's folders go through scanRemote. */
export async function scan(dir, changed = null, on = null, times = undefined) {
  if (on) return scanRemote([dir], on);
  await loadCache();
  const at = slot(dir, on), known = (cache.dirs[at] ??= {}), low = norm(dir);
  const all = changed?.some((p) => norm(p) === low);
  const names = await fs.readdir(dir).then((l) => l.filter(isMemory)).catch(() => []);
  if (times === undefined) times = names.length ? (await fileTimes([dir]).catch(() => null))?.get(low) ?? null : null;
  const again = new Set((changed ?? []).map(norm).filter((p) => p.startsWith(low + "/")).map((p) => p.slice(low.length + 1)));
  const here = new Set(names);
  for (const n of Object.keys(known)) if (!here.has(n)) delete known[n];
  for (const n of toRead(known, names, times, again, all)) {
    const e = await read(dir, n, times?.get(n) ?? known[n]?.mtime ?? 0);
    if (e) known[n] = e; else delete known[n];
  }
  if (!names.length) delete cache.dirs[at];
  states.set(at, "ok");
  await save();
}

/** Reads memory folders on another machine in one program call: every file's name, time, content
 *  sum and header. A call that fails or runs out of time marks them "failed" and keeps what they had. */
export async function scanRemote(dirs, on) {
  await loadCache();
  const w = await reach(on);
  const r = w ? await run(...headsCall(dirs, w.windows), on, { timeout: 60000 }).catch(() => null) : null;
  const got = r?.code === 0 ? parseHeads(r.stdout, dirs.length) : null;
  dirs.forEach((dir, i) => {
    const at = slot(dir, on);
    if (!got) { states.set(at, "failed"); return; }
    const known = {};
    for (const [n, f] of got[i] ?? []) if (isMemory(n)) known[n] = memoryEntry(f.text, f.at, f.sig || undefined);
    if (Object.keys(known).length) cache.dirs[at] = known; else delete cache.dirs[at];
    states.set(at, "ok");
  });
  await save();
}

/** Brings a bot's memory folders up to date (scan, scanRemote), at most every 30 s unless `now`:
 *  for its tabs' dots while its panel shows, and when the Memory tab opens. Here, one program call
 *  asks all the folders' file times. */
const asked = new Map(); // bot id -> ms
export async function refresh(id, dirs, on, now = false) {
  if (!now && Date.now() - (asked.get(id) ?? 0) < 30000) return;
  asked.set(id, Date.now());
  await loadCache();
  if (on) return scanRemote(dirs, on);
  const times = await fileTimes(dirs).catch(() => null);
  for (const d of dirs) await scan(d, null, null, times ? times.get(norm(d)) ?? new Map() : null);
}
// A watch may spell a path with backslashes or in another case (Windows).
const norm = (p) => p.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

/** Whether a folder is there (Herdr's fs has no stat: listing it says). */
export const exists = (dir) => fs.readdir(dir).then(() => true, () => false);

/** A folder's memories from the cache, newest first: [{ file, name, title, at }]. */
export function entries(dir, on = null) {
  const known = cache?.dirs[slot(dir, on)] ?? {};
  return Object.entries(known).map(([name, h]) => ({ file: `${dir}/${name}`, name, title: h.title || name.replace(/\.md$/, ""), at: h.at, sig: h.sig }))
    .sort((a, b) => b.at - a.at || a.name.localeCompare(b.name));
}

// ---- The panel's unread dots ------------------------------------------------------------------
// What the person last saw of each bot's Tasks and Memory, kept with the cache so a reload or a
// restart keeps it: dots[id] = { tasks: { file: state }, mem: { file: content sum } } (from before
// edits counted, mem was the newest time seen: core.js memNews reads both). A bot met for the first
// time has none: then all it has counts as seen (core.js unread).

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

/** Each memory of a bot's folders as read: Map(file -> { sig, at }) (core.js memNews); undefined
 *  until every folder was read. */
export function current(dirs, on = null) {
  if (!cache || dirs.some((d) => stateOf(d, on) !== "ok")) return undefined;
  return new Map(dirs.flatMap((d) => entries(d, on).map((e) => [e.file, { sig: e.sig, at: e.at }])));
}
