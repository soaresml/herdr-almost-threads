// The tab list: every Herdr tab as one line, the way agent harnesses list their work: the
// program icon, the title, its sub-agents, and its status (or how long ago it last changed).
// Sections: Pinned, the active list (newest return first, waiting-on-you first), Working, and
// Settled folded at the bottom. Grouped by space instead: each space a header with its tabs
// nested under it on a guide line, in Herdr's order; drag a space or a tab to reorder it.
// A card with a main agent offers New sub-agent on hover, and its sub-agent count opens them.
// One machine at a time: with another machine in use, the footer holds one segment per machine
// (a click shows it; the list also follows the shown tab when that moves to another machine), each
// other machine with its Approval count; everything listed is that machine's alone.
// props.part === "brand": the top row (window drag, sidebar toggle).
// Above the footer, only while there are any: "N without a tab", the terminals (agents or not) whose
// parent ended and whose tab is gone (strays.js); it opens threads-strays. This copy also keeps what that needs
// (watchStrays): each sub-agent's home tab as a label, and which missing parents are really gone.
import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { run, theme, props, window, shared, setShared, layout, openOverlay, setAgentOrder, nextCommand, checking, spaces, hc, terminals, machines } from "herdr";
import { VERSION, checkIfDue, available } from "./version.js";
import { threads, icon, programIcon, badge, spaceColor, ago, elapsed, openThread, find, ackTerminalDone, ICON, machineOf, machineList, machineName, machineState, placement, strays } from "./model.js";
import { STRAYS, machineOfAddress } from "./strays.js";
import { showPanel, panelShows, togglePanel, panelClosedByUser } from "./actions.js";

// One note per done turn, even when the App mounts more than one copy of this mod.
const DONE_TURN = {};
const DONE_NOTED = {};
/** Bare id when the address is on this computer (its alias is not a remote machine name);
 *  remote addresses keep the machine/ prefix. */
const hcRef = (address) => {
  const a = String(address ?? "");
  const m = a.includes("/") ? a.slice(0, a.lastIndexOf("/")) : "";
  const remotes = new Set(machines().map((x) => x.name).filter(Boolean));
  return m && !remotes.has(m) ? a.slice(a.lastIndexOf("/") + 1) : a;
};

// A bot's face as herdr-claude-bot draws it: its picture on a tile of its colour (an older engine sends neither).
const botFace = (b, size, t) => b.avatar
  ? div().size(size).flex_none().rounded(Math.round(size * 0.3)).bg((b.color ?? t.accent) + "33").flex().items_center().justify_center()
    .child(image(`mods/herdr-claude-bot/avatars/${b.avatar}.png`).size(Math.round(size * 0.9)))
  : div().size(size).flex_none().flex().items_center().justify_center().rounded(Math.round(size * 0.3)).bg(t.accent + "28").child(icon("bot-message-square", Math.round(size * 0.55), t.accent));
// herdr-claude-bot's chat colours: "online" (live, free for more) has no theme key: ansi2.
const toneColor = (t, tone) => tone === "online" ? t.ansi2 : t[tone];
/** Its face with herdr-claude-bot's dot for it at the bottom right (`dot`: core.js faceDot; none
 *  while it is being started or isn't running, or from an older engine). `listed`: its chats are
 *  listed under it, whose dots say "online" already: then only working and blocked show. */
const botFaceDot = (b, size, t, listed = false) => div().relative().flex_none().child(botFace(b, size, t))
  .when(Boolean(b.dot) && !(listed && b.dot === "online"), (el) => el.child(div().absolute().right(-2).bottom(-2).size(9).rounded(5).border_2().border_color(t.chrome).bg(toneColor(t, b.dot) ?? t.dim)));
/** Whether a bot's chats are listed under it: not while its main is its only one (its face's dot
 *  says how that one is). Its closed chats listed keep them shown, and so does an Undo of one. */
const listsChats = (b, undo) => (b.rows ?? []).filter((c) => c.open).length > 1 || (b.rows ?? []).some((c) => !c.open) || undo?.bot === b.id;

const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;
function toggleSidebar() {
  const width = find(layout(), "sidebar")?.size?.px;
  if (!narrow()) setShared("threads.sidebar.width", width);
  run("layout.resize", { id: "sidebar", px: narrow() ? (shared("threads.sidebar.width") ?? 288) : window()?.platform === "macos" ? 76 : 52 });
}

// The New thread dialog (threads-new); `{ add: true }` opens it on Add project.
export function newThread(extra = {}) {
  openOverlay({ mod: "threads-new", kind: "dialog", frame: "none", width: 560, props: extra });
}

// A press becomes a drag past 4 px; the others slide aside in 160 ms, as the header's strip does.
const DRAG_START_PX = 4;
const SLIDE = { duration: 160, easing: "ease-out" };
const GAP = { tab: 1, space: 2 };

const STATUS = {
  blocked: { label: "Approval", icon: "shield-alert", color: (t) => t.blocked },
  done: { label: "Done", icon: "circle-check", color: (t) => t.done },
};

export default class Sidebar extends View {
  /** The parent's hand-off made for us: a live child agent that reported done. hc only types a note
   *  into the parent when a child exits, and an interactive agent (pi, Claude…) stays alive after
   *  its turn; without this its parent would never know. The note is hc's own text, so the parent
   *  reads it like an exit note; its screen stays (hc read). One per address, per turn. */
  watchChildDone(cx) {
    if (this.doneNoted === undefined) { this.doneNoted = DONE_NOTED; this.turnAt = DONE_TURN; return; } // first ticks: what was already done is old
    for (const k of terminals()) {
      if (k.state !== "live" || !k.parent || !k.program?.agent) continue;
      const nu = k.turn ?? k.reported ?? 0, prev = DONE_TURN[k.address];
      DONE_TURN[k.address] = nu;
      if (prev === undefined || prev === nu || k.status !== "done") continue;
      if (DONE_NOTED[k.address] === nu) continue;
      DONE_NOTED[k.address] = nu;
      // Parent on this computer: bare id (hc here does not resolve this machine's own name).
      const ref = hcRef(k.address);
      const name = k.name ? `${ref} ${k.name}` : ref;
      const text = `<hc>${name} finished its turn. Read: hc read ${ref}</hc>`;
      const parent = hcRef(k.parent);
      cx.spawn(async (cx) => { await hc(["send", parent, "--", text]).catch(() => {}); });
    }
  }

