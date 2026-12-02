// The header: the space, then its tabs as Herdr's tab bar (switch, rename, reorder, close, +),
// the shown tab's state as T3 Code says it (Working 3m, Needs approval, Done, sub-agents), and on
// the right the layout's toggles (details card, side panel) and the window buttons.
// The sidebar lists every space's tabs with their details; this strip is the quick way between
// the tabs of the space at hand, and the only one while the sidebar is hidden.
// Drags the window (the layout block has window_drag); its own controls stop the press.
import { View, div, svg } from "gpui-kit";
import { h_flex, ScrollHandle } from "gpui-base";
import { run, theme, window, shared, setShared, layout, setWindowTitle, nextCommand, checking, openOverlay } from "herdr";
import { threads, currentThread, icon, programIcon, badge, elapsed, find, ICON } from "./model.js";
import { showPanel, toggleFiles, guardFiles, flushPeek } from "./actions.js";

const stop = (_e, cx) => cx.stop_propagation();

export default class Header extends View {
  init(_props, cx) {
    this.title = null;
    this.pressed = null;
    this.scroll = ScrollHandle.new();
    this.swipe = { acc: 0, steps: 0, at: 0, last: 0 };
    if (checking()) return;
    // Keys (keys.json "layout:threads"): threads-header.mentions / files show that side-panel tab,
    // threads-header.expand expands or collapses the Files tab;
    // or hide the panel when it already shows. Here, not in the panel's strip: the strip isn't
    // loaded while the panel is hidden, so its commands don't exist then.
    // The Files tab expanded over the thread goes back when the thread, panel or tab changes.
    cx.timer.every(300, () => { guardFiles(); flushPeek(); });
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "expand") { toggleFiles(); continue; }
        if (c !== "mentions" && c !== "files") continue;
        const panel = find(layout(), "panel"), body = find(layout(), "panel-body");
        if (panel && !panel.hidden && body?.active === c) run("layout.hide", { id: "panel" });
        else showPanel(c);
        cx.notify();
      }
    });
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

  /** One tab of the space, as in Herdr's bar: click shows it, double-click renames, drag onto
   *  another moves it there, right-click is its menu (the sidebar's), × closes the shown one. Its
   *  state is a spinner or a dot; the shown tab's is spelled out beside the strip instead. */
  tab(t, x, i, shown) {
    const pic = programIcon(x.program, 14, x.active ? t.muted : t.dim);
    return h_flex().id(`ht-${x.id}`).h(28).px(10).gap(7).flex_none().items_center().rounded(7).text_size(13)
      .border_1().border_color(x.active ? t.border : t.canvas).bg(x.active ? t.raised : t.canvas)
      .text_color(x.active ? t.foreground : t.muted).cursor_pointer()
      .when(!x.active, (el) => el.hover((s) => s.bg(t.hover).text_color(t.foreground)))
      .tooltip(x.active ? `${x.title} · double-click or F2 renames` : x.title)
      .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.pressed = i; if (e.click_count === 2) run("tab.rename", { id: x.id }); })
      .on_mouse_up("left", () => {
        const from = this.pressed;
        this.pressed = null;
        if (from !== null && from !== i) run("tab.move", { id: shown[from].id, index: x.space.tabs.findIndex((c) => c.id === x.id) + 1 });
        else if (!x.active) run("tab.select", { id: x.id });
      })
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "threads-menu", kind: "popup", width: 220, height: 300, props: { thread: x.id } }); })
      .when(Boolean(pic), (el) => el.child(pic))
      .child(div().max_w(200).truncate().when(x.active, (el) => el.font_medium()).child(x.tab.zoomed ? `${x.title} Z` : x.title))
      .when(!x.active && x.status === "working", (el) => el.child(svg(ICON("spinner")).size(11).flex_none().text_color(t.working).spin(900)))
      .when(!x.active && (x.status === "blocked" || x.status === "done"), (el) => el.child(div().size(6).flex_none().rounded(3).bg(t[x.status])))
      .when(x.active, (el) => el.child(div().id(`ht-x-${x.id}`).size(16).flex_none().flex().items_center().justify_center().rounded(4)
        .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Close tab")
        .on_mouse_down("left", stop).on_click((_e, cx) => { cx.stop_propagation(); run("tab.close", { id: x.id }); })
        .child(icon("x", 12))));
  }

  winButton(t, id, name, action, danger) {
    return div().id(id).w(40).h(30).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.muted)
      .hover((s) => (danger ? s.bg("#e81123").text_color("#ffffff") : s.bg(t.hover).text_color(t.foreground)))
      .on_mouse_down("left", stop).on_click(action).child(svg(ICON(name)).size(16));
  }

  render() {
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
    const subs = th?.subs.filter((k) => k.agent) ?? [];
    const working = subs.filter((k) => k.status === "working").length;
    // The space's tabs, in Herdr's order; settled ones stay in the sidebar unless shown.
    const shown = th ? all.filter((x) => x.space.id === th.space.id && (!x.settled || x.active)) : [];
    const at = shown.findIndex((x) => x.active);
    if (th?.id !== this.selected) { this.selected = th?.id; if (at >= 0) this.scroll.scroll_to_item(at); }
    return h_flex().size_full().pl(sidebarHidden && w?.platform === "macos" ? 84 : 18).pr(10).gap(10).items_center().bg(t.canvas)
      .when(Boolean(sidebarHidden), (el) => el.child(this.toggle(t, "show-sidebar", "panel-left", "Show sidebar", false, () => run("layout.show", { id: "sidebar" }))))
      .when(Boolean(th), (el) => el
        .child(h_flex().flex_none().gap(8).items_center()
          .child(badge(th.space, 16))
          .child(div().id("crumb-space").max_w(220).truncate().text_size(14).text_color(t.muted).cursor_pointer()
            .hover((s) => s.text_color(t.foreground)).tooltip("Rename space")
            .on_mouse_down("left", stop).on_click(() => run("space.rename", { id: th.space.id })).child(th.space.name)))
        .child(div().flex_none().text_size(14).text_color(t.dim).child("/"))
        .child(h_flex().id("tab-strip").flex_1().min_w(0).h_full().items_center().gap(3)
          .overflow_x_scrollbar().track_scroll(this.scroll).on_scroll_wheel((e) => this.wheel(e))
          .on_mouse_up("left", () => { this.pressed = null; })
          .children(shown.map((x, i) => this.tab(t, x, i, shown)))
          .child(div().id("tab-new").size(26).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.dim)
          .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(`New tab in ${th.space.name}`)
          .on_mouse_down("left", stop).on_click(() => openOverlay({ mod: "threads-new", kind: "dialog", frame: "none", width: 560, height: 470, props: { space: th.space.id } }))
          .child(icon("plus", 15))))
        // The strip takes the free width: the shown tab's state sits on the right, by the toggles.
        .when(th.status === "working", (el) => el.child(h_flex().flex_none().gap(5).items_center().text_size(12).text_color(t.working)
          .child(svg(ICON("spinner")).size(12).spin(900)).child(`Working ${elapsed(th.working_since)}`)))
        .when(th.status === "blocked", (el) => el.child(h_flex().flex_none().gap(5).h(22).px(8).items_center().rounded(6).bg(t.blocked + "22")
          .text_size(12).font_semibold().text_color(t.blocked).child(icon("shield-alert", 13)).child("Needs approval")))
        .when(th.status === "done", (el) => el.child(h_flex().flex_none().gap(5).items_center().text_size(12).font_semibold().text_color(t.done)
          .child(icon("circle-check", 13)).child("Done")))
        .when(subs.length > 0, (el) => el.child(h_flex().id("crumb-subs").flex_none().gap(5).h(22).px(8).items_center().rounded(6).cursor_pointer()
          .bg(t.raised).text_size(12).text_color(working ? t.working : t.muted).hover((s) => s.text_color(t.foreground))
          .tooltip("Show sub-agents").on_mouse_down("left", stop)
          .on_click(() => { run("layout.select", { stack: "panel-body", child: "agents" }); run("layout.show", { id: "panel" }); })
          .child(icon("bot", 13)).child(working ? `${working}/${subs.length} working` : `${subs.length} sub-agent${subs.length > 1 ? "s" : ""}`))))
      .when(!th, (el) => el.child(div().text_size(14).text_color(t.dim).child("No tab")))
      .when(!th, (el) => el.child(div().flex_1()))
      .child(h_flex().flex_none().gap(2).items_center()
        // The layout's two toggles, as in T3 Code (square-menu, panel-right); a split is Herdr's own
        // (Ctrl+Shift+E, a pane's menu).
        .child(this.toggle(t, "t-details", "square-menu", "Tab details (Ctrl+Shift+D)", details, () => setShared("threads.details", !details)))
        .child(this.toggle(t, "t-panel", "panel-right", "Side panel (Ctrl+Shift+J)", panelOpen, () => run("layout.toggle", { id: "panel" }))))
      .when(Boolean(w?.buttons), (el) => el
        .child(div().w(1).h(18).mx(4).flex_none().bg(t.border))
        .child(this.winButton(t, "w-min", "win-min", () => run("window.minimize")))
        .child(this.winButton(t, "w-max", w.maximized ? "win-restore" : "win-max", () => run("window.maximize")))
        .child(this.winButton(t, "w-close", "win-close", () => run("window.close"), true)));
  }
}
