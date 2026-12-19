// The thread model shared by every threads-* mod.
// A thread is a Herdr tab: the piece of work, its lead agent (the first agent in it), the
// sub-agents that agent started with `hc run` (pane-less, found through `terminals()`' parent),
// its branch and where it runs. Read fresh on every render: Herdr's data is live.
import { svg, image, div } from "gpui-kit";
import { spaces, panes, agents, terminals, shared, setShared, home, machines } from "herdr";
import { STRAYS, placeAll } from "./strays.js";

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
/** Hidden from the lists: the × on a Done sub-agent (label in the terminal's own core, so every
 *  machine sees it) or the local threads.hiddenAgents map for the instant before the label lands. */
export const isHidden = (k) => Boolean(k?.labels?.["threads.hidden"]) || Boolean((shared("threads.hiddenAgents") ?? {})[k?.address]);
/** A finished turn stays Done until its conversation is opened: the terminal's raw status stays
 *  "done"; opening it records the turn in threads.doneSeen, then it reads as idle. */
const doneKey = (k) => k?.turn ?? k?.status_ms ?? 0;
export const agentDoneUnread = (k) => Boolean(k && k.status === "done" && (shared("threads.doneSeen") ?? {})[k.address] !== doneKey(k));
export function ackTerminalDone(address) {
  const k = terminals().find((x) => x.address === address);
  if (!k || k.status !== "done") return;
  const seen = { ...(shared("threads.doneSeen") ?? {}) };
  seen[k.address] = doneKey(k);
  setShared("threads.doneSeen", seen);
}
/** Native subagents reported by a harness adapter (label `herdr.subagent.<id>` = JSON doc, see
 *  herdr-subagents/docs/labels.md): parsed docs, ordered by start time. */
export function nativeSubagents(k) {
  const out = [];
  for (const [key, raw] of Object.entries(k?.labels ?? {})) {
    if (!key.startsWith("herdr.subagent.")) continue;
    try {
      const d = JSON.parse(raw);
      if (d && typeof d === "object") out.push({ key, ...d });
    } catch { /* an old or foreign value: ignore */ }
  }
  return out.sort((a, b) => (a.started ?? 0) - (b.started ?? 0));
}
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
  const w = [...(parts[0] ?? "")];
  if (!w.length) return clean[0].toUpperCase();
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

/** Where every terminal without a pane belongs (strays.js): the tab of its nearest ancestor with a
 *  pane, else, once that chain is confirmed broken, its home tab; else a stray. */
export function placement(ts = terminals(), ps = panes(), sp = spaces()) {
  const paneTab = new Map();
  for (const p of ps) if (p.terminal) paneTab.set(p.terminal, p.tab);
  const tabs = new Map();
  for (const s of sp) for (const tab of s.tabs ?? []) tabs.set(tab.id, `${s.name} / ${tab.name}`);
  const down = new Set(machines().filter((m) => m.layout && m.layout !== "ready").map((m) => m.name));
  return placeAll({
    terms: ts.map((k) => ({ address: k.address, parent: k.parent ?? null, labels: k.labels ?? {}, agent: Boolean(k.program?.agent), state: k.state, finished_ms: k.finished_ms ?? null })),
    paneTab, tabs, gone: shared(STRAYS.gone) ?? {}, down,
  });
}

/** The agents that lost their tab (threads-strays lists them), newest loss first, with their terminals. */
export function strays(ts = terminals()) {
  const term = new Map(ts.map((k) => [k.address, k]));
  return placement(ts).strays.map((s) => ({ ...s, k: term.get(s.address) })).filter((s) => s.k);
}

