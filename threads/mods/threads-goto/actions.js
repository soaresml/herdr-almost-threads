// What the threads mods do to the window: jump to an agent, watch one in the side panel, open a
// file in the Files tab, put text in an agent's prompt. Only "herdr" imports (and strays.js, which
// has none), so a link handler (link.js, which runs without a view) can use it too. Synced into
// each mod by install.ps1.
import { spaces, panes, terminals, agents, machines, layout, layoutOptions, run, shared, setShared, exec, window, notify, openOverlay } from "herdr";
import { STRAYS } from "./strays.js";

export function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

export const isWindows = () => window()?.platform === "windows";

// Some of these mods are also shared on their own (threads-files, threads-new), for any layout.
// There the side panel and the peek bar don't exist: a file opens in the layout's Files block,
// else in Files over the window, and a peek is Herdr's own.

/** Whether the threads layout shows: its side panel's tab bar (threads-panel) is in the layout,
 *  shown or not. Node ids can't tell: Herdr's own layout has a "panel" and "panel-body" too. */
export const inThreads = () => hasMod(layout(), "threads-panel");
const hasMod = (node, name) => node?.content?.mod === name || (node?.children ?? []).some((c) => hasMod(c, name));

/** Whether a mod shows in this layout: a block of it that isn't hidden, or a stack's shown child. */
function modShown(node, name) {
  if (!node || node.hidden) return false;
  if (node.content?.mod === name) return true;
  const kids = node.type === "stack" && node.active ? (node.children ?? []).filter((c) => c.id === node.active) : node.children ?? [];
  return kids.some((c) => modShown(c, name));
}

// Files over the window says it is open by stamping shared "threads.files.floating" every 250 ms.
const FLOATING_STALE_MS = 2000;

/** Outside threads: Files where the layout shows it, else Files over the window (once). */
export function showFiles() {
  if (modShown(layout(), "threads-files")) return;
  if (Date.now() - (shared("threads.files.floating") ?? 0) < FLOATING_STALE_MS) return;
  setShared("threads.files.floating", Date.now());
  openOverlay({ mod: "threads-files", kind: "dialog", width: 0.86, height: 0.84 });
}

/** True after the person closed the side panel themselves: a click on a bot must not reopen it. */
export const panelClosedByUser = () => shared("threads.panel.hiddenByUser") === true;

/** Close the side panel because the person asked; a bot click keeps it closed until they open it. */
export function closePanel() {
  setShared("threads.panel.hiddenByUser", true);
  run("layout.hide", { id: "panel" });
}

/** Show one of the side panel's tabs (threads only). The person asked for it: forget the closed flag. */
export function showPanel(child) {
  if (!inThreads()) return;
  if (panelClosedByUser()) setShared("threads.panel.hiddenByUser", false);
  run("layout.select", { stack: "panel-body", child });
  run("layout.show", { id: "panel" });
}

/** Whether the side panel is open on that tab now. */
export function panelShows(child) {
  const panel = find(layout(), "panel"), body = find(layout(), "panel-body");
  return Boolean(panel && !panel.hidden && body?.active === child);
}

/** A button for a side-panel tab: the first click shows it, a second (while it shows) closes the
 *  panel. Every such button and key works this way. */
export function togglePanel(child) {
  if (panelShows(child)) closePanel();
  else showPanel(child);
}

/** Show a terminal in the panel's watch slot: add or retarget the "watch" column, then select it. */
export function watch(address) {
  const next = JSON.parse(JSON.stringify(layout()));
  const body = find(next, "panel-body");
  if (!body) return;
  // A bar with its actions (threads-panel, part "watch") over the live terminal.
  const slot = {
    id: "watch", type: "column",
    children: [
      { id: "watch-bar", type: "block", size: { px: 38 }, content: { mod: "threads-panel", props: { part: "watch", terminal: address } } },
      { id: "watch-term", type: "block", content: { terminal: address } },
    ],
  };
  const at = (body.children ?? []).findIndex((c) => c.id === "watch");
  if (at === -1) body.children.push(slot); else body.children[at] = slot;
  body.active = "watch";
  const panel = find(next, "panel");
  if (panel) panel.hidden = false;
  if (panelClosedByUser()) setShared("threads.panel.hiddenByUser", false);
  run("layout.set", { layout: next });
  const open = (shared("threads.watch") ?? []).filter((a) => a !== address);
  setShared("threads.watch", [...open, address]);
  setShared("threads.watching", address);
}

