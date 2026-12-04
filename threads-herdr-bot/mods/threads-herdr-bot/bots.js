// Bots: reading ~/.herdr-bot, starting a bot's agent, and what other mods may see of it.
// Shared state: "herdr-bot.bots" = [{ id, name, status, needs, working, note }] for any layout's list;
// "herdr-bot.open" = { id, at } asks to show (and start) a bot; "herdr-bot.rev" redraws the copies.
// A copy may not see another's module state: each reads for itself, and shared "herdr-bot.stale"
// (a time) tells the others to read again.
import { home, exec, hc, readTextFile, writeTextFile, watchFolder, terminals, panes, spaces, run, shared, setShared, window, notify } from "herdr";
import * as fs from "fs/promises";
import { slug, instructions, starterSoul, parseWork, stateOf, sortWork, untracked, applyTidy, tidyPrompt, projectsOf, TIDY_SCHEMA } from "./core.js";

export const SPACE = "herdr-bots";
export const root = () => home().replace(/\\/g, "/") + "/.herdr-bot";
export const dirOf = (id) => `${root()}/bots/${id}`;
const termName = (id) => `bot-${id}`;
const win = () => window()?.platform === "windows";

let bots = []; // [{ id, name, session, soul, memory, you, notes, files, items }]
let loadedAt = 0, loading = false, dirty = true, lastTick = 0, watcher = null, seenOpen = 0, starting = new Set();
export const list = () => bots;
export const get = (id) => bots.find((b) => b.id === id) ?? null;
export const isStarting = (id) => starting.has(id);

const read = (p) => readTextFile(p).catch(() => null);
/** Writes a file whole; false when it changed meanwhile. */
async function put(path, text) {
  const old = await readTextFile(path).catch(() => null);
  if (old === text) return true;
  try { await writeTextFile(path, text, old); return true; } catch { return false; }
}
async function names(dir) { try { return await fs.readdir(dir); } catch { return []; } }

async function load() {
  const out = [];
  const you = await read(`${root()}/you.md`);
  const notes = (await names(`${root()}/projects`)).filter((n) => n.endsWith(".md"));
  for (const id of (await names(`${root()}/bots`)).sort()) {
    let cfg = null;
    try { cfg = JSON.parse((await read(`${dirOf(id)}/bot.json`)) ?? "null"); } catch {}
    if (!cfg?.name) continue;
    const items = [];
    for (const n of (await names(`${dirOf(id)}/work`)).filter((n) => n.endsWith(".md"))) {
      const item = parseWork(await read(`${dirOf(id)}/work/${n}`), `${dirOf(id)}/work/${n}`);
      if (item) items.push(item);
    }
    const history = (await names(`${dirOf(id)}/history`)).filter((n) => /^MEMORY-\d+\.md$/.test(n)).sort();
    out.push({ id, name: cfg.name, session: cfg.session, cfg, you, notes, items, history,
      soul: await read(`${dirOf(id)}/SOUL.md`), memory: await read(`${dirOf(id)}/MEMORY.md`),
      topics: (await names(`${dirOf(id)}/memory`)).filter((n) => n.endsWith(".md")) });
  }
  bots = out;
}

/** Reads now, for this copy alone. */
export async function reload() { await load(); loadedAt = Date.now(); }

/** A bot's live terminal, and whether its agent runs in it (a shell: it came back after a loss). */
export function terminalOf(id) {
  const k = terminals().find((x) => x.name === termName(id) && x.state === "live");
  return k ? { ...k, agentRuns: Boolean(k.program?.agent) } : null;
}

/** Everything a screen shows of one bot, checked against what runs now. */
export function view(id) {
  const b = get(id);
  if (!b) return null;
  const ts = terminals().filter((k) => k.state === "live"), term = terminalOf(id);
  const live = new Map();
  for (const k of ts) { live.set(k.address, k.status ?? "idle"); if (k.name) live.set(k.name, k.status ?? "idle"); }
  const botWorking = term?.status === "working";
  const items = sortWork(b.items.map((i) => ({ ...i, state: stateOf(i, live, botWorking) })));
  // Its sub-agents, at any depth.
  const under = new Set(term ? [term.address] : []), subs = [];
  for (let grew = true; grew;) {
    grew = false;
    for (const k of ts) if (k.parent && under.has(k.parent) && !under.has(k.address)) { under.add(k.address); subs.push(k); grew = true; }
  }
  const agents = subs.filter((k) => k.program?.agent);
  const loose = untracked(agents, items);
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
    return { id: b.id, name: b.name, status: v.status, needs: v.needs, working: v.working, note, tab: tabOf(b.id) };
  });
  if (JSON.stringify(sum) !== JSON.stringify(shared("herdr-bot.bots") ?? [])) setShared("herdr-bot.bots", sum);
}
const tabOf = (id) => { const a = terminalOf(id)?.address; return a ? panes().find((p) => p.terminal === a)?.tab ?? null : null; };

