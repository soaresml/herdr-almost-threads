// The Memory tab's reading: what Claude remembers for a bot and for each of its projects, read as
// little as possible. A cache file keeps each memory file's description and time, so a file is read
// once, again only when the folder watch says it changed, and never while the tab is closed.
// It also keeps when the person last looked at each bot's memory ("new" counts from there).
// On another machine (`on`), where nothing can be watched, one program call lists a folder with its
// files' times, and only the files whose time changed are read again.
import { appHome, readTextFile, writeTextFile } from "herdr";
import * as fs from "fs/promises";
import { memoryHead, timeless, fileTimed } from "./core.js";
import { fileTimes } from "./bots.js";
import { readText } from "./place.js";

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
    if (theirs?.dirs) cache = { dirs: { ...theirs.dirs, ...cache.dirs }, seen: { ...theirs.seen, ...cache.seen } };
  }
}

const isMemory = (n) => n.endsWith(".md") && n !== "MEMORY.md";
async function head(dir, name, on) {
  const text = await readText(`${dir}/${name}`, on);
  return text === null ? null : memoryHead(text);
}
/** The cache's name for a folder: its path here, "<machine>|<path>" on another machine. */
const slot = (dir, on) => (on ? `${on}|${dir}` : dir);
const seenTimes = new Map(); // slot -> Map(name -> file time), for another machine's folders

/** Brings one folder up to date. `changed`: paths a watch reported (null: only look for new and gone
 *  files; containing the folder itself: read everything again). On another machine, what changed is
 *  what its file times say. */
export async function scan(dir, changed = null, on = null) {
  await loadCache();
  const at = slot(dir, on), known = (cache.dirs[at] ??= {}), low = norm(dir);
  let all = changed?.some((p) => norm(p) === low), names, again, times = null;
  if (on) {
    times = (await fileTimes([dir], on).catch(() => new Map())).get(low) ?? new Map();
    names = [...times.keys()].filter(isMemory);
    const before = seenTimes.get(at) ?? new Map();
    again = new Set(names.filter((n) => before.has(n) && before.get(n) !== times.get(n)).map((n) => n.toLowerCase()));
    seenTimes.set(at, times);
  } else {
    names = await fs.readdir(dir).then((l) => l.filter(isMemory)).catch(() => []);
    again = new Set((changed ?? []).map(norm).filter((p) => p.startsWith(low + "/")).map((p) => p.slice(low.length + 1)));
  }
  const here = new Set(names);
  for (const n of Object.keys(known)) if (!here.has(n)) delete known[n];
  for (const n of names) {
    if (known[n] && !all && !again.has(n.toLowerCase())) continue;
    const h = await head(dir, n, on);
    if (h) known[n] = h; else delete known[n];
  }
  // A memory Claude hasn't dated yet: when its file changed, one program call for the folder,
  // and only for files read just now (or never asked).
  const undated = timeless(known);
  if (undated.length) fileTimed(known, undated, times ?? (await fileTimes([dir]).catch(() => new Map())).get(low) ?? new Map());
  if (!names.length) delete cache.dirs[at];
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