/** Takes a terminal out of the panel. When it is the one shown, the panel goes to the next watched
 *  one that still runs, else back to Agents: never left on an empty or ended slot. */
export function unwatch(address) {
  const open = (shared("threads.watch") ?? []).filter((a) => a !== address);
  setShared("threads.watch", open);
  // The slot itself says what shows (shared "threads.watching" can lag behind it).
  const shown = find(layout(), "watch-term")?.content?.terminal ?? null;
  if (shown !== address && shared("threads.watching") !== address) return;
  const live = new Set(terminals().map((k) => k.address));
  const still = open.filter((a) => live.has(a));
  if (still.length) { watch(still[still.length - 1]); return; }
  const next = JSON.parse(JSON.stringify(layout()));
  const body = find(next, "panel-body");
  if (!body) return;
  body.children = (body.children ?? []).filter((c) => c.id !== "watch");
  body.active = "agents";
  run("layout.set", { layout: next });
  setShared("threads.watching", null);
}

// Looking at an agent or terminal: one rule in every mod (RECIPE, "Looking at an agent").
//   It has a pane: go to its tab and focus the pane.
//   It has none (a sub-agent, a background terminal): peek at it over its tab, Herdr's own way
//   (Ctrl+click on an address does the same; Esc closes; the peek's Keep gives it a tab).
//   Kept in view on purpose: the side panel (watch) or a pane (terminal.keep), from buttons.

/** Shows a tab: its space first when another one shows. */
function showTab(tab) {
  const space = spaces().find((s) => s.tabs.some((t) => t.id === tab));
  if (space && !space.active) run("space.select", { id: space.id });
  run("tab.select", { id: tab });
}

/** Look at a terminal (see above): "pane", "peek", or null when it has ended. */
export function jumpTo(address) {
  const pane = panes().find((p) => p.terminal === address);
  if (pane) {
    showTab(pane.tab);
    run("pane.focus", { pane: pane.pane });
    followChat(pane.tab, address);
    return "pane";
  }
  const term = new Map(terminals().map((k) => [k.address, k]));
  if (term.get(address)?.state !== "live") {
    notify({ title: "Not running", body: `${address} has ended.`, level: "info", timeout: 2500 });
    return null;
  }
  // Over the tab it belongs to: the nearest ancestor with a pane, else (its parent ended) its home.
  const seen = new Set();
  let shown = false;
  for (let a = term.get(address)?.parent; a && !seen.has(a); a = term.get(a)?.parent) {
    seen.add(a);
    const p = panes().find((x) => x.terminal === a);
    if (p) { showTab(p.tab); shown = true; break; }
  }
  const home = term.get(address)?.labels?.[STRAYS.label];
  if (!shown && home && spaces().some((s) => s.tabs.some((t) => t.id === home))) showTab(home);
  peek(address);
  return "peek";
}

/** A quick look at a terminal, floating over the tab: Herdr's peek, but with this layout's bar
 *  (threads-peek: Keep as a pane in this tab, Open in the side panel, ×) in place of Herdr's.
 *  One at a time (the key); a click beside it or × closes it, and so does its terminal ending. */
export function peek(address) {
  if (!inThreads()) { run("terminal.peek", { terminal: address }); return; }
  openOverlay({
    kind: "dialog", width: 0.72, height: 0.72,
    layout: { type: "column", children: [
      { type: "block", size: { px: 36 }, content: { mod: "threads-peek", props: { terminal: address } } },
      { type: "block", content: { terminal: address } },
    ] },
  });
}

/** Keep one in view beside the tab: the side panel's watch tab. */
export const openInPanel = (address) => watch(address);
/** Keep one in view as a pane of the tab it is shown in. */
export const openAsPane = (address) => { run("terminal.keep", { terminal: address, place: "right" }); unwatch(address); };

