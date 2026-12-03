// The tab list: every Herdr tab as one line, the way agent harnesses list their work: the
// program icon, the title, its sub-agents, and its status (or how long ago it last changed).
// Sections: Pinned, the active list (newest return first, waiting-on-you first), Working, and
// Settled folded at the bottom. Grouped by space instead: each space a header with its tabs
// nested under it on a guide line, in Herdr's order; drag a space or a tab to reorder it.
// A card with a main agent offers New sub-agent on hover, and its sub-agent count opens them.
// One machine at a time: with another machine in use, a bar above the search names the machine
// listed (picked there, and following the shown tab when that moves to another machine), and
// carries the other machines' Approval counts; everything below is that machine's alone.
// props.part === "brand": the top row (window drag, sidebar toggle).
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { run, theme, props, window, shared, setShared, layout, openOverlay, setAgentOrder, nextCommand, checking, spaces } from "herdr";
import { threads, icon, programIcon, badge, ago, elapsed, openThread, find, ICON, machineOf, machineList, machineName, machineState } from "./model.js";
import { showPanel, panelShows, togglePanel } from "./actions.js";

const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;
function toggleSidebar() {
  const width = find(layout(), "sidebar")?.size?.px;
  if (!narrow()) setShared("threads.sidebar.width", width);
  run("layout.resize", { id: "sidebar", px: narrow() ? (shared("threads.sidebar.width") ?? 288) : window()?.platform === "macos" ? 76 : 52 });
}

