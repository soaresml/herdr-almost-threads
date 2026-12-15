// The header: the space, then its tabs as Herdr's tab bar (switch, rename, reorder, close, +),
// the shown tab's state as T3 Code says it (Working 3m, Needs approval, Done, sub-agents), and on
// the right the layout's toggles (details card, side panel) and the window buttons.
// The sidebar lists every space's tabs with their details; this strip is the quick way between
// the tabs of the space at hand, and the only one while the sidebar is hidden.
// Drags the window (the layout block has window_drag); its own controls stop the press.
import { View, div, svg } from "gpui-kit";
import { h_flex, ScrollHandle } from "gpui-base";
import { run, theme, window, shared, setShared, layout, setWindowTitle, nextCommand, checking, openOverlay, closeOverlay, props } from "herdr";
import { threads, currentThread, icon, programIcon, agentTitle, badge, elapsed, find, ICON, machineOf } from "./model.js";
import { LOOK } from "./look.js";
import { togglePanel, toggleFiles, guardFiles, flushPeek, guardChat, toggleChat, showChat, showTerminal, chatOf, showPanel, closePanel, panelClosedByUser } from "./actions.js";

const stop = (_e, cx) => cx.stop_propagation();
// Tab dragging: the gap between tabs, how far the pointer moves before a press becomes a drag,
// and how the other tabs slide aside and the dropped one settles.
const GAP = 3;
const DRAG_START_PX = 4;
const SLIDE = { duration: 160, easing: "ease-out" };

