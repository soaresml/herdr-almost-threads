// The bar over a peek: a quick look at a sub-agent or terminal, floating over the tab (Herdr's own
// peek, with this layout's buttons). Its terminal is a block of the same overlay's layout, live:
// read it, type into it. Keep as a pane in this tab puts it in the tab for good, "Open in the side
// panel" moves the look there (for a longer one); × or a click beside it closes it; it keeps
// running either way. Opened by peek() in actions.js.
// Props: { terminal, overlay }.
import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme, terminals, props, closeOverlay } from "herdr";
import { icon, programIcon, ICON } from "./model.js";
import { openInPanel, openAsPane } from "./actions.js";

const WORDS = { working: "Working", blocked: "Needs you", done: "Done", idle: "Idle" };

export default class PeekBar extends View {
  button(t, id, name, tip, action) {
    return div().id(id).size(26).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(action).child(icon(name, 14));
  }

  render() {
    const t = theme();
    const { terminal: address, overlay } = props() ?? {};
    const k = terminals().find((x) => x.address === address);
    const st = k?.status === "error" ? "blocked" : k?.status;
    const parent = k?.parent ? terminals().find((p) => p.address === k.parent) : null;
    const color = st === "working" ? t.working : st === "blocked" ? t.blocked : st === "done" ? t.done : t.dim;
    return h_flex().size_full().pl(12).pr(6).gap(8).items_center().bg(t.surface).border_b(1).border_color(t.border).text_size(12.5)
      .child(programIcon(k?.program, 14, t.muted) ?? icon(k?.program?.agent ? "bot" : "terminal", 14, t.muted))
      .child(div().min_w(0).truncate().font_medium().text_color(t.foreground).child(k?.name || k?.template || k?.program?.name || address || ""))
      .when(Boolean(st && WORDS[st]), (el) => el.child(h_flex().flex_none().gap(4).items_center().text_size(11.5).text_color(color)
        .when(st === "working", (el) => el.child(svg(ICON("spinner")).size(10).spin(900)))
        .when(st === "done", (el) => el.child(icon("circle-check", 11, color)))
        .child(WORDS[st])))
      .when(Boolean(parent), (el) => el.child(div().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(`under ${parent.name || parent.address}`)))
      .child(div().flex_1())
      .child(this.button(t, "pk-keep", "square-terminal", "Keep as a pane in this tab", () => { openAsPane(address); closeOverlay(overlay); }))
      .child(this.button(t, "pk-panel", "external", "Open in the side panel", () => { openInPanel(address); closeOverlay(overlay); }))
      .child(this.button(t, "pk-close", "x", "Close (it keeps running)", () => closeOverlay(overlay)));
  }
}
