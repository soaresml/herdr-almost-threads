// The thread model shared by every threads-* mod.
// A thread is a Herdr tab: the piece of work, its lead agent (the first agent in it), the
// sub-agents that agent started with `hc run` (pane-less, found through `terminals()`' parent),
// its branch and where it runs. Read fresh on every render: Herdr's data is live.
import { svg, image, div } from "gpui-kit";
import { spaces, panes, agents, terminals, shared, home, machines } from "herdr";

// Machines. Every space lives on one: this computer (null) or another from `hc machine ls`.
// Lists keep them apart, as Herdr's own sidebar does: never one machine's spaces among another's.
/** The machine a space is on: its name, null for this computer. */
export const machineOf = (space) => space?.machine ?? null;
/** The machines to show apart, this computer first, then the others by name; [] while there is
 *  only this one (no other machine has spaces or a layout on this connection). */
export function machineList(list = spaces()) {
  const others = [...new Set([...list.map(machineOf), ...machines().map((m) => m.name)].filter(Boolean))].sort();
  return others.length ? [null, ...others] : [];
}
export const machineName = (m) => m ?? "This computer";
/** "ready", "loading" or "unavailable" (asleep, offline, needs a login). */
export const machineState = (m) => (m ? machines().find((k) => k.name === m)?.layout ?? "ready" : "ready");

// Icons: threads-sidebar's icons/ folder. A mod also shared on its own (threads-files,
// threads-new) carries a copy and reads its own (iconsFrom), so it works without the layout.
let iconMod = "threads-sidebar";
export const iconsFrom = (mod) => { iconMod = mod; };
export const ICON = (name) => `mods/${iconMod}/icons/${name}.svg`;
export const icon = (name, size, color) => {
  const el = svg(ICON(name)).size(size).flex_none();
  return color ? el.text_color(color) : el;
};

/** A program's icon from Herdr's program table (claude, codex, shell...), or null. */
export function programIcon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

