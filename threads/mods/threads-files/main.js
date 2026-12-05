// threads-files: the side panel's Files tab. The thread's project as a tree, and the file you
// pick — or the one an agent printed and you Ctrl+clicked, or chose under Mentions or Go to —
// in a preview beside it. A wide panel (680 px and up) shows both side by side, as T3 Code's
// file panel does; a narrow one shows one at a time, with ‹ back to the tree. Nothing opens in a
// tab of its own: in threads a tab is a thread.
// Expand (the button beside ×, or F11) gives the tab the whole work area to read or edit a file
// — Markdown's Split above all — with the thread's terminals hidden (still running); F11, Esc or
// the button again puts them back (actions.js expandFiles / collapseFiles).
// The same mod is the tree's right-click menu and its dialogs (props().role).
// Shared on its own too, for any layout: as a block in place of Herdr's Files panel, or over the
// window (an overlay, no role) where the layout has none, opened by a Ctrl+click on a path or
// from the palette. There it has no side panel: no Expand, no Mentions (actions.js inThreads).
// Shared state: "threads.file" = { path, line, endLine, on, from, at } (what to show; actions.js
// openFile sets it), "threads.file.recent", "threads.folder" = { path, at } (a folder to reveal).
import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { props, theme, shared, setShared, nextCommand, checking, layout, window, closeOverlay } from "herdr";
import { Tree, filesShown } from "./tree.js";
import { Viewer } from "./viewer.js";
import { Menu, Dialog } from "./menu.js";
import { icon, find, iconsFrom } from "./model.js";
import { showPanel, openFile, filesExpanded, toggleFiles, collapseFiles, inThreads } from "./actions.js";

iconsFrom("threads-files");

const ROLES = { menu: Menu, dialog: Dialog };
const WIDE = 680, TREE_WIDTH = 250, TREE_WIDTH_EXPANDED = 290;

