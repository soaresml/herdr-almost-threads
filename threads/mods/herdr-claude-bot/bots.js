// Bots: reading ~/.herdr-claude-bot, starting a bot's Claude, and what other mods may see of it.
// Each machine Herdr is connected to has its own ~/.herdr-claude-bot (place.js): a bot there is
// "<machine>/<handle>" (core.js keyOf), one here its handle.
// Shared state: "herdr-claude-bot.bots" = [{ id, name, avatar, color, status, needs, working, note, tab, machine }] for any
// layout's list; "herdr-claude-bot.open" = { id, at } asks to show (and start) a bot;
// "herdr-claude-bot.rev" redraws the copies (set when what was read changed). A copy may not see another's module state: each reads
// for itself, and shared "herdr-claude-bot.stale" (a time) tells the others to read again.
import { exec, hc, writeTextFile, watchFolder, terminals, agents as agentsNow, panes, spaces, run, shared, setShared, window, notify } from "herdr";
import * as fs from "fs/promises";
import { removedOf, purgeTargets, deletable, handleError, termNameOf, RULES, starterClaude, parseWork, stateOf, sortWork, untracked, projectsOf, memoryDir, lookOf, AVATARS, archivable, worthReading, openWorkText, tickPlan, sameText, keyOf, splitKey, machineOf, bareAddress, native, owners, approver, typedCall, lastTyped, approvalOf } from "./core.js";
import { machinesNow, where, reach, api, run as runOn, readText, writeText, writeOver, put, lists, names, exists, scan } from "./place.js";

export const SPACE = "herdr-claude-bots";
/** The bots' folder on a machine (null: this computer); null while that machine's home is unknown. */
export const root = (on = null) => { const w = where(on); return w ? `${w.home}/.herdr-claude-bot` : null; };
/** A bot's folder, from its key. */
export const dirOf = (id) => { const { on, name } = splitKey(id), rt = root(on); return rt ? `${rt}/bots/${name}` : null; };
/** The machine a bot is on (null: this computer), and its home there. */
export const machineOfBot = (id) => splitKey(id).on;
export const homeOf = (on) => where(on)?.home ?? null;
/** Whether paths on a bot's machine take backslashes. */
export const windowsOf = (on) => where(on)?.windows ?? false;
// Its handle; `bot-<code>` for a bot made before handles.
const termName = (id) => termNameOf(splitKey(id).name, get(id)?.cfg);
const win = () => window()?.platform === "windows";

let bots = []; // [{ id (its key), on, folder, dir, name, look, session, cfg, claude, items, memDir }]
let loadedAt = 0, loadedSig = "", archivedAt = 0, readingSince = 0, reader = null, everRead = false, dirty = true, lastTick = 0, watcher = null, seenOpen = 0, starting = new Set();
// Bots removed in the last minute (key -> when): a read that began before would write their
// open-work.txt back, and a write there makes the folders it needs.
const justRemoved = new Map();
let lastRemovedBy = {};
export const list = () => bots;
export const get = (id) => bots.find((b) => b.id === id) ?? null;
export const isStarting = (id) => starting.has(id);
/** Whether the bots' folder was read at all yet (a reloaded module knows none before). */
export const ready = () => everRead;

const read = (p, on) => readText(p, on);

/** Where a bot's Claude keeps its auto memory. */
export const memDirOf = (id) => { const d = dirOf(id), h = homeOf(machineOfBot(id)); return d && h ? memoryDir(h, d) : null; };

/** The bots on one machine, and how many removed ones it keeps. Throws when it can't be reached. */
async function loadOn(on) {
  const w = await reach(on);
  if (!w) throw new Error(`${on} can't be reached.`);
  // There, one program call brings every file this needs (found.texts); here, each is read.
  const rt = `${w.home}/.herdr-claude-bot`, found = await scan(rt, on), out = [];
  // When each work file last changed: there, from the same call; here, one more for every bot.
  const here = found.times ? null : await fileTimes([...found.bots.keys()].map((f) => `${rt}/bots/${f}/work`));
  const timeOf = (folder, n) => (found.times ? found.times.get(`${folder}/${n}`) : here.get(`${rt}/bots/${folder}/work`.toLowerCase())?.get(n)) ?? 0;
  for (const folder of [...found.bots.keys()].sort()) {
    const dir = `${rt}/bots/${folder}`;
    const text = (file) => (found.texts ? Promise.resolve(found.texts.get(`${folder}/${file}`) ?? null) : read(`${dir}/${file}`, on));
    let cfg = null;
    try { cfg = JSON.parse((await text("bot.json")) ?? "null"); } catch {}
    if (!cfg?.name) continue;
    // Only work/'s own files: its folders (reports, archive/) hold no items.
    const files = found.bots.get(folder).filter((n) => n.endsWith(".md"));
    const texts = await Promise.all(files.map((n) => text(`work/${n}`)));
    const items = files.map((n, i) => { const w = parseWork(texts[i], `${dir}/work/${n}`); return w && { ...w, at: timeOf(folder, n) }; }).filter(Boolean);
    // What its next conversation is told (the SessionStart hook prints it); there, written only when it differs.
    if (!(Date.now() - (justRemoved.get(keyOf(on, folder)) ?? 0) < 60000)) {
      const want = openWorkText(items);
      if (!found.texts) await put(`${dir}/.claude/open-work.txt`, want, on);
      else if (!sameText(found.texts.get(`${folder}/.claude/open-work.txt`) ?? null, want)) await writeOver(`${dir}/.claude/open-work.txt`, want, on).catch(() => {});
    }
    // Its memory is read only while the Memory tab shows it (memory.js).
    out.push({ id: keyOf(on, folder), on, folder, dir, name: cfg.name, look: lookOf(cfg, folder), session: cfg.session, cfg, items, memDir: memoryDir(w.home, dir), claude: await text("CLAUDE.md") });
  }
  return { out, removed: found.trash.filter((n) => removedOf(n)).length };
}