export default class Header extends View {
  init(p, cx) {
    // props.part "pick": the popup that picks which agent of the tab the chat shows.
    this.part = p?.part ?? props()?.part ?? null;
    if (this.part === "pick") return;
    this.title = null;
    // A drag: { from, id, x0, dx, moved, to, w }. Landed: the move asked of Herdr, held in place
    // until its new order shows ({ order, from, to, w, until }).
    this.drag = null;
    this.landed = null;
    this.widths = {};
    this.scroll = ScrollHandle.new();
    this.swipe = { acc: 0, steps: 0, at: 0, last: 0 };
    if (checking()) return;
    // Keys (keys.json "layout:threads"): threads-header.mentions / files show that side-panel tab,
    // threads-header.expand expands or collapses the Files tab;
    // or hide the panel when it already shows. Here, not in the panel's strip: the strip isn't
    // loaded while the panel is hidden, so its commands don't exist then.
    // The Files tab expanded over the thread goes back when the thread, panel or tab changes.
    cx.timer.every(300, () => { guardFiles(); flushPeek(); guardChat(); this.guardPanel(); });
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "expand") { toggleFiles(); continue; }
        if (c === "chat") { toggleChat(); cx.notify(); continue; }
        if (c !== "mentions" && c !== "files") continue;
        togglePanel(c);
        cx.notify();
      }
    });
  }

  /** The panel hidden or shown outside the mod's own buttons (the app's layout.toggle key, Ctrl+Shift+J,
   *  or the header's toggle): remember a hide as the person's, so a bot click does not reopen it; an
   *  open made any other way forgets it. */
  guardPanel() {
    const panel = find(layout(), "panel");
    const open = Boolean(panel && !panel.hidden);
    if (this.panelWasOpen !== undefined) {
      if (this.panelWasOpen && !open && !panelClosedByUser()) setShared("threads.panel.hiddenByUser", true);
      else if (!this.panelWasOpen && open && panelClosedByUser()) setShared("threads.panel.hiddenByUser", false);
    }
    this.panelWasOpen = open;
  }

  toggle(t, id, name, tip, on, action) {
    return div().id(id).size(30).flex_none().flex().items_center().justify_center().rounded(6)
      .text_color(on ? t.foreground : t.dim).when(on, (el) => el.bg(t.raised))
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(tip)
      .on_mouse_down("left", stop).on_click(action).child(icon(name, 16));
  }

  // As Herdr's tab bar: one tab per wheel notch; a touchpad swipe a tab per 60 px, at most one
  // every 100 ms so each shows.
  wheel(e) {
    if (e.delta_lines) {
      if (e.delta_lines.y) run(e.delta_lines.y > 0 ? "tab.prev" : "tab.next");
      return;
    }
    const s = this.swipe, now = Date.now();
    if (e.touch_phase === "started" || now - s.at > 250 || e.delta.y * s.acc < 0) Object.assign(s, { acc: 0, steps: 0 });
    s.at = now;
    s.acc += e.delta.y;
    const need = s.steps ? 60 : 20;
    if (Math.abs(s.acc) < need || now - s.last < 100) return;
    s.acc -= Math.sign(s.acc) * need;
    s.steps++;
    s.last = now;
    run(e.delta.y > 0 ? "tab.prev" : "tab.next");
  }

  /** Where a drag of `d.dx` px would put the tab: past half of a neighbour, it takes that place. */
  target(d, shown) {
    let to = d.from, acc = 0;
    const step = Math.sign(d.dx);
    for (let j = d.from + step; j >= 0 && j < shown.length; j += step) {
      const w = this.widths[shown[j].id] ?? 0;
      if (Math.abs(d.dx) <= acc + w / 2) break;
      to = j;
      acc += w + GAP;
    }
    return to;
  }

  /** How far the dragged tab's new place is from its old one. */
  span(from, to, shown) {
    let px = 0;
    for (let j = Math.min(from, to) + (to > from ? 1 : 0); j <= Math.max(from, to) - (to > from ? 0 : 1); j++) px += (this.widths[shown[j].id] ?? 0) + GAP;
    return to > from ? px : -px;
  }

  /** Pointer moves over the strip: a press that travels becomes a drag; the tab follows it. */
  dragMove(e, shown, cx) {
    const d = this.drag;
    if (!d) return;
    if (e.pressed_button !== "left") { this.drag = null; cx.notify(); return; }
    d.dx = e.position.x - d.x0;
    if (!d.moved && Math.abs(d.dx) < DRAG_START_PX) return;
    d.moved = true;
    d.to = this.target(d, shown);
    cx.notify();
  }

  /** Released after a drag: Herdr moves the tab; the strip holds the new order until it shows. */
  dragEnd(shown, cx) {
    const d = this.drag;
    this.drag = null;
    if (!d?.moved) return;
    if (d.to !== d.from) {
      const ids = shown.map((x) => x.id);
      const [id] = ids.splice(d.from, 1);
      ids.splice(d.to, 0, id);
      this.landed = { order: ids.join(","), from: d.from, to: d.to, w: d.w, until: Date.now() + 1000 };
      run("tab.move", { id: d.id, index: shown[0].space.tabs.findIndex((c) => c.id === shown[d.to].id) + 1 });
    }
    cx.notify();
  }

  /** How far a tab sits from its place now: the dragged one with the pointer, the ones it passed
   *  one tab's width aside; after the drop, all of them in their new places until Herdr's order
   *  catches up. `slide`: animate to it (not the dragged one, which tracks the pointer). */
  offset(i, shown) {
    const d = this.drag?.moved ? this.drag : this.landed;
    if (!d) return { px: 0, slide: true };
    const self = i === d.from;
    if (self) return { px: this.drag?.moved ? d.dx : this.span(d.from, d.to, shown), slide: !this.drag };
    const aside = d.w + GAP;
    if (d.to > d.from && i > d.from && i <= d.to) return { px: -aside, slide: true };
    if (d.to < d.from && i >= d.to && i < d.from) return { px: aside, slide: true };
    return { px: 0, slide: true };
  }

  /** One tab of the space, as in Herdr's bar: click shows it, double-click renames, drag moves it
   *  (the others slide aside), right-click is its menu (the sidebar's), × closes the shown one. Its
   *  state is a spinner or a dot; the shown tab's is spelled out beside the strip instead. */
  tab(t, x, i, shown) {
    const pic = programIcon(x.program, 14, x.active ? t.muted : t.dim);
    const at = this.offset(i, shown);
    const lifted = this.drag?.moved && this.drag.from === i;
    return h_flex().id(`ht-${x.id}`).h(28).px(10).gap(7).flex_none().items_center().rounded(7).text_size(13)
      .relative().left(at.px).when(at.slide && !this.snap, (el) => el.transition("left", SLIDE))
      .on_size_change((size) => { this.widths[x.id] = size.width; })
      .border_1().border_color(x.active || lifted ? t.border : t.canvas).bg(x.active || lifted ? t.raised : t.canvas)
      .text_color(x.active ? t.foreground : t.muted).cursor_pointer()
      .when(!x.active, (el) => el.hover((s) => s.bg(t.hover).text_color(t.foreground)))
      .tooltip(x.active ? `${x.title} · double-click or F2 renames` : x.title)
      .on_mouse_down("left", (e, cx) => {
        cx.stop_propagation();
        if (e.click_count === 2) { this.drag = null; run("tab.rename", { id: x.id }); return; }
        this.drag = { from: i, id: x.id, x0: e.position.x, dx: 0, moved: false, to: i, w: this.widths[x.id] ?? 0 };
      })
      .on_mouse_up("left", () => { if (this.drag && !this.drag.moved && !x.active) run("tab.select", { id: x.id }); })
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "threads-menu", kind: "popup", width: 220, height: 300, props: { thread: x.id } }); })
      .when(Boolean(pic), (el) => el.child(pic))
      .child(div().max_w(200).truncate().when(x.active, (el) => el.font_medium()).child(x.tab.zoomed ? `${x.title} Z` : x.title))
      .when(!x.active && x.status === "working", (el) => el.child(svg(ICON("spinner")).size(11).flex_none().text_color(t.working).spin(900)))
      .when(!x.active && (x.status === "blocked" || x.status === "done"), (el) => el.child(div().size(6).flex_none().rounded(3).bg(t[x.status])))
      // Pinned: a pin in place of ×, so it can't be closed from here by a stray click.
      .when(x.pinned, (el) => el.child(div().flex_none().text_color(t.dim).child(icon("pin", 12))))
      .when(x.active && !x.pinned, (el) => el.child(div().id(`ht-x-${x.id}`).size(16).flex_none().flex().items_center().justify_center().rounded(4)
        .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Close tab")
        .on_mouse_down("left", stop).on_click((_e, cx) => { cx.stop_propagation(); run("tab.close", { id: x.id }); })
        .child(icon("x", 12))));
  }

  /** Chat | Terminal: a tab with a Claude agent shows as a chat or as its terminals (terminal-chat).
   *  With more than one Claude agent in the tab, a chevron picks which one the chat shows. */
  chatSwitch(t, th) {
    const claude = th.agents.filter((a) => a.app === "claude-code" || a.program?.key === "claude");
    if (!claude.length) return null;
    const on = chatOf(th.id);
    // An icon pill: a dark grey block (the selected grey) springs under the chosen icon. Sizes and
    // the spring: look.js (terminal-chat's, copied here by install.ps1).
    const { radius: R, size: S, space: SP, motion: M } = LOOK;
    const seg = (id, name, tip, active, action) => div().id(id).w(S.cellW).h(S.cellH).flex_none().flex().items_center().justify_center()
      .rounded(R.cell).text_color(active ? t.foreground : t.dim).tooltip(tip)
      .when(!active, (el) => el.cursor_pointer().hover((s) => s.text_color(t.foreground)))
      .on_mouse_down("left", stop).on_click(action).child(svg(ICON(name)).size(15));
    const focused = claude.find((a) => a.focused) ?? claude[0];
    return h_flex().flex_none().gap(2).items_center()
      .child(h_flex().relative().gap(SP.cellGap).p(SP.cellGap).rounded(R.pill).bg(t.surface).border_1().border_color(t.input)
        .child(div().id("chat-thumb").absolute().top(SP.cellGap).w(S.cellW).h(S.cellH).rounded(R.cell).bg(t.raised)
          .left(on ? SP.cellGap : 2 * SP.cellGap + S.cellW).spring("left", M.thumb))
        .child(seg("chat-on", "chat", "Chat (Ctrl+Shift+K)", Boolean(on), () => showChat(focused.address, th.id)))
        .child(seg("chat-off", "terminal", "Terminal (Ctrl+Shift+K)", !on, () => showTerminal(th.id))))
      .when(claude.length > 1 && Boolean(on), (el) => el.child(div().id("chat-pick").size(22).flex_none().flex().items_center().justify_center().rounded(6)
        .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Chat with another agent of this tab")
        .on_mouse_down("left", stop)
        .on_click(() => openOverlay({ mod: "threads-header", kind: "popup", width: 240, height: 8 + 32 * claude.length, props: { part: "pick", tab: th.id } }))
        .child(icon("chevron-down", 14))));
  }

  winButton(t, id, name, action, danger) {
    return div().id(id).w(40).h(30).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.muted)
      .hover((s) => (danger ? s.bg("#e81123").text_color("#ffffff") : s.bg(t.hover).text_color(t.foreground)))
      .on_mouse_down("left", stop).on_click(action).child(svg(ICON(name)).size(16));
  }

  /** The chat's agent picker (a popup over the Chat switch's chevron). */
  picker() {
    const t = theme();
    const tab = props()?.tab;
    const th = threads().find((x) => x.id === tab);
    const on = chatOf(tab);
    const list = (th?.agents ?? []).filter((a) => a.app === "claude-code" || a.program?.key === "claude");
    return div().size_full().flex().flex_col().p(4).gap(2).bg(t.popover).rounded(8).border_1().border_color(t.border)
      .children(list.map((a) => h_flex().id(`pick-${a.address}`).h(30).px(8).gap(8).items_center().rounded(6).text_size(13)
        .text_color(on === a.address ? t.foreground : t.muted).when(on === a.address, (h) => h.bg(t.selected))
        .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_click(() => { showChat(a.address, tab); closeOverlay(props()?.overlay); })
        .child(programIcon(a.program, 14, t.muted) ?? div()).child(div().min_w(0).flex_1().truncate().child(agentTitle(a)))
        .child(div().size(6).flex_none().rounded(3).bg(t[a.status] ?? t.idle))));
  }

  render() {
    if (this.part === "pick") return this.picker();
    const t = theme();
    const all = threads();
    const th = currentThread(all);
    const w = window();
    const panel = find(layout(), "panel");
    const panelOpen = panel && !panel.hidden;
    const details = shared("threads.details") !== false;
    const sidebarHidden = find(layout(), "sidebar")?.hidden;
    const title = th ? `${th.title} · ${th.space.name}` : null;
    if (title !== this.title) { this.title = title; setWindowTitle(title); }
    // The space's tabs, in Herdr's order; settled ones stay in the sidebar unless shown.
    const shown = th ? all.filter((x) => x.space.id === th.space.id && (!x.settled || x.active)) : [];
    const at = shown.findIndex((x) => x.active);
    // A drop lands once Herdr's order shows it (or gives up): then every tab is at its place, with
    // no slide this once, so nothing jumps.
    this.snap = false;
    if (this.landed && (shown.map((x) => x.id).join(",") === this.landed.order || Date.now() > this.landed.until)) {
      this.landed = null;
      this.snap = true;
    }
    if (th?.id !== this.selected) { this.selected = th?.id; if (at >= 0) this.scroll.scroll_to_item(at); }
    return h_flex().size_full().pl(sidebarHidden && w?.platform === "macos" ? 84 : 18).pr(10).gap(10).items_center().bg(t.canvas)
      .when(Boolean(sidebarHidden), (el) => el.child(this.toggle(t, "show-sidebar", "panel-left", "Show sidebar", false, () => run("layout.show", { id: "sidebar" }))))
      .when(Boolean(th), (el) => el
        // A space on another machine: that machine first, as Herdr's sidebar heads its spaces.
        .when(Boolean(machineOf(th.space)), (el) => el
          .child(h_flex().flex_none().gap(6).items_center().text_size(13).text_color(t.dim).tooltip(`On ${machineOf(th.space)}`)
            .child(icon("server", 13)).child(div().max_w(140).truncate().child(machineOf(th.space))))
          .child(div().flex_none().text_size(14).text_color(t.dim).child("/")))
        .child(h_flex().flex_none().gap(8).items_center()
          .child(badge(th.space, 16))
          .child(div().id("crumb-space").max_w(220).truncate().text_size(14).text_color(t.muted).cursor_pointer()
            .hover((s) => s.text_color(t.foreground)).tooltip("Rename space")
            .on_mouse_down("left", stop).on_click(() => run("space.rename", { id: th.space.id })).child(th.space.name)))
        .child(div().flex_none().text_size(14).text_color(t.dim).child("/"))
        .child(h_flex().id("tab-strip").flex_1().min_w(0).h_full().items_center().gap(3)
          .overflow_x_scrollbar().track_scroll(this.scroll).on_scroll_wheel((e) => this.wheel(e))
          .on_mouse_move((e, cx) => this.dragMove(e, shown, cx))
          .on_mouse_up("left", (_e, cx) => this.dragEnd(shown, cx))
          .children(shown.map((x, i) => this.tab(t, x, i, shown)))
          .child(div().id("tab-new").size(26).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.dim)
          .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(`New tab in ${th.space.name}`)
          .on_mouse_down("left", stop).on_click(() => openOverlay({ mod: "threads-new", kind: "dialog", frame: "none", width: 560, props: { space: th.space.id } }))
          .child(icon("plus", 15))))
        // The strip takes the free width: the shown tab's state sits on the right, by the toggles.
        .when(th.status === "working", (el) => el.child(h_flex().flex_none().gap(5).items_center().text_size(12).text_color(t.working)
          .child(svg(ICON("spinner")).size(12).spin(900)).child(`Working ${elapsed(th.working_since)}`)))
        .when(th.status === "blocked", (el) => el.child(h_flex().flex_none().gap(5).h(22).px(8).items_center().rounded(6).bg(t.blocked + "22")
          .text_size(12).font_semibold().text_color(t.blocked).child(icon("shield-alert", 13)).child("Needs approval")))
        .when(th.status === "done", (el) => el.child(h_flex().flex_none().gap(5).items_center().text_size(12).font_semibold().text_color(t.done)
          .child(icon("circle-check", 13)).child("Done"))))
      .when(!th, (el) => el.child(div().text_size(14).text_color(t.dim).child("No tab")))
      .when(!th, (el) => el.child(div().flex_1()))
      .when(Boolean(th), (el) => { const sw = this.chatSwitch(t, th); return sw ? el.child(sw) : el; })
      .child(h_flex().flex_none().gap(2).items_center()
        // The layout's two toggles, as in T3 Code (square-menu, panel-right); a split is Herdr's own
        // (Ctrl+Shift+E, a pane's menu).
        .child(this.toggle(t, "t-details", "square-menu", "Tab details (Ctrl+Shift+D)", details, () => setShared("threads.details", !details)))
        .child(this.toggle(t, "t-panel", "panel-right", "Side panel (Ctrl+Shift+J)", panelOpen, () => {
          if (panelOpen) closePanel();
          else showPanel(find(layout(), "panel-body")?.active ?? "agents");
        })))
      .when(Boolean(w?.buttons), (el) => el
        .child(div().w(1).h(18).mx(4).flex_none().bg(t.border))
        .child(this.winButton(t, "w-min", "win-min", () => run("window.minimize")))
        .child(this.winButton(t, "w-max", w.maximized ? "win-restore" : "win-max", () => run("window.maximize")))
        .child(this.winButton(t, "w-close", "win-close", () => run("window.close"), true)));
  }
}