/** One read at most; any copy's timer may call it. */
export async function tick(owner, cx, force = false) {
  if (!force && Date.now() - lastTick < 1500) return;
  lastTick = Date.now();
  if (window()?.visible === false && !force) return;
  if (!watcher && bots.length) watch(owner, cx);
  if ((dirty || force || (shared("herdr-bot.stale") ?? 0) > loadedAt || Date.now() - loadedAt > 30000) && !loading) {
    loading = true; dirty = false;
    try { await load(); loadedAt = Date.now(); setShared("herdr-bot.rev", Date.now()); } finally { loading = false; }
  }
  if (loadedAt) publish();
}
function watch(owner, cx) {
  watcher = owner;
  cx.spawn(async () => {
    try { while (watcher === owner) { await watchFolder(root()); dirty = true; } } catch {}
    if (watcher === owner) watcher = null;
  });
}
export const release = (owner) => { if (watcher === owner) watcher = null; };
export const changed = () => { dirty = true; lastTick = 0; setShared("herdr-bot.stale", Date.now()); };

/** A bot another mod asked to show, once; null when there is none. */
export function takeOpen() {
  const want = shared("herdr-bot.open");
  if (!want?.id || want.at <= seenOpen || Date.now() - want.at > 5000) return null;
  seenOpen = want.at;
  return want.id;
}

/** Which bot the shown tab is, null when it is none. */
export function shownBot() {
  const tab = spaces().find((s) => s.active)?.tabs.find((t) => t.active)?.id;
  return tab ? bots.find((b) => tabOf(b.id) === tab)?.id ?? null : null;
}

// ---- Making and starting ------------------------------------------------------------------

export async function create({ name, purpose, projects }) {
  const shown = name.trim();
  let id = slug(shown) || "bot";
  const taken = new Set(await names(`${root()}/bots`));
  for (let n = 2; taken.has(id); n++) id = `${(slug(shown) || "bot").slice(0, 20)}-${n}`;
  const dir = dirOf(id);
  if ((await read(`${root()}/you.md`)) === null) await put(`${root()}/you.md`, "# What I want from every bot\n\n");
  await put(`${dir}/SOUL.md`, starterSoul({ name: shown, purpose, projects, limit: 3 }));
  await put(`${dir}/MEMORY.md`, "# Memory\n\nOne line per fact. Longer notes go in memory/<topic>.md.\n\n");
  await put(`${dir}/work/README.txt`, "One .md file per piece of work. The bot writes these; the Work panel shows them.\n");
  await put(`${root()}/projects/README.txt`, "One .md file per project: what bots learned about it. Outside the repositories on purpose.\n");
  await put(`${dir}/bot.json`, JSON.stringify({ name: shown, agent: "claude", session: crypto.randomUUID() }, null, 2) + "\n");
  changed();
  return id;
}

// Claude's settings for a bot alone: its own auto memory off (MEMORY.md is its memory), its files
// and the hc commands it works with allowed, and what leaves the machine asked first. A file, not
// an environment variable: sub-agents must keep their own memory.
const shells = (rule) => [`Bash(${rule})`, `PowerShell(${rule})`];
const settingsFor = (projects) => JSON.stringify({
  autoMemoryEnabled: false,
  permissions: {
    // Its projects, to check what its sub-agents did.
    additionalDirectories: projects,
    allow: ["Read(~/.herdr-bot/**)", "Edit(~/.herdr-bot/**)", ...["hc run --bg *", "hc read *", "hc ls*", "hc get *", "hc send *", "hc wait *", "git diff*", "git status*", "git log*", "git -C * diff*", "git -C * status*", "git -C * log*"].flatMap(shells)],
    ask: ["*git*push*", "*gh pr *", "*gh issue *", "*gh release *", "*glab *"].flatMap(shells),
  },
}, null, 2) + "\n";

/** Whether Claude has this conversation on disk: only then can it be resumed. */
async function hasSession(session) {
  const projects = `${home().replace(/\\/g, "/")}/.claude/projects`;
  for (const d of await names(projects)) if (await fs.exists(`${projects}/${d}/${session}.jsonl`).catch(() => false)) return true;
  return false;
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
}

