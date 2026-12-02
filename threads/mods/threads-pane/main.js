// Modified from the "pane" mod shipped with Herdr App (Apache License 2.0), changed for the threads layout.
// A pane's header, for layouts that frame their panes:
//   { "tab": "active", "pane": { "header": { "content": { "mod": "threads-pane" } } } }
// Shows the program's icon (the app's program table), the agent's name or
// the terminal's title, the folder, and the agent's status; buttons split, zoom and close
// this pane. Props from the app: { pane, terminal }. Click: focus the pane.

import { View, div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { panes, spaces, props, run, theme, home, layout, notify } from "herdr";


// Match the first visible tab frame, including the active child of a stack.
function paneFrame(node) {
  if (!node || node.hidden) return null;
  if (node.content?.tab && node.content.pane) return node.content.pane;
  let children = node.children ?? [];
  if (node.type === "stack") {
    const visible = children.filter(child => !child.hidden);
    children = [visible.find(child => child.id === node.active) ?? visible[0]];
  }
  for (const child of children) {
    const frame = paneFrame(child);
    if (frame) return frame;
  }
  return null;
}

function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

function folder(cwd) {
  if (!cwd) return "";
  const h = home();
  return cwd === h ? "~" : cwd.startsWith(h + "/") ? "~" + cwd.slice(h.length) : cwd;
}

export default class Pane extends View {
  init() { this.hovered = false; }

  me() {
    return panes().find((p) => p.pane === props()?.pane);
  }

  button(t, id, icon, command, args) {
    return div()
      .id(id)
      .p(3)
      .rounded(4)
      .text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        run(command, args);
      })
      .child(svg(`mods/threads-sidebar/icons/${icon}.svg`).size(14));
  }

  /**
   * The terminal's address (`t38`), dim, after the folder: click copies it, for an agent
   * (`hc read t38`). It stays the same when spaces and tabs are renamed or share a name.
   */
  address(t, p, quiet) {
    if (!p.terminal) return null;
    const ref = p.terminal;
    return div()
      .id(`ph-id-${p.pane}`)
      .flex_none()
      .px(5)
      .h(18)
      .flex()
      .items_center()
      .rounded(5)
      .text_size(11)
      .text_color(quiet ? t.dim : t.muted)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(`Copy terminal address ${ref} for an agent`)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => {
        cx.stop_propagation();
        cx.write_to_clipboard(ref);
        notify({ title: "Copied", body: ref, level: "success", timeout: 2000 });
      })
      .child(p.terminal);
  }

  render(cx) {
    const t = theme();
    const p = this.me();
    if (!p) return div();
    // A mod pane's title is the mod's folder name; its tab's name says more (a file tab is named after its file).
    const tabName = p.mod ? spaces().flatMap(s => s.tabs).find(c => c.id === p.tab)?.name : null;
    const name = tabName || ((p.program?.agent || p.program?.shell) && p.program.name) || p.title || p.program?.name || "shell";
    // In a split tab the focused pane's header reads clearly and the others step back.
    const many = panes().filter(q => q.tab === p.tab).length > 1;
    const quiet = !p.focused && many;
    // Alone, the header only shows while the pointer is on the pane (actions.js fitPanes): its
    // buttons show with it. Split, they show while the pointer is on the header. Either way they
    // follow the name, clear of the details card that floats at the tab's top right.
    const actions = this.hovered || !many;
    const pic = icon(p.program, 14, quiet ? t.dim : t.muted);
    const st = p.status;
    const pane = p.pane;
    const bottom = paneFrame(layout())?.header?.position === "bottom";
    return h_flex()
      .id(`pane-head-${pane}`)
      .size_full()
      .px(10)
      .gap(8)
      .items_center()
      // No fill: the pane frame shows through.
      // Inside a card with 14 px corners and a 1 px border: round the outer edge to match.
      .when(bottom, el => el.border_t(1).rounded_b(7))
      .when(!bottom, el => el.border_b(1).rounded_t(7))
      .border_color(t.border)
      .text_size(12)
      .on_hover((hovered, cx) => { this.hovered = hovered; cx.notify(); })
      .on_click(() => run("pane.focus", { pane }))
      .when(Boolean(pic), (el) => el.child(pic))
      .child(div().flex_none().truncate().max_w(260).font_medium().text_color(quiet ? t.dim : t.foreground).child(name))
      .child(div().flex_shrink(1).min_w(0).truncate().text_color(t.dim).child(folder(p.cwd)))
      .when(actions, el => el.child(h_flex().flex_none().gap(2).items_center()
        .child(this.button(t, `ph-r-${pane}`, "split-right", "pane.split", { direction: "right", pane }))
        .child(this.button(t, `ph-d-${pane}`, "split-down", "pane.split", { direction: "down", pane }))
        .child(this.button(t, `ph-z-${pane}`, p.zoomed ? "unzoom" : "zoom", "pane.zoom", { pane }))
        .child(this.button(t, `ph-x-${pane}`, "close", "pane.close", { pane }))))
      .child(div().flex_1())
      .when(Boolean(p.terminal), el => el.child(this.address(t, p, quiet)))
      .when(st === "working", el => el.child(svg("mods/threads-sidebar/icons/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)))
      .when(st === "blocked", el => el.child(div().flex_none().px(6).h(18).flex().items_center().rounded(5).bg(t.blocked + "26").text_size(10.5).font_semibold().text_color(t.blocked).child("Needs you")))
      .when(st === "done", el => el.child(div().size(7).flex_none().rounded(4).bg(t.done)));
  }
}