async function load() {
  // Every machine at once; one that can't be reached keeps its bots as last read.
  const got = await Promise.all(machinesNow().map((on) => loadOn(on).catch(() => null)));
  const out = [];
  let removed = 0;
  const removedBy = {}; // machine ("" for this computer) -> how many removed bots it keeps
  machinesNow().forEach((on, i) => {
    if (got[i]) { out.push(...got[i].out); removed += got[i].removed; removedBy[on ?? ""] = got[i].removed; }
    else { out.push(...bots.filter((b) => b.on === on)); removedBy[on ?? ""] = lastRemovedBy[on ?? ""] ?? 0; }
  });
  lastRemovedBy = removedBy;
  bots = out; everRead = true;
  // The other copies redraw when this changes, so only when what was read did.
  const sig = JSON.stringify(out);
  if (sig !== loadedSig) { loadedSig = sig; setShared("herdr-claude-bot.rev", Date.now()); }
  // How many removed bots there are, for the lists' "Recently removed" (shown while there are any).
  // "removed": all machines' (a list of every machine's bots); "removedBy": each machine's, for a list of one machine's.
  if ((shared("herdr-claude-bot.removed") ?? 0) !== removed) setShared("herdr-claude-bot.removed", removed);
  if (JSON.stringify(shared("herdr-claude-bot.removedBy") ?? null) !== JSON.stringify(removedBy)) setShared("herdr-claude-bot.removedBy", removedBy);
}

/** Reads now, for this copy alone. */
export async function reload() { await load(); loadedAt = Date.now(); }

/** A bot's live terminal, and whether its agent runs in it (a shell: it came back after a loss). */
export function terminalOf(id) {
  const on = machineOfBot(id), name = termName(id);
  const k = terminals().find((x) => x.name === name && x.state === "live" && machineOf(x.address) === on);
  return k ? { ...k, agentRuns: Boolean(k.program?.agent) } : null;
}

/** Everything a screen shows of one bot, checked against what runs now. */
export function view(id) {
  const b = get(id);
  if (!b) return null;
  // Only its machine's: a work item names a sub-agent as that machine does (its name, or "t7").
  const ts = terminals().filter((k) => k.state === "live" && machineOf(k.address) === b.on), term = terminalOf(id);
  const live = new Map(), since = new Map(), address = new Map(), times = new Map(agentsNow().map((a) => [a.address, a.since]));
  for (const k of ts) {
    const s = typeof k.since === "number" ? k.since : times.get(k.address) ?? null;
    for (const key of [k.address, bareAddress(k.address), k.name].filter(Boolean)) { live.set(key, k.status ?? "idle"); since.set(key, s); address.set(key, k.address); }
  }
  const asks = shared("herdr-claude-bot.asks") ?? {};
  // What an agent waiting for an approval asks, read when it turned blocked (`asked`).
  const asking = (w) => { const a = asks[address.get(w)]; return a && a.since === (since.get(w) ?? 0) ? a.text : null; };
  const botWorking = term?.status === "working", own = owners(b.items), said = (shared("herdr-claude-bot.said") ?? {})[id] ?? 0;
  const items = sortWork(b.items.map((i) => {
    const mine = (w) => own.get(w) === i.file, state = stateOf(i, live, botWorking, mine), agent = approver(i, live, mine);
    // When what it shows last changed: its file, or a sub-agent of it that changed state since.
    const at = Math.max(i.at ?? 0, ...i.workers.filter(mine).map((w) => since.get(w) ?? 0));
    // A decision the person answered in the bot's conversation after the bot asked (its file's time).
    const answered = state === "needs_you" && !agent && i.at > 0 && said > i.at;
    return { ...i, state, ask: state === "needs_you" ? (agent ? "approve" : "decide") : null, agent, at, answered, mine: i.workers.filter(mine),
      running: i.workers.filter((w) => mine(w) && live.has(w)), asking: agent ? asking(agent) : null };
  }));
  // Its sub-agents, at any depth.
  const under = new Set(term ? [term.address] : []), subs = [];
  for (let grew = true; grew;) {
    grew = false;
    for (const k of ts) if (k.parent && under.has(k.parent) && !under.has(k.address)) { under.add(k.address); subs.push(k); grew = true; }
  }
  const agents = subs.filter((k) => k.program?.agent);
  // Only its own sub-agents can be in no work item: theirs belong to the item their parent is in.
  const loose = untracked(agents.filter((k) => k.parent === term?.address), items);
  const status = !term?.agentRuns ? "off" : term.status === "error" ? "blocked" : term.status ?? "idle";
  const needs = items.filter((i) => i.state === "needs_you").length + (status === "blocked" ? 1 : 0);
  return { ...b, term, items, agents, loose, status, needs, working: agents.filter((k) => k.status === "working").length };
}

