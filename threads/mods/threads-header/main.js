// The thread's header: "project / thread title" as a breadcrumb, the thread's state, and on the
// right the panel toggles (details card, a shell below, the side panel) and the window buttons.
// Drags the window (the layout block has window_drag); its own controls stop the press.
import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run, theme, window, shared, setShared, layout, setWindowTitle, nextCommand, checking } from "herdr";
import { threads, currentThread, icon, badge, elapsed, find, ICON } from "./model.js";
import { showPanel, toggleFiles, guardFiles, flushPeek } from "./actions.js";

const stop = (_e, cx) => cx.stop_propagation();

export default class Header extends View {
  init(_props, cx) {
    this.title = null;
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

  // The system's own window buttons, drawn here since the layout hides the title bar: square, the
  // bar's full height and flush to the right edge as on Windows, so the mouse thrown into the top
  // right corner lands on Close; Close turns Windows 11's red.
  winButton(t, id, name, action, danger) {
    return div().id(id).w(46).h_full().flex_none().flex().items_center().justify_center().text_color(t.muted)
      .hover((s) => (danger ? s.bg("#c42b1c").text_color("#ffffff") : s.bg(t.hover).text_color(t.foreground)))
      .on_mouse_down("left", stop).on_click(action).child(svg(ICON(name)).size(16));
  }

  render() {
    const t = theme();
    const th = currentThread(threads());
    const w = window();
    const panel = find(layout(), "panel");
    const panelOpen = panel && !panel.hidden;
    const details = shared("threads.details") !== false;
    const sidebarHidden = find(layout(), "sidebar")?.hidden;
    const title = th ? `${th.title} · ${th.space.name}` : null;
    if (title !== this.title) { this.title = title; setWindowTitle(title); }
    const subs = th?.subs.filter((k) => k.agent) ?? [];
    const working = subs.filter((k) => k.status === "working").length;
    return h_flex().size_full().pl(sidebarHidden && w?.platform === "macos" ? 84 : 18).pr(w?.buttons ? 0 : 10).gap(10).items_center().bg(t.canvas)
      .when(Boolean(sidebarHidden), (el) => el.child(this.toggle(t, "show-sidebar", "panel-left", "Show sidebar", false, () => run("layout.show", { id: "sidebar" }))))
      .when(Boolean(th), (el) => el
        .child(h_flex().flex_none().gap(8).items_center()
          .child(badge(th.space, 16))
          .child(div().id("crumb-space").max_w(220).truncate().text_size(14).text_color(t.muted).cursor_pointer()
            .hover((s) => s.text_color(t.foreground)).tooltip("Rename space")
            .on_mouse_down("left", stop).on_click(() => run("space.rename", { id: th.space.id })).child(th.space.name)))
        .child(div().flex_none().text_size(14).text_color(t.dim).child("/"))
        .child(div().id("crumb-title").min_w(0).flex_shrink(1).truncate().text_size(14).font_medium().text_color(t.foreground).cursor_pointer()
          .tooltip("Rename tab (F2)").on_mouse_down("left", stop).on_click(() => run("tab.rename", { id: th.id })).child(th.title))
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
      .child(div().flex_1())
      .child(h_flex().flex_none().gap(2).items_center()
        // The layout's two toggles, as in T3 Code (square-menu, panel-right); a split is Herdr's own
        // (Ctrl+Shift+E, a pane's menu).
        .child(this.toggle(t, "t-details", "square-menu", "Tab details (Ctrl+Shift+D)", details, () => setShared("threads.details", !details)))
        .child(this.toggle(t, "t-panel", "panel-right", "Side panel (Ctrl+Shift+J)", panelOpen, () => run("layout.toggle", { id: "panel" }))))
      .when(Boolean(w?.buttons), (el) => el
        .child(div().w(1).h(18).ml(6).mr(4).flex_none().bg(t.border))
        .child(this.winButton(t, "w-min", "win-min", () => run("window.minimize")))
        .child(this.winButton(t, "w-max", w.maximized ? "win-restore" : "win-max", () => run("window.maximize")))
        .child(this.winButton(t, "w-close", "win-close", () => run("window.close"), true)));
  }
}