  init(_props, cx) {
    if (props()?.part === "brand") return;
    this.query = "";
    this.search = InputState.new({ value: "", placeholder: "Search" });
    this.search.on("change", (_e, cx) => { this.query = this.search.value(); cx.notify(); });
    this.search.on("submit", (_e, cx) => { const first = this.visible?.[0]; if (first) openThread(first, run); this.search.blur(); });
    this.open = JSON.parse(localStorage.getItem("open") ?? '{"settled":false,"working":true}');
    this.collapsedSpaces = new Set(JSON.parse(localStorage.getItem("collapsedSpaces") ?? "[]"));
    // Hovered row (its New sub-agent button); a press or drag { kind: "space" | "tab", ids, id,
    // from, to, y0, dy, h, moved }; the order a drop asked for until Herdr shows it; item heights.
    this.hovered = null;
    // The machine listed (null: this computer) and the shown tab's machine at the last look: the
    // list follows the shown tab when it moves to another machine. Resolved in render().
    this.view = undefined;
    this.lastShown = undefined;
    this.found = []; // other machines' matches for the search, when this one has none
    this.drag = null;
    this.landed = null;
    this.heights = {};
    // Durations in the list ("Working 4m", "12m") move on: redraw once a minute, only while shown.
    cx.timer.every(30000, (cx) => { if (window()?.visible !== false) cx.notify(); });
    // Is there a newer Threads? Now and then hourly; checkIfDue asks GitHub at most every 6 hours.
    checkIfDue();
    cx.timer.every(3600000, () => { checkIfDue(); });
    if (checking()) return;
    this.labeled = new Map(); // address -> the home tab written as its label
    this.missingSeen = new Map(); // missing parent -> polls in a row it was missing
    this.startedAt = Date.now();
    cx.timer.every(3500, (cx) => this.watchStrays(cx));
    cx.timer.every(3000, (cx) => this.watchChildDone(cx));
    // Keys (keys.json "layout:threads"): threads-sidebar.next / prev / search.
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        const list = this.visible ?? [];
        const at = list.findIndex((th) => th.active);
        if (c === "next" && list.length) openThread(list[(at + 1) % list.length], run);
        else if (c === "prev" && list.length) openThread(list[(at - 1 + list.length) % list.length], run);
        else if (c === "search") this.search.focus();
        cx.notify();
      }
    });
  }

  save() {
    localStorage.setItem("open", JSON.stringify(this.open));
    localStorage.setItem("collapsedSpaces", JSON.stringify([...this.collapsedSpaces]));
  }

  iconButton(t, id, name, tip, action) {
    return div().id(id).size(28).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => action(cx)).child(icon(name, 15));
  }

  brand(t) {
    const mac = window()?.platform === "macos" && !window()?.fullscreen;
    const collapsed = narrow();
    return h_flex().size_full().pl(mac && !collapsed ? 84 : collapsed ? 12 : 14).pr(10).gap(10).items_center().bg(t.chrome)
      .child(this.iconButton(t, "toggle", "panel-left", "Toggle sidebar (Ctrl+Shift+B)", () => toggleSidebar()))
      .when(!collapsed, (el) => el.child(h_flex().gap(6).items_center().text_size(15)
        .child(div().font_bold().text_color(t.foreground).child("Herdr"))
        .child(div().text_color(t.muted).child("Threads"))));
  }

  // The right end of a row: the status while there is one (Working 3m, Approval, Done), else how
  // long ago the tab last changed.
  statusNode(t, th) {
    if (th.status === "working") {
      return h_flex().flex_none().gap(5).items_center().text_size(12).text_color(t.working)
        .child(svg(ICON("spinner")).size(11).flex_none().spin(900))
        .child(div().font_medium().child(`Working ${elapsed(th.working_since)}`.trim()));
    }
    const s = STATUS[th.status];
    if (s) {
      return h_flex().flex_none().gap(4).items_center().text_size(12).font_semibold().text_color(s.color(t))
        .child(icon(s.icon, 12)).child(s.label);
    }
    return div().flex_none().text_size(12).text_color(t.dim).child(ago(th.changed_at));
  }

  /** A tab's sub-agents: New sub-agent under its main agent, or the Agents tab with them. */
  subAgent(th) { openThread(th, run); newThread({ delegate: true }); }
  showSubs(th) { if (th.active && panelShows("agents")) { togglePanel("agents"); return; } openThread(th, run); showPanel("agents"); }

  /** A small button at a row's right end; its press never selects or drags the row. */
  rowButton(t, id, name, tip, action) {
    return div().id(id).size(22).flex_none().flex().items_center().justify_center().rounded(5)
      .bg(t.raised).border_1().border_color(t.border).text_color(t.foreground)
      .hover((s) => s.text_color(t.accent).border_color(t.accent)).tooltip(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); action(); })
      .child(icon(name, 13));
  }

  /** One tab. Grouped, one 32 px line, as agent harnesses list their work: the program's icon,
   *  the title (cut with …), then on the right its sub-agents when it has any, and its status,
   *  which only shows when there is one (else how long ago it changed). Listed by recency, where
   *  tabs of every space mix, a second line names the space (badge and name). On hover the time
   *  gives way to New sub-agent (a tab with a main agent): the list's way to start one. */
  card(t, th, grouped, drag) {
    const on = th.active;
    const subs = th.runningSubs;
    const allSubs = th.subs.filter((k) => k.agent).length;
    const pic = programIcon(th.program, 14, on ? t.muted : t.dim) ?? icon("terminal", 14, t.dim);
    const hover = this.hovered === th.id && !this.dragging();
    const status = th.status === "working" || Boolean(STATUS[th.status]);
    const offer = hover && Boolean(th.lead);
    const lifted = this.dragging() && this.drag.id === th.id;
    const at = drag ? this.offset("tab", th.id) : null;
    // Grouped, a tab is a step quieter than its space's header.
    const title = div().flex_1().min_w(0).truncate().text_size(grouped ? 13 : 13.5).when(on, (el) => el.font_medium())
      .text_color(on || th.status === "blocked" || th.status === "done" ? t.foreground : t.muted)
      .when(th.status === "working", (el) => el.loop("opacity", { from: 0.55, to: 1, period: 1600 }))
      .child(th.title);
    const subsChip = allSubs > 0 && h_flex().id(`th-subs-${th.id}`).flex_none().h(20).px(4).gap(3).items_center().rounded(5)
      .text_size(11.5).text_color(subs ? t.working : t.dim).hover((s) => s.bg(t.raised).text_color(t.foreground))
      .tooltip(`${subs} of ${allSubs} sub-agents working: show them`)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); this.showSubs(th); })
      .child(icon("bot", 12)).child(String(subs || allSubs));
    const right = (el) => el
      .when(Boolean(subsChip), (el) => el.child(subsChip))
      .when(status || !offer, (el) => el.child(this.statusNode(t, th)))
      .when(offer, (el) => el.child(this.rowButton(t, `th-sub-${th.id}`, "split", "New sub-agent under this tab's main agent", () => this.subAgent(th))));
    return div().id(`th-${th.id}`).flex_none().relative().rounded(7).cursor_pointer()
      .when(grouped, (el) => el.h_flex().h(30).pl(9).pr(6).gap(8).items_center()
        .child(pic).child(title).map(right))
      .when(!grouped, (el) => el.v_flex().pl(9).pr(6).py(7).gap(3)
        .child(h_flex().h(22).gap(8).items_center().child(pic).child(title).map(right))
        .child(h_flex().h(16).pl(22).gap(6).items_center()
          .child(badge(th.space, 14))
          .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.dim).child(th.space.name))
          .when(th.pinned, (el) => el.child(icon("pin", 11, t.dim)))))
      .when(Boolean(drag), (el) => el
        .on_mouse_down("left", (e) => this.press("tab", drag, th.id, e))
        .on_size_change((size) => { this.heights[th.id] = size.height; })
        .top(at.px).when(at.slide && !this.snap, (el) => el.transition("top", SLIDE)))
      // Lifted: drawn raised over the rows it passes, and without the press dimming.
      .when(lifted, (el) => el.bg(t.raised).border_1().border_color(t.border).shadow_md())
      .when(!lifted, (el) => el.active((s) => s.opacity(0.8))
        .when(on, (el) => el.bg(t.selected))
        .when(!on, (el) => el.hover((s) => s.bg(t.hover))))
      .tooltip(grouped ? th.title : `${th.title} · ${th.space.name}`)
      .on_hover((h, cx) => { if (h) this.hovered = th.id; else if (this.hovered === th.id) this.hovered = null; cx.notify(); })
      .on_click(() => { if (!this.dragging()) { if (th.lead) ackTerminalDone(th.lead.address); openThread(th, run); } })
      .on_mouse_down("right", () => openOverlay({ mod: "threads-menu", kind: "popup", width: 220, height: 300, props: { thread: th.id } }));
  }

  section(t, key, label, count, open, extra) {
    return h_flex().id(`sec-${key}`).flex_none().h(28).mt(6).px(10).gap(6).items_center().rounded(6).cursor_pointer()
      .text_size(12.5).font_medium().text_color(t.muted).hover((s) => s.text_color(t.foreground))
      .on_click((_e, cx) => { this.open[key] = !open; this.save(); cx.notify(); })
      .child(div().flex_1().child(label))
      .when(Boolean(extra), (el) => el.child(extra))
      .child(div().text_color(t.dim).child(String(count)))
      .child(icon(open ? "chevron-down" : "chevron-right", 13, t.dim));
  }

  filter(list) {
    const q = this.query.trim().toLowerCase();
    if (!q) return list;
    return list.filter((th) => [th.title, th.space.name, th.branch, th.program?.name, ...th.subs.map((k) => k.name)].some((s) => s && s.toLowerCase().includes(q)));
  }

  // A bot's tabs: every tab of its space (an older engine sends only its own).
  isBot(th) { return (shared("herdr-claude-bot.bots") ?? []).some((b) => (b.tabs ?? [b.tab]).includes(th.id)); }
  /** A bot's menu (herdr-claude-bot's), as tall as its rows: a fifth while it has closed chats listed. */
  botMenu(b) {
    const closed = (b.rows ?? []).some((c) => !c.open && !c.closing);
    openOverlay({ mod: "herdr-claude-bot", kind: "popup", width: 220, height: closed ? 168 : 137, props: { part: "menu", id: b.id } });
  }

  /** Bots (herdr-claude-bot): each with what it needs; a click shows it and its Work panel. Those on
   *  the machine in view (an older engine says no machine: this computer's), and not among search
   *  results; its + makes one there. */
  botsHere() { return (shared("herdr-claude-bot.bots") ?? []).filter((b) => (b.machine ?? null) === (this.view ?? null)); }
  /** Bots on the other machines (shown under the machine in view's, so a bot made elsewhere is seen here too). */
  botsElsewhere() { return (shared("herdr-claude-bot.bots") ?? []).filter((b) => (b.machine ?? null) !== (this.view ?? null)); }
  /** A click on a bot: its space right away when it is open (at the tab it shows), on whichever
   *  machine, then herdr-claude-bot shows it there (or starts it: no space yet) and the panel's Bots
   *  tab. Not left to herdr-claude-bot alone: its reply can come late, and the panel puts its Bots
   *  tab away while another tab is shown. */
  showBot(b, cx) {
    if (b.term) ackTerminalDone(b.term);
    // One not running says Starting… at once, not when the engine gets to it (20 s at most).
    if (cx && b.status === "off" && !b.starting) {
      this.startingAt = { ...this.startingAt, [b.id]: Date.now() };
      cx.timer.after(20000, (cx) => cx.notify());
      cx.notify();
    }
    // A bot on another machine: its screen shows in the middle (its space
    // selected) and the panel its work, while the list stays on the machine in view (pinned in
    // render()). One without a tab there is not started: only the panel shows it (quiet).
    const mine = (b.machine ?? null) === (this.view ?? null);
    const sp = b.space ? spaces().find((s) => s.id === b.space) : b.tab ? spaces().find((s) => s.tabs.some((x) => x.id === b.tab)) : null;
    if (sp) {
      if (!mine) this.pin = { on: this.view ?? null };
      if (!sp.active) run("space.select", { id: sp.id });
      if (!b.space) run("tab.select", { id: b.tab });
    }
    setShared("herdr-claude-bot.open", { id: b.id, at: Date.now(), ...(mine || sp ? {} : { quiet: true }) });
    // The panel was closed on purpose: a bot click still shows its tab, but the panel stays closed.
    if (!panelClosedByUser()) showPanel("bot-work");
  }
  /** How many removed bots the machine in view keeps (an older engine counts only this computer's). */
  removedHere() {
    const by = shared("herdr-claude-bot.removedBy");
    return by ? by[this.view ?? ""] ?? 0 : this.view ? 0 : shared("herdr-claude-bot.removed") ?? 0;
  }
  bots(t) {
    // Every bot, on this machine and the others, in one Bots list; one on another machine keeps
    // its machine's name beside its own (a click shows it there without moving the list).
    // Alphabetical by name (machine, then id, on a tie) whatever machine is in view, so the list never reorders.
    const list = [...this.botsHere(), ...this.botsElsewhere()].sort((a, b) => {
      const an = String(a.name ?? "").toLowerCase(), bn = String(b.name ?? "").toLowerCase();
      if (an !== bn) return an < bn ? -1 : 1;
      const am = String(a.machine ?? ""), bm = String(b.machine ?? "");
      if (am !== bm) return am < bm ? -1 : 1;
      return String(a.id ?? "") < String(b.id ?? "") ? -1 : String(a.id ?? "") > String(b.id ?? "") ? 1 : 0;
    });
    const here = spaces().find((s) => s.active)?.tabs.find((x) => x.active)?.id;
    const other = (x) => (x.machine ?? null) !== (this.view ?? null);
    const rows = (x) => {
      const b = this.asShown(x), mach = other(x) ? x.machine ?? "" : "";
      // Its note's colour: needs you, then work done for the person to check ("2 to check"), then what runs.
      const color = b.starting ? t.working : b.needs ? t.blocked : b.check ? t.ansi2 : b.working || b.status === "working" ? t.working : b.status === "done" ? t.done : t.dim;
      return [h_flex().id(`bot-${b.id}`).h(46).px(8).gap(10).items_center().rounded(8).cursor_pointer()
        .when(!listsChats(b, this.undo) && Boolean(b.tab) && b.tab === here, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover)).tooltip(mach ? `${b.name} (${mach})` : b.name)
        .on_click((_e, cx) => this.showBot(b, cx))
        .on_mouse_down("right", () => this.botMenu(b))
        .child(botFaceDot(b, 28, t, listsChats(b, this.undo)))
        .child(v_flex().flex_1().min_w(0)
          .child(h_flex().gap(5).items_center().min_w(0)
            .child(div().truncate().text_size(13).font_medium().text_color(t.foreground).child(b.name))
            .when(Boolean(mach), (el) => el.child(div().flex_none().text_size(10.5).text_color(t.dim).child(mach))))
          .child(h_flex().min_w(0).gap(4).items_center()
            .when(Boolean(b.starting), (el) => el.child(svg(ICON("spinner")).size(11).flex_none().text_color(t.working).spin(900)))
            .when(!b.starting && !b.needs && Boolean(b.check), (el) => el.child(icon("circle-check", 11, t.ansi2)))
            .when(!b.starting && !b.needs && !b.check && b.status === "done", (el) => el.child(icon("circle-check", 11, t.done)))
            .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(color).child(b.note)))), ...(listsChats(b, this.undo) ? this.chats(t, b, here) : [])];
    };
    const folded = Boolean(shared("threads.botsCollapsed"));
    return v_flex().flex_none().pb(14).gap(1)
      .child(h_flex().id("bots-head").h(28).px(8).gap(4).items_center().rounded(5).cursor_pointer().text_size(12).text_color(t.dim)
        .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(folded ? "Show bots" : "Hide bots")
        .on_click(() => setShared("threads.botsCollapsed", !folded))
        .child(icon(folded ? "chevron-right" : "chevron-down", 12, t.dim))
        .child(div().child("Bots"))
        .when(folded && list.length > 0, (el) => el.child(div().text_size(11).text_color(t.dim).child(String(list.length))))
        .child(div().flex_1())
        .child(div().id("bot-add").size(22).flex().items_center().justify_center().rounded(5).hover((s) => s.bg(t.raised).text_color(t.foreground)).tooltip("New bot")
          .on_click((_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "herdr-claude-bot", kind: "dialog", frame: "none", width: 780, props: { part: "new", ...(this.view ? { machine: this.view } : {}) } }); }).child(icon("plus", 14, t.dim))))
      .when(!folded, (el) => el
        .children(list.flatMap(rows))
        // Removed bots of the machine in view (herdr-claude-bot keeps the counts): its Recently removed dialog, for that machine.
        .when(this.removedHere() > 0, (e2) => e2.child(h_flex().id("bot-removed").h(30).mt(2).px(8).gap(8).items_center().rounded(7).cursor_pointer()
          .text_size(12.5).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click(() => openOverlay({ mod: "herdr-claude-bot", kind: "dialog", frame: "none", width: 520, props: { part: "removed", machine: this.view ?? "" } }))
          .child(icon("trash", 13)).child(div().flex_1().child("Recently removed")).child(div().flex_none().child(String(this.removedHere()))))));
  }

  /** A bot as its rows show: without a closed chat taken off its list for 10 s after its Undo went
   *  (another copy of herdr-claude-bot may still publish it until that copy reads its list again). */
  /** A bot as the list shows it: without the chats just taken off it (withoutForgotten), Starting…
   *  from the click on one not running until the engine says so or it runs (20 s at most), and a
   *  chat being resumed forgotten once it is open. */
  asShown(b) {
    b = this.withoutForgotten(b);
    const r = this.resuming;
    if (r?.bot === b.id && (b.rows ?? []).some((c) => c.id === r.chat && c.open)) this.resuming = null;
    // Running: the click's Starting… is over, so closing it soon after says Not running at once.
    // Not on the engine's own `starting`: its list may say off again before the bot runs.
    if (this.startingAt?.[b.id] && b.status !== "off") { const { [b.id]: _, ...rest } = this.startingAt; this.startingAt = rest; }
    const s = this.startingAt?.[b.id] ?? 0;
    return !b.starting && b.status === "off" && Date.now() - s < 20000 ? { ...b, starting: true, note: "Starting…" } : b;
  }
  withoutForgotten(b) {
    const now = Date.now(), gone = (this.forgot ?? []).filter((f) => f.bot === b.id && f.until > now);
    return gone.length ? { ...b, rows: (b.rows ?? []).filter((c) => c.open || !gone.some((f) => f.chat === c.id)) } : b;
  }
  /** A bot's rows, under it on a guide line, as Spaces lists a space's tabs: each of its chats (a tab
   *  of its space; the first is its main, and says so) by its name, with a dot and the word of its
   *  state (a click shows its tab and the bot's panel); and its closed chats, dimmed where they were,
   *  with Resume and Remove under the pointer (herdr-claude-bot resumes one in its place; Remove only
   *  takes it off the list, so it has an Undo instead of a question). */
  chats(t, b, here) {
    const rows = b.rows ?? [], u = this.undo?.bot === b.id ? this.undo : null;
    const line = (el) => el.relative().pl(44).child(div().absolute().left(21).top(0).bottom(0).w(1).bg(t.border));
    // The bot's main conversation: its own row, first, wherever its tab is.
    const mainTag = () => div().flex_none().h(16).px(5).flex().items_center().rounded(4).border_1().border_color(t.border).text_size(10.5).text_color(t.dim)
      .tooltip("The bot's main conversation: right-click another chat to make it the main").child("main");
    const out = rows.filter((c) => !(u && c.id === u.chat)).map((c) => {
      if (c.open) return line(h_flex().id(`chat-${c.id}`).h(28).pr(8).gap(8).items_center().rounded(6).cursor_pointer()
        .when(Boolean(c.tab) && c.tab === here, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover)).tooltip(c.title)
        .on_click(() => {
          const sp = c.tab ? spaces().find((s) => s.tabs.some((x) => x.id === c.tab)) : null;
          if (sp) { if (!sp.active) run("space.select", { id: sp.id }); run("tab.select", { id: c.tab }); if (!panelClosedByUser()) showPanel("bot-work"); }
        })
        // Make main, Rename…, Close (herdr-claude-bot's menu, as the bot's): only an open chat's row has one.
        .on_mouse_down("right", () => openOverlay({ mod: "herdr-claude-bot", kind: "popup", width: 220, height: 112, props: { part: "chatmenu", id: b.id, chat: c.id, tab: c.tab, main: Boolean(c.main) } }))
        .child(div().size(7).flex_none().rounded(4).bg(toneColor(t, c.tone) ?? t.dim))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(c.tab === here ? t.foreground : t.muted).child(c.title))
        .when(Boolean(c.main), (el) => el.child(mainTag()))
        .child(div().flex_none().text_size(11).text_color(c.tone === "blocked" ? t.blocked : t.dim).child(c.note)));
      // Being resumed (its Resume clicked): a spinner and "Resuming…" until it is open (20 s at most).
      const r = this.resuming;
      if (r?.bot === b.id && r.chat === c.id && Date.now() - r.at < 20000) return line(h_flex().id(`resuming-${b.id}-${c.id}`).h(28).pr(8).gap(8).items_center().rounded(6).tooltip(`Resuming ${c.title}`)
        .child(svg(ICON("spinner")).size(10).flex_none().text_color(t.working).spin(900))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.dim).child(c.title))
        .child(div().flex_none().text_size(11).text_color(t.working).child("Resuming…")));
      // Its tab closed a moment ago, Claude still ending: a dim row, nothing to do with it yet.
      if (c.closing) return line(h_flex().id(`closing-${b.id}-${c.id}`).h(28).pr(4).gap(8).items_center().rounded(6).tooltip(`Closing: ${c.title}`)
        .child(div().size(7).flex_none().rounded(4).border_1().border_color(t.dim))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.dim).child(c.title)));
      const key = `dim-${b.id}-${c.id}`, hover = this.hovered === key;
      return line(h_flex().id(key).h(28).pr(4).gap(8).items_center().rounded(6).hover((s) => s.bg(t.hover)).tooltip(`Closed ${ago(c.at)}: ${c.title}`)
        .on_hover((h, cx) => { if (h) this.hovered = key; else if (this.hovered === key) this.hovered = null; cx.notify(); })
        .child(div().size(7).flex_none().rounded(4).border_1().border_color(t.dim))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.dim).child(c.title))
        .when(Boolean(c.main) && !hover, (el) => el.child(mainTag()))
        .when(hover, (el) => el
          .child(this.dimButton(t, `${key}-back`, "history", "Resume it here", (cx) => {
            const at = Date.now();
            setShared("herdr-claude-bot.chat", { id: b.id, chat: c.id, at });
            this.resuming = { bot: b.id, chat: c.id, at };
            cx.timer.after(20000, (cx) => { if (this.resuming?.at === at) { this.resuming = null; cx.notify(); } });
            cx.notify();
          }))
          .when(!c.main, (el) => el.child(this.dimButton(t, `${key}-x`, "x", "Remove from the list (Claude keeps the conversation)", (cx) => {
            const at = Date.now();
            setShared("herdr-claude-bot.forget", { id: b.id, chat: c.id, at });
            this.undo = { bot: b.id, chat: c.id, title: c.title, at, index: rows.indexOf(c) };
            cx.timer.after(5000, (cx) => {
              if (this.undo?.at !== at) return;
              this.forgot = [...(this.forgot ?? []).filter((f) => f.until > Date.now()), { bot: b.id, chat: c.id, until: Date.now() + 10000 }];
              this.undo = null; cx.notify();
            });
            cx.notify();
          })))));
    });
    // Just removed: an Undo where it was, for a few seconds.
    if (u) out.splice(Math.min(u.index, out.length), 0, line(h_flex().id(`undo-${b.id}`).h(28).pr(4).gap(8).items_center().rounded(6).text_size(12).text_color(t.dim)
      .child(div().flex_1().min_w(0).truncate().child(`Removed "${u.title}"`))
      .child(div().id(`undo-${b.id}-go`).flex_none().h(22).px(7).flex().items_center().rounded(5).cursor_pointer().font_medium().text_color(t.foreground).hover((s) => s.bg(t.raised))
        .on_click((_e, cx) => { setShared("herdr-claude-bot.forget", { id: b.id, chat: u.chat, back: true, at: Date.now() }); this.undo = null; cx.notify(); })
        .child("Undo"))));
    return out;
  }

  /** A closed chat's small button, shown under the pointer. */
  dimButton(t, id, name, tip, action) {
    return div().id(id).size(22).flex_none().flex().items_center().justify_center().rounded(5).cursor_pointer().text_color(t.muted)
      .hover((s) => s.bg(t.raised).text_color(t.foreground)).tooltip(tip)
      .on_click((_e, cx) => { cx.stop_propagation(); action(cx); }).child(icon(name, 13));
  }

  rows(t, all) {
    const list = this.filter(all);
    // Grouped by space unless turned off (Herdr itself works by space).
    const grouped = shared("threads.grouped") !== false;
    const by = (a, b) => (b.changed_at ?? 0) - (a.changed_at ?? 0);
    const urgentFirst = (a, b) => (b.status === "blocked") - (a.status === "blocked") || by(a, b);
    const pinned = list.filter((th) => th.pinned && !th.settled).sort(urgentFirst);
    const settled = list.filter((th) => th.settled).sort((a, b) => (b.tab.settled_at ?? 0) - (a.tab.settled_at ?? 0));
    const rest = list.filter((th) => !th.pinned && !th.settled);
    const working = grouped ? [] : rest.filter((th) => th.status === "working").sort((a, b) => (a.working_since ?? 0) - (b.working_since ?? 0));
    const active = grouped ? rest : rest.filter((th) => th.status !== "working").sort(urgentFirst);
    const out = [];
    this.visible = [...pinned, ...active, ...(this.open.working ? working : []), ...(this.open.settled ? settled : [])];
    if (pinned.length) {
      out.push(this.section(t, "pinned", "Pinned", pinned.length, this.open.pinned !== false));
      if (this.open.pinned !== false) out.push(...pinned.map((th) => this.card(t, th, false)));
    }
    if (grouped) {
      // Herdr's order: spaces as listed, tabs by their place. Dragging is for this order only
      // (not while searching, when the list is partial).
      const spaceIds = [...new Set(active.map((th) => th.space.id))];
      const canDrag = !this.query.trim();
      const groups = spaceIds.map((id) => [id, active.filter((th) => th.space.id === id).sort((a, b) => a.tab.index - b.tab.index)]);
      // A drop lands once Herdr's order shows it (or gives up): then everything is in its place,
      // with no slide this once, so nothing jumps.
      this.snap = false;
      const l = this.landed;
      if (l) {
        const now = l.kind === "space" ? spaceIds : (groups.find(([, mine]) => mine.some((th) => th.id === l.id))?.[1] ?? []).map((th) => th.id);
        if (now.join(",") === l.order || Date.now() > l.until) { this.landed = null; this.snap = true; }
      }
      // The first space right under the list's name needs no gap above it.
      for (const [id, mine] of groups) out.push(this.group(t, id, mine, canDrag ? spaceIds : null, out.length === 0));
    } else {
      out.push(...active.map((th) => this.card(t, th, false)));
    }
    if (working.length) {
      out.push(this.section(t, "working", "Working", working.length, this.open.working));
      if (this.open.working) out.push(...working.map((th) => this.card(t, th, false)));
    }
    if (settled.length || !list.length) {
      if (!list.length) out.push(div().px(12).py(16).text_size(13).text_color(t.dim).child(this.query ? "No tabs match." : "No tabs yet."), ...this.found);
      out.push(this.section(t, "settled", "Settled", settled.length, this.open.settled));
      if (this.open.settled) out.push(...settled.map((th) => this.card(t, th, false)));
    }
    return out;
  }

  /** A machine's icon: `monitor` for this computer, `server` with a dot for another (`ansi2` while
   *  it answers, `dim` otherwise). */
  machineIcon(t, m, size) {
    const ready = machineState(m) === "ready";
    return div().relative().flex_none().text_color(t.muted).child(icon(m ? "server" : "monitor", size))
      .when(Boolean(m), (el) => el.child(div().absolute().right(-3).bottom(-2).size(7).rounded(4).border_1().border_color(t.chrome)
        .bg(ready ? t.ansi2 ?? t.done : t.dim)));
  }

  /** What waits on a machine: its tabs needing approval, working, done. */
  tally(all, m) {
    const mine = all.filter((th) => machineOf(th.space) === m);
    return { blocked: mine.filter((th) => th.status === "blocked").length, working: mine.filter((th) => th.status === "working").length,
      done: mine.filter((th) => th.status === "done").length };
  }

  /** Shows another machine's tabs. */
  showMachine(m, cx) { this.view = m; this.hovered = null; this.drag = null; this.landed = null; cx.notify(); }

  /** The footer's machine switch: a segment per machine, one click away (no menu to open). The
   *  one listed is raised; another with tabs needing approval carries their count in `blocked`. */
  machineTabs(t, names, all) {
    const segment = (n) => {
      const on = n === this.view, c = this.tally(all, n), state = machineState(n);
      const asks = !on && c.blocked > 0;
      const tip = [machineName(n), state === "loading" ? "connecting" : state !== "ready" ? "offline" : "",
        c.blocked ? `${c.blocked} need${c.blocked === 1 ? "s" : ""} approval` : "", c.working ? `${c.working} working` : ""].filter(Boolean).join(" · ");
      return h_flex().id(`mach-${n ?? "local"}`).flex_1().min_w(0).h_full().px(5).gap(5).items_center().justify_center().rounded(6).cursor_pointer()
        .text_size(12).tooltip(tip)
        .when(on, (el) => el.bg(t.raised).text_color(t.foreground).font_medium())
        .when(!on, (el) => el.text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)))
        .on_click((_e, cx) => { if (!on) this.showMachine(n, cx); })
        .child(this.machineIcon(t, n, 12))
        .child(div().min_w(0).truncate().child(machineName(n)))
        .when(asks, (el) => el.child(h_flex().flex_none().h(15).px(4).gap(2).items_center().rounded(8).bg(t.blocked + "26")
          .text_size(10).font_semibold().text_color(t.blocked).child(icon("shield-alert", 9)).child(String(c.blocked))));
    };
    // Up to two rows so the machine names fit (this computer + the remotes).
    const half = Math.floor(names.length / 2);
    const rows = names.length <= 2 ? [names] : [names.slice(0, half), names.slice(half)];
    return v_flex().id("machines").flex_1().min_w(0).p(2).gap(2).rounded(8).bg(t.surface).border_1().border_color(t.border)
      .children(rows.map((row, i) => h_flex().id(`machines-row-${i}`).flex_1().min_w(0).h(26).gap(2).items_center().children(row.map(segment))));
  }

  /** A machine with no tabs: say so, and offer New space there. */
  emptyMachine(t) {
    const m = this.view, state = machineState(m);
    return v_flex().flex_none().px(12).py(16).gap(10).text_size(13).text_color(t.dim)
      .child(div().child(state === "ready" ? `No tabs on ${machineName(m).replace(/^This/, "this")} yet.`
        : state === "loading" ? `Connecting to ${machineName(m)}…` : `${machineName(m)} isn't reachable right now.`))
      .when(state === "ready", (el) => el.child(h_flex().id("mach-new").flex_none().h(30).px(10).gap(8).items_center().rounded(6).cursor_pointer()
        .border_1().border_color(t.border).text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_click(() => newThread({ add: true, machine: m ?? "" }))
        .child(icon("folder-plus", 14)).child("New space there")));
  }

  /** Searching finds nothing here but something on other machines: a row per machine to show it. */
  elsewhere(t, names, all) {
    return names.filter((n) => n !== this.view).map((n) => [n, this.filter(all.filter((th) => machineOf(th.space) === n)).length])
      .filter(([, k]) => k > 0)
      .map(([n, k]) => h_flex().id(`mach-found-${n ?? "local"}`).flex_none().h(30).mx(4).px(8).gap(8).items_center().rounded(6).cursor_pointer()
        .text_size(12.5).text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => this.showMachine(n, cx))
        .child(icon(n ? "server" : "monitor", 13)).child(`${k} ${k === 1 ? "match" : "matches"} on ${machineName(n).replace(/^This/, "this")}`));
  }

  /** A space in the grouped list: a header (chevron, badge, name, how many tabs, + on hover; a
   *  right-click opens the space's menu: rename, new tab, close), its
   *  tabs nested under it on a line in the space's own color, so the two levels read apart: the
   *  header larger (14.5 px, a 20 px badge), the tabs quieter (13 px), room between spaces. The header drags the
   *  whole space; a click folds it. */
  group(t, id, mine, ids, first = false) {
    const sp = mine[0].space, closed = this.collapsedSpaces.has(id);
    const at = ids ? this.offset("space", id) : null;
    const lifted = this.dragging() && this.drag.id === id;
    const head = h_flex().id(`grp-${id}`).flex_none().h(34).px(8).gap(8).items_center().rounded(6).cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .when(Boolean(ids), (el) => el.on_mouse_down("left", (e) => this.press("space", ids, id, e)))
      .on_click((_e, cx) => { if (this.dragging()) return; closed ? this.collapsedSpaces.delete(id) : this.collapsedSpaces.add(id); this.save(); cx.notify(); })
      .on_mouse_down("right", () => openOverlay({ mod: "threads-menu", kind: "popup", width: 240, height: sp.named ? 150 : 118, props: { space: id } }))
      .child(icon(closed ? "chevron-right" : "chevron-down", 13, t.dim))
      .child(badge(sp, 20))
      .child(div().flex_1().min_w(0).truncate().text_size(14.5).font_semibold().text_color(t.foreground).child(sp.name))
      .when(closed, (el) => el.child(div().flex_none().text_size(12).text_color(t.dim).child(String(mine.length))))
      .child(div().id(`grp-new-${id}`).size(22).flex().items_center().justify_center().rounded(5).text_color(t.dim)
        .hover((s) => s.bg(t.raised).text_color(t.foreground)).tooltip(`New tab in ${sp.name}`)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { cx.stop_propagation(); newThread({ space: id }); })
        .child(icon("plus", 13)));
    const tabIds = mine.map((th) => th.id);
    return v_flex().id(`grpw-${id}`).flex_none().relative().pt(first ? 0 : 10).rounded(8)
      .when(Boolean(ids), (el) => el
        .on_size_change((size) => { this.heights[id] = size.height; })
        .top(at.px).when(at.slide && !this.snap, (el) => el.transition("top", SLIDE)))
      .when(lifted, (el) => el.bg(t.raised).border_1().border_color(t.border).shadow_md())
      .child(head)
      .when(!closed, (el) => el.child(v_flex().ml(14).pl(7).mt(2).gap(1).border_l(2).border_color(spaceColor(sp) + "8c")
        .children(mine.map((th) => this.card(t, th, true, ids ? tabIds : null)))));
  }

  // Dragging, as the header's strip does it: a press on a space's header or on a tab (grouped)
  // becomes a drag past 4 px; the dragged one follows the pointer, raised, and the ones it passes
  // slide aside. Release moves it in Herdr, and the list holds the new order until Herdr's shows
  // (or a second passes); leaving the list puts it back. Every offset comes from this.drag or
  // this.landed alone, so once both are gone nothing can stay out of place.
  press(kind, ids, id, e) {
    const from = ids.indexOf(id);
    this.drag = { kind, ids, id, from, to: from, y0: e.position.y, dy: 0, h: this.heights[id] ?? 0, moved: false };
  }

  dragging() { return Boolean(this.drag?.moved); }

  /** Where a drag of `d.dy` px would put the item: past half of a neighbour, it takes its place. */
  target(d) {
    let to = d.from, acc = 0;
    const step = Math.sign(d.dy);
    for (let j = d.from + step; j >= 0 && j < d.ids.length; j += step) {
      const h = this.heights[d.ids[j]] ?? 0;
      if (Math.abs(d.dy) <= acc + h / 2) break;
      to = j;
      acc += h + GAP[d.kind];
    }
    return to;
  }

  dragMove(e, cx) {
    const d = this.drag;
    if (!d) return;
    if (e.pressed_button !== "left") { this.drag = null; cx.notify(); return; }
    d.dy = e.position.y - d.y0;
    if (!d.moved && Math.abs(d.dy) < DRAG_START_PX) return;
    d.moved = true;
    d.to = this.target(d);
    cx.notify();
  }

  /** How far the item between `from` and `to` is moved: the dragged one with the pointer (after
   *  the drop, to its new place), the ones it passed one item's height aside. */
  offset(kind, id) {
    const d = this.drag?.moved ? this.drag : this.landed;
    if (!d || d.kind !== kind) return { px: 0, slide: true };
    const i = d.ids.indexOf(id);
    if (i < 0) return { px: 0, slide: true };
    if (i === d.from) {
      if (this.drag?.moved) return { px: d.dy, slide: false };
      let px = 0;
      for (let j = Math.min(d.from, d.to) + (d.to > d.from ? 1 : 0); j <= Math.max(d.from, d.to) - (d.to > d.from ? 0 : 1); j++) px += (this.heights[d.ids[j]] ?? 0) + GAP[kind];
      return { px: d.to > d.from ? px : -px, slide: true };
    }
    const aside = d.h + GAP[kind];
    if (d.to > d.from && i > d.from && i <= d.to) return { px: -aside, slide: true };
    if (d.to < d.from && i >= d.to && i < d.from) return { px: aside, slide: true };
    return { px: 0, slide: true };
  }

  /** Released: Herdr moves the space or tab (1-based, as its own bars do). */
  dragEnd(cx) {
    const d = this.drag;
    if (!d) return;
    // Cleared after this event: the item's own click, which runs first, must still see the drag.
    Promise.resolve().then(() => { this.drag = null; cx.notify(); });
    if (!d.moved || d.to === d.from) return;
    const ids = [...d.ids];
    ids.splice(d.to, 0, ...ids.splice(d.from, 1));
    this.landed = { ...d, order: ids.join(","), until: Date.now() + 1000 };
    // Herdr's new order normally redraws the list; this one redraws it anyway if it never comes.
    cx.timer.after(1100, (cx) => cx.notify());
    const over = d.ids[d.to];
    if (d.kind === "space") {
      const index = spaces().findIndex((s) => s.id === over);
      if (index >= 0) run("space.move", { id: d.id, index: index + 1 });
    } else {
      const th = threads().find((x) => x.id === over);
      const index = th ? th.space.tabs.findIndex((c) => c.id === over) : -1;
      if (index >= 0) run("tab.move", { id: d.id, index: index + 1 });
    }
  }

  rail(t, all, names, every) {
    // Folded: one badge per thread that needs a look, then the rest. With other machines, a
    // button per machine at the bottom (as the footer's segments): the listed one raised, another
    // with a `blocked` dot while it has tabs needing approval; a click shows it.
    return v_flex().size_full().bg(t.chrome).items_center().pt(4)
      .child(v_flex().id("rail-list").flex_1().min_h(0).w_full().items_center().gap(4).overflow_y_scrollbar()
        .child(this.iconButton(t, "rail-new", "square-pen", "New tab", () => newThread(this.machineProps())))
        .children(this.railBots(t))
        .children(all.filter((th) => !th.settled).map((th) => div().id(`rail-${th.id}`).relative().size(34).flex_none().flex().items_center().justify_center().rounded(8)
          .when(th.active, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover)).tooltip(`${th.space.name} · ${th.title}`)
          .on_click(() => openThread(th, run))
          .child(badge(th.space, 18))
          .when(th.status && th.status !== "idle", (el) => el.child(div().absolute().top(4).right(4).size(7).rounded(4).bg(t[th.status]))))))
      .when(names.length > 0, (el) => el.child(v_flex().flex_none().w_full().items_center().gap(2).py(6).border_t(1).border_color(t.border)
        .children(names.map((n) => {
          const on = n === this.view, asks = !on && this.tally(every, n).blocked > 0;
          return div().id(`rail-mach-${n ?? "local"}`).relative().size(34).flex().items_center().justify_center().rounded(8)
            .when(on, (el) => el.bg(t.raised)).hover((s) => s.bg(t.hover)).tooltip(machineName(n))
            .on_click((_e, cx) => { if (!on) this.showMachine(n, cx); })
            .child(this.machineIcon(t, n, 16))
            .when(asks, (el) => el.child(div().absolute().top(4).right(4).size(7).rounded(4).bg(t.blocked)));
        }))));
  }

  /** Bots on the rail (the machine in view's): a 34 px face each, as `bots` does (click, right click,
   *  the shown one `selected`, its face's dot); then a short `border` line before the
   *  tabs. Nothing without bots. */
  railBots(t) {
    const list = this.botsHere();
    if (!list.length) return [];
    const here = spaces().find((s) => s.active)?.tabs.find((x) => x.active)?.id;
    return [...list.map((b) => {
      return div().id(`rail-bot-${b.id}`).relative().size(34).flex_none().flex().items_center().justify_center().rounded(8).cursor_pointer()
        .when(Boolean(b.tab) && b.tab === here, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover)).tooltip(b.name)
        .on_click((_e, cx) => this.showBot(b, cx))
        .on_mouse_down("right", () => this.botMenu(b))
        .child(botFaceDot(b, 22, t));
    }), div().flex_none().w(20).h(1).my(2).bg(t.border)];
  }

  /** New tab / New space from this list: on the machine it shows (only when there are several). */
  machineProps() { return machineList().length ? { machine: this.view ?? "" } : {}; }

  /** Every 3.5 s (strays.js): writes each sub-agent's home tab as a label while its chain holds,
   *  and confirms parents that went missing: absent twice in a row, then not live in hc ls --all
   *  (not in the app's first 10 s; this computer's only: hc ls doesn't list other machines'). */
  watchStrays(cx) {
    if (window()?.visible === false || this.strayBusy) return;
    const p = placement();
    for (const [a, tab] of p.homes) {
      if (this.labeled.get(a) === tab) continue;
      this.labeled.set(a, tab);
      hc(["label", a, `${STRAYS.label}=${tab}`]).catch(() => {});
    }
    const seen = new Map();
    for (const a of p.missing) if (machineOfAddress(a) === null) seen.set(a, (this.missingSeen.get(a) ?? 0) + 1);
    this.missingSeen = seen;
    // What nothing points at any more is forgotten.
    const gone = shared(STRAYS.gone) ?? {};
    const parents = new Set(terminals().map((k) => k.parent).filter(Boolean));
    const kept = Object.fromEntries(Object.entries(gone).filter(([a]) => parents.has(a)));
    const write = (next) => { if (JSON.stringify(next) !== JSON.stringify(gone)) setShared(STRAYS.gone, next); };
    const due = [...seen].filter(([, n]) => n >= 2).map(([a]) => a);
    if (!due.length || Date.now() - this.startedAt < 10000) { write(kept); return; }
    this.strayBusy = true;
    cx.spawn(async () => {
      try {
        const ls = await hc(["ls", "--all", "--json"]);
        if (ls.code === 0) {
          const all = new Map((JSON.parse(ls.stdout).terminals ?? []).map((k) => [k.address, k]));
          const next = { ...kept };
          for (const a of due) { const k = all.get(a); if (k?.state !== "live") next[a] = k?.finished_ms ?? Date.now(); }
          write(next);
        }
      } catch {}
      this.strayBusy = false;
    });
  }

  /** "N without a tab", above the footer while there are any: opens threads-strays' list. */
  straysRow(t, n) {
    return h_flex().flex_none().px(8).pb(4).child(h_flex().id("strays").flex_1().h(30).px(8).gap(8).items_center().rounded(7).cursor_pointer()
      .text_size(12.5).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip("Agents and terminals whose parent ended and whose tab is gone: look at them, or end them")
      .on_click(() => openOverlay({ mod: STRAYS.mod, kind: "dialog", frame: "none", width: 520, props: { machine: this.view ?? "" } }))
      .child(icon("terminal", 13)).child(div().flex_1().child(STRAYS.line(n))));
  }

  footer(t, names = [], all = []) {
    // With other machines, their switch is the footer's first row, full width so names fit.
    return v_flex().flex_none().border_t(1).border_color(t.border)
      .when(names.length > 0, (el) => el.child(h_flex().px(10).pt(8).child(this.machineTabs(t, names, all))))
      .child(h_flex().h(44).px(10).gap(2).items_center()
        .child(this.iconButton(t, "f-settings", "settings", "Settings", () => run("app.settings")))
        .child(this.iconButton(t, "f-machine", "server", "Add machine", () => run("mod.open", { name: "machine-add" })))
        .child(div().flex_1())
        .child(this.versionButton(t)));
  }

  /** The footer's right end: "Threads 0.1.0" (a menu: check for updates, release notes, GitHub),
   *  or, while a newer release waits, "Update to x" opening it. */
  versionButton(t) {
    const up = available();
    const el = h_flex().id("f-version").flex_none().h(26).px(8).gap(5).items_center().rounded(7).cursor_pointer()
      .text_size(12).on_mouse_down("left", (_e, cx) => cx.stop_propagation());
    if (up) {
      return el.bg(t.accent + "1f").text_color(t.accent).font_semibold().hover((s) => s.bg(t.accent + "33"))
        .tooltip(`Threads ${up.version} is available (you have ${VERSION})`)
        .on_click(() => openOverlay({ mod: "threads-update", kind: "dialog", frame: "none", width: 480 }))
        .child(div().size(6).rounded(3).bg(t.accent)).child(`Update to ${up.version}`);
    }
    return el.text_color(t.dim).font_medium().hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_hover((h, cx) => { if (this.verHover !== h) { this.verHover = h; cx.notify(); } })
      .on_click(() => openOverlay({ mod: "threads-menu", kind: "popup", width: 210, height: 138, props: { version: true } }))
      .child(`Threads ${VERSION}`)
      // The chevron always shows (faint at rest): the version is a menu, not just a label.
      .child(div().flex_none().opacity(this.verHover ? 1 : 0.7).child(icon("chevron-up", 12)));
  }

  render() {
    const t = theme();
    if (props()?.part === "brand") return this.brand(t);
    // Bots have their own section, not a space among the others.
    const listed = threads(), every = listed.filter((th) => !this.isBot(th));
    // The machine listed: the shown tab's (a bot's too: its space is that machine's) when that moves
    // to another machine, else the one picked; back to the shown tab's (else this computer) when the
    // picked one is gone.
    const names = machineList();
    const shown = listed.find((th) => th.active);
    const shownOn = shown ? machineOf(shown.space) : this.lastShown ?? null;
    if (shownOn !== this.lastShown) {
      this.lastShown = shownOn;
      // A bot of another machine was clicked: its tab shows in the middle, the list stays here.
      if (this.pin && (this.pin.on ?? null) === (this.view ?? null)) this.pin = null;
      else this.view = shownOn;
    }
    if (!names.length) this.view = null;
    else if (!names.includes(this.view)) this.view = names.includes(shownOn) ? shownOn : null;
    // The machine in view, for the mods that follow it (other-agents: hides the agents of this one).
    if ((shared("threads.machine") ?? "") !== (this.view ?? "")) setShared("threads.machine", this.view ?? "");
    const all = names.length ? every.filter((th) => machineOf(th.space) === this.view) : every;
    if (narrow()) return this.rail(t, all, names, every);
    const grouped = shared("threads.grouped") !== false;
    this.visible = [];
    // Searching finds nothing here: the other machines' matches, under "No tabs match."
    this.found = names.length && this.query.trim() && !this.filter(all).length ? this.elsewhere(t, names, every) : [];
    const body = names.length && !all.length && !this.query.trim() ? [this.emptyMachine(t)] : this.rows(t, all);
    // agent.next / agent.prev walk the threads as listed.
    setAgentOrder(this.visible.flatMap((th) => th.agents.map((a) => a.address)));
    // Only the machine in view's, as its list (threads-strays, props.machine) shows them.
    const lost = strays().filter((s) => machineOfAddress(s.address) === (this.view ?? null)).length;
    return v_flex().size_full().min_h(0).bg(t.chrome).text_size(13)
      .child(h_flex().flex_none().px(10).pb(6).gap(2).items_center()
        .child(h_flex().id("search").flex_1().min_w(0).h(32).px(8).gap(8).items_center().rounded(6)
          .text_color(t.dim).hover((s) => s.bg(t.hover))
          .child(icon("search", 15))
          .child(Input.new(this.search).flex_1().min_w(0).h(30).text_size(13.5).text_color(t.foreground))
          .when(Boolean(this.query), (el) => el.child(div().id("search-clear").size(18).flex().items_center().justify_center().rounded(4)
            .hover((s) => s.bg(t.raised)).on_click((_e, cx) => { this.search.set_value(""); this.query = ""; cx.notify(); }).child(icon("x", 12)))))
        .child(this.iconButton(t, "group", "list-filter", grouped ? "Show tabs by recency" : "Group tabs by space", () => setShared("threads.grouped", !grouped))
          // Lit only off the default (by space): like a filter, it shows that the list isn't as it starts.
          .when(!grouped, (el) => el.text_color(t.accent)))
        .child(this.iconButton(t, "new-space", "folder-plus", "New space: pick its folder and start its first tab", () => newThread({ add: true, ...this.machineProps() })))
        .child(this.iconButton(t, "new-thread", "square-pen", "New tab (Ctrl+Shift+T)", () => newThread(this.machineProps()))))
      .child(v_flex().id("thread-list").flex_1().min_h(0).px(8).pb(10).gap(2).overflow_y_scrollbar()
        .on_mouse_move((e, cx) => this.dragMove(e, cx))
        .on_mouse_up("left", (_e, cx) => this.dragEnd(cx))
        // A drag that leaves the list is put back where it started.
        .on_hover((h, cx) => { if (!h && this.drag) { this.drag = null; cx.notify(); } })
        .when(!this.query.trim(), (el) => el.child(this.bots(t))
          // What follows the bots gets a name like theirs, so the two read as two parts.
          // With more than one machine, name the one whose spaces/tabs are listed (Spaces · macro-c4).
          .child(h_flex().flex_none().h(28).px(8).gap(4).items_center().text_size(12).text_color(t.dim)
            .child(grouped ? "Spaces" : "Tabs")
            .when(names.length > 0, (el) => el.child(div().min_w(0).truncate().text_color(t.dim)
              .child(`· ${machineName(this.view).replace(/^This/, "this")}`)))))
        .children(body))
      .when(lost > 0, (el) => el.child(this.straysRow(t, lost)))
      .child(this.footer(t, names, every));
  }
}