/** Every tab as a thread, in space then tab order. `showHidden` keeps the ×ed ones in. */
export function threads(showHidden = false) {
  const sp = spaces(), ps = panes(), tsAll = terminals(), allAg = agents();
  const hiddenAddr = new Set(tsAll.filter(isHidden).map((k) => k.address));
  for (const a of allAg) if ((shared("threads.hiddenAgents") ?? {})[a.address]) hiddenAddr.add(a.address);
  const ts = showHidden ? tsAll : tsAll.filter((k) => !hiddenAddr.has(k.address));
  const ag = showHidden ? allAg : allAg.filter((a) => !hiddenAddr.has(a.address));
  const term = new Map(ts.map((k) => [k.address, k]));
  // Sub-agents and terminals started under the tab's agents (live ones: the Agents tab finds the
  // ended ones with hc ls --all), and those whose parent ended, back in their home tab (orphan).
  const where = placement(ts, ps, sp).subs;
  const subsByTab = new Map();
  for (const k of ts) {
    const at = k.state === "live" ? where.get(k.address) : null;
    if (!at) continue;
    if (!subsByTab.has(at.tab)) subsByTab.set(at.tab, []);
    subsByTab.get(at.tab).push({
      address: k.address, parent: k.parent, name: k.name || k.template || null, hidden: Boolean(isHidden(k)),
      status: kidStatus(k.status), raw: k.status, turn: k.turn ?? k.reported ?? 0, program: k.program, agent: Boolean(k.program?.agent), cwd: k.cwd ?? null, paneless: true,
      title: k.report?.title ?? null, argv: k.argv ?? null, orphan: at.orphan, missing: at.missing,
    });
  }
  const out = [];
  for (const s of sp) {
    for (const tab of s.tabs ?? []) {
      const tabPanes = ps.filter((p) => p.tab === tab.id);
      const tabAgents = ag.filter((a) => a.tab === tab.id);
      const lead = tabAgents.find((a) => !term.get(a.address)?.parent || !tabAgents.some((b) => b.address === term.get(a.address)?.parent)) ?? tabAgents[0] ?? null;
      const leadRaw = lead ? term.get(lead.address) ?? null : null;
      const first = tabPanes.find((p) => p.terminal) ?? tabPanes[0] ?? null;
      const program = lead?.program ?? first?.program ?? null;
      const title = tab.named ? tab.name : lead ? agentTitle(lead) : first?.mod ? tab.name : plainTitle(first, program, tab);
      const subs = subsByTab.get(tab.id) ?? [];
      const branch = tabPanes.find((p) => p.branch)?.branch ?? null;
      out.push({
        id: tab.id, tab, space: s, title,
        status: tab.status !== "working" && tab.status !== "blocked" && leadRaw?.status === "done" ? (agentDoneUnread(leadRaw) ? "done" : "idle") : tab.status, changed_at: tab.changed_at, working_since: tab.working_since,
        settled: tab.settled, pinned: tabAgents.some((a) => a.pinned),
        active: s.active && tab.active, lead, agents: tabAgents, program, branch,
        cwd: first?.cwd ?? s.folder ?? null, panes: tabPanes, subs,
        runningSubs: subs.filter((k) => k.agent && k.status === "working").length,
      });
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
export function agentTree(th, ended = [], showHidden = false) {
  if (!th) return [];
  const ts = showHidden ? terminals() : terminals().filter((k) => !isHidden(k));
  const term = new Map(ts.map((k) => [k.address, k]));
  const subRows = th.subs.map((n) => ({ ...n, hidden: Boolean(n.hidden || isHidden(n)) }));
  const endRows = ended.map((n) => ({ ...n, hidden: Boolean(n.hidden || isHidden(n)) }));
  const nodes = [
    ...th.agents.map((a) => { const tk = term.get(a.address) ?? null; return { address: a.address, parent: tk?.parent ?? null, name: tk?.name || null, status: a.status, rawStatus: tk?.status ?? null, doneUnread: agentDoneUnread(tk), program: a.program, agent: true, paneless: false, pane: a.pane, title: agentTitle(a), focused: a.focused }; }),
    ...subRows.filter((n) => showHidden || !n.hidden),
    ...endRows.filter((n) => showHidden || !n.hidden),
  ];
  // Native subagents (Hermes delegate_task, Claude task, …), read from the owner terminal's
  // labels: read-only rows hung under the terminal/agent that reported them. Only this thread's
  // terminals: labels belong to their own tab, not to every Agents panel.
  const inThread = new Set([...th.agents.map((a) => a.address), ...th.subs.map((s) => s.address), ...th.panes.map((p) => p.terminal).filter(Boolean)]);
  const hsByOwner = new Map();
  for (const k of ts) {
    if (!inThread.has(k.address)) continue;
    for (const d of nativeSubagents(k)) {
      const id = String(d.id ?? "").trim();
      if (!id) continue;
      const ownerKey = `${k.address}\u0000${id}`;
      const address = `hs/${k.address}/${id}`;
      hsByOwner.set(ownerKey, address);
      const node = {
        address, parent: k.address, name: d.goal || d.role || id, title: null,
        status: d.status === "done" ? "done" : d.status === "failed" ? "failed" : d.status === "interrupted" ? "interrupted" : "working",
        program: { name: d.harness || "native", agent: true }, agent: true, paneless: true, pane: null,
        native: true, nativeId: id, nativeHarness: d.harness || "native", nativeRole: d.role || "",
        nativeGoal: d.goal || "", nativeSummary: d.summary || "", nativeParent: d.parent_id || "",
        nativeModel: d.model || "", nativeEffort: d.effort || "",
        nativeOwner: k.address, nativeStarted: d.started ?? null, nativeDuration: d.duration_ms ?? null,
        hidden: Boolean(isHidden({ address }) || (shared("threads.hiddenAgents") ?? {})[address]),
      };
      nodes.push(node);
    }
  }
  for (const n of nodes) {
    if (!n.native || !n.nativeParent) continue;
    const p = hsByOwner.get(`${n.nativeOwner}\u0000${n.nativeParent}`);
    if (p) n.parent = p;
  }
  const known = new Set(nodes.map((n) => n.address));
  const kids = new Map();
  const tops = [];
  for (const n of nodes) {
    // Nearest listed ancestor (a plain shell between them doesn't count).
    let p = n.parent; const seen = new Set();
    while (p && !known.has(p) && !seen.has(p)) { seen.add(p); p = term.get(p)?.parent; }
    // One whose parent ended (back in its home tab) hangs on the tab's main agent.
    if (!(p && known.has(p)) && n.missing && th.lead && th.lead.address !== n.address) p = th.lead.address;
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
