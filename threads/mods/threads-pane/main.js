// Modified from the "pane" mod shipped with Herdr App (Apache License 2.0), changed for the threads layout.
// A pane's header, for layouts that frame their panes:
//   { "tab": "active", "pane": { "header": { "content": { "mod": "threads-pane" } } } }
// Shows the program's icon (the app's program table), the agent's name or
// the terminal's title, the folder, and the agent's status; buttons split, zoom and close
// this pane. Props from the app: { pane, terminal }. Click: focus the pane.

import { View, div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { panes, spaces, props, run, theme, home, layout, notify, machines, window, readTextFile } from "herdr";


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

// More than one machine registered: a local terminal's address gets this computer's machine name
// before it ("lenovo-m4/t7"), so an agent knows which one; the name is what this computer's peers
// call it (herdr-core peers.json: calls_me). With only this computer, addresses stay bare.
let localName = null, nameAt = 0, nameAsking = false;
async function readLocalName() {
  const base = home().replace(/\\/g, "/").replace(/\/+$/, "");
  const dir = window()?.platform === "windows" ? `${base}/AppData/Local/herdr-core/default` : `${base}/.local/state/herdr-core/default`;
  try {
    const doc = JSON.parse(await readTextFile(`${dir}/peers.json`));
    const names = Object.values(doc ?? {}).map((p) => p?.calls_me).filter((s) => typeof s === "string" && s.trim());
    if (!names.length) return null;
    const count = new Map();
    for (const n of names) count.set(n.trim(), (count.get(n.trim()) ?? 0) + 1);
    return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
  } catch { return null; }
}
function ensureLocalName(cx) {
  if (!machines().some((m) => m.name)) return; // only this computer: no prefix
  if (nameAsking || (localName && Date.now() - nameAt < 60000)) return;
  nameAsking = true;
  cx.spawn(async (cx) => {
    const got = await readLocalName();
    nameAsking = false; nameAt = Date.now();
    if (got && got !== localName) { localName = got; cx.notify(); }
  });
}
const withMachine = (address) => {
  const a = String(address ?? "");
  return a.includes("/") || !localName ? a : `${localName}/${a}`;
};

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
  init(_p, cx) {
    this.hovered = false;
    ensureLocalName(cx);
    cx.timer.every(60000, (cx) => ensureLocalName(cx));
  }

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
   * The terminal's address (`t38`), dim, after the folder: click copies it, to tell another agent
   * (`hc read t38`, `hc send t38`, ...). It stays the same when spaces and tabs are renamed or
   * share a name.
   */
  address(t, p, quiet) {
    if (!p.terminal) return null;
    const sp = spaces().find((s) => s.tabs.some((tb) => tb.id === p.tab));
    const ref = sp?.machine ? p.terminal : withMachine(p.terminal);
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
      .tooltip(`Copy terminal address ${ref} for another agent`)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => {
        cx.stop_propagation();
        cx.write_to_clipboard(ref);
        notify({ title: "Copied", body: ref, level: "success", timeout: 2000 });
      })
      .child(ref);
  }

  render(cx) {
    const t = theme();
    const p = this.me();
    if (!p) return div();
    // A mod pane's title is the mod's folder name; its tab's name says more (a file tab is named after its file).
    const tabName = p.mod ? spaces().flatMap(s => s.tabs).find(c => c.id === p.tab)?.name : null;
    const name = tabName || ((p.program?.agent || p.program?.shell) && p.program.name) || p.title || p.program?.name || "shell";
    // In a split tab the focused pane's header reads clearly and the others step back.
    const quiet = !p.focused && panes().filter(q => q.tab === p.tab).length > 1;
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
      .child(div().flex_1().truncate().text_color(t.dim).child(folder(p.cwd)))
      .when(Boolean(p.terminal), el => el.child(this.address(t, p, quiet)))
      .when(st === "working", el => el.child(svg("mods/threads-sidebar/icons/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)))
      .when(st === "blocked", el => el.child(div().flex_none().px(6).h(18).flex().items_center().rounded(5).bg(t.blocked + "26").text_size(10.5).font_semibold().text_color(t.blocked).child("Needs you")))
      .when(st === "done", el => el.child(div().size(7).flex_none().rounded(4).bg(t.done)))
      .when(this.hovered, el => el
        .child(this.button(t, `ph-r-${pane}`, "split-right", "pane.split", { direction: "right", pane }))
        .child(this.button(t, `ph-d-${pane}`, "split-down", "pane.split", { direction: "down", pane }))
        .child(this.button(t, `ph-z-${pane}`, p.zoomed ? "unzoom" : "zoom", "pane.zoom", { pane }))
        .child(this.button(t, `ph-x-${pane}`, "close", "pane.close", { pane })));
  }
}