function publish() {
  const sum = bots.map((b) => {
    const v = view(b.id);
    const stalled = v.items.filter((i) => i.state === "stalled").length;
    const note = v.needs ? (v.needs === 1 ? "Needs you" : `Needs you · ${v.needs}`) : v.working ? `Working · ${v.working} sub-agent${v.working > 1 ? "s" : ""}`
      : v.status === "working" ? "Working" : v.status === "off" ? "Not running" : stalled ? `${stalled} stalled` : "Idle";
    return { id: b.id, name: b.name, avatar: b.look.avatar, color: b.look.color, status: v.status, needs: v.needs, working: v.working, note, tab: tabOf(b.id), machine: b.on };
  });
  if (JSON.stringify(sum) !== JSON.stringify(shared("herdr-claude-bot.bots") ?? [])) setShared("herdr-claude-bot.bots", sum);
}
const tabOf = (id) => { const a = terminalOf(id)?.address; return a ? panes().find((p) => p.terminal === a)?.tab ?? null : null; };

/** When the person last typed to each bot that waits for a decision: shared "herdr-claude-bot.said"
 *  = { id: ms }, so a card answered in the conversation greys out. Read again only when the bot's
 *  terminal changed state or an item changed (an answer starts the bot's turn), one call a bot. */
const heardKey = new Map();
function heard() {
  for (const b of bots) {
    if (!b.items.some((i) => i.status === "needs_you")) continue;
    const term = terminalOf(b.id), key = `${term?.status}|${term?.since ?? ""}|${Math.max(0, ...b.items.map((i) => i.at ?? 0))}`;
    if (!term || heardKey.get(b.id) === key) continue;
    heardKey.set(b.id, key);
    const dir = memoryDir(homeOf(b.on) ?? "", b.dir).replace(/\/memory$/, ""), w = where(b.on);
    if (!w || !homeOf(b.on)) continue;
    runOn(...typedCall(dir, w.windows), b.on, { timeout: 20000 }).then((r) => {
      const at = lastTyped(r?.stdout), all = shared("herdr-claude-bot.said") ?? {};
      if (at && all[b.id] !== at) setShared("herdr-claude-bot.said", { ...all, [b.id]: at });
    }).catch(() => heardKey.delete(b.id));
  }
}

/** What each sub-agent waiting for an approval asks (core.js `approvalOf`), read from its screen
 *  once when it turns blocked: shared "herdr-claude-bot.asks" = { address: { since, text } }. */
const askRead = new Map();
function asked() {
  const named = new Set(bots.flatMap((b) => b.items.filter((i) => i.status !== "canceled").flatMap((i) => i.workers)));
  const ts = terminals().filter((k) => k.state === "live" && (k.status === "blocked" || k.status === "error")
    && [k.name, k.address, bareAddress(k.address)].some((n) => named.has(n)));
  const times = ts.length ? new Map(agentsNow().map((a) => [a.address, a.since])) : null;
  for (const k of ts) {
    const since = typeof k.since === "number" ? k.since : times.get(k.address) ?? 0;
    if (askRead.get(k.address) === since) continue;
    askRead.set(k.address, since);
    hc(["read", k.address, "--lines", "0"]).then((r) => {
      const all = shared("herdr-claude-bot.asks") ?? {};
      setShared("herdr-claude-bot.asks", { ...all, [k.address]: { since, text: approvalOf(r?.stdout) } });
    }).catch(() => {});
  }
}

/** One read at most; any copy's timer may call it (core.js `tickPlan` says what it does). */
export async function tick(owner, cx, force = false) {
  owner.tickedAt = Date.now();
  if (!force && Date.now() - lastTick < 1500) return;
  lastTick = Date.now();
  if (window()?.visible === false && !force) return;
  const plan = tickPlan({ now: Date.now(), force, dirty, stale: shared("herdr-claude-bot.stale") ?? 0, loadedAt, readingSince,
    reader: !reader || reader === owner ? Infinity : reader.tickedAt ?? 0, bots: bots.length,
    watcher: !watcher ? null : watcher === owner ? Infinity : watcher.tickedAt ?? 0, remote: machinesNow().length > 1 });
  if (plan.watch) { if (watcher) release(watcher); watch(owner, cx); }
  if (plan.publish) { publish(); heard(); asked(); }
  if (!plan.load) return;
  const mine = readingSince = Date.now();
  reader = owner; dirty = false;
  try {
    await load(); loadedAt = Date.now();
    publish();
    // After the read, so the lists never wait for it (its program call is the slowest step).
    if (Date.now() - archivedAt > 6 * 3600 * 1000) { archivedAt = Date.now(); await archive().catch(() => {}); }
  } catch {} finally { if (readingSince === mine) { readingSince = 0; reader = null; } }
}