/** Show a bot, starting its agent when it isn't running. `fresh`: a new conversation. */
export async function open(id, cx, fresh = false) {
  const term = terminalOf(id);
  if (term?.agentRuns && !fresh) { reveal(term.address, 10, cx); return; }
  if (starting.has(id)) return;
  starting.add(id);
  try {
    await load();
    const b = get(id);
    if (!b) throw new Error("This bot's folder is gone.");
    const dir = dirOf(id);
    if (fresh || !b.session) {
      b.session = crypto.randomUUID();
      if (!(await put(`${dir}/bot.json`, JSON.stringify({ ...b.cfg, session: b.session }, null, 2) + "\n"))) throw new Error("bot.json changed meanwhile. Try again.");
    }
    await put(`${dir}/AGENTS.md`, instructions({ root: root(), id, name: b.name, soul: b.soul, you: b.you, memory: b.memory }));
    await put(`${dir}/claude.json`, settingsFor(projectsOf(b.soul)));
    // Snapshot off: a resumed conversation would otherwise keep the instructions it was made with.
    const argv = ["claude", "--system-prompt-snapshot", "off", ...((await hasSession(b.session)) ? ["--resume", b.session] : ["--session-id", b.session]),
      "--append-system-prompt-file", `${dir}/AGENTS.md`, "--settings", `${dir}/claude.json`];
    if (term) { await hc(["kill", term.address]); await hc(["rm", term.address]).catch(() => {}); }
    const args = ["run", "--bg", "--keep", "--json", "--no-parent", "--name", termName(id), "--cwd", win() ? dir.replace(/\//g, "\\") : dir,
      "--label", `herdr.space=${SPACE}`, "--label", `herdr.tab=${SPACE}-${id}`, "--", ...argv];
    const r = await hc(args);
    if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().split("\n")[0]);
    const address = JSON.parse(r.stdout).address ?? JSON.parse(r.stdout).terminal?.address ?? JSON.parse(r.stdout).terminal;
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

/** What still runs for a bot: its sub-agents, and the ones its open work names (they outlive it). */
export function runningFor(id) {
  const v = view(id);
  if (!v) return [];
  const named = new Set(v.items.filter((i) => i.state !== "done" && i.state !== "canceled").flatMap((i) => i.workers));
  const all = new Map(v.agents.map((k) => [k.address, k]));
  for (const k of terminals()) if (k.state === "live" && (named.has(k.name) || named.has(k.address))) all.set(k.address, k);
  return [...all.values()].map((k) => k.name || k.address);
}

/** Takes a bot away: ends its terminal and moves its folder to ~/.herdr-bot/trash (never deleted).
 *  Its sub-agents keep running. Returns where the folder went. */
export async function remove(id) {
  if (!/^[a-z0-9-]+$/.test(id) || !get(id)) throw new Error("No such bot.");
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
    const to = `${root()}/trash/${id}-${Date.now()}`;
    await writeTextFile(`${root()}/trash/README.txt`, "Removed bots. Move a folder back to bots/ (without the number at its end) to have it again.\n", null).catch(() => {});
    // Windows lets go of the ended program's folder a moment later.
    let r = null;
    for (let i = 0; i < 10; i++) {
      r = win() ? await exec("cmd", ["/c", "move", dirOf(id).replace(/\//g, "\\"), to.replace(/\//g, "\\")]) : await exec("mv", [dirOf(id), to]);
      if (r.code === 0) break;
      await exec(...(win() ? ["ping", ["-n", "2", "127.0.0.1"]] : ["sleep", ["1"]])).catch(() => {});
    }
    if (r.code !== 0) throw new Error("Its folder is in use. Close what has it open and try again.");
    bots = bots.filter((b) => b.id !== id);
    publish();
    changed();
    return to;
  } finally { starting.delete(id); }
}

// ---- Memory ---------------------------------------------------------------------------------

/** Tidies MEMORY.md: an agent with no tools drafts, core.js checks, the old text is kept first. */
export async function tidy(id) {
  const path = `${dirOf(id)}/MEMORY.md`, before = await read(path);
  if (!before?.trim()) return { same: true };
  if (before.length > 24000) return { error: "MEMORY.md is too long to tidy. Shorten it by hand first." };
  const r = await exec("claude", ["-p", "--model", "sonnet", "--strict-mcp-config", "--output-format", "json", "--json-schema", TIDY_SCHEMA, "--tools", "", "--", tidyPrompt(before)], { cwd: dirOf(id), timeout: 180000 });
  let draft = null;
  try { const d = JSON.parse(r.stdout); draft = (Array.isArray(d) ? d[d.length - 1] : d).structured_output; } catch {}
  if (!draft) return { error: "Claude gave no usable draft." };
  const next = applyTidy(before, draft);
  if (!next.text) return next;
  await writeTextFile(`${dirOf(id)}/history/MEMORY-${Date.now()}.md`, before, null);
  try { await writeTextFile(path, next.text, before); } catch { return { error: "MEMORY.md changed meanwhile. Try again." }; }
  changed();
  return next;
}

/** Puts back MEMORY.md as it was before the last tidy (what is there now is kept too). */
export async function undoTidy(id) {
  const b = get(id), last = b?.history[b.history.length - 1];
  if (!last) return false;
  const path = `${dirOf(id)}/MEMORY.md`, now = await read(path), old = await read(`${dirOf(id)}/history/${last}`);
  if (old === null) return false;
  await writeTextFile(`${dirOf(id)}/history/undone-${Date.now()}.md`, now ?? "", null);
  try { await writeTextFile(path, old, now); } catch { return false; }
  await exec(...(win() ? ["cmd", ["/c", "del", `${dirOf(id)}/history/${last}`.replace(/\//g, "\\")]] : ["rm", [`${dirOf(id)}/history/${last}`]]));
  changed();
  return true;
}