/** Open a file in the side panel's Files tab (its preview), at a line (1-based) when given. */
export function openFile(path, line = null, on = null, from = null) {
  setShared("threads.file", { path, line: line ?? null, on: on ?? null, from: from ?? null, at: Date.now() });
  const recent = (shared("threads.file.recent") ?? []).filter((f) => !(f.path === path && (f.on ?? null) === (on ?? null)));
  setShared("threads.file.recent", [{ path, on: on ?? null, line: line ?? null }, ...recent].slice(0, 12));
  if (inThreads()) showPanel("files"); else showFiles();
}

// ---- The Files tab over the whole work area ------------------------------------------
// Expanded: the thread's terminals (`main`) hidden, still running, and the side panel, on its
// Files tab, taking their room (its 960 px max lifted meanwhile); the header and the thread list
// stay. One layout.set each way, so it changes in one frame. Shared "threads.files.expanded" =
// { tab, px, max, at }: the thread it was expanded in, the panel's width and max to go back to.
// threads-header (always loaded) collapses it when the thread, the panel or its tab changes, so
// the terminals never stay hidden behind something else.

const activeTab = () => spaces().find((s) => s.active)?.tabs.find((t) => t.active)?.id ?? null;

export const filesExpanded = () => Boolean(shared("threads.files.expanded"));

/** Changes a copy of the layout and shows it: `edit(main, panel, body)`. */
function relayout(edit) {
  const next = JSON.parse(JSON.stringify(layout()));
  // The tab's area is the "view" stack (terminals or a conversation), or "main" in an older layout.
  const main = find(next, "view") ?? find(next, "main"), panel = find(next, "panel"), body = find(next, "panel-body");
  if (!main || !panel) return;
  edit(main, panel, body);
  run("layout.set", { layout: next });
}

export function expandFiles() {
  if (filesExpanded()) return;
  const panel = find(layout(), "panel");
  if (!panel) return;
  setShared("threads.files.expanded", { tab: activeTab(), px: panel.size?.px ?? 420, max: panel.max ?? 960, at: Date.now() });
  relayout((main, panel, body) => {
    main.hidden = true;
    panel.hidden = false; panel.size = { weight: 1 }; delete panel.max;
    if (body) body.active = "files";
  });
}

export function collapseFiles() {
  const st = shared("threads.files.expanded");
  setShared("threads.files.expanded", null);
  relayout((main, panel) => { main.hidden = false; panel.size = { px: st?.px ?? 420 }; panel.max = st?.max ?? 960; });
}

export function toggleFiles() { if (filesExpanded()) collapseFiles(); else expandFiles(); }

// A terminal hc just started is not in terminals() for a moment, and the dialog that started it
// closes at once: it asks for a peek here (shared "threads.peek.soon"), and threads-header's
// timer peeks once the terminal shows up (given up after 5 s).
const PEEK_WAIT_MS = 5000;

/** Peek at a terminal as soon as Herdr lists it. */
export function peekSoon(address) {
  setShared("threads.peek.soon", { address, at: Date.now() });
}

/** From threads-header, every 300 ms: the peek peekSoon asked for, once it can. */
export function flushPeek() {
  const want = shared("threads.peek.soon");
  if (!want?.address) return;
  if (Date.now() - (want.at ?? 0) > PEEK_WAIT_MS) { setShared("threads.peek.soon", null); return; }
  const k = terminals().find((x) => x.address === want.address && x.state === "live");
  if (!k) return;
  setShared("threads.peek.soon", null);
  peek(want.address);
}

/** From threads-header, every 300 ms: undo an expansion that no longer fits what shows. */
export function guardFiles() {
  const st = shared("threads.files.expanded"), l = layout();
  const main = find(l, "view") ?? find(l, "main"), panel = find(l, "panel"), body = find(l, "panel-body");
  if (!main || !panel) return;
  if (st) {
    // The layout catches up with expandFiles' commands a moment later.
    if (Date.now() - st.at < 1000) return;
    if (panel.hidden || body?.active !== "files" || activeTab() !== st.tab) collapseFiles();
  } else if (main.hidden || panel.size?.weight) {
    // Left expanded without its state (a restart): put the terminals back.
    collapseFiles();
  }
}