// The New thread dialog (threads-new); `{ add: true }` opens it on Add project.
export function newThread(extra = {}) {
  openOverlay({ mod: "threads-new", kind: "dialog", frame: "none", width: 560, height: 470, props: extra });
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
    this.machinesOpen = false; // the machine bar's list
    this.drag = null;
    this.landed = null;
    this.heights = {};
    // Durations in the list ("Working 4m", "12m") move on: redraw once a minute, only while shown.
    cx.timer.every(30000, (cx) => { if (window()?.visible !== false) cx.notify(); });
    if (checking()) return;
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
    const title = div().flex_1().min_w(0).truncate().text_size(13.5).when(on, (el) => el.font_medium())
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
      .when(grouped, (el) => el.h_flex().h(32).pl(9).pr(6).gap(8).items_center()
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
      .on_click(() => { if (!this.dragging()) openThread(th, run); })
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

  rows(t, all) {
    const list = this.filter(all);
    const grouped = shared("threads.grouped") === true;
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
      for (const [id, mine] of groups) out.push(this.group(t, id, mine, canDrag ? spaceIds : null));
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

  /** Small counts: a shield and the approvals, a spinner and the working, a check and the done. */
  counts(t, c) {
    return h_flex().flex_none().gap(8).items_center().text_size(12)
      .when(c.blocked > 0, (el) => el.child(h_flex().gap(3).items_center().font_semibold().text_color(t.blocked).child(icon("shield-alert", 12)).child(String(c.blocked))))
      .when(c.working > 0, (el) => el.child(h_flex().gap(3).items_center().text_color(t.working).child(svg(ICON("spinner")).size(11).flex_none().spin(900)).child(String(c.working))))
      .when(c.done > 0, (el) => el.child(h_flex().gap(3).items_center().text_color(t.done).child(icon("circle-check", 12)).child(String(c.done))));
  }

  /** Shows another machine's tabs. */
  showMachine(m, cx) { this.view = m; this.machinesOpen = false; this.hovered = null; this.drag = null; this.landed = null; cx.notify(); }

  /** The bar above the search: the machine listed, its state when not answering, then the other
   *  machines with tabs needing approval (a click shows that machine). A click on the bar opens
   *  the list of machines, each with what waits there. */
  machineBar(t, names, all) {
    const m = this.view, state = machineState(m);
    const others = names.filter((n) => n !== m).map((n) => ({ n, c: this.tally(all, n) }));
    const asking = others.filter((o) => o.c.blocked > 0);
    const row = (n, c) => h_flex().id(`mach-${n ?? "local"}`).h(32).px(8).gap(9).items_center().rounded(6).cursor_pointer()
      .when(n === m, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => this.showMachine(n, cx))
      .child(this.machineIcon(t, n, 14))
      .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(n === m ? t.foreground : t.muted).child(machineName(n)))
      .when(machineState(n) !== "ready", (el) => el.child(div().flex_none().text_size(11.5).text_color(t.dim).child(machineState(n) === "loading" ? "Connecting…" : "Offline")))
      .child(this.counts(t, c));
    return v_flex().flex_none().px(10).pb(4).gap(2)
      .child(h_flex().id("machine-bar").h(34).px(8).gap(9).items_center().rounded(6).cursor_pointer()
        .when(this.machinesOpen, (el) => el.bg(t.hover)).hover((s) => s.bg(t.hover))
        .tooltip("Machine shown here: click for the others")
        .on_click((_e, cx) => { this.machinesOpen = !this.machinesOpen; cx.notify(); })
        .child(this.machineIcon(t, m, 15))
        .child(div().flex_1().min_w(0).truncate().text_size(13.5).font_semibold().text_color(t.foreground).child(machineName(m)))
        .when(state !== "ready", (el) => el.child(div().flex_none().text_size(11.5).text_color(t.dim).child(state === "loading" ? "Connecting…" : "Offline")))
        .children(asking.map((o) => h_flex().id(`mach-ask-${o.n ?? "local"}`).flex_none().h(22).px(6).gap(5).items_center().rounded(5)
          .text_size(12).font_semibold().text_color(t.blocked).hover((s) => s.bg(t.raised))
          .tooltip(`${machineName(o.n)}: ${o.c.blocked} ${o.c.blocked === 1 ? "tab needs" : "tabs need"} approval. Click to show it.`)
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => { cx.stop_propagation(); this.showMachine(o.n, cx); })
          .child(icon(o.n ? "server" : "monitor", 12)).child(icon("shield-alert", 12)).child(String(o.c.blocked))))
        .child(icon("chevron-down", 13, t.dim)))
      .when(this.machinesOpen, (el) => el.child(v_flex().gap(1).pb(6).mb(2).border_b(1).border_color(t.border)
        .children(names.map((n) => row(n, this.tally(all, n))))));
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

  /** A space in the grouped list: a header (chevron, badge, name, how many tabs, + on hover), its
   *  tabs nested under it on a guide line so the two levels read apart. The header drags the
   *  whole space; a click folds it. */
  group(t, id, mine, ids) {
    const sp = mine[0].space, closed = this.collapsedSpaces.has(id);
    const at = ids ? this.offset("space", id) : null;
    const lifted = this.dragging() && this.drag.id === id;
    const head = h_flex().id(`grp-${id}`).flex_none().h(30).px(8).gap(8).items_center().rounded(6).cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .when(Boolean(ids), (el) => el.on_mouse_down("left", (e) => this.press("space", ids, id, e)))
      .on_click((_e, cx) => { if (this.dragging()) return; closed ? this.collapsedSpaces.delete(id) : this.collapsedSpaces.add(id); this.save(); cx.notify(); })
      .child(icon(closed ? "chevron-right" : "chevron-down", 13, t.dim))
      .child(badge(sp, 16))
      .child(div().flex_1().min_w(0).truncate().text_size(13).font_semibold().text_color(t.foreground).child(sp.name))
      .when(closed, (el) => el.child(div().flex_none().text_size(12).text_color(t.dim).child(String(mine.length))))
      .child(div().id(`grp-new-${id}`).size(22).flex().items_center().justify_center().rounded(5).text_color(t.dim)
        .hover((s) => s.bg(t.raised).text_color(t.foreground)).tooltip(`New tab in ${sp.name}`)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { cx.stop_propagation(); newThread({ space: id }); })
        .child(icon("plus", 13)));
    const tabIds = mine.map((th) => th.id);
    return v_flex().id(`grpw-${id}`).flex_none().relative().pt(6).rounded(8)
      .when(Boolean(ids), (el) => el
        .on_size_change((size) => { this.heights[id] = size.height; })
        .top(at.px).when(at.slide && !this.snap, (el) => el.transition("top", SLIDE)))
      .when(lifted, (el) => el.bg(t.raised).border_1().border_color(t.border).shadow_md())
      .child(head)
      .when(!closed, (el) => el.child(v_flex().ml(15).pl(6).mt(1).gap(1).border_l(1).border_color(t.border)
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
    // machine button first: the listed machine, a red dot while another needs approval; a click
    // shows the next machine.
    const m = this.view, next = names[(names.indexOf(m) + 1) % (names.length || 1)];
    const asking = names.some((n) => n !== m && this.tally(every, n).blocked > 0);
    return v_flex().size_full().bg(t.chrome).items_center().gap(4).pt(4)
      .when(names.length > 0, (el) => el.child(div().id("rail-machine").relative().size(34).flex().items_center().justify_center().rounded(8)
        .hover((s) => s.bg(t.hover)).tooltip(`${machineName(m)} · click for ${machineName(next)}`)
        .on_click((_e, cx) => this.showMachine(next, cx))
        .child(this.machineIcon(t, m, 16))
        .when(asking, (el) => el.child(div().absolute().top(4).right(4).size(7).rounded(4).bg(t.blocked)))))
      .child(this.iconButton(t, "rail-new", "square-pen", "New tab", () => newThread(this.machineProps())))
      .children(all.filter((th) => !th.settled).map((th) => div().id(`rail-${th.id}`).relative().size(34).flex().items_center().justify_center().rounded(8)
        .when(th.active, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover)).tooltip(`${th.space.name} · ${th.title}`)
        .on_click(() => openThread(th, run))
        .child(badge(th.space, 18))
        .when(th.status && th.status !== "idle", (el) => el.child(div().absolute().top(4).right(4).size(7).rounded(4).bg(t[th.status])))));
  }

  /** New tab / New space from this list: on the machine it shows (only when there are several). */
  machineProps() { return machineList().length ? { machine: this.view ?? "" } : {}; }

  footer(t) {
    return h_flex().flex_none().h(44).px(10).gap(2).items_center().border_t(1).border_color(t.border)
      .child(this.iconButton(t, "f-settings", "settings", "Settings", () => run("app.settings")))
      .child(this.iconButton(t, "f-machine", "server", "Add machine", () => run("mod.open", { name: "machine-add" })));
  }

  render() {
    const t = theme();
    if (props()?.part === "brand") return this.brand(t);
    const every = threads();
    // The machine listed: the shown tab's when that moves to another machine, else the one picked;
    // back to the shown tab's (else this computer) when the picked one is gone.
    const names = machineList();
    const shownOn = every.some((th) => th.active) ? machineOf(every.find((th) => th.active).space) : this.lastShown ?? null;
    if (shownOn !== this.lastShown) { this.lastShown = shownOn; this.view = shownOn; }
    if (!names.length) this.view = null;
    else if (!names.includes(this.view)) this.view = names.includes(shownOn) ? shownOn : null;
    const all = names.length ? every.filter((th) => machineOf(th.space) === this.view) : every;
    if (narrow()) return this.rail(t, all, names, every);
    const grouped = shared("threads.grouped") === true;
    this.visible = [];
    // Searching finds nothing here: the other machines' matches, under "No tabs match."
    this.found = names.length && this.query.trim() && !this.filter(all).length ? this.elsewhere(t, names, every) : [];
    const body = names.length && !all.length && !this.query.trim() ? [this.emptyMachine(t)] : this.rows(t, all);
    // agent.next / agent.prev walk the threads as listed.
    setAgentOrder(this.visible.flatMap((th) => th.agents.map((a) => a.address)));
    return v_flex().size_full().min_h(0).bg(t.chrome).text_size(13)
      .when(names.length > 0, (el) => el.child(this.machineBar(t, names, every)))
      .child(h_flex().flex_none().px(10).pb(6).gap(2).items_center()
        .child(h_flex().id("search").flex_1().min_w(0).h(32).px(8).gap(8).items_center().rounded(6)
          .text_color(t.dim).hover((s) => s.bg(t.hover))
          .child(icon("search", 15))
          .child(Input.new(this.search).flex_1().min_w(0).h(30).text_size(13.5).text_color(t.foreground))
          .when(Boolean(this.query), (el) => el.child(div().id("search-clear").size(18).flex().items_center().justify_center().rounded(4)
            .hover((s) => s.bg(t.raised)).on_click((_e, cx) => { this.search.set_value(""); this.query = ""; cx.notify(); }).child(icon("x", 12)))))
        .child(this.iconButton(t, "group", "list-filter", grouped ? "Show tabs by recency" : "Group tabs by space", () => setShared("threads.grouped", !grouped))
          .when(grouped, (el) => el.text_color(t.accent)))
        .child(this.iconButton(t, "new-space", "folder-plus", "New space: pick its folder and start its first tab", () => newThread({ add: true, ...this.machineProps() })))
        .child(this.iconButton(t, "new-thread", "square-pen", "New tab (Ctrl+Shift+T)", () => newThread(this.machineProps()))))
      .child(v_flex().id("thread-list").flex_1().min_h(0).px(8).pb(10).gap(2).overflow_y_scrollbar()
        .on_mouse_move((e, cx) => this.dragMove(e, cx))
        .on_mouse_up("left", (_e, cx) => this.dragEnd(cx))
        // A drag that leaves the list is put back where it started.
        .on_hover((h, cx) => { if (!h && this.drag) { this.drag = null; cx.notify(); } })
        .children(body))
      .child(this.footer(t));
  }
}