/** The list other mods show, now: any copy may call it as it draws (no read). */
export function publishNow() { if (loadedAt) publish(); }

/** When the files in some folders were last changed: Map(folder -> Map(name -> ms)). One program
 *  call for all; folders it can't read are left out. Folders are keyed in lower case with /;
 *  on macOS and Linux only .md files are listed. */
export async function fileTimes(dirs, on = null) {
  const out = new Map();
  if (!dirs.length) return out;
  const w = on ? await reach(on) : where(null);
  if (!w) return out;
  const r = w.windows
    ? await runOn("powershell", ["-NoProfile", "-NonInteractive", "-Command", `[Console]::OutputEncoding=[Text.Encoding]::UTF8;foreach($d in @(${dirs.map((d) => "'" + d.replace(/\//g, "\\").replace(/'/g, "''") + "'").join(",")})){"D\`t$d";Get-ChildItem -LiteralPath $d -File -ErrorAction SilentlyContinue|%{"$([long](($_.LastWriteTimeUtc-[datetime]'1970-01-01').TotalMilliseconds))\`t$($_.Name)"}}`], on).catch(() => null)
    : await runOn("sh", ["-c", `for d in "$@"; do printf 'D\\t%s\\n' "$d"; (cd "$d" || exit; if stat -c %Y . >/dev/null; then stat -c "%Y000\t%n" -- *.md; else stat -f "%m000\t%N" -- *.md; fi) 2>/dev/null; done`, "sh", ...dirs], on).catch(() => null);
  let cur = null;
  for (const line of (r?.stdout ?? "").split(/\r?\n/)) {
    const tab = line.indexOf("\t");
    if (tab < 0) continue;
    const head = line.slice(0, tab), rest = line.slice(tab + 1);
    if (head === "D") { cur = new Map(); out.set(rest.replace(/\\/g, "/").toLowerCase(), cur); }
    else if (cur && /^\d+$/.test(head)) cur.set(rest, Number(head));
  }
  return out;
}

/** Moves each bot's long-finished work items to work/archive/ (archivable), never deleting one.
 *  This computer's only: another machine's Herdr does its own. */
async function archive() {
  const ids = (await names(`${root()}/bots`)).sort(), all = [];
  for (const id of ids) {
    const items = [];
    for (const n of (await names(`${dirOf(id)}/work`)).filter((n) => n.endsWith(".md"))) {
      const item = parseWork(await read(`${dirOf(id)}/work/${n}`), `${dirOf(id)}/work/${n}`);
      if (item) items.push(item);
    }
    if (items.some((i) => i.status === "done" || i.status === "canceled")) all.push({ id, items });
  }
  const times = await fileTimes(all.map((b) => `${dirOf(b.id)}/work`));
  for (const b of all) {
    const t = times.get(`${dirOf(b.id)}/work`.toLowerCase());
    if (!t) continue;
    for (const file of archivable(b.items, t, Date.now())) {
      const text = await read(file), to = `${dirOf(b.id)}/work/archive/${file.split("/").pop()}`;
      if (text === null) continue;
      await fs.mkdir(`${dirOf(b.id)}/work/archive`, { recursive: true }).catch(() => {});
      try { await writeTextFile(to, text, null); } catch { continue; }
      // Changed meanwhile: keep both, the archived copy is the older one.
      if ((await read(file)) === text) await fs.unlink(file).catch(() => {});
    }
  }
}

// The bots' folder stays watched while any copy shows them (the lists and the sidebar need it);
// the copy that watches lets it go when it closes, and another takes over at its next tick.
// Only bots/ (removing, restoring and deleting say so themselves), and only changes that matter.
let watchCall = null;
function watch(owner, cx) {
  watcher = owner;
  cx.spawn(async () => {
    try {
      while (watcher === owner) {
        const w = watchFolder(`${root()}/bots`);
        watchCall = w;
        let paths;
        try { paths = await w; } finally { if (watchCall === w) watchCall = null; }
        if (watcher === owner && (!paths?.length || paths.some((p) => worthReading(p, root())))) dirty = true;
      }
    } catch {}
    if (watcher === owner) watcher = null;
  });
}
export const release = (owner) => {
  if (watcher === owner) { watcher = null; const w = watchCall; watchCall = null; w?.cancel?.(); }
  // Its read ends with it: the next copy's tick reads again.
  if (reader === owner) { reader = null; readingSince = 0; }
};
export const changed = () => { dirty = true; lastTick = 0; setShared("herdr-claude-bot.stale", Date.now()); };

/** A bot another mod asked to show, once; null when there is none. */
export function takeOpen() {
  const want = shared("herdr-claude-bot.open");
  if (!want?.id || want.at <= seenOpen || Date.now() - want.at > 5000) return null;
  seenOpen = want.at;
  return want.id;
}