export default class Files extends View {
  init(_props, cx) {
    const Role = ROLES[props()?.role];
    this.handle = cx.focus_handle();
    if (Role) { this.role = new Role(); this.role.init(cx, this.handle); return; }
    this.viewHandle = cx.focus_handle();
    // Over the window: opened as an overlay, not a block of a layout.
    this.floating = Boolean(props()?.overlay);
    this.width = null;
    this.viewer = new Viewer();
    this.tree = new Tree();
    this.tree.init(cx, this.handle, (path, on) => this.pick(path, on));
    // A file asked for just now (the tab wasn't loaded while the panel was hidden) shows at once.
    const r = shared("threads.file");
    this.seen = r?.at ?? null; this.seenFolder = shared("threads.folder")?.at ?? null;
    this.view = "tree";
    if (r) { this.viewer.open(r, cx); this.tree.reveal(r.path, r.on, cx); if (Date.now() - r.at < 5000) this.view = "file"; }
    if (checking()) return;
    if (this.floating) { setShared("threads.files.floating", Date.now()); cx.timer.after(100, () => this.handle.focus()); }
    cx.spawn(async (cx) => {
      for (;;) {
        // Says it is open, so a Ctrl+click shows its file here instead of opening another.
        if (this.floating) setShared("threads.files.floating", Date.now());
        const f = shared("threads.file");
        if (f && f.at !== this.seen) {
          this.seen = f.at; this.view = "file";
          this.viewer.open(f, cx); this.tree.reveal(f.path, f.on, cx);
        }
        const d = shared("threads.folder");
        if (d && d.at !== this.seenFolder) { this.seenFolder = d.at; this.view = "tree"; this.tree.revealFolder(d.path, cx); }
        if (this.viewer.poll()) cx.notify();
        this.viewer.shown((this.floating || filesShown()) && window()?.visible !== false, cx);
        if (filesExpanded() !== this.expanded) { this.expanded = filesExpanded(); cx.notify(); }
        await cx.sleep(window()?.visible === false ? 2000 : 250);
      }
    });
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (command === "focus") (this.view === "file" && !this.wide() ? this.viewHandle : this.handle).focus();
        cx.notify();
      }
    });
  }

  /** A file picked in the tree: shown here, and remembered among the recent ones. */
  pick(path, on) { openFile(path, null, on); }

  /** The ×, or Esc in the preview: close the file (not while editing). The tree takes the tab. */
  closeFile(cx) {
    if (this.viewer.pv.editing) return;
    if (this.floating) { this.closeWindow(); return; }
    // Done reading: the thread comes back too.
    if (filesExpanded()) collapseFiles();
    this.viewer.clear();
    this.tree.reveal(null, null, cx);
    // So the tab doesn't show it again when it loads next (the panel was hidden meanwhile).
    setShared("threads.file", null);
    this.view = "tree";
    this.handle.focus();
    cx.notify();
  }

  /** Files over the window closes; what it showed is kept for next time. */
  closeWindow() {
    setShared("threads.files.floating", null);
    closeOverlay(props().overlay);
  }

  /** Tree and file side by side: room enough (its own width, once known), or expanded. */
  wide() {
    if (filesExpanded() || this.floating) return true;
    return (this.width ?? find(layout(), "panel")?.size?.px ?? 420) >= WIDE;
  }

  /** Expand over the thread, or back beside it (threads only: elsewhere there is no thread). */
  expandButton(t, id) {
    if (!inThreads()) return null;
    const on = filesExpanded();
    return h_flex().id(id).size(26).flex_none().items_center().justify_center().rounded(5).cursor_pointer()
      .text_color(on ? t.foreground : t.muted).when(on, (el) => el.bg(t.raised))
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(on ? "Back beside the terminals (F11 or Esc)" : "Expand over the terminals (F11)")
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(() => toggleFiles())
      .child(icon(on ? "fullscreen-off" : "fullscreen-on", 13));
  }

  /** Keys both columns share: Esc collapses first (F11 is keys.json's, anywhere in threads). */
  sharedKey(e, cx) {
    if (e.keystroke === "escape" && filesExpanded() && !this.viewer.pv.editing && !this.tree.query) { collapseFiles(); cx.stop_propagation(); return true; }
    return false;
  }

  async close() {
    if (this.floating) setShared("threads.files.floating", null);
    this.role?.close?.(); this.tree?.close(); this.viewer?.close();
  }

  empty(t) {
    return v_flex().flex_1().gap(8).items_center().justify_center().px(28).text_color(t.dim)
      .child(icon("file-text", 22, t.dim))
      .child(div().text_size(13).font_medium().text_color(t.muted).child("No file open"))
      .child(div().text_size(12).text_center().child(inThreads()
        ? "Pick one in the tree, Ctrl+click a path an agent printed, or look under Mentions."
        : "Pick one in the tree, or Ctrl+click a path an agent printed."))
      .when(inThreads(), (el) => el.child(h_flex().id("tf-mentions").h(26).px(8).gap(5).items_center().rounded(5).text_size(12).text_color(t.muted)
        .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click(() => showPanel("mentions"))
        .child(icon("at-sign", 13)).child("Mentions")));
  }

  previewColumn(t, back) {
    const pv = this.viewer.pv;
    return v_flex().id("tf-view").flex_1().min_w(0).h_full().min_h(0)
      .track_focus(this.viewHandle)
      .on_key_down((e, cx) => {
        if (pv.key(e, cx)) cx.stop_propagation();
        else if (this.sharedKey(e, cx)) return;
        else if (e.keystroke === "escape" && !pv.editing && this.viewer.req) { this.closeFile(cx); cx.stop_propagation(); }
      })
      .on_mouse_down("left", () => this.viewHandle.focus())
      .child(this.viewer.req && pv.path ? this.viewer.render(t, back, (_e, cx) => this.closeFile(cx), this.expandButton(t, "tf-expand")) : this.empty(t));
  }

  treeColumn(t, cx, width) {
    return v_flex().id("tf-tree-wrap").when(width, (el) => el.w(width).flex_none().border_r(1).border_color(t.border)).when(!width, (el) => el.flex_1()).min_w(0).h_full()
      .track_focus(this.handle).on_key_down((e, cx) => {
        if (this.sharedKey(e, cx)) return;
        // Over the window, Esc with nothing to clear closes it.
        if (this.floating && e.keystroke === "escape" && !this.tree.query) { this.closeWindow(); cx.stop_propagation(); return; }
        this.tree.key(e, cx);
      })
      // Expanded with no file open: the way back sits on the tree's own row.
      .child(this.tree.render(cx, t, filesExpanded() && !width ? this.expandButton(t, "tf-expand-tree") : null));
  }

  render(cx) {
    if (this.role) return this.role.render(cx);
    const t = theme();
    this.tree.request(cx);
    this.tree.sync(cx);
    const root = h_flex().id("tf").size_full().min_h(0).items_start().bg(t.canvas).text_color(t.foreground).text_size(13)
      .on_size_change((size, cx) => { if (Math.abs((this.width ?? 0) - size.width) >= 1) { this.width = size.width; cx.notify(); } });
    const open = Boolean(this.viewer.req && this.viewer.pv.path);
    // Over the window: always both, the file's side saying what to do until one is picked.
    if (this.floating) return root.child(this.treeColumn(t, cx, TREE_WIDTH_EXPANDED)).child(this.previewColumn(t, null));
    // Wide: tree and file side by side; with no file open the tree takes the whole tab.
    if (this.wide() && open) return root.child(this.treeColumn(t, cx, filesExpanded() ? TREE_WIDTH_EXPANDED : TREE_WIDTH)).child(this.previewColumn(t, null));
    if (this.view === "file" && open) return root.child(this.previewColumn(t, (_e, cx) => { this.view = "tree"; this.handle.focus(); cx.notify(); }));
    return root.child(this.treeColumn(t, cx, null));
  }
}
