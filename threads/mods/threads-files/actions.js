// What the threads mods do to the window: jump to an agent, watch one in the side panel, open a
// file in the Files tab, put text in an agent's prompt. Only "herdr" imports, so a link handler
// (link.js, which runs without a view) can use it too. Synced into each mod by install.ps1.
import { spaces, panes, terminals, layout, run, shared, setShared, exec, window, notify } from "herdr";

export function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

export const isWindows = () => window()?.platform === "windows";

/** Show one of the side panel's tabs. */
export function showPanel(child) {
  run("layout.select", { stack: "panel-body", child });
  run("layout.show", { id: "panel" });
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
    return "pane";
  }
  const term = new Map(terminals().map((k) => [k.address, k]));
  if (term.get(address)?.state !== "live") {
    notify({ title: "Not running", body: `${address} has ended.`, level: "info", timeout: 2500 });
    return null;
  }
  // Over the tab it belongs to: the nearest ancestor with a pane.
  const seen = new Set();
  for (let a = term.get(address)?.parent; a && !seen.has(a); a = term.get(a)?.parent) {
    seen.add(a);
    const p = panes().find((x) => x.terminal === a);
    if (p) { showTab(p.tab); break; }
  }
  run("terminal.peek", { terminal: address });
  return "peek";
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
  showPanel("files");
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
  const main = find(next, "main"), panel = find(next, "panel"), body = find(next, "panel-body");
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
  if (!terminals().some((k) => k.address === want.address && k.state === "live")) return;
  setShared("threads.peek.soon", null);
  run("terminal.peek", { terminal: want.address });
}

// A pane's header (threads-pane: split, zoom, close) follows the shown tab. Herdr's pane look is
// one for the whole layout, but only one tab shows at a time, so it is rewritten to fit it:
//   split: framed panes, headers always shown (which agent is where);
//   one pane: no frame, as before, and its header only while the pointer is on it, drawn over the
//   terminal (which never moves), so even a lone pane can be split from the UI.
const LONE_LOOK = { lone: true, reveal: "hover", border: 0, focus: 0 };
const SPLIT_LOOK = { lone: false, reveal: "always", border: 1, focus: 1 };

/** From threads-header, every 300 ms: the pane look for the shown tab (above). */
export function fitPanes() {
  const tab = activeTab();
  const look = find(layout(), "main")?.content?.pane;
  if (!tab || !look?.header) return;
  const want = panes().filter((p) => p.tab === tab).length > 1 ? SPLIT_LOOK : LONE_LOOK;
  if (look.header.reveal === want.reveal && Boolean(look.lone) === want.lone) return;
  relayout((main) => {
    const p = main.content.pane;
    p.lone = want.lone;
    p.header.reveal = want.reveal;
    p.border = { ...p.border, width: want.border };
    p.focus = { ...p.focus, width: want.focus };
  });
}

/** From threads-header, every 300 ms: undo an expansion that no longer fits what shows. */
export function guardFiles() {
  const st = shared("threads.files.expanded"), l = layout();
  const main = find(l, "main"), panel = find(l, "panel"), body = find(l, "panel-body");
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