/** Open a file in VS Code at a line. */
export function openInEditor(path, line = null, on = null) {
  const target = line ? `${path}:${line}` : path;
  if (isWindows() && !on) exec("cmd", ["/c", "code", "-g", target]);
  else exec("code", ["-g", target], { on });
}

/** Open a URL with the system's browser. */
export function openUrl(url) {
  if (isWindows()) exec("cmd", ["/c", "start", "", url.replace(/&/g, "^&")]);
  else exec(window()?.platform === "macos" ? "open" : "xdg-open", [url]);
}

/**
 * Put text where an agent is typing, without pressing Enter: through the clipboard and
 * terminal.paste (mods can't type into a terminal). The clipboard comes back after.
 * `terminal`: the agent to type into; it gets the keyboard. Needs a click callback's cx.
 */
export function insertText(text, terminal, cx) {
  const pane = panes().find((p) => p.terminal === terminal);
  if (pane) {
    const space = spaces().find((s) => s.tabs.some((t) => t.id === pane.tab));
    if (space && !space.active) run("space.select", { id: space.id });
    run("tab.select", { id: pane.tab });
    run("pane.focus", { pane: pane.pane });
  } else if (terminal) run("pane.focus", { terminal });
  const before = cx.read_from_clipboard();
  cx.write_to_clipboard(text);
  run("terminal.paste");
  if (before !== undefined && before !== null) cx.timer.after(600, (cx) => { if (cx.read_from_clipboard() === text) cx.write_to_clipboard(before); });
}

