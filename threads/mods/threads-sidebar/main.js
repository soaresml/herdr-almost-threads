// The thread list: every Herdr tab as a thread card, the way a control plane for agents lists
// its work. One line per tab: the program icon, the title, its sub-agents and status (or how long ago it
// last changed), the thread's title, then its branch, running sub-agents and the agent's icon.
// Sections: Pinned, the active list (newest return first, waiting-on-you first), Working, and
// Settled folded at the bottom. Grouped by space instead: each space a header with its tabs
// nested under it on a guide line, in Herdr's order; drag a space or a tab to reorder it.
// A card with a main agent offers New sub-agent on hover, and its sub-agent count opens them.
// props.part === "brand": the top row (window drag, sidebar toggle).
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { run, theme, props, window, shared, setShared, layout, openOverlay, setAgentOrder, nextCommand, checking, spaces } from "herdr";
import { threads, icon, programIcon, badge, ago, elapsed, openThread, find, ICON } from "./model.js";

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
    // Hovered card (its New sub-agent button); a drag { kind: "space" | "tab", ids, id, over }.
    this.hovered = null;
    this.drag = null;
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
  showSubs(th) { openThread(th, run); run("layout.select", { stack: "panel-body", child: "agents" }); run("layout.show", { id: "panel" }); }

  /** A small button at a row's right end; its press never selects or drags the row. */
  rowButton(t, id, name, tip, action) {
    return div().id(id).size(22).flex_none().flex().items_center().justify_center().rounded(5).text_color(t.dim)
      .hover((s) => s.bg(t.raised).text_color(t.foreground)).tooltip(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); action(); })
      .child(icon(name, 13));
  }

  /** One tab, one 32 px line, as agent harnesses list their work: the program's icon, the title
   *  (cut with …), then on the right its sub-agents when it has any, and its status, which only
   *  shows when there is one (else how long ago it changed). Listed by recency, the space's
   *  badge ends the row (one column); grouped, the space is the header above. On hover the time
   *  gives way to New sub-agent (a tab with a main agent): the list's way to start one. */
  card(t, th, grouped, drag) {
    const on = th.active;
    const subs = th.runningSubs;
    const allSubs = th.subs.filter((k) => k.agent).length;
    const pic = programIcon(th.program, 14, on ? t.muted : t.dim) ?? icon("terminal", 14, t.dim);
    const hover = this.hovered === th.id && !this.dragging();
    const mark = drag ? this.mark(t, "tab", th.id) : null;
    const status = th.status === "working" || Boolean(STATUS[th.status]);
    const offer = hover && Boolean(th.lead);
    return h_flex().id(`th-${th.id}`).flex_none().relative().h(32).pl(9).pr(6).gap(8).items_center().rounded(7).cursor_pointer()
      .when(Boolean(drag), (el) => el
        .on_mouse_down("left", () => this.press("tab", drag, th.id))
        .on_mouse_move((e, cx) => this.dragOver("tab", th.id, e, cx)))
      // Dragged: dimmed (the press style would hold it at 0.8 while the button is down).
      .when(this.dragging() && this.drag.id === th.id, (el) => el.opacity(0.45))
      .when(!(this.dragging() && this.drag.id === th.id), (el) => el.active((s) => s.opacity(0.8)))
      .when(on, (el) => el.bg(t.selected))
      .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
      .tooltip(grouped ? th.title : `${th.title} · ${th.space.name}`)
      .on_hover((h, cx) => { if (h) this.hovered = th.id; else if (this.hovered === th.id) this.hovered = null; cx.notify(); })
      .on_click(() => { if (!this.dragging()) openThread(th, run); })
      .on_mouse_down("right", () => openOverlay({ mod: "threads-menu", kind: "popup", width: 220, height: 300, props: { thread: th.id } }))
      .child(pic)
      .child(div().flex_1().min_w(0).truncate().text_size(13.5).when(on, (el) => el.font_medium())
        .text_color(on || th.status === "blocked" || th.status === "done" ? t.foreground : t.muted)
        .when(th.status === "working", (el) => el.loop("opacity", { from: 0.55, to: 1, period: 1600 }))
        .child(th.title))
      .when(allSubs > 0, (el) => el.child(h_flex().id(`th-subs-${th.id}`).flex_none().h(20).px(4).gap(3).items_center().rounded(5)
        .text_size(11.5).text_color(subs ? t.working : t.dim).hover((s) => s.bg(t.raised).text_color(t.foreground))
        .tooltip(`${subs} of ${allSubs} sub-agents working: show them`)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { cx.stop_propagation(); this.showSubs(th); })
        .child(icon("bot", 12)).child(String(subs || allSubs))))
      .when(status || !offer, (el) => el.child(this.statusNode(t, th)))
      .when(offer, (el) => el.child(this.rowButton(t, `th-sub-${th.id}`, "split", "New sub-agent under this tab's main agent", () => this.subAgent(th))))
      // Listed by recency: the space's badge last, so the badges line up in one column.
      .when(!grouped, (el) => el.child(badge(th.space, 14)))
      .when(Boolean(mark), (el) => el.child(mark));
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
      this.order = { space: spaceIds.join(",") };
      for (const id of spaceIds) {
        const mine = active.filter((th) => th.space.id === id).sort((a, b) => a.tab.index - b.tab.index);
        this.order[id] = mine.map((th) => th.id).join(",");
        out.push(this.group(t, id, mine, canDrag ? spaceIds : null));
      }
    } else {
      out.push(...active.map((th) => this.card(t, th, false)));
    }
    if (working.length) {
      out.push(this.section(t, "working", "Working", working.length, this.open.working));
      if (this.open.working) out.push(...working.map((th) => this.card(t, th, false)));
    }
    if (settled.length || !list.length) {
      if (!list.length) out.push(div().px(12).py(16).text_size(13).text_color(t.dim).child(this.query ? "No tabs match." : "No tabs yet."));
      out.push(this.section(t, "settled", "Settled", settled.length, this.open.settled));
      if (this.open.settled) out.push(...settled.map((th) => this.card(t, th, false)));
    }
    return out;
  }

  /** A space in the grouped list: a header (chevron, badge, name, how many tabs, + on hover), its
   *  tabs nested under it on a guide line so the two levels read apart. The header drags the
   *  whole space; a click folds it. */
  group(t, id, mine, ids) {
    const sp = mine[0].space, closed = this.collapsedSpaces.has(id);
    const mark = ids ? this.mark(t, "space", id) : null;
    const head = h_flex().id(`grp-${id}`).flex_none().h(30).px(8).gap(8).items_center().rounded(6).cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .when(Boolean(ids), (el) => el.on_mouse_down("left", () => this.press("space", ids, id)))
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
    return v_flex().id(`grpw-${id}`).flex_none().relative().pt(6)
      .when(Boolean(ids), (el) => el.on_mouse_move((e, cx) => this.dragOver("space", id, e, cx)))
      .when(this.dragging() && this.drag.id === id, (el) => el.opacity(0.45))
      .child(head)
      .when(!closed, (el) => el.child(v_flex().ml(15).pl(6).mt(1).gap(1).border_l(1).border_color(t.border)
        .children(mine.map((th) => this.card(t, th, true, ids ? tabIds : null)))))
      .when(Boolean(mark), (el) => el.child(mark));
  }

  // Dragging, as huntaway's lists do it: a press on a space's header or on a tab starts it; the
  // item under the pointer is where it lands, marked by a 2 px accent line on the side it will
  // take; the dragged one dims. Release moves it in Herdr; leaving the list drops nothing.
  press(kind, ids, id) { this.drag = { kind, ids, id, over: id }; }

  dragging() { return Boolean(this.drag && this.drag.over !== this.drag.id); }

  dragOver(kind, id, e, cx) {
    const d = this.drag;
    if (!d || d.kind !== kind || !d.ids.includes(id)) return;
    if (e.pressed_button !== "left") { this.drag = null; cx.notify(); return; }
    if (d.over !== id) { d.over = id; cx.notify(); }
  }

  /** The landing line on the item under the pointer: below it when the dragged one comes from
   *  above, else above it. */
  mark(t, kind, id) {
    const d = this.drag;
    if (!this.dragging() || d.kind !== kind || d.over !== id) return null;
    const down = d.ids.indexOf(d.id) < d.ids.indexOf(id);
    return div().absolute().left(0).right(0).h(2).rounded(1).bg(t.accent).when(down, (l) => l.bottom(0)).when(!down, (l) => l.top(0));
  }

  /** Released: Herdr moves the space or tab to the marked place (1-based, as its own bars do). */
  dragEnd(cx) {
    const d = this.drag;
    if (!d) return;
    // Cleared after this event: the item's own click, which runs first, must still see the drag.
    Promise.resolve().then(() => { this.drag = null; cx.notify(); });
    if (d.over === d.id) return;
    if (d.kind === "space") {
      const index = spaces().findIndex((s) => s.id === d.over);
      if (index >= 0) run("space.move", { id: d.id, index: index + 1 });
    } else {
      const th = threads().find((x) => x.id === d.over);
      const index = th ? th.space.tabs.findIndex((c) => c.id === d.over) : -1;
      if (index >= 0) run("tab.move", { id: d.id, index: index + 1 });
    }
  }

  rail(t, all) {
    // Folded: one badge per thread that needs a look, then the rest.
    return v_flex().size_full().bg(t.chrome).items_center().gap(4).pt(4)
      .child(this.iconButton(t, "rail-new", "square-pen", "New tab", () => newThread()))
      .children(all.filter((th) => !th.settled).map((th) => div().id(`rail-${th.id}`).relative().size(34).flex().items_center().justify_center().rounded(8)
        .when(th.active, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover)).tooltip(`${th.space.name} · ${th.title}`)
        .on_click(() => openThread(th, run))
        .child(badge(th.space, 18))
        .when(th.status && th.status !== "idle", (el) => el.child(div().absolute().top(4).right(4).size(7).rounded(4).bg(t[th.status])))));
  }

  footer(t) {
    return h_flex().flex_none().h(44).px(10).gap(2).items_center().border_t(1).border_color(t.border)
      .child(this.iconButton(t, "f-settings", "settings", "Settings", () => run("app.settings")))
      .child(this.iconButton(t, "f-changes", "git-compare", "Changes", () => { run("layout.select", { stack: "panel-body", child: "changes" }); run("layout.show", { id: "panel" }); }))
      .child(this.iconButton(t, "f-machine", "server", "Add machine", () => run("mod.open", { name: "machine-add" })))
      .child(div().flex_1())
      .child(this.iconButton(t, "f-layout", "layers", "Switch layout (Ctrl+Shift+L)", () => run("layout.switch")));
  }

  render() {
    const t = theme();
    if (props()?.part === "brand") return this.brand(t);
    const all = threads();
    if (narrow()) return this.rail(t, all);
    const grouped = shared("threads.grouped") === true;
    const body = this.rows(t, all);
    // agent.next / agent.prev walk the threads as listed.
    setAgentOrder(this.visible.flatMap((th) => th.agents.map((a) => a.address)));
    return v_flex().size_full().min_h(0).bg(t.chrome).text_size(13)
      .child(h_flex().flex_none().px(10).pb(6).gap(2).items_center()
        .child(h_flex().id("search").flex_1().min_w(0).h(32).px(8).gap(8).items_center().rounded(6)
          .text_color(t.dim).hover((s) => s.bg(t.hover))
          .child(icon("search", 15))
          .child(Input.new(this.search).flex_1().min_w(0).h(30).text_size(13.5).text_color(t.foreground))
          .when(Boolean(this.query), (el) => el.child(div().id("search-clear").size(18).flex().items_center().justify_center().rounded(4)
            .hover((s) => s.bg(t.raised)).on_click((_e, cx) => { this.search.set_value(""); this.query = ""; cx.notify(); }).child(icon("x", 12)))))
        .child(this.iconButton(t, "group", "list-filter", grouped ? "Show tabs by recency" : "Group tabs by space", () => setShared("threads.grouped", !grouped))
          .when(grouped, (el) => el.text_color(t.accent)))
        .child(this.iconButton(t, "new-space", "folder-plus", "New space: pick its folder and start its first tab", () => newThread({ add: true })))
        .child(this.iconButton(t, "new-thread", "square-pen", "New tab (Ctrl+Shift+T)", () => newThread())))
      .child(v_flex().id("thread-list").flex_1().min_h(0).px(8).pb(10).gap(2).overflow_y_scrollbar()
        .on_mouse_up("left", (_e, cx) => this.dragEnd(cx))
        // A drag that leaves the list is dropped where it started.
        .on_hover((h, cx) => { if (!h && this.drag) { this.drag = null; cx.notify(); } })
        .children(body))
      .child(this.footer(t));
  }
}