export const URGENCY = { blocked: 3, done: 2, working: 1, idle: 0 };
export const isDark = (c) => { const m = /^#(..)(..)(..)/i.exec(c ?? ""); return !m || parseInt(m[1], 16) + parseInt(m[2], 16) + parseInt(m[3], 16) < 384; };

// Project badge: two letters, the way the eye reads a project name at a glance.
// "harbor-api" -> HA, "harbor" -> HR, "fieldnotes" -> FS.
export function monogram(name) {
  const clean = (name ?? "").replace(/^[~.]+/, "").trim();
  if (!clean) return "~";
  const parts = clean.split(/[\s\-_.\/\\]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  const w = [...parts[0]];
  return (w.length > 1 ? w[0] + w[w.length - 1] : w[0]).toUpperCase();
}

// One strong color per hue; the same space keeps its color (huntaway's space.colors when set).
const MARK = { ansi6: "#4fc6c0", ansi3: "#f0a35a", ansi4: "#6ea0f5", ansi5: "#b391f2", ansi2: "#5fd08a", ansi1: "#ef7aa6" };
const ORDER = Object.keys(MARK);
export function spaceColor(space) {
  const stored = (shared("space.colors") ?? {})[space?.id];
  if (stored) return stored.startsWith("#") ? stored : MARK[stored] ?? MARK.ansi6;
  let h = 0;
  for (const ch of space?.name ?? "") h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return MARK[ORDER[h % ORDER.length]];
}

export function badge(space, size = 16) {
  const c = spaceColor(space);
  return div().flex_none().h(size).min_w(size + 4).px(3).rounded(4).bg(c + "24").flex().items_center().justify_center()
    .text_size(size * 0.56).font_bold().text_color(c).child(monogram(space?.name));
}

const cleanTitle = (s) => (s ?? "").replace(/^[^\p{L}\p{N}~/]+/u, "").trim();
const isPath = (s) => /^[~/]|^[A-Za-z]:[\\/]/.test(s);
/** What an agent is working on: its terminal title (Claude Code sets it to the task), else its program. */
export function agentTitle(a) {
  const t = cleanTitle(a?.title);
  return t && !isPath(t) && t.toLowerCase() !== a?.program?.key ? t : a?.program?.name || "Agent";
}

/** A pane-less sub-agent's status: error counts as blocked; its done is the parent's news. */
const kidStatus = (s) => (s === "error" ? "blocked" : s === "done" ? "idle" : URGENCY[s] !== undefined ? s : "idle");

export function folderLabel(cwd) {
  if (!cwd) return "";
  const h = home().replace(/\\/g, "/"), c = cwd.replace(/\\/g, "/");
  return c === h ? "~" : c.toLowerCase().startsWith(h.toLowerCase() + "/") ? "~" + c.slice(h.length) : c;
}

const baseName = (p) => (p ?? "").replace(/[\\/]+$/, "").split(/[\\/]/).pop();
// A tab without an agent: a shell is named after its folder (its title is a prompt or a path);
// another program by what it shows, else its name.
function plainTitle(first, program, tab) {
  const t = cleanTitle(first?.title);
  if (program?.shell) return baseName(first?.cwd) || program.name || `Tab ${tab.index}`;
  return t && !isPath(t) ? t : program?.name || `Tab ${tab.index}`;
}

/** Every tab as a thread, in space then tab order. */
export function threads() {
  const sp = spaces(), ps = panes(), ag = agents(), ts = terminals();
  const term = new Map(ts.map((k) => [k.address, k]));
  const paneTab = new Map();
  for (const p of ps) if (p.terminal) paneTab.set(p.terminal, p.tab);
  // The tab a terminal belongs to: its own pane's, else its nearest ancestor's.
  const tabOf = (addr) => {
    const seen = new Set();
    for (let a = addr; a && !seen.has(a); a = term.get(a)?.parent) {
      if (paneTab.has(a)) return paneTab.get(a);
      seen.add(a);
    }
    return null;
  };
  // Sub-agents and terminals started under the tab's agents (live ones: terminals() has no others;
  // the Agents tab finds the ended ones with hc ls --all).
  const subsByTab = new Map();
  for (const k of ts) {
    if (paneTab.has(k.address) || !k.parent || k.state !== "live") continue;
    const tab = tabOf(k.parent);
    if (!tab) continue;
    if (!subsByTab.has(tab)) subsByTab.set(tab, []);
    subsByTab.get(tab).push({
      address: k.address, parent: k.parent, name: k.name || k.template || null,
      status: kidStatus(k.status), program: k.program, agent: Boolean(k.program?.agent), cwd: k.cwd ?? null, paneless: true,
      title: k.report?.title ?? null, argv: k.argv ?? null,
    });
  }
  const out = [];
  for (const s of sp) {
    for (const tab of s.tabs ?? []) {
      const tabPanes = ps.filter((p) => p.tab === tab.id);
      const tabAgents = ag.filter((a) => a.tab === tab.id);
      const lead = tabAgents.find((a) => !term.get(a.address)?.parent || !tabAgents.some((b) => b.address === term.get(a.address)?.parent)) ?? tabAgents[0] ?? null;
      const first = tabPanes.find((p) => p.terminal) ?? tabPanes[0] ?? null;
      const program = lead?.program ?? first?.program ?? null;
      const title = tab.named ? tab.name : lead ? agentTitle(lead) : first?.mod ? tab.name : plainTitle(first, program, tab);
      const subs = subsByTab.get(tab.id) ?? [];
      const branch = tabPanes.find((p) => p.branch)?.branch ?? null;
      out.push({
        id: tab.id, tab, space: s, title,
        status: tab.status, changed_at: tab.changed_at, working_since: tab.working_since,
        settled: tab.settled, pinned: tabAgents.some((a) => a.pinned),
        active: s.active && tab.active, lead, agents: tabAgents, program, branch,
        cwd: first?.cwd ?? s.folder ?? null, panes: tabPanes, subs,
        runningSubs: subs.filter((k) => k.agent && k.status === "working").length,
        away: [], from: null,
      });
    }
  }
  // Agents started from another tab (a sub-agent given its own pane, often in a worktree's
  // space): the tab that started them lists them as `away` (each with its tab, and with what it
  // started), and their own tab says `from`: who started it, and in which tab.
  const byTab = new Map(out.map((th) => [th.id, th]));
  const under = (k, top) => {
    const seen = new Set();
    for (let x = k.parent; x && !seen.has(x); x = term.get(x)?.parent) { if (x === top) return true; seen.add(x); }
    return false;
  };
  for (const th of out) {
    for (const a of th.agents) {
      const p = term.get(a.address)?.parent;
      const home = p ? byTab.get(tabOf(p)) : null;
      if (!home || home === th) continue;
      const pa = ag.find((x) => x.address === p), ps = home.subs.find((x) => x.address === p);
      if (!th.from) th.from = { address: p, thread: home, name: term.get(p)?.name || (pa ? agentTitle(pa) : ps?.name) || p, status: pa?.status ?? ps?.status ?? "idle", program: pa?.program ?? term.get(p)?.program ?? null };
      const mine = [{ address: a.address, parent: p, name: term.get(a.address)?.name || null, status: a.status, program: a.program, agent: true, paneless: false, pane: a.pane, title: agentTitle(a), away: th },
        ...th.subs.filter((k) => under(k, a.address))];
      home.away.push(...mine);
      home.runningSubs += mine.filter((k) => k.agent && k.status === "working").length;
    }
  }
  return out;
}

/** The thread the window shows. */
export function currentThread(list = threads()) {
  return list.find((t) => t.active) ?? null;
}

/** Sub-agent tree under a thread: its agents with panes first, each followed by what it started.
 *  `ended`: more nodes (ones that ended, from hc ls --all), placed under their parents too. */
/** A tab's sub-agents: those under its agents, and those they started in other tabs. */
export const subAgents = (th) => (th ? [...th.subs, ...th.away].filter((k) => k.agent) : []);

export function agentTree(th, ended = []) {
  if (!th) return [];
  const ts = terminals();
  const term = new Map(ts.map((k) => [k.address, k]));
  const nodes = [
    ...th.agents.map((a) => ({ address: a.address, parent: term.get(a.address)?.parent ?? null, name: term.get(a.address)?.name || null, status: a.status, program: a.program, agent: true, paneless: false, pane: a.pane, title: agentTitle(a), focused: a.focused })),
    ...th.subs,
    ...(th.away ?? []),
    ...ended,
  ];
  const known = new Set(nodes.map((n) => n.address));
  const kids = new Map();
  const tops = [];
  for (const n of nodes) {
    // Nearest listed ancestor (a plain shell between them doesn't count).
    let p = n.parent; const seen = new Set();
    while (p && !known.has(p) && !seen.has(p)) { seen.add(p); p = term.get(p)?.parent; }
    if (p && known.has(p) && p !== n.address) { if (!kids.has(p)) kids.set(p, []); kids.get(p).push(n); } else tops.push(n);
  }
  const rows = [];
  const walk = (n, depth, seen) => {
    if (seen.has(n.address)) return;
    seen.add(n.address);
    rows.push({ ...n, depth, children: (kids.get(n.address) ?? []).length });
    for (const k of kids.get(n.address) ?? []) walk(k, depth + 1, seen);
  };
  const seen = new Set();
  for (const n of tops) walk(n, 0, seen);
  return rows;
}

export function ago(ms) {
  if (!ms) return "";
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

export function elapsed(ms) {
  if (!ms) return "";
  const s = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

/** Show a thread: its space, then its tab. */
export function openThread(th, run) {
  if (!th) return;
  if (!th.space.active) run("space.select", { id: th.space.id });
  run("tab.select", { id: th.id });
}

// Window actions live in actions.js (link.js uses them without a view).
export { find, watch, unwatch } from "./actions.js";