/** Shows a running bot's tab now, with no read first; false when it isn't known or running here
 *  (then `open` reads, and starts it). */
export function revealNow(id, cx) {
  const term = get(id) ? terminalOf(id) : null;
  if (!term?.agentRuns || !panes().some((p) => p.terminal === term.address)) return false;
  reveal(term.address, 10, cx);
  return true;
}

/** Which bot the shown tab is, null when it is none. */
export function shownBot() {
  const tab = spaces().find((s) => s.active)?.tabs.find((t) => t.active)?.id;
  return tab ? bots.find((b) => tabOf(b.id) === tab)?.id ?? null : null;
}

// ---- Making and starting ------------------------------------------------------------------

/** What a new bot's handle may not be: { taken: the folders of the bots and of the removed ones (Claude
 *  keeps a bot's memory by its folder, so two would share it) and the older bots' terminal names,
 *  terms: the names and addresses of live terminals }. */
export async function takenHandles(on = null) {
  if (!(await reach(on))) return { taken: [], terms: [] };
  const [bs, tr] = await lists([`${root(on)}/bots`, `${root(on)}/trash`], on).catch(() => [null, null]);
  const ids = [...(bs ?? []), ...(tr ?? []).map((n) => removedOf(n)?.id).filter(Boolean)];
  const live = terminals().filter((k) => k.state === "live" && machineOf(k.address) === on);
  return { taken: [...ids, ...ids.map((id) => `bot-${id}`)], terms: [...live.map((k) => k.name).filter(Boolean), ...live.map((k) => bareAddress(k.address))] };
}

/** Makes a bot in a folder named after its handle; throws when the handle won't do. */
export async function create({ name, handle, purpose, projects, limit = 3, avatar, color, on = null }) {
  const shown = name.trim(), id = (handle ?? "").trim();
  if (!(await reach(on))) throw new Error(`${on} can't be reached.`);
  const { taken, terms } = await takenHandles(on);
  const bad = handleError(id, taken, terms);
  if (bad) throw new Error(bad);
  const key = keyOf(on, id), dir = dirOf(key);
  await put(`${dir}/CLAUDE.md`, starterClaude({ name: shown, purpose, projects, limit }), on);
  await put(`${dir}/work/README.txt`, "One .md file per piece of work. The bot writes these; the Work panel shows them.\n", on);
  await put(`${dir}/bot.json`, JSON.stringify({ name: shown, handle: id, session: crypto.randomUUID(), ...lookOf({ avatar, color }, id) }, null, 2) + "\n", on);
  changed();
  return key;
}

