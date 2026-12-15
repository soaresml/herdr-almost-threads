// Bots: long-running Claude Code sessions with their own folder, work items and sub-agents, kept in
// ~/.herdr-claude-bot; their memory is Claude's own auto memory.
// One mod, for any layout. props.part: "work" (default: the Work panel), "list" (the bots, for a
// sidebar), "engine" (draws nothing: keeps the state other mods read fresh), "new" (the dialog),
// "menu" and "remove" (a bot's right-click menu, and what asks before taking it away; props.id).
// A bot on another machine (its id "<machine>/<handle>") is read, started and told through
// herdr-core there (place.js); "new" takes props.machine to make one there.
import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextareaState, Textarea, TextView } from "gpui-base";
import { theme, props, checking, openOverlay, closeOverlay, pickFolder, notify, run, layout, setShared, exec, window, nextCommand, watchFolder, settings, spaces, shared, panes, terminals, machines } from "herdr";
import * as B from "./bots.js";
/** A project picked in the New bot dialog: its machine (null: the bot's own) and its folder there. */
const projKey = (p) => `${p?.machine ?? ""}|${String(p?.path ?? p ?? "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase()}`;
import * as M from "./memory.js";
import { base, handleError, projectsOf, memoryDir, memoryBody, newest, ago, until, starterClaude, lookOf, AVATARS, TILES, splitKey, machineOf, bareAddress, native, askText, clickOf, tasksSeen, unread, newRows, seenNow, memNews, memSeen, newsText, fullTime, faceDot, harnessOf } from "./core.js";
import { linked } from "./links.js";
import { readText } from "./place.js";

const ICON = (name) => `mods/herdr-claude-bot/icons/${name}.svg`;
const icon = (name, size, color) => { const el = svg(ICON(name)).size(size).flex_none(); return color ? el.text_color(color) : el; };
const STATE = {
  needs_you: ["Needs you", "blocked"], tocheck: ["Ready to check", "ansi2"], stalled: ["Stalled", "blocked"], unchecked: ["No result", "blocked"],
  working: ["Working", "working"], waiting: ["Waiting", "muted"], done: ["Done", "done"], canceled: ["Canceled", "dim"],
};
const has = (node, mod) => node?.content?.mod === mod || (node?.children ?? []).some((c) => has(c, mod));
/** Whether the layout shows this mod's work part: no hidden node above it, and each stack above it
 *  on its branch. Not in the layout (a dialog, a window): shown while open. */
/** Whether the layout has this mod's engine part where it is drawn (no hidden node above it): then
 *  it alone takes a request to show a bot, as the other copies come and go (the panel's Bots tab is
 *  put away while the bot's tab isn't shown, and a copy put away drops what it was waiting for). */
function engineShown() {
  const walk = (node) => {
    if (node?.content?.mod === "herdr-claude-bot" && node.content.props?.part === "engine") return !node.hidden;
    for (const c of node?.children ?? []) { const r = walk(c); if (r !== undefined) return r && !node.hidden; }
    return undefined;
  };
  return walk(layout()) === true;
}
function workShown() {
  if (window()?.visible === false) return false;
  const walk = (node) => {
    if (node?.content?.mod === "herdr-claude-bot" && (node.content.props?.part ?? "work") === "work") return !node.hidden;
    for (const c of node?.children ?? []) {
      const r = walk(c);
      if (r === undefined) continue;
      return r && !node.hidden && (node.type !== "stack" || !node.active || node.active === c.id);
    }
    return undefined;
  };
  return walk(layout()) ?? true;
}
// The sidebar of threads opens the same menu, as tall: 4 rows, a fifth while it has closed chats
// listed (threads-sidebar/main.js, and the list part here).
const botMenu = (id, closed = false) => openOverlay({ mod: "herdr-claude-bot", kind: "popup", width: 220, height: closed ? 168 : 137, props: { part: "menu", id } });
/** What else there is to do with a bot: a new chat, its CLAUDE.md and folder. */
const moreOf = (id) => openOverlay({ mod: "herdr-claude-bot", kind: "popup", width: 230, height: B.machineOfBot(id) ? 70 : 101, props: { part: "more", id } });
/** Asks the engine for a chat of a bot: a new one, or a closed one back (`chat`). Not started from
 *  the menu itself: closing it would end what it started. */
const chatOf = (id, chat = null) => setShared("herdr-claude-bot.chat", { id, chat, at: Date.now() });
/** Its name, picture and colour, in one dialog. */
const editOf = (id) => openOverlay({ mod: "herdr-claude-bot", kind: "dialog", frame: "none", width: 600, props: { part: "edit", id } });
/** The lists' last line while there are removed bots: opens Recently removed. */
const removedRow = (t, id) => h_flex().id(id).flex_none().h(30).mt(4).px(8).gap(8).items_center().rounded(7).cursor_pointer().text_size(12.5).text_color(t.dim)
  .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click(() => removedDialog())
  .child(icon("trash", 13)).child(div().flex_1().child("Recently removed")).child(div().flex_none().child(String(shared("herdr-claude-bot.removed"))));
/** A bot's face: its picture on a tile of its colour. */
const face = (look, size) => div().size(size).flex_none().rounded(Math.round(size * 0.3)).bg(look.color + "33").flex().items_center().justify_center()
  .child(image(`mods/herdr-claude-bot/avatars/${look.avatar}.png`).size(Math.round(size * 0.9)));
/** Which machine's removed bots the dialog lists: props.machine ("" for this computer), else every machine's. */
const removedOn = () => { const m = props()?.machine; return m === undefined || m === null ? undefined : m || null; };
/** Recently removed: bring a removed bot back, or delete it for good. */
const removedDialog = () => openOverlay({ mod: "herdr-claude-bot", kind: "dialog", frame: "none", width: 520, props: { part: "removed" } });
/** The New bot dialog: on this computer, or on `machine`. */
const newBot = (machine = null) => openOverlay({ mod: "herdr-claude-bot", kind: "dialog", frame: "none", width: 780, props: { part: "new", ...(machine ? { machine } : {}) } });
const mono = () => settings().font_family ?? "JetBrains Mono";
/** The bot's menus (its "…" and its right-click menu): a `popover` box of 30 px
 *  rows, a 14 px icon in `muted` (or the row's colour) and its label, `hover` behind under the pointer. */
const menuBox = (t, id) => v_flex().id(id).w_full().p(5).gap(1).rounded(10).bg(t.popover).text_size(13).text_color(t.foreground);
const menuRow = (t, id, name, label, act, color) => h_flex().id(id).h(30).px(9).gap(10).items_center().rounded(6).cursor_pointer().hover((s) => s.bg(t.hover))
  .text_color(color ?? t.foreground).on_click((_e, cx) => { cx.stop_propagation(); act(cx); }).child(icon(name, 14, color ?? t.muted)).child(label);
/** A row that can't be chosen here: the same, in `dim`, nothing under the pointer. */
const menuRowOff = (t, id, name, label) => h_flex().id(id).h(30).px(9).gap(10).items_center().rounded(6).text_color(t.dim).child(icon(name, 14, t.dim)).child(label);
/** A line between a menu's rows. */
const menuLine = (t) => div().flex_none().h(1).mx(4).my(4).bg(t.border);

// A project's badge as the threads sidebar draws it (same two letters, same color), without importing it.
const MARK = { ansi6: "#4fc6c0", ansi3: "#f0a35a", ansi4: "#6ea0f5", ansi5: "#b391f2", ansi2: "#5fd08a", ansi1: "#ef7aa6" };
function monogram(name) {
  const parts = (name ?? "").replace(/^[~.]+/, "").trim().split(/[\s\-_.\/\\]+/).filter(Boolean);
  if (!parts.length) return "~";
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  const w = [...parts[0]];
  return (w.length > 1 ? w[0] + w[w.length - 1] : w[0]).toUpperCase();
}
function badge(name) {
  const space = spaces().find((s) => s.name === name), stored = space && (shared("space.colors") ?? {})[space.id];
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  const c = stored ? (stored.startsWith("#") ? stored : MARK[stored] ?? MARK.ansi6) : Object.values(MARK)[h % 6];
  return div().flex_none().h(20).min_w(24).px(3).rounded(4).bg(c + "24").flex().items_center().justify_center().text_size(11).font_bold().text_color(c).child(monogram(name));
}

/** Puts text where the agent in `terminal` types, without pressing Enter: through the clipboard and
 *  terminal.paste (mods can't type into a terminal); the clipboard comes back after. Needs a cx that
 *  reaches the clipboard (a click's or a timer's). */
function paste(text, terminal, cx) {
  const pane = panes().find((p) => p.terminal === terminal);
  if (pane) {
    const space = spaces().find((s) => s.tabs.some((x) => x.id === pane.tab));
    if (space && !space.active) run("space.select", { id: space.id });
    run("tab.select", { id: pane.tab });
    run("pane.focus", { pane: pane.pane });
  } else run("pane.focus", { terminal });
  // Pasted at once, it would land wherever the keyboard still is (the panel that was clicked).
  cx.timer.after(150, (cx) => {
    const before = cx.read_from_clipboard();
    cx.write_to_clipboard(text);
    run("terminal.paste");
    if (before !== undefined && before !== null) cx.timer.after(600, (cx) => { if (cx.read_from_clipboard() === text) cx.write_to_clipboard(before); });
  });
}

/** A file as Claude's input names it: "@path ", quoted when it has spaces (as the bot's machine writes paths). */
function mention(file, on) {
  const path = native(file, B.windowsOf(on));
  return `@${/\s/.test(path) ? `"${path}"` : path} `;
}

/** Puts `text` in the bot's input (a memory's "@file ", a work item's "[Work 2] "), for the person
 *  to say the rest. Claude takes typing while it works (it queues it), so a running bot gets it at
 *  once; it waits only while the bot asks for approval (it would land in the question) or until a
 *  bot that isn't running has started, and says so. */
function askBot(id, text, cx) {
  const ready = (k) => k?.agentRuns && k.status && k.status !== "blocked" && k.status !== "error";
  const term = B.terminalOf(id);
  if (ready(term)) { paste(text, term.address, cx); return; }
  const asking = term?.agentRuns && (term.status === "blocked" || term.status === "error");
  if (!term?.agentRuns) cx.spawn(async (cx) => { await B.open(id, cx); });
  notify(asking ? { title: "The bot is asking for approval", body: "Answer it first; this goes in its input after.", level: "info", timeout: 4000 }
    : { title: "Starting the bot", body: "This goes in its input once Claude is ready.", level: "info", timeout: 4000 });
  const wait = (n, cx) => {
    const k = B.terminalOf(id);
    if (ready(k)) paste(text, k.address, cx);
    else if (n > 0) cx.timer.after(250, (cx) => wait(n - 1, cx));
    else notify({ title: "The bot isn't ready", body: "Try again once it has started.", level: "warning" });
  };
  cx.timer.after(400, (cx) => wait(asking ? 1200 : 120, cx));
}

/** A sub-agent named in a work item: its live terminal first, else the ended one, else null. Only
 *  the bot's machine's (`on`), which names it as there ("t7", not "<machine>/t7"). */
function workerOf(name, on) {
  const ts = terminals().filter((k) => machineOf(k.address) === on), is = (k) => k.name === name || k.address === name || bareAddress(k.address) === name;
  return ts.find((k) => is(k) && k.state === "live") ?? ts.find(is) ?? null;
}

/** How many agents run under a terminal, at any depth. */
function agentsUnder(address) {
  const ts = terminals().filter((k) => k.state === "live"), under = new Set([address]);
  let n = 0;
  for (let grew = true; grew;) {
    grew = false;
    for (const k of ts) if (k.parent && under.has(k.parent) && !under.has(k.address)) { under.add(k.address); grew = true; if (k.program?.agent) n++; }
  }
  return n;
}

/** Shows an agent: its pane when it has one, else a peek (threads' own, through its shared
 *  "threads.peek.soon", when the layout is threads; Herdr's otherwise). */
function lookAt(address, name) {
  const k = terminals().find((x) => x.address === address);
  if (k?.state !== "live") { notify({ title: "Not running", body: `${name || address} has ended.`, level: "info", timeout: 2500 }); return; }
  const pane = panes().find((p) => p.terminal === address);
  if (pane) {
    const space = spaces().find((s) => s.tabs.some((x) => x.id === pane.tab));
    if (space && !space.active) run("space.select", { id: space.id });
    run("tab.select", { id: pane.tab });
    run("pane.focus", { pane: pane.pane });
  } else if (has(layout(), "threads-panel")) setShared("threads.peek.soon", { address, at: Date.now() });
  else run("terminal.peek", { terminal: address });
}

