// Bots: reading ~/.herdr-claude-bot, starting a bot's Claude, and what other mods may see of it.
// Each machine Herdr is connected to has its own ~/.herdr-claude-bot (place.js): a bot there is
// "<machine>/<handle>" (core.js keyOf), one here its handle.
// Shared state: "herdr-claude-bot.bots" = [{ id, name, avatar, color, status, needs, working, check, note, starting, dot, tab, machine }] for any
// layout's list; "herdr-claude-bot.open" = { id, at } asks to show (and start) a bot;
// "herdr-claude-bot.rev" redraws the copies (set when what was read changed). A copy may not see another's module state: each reads
// for itself, and shared "herdr-claude-bot.stale" (a time) tells the others to read again.
import { exec, hc, writeTextFile, watchFolder, terminals, agents as agentsNow, panes, spaces, run, shared, setShared, window, notify } from "herdr";
import * as fs from "fs/promises";
import { harnessOf, programOf, hermesMemDir, hermesHomeOf, parseCronJobs, hermesArgv, RULES_HERMES, withRules, personaOf, botPath, parseHcMachines, removedOf, purgeTargets, deletable, handleError, termNameOf, freeTermName, RULES, starterClaude, parseWork, stateOf, sortWork, untracked, projectsOf, memoryDir, lookOf, AVATARS, archivable, worthReading, openWorkText, openWorkOwners, tickPlan, sameText, keyOf, splitKey, machineOf, bareAddress, native, owners, approver, typedCall, lastTyped, approvalOf, parseChats, parseSessions, syncChats, forgetChat, ownWorkers, chatOfItem, base, isAccepted, setAccepted, acceptStamp, botNote, faceDot, parseMade, chatOfMade, workHook, sameNumbers, sessionHook, openWorkHook, mainStart, chatsBack, inFlight, settleChats, tidyChats, startedChat, mainTermOf, chatTitle, chatLabel, freeNum, mainName, resumeOf, runningSessions, overlayMarks, takesRead, timesCall, parseTimes } from "./core.js";
import { WORK_SH } from "./work.js";
import { machinesNow, where, reach, api, run as runOn, readText, writeText, writeOver, put, lists, names, exists, scan } from "./place.js";

// TRANSITION(0.2): the Bots space every bot shared before each had its own (migrate moves them out); 0.2 起移除
export const SPACE = "herdr-claude-bots";
// Each bot is a Herdr space, its folder the bot's; each of its chats a tab there, one its main (bot.json's session).
const spaceLocal = (folder) => `herdr-claude-bot-${folder}`;
/** A bot's space as Herdr names it (on another machine "<machine>/<id>"). */
export const spaceOf = (id) => { const { on, name } = splitKey(id); return keyOf(on, spaceLocal(name)); };
/** A bot's space now, null while it is closed (or its machine isn't shown), and its chats: the tabs
 *  with Claude in them, in order, [{ tab, k: its terminal }]. */
function spaceNow(id) {
  const sp = spaces().find((s) => s.id === spaceOf(id));
  if (!sp) return null;
  const ps = panes(), live = new Map(terminals().filter((k) => k.state === "live").map((k) => [k.address, k])), tabs = [];
  for (const tab of sp.tabs) {
    const want = programOf(get(id)?.cfg);
    const k = ps.filter((p) => p.tab === tab.id && p.terminal).map((p) => live.get(p.terminal)).find((k) => (want === "hermes" ? Boolean(k) : k?.program?.key === want));
    if (k) tabs.push({ tab, k });
  }
  return { space: sp, tabs };
}
/** The machines the hc on a machine reaches: the connected ones in its `hc machine ls`, or [] when it knows none. */
export async function reachableFrom(on = null) {
  const r = on ? await runOn("hc", ["machine", "ls"], on, { timeout: 8000 }).catch(() => null) : await hc(["machine", "ls"]).catch(() => null);
  return parseHcMachines(r?.stdout);
}

/** The folder a new bot will get on a machine, as the New bot dialog shows it. */
export const botPathOf = (on, handle) => botPath(on, where(on), handle);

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
let loadedAt = 0, loadedSig = "", archivedAt = 0, readingSince = 0, reader = null, everRead = false, dirty = true, lastTick = 0, watcher = null, seenOpen = 0;
// A bot being started or removed (a start that never ended, its copy closed, lets the next one go after 2 min).
const starting = inFlight(120000);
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
export const memDirOf = (id) => {
  const d = dirOf(id), h = homeOf(machineOfBot(id)), cfg = get(id)?.cfg;
  if (!d || !h) return null;
  return harnessOf(cfg) === "hermes" ? hermesMemDir(h, cfg.profile) : memoryDir(h, d);
};

/** Where a Hermes bot's profile keeps its cron jobs (cron/jobs.json of its HERMES_HOME, on its
 *  machine); null for a Claude bot or one not read yet. */
export function cronFileOf(id) {
  const b = get(id), w = where(machineOfBot(id));
  if (!b || !w || harnessOf(b.cfg) !== "hermes") return null;
  return `${hermesHomeOf(w.home, b.cfg.profile)}/cron/jobs.json`;
}

/** A Hermes bot's cron jobs, read now from its machine: { jobs, bad } (parseCronJobs); no file yet
 *  is no jobs. Only reads: the profile's own Hermes (`hermes cron`) owns it. */
export async function cronOf(id) {
  const p = cronFileOf(id);
  if (!p) return { jobs: [] };
  const text = await readText(p, machineOfBot(id));
  if (text == null) return { jobs: [] };
  return parseCronJobs(text);
}

/** The bots on one machine, and how many removed ones it keeps. Throws when it can't be reached. */
/** The ✓s and Undos written lately, laid over what a read brings (core.js overlayMarks). */
const marks = new Map(); // file -> { accepted, at }
const writing = new Map(); // file -> { at, p }: its ✓ or Undo being written

async function loadOn(on, began = Date.now()) {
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
    const hermesBot = harnessOf(cfg) === "hermes";
    // Only work/'s own files: its folders (reports, archive/) hold no items.
    const files = found.bots.get(folder).filter((n) => n.endsWith(".md"));
    const texts = await Promise.all(files.map((n) => text(`work/${n}`)));
    // TRANSITION(0.2): when this bot's To check began (.claude/accepted-before, written once, here so a bot not restarted gets it too): a done item older counts as accepted; 0.2 起移除
    let since = hermesBot ? 0 : Number((await text(".claude/accepted-before"))?.trim());
    if (!hermesBot && !(since > 0)) {
      since = Date.now();
      const p = `${dir}/.claude/accepted-before`, t = `${since}\n`;
      await (found.texts ? writeOver(p, t, on) : put(p, t, on)).catch(() => {});
    }
    // Each item; a done one is To check until the person accepts it (its ✓), Finished after.
    // A ✓ written as this read went may not be in what it brought: the mark stands in until a read shows it.
    const got = files.map((n, i) => { const w = parseWork(texts[i], `${dir}/work/${n}`); return w && { ...w, at: timeOf(folder, n) }; }).filter(Boolean)
      .map((w) => ({ ...w, checked: isAccepted(w, since) }));
    const { items, settled } = marks.size ? overlayMarks(got, marks, began, Date.now()) : { items: got, settled: [] };
    for (const f of settled) marks.delete(f);
    // Its chats, which session each of its terminals holds (the session hook's) and which conversation made each item (the work command's).
    const [chatsText, sessionsText, madeText] = await Promise.all([text(".claude/chats.json"), text(".claude/sessions.txt"), text(".claude/work-made.txt")]);
    const wrote = chatsWrote.get(keyOf(on, folder));
    // Written by this copy while the read went: that, not what was read before it; one cut short (read as it was written): as it was.
    const whole = (() => { try { JSON.parse(chatsText ?? "null"); return true; } catch { return false; } })();
    const saved = wrote && wrote.at >= began ? wrote.saved : !whole ? (get(keyOf(on, folder))?.saved ?? parseChats(null)) : tidyChats(parseChats(chatsText), cfg.session ?? null, Date.now()), sessions = parseSessions(sessionsText), made = parseMade(madeText);
    // Read in another shape than it is kept (an older writer's, a chat's number not written yet): written as it is kept.
    const untidy = whole && chatsText != null && !(wrote && wrote.at >= began) && JSON.stringify(saved, null, 2) + "\n" !== (chatsText ?? "").replace(/\r\n/g, "\n");
    // What its next conversation is told (the SessionStart hook prints it); there, written only when it differs.
    if (!hermesBot && !(Date.now() - (justRemoved.get(keyOf(on, folder)) ?? 0) < 60000)) {
      // The list for people, and whose each item is beside it (the hook marks another chat's).
      const files = [["open-work.txt", openWorkText(items)], ["open-work-owners.txt", openWorkOwners(items, ownerFrom({ id: keyOf(on, folder), on, cfg, saved, sessions, made }))]];
      for (const [name, want] of files) {
        if (!found.texts) await put(`${dir}/.claude/${name}`, want, on);
        else if (!sameText(found.texts.get(`${folder}/.claude/${name}`) ?? null, want)) await writeOver(`${dir}/.claude/${name}`, want, on).catch(() => {});
      }
    }
    // Its memory is read only while the Memory tab shows it (memory.js).
    out.push({ id: keyOf(on, folder), on, folder, dir, name: cfg.name, look: lookOf(cfg, folder), session: cfg.session, cfg, items, saved, untidy, sessions, made, memDir: hermesBot ? hermesMemDir(w.home, cfg.profile) : memoryDir(w.home, dir), claude: await text(hermesBot ? "AGENTS.md" : "CLAUDE.md") });
  }
  return { out, removed: found.trash.filter((n) => removedOf(n)).length };
}