/** Renames a bot or changes its picture or tile colour (bot.json). Its folder keeps its name. */
export async function update(id, { name, avatar, color }) {
  const on = machineOfBot(id), path = `${dirOf(id)}/bot.json`;
  const old = await read(path, on);
  let cfg = null;
  try { cfg = JSON.parse(old ?? "null"); } catch {}
  if (!cfg?.name) throw new Error("This bot's folder is gone.");
  const next = { ...cfg };
  if (name !== undefined && name.trim()) next.name = name.trim().slice(0, 60);
  if (avatar !== undefined && AVATARS.includes(avatar)) next.avatar = avatar;
  if (color !== undefined && /^#[0-9a-f]{6}$/i.test(color)) next.color = color;
  await writeText(path, JSON.stringify(next, null, 2) + "\n", old, on);
  // Its tab is named after it.
  const tab = tabOf(id);
  if (tab && next.name !== cfg.name) run("tab.rename", { id: tab, name: next.name });
  const b = get(id);
  if (b) { b.name = next.name; b.cfg = next; b.look = lookOf(next, b.folder); publish(); }
  changed();
}

// The bot's .claude/settings.json, written at each start (the person's own choices go to
// settings.local.json, which Claude writes and this leaves alone): its projects readable and their
// memory writable (what is only about one project goes there), its folder and the hc commands it works with allowed, and hooks
// that keep its open work in mind when a conversation starts, is cleared or compacted (a resumed one
// has it already): the list of open items this mod keeps in .claude/open-work.txt, printed with
// `cat` (Claude Code runs hooks in Git Bash on Windows, sh elsewhere; PowerShell has `cat` too).
const shells = (rule) => [`Bash(${rule})`, `PowerShell(${rule})`];
const settingsFor = (id, dir, projects) => JSON.stringify({
  permissions: {
    additionalDirectories: projects,
    allow: [`Edit(~/.herdr-claude-bot/bots/${id}/**)`, ...projects.flatMap((p) => [`Read(${memoryDir("~", p)}/**)`, `Edit(${memoryDir("~", p)}/**)`]), ...["hc run --bg *", "hc read *", "hc ls*", "hc get *", "hc send *", "hc wait *", "git diff*", "git status*", "git log*", "git -C * diff*", "git -C * status*", "git -C * log*"].flatMap(shells)],
  },
  hooks: {
    SessionStart: [{ matcher: "startup|compact|clear", hooks: [{ type: "command", command: `cat "${dir}/.claude/open-work.txt"` }] }],
    PreCompact: [{ hooks: [{ type: "command", command: `echo "Keep in the summary: every open work item's id, title and status, and the names of its sub-agents."` }] }],
  },
}, null, 2) + "\n";

/** Whether Claude has a conversation of this bot's on disk (it keeps them by the folder it started
 *  in): then the bot goes on with the latest, which is also where a /clear left it. */
async function hasConversation(dir, on) {
  const projects = memoryDir(homeOf(on), dir).replace(/\/memory$/, "");
  return (await names(projects, on)).some((n) => n.endsWith(".jsonl"));
}

// Keeping Claude Code fullscreen. Started fullscreen, Claude keeps a boot record until it has been up
// 10 s; a bot's terminal ended sooner (its trust prompt left, Clear, a restart) leaves the record, the
// next start falls back to the classic screen, and a second turns fullscreen off for that Claude
// version. CLAUDE_CODE_NO_FLICKER=1 renders fullscreen without the record. Only for people whose
// Claude setting already says "tui": "fullscreen" (as threads-new does).
async function wantsFullscreen(on) {
  const text = await read(`${homeOf(on)}/.claude/settings.json`, on);
  return /"tui"\s*:\s*"fullscreen"/.test(text ?? "");
}

/** The size a bot's tab will give its terminal: that of a terminal alone in its tab, one in the
 *  Bots space first. Null when there is none to go by. */
async function tabSize() {
  const tabs = new Map();
  for (const p of panes()) tabs.set(p.tab, [...(tabs.get(p.tab) ?? []), p]);
  const alone = [...tabs.values()].filter((ps) => ps.length === 1 && ps[0].terminal).map((ps) => ps[0]);
  const bots = new Set(spaces().filter((s) => s.name === "Bots").flatMap((s) => s.tabs.map((t) => t.id)));
  alone.sort((a, b) => Number(bots.has(b.tab)) - Number(bots.has(a.tab)));
  if (!alone.length) return null;
  const list = (await api("terminal.list", {}).catch(() => null))?.terminals ?? [];
  for (const p of alone) {
    const k = list.find((x) => x.address === p.terminal);
    if (k?.cols > 0 && k?.rows > 0) return { cols: k.cols, rows: k.rows };
  }
  return null;
}

function reveal(address, tries, cx) {
  const p = panes().find((x) => x.terminal === address);
  if (!p) { if (tries > 0) cx.timer.after(150, (cx) => reveal(address, tries - 1, cx)); return; }
  const s = spaces().find((x) => x.tabs.some((t) => t.id === p.tab));
  if (s && !s.active) run("space.select", { id: s.id });
  run("tab.select", { id: p.tab });
  run("pane.focus", { pane: p.pane });
  const b = bots.find((x) => terminalOf(x.id)?.address === address);
  if (s && s.name !== "Bots") run("space.rename", { id: s.id, name: "Bots" });
  if (b && s?.tabs.find((t) => t.id === p.tab)?.name !== b.name) run("tab.rename", { id: p.tab, name: b.name });
  // Its tab in the list other mods read now, not at the next tick (a panel shows its Bots tab by it).
  if (loadedAt) publish();
}

/** Its rules and Claude settings, rewritten at each start and clear. */
async function writeRules(b) {
  const dir = b.dir, projects = projectsOf(b.claude), h = homeOf(b.on);
  await put(`${dir}/.claude/rules/herdr-claude-bot.md`, RULES(dir, projects.map((p) => ({ project: p, index: `${memoryDir(h, p)}/MEMORY.md` }))), b.on);
  await put(`${dir}/.claude/settings.json`, settingsFor(b.folder, dir, projects), b.on);
}

/** Clears a bot's conversation in its own terminal, as /clear typed there: the same address, so
 *  what it started keeps running and still reports to it. Not running: a new one at its start. */
export async function clear(id, cx) {
  // A reloaded module knows no bot yet: its terminal's name is in its bot.json.
  if (!get(id)) await load();
  const term = terminalOf(id);
  if (!term?.agentRuns) { await open(id, cx, true); return; }
  await load();
  const b = get(id);
  if (!b) return;
  await writeRules(b);
  // Stopped first when it is busy: /clear waits otherwise.
  if (term.status !== "idle" && term.status !== "done") await hc(["interrupt", term.address]).catch(() => {});
  const r = await hc(["send", term.address, "/clear"]).catch((e) => ({ code: 1, stderr: String(e), stdout: "" }));
  if (r.code !== 0) notify({ title: "Couldn't clear it", body: (r.stderr || r.stdout).trim().split("\n")[0], level: "error" });
}

/** Show a bot, starting its agent when it isn't running. `fresh`: a new conversation. */
export async function open(id, cx, fresh = false) {
  // A reloaded module knows no bot yet: its terminal's name is in its bot.json, and without it a
  // running bot looks stopped and a second one would be started.
  if (!get(id)) await load();
  const term = terminalOf(id);
  if (term?.agentRuns && !fresh) { reveal(term.address, 10, cx); return; }
  if (starting.has(id)) return;
  starting.add(id);
  try {
    await load();
    const b = get(id);
    if (!b) throw new Error("This bot's folder is gone.");
    const dir = b.dir, on = b.on;
    if (fresh || !b.session) {
      b.session = crypto.randomUUID();
      if (!(await put(`${dir}/bot.json`, JSON.stringify({ ...b.cfg, session: b.session }, null, 2) + "\n", on))) throw new Error("bot.json changed meanwhile. Try again.");
    }
    await writeRules(b);
    // Snapshot off: a resumed conversation would otherwise keep the CLAUDE.md and rules it was made with.
    // --name: its name in Claude's /resume and on the phone (Remote Control). --continue: its latest
    // conversation, so one cleared in place (clear()) goes on from the clear, not from before it.
    const argv = ["claude", "--name", b.name, "--system-prompt-snapshot", "off", ...(!fresh && (await hasConversation(dir, on)) ? ["--continue"] : ["--session-id", b.session])];
    if (term) { await hc(["kill", term.address]); await hc(["rm", term.address]).catch(() => {}); }
    // Started like `hc run --bg --keep`, but at its tab's size: without one, a terminal is 200 columns
    // wide until its pane appears, and Claude's first screen, drawn at that width, comes out broken.
    const size = await tabSize();
    // On another machine: started there (its address is "<machine>/t7"), labelled with its ids there.
    const r = await api("terminal.run", {
      argv, name: termName(id), cwd: native(dir, windowsOf(on)), keep: true, no_parent: true,
      labels: { "herdr.space": SPACE, "herdr.tab": `${SPACE}-${b.folder}` }, ...(size ? { size } : {}),
      ...((await wantsFullscreen(on)) ? { env: { CLAUDE_CODE_NO_FLICKER: "1" } } : {}), ...(on ? { on } : {}),
    });
    const address = on && machineOf(r.address) !== on ? `${on}/${bareAddress(r.address)}` : r.address;
    changed();
    reveal(address, 40, cx);
  } catch (e) {
    notify({ title: "Couldn't start the bot", body: String(e?.message ?? e), level: "error" });
  } finally { starting.delete(id); }
}

/** Types something to a bot that is running; false (with a notice) when it can't be. */
export async function tell(id, text) {
  const term = terminalOf(id);
  if (!term?.agentRuns) { notify({ title: "The bot isn't running", body: "Start it first, then answer.", level: "warning" }); return false; }
  const r = await hc(["send", term.address, text]).catch((e) => ({ code: 1, stderr: String(e), stdout: "" }));
  if (r.code !== 0) notify({ title: "The bot didn't get it", body: (r.stderr || r.stdout).trim().split("\n")[0], level: "error" });
  return r.code === 0;
}

/** What ends with a bot's terminal: its sub-agents at any depth, but for one started to outlive
 *  its parent (and what hangs under that one). */
export function stoppingWith(id) {
  const term = terminalOf(id);
  if (!term) return [];
  const live = terminals().filter((k) => k.state === "live"), under = new Set([term.address]), out = [];
  for (let grew = true; grew;) {
    grew = false;
    for (const k of live) {
      if (!k.parent || !under.has(k.parent) || under.has(k.address) || k.die_with_parent === false) continue;
      under.add(k.address); grew = true;
      if (k.program?.agent) out.push(k.name || k.address);
    }
  }
  return out;
}

/** Takes a bot away: ends its terminal and moves its folder to ~/.herdr-claude-bot/trash (never deleted).
 *  Its sub-agents end with it (stoppingWith), and Claude keeps its auto memory where it was. Returns where the folder went. */
// ---- Removed bots ------------------------------------------------------------------------------

/** Removed bots, newest first: [{ name (its folder in trash/), id, at, title, look, memories }]. */
export async function removedList(machine) {
  const out = [];
  // `machine`: only that one's (null: this computer's); left out: every machine's.
  for (const on of machine === undefined ? machinesNow() : [machine]) {
    if (!(await reach(on))) continue;
    // There: the removed bots and their bot.json in one call, then their memory folders in one more.
    const rt = root(on), found = on ? await scan(rt, on).catch(() => null) : null;
    if (on && !found) continue;
    const gone = (found ? found.trash : await names(`${rt}/trash`, on)).map((name) => ({ name, r: removedOf(name) })).filter((x) => x.r);
    if (!gone.length) continue;
    const mems = await lists(gone.map((x) => memoryDir(homeOf(on), `${rt}/bots/${x.r.id}`)), on).catch(() => gone.map(() => null));
    for (const [i, { name, r }] of gone.entries()) {
      let cfg = null;
      try { cfg = JSON.parse((found ? found.texts.get(`trash/${name}/bot.json`) ?? null : await read(`${rt}/trash/${name}/bot.json`, on)) ?? "null"); } catch {}
      const memories = (mems[i] ?? []).filter((n) => n.endsWith(".md") && n !== "MEMORY.md").length;
      // `key`: what restore and purge take ("<machine>/<folder>" there).
      out.push({ key: keyOf(on, name), name, on, id: r.id, at: r.at, title: cfg?.name || r.id, look: lookOf(cfg ?? {}, r.id), memories });
    }
  }
  return out.sort((a, b) => b.at - a.at);
}

/** Moves a folder, trying again while Windows still holds it after a program ended. */
async function moveFolder(from, to, on = null) {
  let r = null;
  for (let i = 0; i < 10; i++) {
    r = windowsOf(on) ? await runOn("cmd", ["/c", "move", native(from, true), native(to, true)], on) : await runOn("mv", [from, to], on);
    if (r.code === 0) return;
    await exec(...(win() ? ["ping", ["-n", "2", "127.0.0.1"]] : ["sleep", ["1"]])).catch(() => {});
  }
  throw new Error("Its folder is in use. Close what has it open and try again.");
}

/** Brings a removed bot back to the list, as it was. Not over a bot with the same folder. */
export async function restore(key) {
  const { on, name } = splitKey(key), r = removedOf(name);
  if (!(await reach(on))) throw new Error(`${on} can't be reached.`);
  const rt = root(on);
  // Both folders in one listing (one program call there).
  const [gone, back] = r ? await lists([`${rt}/trash/${name}`, `${rt}/bots/${r.id}`], on) : [null, null];
  if (!gone) throw new Error("It isn't among the removed bots any more.");
  if (back) throw new Error("A bot with the same folder is in the list already.");
  await moveFolder(`${rt}/trash/${name}`, `${rt}/bots/${r.id}`, on);
  justRemoved.delete(keyOf(on, r.id));
  changed();
}

/** Moves a folder to the system's Recycle Bin (Trash). Never deletes it outright: when that fails,
 *  the folder stays and this throws. */
async function recycle(path, on = null) {
  const winThere = windowsOf(on), p = native(path, winThere);
  const r = winThere
    ? await runOn("powershell", ["-NoProfile", "-NonInteractive", "-Command",
        `Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory('${p.replace(/'/g, "''")}', 'OnlyErrorDialogs', 'SendToRecycleBin')`], on).catch(() => ({ code: 1 }))
    : !on && window()?.platform === "macos"
      ? await exec("osascript", ["-e", `tell application "Finder" to delete POSIX file "${p.replace(/["\\]/g, "\\$&")}"`])
      : await runOn("gio", ["trash", p], on).catch(() => ({ code: 1 }));
  if (r.code !== 0 || (on ? await exists(path, on) : await fs.exists(path).catch(() => true))) throw new Error("Couldn't move it to the Recycle Bin, so nothing was deleted.");
}

/** Deletes a removed bot for good: its folder, then Claude's folder for it (its memory and
 *  conversations) unless another bot uses that too. Both go to the Recycle Bin; every path is
 *  checked first, and anything that looks wrong stops it before anything moves. */
export async function purge(key) {
  const { on, name } = splitKey(key);
  if (!(await reach(on))) throw new Error(`${on} can't be reached.`);
  const h = homeOf(on), rt = root(on);
  // A listing that fails throws: with no list of kept bots, a folder they share could look free.
  const [bs, tr] = await lists([`${rt}/bots`, `${rt}/trash`], on);
  const kept = bs ?? [], others = (tr ?? []).filter((n) => n !== name).map((n) => removedOf(n)?.id).filter(Boolean);
  const t = purgeTargets(h, rt, name, [...kept, ...others]);
  if (!t) throw new Error("That isn't a removed bot's folder.");
  const paths = [t.folder, t.claude].filter(Boolean);
  if (!paths.every((p) => deletable(p, h, rt))) throw new Error("Its paths didn't check out, so nothing was deleted.");
  const there = await lists(paths, on);
  for (const [i, p] of paths.entries()) if (there[i]) await recycle(p, on);
  changed();
}

export async function remove(id) {
  const b = get(id);
  if (!b || !/^[a-z0-9-]+$/.test(b.folder)) throw new Error("No such bot.");
  if (starting.has(id)) throw new Error("It is starting. Try again in a moment.");
  starting.add(id);
  try {
    const term = terminalOf(id);
    if (term) {
      // Without --keep's recovery, or it would come back as a shell.
      await hc(["keep", term.address, "--off"]).catch(() => {});
      const r = await hc(["kill", term.address]);
      if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().split("\n")[0]);
      await hc(["rm", term.address]).catch(() => {});
    }
    justRemoved.set(id, Date.now());
    const rt = root(b.on), to = `${rt}/trash/${b.folder}-${Date.now()}`;
    await writeText(`${rt}/trash/README.txt`, "Removed bots. Move a folder back to bots/ (without the number at its end) to have it again.\n", null, b.on).catch(() => {});
    // Windows lets go of the ended program's folder a moment later.
    await moveFolder(b.dir, to, b.on);
    bots = bots.filter((b) => b.id !== id);
    publish();
    changed();
    return to;
  } finally { starting.delete(id); }
}