/** Why a work item is stuck, what its button says, and what that asks the bot. */
const STUCK = {
  stalled: ["No agent is working on this, and the bot hasn't said what it waits for.", "Ask the bot to look", "nothing is running for this; check it and continue or say what it waits for"],
  unchecked: ["The bot marked it done without writing what was done or how it was checked.", "Ask the bot for the result", "this is marked done without a result; write what was done and how it was checked in its Result"],
};
// Herdr's "done" is a turn that ended while no one looked, not finished work: it waits like idle.
const AGENT_WORD = { working: ["Working", "working"], idle: ["Idle", "online"], done: ["Replied", "online"], blocked: ["Needs you", "blocked"], error: ["Error", "blocked"] };
// "online" (no theme key): live and free for more; its dot and its word ansi2.
const dotColor = (t, key) => key === "online" ? t.ansi2 : t[key];
const wordColor = (t, key) => key === "online" ? t.ansi2 : t[key];

/** Opens one of the bot's files: in threads' Files tab, else with the system's program (this
 *  computer's files only). `on`: the bot's machine. */
function openFile(path, on = null) {
  if (has(layout(), "threads-panel")) {
    setShared("threads.file", { path, line: null, on, from: null, at: Date.now() });
    setShared("threads.panel.hiddenByUser", false);
    run("layout.select", { stack: "panel-body", child: "files" });
    run("layout.show", { id: "panel" });
    return;
  }
  if (on) { notify({ title: `This file is on ${on}`, body: path, level: "info" }); return; }
  const p = window()?.platform;
  if (p === "windows") exec("cmd", ["/c", "start", "", path.replace(/\//g, "\\")]);
  else exec(p === "macos" ? "open" : "xdg-open", [path]);
}

function openFolder(path) {
  const p = window()?.platform;
  if (p === "windows") exec("explorer", [path.replace(/\//g, "\\")]);
  else exec(p === "macos" ? "open" : "xdg-open", [path]);
}

export default class Bots extends View {
  init(p, cx) {
    this.part = p?.part ?? props()?.part ?? "work";
    if (this.part === "new") {
      // Made on this computer, or on the machine the sidebar shows (props.machine).
      this.machine = p?.machine ?? props()?.machine ?? null;
      this.name = InputState.new({ placeholder: "Name your bot" });
      this.purpose = TextareaState.new({ placeholder: "What it is for: what it plans, how it hands out work, what it asks you first" });
      this.purpose.set_auto_grow(2, 4);
      this.projects = []; this.limit = 3;
      this.harness = "claude"; this.profile = "default"; this.profiles = ["default"]; this.reach = null;
      // Its handle: its folder and terminal name, checked against those taken as it is typed.
      this.handleIn = InputState.new({ placeholder: "e.g. docs-bot" });
      this.taken = { taken: [], terms: [] };
      if (!checking()) cx.spawn(async (cx) => { this.taken = await B.takenHandles(this.machine); cx.notify(); });
      if (!checking()) { this.loadProfiles(cx); this.loadReach(cx); }
      // A picture picked at random, to change with a click on it.
      this.look = { avatar: AVATARS[Math.floor(Math.random() * AVATARS.length)], color: TILES[Math.floor(Math.random() * TILES.length)] };
      // The part of CLAUDE.md being filled in lights up on the right.
      this.lit = "name";
      for (const [state, key] of [[this.name, "name"], [this.handleIn, "handle"], [this.purpose, "purpose"]]) {
        state.on("focus", (_e, cx) => { this.lit = key; cx.notify(); });
        state.on("change", (_e, cx) => cx.notify());
      }
      this.name.focus();
      return;
    }
    if (["menu", "chatmenu", "remove", "edit", "more", "removed"].includes(this.part)) {
      this.handle = cx.focus_handle();
      if (this.part === "removed") { this.gone = null; this.armed = null; this.busy = null; cx.spawn(async (cx) => { this.gone = await B.removedList(removedOn()); cx.notify(); }); }
      if (this.part === "edit") {
        this.newName = InputState.new({ placeholder: "Name" });
        this.newName.on("submit", (_e, cx) => this.save(cx));
        this.newName.on("change", (_e, cx) => cx.notify());
        this.newName.focus();
        // A dialog is a new copy that knows no bot yet: its name and look come from the list the engine
        // shares, at once (reading every machine's bots first took from a second to many on a remote).
        const s = (shared("herdr-claude-bot.bots") ?? []).find((x) => x.id === props()?.id);
        if (s?.avatar) { this.known = s; this.newName.set_value(s.name); this.draft = { avatar: s.avatar, color: s.color }; this.ready = true; }
      } else this.handle.focus();
      if (this.part !== "menu" && this.part !== "chatmenu" && !this.known && !checking()) cx.spawn(async (cx) => {
        await B.reload(); this.ready = true;
        const b = B.get(props().id);
        if (this.part === "edit" && b) { this.newName.set_value(b.name); this.draft = { ...b.look }; }
        cx.notify();
      });
      return;
    }
    this.tab = "work"; this.id = null; this.closed = false; this.replyTo = null; this.taskOpen = null;
    this.cron = null; this.cronBusy = null; // the Cron tab's jobs read for a bot: { id, at, jobs, bad, err }
    this.watches = new Map(); this.memFor = null; this.memBot = null; this.drill = null;
    this.find = InputState.new({ placeholder: "Search" });
    this.memOpen = null; this.memFile = null; this.bodies = new Map(); // the memory shown open, and the texts read
    this.find.on("change", (_e, cx) => cx.notify());
    this.rows = new Set(); this.memRows = new Map(); this.seeing = null; // the rows' dots of the tab come to (Memory's: file -> "new" | "edited"), and what the person saw last draw
    if (checking()) return;
    cx.spawn(async (cx) => { for (;;) { const c = await nextCommand(); if (c === "new") newBot(); cx.notify(); } });
    cx.spawn(async (cx) => { await M.ready(); cx.notify(); });
    this.bornAt = Date.now(); // until the bots are read, what it says depends on how long it has waited
    cx.timer.every(2000, (cx) => { this.takeOpen(cx); this.serve(cx); this.hideMemory(); if (this.part === "work") this.dots(this.id ? B.view(this.id) : null, cx); if (this.part === "work" && this.tab === "cron") cx.notify(); if (!B.ready()) cx.notify(); });
    this.serve(cx);
  }

  /** Pictures to pick from, and tile colours under them. */
  picker(t, look, pick, size = 56) {
    const tile = (a) => div().id(`pk-${a}`).size(size).flex().items_center().justify_center().rounded(12).cursor_pointer().bg(look.color + "33")
      .when(a === look.avatar, (el) => el.border_2().border_color(t.accent)).when(a !== look.avatar, (el) => el.hover((s) => s.bg(look.color + "55")))
      .on_click((_e, cx) => { pick({ avatar: a }, cx); }).child(image(`mods/herdr-claude-bot/avatars/${a}.png`).size(Math.round(size * 0.86)));
    const swatch = (c) => div().id(`pc-${c}`).size(22).rounded(11).cursor_pointer().bg(c).border_2().border_color(c === look.color ? t.foreground : "#00000000")
      .on_click((_e, cx) => { pick({ color: c }, cx); });
    return v_flex().gap(10)
      .child(div().flex().flex_wrap().gap(8).children(AVATARS.map(tile)))
      .child(h_flex().gap(8).items_center().children(TILES.map(swatch)));
  }

  serve(cx) { cx.spawn(async (cx) => { await B.tick(this, cx); }); }
  /** A bot another mod asked for (a click on it): a running one's tab is shown at once; one that isn't
   *  running is read and started. Asked as this draws, and every 2 s (nothing may draw meanwhile).
   *  The engine part takes it when the layout shows one: the others come and go. */
  takeOpen(cx) {
    if (this.part !== "engine" && engineShown()) return;
    const want = B.takeOpen();
    // A bot already read acts at once, then reads again (seconds, and its program call slows the
    // start's own calls when they run together); one not read yet is read first.
    const act = (id, fn) => cx.spawn(async (cx) => { const known = Boolean(B.get(id)); if (!known) await B.tick(this, cx, true); await fn(cx); if (known) await B.tick(this, cx, true); });
    // quiet (a bot of another machine clicked from the Other machines list): only the panel here,
    // the shown tab (and so the machine in view) stays as it is.
    if (want && want.quiet) {
      this.id = want.id; this.here = B.shownBot(); this.said = null;
      if (!B.get(want.id)) act(want.id, () => {});
      cx.notify();
    } else if (want && !B.revealNow(want.id, cx)) act(want.id, (cx) => B.open(want.id, cx));
    // A chat asked for (New chat, or a closed one back from the sidebar).
    const c = B.takeChat();
    if (c) act(c.id, (cx) => B.chat(c.id, c.chat, cx));
    // A closed chat taken off its list, or put back (its Undo).
    const f = B.takeForget();
    if (f) cx.spawn(async () => { await B.forget(f.id, f.chat, f.back === true); });
    // An open chat made the bot's main (its row's menu).
    const m = B.takeMain();
    if (m) cx.spawn(async () => { await B.makeMain(m.id, m.chat); });
    // TRANSITION(0.2): bots still in the shared Bots space move to their own; 0.2 起移除
    if (B.ready() && !this.migrating && B.oldSpaceLeft()) { this.migrating = true; cx.spawn(async (cx) => { try { await B.migrate(cx); } finally { this.migrating = false; } }); }
  }
  /** The machine of the bot shown (null: this computer). */
  get on() { return B.machineOfBot(this.id ?? props()?.id ?? ""); }
  async close() { B.release(this); for (const w of this.watches?.values() ?? []) w.cancel(); }

  button(t, id, label, action, solid) {
    return div().id(id).h(28).px(11).flex().flex_none().items_center().rounded(7).border_1().cursor_pointer().text_size(12.5)
      .border_color(solid ? t.foreground : t.border).bg(solid ? t.foreground : t.raised).text_color(solid ? t.background : t.foreground).when(Boolean(solid), (el) => el.font_semibold())
      .hover((s) => s.opacity(0.88)).on_click(action).child(div().max_w(220).truncate().child(label));
  }
  small(t, id, name, tip, action) {
    return div().id(id).size(28).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.dim).cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(tip).on_click(action).child(icon(name, 14));
  }

  answer(item, text, cx) {
    const id = this.id;
    cx.spawn(async (cx) => {
      if (await B.tell(id, `[Work ${item.id}] My answer: ${text}. Update the work item and carry on.`)) {
        this.answered = { file: item.file, at: Date.now() };
      }
      cx.notify();
    });
  }

  /** Something the bot waits for from the person: a red-edged card laid out like the rows (its state
   *  column, title, and "Your decision · project · Work 3 · 5m ago"), then what it waits for. It only
   *  reminds: the answer goes in the bot's conversation, beside this. A decision shows what the bot
   *  wrote it waits for (its Question, else its Result's last paragraph); a click opens the whole
   *  Result. An approval is a sub-agent's: it says what the agent asks (read from its screen when it
   *  could be), and a click shows the agent. Every click does something (`clickTo`). Answered in the
   *  conversation since the bot asked, it greys until the bot updates the item. */
  askCard(t, i, v) {
    const key = `w-${i.file}`, open = this.taskOpen === i.file, approve = i.ask === "approve", now = Date.now();
    const text = approve ? (i.asking ? `${i.agent} is waiting for you to approve:\n${i.asking}` : `${i.agent} is waiting for you to approve an action.`)
      : askText(i) || "The bot is waiting for your decision.";
    const [word, color] = approve ? ["Your approval", "blocked"] : i.answered ? ["Answered in chat", "dim"] : ["Your decision", "blocked"];
    // 11 px inside: with the 1 px border, the state column and the @ line up with the rows'.
    return this.clickTo(v_flex().id(key).flex_none().px(11).py(10).gap(9).rounded(10).border_1().border_color(i.answered ? t.border : t.blocked + "80")
      .bg(open ? t.raised : t.surface).when(!open, (el) => el.hover((s) => s.bg(t.hover)))
      .when(i.answered, (el) => el.opacity(0.7)), i, open)
      .on_hover((h, cx) => { if (h) this.hov = key; else if (this.hov === key) this.hov = null; cx.notify(); })
      .child(h_flex().w_full().gap(8).items_start()
        .child(this.stateIcon(t, "needs_you", color))
        .child(v_flex().flex_1().min_w(0)
          .child(h_flex().min_w(0).gap(6).items_center().child(div().truncate().text_size(13).line_height("18px").font_medium().text_color(t.foreground).tooltip(i.title).child(i.title)).when(Boolean(i.chat), (el) => el.child(this.chatTag(t, i.chat))).when(this.rows.has(base(i.file)), (el) => el.child(this.rowDot(t))))
          .child(this.subLine(t, word, color, [base(i.project), `Work ${i.id}`, i.answered ? "waiting for the bot" : ago(i.at, now)].filter(Boolean).join(" · "))))
        .child(this.atButton(t, key, `[Work ${i.id}] `)))
      .child(div().pl(24).children(this.richText(t, `${key}-ask`, text, i, v)))
      .when(open, (el) => el.child(v_flex().pl(24).gap(10).children(this.taskDetail(t, i, v, text))));
  }

  /** What a click on a work item's card or row does (core.js `clickOf`): show its one running
   *  sub-agent ("Look at X"), else open the card in place, and close it again. */
  clickTo(el, i, open) {
    const c = clickOf(i, i.running ?? []);
    return el.cursor_pointer().when(Boolean(c.peek) && !open, (el) => el.tooltip(`Look at ${c.peek}`))
      .on_click((_e, cx) => {
        if (c.peek && !open) { lookAt(workerOf(c.peek, this.on)?.address ?? c.peek, c.peek); return; }
        this.taskOpen = open ? null : i.file; cx.notify();
      });
  }

  /** Whose a work item is when it is a chat's (not the bot's own conversation's): that chat's name, small, after the title. */
  chatTag(t, name) {
    return div().flex_none().max_w(150).h(18).px(6).flex().items_center().rounded(5).bg(t.ansi5 + "26").text_size(11).text_color(t.ansi5).tooltip(`From the chat "${name}"`)
      .child(div().truncate().child(name));
  }

  /** The small dot of a row that changed since its tab was last seen: there from coming to the tab until leaving it. */
  rowDot(t) { return div().size(6).flex_none().rounded(3).bg(t.done); }

  /** A work item's text, 12 lines then "Read the rest ↗": what it points to is a link once seen to
   *  exist (links.js); until then, or with nothing, plain. */
  richText(t, key, text, i, v) {
    shared("herdr-claude-bot.links"); // an answer to a check draws again
    const lines = text.split("\n"), shown = lines.slice(0, 12).join("\n");
    const L = linked(shown, { on: v.on, home: B.homeOf(v.on), bases: [v.dir, i.project].filter(Boolean), project: i.project || null });
    const rest = lines.length > 12 ? [h_flex().child(this.fileLink(t, `${key}-rest`, "Read the rest ↗", i.file))] : [];
    if (!L) return [...this.bodyText(t, key, shown, i.file), ...rest];
    const on = v.on;
    return [TextView.html(key, L.html).w_full().text_size(12.5).line_height("19px").text_color(t.foreground)
      .on_link_click((url, cx) => {
        const o = L.open[Number(/^hcb:(\d+)$/.exec(url)?.[1] ?? -1)];
        if (!o) return;
        if (o.url) cx.open_url(o.url);
        else if (o.dir) { if (on) notify({ title: `This folder is on ${on}`, body: o.path, level: "info" }); else openFolder(o.path); }
        else openFile(o.path, on);
      }), ...rest];
  }

  /** A row's state, in a 16 px column left of its title: the spinner while working, a circled check
   *  for what is ready to check, else a dot in the state's colour (a ring for what only waits). */
  stateIcon(t, kind, color) {
    const c = dotColor(t, color);
    return div().w(16).h(18).flex_none().flex().items_center().justify_center()
      .child(kind === "working" ? svg(ICON("spinner")).size(12).flex_none().text_color(c).spin(900)
        : kind === "tocheck" ? svg(ICON("circle-check")).size(12).flex_none().text_color(c)
        : kind === "waiting" ? div().size(8).rounded(4).border_1().border_color(c) : div().size(8).rounded(4).bg(c));
  }

  /** A row's second line: the state's word in its colour, then the rest in `dim`. */
  subLine(t, word, color, rest) {
    return h_flex().mt(2).min_w(0).text_size(12)
      .child(div().flex_none().text_color(wordColor(t, color)).child(word))
      .when(Boolean(rest), (el) => el.child(div().min_w(0).truncate().text_color(t.dim).child(` · ${rest}`)));
  }

  /** A card's section: its name small, in capitals and dim, over what is in it. */
  section(t, name, ...kids) {
    return v_flex().w_full().gap(6).child(div().text_size(10.5).font_semibold().text_color(t.dim).child(name.toUpperCase())).children(kids);
  }

  /** What work items and memories are drawn in: a row that opens in place into a `raised` card. */
  row(t, key, open) {
    return v_flex().id(key).flex_none().px(12).py(11).gap(10).rounded(10)
      .on_hover((h, cx) => { if (h) this.hov = key; else if (this.hov === key) this.hov = null; cx.notify(); })
      .cursor_pointer().when(open, (el) => el.bg(t.raised)).when(!open, (el) => el.hover((s) => s.bg(t.hover)));
  }

  /** A row's first line: the 16 px column at its left with its state (work items; `mark` null:
   *  no column, as memories have), its title and second line, then what goes at its right (the @). */
  rowTop(t, mark, main, ...right) {
    return h_flex().w_full().gap(8).items_start().when(Boolean(mark), (el) => el.child(mark)).child(v_flex().flex_1().min_w(0).children(main)).children(right);
  }

  /** A row's text that may run long: up to 12 lines, then "Read the rest ↗", which opens `path`. */
  bodyText(t, key, text, path) {
    const lines = text.split("\n");
    return [v_flex().w_full().text_size(12.5).line_height("19px").text_color(t.foreground)
      .children(lines.slice(0, 12).map((l) => (l.trim() ? div().child(l) : div().h(6)))),
    ...(lines.length > 12 ? [h_flex().child(this.fileLink(t, `${key}-rest`, "Read the rest ↗", path))] : [])];
  }

  /** Nothing to list: an icon and a line, centred, and maybe a button under them. */
  empty(t, name, text, button) {
    return v_flex().flex_none().py(28).gap(button ? 10 : 6).items_center().text_color(t.dim).child(icon(name, 20, t.dim))
      .child(div().text_size(13).text_color(button ? t.muted : t.dim).child(text)).when(Boolean(button), (el) => el.child(button));
  }

  /** The @ at a row's right, in a 24 px column every kind of row and card has: puts `text` in the
   *  bot's input. Always there, centred on the title's first line (`top` false: in a row that
   *  centres its children itself). Grey (`selected` behind, `muted`) until the pointer is on its
   *  row (`key`), then `accent`. */
  atButton(t, key, text, top = true) {
    const id = this.id, hot = this.hov === key;
    return div().id(`${key}-at`).size(24).when(top, (el) => el.mt(-3)).flex().flex_none().items_center().justify_center().rounded(7).cursor_pointer()
      .bg(hot ? t.accent + "1f" : t.selected).text_color(hot ? t.accent : t.muted)
      .hover((s) => s.bg(t.accent + "33").text_color(t.accent)).active((s) => s.bg(t.accent + "4d")).tooltip("Mention in chat")
      .on_click((_e, cx) => { cx.stop_propagation(); askBot(id, text, cx); }).child(icon("at-sign", 14));
  }

  /** One work item as a row, like a memory: a click opens it in place as a card (why it is stuck,
   *  its result or what it waits for, its sub-agents), a second closes it; working with one agent,
   *  a click shows that agent instead (`clickTo`). Its @ puts "[Work 2] " in the bot's input. */
  taskRow(t, i, v) {
    const key = `w-${i.file}`, open = this.taskOpen === i.file, now = Date.now();
    const what = { waiting: i.waiting_for, stalled: "nothing is running", unchecked: "marked done without a result", working: (i.mine?.length ? i.mine : i.workers).join(", ") }[i.state];
    // When it last changed. Waiting or stalled for over half an hour: said as such (what runs says
    // more about a working item than its age).
    const age = i.at ? ago(i.at, now) : "", quiet = (i.state === "waiting" || i.state === "stalled") && i.at && now - i.at > 30 * 60000;
    const sub = [base(i.project), `Work ${i.id}`, quiet ? `no change for ${age.replace(/ ago$/, "")}` : age, open ? "" : what].filter(Boolean).join(" · "); // open, the rest shows below
    const [word, color] = STATE[i.state];
    return this.clickTo(this.row(t, key, open), i, open)
      .child(this.rowTop(t, this.stateIcon(t, i.state, color), [
        h_flex().min_w(0).gap(6).items_center().child(div().min_w(0).text_size(13).line_height("18px").font_medium().text_color(i.state === "canceled" ? t.muted : t.foreground).when(!open, (el) => el.truncate()).child(i.title))
          .when(Boolean(i.chat), (el) => el.child(this.chatTag(t, i.chat)))
          .when(this.rows.has(base(i.file)), (el) => el.child(this.rowDot(t))),
        this.subLine(t, word, color, sub),
        // Open, the button sits under why it is stuck.
        ...(i.state === "stalled" && !open ? [h_flex().mt(7).child(this.button(t, `s-${i.file}`, "Ask the bot to look",
          (_e, cx) => { cx.stop_propagation(); this.answer(i, STUCK.stalled[2], cx); }))] : []),
      ], ...(i.state === "tocheck" ? [this.checkButton(t, key, i)] : []), this.atButton(t, key, `[Work ${i.id}] `)))
      .when(open, (el) => el.children(this.taskDetail(t, i, v)));
  }

  /** A To check row's ✓, beside its @ and drawn like it (`ansi2` under the pointer): the person
   *  accepts the work and it goes to Finished, with a few seconds to undo it (`undoBar`). */
  checkButton(t, key, i) {
    const id = this.id, hot = this.hov === key;
    return div().id(`${key}-ok`).size(24).mt(-3).flex().flex_none().items_center().justify_center().rounded(7).cursor_pointer()
      .bg(hot ? t.ansi2 + "1f" : t.selected).text_color(hot ? t.ansi2 : t.muted)
      .hover((s) => s.bg(t.ansi2 + "33").text_color(t.ansi2)).active((s) => s.bg(t.ansi2 + "4d")).tooltip("Looks good: to Finished")
      .on_click((_e, cx) => {
        cx.stop_propagation();
        // In Finished with its Undo at once (bots.js accept shows it before writing); a write that fails takes both back.
        const written = B.accept(id, i.file), at = Date.now();
        this.undo = { id, file: i.file, title: i.title, at };
        if (this.taskOpen === i.file) this.taskOpen = null;
        cx.notify();
        cx.spawn(async (cx) => {
          if (!(await written)) { if (this.undo?.at === at) this.undo = null; notify({ title: "Couldn't mark it checked", body: i.title, level: "error" }); cx.notify(); return; }
          await cx.sleep(6000);
          if (this.undo?.at === at) { this.undo = null; cx.notify(); }
        });
      }).child(icon("check", 14));
  }

  /** For a few seconds after a ✓: "✓ <title> → Finished" and Undo, which takes it back to To check. */
  undoBar(t) {
    const u = this.undo;
    return h_flex().flex_none().mx(12).mb(10).px(12).h(34).gap(8).items_center().rounded(9).bg(t.ansi2 + "1f").text_size(12.5)
      .child(icon("check", 13, t.ansi2)).child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(`${u.title} → Finished`))
      .child(div().id("undo").flex_none().px(8).h(24).flex().items_center().rounded(6).cursor_pointer().font_medium().text_color(t.ansi2).hover((s) => s.bg(t.ansi2 + "26"))
        .on_click((_e, cx) => {
          this.undo = null;
          const written = B.accept(u.id, u.file, true);
          cx.spawn(async (cx) => { if (!(await written)) notify({ title: "Couldn't undo it", body: u.title, level: "error" }); cx.notify(); });
          cx.notify();
        }).child("Undo"));
  }

  /** An open work item's sections, the same in a card and a row: what it says (why it is stuck,
   *  what it waits for, its result: 12 lines, then where the rest is), else a line on where it
   *  stands; then its sub-agents (each with its state and how many run under it; a click shows
   *  it). `shown`: what the card already shows above (not said twice). */
  taskDetail(t, i, v, shown = "") {
    const chips = i.workers.map((w) => {
      const k = workerOf(w, this.on), live = k?.state === "live";
      const [word, color] = live ? AGENT_WORD[k.status] ?? ["Idle", "online"] : ["Ended", "dim"];
      const n = live ? agentsUnder(k.address) : 0;
      return h_flex().id(`wk-${i.file}-${w}`).h(24).px(9).gap(6).items_center().rounded(12).bg(t.hover).cursor_pointer()
        .text_size(12).text_color(live ? t.foreground : t.dim).hover((s) => s.bg(t.selected)).tooltip(live ? `Look at ${w}` : `${w} has ended`)
        .on_click((_e, cx) => { cx.stop_propagation(); lookAt(k?.address ?? w, w); })
        .child(live ? div().size(6).flex_none().rounded(3).bg(dotColor(t, color)) : div().size(6).flex_none().rounded(3).border_1().border_color(t.dim)).child(`${w} · ${word}`)
        .when(n > 0, (el) => el.child(div().text_color(t.muted).child(`+${n}`)));
    });
    const why = STUCK[i.state], waits = i.state === "waiting" ? i.waiting_for?.trim() : "";
    // What the card shows above (its Result's last paragraph or line) isn't said again under it.
    const all = (i.result ?? "").replace(/\r\n/g, "\n").trim(), above = shown.trim();
    const result = above && all.endsWith(above) ? all.slice(0, -above.length).trim() : all;
    const says = [
      ...(why ? [this.section(t, "Why", div().text_size(12.5).line_height("19px").text_color(t.foreground).child(why[0])),
        h_flex().child(this.button(t, `why-${i.file}`, why[1], (_e, cx) => { cx.stop_propagation(); this.answer(i, why[2], cx); }))] : []),
      ...(waits ? [this.section(t, "Waiting for", ...this.richText(t, `w-${i.file}-wait`, waits, i, v))] : []),
      ...(result ? [this.section(t, "Result", ...this.richText(t, `w-${i.file}-res`, result, i, v))] : []),
    ];
    // Nothing written yet: where it stands, so a click never shows nothing.
    const stands = [i.result?.trim() ? "" : "No result yet", i.at ? `changed ${ago(i.at, Date.now())}` : "",
      i.workers.length ? "" : i.state === "working" ? "the bot works on it itself" : "no sub-agent on it"].filter(Boolean).join(" · ");
    return [
      ...(says.length ? says : !stands ? [] : [div().text_size(12.5).line_height("19px").text_color(t.muted).child(stands.charAt(0).toUpperCase() + stands.slice(1))]),
      ...(chips.length ? [this.section(t, "Sub-agents", h_flex().gap(6).flex_wrap().children(chips))] : []),
    ];
  }

  /** A sub-agent of the bot that no work item names: a click shows it. */
  looseRow(t, k) {
    const [word, color] = AGENT_WORD[k.status] ?? ["Idle", "dim"];
    const key = `lo-${k.address}`;
    return h_flex().id(key).flex_none().px(12).py(11).gap(8).items_start().rounded(10).cursor_pointer().hover((s) => s.bg(t.hover))
      .on_hover((h, cx) => { if (h) this.hov = key; else if (this.hov === key) this.hov = null; cx.notify(); })
      .tooltip(`Look at ${k.name || k.address}`).on_click(() => lookAt(k.address, k.name))
      .child(this.stateIcon(t, k.status === "working" ? "working" : "", color))
      .child(v_flex().flex_1().min_w(0)
        .child(div().truncate().text_size(13).line_height("18px").font_medium().text_color(t.foreground).child(k.name || k.address))
        .child(this.subLine(t, word, color, "Running, but in no work item")))
      .child(this.atButton(t, key, `[${k.name || k.address}] `));
  }

  /** Needs you (cards), To check (done, for the person to accept), In progress (rows, then sub-agents
   *  no item names), Finished (closed). */
  work(t, v) {
    // Answered in the conversation: below the ones still waiting.
    const asks = v.items.filter((i) => i.state === "needs_you").sort((a, b) => Number(a.answered) - Number(b.answered)), ended = v.items.filter((i) => i.state === "done" || i.state === "canceled");
    const checks = v.items.filter((i) => i.state === "tocheck");
    const going = v.items.filter((i) => !asks.includes(i) && !ended.includes(i) && !checks.includes(i));
    const label = (text) => div().flex_none().mt(6).mb(2).px(2).text_size(12).text_color(t.dim).child(text);
    // The only Start: in the middle when there is nothing else, else a banner over the work.
    const off = v.status === "off", nothing = !asks.length && !checks.length && !going.length && !v.loose.length;
    const start = this.button(t, "start", B.isStarting(v.id) ? "Starting…" : "Start the bot", (_e, cx) => { cx.spawn(async (cx) => { await B.open(v.id, cx); cx.notify(); }); cx.notify(); }, true);
    const banner = (name, color, text, button) => h_flex().flex_none().p(12).gap(8).items_center().rounded(10).border_1().border_color(color === t.blocked ? t.blocked + "80" : t.border).bg(t.surface).text_size(13)
      .child(icon(name, 14, color)).child(div().flex_1().child(text)).child(button);
    return [
      // Two files with one number (two conversations took the same next one): which.
      ...v.dups.map((fs) => h_flex().flex_none().w_full().px(10).py(8).gap(8).items_start().rounded(8).bg(t.ansi3 + "1f").text_size(12.5).line_height("18px").text_color(t.ansi3)
        .child(div().mt(2).child(icon("circle-alert", 14, t.ansi3)))
        .child(div().flex_1().min_w(0).child(`Work ${Number(/^(\d+)/.exec(fs[0])?.[1] ?? 0)} has ${fs.length === 2 ? "two" : fs.length} files: ${fs.join(", ")}. Ask the bot to renumber one.`))),
      ...(v.status === "blocked" ? [banner("shield-alert", t.blocked, "The bot is waiting for your approval.", this.button(t, "appr", "Show", (_e, cx) => cx.spawn(async (cx) => B.open(v.id, cx))))] : []),
      ...(off && !nothing ? [banner("power", t.dim, "The bot isn’t running.", start)] : []),
      ...(asks.length ? [label("Needs you"), ...asks.map((i) => this.askCard(t, i, v))] : []),
      ...(checks.length ? [label("To check"), ...checks.map((i) => this.taskRow(t, i, v))] : []),
      ...(going.length || v.loose.length ? [label("In progress"), ...going.map((i) => this.taskRow(t, i, v)), ...v.loose.map((k) => this.looseRow(t, k))] : []),
      ...(nothing ? [off ? this.empty(t, "power", "The bot isn’t running.", start) : this.empty(t, "circle-check", "No open work.")] : []),
      ...(ended.length ? [h_flex().id("ended").flex_none().mt(6).h(24).px(2).gap(6).items_center().cursor_pointer().text_size(12).text_color(t.dim).hover((s) => s.text_color(t.foreground))
        .on_click((_e, cx) => { this.closed = !this.closed; cx.notify(); }).child(icon(this.closed ? "chevron-down" : "chevron-right", 13)).child(`Finished ${ended.length}`)] : []),
      ...(this.closed ? ended.slice(0, 30).map((i) => this.taskRow(t, i, v)) : []),
    ];
  }

  // ---- Memory tab: Claude's own memory of this bot and of each of its projects ----------------

  /** Whose memory the tab shows: this bot, then its projects. `key`: the folder, "<machine>|<folder>" on another machine. */
  memSources(v) {
    const h = B.homeOf(v.on), src = (dir, more) => ({ key: v.on ? `${v.on}|${dir}` : dir, dir, on: v.on, ...more });
    return [src(v.memDir, { label: "This bot", bot: true, look: v.look }), ...(h ? projectsOf(v.claude).map((p) => src(memoryDir(h, p), { label: base(p) })) : [])];
  }

  /** Reads when the tab opens on a bot, then watches its folders while the tab shows (another
   *  machine's: looks again every 15 s). Nothing while closed. */
  syncMemory(v, cx) {
    const dirs = v && this.tab === "memory" ? this.memSources(v) : [];
    const want = dirs.length ? `${v.id}|${dirs.map((s) => s.key).join("|")}` : null;
    if (want === this.memFor) return;
    for (const w of this.watches.values()) w.cancel();
    this.watches.clear();
    if (v?.id !== this.memBot) this.drill = null;
    this.memFor = want; this.memBot = want ? v.id : null;
    if (!want) return;
    cx.spawn(async (cx) => {
      this.reading = true; cx.notify();
      // Every folder, a file read again only when new or changed (here, one call asks their times;
      // another machine's: all in one program call, then again every 15 s).
      await M.refresh(v.id, dirs.map((s) => s.dir), v.on, true);
      if (this.memFor !== want) return;
      this.reading = false; cx.notify();
      if (v.on) this.pollMemory(dirs, v.on, want, cx);
      else for (const s of dirs) this.watchMemory(s, want, cx);
    });
  }
  /** The Cron tab (a Hermes bot): reads its profile's cron jobs from its machine when the tab opens,
   *  then every 10 s while it shows. Reads only. */
  syncCron(v, cx) {
    if (!v || this.tab !== "cron" || harnessOf(v.cfg) !== "hermes" || !workShown()) return;
    if (this.cron?.id === v.id && Date.now() - this.cron.at < 10000) return;
    if (this.cronBusy === v.id) return;
    this.cronBusy = v.id;
    cx.spawn(async (cx) => {
      const got = await B.cronOf(v.id).catch((e) => ({ jobs: [], err: String(e?.message ?? e) }));
      if (this.cronBusy !== v.id) return;
      this.cronBusy = null;
      this.cron = { id: v.id, at: Date.now(), jobs: got.jobs ?? [], bad: Boolean(got.bad), err: got.err ?? null };
      cx.notify();
    });
  }

  /** Another machine's memory folders while the tab shows them: nothing there can be watched. */
  pollMemory(dirs, on, want, cx) {
    cx.spawn(async (cx) => {
      while (this.memFor === want) {
        await cx.sleep(15000);
        if (this.memFor !== want) return;
        await M.scanRemote(dirs.map((s) => s.dir), on);
        if (this.memFile) this.bodies.set(this.memFile, memoryBody(await readText(this.memFile, on)));
        cx.notify();
      }
    });
  }
  /** Hidden (the panel closed or on another tab, the window asleep): lets the memory folders go. The
   *  next draw reads and watches them again. */
  hideMemory() {
    if (!this.memFor || workShown()) return;
    for (const w of this.watches.values()) w.cancel();
    this.watches.clear();
    this.memFor = null;
  }
  watchMemory(s, want, cx) {
    const dir = s.dir;
    cx.spawn(async (cx) => {
      while (this.memFor === want) {
        // Claude makes the memory folder when it first remembers something: until then, watch the
        // folder above it (the conversations), and read the memory once it shows up.
        const there = await M.exists(dir);
        const w = watchFolder(there ? dir : dir.replace(/\/memory$/, ""));
        this.watches.set(s.key, w);
        let paths;
        try { paths = await w; } catch { return; } // not even the folder above yet: read again when the tab opens
        if (this.memFor !== want) return;
        if (!there && !paths.some((p) => /[\\/]memory([\\/]|$)/i.test(p))) continue;
        await M.scan(dir, there ? paths : null);
        if (this.memFile) this.bodies.set(this.memFile, memoryBody(await readText(this.memFile, null)));
        cx.notify();
      }
    });
  }

  newBadge(t, text) {
    return div().flex_none().h(18).px(6).flex().items_center().rounded(9).bg(t.done + "33").text_color(t.done).text_size(11).font_semibold().child(text);
  }

  /** One memory. A click opens it in place as a card (its text, its file's name under it), a second
   *  closes it. One open at a time. Its @ puts "@<file> " in the bot's input. Under its title: "new"
   *  or "edited" while it is news (with the dot), when it last changed (the full time under the
   *  pointer; its file's name when it has none), `from` (where it is kept) and, open, its type. */
  memLine(t, key, i, from, kind, now) {
    const open = this.memOpen === key, when = ago(i.at, now);
    const text = open || i.title.length <= 120 ? i.title : i.title.slice(0, 118).trimEnd() + "…";
    const b = open ? this.bodies.get(i.file) : null;
    return this.row(t, key, open)
      .when(!open, (el) => el.tooltip(i.title))
      .on_click((_e, cx) => {
        this.memOpen = open ? null : key; this.memFile = open ? null : i.file;
        if (!open) cx.spawn(async (cx) => { this.bodies.set(i.file, memoryBody(await readText(i.file, this.on))); cx.notify(); });
        cx.notify();
      })
      // No state column: everything starts on one line. New since the tab was last looked at: a
      // dot before the title, only then.
      .child(this.rowTop(t, null, [
        h_flex().items_start().gap(8)
          .when(Boolean(kind), (el) => el.child(div().h(18).flex_none().flex().items_center().child(div().size(6).rounded(3).bg(t.done))))
          .child(div().flex_1().min_w(0).when(!open, (el) => el.max_h(36).overflow_hidden()).text_size(13).line_height("18px").font_medium().text_color(t.foreground).child(text)),
        h_flex().mt(2).min_w(0).gap(4).overflow_hidden().text_size(12).text_color(t.dim).children([
          kind && div().flex_none().child(kind),
          when ? div().id(`${key}-at`).flex_none().tooltip(fullTime(i.at)).child(when) : !from && div().flex_none().child(i.name),
          from && div().flex_none().child(from),
          b?.type && div().min_w(0).truncate().child(b.type),
        ].filter(Boolean).flatMap((el, n) => (n ? [div().flex_none().child("·"), el] : [el]))),
      ], this.atButton(t, key, mention(i.file, this.on))))
      .when(open, (el) => el.children(this.memText(t, key, i, b)));
  }

  /** A link that opens a file, small, in mono: `dim`, then `muted` and underlined under the pointer
   *  (where `hot` replaces the label, if given). Work items' Read the rest and memories' file names. */
  fileLink(t, key, label, path, hot) {
    const lit = this.linkHot === key;
    return div().id(key).min_w(0).truncate().text_size(11).font_family(mono()).cursor_pointer().text_color(lit ? t.muted : t.dim).when(lit, (el) => el.underline())
      .on_hover((h, cx) => { if (h) this.linkHot = key; else if (this.linkHot === key) this.linkHot = null; cx.notify(); })
      .on_click((_e, cx) => { cx.stop_propagation(); openFile(path, this.on); }).child(lit && hot ? hot : label);
  }

  /** An open memory: its text (12 lines, then Read the rest ↗), then its file's name, a link that
   *  opens it ("↗" under the pointer). */
  memText(t, key, i, b) {
    const text = b === undefined ? "Reading…" : b?.text || "This memory has no text.";
    return [
      v_flex().w_full().gap(6).children(this.bodyText(t, key, text, i.file)),
      h_flex().child(this.fileLink(t, `${key}-file`, i.file.split("/").pop(), i.file, `${i.file.split("/").pop()} ↗`)),
    ];
  }

  /** The bot or one project: how many it remembers, how many are new or edited, when it last learned. Click to see them all. */
  sourceRow(t, s, now) {
    const n = s.items.length, fresh = newsText(s.items.map((i) => this.memRows.get(i.file)).filter(Boolean)), state = M.stateOf(s.dir, s.on);
    // Not read yet or not readable: said so, never "none yet"; what was read before stays.
    const what = n ? `${n} memor${n === 1 ? "y" : "ies"} · ${ago(s.items[0].at, now) || "—"}` : state === "reading" ? "Reading…" : state === "failed" ? "" : "none yet";
    return h_flex().id(`ms-${s.key}`).flex_none().h(36).px(8).gap(9).items_center().rounded(7).cursor_pointer().text_size(13).hover((el) => el.bg(t.hover))
      .on_click((_e, cx) => { this.drill = s.key; this.find.set_value(""); cx.notify(); })
      .child(s.bot ? face(s.look, 22) : badge(s.label))
      .child(div().min_w(0).truncate().font_medium().child(s.label))
      .when(Boolean(fresh), (el) => el.child(this.newBadge(t, fresh)))
      .child(div().flex_1())
      .when(state === "failed", (el) => el.child(div().flex_none().text_size(12).text_color(t.blocked).child(n ? "Couldn’t read ·" : "Couldn’t read")))
      .when(Boolean(what), (el) => el.child(div().flex_none().text_size(12).text_color(t.dim).child(what)));
  }

  /** Everything one source remembers, the last changed first, with a search. */
  memoryList(t, s, now) {
    const q = this.find.value().trim().toLowerCase();
    const shown = q ? s.items.filter((i) => i.title.toLowerCase().includes(q) || i.name.toLowerCase().includes(q)) : s.items;
    return [
      h_flex().id("m-back").flex_none().h(34).px(4).gap(8).items_center().rounded(7).cursor_pointer().text_size(13).hover((el) => el.bg(t.hover))
        .on_click((_e, cx) => { this.drill = null; cx.notify(); })
        .child(icon("chevron-left", 14, t.muted)).child(div().min_w(0).truncate().font_semibold().child(s.label)).child(div().flex_1())
        .child(div().flex_none().text_size(12).text_color(t.dim).child(`${s.items.length} memor${s.items.length === 1 ? "y" : "ies"}`))
        .when(s.items.length > 0, (el) => el.child(this.link(t, "m-index", "MEMORY.md", "Open Claude's index of these memories", `${s.dir}/MEMORY.md`))),
      h_flex().flex_none().h(30).px(10).gap(8).mb(4).items_center().rounded(7).border_1().border_color(t.border).bg(t.surface)
        .child(icon("search", 13, t.dim)).child(Input.new(this.find).flex_1().h(28).text_size(12.5).text_color(t.foreground)),
      ...shown.slice(0, 300).map((i) => this.memLine(t, `ml-${i.file}`, i, null, this.memRows.get(i.file), now)),
      ...(shown.length ? [] : [q ? this.empty(t, "search", "Nothing matches.") : ({ reading: this.empty(t, "book-open", "Reading…"), failed: this.empty(t, "book-open", "Couldn’t read these memories. Trying again.") })[M.stateOf(s.dir, s.on)] ?? this.empty(t, "book-open", "Nothing remembered yet.")]),
    ];
  }

  /** Small text that opens a file, inside a row that does something else on click. */
  link(t, id, label, tip, path) {
    return div().id(id).flex_none().text_size(12).text_color(t.muted).cursor_pointer().hover((el) => el.text_color(t.foreground)).tooltip(tip)
      .on_click((_e, cx) => { cx.stop_propagation(); openFile(path, this.on); }).child(label);
  }

  /** The Cron tab: the cron jobs of this Hermes bot's profile — active first, paused below — and
   *  how to add one (ask the bot for a Hermes cron job: `hermes cron`, not the Linux crontab). */
  cronView(t, v) {
    const now = Date.now(), c = this.cron?.id === v.id ? this.cron : null;
    const label = (text) => div().flex_none().mt(6).mb(2).px(2).text_size(12).text_color(t.dim).child(text);
    const hint = div().flex_none().mt(6).px(8).py(6).rounded(8).bg(t.surface).text_size(11.5).line_height("16px").text_color(t.dim)
      .child("To add a cron job, ask your Hermes bot to create a Hermes cron job (hermes cron — Hermes's own scheduler, not the Linux crontab).");
    if (!c) return [this.empty(t, "clock", "Reading…"), hint];
    if (c.bad || c.err) return [this.empty(t, "circle-alert", "Couldn’t read this profile’s cron jobs."), hint];
    const active = c.jobs.filter((j) => j.enabled), paused = c.jobs.filter((j) => !j.enabled);
    return [
      ...(active.length ? [label(`Active (${active.length})`), ...active.map((j) => this.cronRow(t, `cr-a-${j.id || j.name}`, j, now))]
        : [this.empty(t, "clock", "No active cron jobs for this profile.")]),
      ...(paused.length ? [label(`Paused (${paused.length})`), ...paused.map((j) => this.cronRow(t, `cr-p-${j.id || j.name}`, j, now))] : []),
      hint,
    ];
  }

  /** One cron job: its name, its schedule, how soon it runs next, when it last ran and how it ended. */
  cronRow(t, key, j, now) {
    const st = String(j.status ?? "").toLowerCase();
    const good = ["ok", "success", "done", "completed"].includes(st);
    const bad = ["error", "failed", "failure", "timeout", "timed out"].includes(st);
    const color = good ? t.done : bad ? t.blocked : t.muted;
    const line2 = [
      j.sched && div().flex_none().child(j.sched),
      j.enabled && j.next && div().flex_none().text_color(t.accent).child(until(j.next, now)),
      j.last && div().flex_none().tooltip(`Last run ${fullTime(j.last)}`).child(`ran ${ago(j.last, now)}`),
    ].filter(Boolean);
    return v_flex().id(key).flex_none().px(12).py(9).gap(3).rounded(10).bg(t.surface)
      .when(Boolean(j.deliver), (el) => el.tooltip(`Deliver: ${j.deliver}`))
      .child(h_flex().w_full().gap(8).items_center()
        .child(div().flex_1().min_w(0).truncate().text_size(13).font_medium().text_color(j.enabled ? t.foreground : t.dim).child(j.name))
        .when(Boolean(j.status), (el) => el.child(div().flex_none().text_size(11.5).text_color(j.enabled ? color : t.dim).child(j.status))))
      .when(line2.length > 0, (el) => el.child(h_flex().w_full().min_w(0).gap(4).overflow_hidden().text_size(12).text_color(t.dim)
        .children(line2.flatMap((e, n) => (n ? [div().flex_none().child("·"), e] : [e])))));
  }

  memory(t, v) {
    const now = Date.now();
    const sources = this.memSources(v).map((s) => ({ ...s, items: M.entries(s.dir, s.on) }));
    const open = this.drill && sources.find((s) => s.key === this.drill);
    if (open) return this.memoryList(t, open, now);
    const [bot, ...projects] = sources;
    // A project shows as having none only once its folder was read; until then, or when it can't be, it keeps a row.
    const read = (s) => M.stateOf(s.dir, s.on) === "ok";
    const used = projects.filter((s) => s.items.length || !read(s)).sort((a, b) => (b.items[0]?.at ?? 0) - (a.items[0]?.at ?? 0));
    const empty = projects.filter((s) => !s.items.length && read(s));
    const recent = newest(sources, 5);
    const label = (text) => div().flex_none().mt(6).mb(2).px(2).text_size(12).text_color(t.dim).child(text);
    const note = (text) => div().flex_none().px(8).py(6).text_size(12.5).text_color(t.dim).child(text);
    return [
      label("Just learned"),
      ...recent.map((i) => this.memLine(t, `mr-${i.file}`, i, i.from, this.memRows.get(i.file), now)),
      ...(recent.length ? [] : [this.reading ? note("Reading…") : this.empty(t, "book-open", "Nothing yet. Claude saves what it learns by itself.")]),
      label(projects.length ? `This bot and ${projects.length} project${projects.length > 1 ? "s" : ""}` : "This bot"),
      this.sourceRow(t, bot, now),
      ...used.map((s) => this.sourceRow(t, s, now)),
      ...(empty.length ? [note(`No memories yet: ${empty.map((s) => s.label).join(", ")}`)] : []),
    ];
  }

  /** Whether the person can see this bot's tab now: the panel shows it and Herdr is in front. */
  seeingNow(v) { return Boolean(v) && this.part === "work" && workShown() && Boolean(window()?.active); }

  /** The tabs' unread dots and the rows' dots (core.js seenNow, newRows, memNews): what is seen
   *  counts as seen as it changes; coming to a tab dots the rows that were news (Memory's: new or
   *  edited, by each file's content sum); leaving it clears them and counts it seen up to then.
   *  Memory's folders are brought up to date first (memory.js refresh: every 30 s while the panel
   *  shows, and at once on coming to or leaving Memory). Each draw and every 2 s. */
  dots(v, cx) {
    if (checking()) return;
    const dirsOf = (b) => this.memSources(b).map((s) => s.dir), memOf = (b) => M.current(dirsOf(b), b.on);
    const seeMem = (id, b) => { const now = b && memOf(b); if (now) M.see(id, "mem", memSeen(now)); };
    if (v && workShown() && Date.now() - (this.polled ?? 0) > 30000) {
      this.polled = Date.now();
      cx.spawn(async (cx) => { await M.refresh(v.id, dirsOf(v), v.on); cx.notify(); });
    }
    const cur = { id: v?.id ?? null, tab: this.tab === "work" ? "tasks" : this.tab === "memory" ? "mem" : "cron", seeing: this.seeingNow(v) };
    const step = seenNow(this.seeing, cur), tasksOf = (id) => { const b = B.view(id); return b ? tasksSeen(b.items) : undefined; };
    this.seeing = cur;
    if (step.leave) { this.rows = new Set(); this.memRows = new Map(); }
    if (step.enter?.tab === "tasks") this.rows = new Set(newRows("tasks", M.seenOf(cur.id, "tasks"), tasksOf(cur.id)));
    if (step.enter?.tab === "mem") {
      const id = cur.id, want = `${id}|mem`;
      this.memEntering = want;
      cx.spawn(async (cx) => {
        await M.refresh(id, dirsOf(v), v.on, true);
        if (this.memEntering !== want) return;
        if (this.seeing?.seeing && this.seeing.id === id && this.seeing.tab === "mem") this.memRows = memNews(M.seenOf(id, "mem"), memOf(v));
        seeMem(id, v);
        this.memEntering = null; cx.notify();
      });
    }
    for (const m of step.mark) {
      if (m.tab === "tasks") { const now = tasksOf(m.id); if (now) M.see(m.id, "tasks", now); continue; }
      const left = !(cur.seeing && m.id === cur.id && m.tab === cur.tab), b = B.view(m.id);
      if (left && b) { if (this.memEntering?.startsWith(`${m.id}|`)) this.memEntering = null; cx.spawn(async (cx) => { await M.refresh(m.id, dirsOf(b), b.on, true); seeMem(m.id, b); cx.notify(); }); }
      else if (!left && !this.memEntering) seeMem(m.id, b);
    }
    // A bot met for the first time: all it has counts as seen.
    if (v && M.seenOf(v.id, "tasks") === undefined) M.see(v.id, "tasks", tasksSeen(v.items));
    if (v && M.seenOf(v.id, "mem") === undefined) seeMem(v.id, v);
  }

  workPanel(t, cx) {
    // The clicked bot (herdr-claude-bot.open), every panel instance: quiet (a bot of another machine, from
    // the Other machines list) only this panel shows it here, the machine in view stays as it is.
    const oq = shared("herdr-claude-bot.open");
    if (oq?.id && oq.at && B.get(oq.id)) {
      const seen = oq.quiet ? this.quietAt : this.openAt;
      if (oq.at !== seen) {
        if (oq.quiet) this.quietAt = oq.at; else this.openAt = oq.at;
        this.id = oq.id; this.here = B.shownBot(); this.said = null;
      }
    }
    const all = B.list(), here = B.shownBot();
    if (here && here !== this.here) { this.id = here; this.said = null; }
    this.here = here;
    if (!B.get(this.id)) this.id = all[0]?.id ?? null;
    const v = this.id ? B.view(this.id) : null;
    const hermesBot = Boolean(v) && harnessOf(v.cfg) === "hermes";
    if (v && this.tab === "cron" && !hermesBot) this.tab = "work"; // a Claude bot has no Hermes cron tab
    if (!checking()) { this.syncMemory(v, cx); this.dots(v, cx); this.syncCron(v, cx); }
    // Nothing read yet (the module just loaded): blank for a moment, not "No bots yet"; then says so,
    // and a read that takes too long can be started again.
    if (!v && !B.ready()) return this.notRead(t);
    if (!v) return v_flex().size_full().bg(t.canvas).items_center().justify_center().gap(10).text_color(t.dim).child(icon("bot-message-square", 24, t.dim)).child(div().text_size(13).child("No bots yet.")).child(this.button(t, "first", "New bot", () => newBot(), true));
    // A tab with news gets a dot, except the one the person sees now.
    const dotOn = (tab) => !(this.seeing?.seeing && this.seeing.id === v.id && this.seeing.tab === tab) && unread(tab, M.seenOf(v.id, tab), tab === "tasks" ? tasksSeen(v.items) : M.current(this.memSources(v).map((s) => s.dir), v.on));
    const seg = (id, label, dot) => div().id(`seg-${id}`).h(26).px(10).gap(6).flex().items_center().rounded(6).cursor_pointer().text_size(12.5).text_color(this.tab === id ? t.foreground : t.muted).when(this.tab === id, (el) => el.bg(t.raised))
      .on_click((_e, cx) => { this.tab = id; this.dots(v, cx); cx.notify(); }).child(label).when(dot, (el) => el.child(div().size(6).flex_none().rounded(3).bg(t.done)));
    const off = v.status === "off", dot = faceDot({ starting: B.isStarting(v.id), needs: v.needs, working: v.working, status: v.status });
    const subs = (n) => `${n} sub-agent${n > 1 ? "s" : ""}`;
    const state = off ? "Not running" : v.status === "blocked" ? "Needs you" : v.working ? `Working · ${subs(v.working)}` : v.status === "working" ? "Working" : v.status === "done" ? "Done" : "Idle";
    // On Memory, what was news when the person came to it: "2 new, 3 edited".
    const unseen = this.tab === "memory" ? newsText(this.memRows.values()) : "";
    return v_flex().size_full().min_h(0).bg(t.canvas).text_color(t.foreground)
      .child(h_flex().flex_none().h(56).pl(6).pr(12).gap(6).items_center().border_b(1).border_color(t.border)
        .child(h_flex().id("hd-edit").min_w(0).gap(10).items_center().pl(8).pr(12).py(6).rounded(9).cursor_pointer().hover((s) => s.bg(t.hover)).tooltip("Edit name and picture")
          .on_click(() => editOf(v.id))
          .child(div().relative().child(face(v.look, 30))
            .when(Boolean(dot), (el) => el.child(div().absolute().right(-2).bottom(-2).size(9).rounded(5).border_2().border_color(t.canvas).bg(dotColor(t, dot)))))
          .child(v_flex().min_w(0)
            .child(div().truncate().text_size(13).font_semibold().child(v.name))
            .child(div().truncate().text_size(12).text_color(v.needs ? t.blocked : v.working || v.status === "working" ? t.working : v.status === "done" ? t.done : t.dim)
              .child(unseen ? `${state} · ${unseen}` : state))))
        .child(div().flex_1()).child(seg("work", v.needs ? `Tasks ${v.needs}` : "Tasks", dotOn("tasks"))).child(seg("memory", "Memory", dotOn("mem")))
        .when(hermesBot, (el) => el.child(seg("cron", "Cron")))
        .child(this.small(t, "more", "ellipsis", "More", () => moreOf(v.id))))
      .child(v_flex().id("bot-body").flex_1().min_h(0).p(12).gap(8).overflow_y_scrollbar().children(this.tab === "work" ? this.work(t, v) : this.tab === "cron" ? this.cronView(t, v) : this.memory(t, v)))
      .when(Boolean(this.undo) && this.undo.id === v.id && this.tab === "work", (el) => el.child(this.undoBar(t)));
  }

  /** The bots not read yet: blank for 3 s (a read takes well under a second), then "Reading your
   *  bots…", and after 20 s a way to read again (B.retry). */
  notRead(t) {
    const waited = Date.now() - (this.bornAt ?? Date.now());
    if (waited < 3000) return div().size_full().bg(t.canvas);
    const slow = waited > 20000;
    return v_flex().size_full().bg(t.canvas).items_center().justify_center().gap(10).text_color(t.dim)
      .child(icon(slow ? "circle-alert" : "bot-message-square", 24, t.dim))
      .child(div().text_size(13).child(slow ? "Your bots are taking long to read." : "Reading your bots…"))
      .when(slow, (el) => el.child(this.button(t, "reread", "Try again", (_e, cx) => {
        this.bornAt = Date.now(); B.retry();
        cx.spawn(async (cx) => { await B.tick(this, cx, true); cx.notify(); }); cx.notify();
      })));
  }

  listPart(t) {
    const here = B.shownBot();
    return v_flex().size_full().min_h(0).p(8).gap(1).bg(t.chrome ?? t.surface)
      .child(h_flex().flex_none().h(28).px(8).items_center().text_size(12.5).text_color(t.dim).child(div().flex_1().child("Bots")).child(this.small(t, "l-new", "plus", "New bot", () => newBot())))
      .children(B.list().map((b) => {
        const v = B.view(b.id);
        return h_flex().id(`l-${b.id}`).flex_none().h(34).px(8).gap(8).items_center().rounded(7).cursor_pointer().text_size(13).when(here === b.id, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => cx.spawn(async (cx) => B.open(b.id, cx)))
          .on_mouse_down("right", () => botMenu(b.id, (shared("herdr-claude-bot.bots") ?? []).find((x) => x.id === b.id)?.rows?.some((c) => !c.open && !c.closing)))
          .child(face(b.look, 22)).child(div().flex_1().min_w(0).truncate().child(b.name))
          .when(v.needs > 0, (el) => el.child(div().flex_none().text_size(12).text_color(t.blocked).child("Needs you")));
      }))
      .when((shared("herdr-claude-bot.removed") ?? 0) > 0, (el) => el.child(removedRow(t, "l-removed")));
  }

  /** The Hermes profiles on the machine the new bot will be made on (for the Profile picker). */
  loadProfiles(cx) {
    cx.spawn(async (cx) => {
      const p = await B.profilesOn(this.machine).catch(() => ["default"]);
      this.profiles = p.length ? p : ["default"];
      if (!this.profiles.includes(this.profile)) this.profile = "default";
      cx.notify();
    });
  }

  /** The machines the bot's machine's hc reaches (for offering their projects too). */
  loadReach(cx) {
    this.reach = null;
    cx.spawn(async (cx) => {
      const names = await B.reachableFrom(this.machine).catch(() => []);
      this.reach = names.filter((n) => n && n !== this.machine);
      cx.notify();
    });
  }

  /** The folders to offer as projects: the Herdr spaces of the machine it is made on (and, when its hc
   *  reaches other machines, those machines' spaces, marked <machine>:<path>), then any other folder picked. */
  projectChoices() {
    const pathKey = (p) => p.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
    const key = projKey, out = [], seen = new Set(), own = B.root(this.machine), reach = new Set(this.reach ?? []);
    for (const sp of spaces()) {
      const m = sp.machine ?? null;
      if (!sp.folder) continue;
      if (m === this.machine) {
        // Not the bots' own space (its folder is under ~/.herdr-claude-bot).
        if ((own && pathKey(sp.folder).startsWith(pathKey(own))) || seen.has(key({ path: sp.folder, machine: null }))) continue;
        seen.add(key({ path: sp.folder, machine: null })); out.push({ path: sp.folder, name: sp.name, machine: null });
      } else if (reach.has(m)) {
        if (seen.has(key({ path: sp.folder, machine: m }))) continue;
        seen.add(key({ path: sp.folder, machine: m })); out.push({ path: sp.folder, name: sp.name, machine: m });
      }
    }
    for (const p of this.projects) { const k = key(p); if (!seen.has(k)) { seen.add(k); out.push({ path: p.path, name: base(p.path), machine: p.machine ?? null }); } }
    return { out, key };
  }

  dialog(t) {
    const close = () => closeOverlay(props().overlay);
    const name = this.name.value().trim(), purpose = this.purpose.value().trim();
    const handle = this.handleIn.value().trim(), bad = handleError(handle, this.taken.taken, this.taken.terms);
    const ready = Boolean(name) && !bad;
    const make = (_e, cx) => {
      if (this.busy || !ready) return;
      this.busy = true; this.error = null; cx.notify();
      cx.spawn(async (cx) => {
        try {
          const id = await B.create({ name: this.name.value(), handle, purpose: this.purpose.value(), projects: this.projects, limit: this.limit, harness: this.harness, profile: this.profile, ...this.look, on: this.machine });
          setShared("herdr-claude-bot.open", { id, at: Date.now() });
          close();
        } catch (e) { this.busy = false; this.error = String(e?.message ?? e); cx.notify(); }
      });
    };
    const label = (text) => div().mt(3).text_size(12).font_medium().text_color(t.muted).child(text);
    // A choice chip (Agent, Machine, Hermes profile).
    const pill = (id, text, on, act) => h_flex().id(id).h(26).px(9).gap(6).items_center().rounded(13).border_1().cursor_pointer().text_size(12)
      .border_color(on ? t.accent + "66" : t.border).bg(on ? t.accent + "1f" : t.surface).text_color(on ? t.foreground : t.muted)
      .hover((s) => s.border_color(t.accent + "99").text_color(t.foreground))
      .on_click(act).child(text);
    const mlist = [{ id: null, name: "This computer" }, ...machines().filter((m) => m.name && m.layout === "ready").map((m) => ({ id: m.name, name: m.name }))];
    const pickMachine = (m) => (_e, cx) => {
      if (this.machine === m) return;
      this.machine = m; this.taken = { taken: [], terms: [] }; this.projects = []; this.lit = "machine";
      cx.spawn(async (cx) => { this.taken = await B.takenHandles(this.machine); cx.notify(); });
      this.loadProfiles(cx); this.loadReach(cx);
      cx.notify();
    };
    const step = (id, text, by) => div().id(id).w(22).h_full().flex().items_center().justify_center().cursor_pointer().text_color(t.muted).hover((s) => s.text_color(t.foreground))
      .on_click((_e, cx) => { this.limit = Math.min(9, Math.max(1, this.limit + by)); this.lit = "limit"; cx.notify(); }).child(text);
    // Projects: the Herdr spaces as chips to tick; any other folder through "Other folder…".
    const { out: choices, key } = this.projectChoices();
    const picked = new Set(this.projects.map(key));
    const chip = (c, n) => {
      const on = picked.has(key(c));
      return h_flex().id(`pj-${n}`).h(30).pl(6).pr(10).gap(7).items_center().rounded(15).border_1().cursor_pointer().text_size(13).tooltip(c.machine ? `${c.machine}:${c.path}` : c.path)
        .border_color(on ? t.accent + "66" : t.border).bg(on ? t.accent + "1f" : t.surface).hover((s) => s.border_color(t.accent + "99"))
        .on_click((_e, cx) => {
          this.projects = on ? this.projects.filter((p) => key(p) !== key(c)) : [...this.projects, { path: c.path, machine: c.machine }];
          this.lit = "projects"; cx.notify();
        })
        .when(on, (el) => el.child(div().size(14).rounded(7).bg(t.accent).flex().items_center().justify_center().child(icon("check", 9, t.background))))
        .when(Boolean(c.machine), (el) => el.child(div().text_size(11).text_color(t.dim).child(`${c.machine}:`)))
        .child(badge(c.name)).child(div().max_w(180).truncate().child(c.name));
    };
    // Wrong (and not empty): the field turns red and says why, in place of where it will be.
    const wrong = handle && bad;
    const handleField = [
      h_flex().mt(2).gap(8).items_center()
        .child(div().flex_1().text_size(12).font_medium().text_color(t.muted).child("Handle"))
        .child(h_flex().gap(5).items_center().text_size(11.5).text_color(t.muted).child(icon("lock", 11)).child("can’t change later")),
      h_flex().h(32).px(10).items_center().rounded(7).border_1().bg(t.surface)
        .border_color(wrong ? t.blocked : this.lit === "handle" ? t.accent : t.border)
        .child(Input.new(this.handleIn).flex_1().h(30).text_size(13).font_family(mono()).text_color(t.foreground)),
      wrong ? div().text_size(11.5).text_color(t.blocked).child(bad)
        : h_flex().gap(8).items_center().min_w(0)
          .child(div().min_w(0).truncate().text_size(11.5).font_family(mono()).text_color(t.dim).child(B.botPathOf(this.machine, handle))),
    ];
    const left = v_flex().flex_1().min_w(0)
      // Its face and its name.
      .child(h_flex().px(16).pt(10).pb(4).gap(14).items_center()
        .child(div().id("nb-face").relative().cursor_pointer().tooltip("Pick its picture").on_click((_e, cx) => { this.picking = true; cx.notify(); })
          .child(face(this.look, 56)).child(div().absolute().right(-4).bottom(-4).size(18).rounded(9).bg(t.raised).border_1().border_color(t.border).flex().items_center().justify_center().child(icon("pencil", 10, t.foreground))))
        .child(v_flex().flex_1().min_w(0).gap(5)
          .child(div().border_b(1).border_color(this.lit === "name" ? t.accent : t.border)
            .child(Input.new(this.name).w_full().h(30).text_size(19).font_semibold().text_color(t.foreground)))))
      .child(v_flex().px(16).pt(4).pb(10).gap(5)
        .children(handleField)
        .child(h_flex().flex_wrap().gap(6).items_center()
          .child(label("Agent"))
          .child(pill("ag-claude", "Claude Code", this.harness === "claude", (_e, cx) => { this.harness = "claude"; cx.notify(); }))
          .child(pill("ag-hermes", "Hermes", this.harness === "hermes", (_e, cx) => { this.harness = "hermes"; cx.notify(); }))
          .when(this.harness === "hermes", (el) => el.child(div().ml(6).text_size(12).font_medium().text_color(t.muted).child("Profile"))
            .children(this.profiles.map((p) => pill(`pf-${p}`, p, this.profile === p, (_e, cx) => { this.profile = p; cx.notify(); })))))
        .child(h_flex().flex_wrap().gap(4).items_center()
          .child(label("Machine (host of the bot)"))
          .children(mlist.map((m) => pill(`mc-${m.id ?? "here"}`, m.name, this.machine === m.id, pickMachine(m.id)))))
        .child(label("What it is for"))
        .child(div().px(10).py(6).rounded(7).border_1().border_color(this.lit === "purpose" ? t.accent : t.border).bg(t.surface)
          .child(Textarea.new(this.purpose).w_full().text_size(13).text_color(t.foreground)))
        .child(label("Projects of this machine"))
        .child(div().flex().flex_wrap().gap(6)
          .children(choices.filter((c) => !c.machine).map((c) => chip(c, choices.indexOf(c))))
          // The system's folder picker sees this computer only.
          .when(!this.machine, (el) => el.child(h_flex().id("pj-other").h(30).px(10).gap(6).items_center().rounded(15).border_1().border_dashed().border_color(t.border).cursor_pointer().text_size(13).text_color(t.muted)
            .hover((s) => s.text_color(t.foreground).bg(t.hover))
            .on_click((_e, cx) => { this.lit = "projects"; cx.spawn(async (cx) => { const p = await pickFolder({ prompt: "Add" }); const proj = { path: p, machine: null }; if (p && !this.projects.some((x) => key(x) === key(proj))) this.projects.push(proj); cx.notify(); }); })
            .child(icon("plus", 13)).child("Other folder…"))))
        .child(h_flex().mt(3).gap(6).items_center().min_w(0)
          .child(div().text_size(12).font_medium().text_color(t.muted).child("Projects of other machines"))
          .child(div().min_w(0).truncate().text_size(10.5).text_color(t.dim).child(
            (this.reach?.length ?? 0) > 0
              ? "only the ones this machine's hc reaches (hc machine ls)"
              : "only when this machine's hc reaches other machines (hc machine ls)")))
        .when(choices.some((c) => c.machine), (el) => el.child(div().flex().flex_wrap().gap(6)
          .children(choices.filter((c) => c.machine).map((c) => chip(c, choices.indexOf(c))))))
        // 6: the limit reads as the line it writes.
        .child(h_flex().mt(2).gap(8).items_center().text_size(13).text_color(t.muted)
          .child("Up to")
          .child(h_flex().h(24).px(2).gap(4).items_center().rounded(6).border_1().border_color(this.lit === "limit" ? t.accent : t.border).text_color(t.foreground)
            .child(step("lim-", "−", -1)).child(div().w(14).flex().justify_center().child(String(this.limit))).child(step("lim+", "+", 1)))
          .child("sub-agents at once")));
    // 3: the picture picker opens from the face, over the form, which stays where it is.
    const pop = div().id("nb-pick").absolute().left(16).top(138).w(360).p(12).rounded(12).border_1().border_color(t.input).bg(t.popover).shadow_lg()
      .on_mouse_down_out((_e, cx) => { this.picking = false; cx.notify(); })
      .child(this.picker(t, this.look, (change, cx) => { this.look = { ...this.look, ...change }; if (change.avatar) this.picking = false; cx.notify(); }, 38));
    return v_flex().id("bot-new").relative().w_full().rounded(12).border_1().border_color(t.input).bg(t.popover).text_color(t.foreground).overflow_hidden()
      .on_key_down((e, cx) => {
        if (e.key === "escape") { if (this.picking) { this.picking = false; cx.notify(); } else close(); }
        else if (e.key === "enter" && (e.modifiers?.control || e.modifiers?.platform)) make(e, cx);
      })
      .child(h_flex().h(48).px(16).gap(8).items_center().border_b(1).border_color(t.border).text_size(14).font_medium()
        .child(icon("bot-message-square", 15, t.muted)).child("New bot").child(div().flex_1()).child(this.small(t, "bx", "x", "Close", close)))
      .child(h_flex().items_start().child(left).child(this.preview(t, name, purpose)))
      // 7: Make is faint until it has a name and a handle; the left says how to make it from the keyboard.
      .child(h_flex().h(56).px(16).gap(10).items_center().border_t(1).border_color(t.border)
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(this.error ? t.blocked : t.dim).child(this.error ?? "Ctrl+Enter makes it"))
        .child(this.button(t, "cancel", "Cancel", close))
        .child(this.button(t, "make", this.busy ? "Making…" : "Make and start", make, true).when(!ready, (el) => el.opacity(0.4).cursor_default())))
      .when(Boolean(this.picking), (el) => el.child(pop));
  }

  /** The CLAUDE.md the new bot starts with, as it will be written; the part being filled in is lit. */
  preview(t, name, purpose) {
    const text = starterClaude({ name: name || "Name", purpose, projects: this.projects, limit: this.limit }).replace(/\n+$/, "");
    const [head, ...sections] = text.split(/\n(?=## )/);
    const [title, ...rest] = head.split("\n");
    const parts = [["name", title], ["purpose", rest.join("\n").trim()], ...sections.map((s) => [/^## Projects/.test(s) ? "projects" : "limit", s.trim()])];
    return v_flex().w(320).flex_none().self_stretch().border_l(1).border_color(t.border).bg(t.surface)
      .child(h_flex().h(36).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border).text_size(12.5).text_color(t.muted)
        .child(icon("file-text", 14, t.muted)).child(this.harness === "hermes" ? "AGENTS.md" : "CLAUDE.md").child(div().flex_1()).child(div().text_size(11.5).text_color(t.dim).child("what the bot reads first")))
      .child(v_flex().px(14).py(12).gap(10).text_size(12)
        .children(parts.map(([key, body]) => v_flex().px(12).mx(-14).py(2).border_l(2).font_family(mono()).border_color(this.lit === key ? t.accent : "#00000000").when(this.lit === key, (el) => el.bg(t.accent + "1f"))
          // Blank lines are left out: the gaps between parts stand for them. What it is for wraps; paths are cut.
          .children(body.split("\n").filter(Boolean).map((l) => div().min_h(18).when(key !== "purpose", (el) => el.truncate()).text_color(/^#/.test(l) ? t.foreground : t.muted).when(/^#/.test(l), (el) => el.font_semibold()).child(l)))))
        .child(div().text_size(11.5).text_color(t.dim).child("Change it later by telling the bot.")));
  }

  moreMenu(t) {
    const id = props().id, close = () => closeOverlay(props().overlay);
    const row = (key, name, label, act, color) => menuRow(t, key, name, label, () => { act(); close(); }, color);
    return menuBox(t, "bot-more").track_focus(this.handle)
      .on_key_down((e) => { if (e.key === "escape") close(); })
      .child(row("mo-chat", "message-square-plus", "New chat", () => chatOf(id)))
      .child(row("mo-claude", "file-text", B.get(id)?.cfg?.harness === "hermes" ? "Open AGENTS.md" : "Open CLAUDE.md", () => openFile(`${B.dirOf(id)}/${B.get(id)?.cfg?.harness === "hermes" ? "AGENTS.md" : "CLAUDE.md"}`, this.on)))
      // The system's file manager sees this computer only.
      .when(!this.on, (el) => el.child(row("mo-dir", "folder-open", "Open its folder", () => openFolder(B.dirOf(id)))));
  }

  menu(t) {
    const id = props().id, close = () => closeOverlay(props().overlay);
    const closed = ((shared("herdr-claude-bot.bots") ?? []).find((b) => b.id === id)?.rows ?? []).some((c) => !c.open && !c.closing);
    const row = (key, name, label, color, act) => menuRow(t, key, name, label, () => { act(); close(); }, color);
    return menuBox(t, "bot-menu").track_focus(this.handle)
      .on_key_down((e) => { if (e.key === "escape") close(); })
      .child(row("bm-show", "external", "Show", null, () => setShared("herdr-claude-bot.open", { id, at: Date.now() })))
      .child(row("bm-chat", "message-square-plus", "New chat", null, () => chatOf(id)))
      .child(row("bm-edit", "pencil", "Edit…", null, () => editOf(id)))
      // Its closed chats off the list at once (Claude keeps them: /resume still finds them).
      .when(closed, (el) => el.child(row("bm-forget", "x", "Clear closed chats", null, () => setShared("herdr-claude-bot.forget", { id, chat: "*", at: Date.now() }))))
      .child(row("bm-remove", "trash", "Remove…", t.ansi1, () => openOverlay({ mod: "herdr-claude-bot", kind: "dialog", frame: "none", width: 440, props: { part: "remove", id } })));
  }

  /** An open chat's row's menu (the sidebar's right click): Make main (not on the main's own row),
   *  Rename… and Close, which do what the tab's own do (Herdr's rename asks the name; its close). */
  chatMenu(t) {
    const { id, chat, tab, main } = props(), close = () => closeOverlay(props().overlay);
    const row = (key, name, label, act, color) => menuRow(t, key, name, label, () => { act(); close(); }, color);
    return menuBox(t, "chat-menu").track_focus(this.handle)
      .on_key_down((e) => { if (e.key === "escape") close(); })
      .child(main ? menuRowOff(t, "cm-main", "pin", "Make main") : row("cm-main", "pin", "Make main", () => setShared("herdr-claude-bot.main", { id, chat, at: Date.now() })))
      .child(row("cm-rename", "pencil", "Rename…", () => run("tab.rename", { id: tab })))
      .child(menuLine(t))
      .child(row("cm-close", "x", "Close", () => run("tab.close", { id: tab })));
  }

  save(cx) {
    const id = props().id, name = this.newName.value().trim();
    if (!name || this.busy || !this.draft) { if (!name) { this.error = "Give it a name."; cx.notify(); } return; }
    this.busy = true; this.error = null; cx.notify();
    cx.spawn(async (cx) => {
      try { await B.update(id, { name, ...this.draft }); closeOverlay(props().overlay); }
      catch (e) { this.busy = false; this.error = String(e?.message ?? e); cx.notify(); }
    });
  }

  /** Edit: on the left how it will look (in the sidebar, on the panel), on the right its name, picture and colour.
   *  Nothing changes until Save. */
  editDialog(t) {
    const id = props().id, s = this.known, close = () => closeOverlay(props().overlay);
    const b = B.get(id) ?? (s ? { name: s.name, folder: splitKey(id).name, look: { avatar: s.avatar, color: s.color } } : null);
    const look = this.draft ?? b?.look, name = this.newName.value().trim() || b?.name || "";
    const label = (text) => div().mt(4).text_size(11.5).font_medium().text_color(t.dim).child(text);
    const cap = (text) => div().w_full().mt(6).text_size(11.5).text_color(t.dim).child(text);
    const root = v_flex().id("bot-edit").w_full().rounded(12).border_1().border_color(t.input).bg(t.popover).text_color(t.foreground).overflow_hidden()
      .on_key_down((e) => { if (e.key === "escape" && !this.busy) close(); })
      .child(h_flex().h(48).px(16).gap(8).items_center().border_b(1).border_color(t.border).text_size(14).font_medium()
        .child(icon("pencil", 14, t.muted)).child("Edit bot").child(div().flex_1()).child(this.small(t, "ex", "x", "Close", close)));
    if (!b || !look) return root.child(div().p(16).text_size(13).text_color(t.dim).child(this.ready ? "This bot is gone." : "One moment…"));
    const dir = B.dirOf(id);
    return root
      .child(h_flex().items_start()
        .child(v_flex().w(200).flex_none().self_stretch().px(16).py(18).gap(8).items_center().border_r(1).border_color(t.border).bg(t.surface)
          .child(face(look, 96)).child(div().w_full().text_center().truncate().text_size(16).font_semibold().child(name))
          .child(cap("In the sidebar"))
          .child(h_flex().w_full().px(9).py(7).gap(9).items_center().rounded(8).bg(t.chrome ?? t.canvas)
            .child(face(look, 28)).child(v_flex().min_w(0).child(div().truncate().text_size(13).child(name)).child(div().text_size(11.5).text_color(t.muted).child("Idle")))))
        .child(v_flex().flex_1().min_w(0).px(16).py(14).gap(8)
          .child(label("NAME"))
          .child(h_flex().h(34).px(10).items_center().rounded(7).border_1().border_color(t.border).bg(t.surface)
            .child(Input.new(this.newName).flex_1().h(32).text_size(13).text_color(t.foreground)))
          .child(label("PICTURE"))
          .child(this.picker(t, look, (change, cx) => { this.draft = { ...look, ...change }; cx.notify(); }, 44))))
      .child(h_flex().h(56).px(16).gap(8).items_center().border_t(1).border_color(t.border)
        .child(div().id("ed-dir").flex_1().min_w(0).truncate().text_size(11.5).font_family(settings().font_family ?? "JetBrains Mono").cursor_pointer()
          .text_color(this.error ? t.blocked : t.dim).when(!this.on, (el) => el.hover((s) => s.text_color(t.foreground)).on_click(() => openFolder(dir)))
          .tooltip(this.on ? `Its folder on ${this.on}: it keeps this name.` : "Its folder: it keeps this name. Click to open it.")
          .child(this.error ?? B.botPathOf(this.on, b.folder)))
        .child(this.button(t, "ed-cancel", "Cancel", () => { if (!this.busy) close(); }))
        .child(this.button(t, "ed-save", this.busy ? "Saving…" : "Save", (_e, cx) => this.save(cx), true)));
  }

  /** Recently removed: each removed bot with when, and how many memories it would lose; Restore,
   *  and a red trash icon that asks once more ("Delete forever?") before it deletes. Deleting moves
   *  its folder and Claude's folder for it to the Recycle Bin. Closes when none are left. */
  removedDialog(t) {
    const close = () => closeOverlay(props().overlay), now = Date.now();
    const act = (name, work) => (_e, cx) => {
      if (this.busy) return;
      this.busy = name; this.error = null; this.armed = null; cx.notify();
      cx.spawn(async (cx) => {
        try { await work(); this.gone = await B.removedList(removedOn()); if (!this.gone.length) { close(); return; } }
        catch (e) { this.error = String(e?.message ?? e); }
        this.busy = null; cx.notify();
      });
    };
    const arm = (name) => (_e, cx) => {
      this.armed = name; cx.notify();
      cx.timer.after(4000, (cx) => { if (this.armed === name) { this.armed = null; cx.notify(); } });
    };
    const row = (r) => h_flex().id(`rr-${r.key}`).flex_none().h(54).px(8).gap(10).items_center().rounded(8).hover((s) => s.bg(t.hover))
      .child(face(r.look, 30))
      .child(v_flex().flex_1().min_w(0)
        .child(div().truncate().text_size(13).font_medium().child(r.title))
        .child(div().truncate().text_size(12).text_color(t.dim).child(`${r.on ? `${r.on} · ` : ""}Removed ${ago(r.at, now) || "just now"} · ${r.memories ? `${r.memories} memor${r.memories === 1 ? "y" : "ies"}` : "no memories"}`)))
      .child(this.button(t, `rr-back-${r.key}`, this.busy === r.key ? "…" : "Restore", act(r.key, () => B.restore(r.key))))
      .child(this.armed === r.key
        ? div().id(`rr-del-${r.key}`).h(28).px(11).flex().flex_none().items_center().rounded(7).cursor_pointer().text_size(12.5).font_semibold()
          .bg(t.blocked + "26").text_color(t.blocked).hover((s) => s.opacity(0.88)).on_click(act(r.key, () => B.purge(r.key))).child("Delete forever?")
        : div().id(`rr-del-${r.key}`).size(28).flex().flex_none().items_center().justify_center().rounded(7).cursor_pointer().text_color(t.blocked)
          .hover((s) => s.bg(t.blocked + "1f")).tooltip("Delete it for good").on_click(arm(r.key)).child(icon("trash", 14)));
    return v_flex().id("bot-removed").w_full().rounded(12).border_1().border_color(t.input).bg(t.popover).text_color(t.foreground).overflow_hidden().track_focus(this.handle)
      .on_key_down((e) => { if (e.key === "escape" && !this.busy) close(); })
      .child(h_flex().h(48).px(16).gap(10).items_center().border_b(1).border_color(t.border).text_size(14).font_semibold()
        .child(icon("trash", 15, t.muted)).child(div().flex_1().child("Recently removed"))
        .child(this.small(t, "rr-close", "close", "Close", () => { if (!this.busy) close(); })))
      // A fixed height (rows of 54 px, 2 between), up to six and a half rows so a cut one hints at more:
      // only a set height scrolls; max_h alone doesn't.
      .child(v_flex().id("rr-list").h(Math.min(Math.max(this.gone?.length ?? 1, 1) * 56 + 14, 6 * 56 + 42)).p(8).gap(2).overflow_y_scrollbar()
        .children(this.gone === null ? [div().px(8).py(10).text_size(13).text_color(t.dim).child("One moment…")]
          : this.gone.length ? this.gone.map(row) : [div().px(8).py(10).text_size(13).text_color(t.dim).child("Nothing removed.")]))
      .child(h_flex().h(52).px(16).items_center().border_t(1).border_color(t.border).text_size(12.5)
        .child(div().flex_1().min_w(0).text_color(this.error ? t.blocked : t.dim)
          .child(this.error ?? "Deleting moves it, and what Claude remembers for it, to the Recycle Bin.")));
  }

  removeDialog(t) {
    // Its name from the list the engine shares, at once: this copy's own read can be held up (a read
    // begun by a copy that closed, another machine that doesn't answer); remove needs only its key.
    const id = props().id, listed = (shared("herdr-claude-bot.bots") ?? []).find((x) => x.id === id);
    const b = B.get(id) ?? (listed ? { name: listed.name } : null), close = () => closeOverlay(props().overlay);
    const running = b ? B.stoppingWith(id) : [];
    const go = (_e, cx) => {
      if (this.busy || !b) return;
      this.busy = true; this.error = null; cx.notify();
      cx.spawn(async (cx) => {
        try { await B.remove(id); notify({ title: `${b.name} removed`, body: "Bring it back from Recently removed, under the bots.", level: "success" }); close(); }
        catch (e) { this.busy = false; this.error = String(e?.message ?? e); cx.notify(); }
      });
    };
    const line = (text) => div().text_size(13).text_color(t.muted).child(text);
    return v_flex().id("bot-remove").w_full().rounded(12).border_1().border_color(t.input).bg(t.popover).text_color(t.foreground).overflow_hidden().track_focus(this.handle)
      .on_key_down((e) => { if (e.key === "escape" && !this.busy) close(); })
      .child(v_flex().px(18).py(16).gap(8)
        .child(div().text_size(15).font_semibold().child(b ? `Remove ${b.name}?` : this.ready ? "This bot is already gone." : "One moment…"))
        .when(Boolean(b), (el) => el.child(line("Its conversation ends and it moves to Recently removed, under the bots, where you can bring it back. Your projects stay as they are.")))
        .when(running.length > 0, (el) => el.child(div().text_size(13).text_color(t.blocked).child(`${running.length === 1 ? "1 sub-agent stops" : `${running.length} sub-agents stop`} with it: ${running.slice(0, 6).join(", ")}${running.length > 6 ? ` and ${running.length - 6} more` : ""}`))))
      .child(h_flex().h(56).px(16).gap(8).items_center().border_t(1).border_color(t.border)
        .child(div().flex_1().min_w(0).text_size(12).text_color(t.blocked).child(this.error ?? ""))
        .child(this.button(t, "rm-cancel", b ? "Cancel" : "Close", () => { if (!this.busy) close(); }))
        .when(Boolean(b), (el) => el.child(div().id("rm-go").h(28).px(11).flex().flex_none().items_center().rounded(7).cursor_pointer().text_size(12.5).font_semibold().bg(t.blocked + "26").text_color(t.blocked)
          .hover((s) => s.opacity(0.88)).on_click(go).child(this.busy ? "Removing…" : "Remove"))));
  }

  render(cx) {
    const t = theme();
    if (this.part === "new") return this.dialog(t);
    if (this.part === "menu") return this.menu(t);
    if (this.part === "chatmenu") return this.chatMenu(t);
    if (this.part === "remove") return this.removeDialog(t);
    if (this.part === "edit") return this.editDialog(t);
    if (this.part === "more") return this.moreMenu(t);
    if (this.part === "removed") return this.removedDialog(t);
    if (!checking()) this.takeOpen(cx);
    // Each change of what runs redraws this: the list other mods show follows it at once, not at the next tick.
    if (!checking()) cx.spawn(async () => B.publishNow());
    return this.part === "engine" ? div() : this.part === "list" ? this.listPart(t) : this.workPanel(t, cx);
  }
}