/** A path as an agent reads it: relative to its folder when inside, quoted when it has spaces. */
export function mentionText(path, cwd, line = null, endLine = null) {
  const norm = (p) => (p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
  const p = norm(path), c = norm(cwd);
  let shown = c && p.toLowerCase().startsWith(c.toLowerCase() + "/") ? p.slice(c.length + 1) : path;
  if (isWindows() && shown === path) shown = path.replace(/\//g, "\\");
  const suffix = line ? (endLine && endLine !== line ? `:${line}-${endLine}` : `:${line}`) : "";
  const text = shown + suffix;
  return /\s/.test(text) ? `"${text}"` : text;
}

// A tab remembers one Claude terminal. Switching back focuses the same pane.
const CHAT = "threads.chat";
let viewAsked = { child: null, at: 0 };

export const chatOf = (tab) => (tab ? (shared(CHAT) ?? {})[tab] ?? null : null);

// A capability belongs to a particular view and connection. Never silently
// choose another view just because it can handle this terminal.
const timeline = { child: "timeline", name: "Timeline", local: ["claude-code"], remote: ["claude-code"] };
const agentChat = { child: "chat", name: "Agent Chat", local: ["claude-code"], remote: [] };
export function conversationView() {
  return layoutOptions()?.conversation_view === "chat" ? agentChat : timeline;
}

// Use qualified space, tab and pane IDs even if two machines share a local suffix.
function chatRoute(tab) {
  const space = spaces().find(s => s.active && s.tabs.some(t => t.active && t.id === tab));
  if (!space || !tab) return null;
  const machine = space.machine ?? null;
  if (machine !== null && (typeof machine !== "string" || !/^\w[\w.-]*$/.test(machine))) return null;
  const available = conversationView()[machine ? "remote" : "local"];
  if (!available.length) return null;
  const prefix = machine ? machine + "/" : "";
  const owns = id => typeof id === "string" && id.startsWith(prefix) && id.length > prefix.length && !id.slice(prefix.length).includes("/");
  const addressOnMachine = id => owns(id) && /^t[\w-]+$/.test(id.slice(prefix.length));
  if (!owns(space.id) || !owns(tab)) return null;
  if (machine && !machines().some(m => m.name === machine && m.layout === "ready")) {
    return { choices: [], waiting: addressOnMachine };
  }

  const terms = new Map(terminals().filter(k => addressOnMachine(k.address)).map(k => [k.address, k]));
  const claude = app => !app || app === "claude-code";
  const live = k => k?.state === "live" && (k.machine == null || k.machine === machine) &&
    claude(k.report?.app) && claude(k.status?.app) && claude(k.app) &&
    (!k.foreground?.name || /(^|[\\/])(claude|node)(\.exe)?$/i.test(k.foreground.name));
  const all = agents(), ps = panes();
  const choices = [];
  for (const a of all) {
    if (a.tab !== tab || a.space !== space.id || !live(terms.get(a.address))) continue;
    const app = a.app || (a.program?.key === "claude" ? "claude-code" : null);
    if (!available.includes(app)) continue;
    const p = ps.find(x => x.terminal === a.address);
    // With no pane yet, the agent's explicit space and tab still establish ownership.
    if (p && (p.tab !== tab || !owns(p.pane) || !claude(p.app))) continue;
    if (a.pane && a.pane !== p?.pane) continue;
    choices.push({ ...a, pane: p?.pane, focused: a.focused || p?.focused });
  }
  // Do not silently redirect a focused unsupported agent to a sibling Claude.
  const focused = all.find(a => a.tab === tab && a.space === space.id &&
    (a.focused || ps.some(p => p.tab === tab && p.focused && p.terminal === a.address)));
  if (choices.length && focused && !choices.some(a => a.address === focused.address)) return null;
  // On startup, another machine may already have terminals while this one is loading.
  const waiting = address => addressOnMachine(address) && (!terms.size ||
    (live(terms.get(address)) && !all.some(a => a.address === address)));
  return { choices, waiting };
}

export const chatAgents = tab => chatRoute(tab)?.choices ?? [];

function selectView(child, v = find(layout(), "view")) {
  if (!v) return;
  if (v.active === child) { viewAsked.child = null; return; }
  // The layout shows a select a moment later: don't ask twice meanwhile.
  if (viewAsked.child === child && Date.now() - viewAsked.at < 1000) return;
  viewAsked = { child, at: Date.now() };
  run("layout.select", { stack: "view", child });
}

/** A picker can outlive a tab or agent. Recheck before publishing the address. */
export function showChat(address, tab = activeTab()) {
  const choices = chatAgents(tab);
  const pick = address == null ? choices.find(a => a.focused) ?? choices[0] : choices.find(a => a.address === address);
  if (!pick) return;
  if (filesExpanded()) collapseFiles();
  if (chatOf(tab) !== pick.address) setShared(CHAT, { ...(shared(CHAT) ?? {}), [tab]: pick.address });
  selectView(conversationView().child);
}

/** Back to the tab's terminals, focusing its agent unless jumpTo already focused another pane. */
export function showTerminal(tab = activeTab(), restoreFocus = true) {
  if (!tab || tab !== activeTab()) return;
  const map = { ...(shared(CHAT) ?? {}) };
  const was = map[tab];
  if (was) { delete map[tab]; setShared(CHAT, map); }
  selectView("main");
  const pane = restoreFocus && was && chatAgents(tab).find(a => a.address === was)?.pane;
  if (pane) run("pane.focus", { pane });
}

/** The header switch and Ctrl+Shift+K prefer the focused Claude agent. */
export function toggleChat() {
  const tab = activeTab();
  if (chatOf(tab)) showTerminal(tab);
  else showChat(null, tab);
}

/** A jump follows the chosen Claude agent, or reveals the pane jumpTo just focused. */
export function followChat(tab, address) {
  if (!chatOf(tab)) return;
  if (chatAgents(tab).some(a => a.address === address)) showChat(address, tab);
  else showTerminal(tab, false);
}

/** From threads-header every 300 ms. Restore only this tab's verified target. */
export function guardChat() {
  const v = find(layout(), "view");
  if (!v) return;
  const tab = activeTab(), want = chatOf(tab);
  const route = want ? chatRoute(tab) : null;
  const show = route?.choices.some(a => a.address === want);
  if (want && !show && !route?.waiting(want)) {
    const map = { ...(shared(CHAT) ?? {}) };
    delete map[tab];
    setShared(CHAT, map);
  }
  selectView(show ? conversationView().child : "main", v);
}