let localAt = 0;
const took = new Map(); // machine ("" for this computer) -> when the read whose bots the list holds began
/** `remoteOnly`: the other machines alone (nothing can be watched there, so they are read every 30 s;
 *  this computer's folder is watched, and read on a change or every 5 minutes). */
async function load(remoteOnly = false) {
  // Every machine at once, each shown as soon as it is read: one slow, unreachable or never
  // answering (its call made by a copy that closed) holds back neither the others nor the panel,
  // and keeps its bots as last read. A machine's bots are laid over the list unless a read begun
  // later brought them already (core.js takesRead: one begun later by a copy that closed never ends).
  const ons = machinesNow(), began = Date.now();
  await Promise.all(ons.filter((on) => on || !remoteOnly).map((on) => loadOn(on, began).catch(() => null).then((r) => {
    if (!on && r) localAt = began;
    if (!r || !takesRead(took.get(on ?? ""), began)) return;
    took.set(on ?? "", began);
    take(ons, new Map([[on, r]]));
  })));
}
function take(ons, got) {
  const out = [];
  let removed = 0;
  const removedBy = {}; // machine ("" for this computer) -> how many removed bots it keeps
  for (const on of ons) {
    const r = got.get(on);
    if (r) { out.push(...r.out); removed += r.removed; removedBy[on ?? ""] = r.removed; }
    else { out.push(...bots.filter((b) => b.on === on)); removedBy[on ?? ""] = lastRemovedBy[on ?? ""] ?? 0; }
  }
  lastRemovedBy = removedBy;
  bots = out; everRead = true;
  publish();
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

/** A bot's live terminal, its main's (its own conversation's, wherever its tab is: core.js mainTermOf),
 *  and whether its agent runs in it. Without its space, the one its main's chat was written down in,
 *  else its terminal by name when no other chat's (one that came back as a shell after a loss, or one
 *  still in the shared Bots space until migrate moves it). */
export function terminalOf(id) {
  const now = spaceNow(id), b = get(id);
  if (harnessOf(b?.cfg) === "hermes") {
    const k = now?.tabs.map(({ k }) => k).find((k) => k.program?.agent) ?? now?.tabs[0]?.k;
    return k ? { ...k, agentRuns: Boolean(k.program?.agent) } : null;
  }
  if (now) {
    // Its tabs' terminals, and those of its open chats whose tab went to another space (still its own).
    const here = new Set(now.tabs.map(({ k }) => bareAddress(k.address))), on = machineOfBot(id);
    const away = (b?.saved?.chats ?? []).filter((c) => c.open && !here.has(c.term)).map((c) => terminals().find((k) => k.state === "live" && machineOf(k.address) === on && bareAddress(k.address) === c.term)).filter(Boolean);
    const ks = [...now.tabs.map(({ k }) => k), ...away];
    const term = mainTermOf(ks.map((k) => ({ term: bareAddress(k.address), own: k.name === termName(id) })), b?.sessions ?? new Map(), b?.cfg?.session ?? null, b?.saved?.chats ?? []);
    const k = term && ks.find((x) => bareAddress(x.address) === term);
    return k ? { ...k, agentRuns: Boolean(k.program?.agent) } : null;
  }
  const on = machineOfBot(id), name = termName(id), main = b?.cfg?.session ?? null, chats = b?.saved?.chats ?? [];
  const at = chats.find((c) => c.open && c.session === main)?.term;
  const mine = (x) => (at ? bareAddress(x.address) === at : x.name === name && !chats.some((c) => c.open && c.term === bareAddress(x.address) && c.session !== main));
  const k = terminals().find((x) => x.state === "live" && machineOf(x.address) === on && mine(x));
  return k ? { ...k, agentRuns: Boolean(k.program?.agent) } : null;
}

// ---- Chats: the tabs of a bot's space (core.js syncChats) -------------------------------------
const titleOf = (address) => panes().find((p) => p.terminal === address)?.title ?? "";
/** A terminal's title, when Claude gave it one (until then it is the terminal's address or name). A
 *  main's started with --name is that name: Claude's title for it from then on, its tab's too. */
const ownTitle = (k) => { const t = chatTitle(titleOf(k.address)); return [bareAddress(k.address), k.address, k.name].includes(t) ? "" : t; };
// When each chat terminal last had a tab ("<machine>/<terminal>" -> ms), and how long one that lost it is closing.
const tabSeen = new Map(), CLOSING = 5000;
const CHAT_WORD = { working: ["Working", "working"], blocked: ["Needs you", "blocked"], error: ["Needs you", "blocked"], done: ["Replied", "online"], idle: ["Idle", "online"] };
/** A bot's chats now: { live: [{ id, title, address, tab, status, word, color, session }] in tab
 *  order (the first is its main), rows: the live ones and the closed ones listed, in their order
 *  ({ id, title, open, at }), saved: chats.json as it should be, there: its space is open }. */
export function chatsOf(b) {
  const now = spaceNow(b.id), tabs = now?.tabs ?? [], byTerm = new Map(tabs.map((x) => [bareAddress(x.k.address), x])), at = Date.now();
  // A chat whose terminal still runs isn't closed, wherever its tab went.
  const running = new Set(terminals().filter((k) => k.state === "live" && machineOf(k.address) === b.on).map((k) => bareAddress(k.address)));
  // One whose tab went a moment ago while it still runs is closing (Claude takes a moment to end).
  for (const term of byTerm.keys()) tabSeen.set(`${b.on ?? ""}/${term}`, at);
  const closing = new Set([...running].filter((term) => !byTerm.has(term) && at - (tabSeen.get(`${b.on ?? ""}/${term}`) ?? 0) < CLOSING));
  const own = termName(b.id);
  const r = syncChats(b.saved ?? parseChats(null), tabs.map(({ tab, k }) => ({ term: bareAddress(k.address), title: ownTitle(k), name: tab.named ? tab.name : "", own: k.name === own, at: k.created_ms })),
    b.sessions ?? new Map(), Boolean(now), at, 5, running, closing, b.cfg?.session ?? null);
  // Its name: the person's, else Claude's title (its tab's), else its number's (core.js chatLabel).
  const mainId = r.rows.find((c) => c.main)?.id ?? null;
  const live = r.live.map((c) => {
    const { tab, k } = byTerm.get(c.term), [word, color] = CHAT_WORD[k.status] ?? CHAT_WORD.idle;
    return { id: c.id, title: chatLabel(c, b.name), open: true, address: k.address, tab: tab.id, status: k.status ?? "idle", word, color, session: c.session, ...(c.id === mainId ? { main: true } : {}) };
  });
  const byId = new Map(live.map((c) => [c.id, c]));
  const dim = (c) => ({ id: c.id, title: chatLabel(c, b.name), open: false, at: c.at, session: c.session, ...(c.closing ? { closing: true } : {}), ...(c.main ? { main: true } : {}) });
  return { live, rows: r.rows.map((c) => byId.get(c.id) ?? dim(c)), saved: r.saved, there: Boolean(now), main: r.main,
    renames: r.renames.map((x) => ({ ...x, tab: byTerm.get(x.term)?.tab.id })).filter((x) => x.tab) };
}
/** The conversation a work item belongs to: the one that made it (the work command and its write
 *  hook keep it), else the one its sub-agents were started from. "main", a chat id or null. */
function chatOfWork(b, chats, mainTerm) {
  const ctx = { mainSession: b.cfg?.session ?? "", mainTerm, chats, sessions: b.sessions ?? new Map() };
  return (i) => chatOfMade(b.made?.get(base(i.file)), ctx) ?? chatOfItem(i, b.saved?.workers);
}
/** Whose an open item is, for open-work-owners.txt: the bot's own conversation's or a chat's, { term, session }. */
function ownerFrom(b) {
  const main = terminalOf(b.id);
  const chatOf = chatOfWork(b, b.saved.chats, main ? bareAddress(main.address) : "");
  return (i) => {
    const c = chatOf(i);
    if (c === "main") return { term: main ? bareAddress(main.address) : "", session: b.cfg?.session ?? "" };
    const chat = c && b.saved.chats.find((x) => x.id === c);
    return chat ? { term: chat.open ? chat.term : "", session: chat.session ?? "" } : null;
  };
}

/** Everything a screen shows of one bot, checked against what runs now. */
export function view(id) {
  const b = get(id);
  if (!b) return null;
  // Only its machine's: a work item names a sub-agent as that machine does (its name, or "t7").
  const ts = terminals().filter((k) => k.state === "live" && machineOf(k.address) === b.on), term = terminalOf(id);
  const chats = chatsOf(b), chatOf = new Map(chats.saved.chats.map((c) => [c.id, c]));
  // Its main is its own conversation's chat, wherever its tab is; the others are the rest.
  const mainChat = term ? chats.live.find((c) => c.address === term.address)?.id ?? null : null, others = chats.live.filter((c) => c.id !== mainChat);
  const titled = new Map(chats.live.map((c) => [c.id, c.title]));
  // A live agent terminal that reports no status is at work: `hermes -z` sub-agents never report
  // one (their foreground process is python, so program.agent is false too), so without this they
  // read as idle. Recognise them by their argv (`hermes -z ...`).
  const isAgentTerm = (k) => Boolean(k.program?.agent) || (Array.isArray(k.argv) && /(^|[\\/])hermes(\.exe)?$/i.test(k.argv[0] ?? "") && k.argv.includes("-z"));
  const termState = (k) => k.status ?? (isAgentTerm(k) ? "working" : "idle");
  const live = new Map(), since = new Map(), address = new Map(), times = new Map(agentsNow().map((a) => [a.address, a.since]));
  for (const k of ts) {
    const s = typeof k.since === "number" ? k.since : times.get(k.address) ?? null;
    for (const key of [k.address, bareAddress(k.address), k.name].filter(Boolean)) { live.set(key, termState(k)); since.set(key, s); address.set(key, k.address); }
  }
  const asks = shared("herdr-claude-bot.asks") ?? {};
  // What an agent waiting for an approval asks, read when it turned blocked (`asked`).
  const asking = (w) => { const a = asks[address.get(w)]; return a && a.since === (since.get(w) ?? 0) ? a.text : null; };
  // A turn in any of its conversations counts as the bot at work.
  const busy = term?.status === "working" || others.some((c) => c.status === "working"), own = owners(b.items), said = (shared("herdr-claude-bot.said") ?? {})[id] ?? 0;
  // What runs is known now, the files as last read (another machine's: every 30 s, each call there
  // slow): an item read before the bot's last write may still say working. So it counts as stalled
  // only once the bot has been still for a minute.
  const stillSince = term ? (typeof term.since === "number" ? term.since : times.get(term.address) ?? 0) : 0;
  const botWorking = busy || (stillSince > 0 && Date.now() - stillSince < 60000);
  // A chat's work (not the bot's own conversation's, nor one nobody knows): its name by the title.
  const chatOfItemNow = chatOfWork({ ...b, saved: chats.saved }, chats.saved.chats, term ? bareAddress(term.address) : "");
  const chatName = (i) => { const c = chatOfItemNow(i); return c && c !== "main" && c !== mainChat ? titled.get(c) ?? (chatOf.get(c)?.title || "another chat") : null; };
  const items = sortWork(b.items.map((i) => {
    const mine = (w) => own.get(w) === i.file, state = stateOf(i, live, botWorking, mine), agent = approver(i, live, mine);
    // When what it shows last changed: its file, or a sub-agent of it that changed state since.
    const at = Math.max(i.at ?? 0, ...i.workers.filter(mine).map((w) => since.get(w) ?? 0));
    // A decision the person answered in the bot's conversation after the bot asked (its file's time).
    const answered = state === "needs_you" && !agent && i.at > 0 && said > i.at;
    return { ...i, state, ask: state === "needs_you" ? (agent ? "approve" : "decide") : null, agent, at, answered, mine: i.workers.filter(mine),
      running: i.workers.filter((w) => mine(w) && live.has(w)), asking: agent ? asking(agent) : null, chat: chatName(i) };
  }));
  // Its sub-agents, at any depth, from any of its conversations.
  const tops = [...(term ? [term.address] : []), ...others.map((c) => c.address)];
  const under = new Set(tops), subs = [];
  for (let grew = true; grew;) {
    grew = false;
    for (const k of ts) if (k.parent && under.has(k.parent) && !under.has(k.address)) { under.add(k.address); subs.push(k); grew = true; }
  }
  const agents = subs.filter((k) => k.program?.agent);
  // Only its own sub-agents can be in no work item: theirs belong to the item their parent is in.
  const loose = untracked(agents.filter((k) => tops.includes(k.parent)), items);
  // Raw "done" stays Done until the conversation is opened (threads.doneSeen, set on click);
  // then it reads as idle, not Done forever.
  const doneKey = (k) => k?.turn ?? k?.status_ms ?? 0;
  const doneUnread = Boolean(term && term.status === "done" && (shared("threads.doneSeen") ?? {})[term.address] !== doneKey(term));
  const status = !term?.agentRuns ? "off" : term.status === "error" ? "blocked" : term.status === "done" ? (doneUnread ? "done" : "idle") : term.status ?? "idle";
  // Needs you: its items', and any of its conversations asking for an approval.
  const needs = items.filter((i) => i.state === "needs_you").length + (status === "blocked" ? 1 : 0) + others.filter((c) => c.color === "blocked").length;
  return { ...b, term, items, agents, loose, status, needs, working: agents.filter((k) => termState(k) === "working").length,
    chats: chats.live, rows: chats.rows, chatWorking: others.some((c) => c.status === "working"), dups: sameNumbers(b.items) };
}

function publish() {
  const sum = bots.map((b) => {
    const v = view(b.id);
    const stalled = v.items.filter((i) => i.state === "stalled").length, check = v.items.filter((i) => i.state === "tocheck").length;
    // Needs you, then what waits for the person to check, then what runs.
    const note = botNote({ starting: isStarting(b.id), needs: v.needs, check, working: v.working, busy: v.status === "working" || v.chatWorking, off: v.status === "off", done: v.status === "done", stalled });
    const tab = v.chats.find((c) => c.main)?.tab ?? v.chats[0]?.tab ?? tabOf(b.id), sp = spaces().find((s) => s.id === spaceOf(b.id));
    // Its space (every tab of it is the bot's, chat or not), and its rows under it: its main first,
    // its chats (a click shows one's tab), and the closed ones, dimmed.
    const working = v.working || (v.chatWorking ? 1 : 0);
    return { id: b.id, name: b.name, avatar: b.look.avatar, color: b.look.color, status: v.status, term: v.term?.address ?? null, needs: v.needs, working, check, note, starting: isStarting(b.id), tab, machine: b.on,
      dot: faceDot({ starting: isStarting(b.id), needs: v.needs, working, status: v.status }),
      space: sp?.id ?? null, tabs: sp ? sp.tabs.map((t) => t.id) : [tab].filter(Boolean),
      rows: v.rows.map((c) => ({ ...(c.open ? { id: c.id, title: c.title, open: true, tab: c.tab, address: c.address, note: c.word, tone: c.color } : { id: c.id, title: c.title, open: false, at: c.at, ...(c.closing ? { closing: true } : {}) }), ...(c.main ? { main: true } : {}) })) };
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

/** Keeps each bot's chats.json (its chats, and which conversation started each sub-agent) and the
 *  session its own conversation holds (bot.json, which a start resumes) up to date with what runs:
 *  written only when they change. */
const syncing = inFlight(90000);
// Tabs named again (tab|name), once each: Herdr takes a moment to say the tab is named.
const renamed = new Set();
// What this copy last wrote to each bot's chats.json (key -> { at, saved }): a read that began before keeps it.
const chatsWrote = new Map();
/** Writes a bot's chats.json; the bot as read now takes it at once. */
function saveChats(b, saved) {
  b.saved = saved;
  const cur = get(b.id);
  if (cur) cur.saved = saved;
  // Its time again once written: a read that began while it was being written keeps it too.
  const note = () => { if (chatsWrote.get(b.id)?.saved === saved) chatsWrote.set(b.id, { at: Date.now(), saved }); };
  chatsWrote.set(b.id, { at: Date.now(), saved });
  return writeOver(`${b.dir}/.claude/chats.json`, JSON.stringify(saved, null, 2) + "\n", b.on).finally(note);
}
function chatsSync() {
  for (const b of bots) {
    if (syncing.has(b.id) || !b.saved) continue;
    // Not while it starts (its chats come back one by one: those not back yet aren't closed), here
    // or in another copy, nor while migrate moves it (TRANSITION(0.2); 0.2 起移除). One migrate couldn't
    // move (an older Herdr) is synced as it is: its chats outside its space stay as they were.
    const moving = shared("herdr-claude-bot.moving");
    if (isStarting(b.id) || (shared("herdr-claude-bot.bots") ?? []).some((x) => x.id === b.id && x.starting) || (moving?.id === b.id && Date.now() - moving.at < 60000)) continue;
    const term = terminalOf(b.id), chats = chatsOf(b), main = term ? bareAddress(term.address) : null;
    const named = new Set(b.items.flatMap((i) => i.workers));
    const subs = terminals().filter((k) => k.state === "live" && machineOf(k.address) === b.on && k.parent)
      .map((k) => ({ name: k.name, term: bareAddress(k.address), parent: bareAddress(k.parent) }));
    // Each by its chat (its main's too, so a main that changes leaves them where they were).
    const chatOf = (p) => chats.live.find((c) => bareAddress(c.address) === p)?.id ?? (p === main ? "main" : null);
    const next = { chats: chats.saved.chats, workers: ownWorkers(chats.saved.workers, subs, chatOf, named) };
    const workersMoved = JSON.stringify(next.workers) !== JSON.stringify(b.saved.workers);
    const want = JSON.stringify(next, null, 2) + "\n", had = JSON.stringify(b.saved, null, 2) + "\n";
    // Its own conversation's session now, for the next start to resume: syncChats moves it only with a
    // /clear its main's terminal was seen to make, wherever that tab is. Tracked once the hook wrote it down.
    const now = chats.main, seen = [...(b.sessions?.values() ?? [])].includes(now);
    const cfgNext = now && (now !== b.cfg.session || (!b.cfg.tracked && seen)) ? { ...b.cfg, session: now, tracked: true } : null;
    // A tab whose chat has a name the person gave it, unnamed (resumed, or started again): named again.
    for (const x of chats.renames) if (!renamed.has(`${x.tab}|${x.name}`)) { renamed.add(`${x.tab}|${x.name}`); run("tab.rename", { id: x.tab, name: x.name }); }
    if (want === had && !cfgNext && !b.untidy) continue;
    const mark = syncing.begin(b.id), base = b.saved, mainWas = b.cfg.session;
    (async () => {
      if (want !== had || b.untidy) {
        // One closed before a read brought its session (the session hook writes it as Claude starts):
        // looked up now; a closed one Claude kept nothing of (closed before anything was said) can't come back (core.js settleChats).
        let sessions = b.sessions ?? new Map(), kept = null;
        if (next.chats.some((c) => !c.open && !c.session)) {
          const read2 = parseSessions(await read(`${b.dir}/.claude/sessions.txt`, b.on).catch(() => null));
          if (read2.size) b.sessions = sessions = read2;
        }
        if (next.chats.some((c) => !c.open)) kept = await conversations(b.dir, b.on).catch(() => null);
        const out = { ...next, chats: settleChats(next.chats, sessions, kept, new Set(chats.live.map((c) => c.id)), chats.main) };
        // Changed meanwhile (a chat started, a row taken off, a read): the next tick syncs from that.
        if ((get(b.id) ?? b).saved !== base) return;
        await saveChats(b, out);
        b.untidy = false;
        if (workersMoved) dirty = true;
      }
      // Not over a Make main meanwhile (bot.json is written whole: the last write would win).
      if (cfgNext && (get(b.id) ?? b).cfg?.session === mainWas && (await put(`${b.dir}/bot.json`, JSON.stringify(cfgNext, null, 2) + "\n", b.on))) { b.cfg = cfgNext; b.session = now; }
    })().catch(() => {}).finally(() => syncing.done(b.id, mark));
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
  if (plan.publish) { publish(); heard(); asked(); chatsSync(); }
  if (!plan.load) return;
  const mine = readingSince = Date.now();
  // Due only by another machine's 30 s: this computer's folder is watched, so it is read again only
  // on a change there (or after 5 minutes).
  const remoteOnly = !force && !dirty && !((shared("herdr-claude-bot.stale") ?? 0) > loadedAt) && watcher !== null && Date.now() - localAt < 300000;
  reader = owner; dirty = false;
  try {
    await load(remoteOnly); loadedAt = Date.now();
    publish();
    // After the read, so the lists never wait for it (its program call is the slowest step).
    if (Date.now() - archivedAt > 6 * 3600 * 1000) { archivedAt = Date.now(); await archive().catch(() => {}); }
  } catch {} finally { if (readingSince === mine) { readingSince = 0; reader = null; } }
}

/** The list other mods show, now: any copy may call it as it draws (no read), but not one behind
 *  another copy's change (core.js tickPlan). */
export function publishNow() { if (tickPlan({ now: Date.now(), stale: shared("herdr-claude-bot.stale") ?? 0, loadedAt }).publish) publish(); }

/** When the files in some folders were last changed: Map(folder -> Map(name -> ms)). One program
 *  call for all; folders it can't read are left out. Folders are keyed in lower case with /;
 *  on macOS and Linux only .md files are listed. */
export async function fileTimes(dirs, on = null) {
  const out = new Map();
  if (!dirs.length) return out;
  const w = on ? await reach(on) : where(null);
  if (!w) return out;
  // This computer on Windows: Git Bash's sh, not PowerShell (seconds to start, at every read).
  const sh = w.windows && !on ? await gitSh() : null;
  let r = await runOn(...timesCall(dirs, w.windows, sh), on).catch(() => null);
  if (sh && r?.code !== 0) { shHere = null; r = await runOn(...timesCall(dirs, w.windows), on).catch(() => null); }
  return parseTimes(r?.stdout);
}
/** This computer's Git Bash sh (Claude Code on Windows runs its hooks in it), looked for once: where
 *  Git installs it, else beside `where git`'s git. Each is tried by running it: a mod's fs.exists
 *  never answers for a path outside its own folders. Null without one. */
let shHere;
async function gitSh() {
  if (shHere !== undefined) return shHere;
  const runs = async (p) => (await runOn(p, ["-c", "exit 0"], null, { timeout: 5000 }).catch(() => null))?.code === 0;
  const tried = ["C:/Program Files/Git/bin/sh.exe", "C:/Program Files (x86)/Git/bin/sh.exe", `${homeOf(null)}/AppData/Local/Programs/Git/bin/sh.exe`];
  for (const p of tried) if (await runs(p)) return (shHere = p);
  const r = await runOn("cmd", ["/d", "/c", "where", "git"], null, { timeout: 5000 }).catch(() => null);
  for (const line of (r?.stdout ?? "").split(/\r?\n/)) {
    const m = /^(.+?)[\\/](?:cmd|bin|mingw64[\\/]bin)[\\/]git\.exe$/i.exec(line.trim()), p = m && `${m[1].replace(/\\/g, "/")}/bin/sh.exe`;
    if (p && !tried.includes(p) && (await runs(p))) return (shHere = p);
  }
  return (shHere = null);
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
    if (items.some((i) => i.status === "done" || i.status === "canceled")) all.push({ id, items, since: Number((await read(`${dirOf(id)}/.claude/accepted-before`))?.trim()) || 0 });
  }
  const times = await fileTimes(all.map((b) => `${dirOf(b.id)}/work`));
  for (const b of all) {
    const t = times.get(`${dirOf(b.id)}/work`.toLowerCase());
    if (!t) continue;
    // Only what the person accepted (or canceled) moves.
    const items = b.items.map((i) => ({ ...i, checked: isAccepted({ ...i, at: t.get(i.file.split("/").pop()) ?? 0 }, b.since) }));
    for (const file of archivable(items, t, Date.now())) {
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
/** Reads again now, whatever read is under way (the panel's Try again: one that never ended holds nothing). */
export const retry = () => { readingSince = 0; reader = null; changed(); };

/** The person accepts a done item (its card's ✓): `accepted: <local time>` goes in its header and
 *  it moves to Finished; `undo` takes the line out again. The bot isn't told: what it did is done. */
export async function accept(id, file, undo = false) {
  const b = get(id);
  if (!b) return false;
  // Shown at once, before anything is read or written (another machine's write takes seconds): the
  // mark stands in for the file while the write goes, and for any read begun before it ended
  // (core.js overlayMarks). A write that fails puts the item back as it was.
  const stamp = undo ? "" : acceptStamp(Date.now()), was = b.items.find((i) => i.file === file), mark = { accepted: stamp, at: Date.now(), writing: true };
  const show = (item) => { const now = get(id); if (now) now.items = now.items.map((i) => (i.file === file ? item(i) : i)); publish(); setShared("herdr-claude-bot.rev", Date.now()); };
  marks.set(file, mark);
  show((i) => ({ ...i, accepted: stamp, checked: !undo }));
  // One write to a file at a time: an Undo pressed while the ✓ is still being written there waits for it.
  const before = writing.get(file), turn = { at: Date.now(), p: null };
  turn.p = (async () => {
    if (before && Date.now() - before.at < 60000) await before.p; // one that never ended holds it a minute at most
    const text = await read(file, b.on);
    if (text === null) return false;
    const next = setAccepted(text, stamp);
    if (next !== text) { try { await writeText(file, next, text, b.on); } catch { return false; } }
    return true;
  })();
  writing.set(file, turn);
  const ok = await turn.p;
  if (writing.get(file) === turn) writing.delete(file);
  if (marks.get(file) === mark) { if (ok) marks.set(file, { accepted: stamp, at: Date.now() }); else marks.delete(file); }
  if (!ok && was) show(() => was);
  changed();
  return ok;
}

/** A bot another mod asked to show, once; null when there is none. */
export function takeOpen() {
  const want = shared("herdr-claude-bot.open");
  if (!want?.id || want.at <= seenOpen || Date.now() - want.at > 5000) return null;
  seenOpen = want.at;
  return want;
}

/** Shows a running bot's tab now, with no read first; false when it isn't known or running here
 *  (then `open` reads, and starts it). */
export function revealNow(id, cx) {
  const term = get(id) ? terminalOf(id) : null;
  if (!term?.agentRuns || !panes().some((p) => p.terminal === term.address)) return false;
  // Its space, at the tab it shows (the tab last looked at there).
  const sp = spaces().find((s) => s.id === spaceOf(id));
  if (sp) { if (!sp.active) run("space.select", { id: sp.id }); }
  else reveal(term.address, 10, cx);
  return true;
}

/** Which bot the shown tab is, null when it is none. */
export function shownBot() {
  const tab = spaces().find((s) => s.active)?.tabs.find((t) => t.active)?.id;
  if (!tab) return null;
  const space = spaces().find((s) => s.active)?.id;
  return bots.find((b) => spaceOf(b.id) === space || tabOf(b.id) === tab)?.id ?? null;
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
export async function create({ name, handle, purpose, projects, limit = 3, avatar, color, harness = "claude", profile = "default", on = null }) {
  const shown = name.trim(), id = (handle ?? "").trim();
  if (!(await reach(on))) throw new Error(`${on} can't be reached.`);
  const { taken, terms } = await takenHandles(on);
  const bad = handleError(id, taken, terms);
  if (bad) throw new Error(bad);
  const key = keyOf(on, id), dir = dirOf(key), hermes = harness === "hermes";
  if (hermes) {
    await put(`${dir}/AGENTS.md`, starterClaude({ name: shown, purpose, projects, limit }), on);
    await put(`${dir}/work/README.txt`, "One .md file per piece of work. The bot writes these; the Work panel shows them.\n", on);
    await put(`${dir}/bot.json`, JSON.stringify({ name: shown, handle: id, harness: "hermes", profile: profile || "default", ...lookOf({ avatar, color }, id) }, null, 2) + "\n", on);
  } else {
    await put(`${dir}/CLAUDE.md`, starterClaude({ name: shown, purpose, projects, limit }), on);
    await put(`${dir}/work/README.txt`, "One .md file per piece of work. The bot writes these; the Work panel shows them.\n", on);
    await put(`${dir}/bot.json`, JSON.stringify({ name: shown, handle: id, session: crypto.randomUUID(), ...lookOf({ avatar, color }, id) }, null, 2) + "\n", on);
  }
  changed();
  return key;
}

/** The Hermes profiles on a machine: "default" first, then the named ones (~/.hermes/profiles/<id>). */
export async function profilesOn(on = null) {
  const w = await reach(on).catch(() => null);
  if (!w) return ["default"];
  const found = (await names(`${w.home}/.hermes/profiles`, on).catch(() => [])).filter((n) => n && !n.startsWith(".")).sort();
  return ["default", ...found];
}

/** Renames a bot or changes its picture or tile colour (bot.json). Its folder keeps its name. */
export async function update(id, { name, avatar, color }) {
  const on = machineOfBot(id);
  // Its machine's home first: a dialog's copy may not have read that machine yet.
  if (!(await reach(on))) throw new Error(`${on} can't be reached.`);
  const path = `${dirOf(id)}/bot.json`, old = await read(path, on);
  let cfg = null;
  try { cfg = JSON.parse(old ?? "null"); } catch {}
  if (!cfg?.name) throw new Error("This bot's folder is gone.");
  const next = { ...cfg };
  if (name !== undefined && name.trim()) next.name = name.trim().slice(0, 60);
  if (avatar !== undefined && AVATARS.includes(avatar)) next.avatar = avatar;
  if (color !== undefined && /^#[0-9a-f]{6}$/i.test(color)) next.color = color;
  await writeText(path, JSON.stringify(next, null, 2) + "\n", old, on);
  // Its space is named after it.
  const sp = spaces().find((s) => s.id === spaceOf(id));
  if (sp && sp.name !== next.name) run("space.rename", { id: sp.id, name: next.name });
  const b = get(id);
  if (b) { b.name = next.name; b.cfg = next; b.look = lookOf(next, b.folder); publish(); }
  changed();
}

// The bot's .claude/settings.json, written at each start (the person's own choices go to
// settings.local.json, which Claude writes and this leaves alone): its projects readable and their
// memory writable (what is only about one project goes there), its folder, its work command (work.js) and the hc commands it works with allowed, and hooks
// that keep its open work in mind when a conversation starts, is cleared or compacted (a resumed one
// has it already): the list of open items this mod keeps in .claude/open-work.txt (Claude Code runs
// hooks in Git Bash on Windows, sh elsewhere), and that write down each terminal's session.
const shells = (rule) => [`Bash(${rule})`, `PowerShell(${rule})`];
const settingsFor = (id, dir, projects) => JSON.stringify({
  permissions: {
    additionalDirectories: projects,
    allow: [`Edit(~/.herdr-claude-bot/bots/${id}/**)`, ...projects.flatMap((p) => [`Read(${memoryDir("~", p)}/**)`, `Edit(${memoryDir("~", p)}/**)`]), ...[`sh ~/.herdr-claude-bot/bots/${id}/.claude/work *`, "hc run --bg *", "hc read *", "hc ls*", "hc get *", "hc send *", "hc wait *", "git diff*", "git status*", "git log*", "git -C * diff*", "git -C * status*", "git -C * log*"].flatMap(shells)],
  },
  hooks: {
    // Which session each terminal holds (any start, clear, compaction or resume), then the open work
    // (a resumed conversation has it already), another chat's marked so.
    SessionStart: [{ hooks: [{ type: "command", command: sessionHook(dir) }] }, { matcher: "startup|compact|clear", hooks: [{ type: "command", command: openWorkHook(dir) }] }],
    // Which conversation made a work item written by hand (the work command writes it down itself).
    PostToolUse: [{ matcher: "Write|Edit|MultiEdit", hooks: [{ type: "command", command: workHook(dir) }] }],
    PreCompact: [{ hooks: [{ type: "command", command: `echo "Keep in the summary: every open work item's id, title and status, and the names of its sub-agents."` }] }],
  },
}, null, 2) + "\n";

/** The conversations Claude keeps of this bot's folder (by the folder they started in): their session ids. */
async function conversations(dir, on) {
  const projects = memoryDir(homeOf(on), dir).replace(/\/memory$/, "");
  return new Set((await names(projects, on)).filter((n) => n.endsWith(".jsonl")).map((n) => n.slice(0, -6)));
}

// Keeping Claude Code fullscreen. Started fullscreen, Claude keeps a boot record until it has been up
// 10 s; a bot's terminal ended sooner (its trust prompt left, a restart) leaves the record, the
// next start falls back to the classic screen, and a second turns fullscreen off for that Claude
// version. CLAUDE_CODE_NO_FLICKER=1 renders fullscreen without the record. Only for people whose
// Claude setting already says "tui": "fullscreen" (as threads-new does).
async function wantsFullscreen(on) {
  const text = await read(`${homeOf(on)}/.claude/settings.json`, on);
  return /"tui"\s*:\s*"fullscreen"/.test(text ?? "");
}

/** The size a bot's tab will give its terminal: that of a terminal alone in its tab, one in a bot's
 *  space first. Null when there is none to go by. */
async function tabSize() {
  const tabs = new Map();
  for (const p of panes()) tabs.set(p.tab, [...(tabs.get(p.tab) ?? []), p]);
  const alone = [...tabs.values()].filter((ps) => ps.length === 1 && ps[0].terminal).map((ps) => ps[0]);
  const bots = new Set(spaces().filter((s) => bareAddress(s.id).startsWith(spaceLocal(""))).flatMap((s) => s.tabs.map((t) => t.id)));
  alone.sort((a, b) => Number(bots.has(b.tab)) - Number(bots.has(a.tab)));
  if (!alone.length) return null;
  const list = (await api("terminal.list", {}).catch(() => null))?.terminals ?? [];
  for (const p of alone) {
    const k = list.find((x) => x.address === p.terminal);
    if (k?.cols > 0 && k?.rows > 0) return { cols: k.cols, rows: k.rows };
  }
  return null;
}

/** Shows a bot's terminal once its pane is there (`select` false: doesn't). `index`: its tab goes
 *  there in the space (a closed chat back in its place). A bot's space is named after it; its tabs
 *  are left as Herdr and the person name them. */
function reveal(address, tries, cx, select = true, index = null) {
  const p = panes().find((x) => x.terminal === address);
  if (!p) { if (tries > 0) cx.timer.after(150, (cx) => reveal(address, tries - 1, cx, select, index)); return; }
  const s = spaces().find((x) => x.tabs.some((t) => t.id === p.tab));
  if (index && s?.tabs.findIndex((t) => t.id === p.tab) !== index - 1) run("tab.move", { id: p.tab, index });
  if (select) {
    if (s && !s.active) run("space.select", { id: s.id });
    run("tab.select", { id: p.tab });
    run("pane.focus", { pane: p.pane });
  }
  const b = s && bots.find((x) => spaceOf(x.id) === s.id);
  if (b && s.name !== b.name) run("space.rename", { id: s.id, name: b.name });
  // Its tab in the list other mods read now, not at the next tick (a panel shows its Bots tab by it).
  if (loadedAt) publish();
}

/** Its rules and Claude settings, rewritten at each start. */
async function writeRules(b) {
  const dir = b.dir, h = homeOf(b.on);
  if (harnessOf(b.cfg) === "hermes") {
    const doc = (await read(`${dir}/AGENTS.md`, b.on)) ?? "";
    await Promise.all([
      put(`${dir}/AGENTS.md`, withRules(personaOf(doc) || doc, RULES_HERMES(dir, b.cfg?.profile)), b.on),
      put(`${dir}/.claude/work`, WORK_SH, b.on),
    ]);
    return;
  }
  const projects = projectsOf(b.claude);
  // At once: on another machine each is a few calls there.
  await Promise.all([
    put(`${dir}/.claude/rules/herdr-claude-bot.md`, RULES(dir, projects.map((p) => ({ project: p, index: `${memoryDir(h, p)}/MEMORY.md` }))), b.on),
    put(`${dir}/.claude/work`, WORK_SH, b.on),
    put(`${dir}/.claude/settings.json`, settingsFor(b.folder, dir, projects), b.on),
  ]);
}

/** Show a bot, starting its agent when it isn't running. */
export async function open(id, cx) {
  // A reloaded module knows no bot yet: its terminal's name is in its bot.json, and without it a
  // running bot looks stopped and a second one would be started.
  if (!get(id)) await load();
  const term = terminalOf(id);
  if (term?.agentRuns) { if (!revealNow(id, cx)) reveal(term.address, 10, cx); return; }
  const mark = starting.begin(id);
  if (!mark) return;
  // The lists say "Starting…" under it meanwhile (on another machine a start takes many slow calls).
  publish();
  try {
    // Its own bot.json and CLAUDE.md as they are now (a /clear moved its session, an edit its
    // projects), not a read of every bot (seconds: tick reads the rest meanwhile).
    const b = get(id);
    if (!b) throw new Error("This bot's folder is gone.");
    const [cfgText, claude] = await Promise.all([read(`${b.dir}/bot.json`, b.on), read(`${b.dir}/CLAUDE.md`, b.on)]);
    let cfg = null;
    try { cfg = JSON.parse(cfgText ?? "null"); } catch {}
    if (!cfg?.name) throw new Error("This bot's folder is gone.");
    Object.assign(b, { cfg, session: cfg.session, name: cfg.name, look: lookOf(cfg, b.folder), claude });
    const dir = b.dir, on = b.on;
    if (harnessOf(cfg) === "hermes") {
      await writeRules(b);
      if (term) { await hc(["kill", term.address]); await hc(["rm", term.address]).catch(() => {}); }
      const address = await startIn(b, hermesArgv(cfg), termNameNow(b, true), tabId(b));
      // Its terminal: the rules' hc run passes it as --parent (Hermes tool shells have no HC_TERMINAL_ID).
      await put(`${dir}/.claude/self`, `${bareAddress(address)}\n`, on);
      changed();
      reveal(address, 40, cx, true, 1);
      return;
    }
    if (!b.session) {
      b.session = crypto.randomUUID();
      if (!(await put(`${dir}/bot.json`, JSON.stringify({ ...b.cfg, session: b.session }, null, 2) + "\n", on))) throw new Error("bot.json changed meanwhile. Try again.");
    }
    // Its own conversation, by its session (bot.json, kept up to date as /clear changes it:
    // chatsSync): --resume, so a chat started later in its folder is never taken for it. One whose
    // session was never written down (a bot from before chats) goes on with the folder's latest
    // (TRANSITION(0.2): core.js mainStart's --continue; 0.2 起移除).
    // Asked while its files are written (another machine's calls are slow).
    const [kept] = await Promise.all([conversations(dir, on), writeRules(b)]);
    const which = mainStart({ session: b.session, tracked: b.cfg.tracked, kept });
    // Its chat (a new bot's: its number now, the first free), and so what --name calls it.
    const had = ((get(id) ?? b).saved ?? parseChats(null)).chats, rec = had.find((c) => c.session === b.session) ?? { id: b.session, num: freeNum(had) };
    // Snapshot off: a resumed conversation would otherwise keep the CLAUDE.md and rules it was made with.
    // --name: its name in Claude's /resume and on the phone (Remote Control), while Claude has none of
    // its own for it (core.js mainName: never over the title Claude gave a chat made main).
    const argv = ["claude", ...mainName(rec, b.name), "--system-prompt-snapshot", "off", ...which];
    if (term) { await hc(["kill", term.address]); await hc(["rm", term.address]).catch(() => {}); }
    // The chats open when its space closed come back with it, after it and in their order (those Claude kept).
    const running = new Set(terminals().filter((k) => k.state === "live" && machineOf(k.address) === on).map((k) => bareAddress(k.address)));
    const back = chatsBack(chatsOf(b).saved.chats, kept, running, b.session);
    // Named for the bot while that name is free: a chat made main keeps its terminal, and the old
    // main, a chat now, may still run under the bot's name (Herdr starts no second terminal by a live name).
    const address = await startIn(b, argv, termNameNow(b, true), tabId(b));
    // Written down at once, as every chat started here is: its terminal holds its session from the start.
    const saved = (get(id) ?? b).saved ?? parseChats(null);
    await saveChats(b, startedChat(saved, saved.chats.find((c) => c.session === b.session) ?? rec, b.session, bareAddress(address), Date.now())).catch(() => {});
    changed();
    // Its tab first (only where it shows: the main is its own conversation wherever its tab is).
    reveal(address, 40, cx, true, 1);
    for (const c of back) await startChat(b, c, cx, false).catch(() => {});
  } catch (e) {
    notify({ title: "Couldn't start the bot", body: String(e?.message ?? e), level: "error" });
  } finally { starting.done(id, mark); publish(); }
}

/** A new tab's id in a bot's space, as its machine names it. */
let tabsMade = 0;
const tabId = (b) => `${spaceLocal(b.folder)}-${Date.now().toString(36)}${(++tabsMade).toString(36)}`;

/** Starts Claude in a bot's folder, in a tab of its space (made with its first): like `hc run --bg --keep`, but at its
 *  tab's size (without one, a terminal is 200 columns wide until its pane appears, and Claude's first
 *  screen, drawn at that width, comes out broken). On another machine: started there, labelled with
 *  its ids there. Its address. */
async function startIn(b, argv, name, tab) {
  const on = b.on, [size, full] = await Promise.all([tabSize(), harnessOf(b.cfg) === "claude" ? wantsFullscreen(on) : false]);
  const r = await api("terminal.run", {
    argv, name, cwd: native(b.dir, windowsOf(on)), keep: true, no_parent: true,
    labels: { "herdr.space": spaceLocal(b.folder), "herdr.tab": tab }, ...(size ? { size } : {}),
    ...(full ? { env: { CLAUDE_CODE_NO_FLICKER: "1" } } : {}), ...(on ? { on } : {}),
  });
  return on && machineOf(r.address) !== on ? `${on}/${bareAddress(r.address)}` : r.address;
}

/** A name for a new terminal of a bot (core.js freeTermName: a chat's "<handle>.2", ".3"…), held
 *  for a while as it is taken: one just started isn't among terminals() yet (its chats coming back
 *  one after another, or New chat twice), and Herdr starts none by a live one's name. */
const namesHeld = new Map();
function termNameNow(b, main = false) {
  const now = Date.now();
  for (const [k, at] of namesHeld) if (now - at > 15000) namesHeld.delete(k);
  const taken = new Set([...terminals().filter((k) => k.state === "live" && machineOf(k.address) === b.on).map((k) => k.name),
    ...[...namesHeld.keys()].filter((k) => k.startsWith(`${b.on ?? ""}|`)).map((k) => k.slice(k.indexOf("|") + 1))]);
  const name = freeTermName(termName(b.id), taken, main);
  namesHeld.set(`${b.on ?? ""}|${name}`, now);
  return name;
}

/** Starts one of a bot's chats, a tab in its space: a new one (`chat` null, the last tab), or one it
 *  had, resumed (`index`: its tab's place). `show`: its tab comes into view. */
async function startChat(b, chat, cx, show = true, index = null) {
  await writeRules(b);
  if (harnessOf(b.cfg) === "hermes") {
    const address = await startIn(b, hermesArgv(b.cfg), termNameNow(b), tabId(b));
    await put(`${b.dir}/.claude/self`, `${bareAddress(address)}\n`, b.on);
    changed();
    reveal(address, 40, cx, show, index);
    return address;
  }
  const session = chat?.session ?? crypto.randomUUID();
  const argv = ["claude", "--system-prompt-snapshot", "off", ...(chat ? ["--resume", session] : ["--session-id", session])];
  const address = await startIn(b, argv, termNameNow(b), tabId(b));
  // Written down at once (its session hook comes a moment later): the open chat it is, in its place.
  await saveChats(b, startedChat((get(b.id) ?? b).saved ?? parseChats(null), chat, session, bareAddress(address), Date.now())).catch(() => {});
  changed();
  reveal(address, 40, cx, show, index);
  return address;
}

/** A new chat of a bot (its menus' New chat), or a closed one back in its place (`chatId`). A bot
 *  that isn't running starts first, its main and open chats with it. */
export async function chat(id, chatId, cx) {
  if (!get(id)) await load();
  if (!get(id)) return;
  try {
    let b = get(id), c = null;
    if (chatId) {
      c = (b.saved ?? parseChats(null)).chats.find((x) => x.id === chatId) ?? null;
      if (!c?.session || !(await conversations(b.dir, b.on)).has(c.session)) throw new Error("Claude no longer has that conversation.");
      // Its main's own: the bot starting brings it back (core.js resumeOf: one terminal a conversation).
      if (resumeOf(c, b.cfg?.session ?? null, new Set()) === "main") { const term = terminalOf(id); if (term?.agentRuns) reveal(term.address, 10, cx); else await open(id, cx); return; }
    }
    if (!terminalOf(id)?.agentRuns) await open(id, cx);
    b = get(id);
    if (!b) return;
    if (c) {
      // Running already (it came back with the bot just now, its tab not there yet, or its tab elsewhere):
      // shown, never started twice. Told by what was written down as each started, not by the tabs.
      const terms = new Set(terminals().filter((k) => k.state === "live" && machineOf(k.address) === b.on).map((k) => bareAddress(k.address)));
      if (resumeOf(c, b.cfg?.session ?? null, runningSessions(b.saved?.chats ?? [], terms)) === "show") {
        const at = (b.saved?.chats ?? []).find((x) => x.open && x.session === c.session && terms.has(x.term))?.term;
        const k = at && terminals().find((x) => x.state === "live" && machineOf(x.address) === b.on && bareAddress(x.address) === at);
        if (k) reveal(k.address, 40, cx);
        return;
      }
    }
    await startChat(b, c, cx, true, null);
  } catch (e) { notify({ title: chatId ? "Couldn't resume the chat" : "Couldn't start a chat", body: String(e?.message ?? e), level: "error" }); }
}

/** Takes a closed chat off a bot's list (`chat` "*": every one), or puts it back (`back`). Claude
 *  keeps the conversation: only the row goes, so there is no question first, just an Undo. */
export async function forget(id, chat, back = false) {
  if (!get(id)) await load();
  const b = get(id);
  if (!b) return;
  const saving = saveChats(b, forgetChat(b.saved ?? parseChats(null), chat, Date.now(), back));
  publish();
  await saving.catch(() => {});
  changed();
}
/** Makes one of a bot's open chats its main: the conversation bot.json names (the next start
 *  resumes it), and so the first row; the main it was is one of its chats from then on. Its tabs
 *  stay where they are. */
export async function makeMain(id, chatId) {
  if (!get(id)) await load();
  const b = get(id), c = b?.saved?.chats.find((x) => x.id === chatId);
  if (!b || !c?.session || !c.open || c.session === b.cfg.session) return;
  const cfg = { ...b.cfg, session: c.session, tracked: true };
  if (!(await put(`${b.dir}/bot.json`, JSON.stringify(cfg, null, 2) + "\n", b.on))) { notify({ title: "Couldn't make it the main", body: "bot.json changed meanwhile. Try again.", level: "error" }); return; }
  b.cfg = cfg; b.session = c.session;
  publish();
  changed();
}
/** A chat another mod asked to make its bot's main, once: { id, chat }. */
let seenMain = 0;
export function takeMain() {
  const want = shared("herdr-claude-bot.main");
  if (!want?.id || !want.chat || want.at <= seenMain || Date.now() - want.at > 5000) return null;
  seenMain = want.at;
  return want;
}

/** What another mod asked to take off a list or put back, once: { id, chat, back }. */
let seenForget = 0;
export function takeForget() {
  const want = shared("herdr-claude-bot.forget");
  if (!want?.id || want.at <= seenForget || Date.now() - want.at > 5000) return null;
  seenForget = want.at;
  return want;
}

// TRANSITION(0.2): bots from before each had its own space, still in the shared Bots space; 0.2 起移除
/** A bot's terminals still in the shared Bots space, its main's first: its own by name, and the
 *  Claude terminals in its folder (its chats then). */
function inOldSpace(b) {
  const main = termNameOf(b.folder, b.cfg), key = (p) => { const s = (p ?? "").replace(/\\/g, "/").replace(/\/+$/, ""); return windowsOf(b.on) ? s.toLowerCase() : s; };
  return terminals().filter((k) => k.state === "live" && machineOf(k.address) === b.on && k.labels?.["herdr.space"] === SPACE
    && (k.name === main || (k.program?.key === "claude" && key(k.cwd) === key(b.dir))))
    .sort((x, y) => Number(y.name === main) - Number(x.name === main) || (x.created_ms ?? 0) - (y.created_ms ?? 0));
}
/** Whether a bot's terminal is still in the shared Bots space, to move (not another terminal there,
 *  nor a bot migrate couldn't move). */
export const oldSpaceLeft = () => terminals().some((k) => k.state === "live" && k.labels?.["herdr.space"] === SPACE) && bots.some((b) => !stuck.has(b.id) && inOldSpace(b).length);
/** Moves each bot's tabs from the shared Bots space to its own, main first, as they run (a pane
 *  taken away and the terminal labelled with its new place; Herdr shows it there). One pass a bot
 *  at a time; a terminal found later (not known as Claude yet) moves at a later pass. */
const moving = inFlight(120000), stuck = new Set();
export async function migrate(cx) {
  // The bot in view first: the Bots space then still shows another's tab, not a jump elsewhere.
  const inView = (ks) => spaces().find((s) => s.active)?.tabs.some((t) => t.active && panes().some((p) => p.tab === t.id && ks.some((k) => k.address === p.terminal)));
  const todo = bots.map((b) => ({ b, ks: inOldSpace(b) })).filter((x) => x.ks.length && !stuck.has(x.b.id)).sort((x, y) => Number(inView(y.ks)) - Number(inView(x.ks)));
  for (const { b } of todo) {
    const ks = inOldSpace(b), mark = ks.length ? moving.begin(b.id) : null;
    if (!mark) continue;
    // The Bots space in view: its bot's own space is, after, at the tab that was shown (Herdr shows
    // another space once the old one closes).
    const shown = inView(ks) && ks.find((k) => panes().some((p) => p.terminal === k.address && spaces().find((s) => s.active)?.tabs.some((t) => t.active && t.id === p.tab)))?.address;
    try {
      for (const k of ks) {
        setShared("herdr-claude-bot.moving", { id: b.id, at: Date.now() });
        run("terminal.park", { terminal: k.address });
        for (let n = 0; n < 40 && panes().some((p) => p.terminal === k.address); n++) await cx.sleep(150);
        // A Herdr without terminal.park (or a herdr-core without hc label): left where it is, as before.
        if (panes().some((p) => p.terminal === k.address)) throw new Error("park");
        const r = await hc(["label", k.address, `herdr.space=${spaceLocal(b.folder)}`, `herdr.tab=${tabId(b)}`]);
        if (r?.code !== 0) { run("terminal.keep", { terminal: k.address }); throw new Error("label"); }
        // One at a time, so its tabs keep their order.
        for (let n = 0; n < 60 && !panes().some((p) => p.terminal === k.address); n++) await cx.sleep(150);
      }
      const sp = spaces().find((s) => s.id === spaceOf(b.id));
      if (sp && sp.name !== b.name) run("space.rename", { id: sp.id, name: b.name });
      if (sp && shown) { run("space.select", { id: sp.id }); const p = panes().find((x) => x.terminal === shown); if (p) run("tab.select", { id: p.tab }); }
    } catch {
      stuck.add(b.id);
      notify({ title: `${b.name} stays in the Bots space`, body: "Update Herdr and herdr-core to give each bot a space of its own.", level: "warning" });
    } finally { moving.done(b.id, mark); setShared("herdr-claude-bot.moving", null); }
  }
}

/** A chat another mod asked for, once: { id, chat (null: a new one) }. */
let seenChat = 0;
export function takeChat() {
  const want = shared("herdr-claude-bot.chat");
  if (!want?.id || want.at <= seenChat || Date.now() - want.at > 5000) return null;
  seenChat = want.at;
  return { id: want.id, chat: want.chat ?? null };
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
  // One this copy hasn't read yet (a dialog opened as the list is read again): its folder by its key.
  const { on, name } = splitKey(id), b = get(id) ?? { on, folder: name, dir: dirOf(id) };
  if (!b.dir || !/^[a-z0-9-]+$/.test(b.folder ?? "")) throw new Error("No such bot.");
  const mark = starting.begin(id);
  if (!mark) throw new Error("It is starting. Try again in a moment.");
  try {
    const term = terminalOf(id);
    if (term) {
      // Without --keep's recovery, or it would come back as a shell.
      await hc(["keep", term.address, "--off"]).catch(() => {});
      const r = await hc(["kill", term.address]);
      if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().split("\n")[0]);
      await hc(["rm", term.address]).catch(() => {});
    }
    // Its space goes with it, and its chats' terminals with that.
    const sp = spaces().find((s) => s.id === spaceOf(id));
    if (sp) run("space.close", { id: sp.id, confirmed: true });
    justRemoved.set(id, Date.now());
    const rt = root(b.on), to = `${rt}/trash/${b.folder}-${Date.now()}`;
    await writeText(`${rt}/trash/README.txt`, "Removed bots. Move a folder back to bots/ (without the number at its end) to have it again.\n", null, b.on).catch(() => {});
    // Windows lets go of the ended program's folder a moment later.
    await moveFolder(b.dir, to, b.on);
    bots = bots.filter((b) => b.id !== id);
    publish();
    changed();
    return to;
  } finally { starting.done(id, mark); }
}
