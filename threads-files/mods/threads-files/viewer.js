// The Files tab's preview: the file an agent pointed at, or one picked in the tree, shown here
// instead of in another app or a tab of its own (in threads a tab is a thread).
// The file itself is drawn by huntaway-files' Preview (./lib/preview.js): code with syntax colors,
// Markdown as Preview / Split / Code, images with zoom, a card with Open with its app for binary
// files (zip, pdf...) and files too large to read, and editing with Save.
// This adds what an agent's file needs: the line it pointed at (an excerpt with that line lit,
// and the editor's cursor there), Mention (puts `path:12-20` back in the agent's prompt, the way a
// chat app attaches a file), Open in VS Code at the line, and the recent files.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { settings, shared, terminals, notify, watchFolder } from "herdr";
import { icon, currentThread, threads } from "./model.js";
import { openFile, openInEditor, insertText, mentionText } from "./actions.js";
import { Preview as FilePreview } from "./lib/preview.js";
import { norm, dirname, basename, display, friendly } from "./lib/paths.js";

const KIND_ICON = { image: "image", binary: "files", markdown: "file-text", text: "file-text" };

/** UTF-16 offset of the start of 1-based line `n`. */
function lineStart(text, n) {
  let at = 0;
  for (let line = 1; line < n; line++) { const i = text.indexOf("\n", at); if (i === -1) break; at = i + 1; }
  return at;
}
const lineAt = (text, offset) => { let n = 1; for (let i = text.indexOf("\n"); i !== -1 && i < offset; i = text.indexOf("\n", i + 1)) n++; return n; };

export class Viewer {
  constructor() { this.req = null; this.pv = new FilePreview(); this.jumped = null; this.excerptOff = false; }

  close() { this.unwatch(); this.pv?.close(); }

  /** Closes the file: nothing shown until another opens. */
  clear() { this.unwatch(); this.pv.close(); this.pv = new FilePreview(); this.req = null; this.jumped = null; this.excerptCache = null; }

  /** Called on every poll: once a file has loaded, put the cursor on the asked-for line (once). */
  poll() {
    const pv = this.pv;
    if (pv.path && !pv.loading && pv.state && this.jumped !== pv.token) { this.jumped = pv.token; this.jump(); return true; }
    return false;
  }

  /** `r` = { path, line, endLine, on, from, at } (shared "threads.file"). */
  open(r, cx) {
    const path = norm(r.path), on = r.on ?? null;
    const same = this.pv.path === path && this.pv.on === on && !this.pv.error;
    this.req = { ...r, path, on };
    this.excerptOff = false;
    if (same) { this.jump(); cx.notify(); return; }
    this.unwatch();
    this.pv.open(path, on, cx);
    this.jumped = null;
    if (!on) this.watch(path, cx);
    cx.notify();
  }

  /** Reloads the file when it changes on disk (a local one), until another file opens, it closes
   *  or the Files tab hides. A pending watch holds the folder open, so each of those cancels it. */
  watch(path, cx) {
    const dir = dirname(path), file = path.toLowerCase(), me = {};
    this.watching = me; this.paused = null;
    cx.spawn(async (cx) => {
      while (this.watching === me && this.pv.path === path) {
        let paths;
        const w = watchFolder(dir);
        this.watchCall = w;
        try { paths = await w; } catch { return; } finally { if (this.watchCall === w) this.watchCall = null; }
        if (this.watching !== me || this.pv.path !== path) return;
        if (paths.some((p) => { const n = norm(p).toLowerCase(); return n === file || n === dir.toLowerCase(); })) { this.pv.changed(cx); this.jumped = this.pv.token; }
      }
    });
  }

  unwatch() { this.watching = null; this.paused = null; const w = this.watchCall; this.watchCall = null; w?.cancel?.(); }

  /** Called on every poll with whether the Files tab shows: hidden, it lets the folder go; shown
   *  again, it reads the file anew (it may have changed meanwhile) and watches again. */
  shown(on, cx) {
    const path = this.pv.path;
    if (!on && this.watching && path) { this.unwatch(); this.paused = path; }
    else if (on && this.paused) {
      const was = this.paused; this.paused = null;
      if (was === path && !this.pv.on) { this.pv.changed(cx); this.jumped = this.pv.token; this.watch(path, cx); }
    }
  }

  /** The file's text, when it is one (not an image, binary or unreadable file). */
  text() {
    const pv = this.pv;
    return pv.textual && typeof pv.text === "string" && !pv.error ? pv.text : null;
  }

  /** The cursor at the start of the asked-for line (a selection of a long line scrolls sideways). */
  jump() {
    const text = this.text(), line = this.req?.line;
    if (!this.pv.state || text === null) return;
    const at = line ? lineStart(text, line) : 0;
    this.pv.state.set_selected_range({ start: at, end: at });
  }

  /** Lines the person selected in the editor, else the line it was opened at. */
  selection() {
    const text = this.text(), st = this.pv.state;
    const asked = { line: this.req?.line ?? null, endLine: this.req?.endLine ?? null };
    if (!st || text === null) return asked;
    const r = st.selected_range();
    if (r.start === r.end) return asked;
    const a = lineAt(text, Math.min(r.start, r.end)), b = lineAt(text, Math.max(r.start, r.end) - 1);
    return { line: a, endLine: b > a ? b : null };
  }

  /** The agent to tell: the one whose output opened this, if still there, else the thread's lead. */
  target() {
    const from = this.req?.from;
    if (from && terminals().some((k) => k.address === from && k.state === "live")) return from;
    return currentThread(threads())?.lead?.address ?? null;
  }

  button(t, id, name, tip, action, label) {
    return h_flex().id(id).h(26).flex_none().px(label ? 8 : 0).when(!label, (el) => el.w(26)).gap(5).items_center().justify_center().rounded(5)
      .text_size(12).text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action)
      .child(icon(name, 13)).when(Boolean(label), (el) => el.child(label));
  }

  /** 44 px, like the other panel tabs. `back`: a ‹ to the tree (the panel is too narrow for both);
   *  `onClose`: the × (not while editing, so unsaved changes can't go with it); `expand`: the
   *  expand / collapse button (an element), beside the ×. */
  header(t, back, onClose, expand) {
    const r = this.req, pv = this.pv;
    const status = pv.status();
    const where = status || display(friendly(dirname(r.path), r.on), r.on);
    const lines = r.line ? (r.endLine ? `L${r.line}–${r.endLine}` : `L${r.line}`) : "";
    const textual = this.text() !== null;
    return h_flex().flex_none().h(44).pl(back ? 4 : 12).pr(6).gap(4).items_center().border_b(1).border_color(t.border)
      .when(Boolean(back), (el) => el.child(this.button(t, "pv-back", "chevron-left", "Back to the files", back)))
      .child(icon(KIND_ICON[pv.kind] ?? "file-text", 14, t.muted))
      .child(v_flex().flex_1().min_w(0).ml(4).tooltip(display(r.path, r.on))
        .child(h_flex().gap(6).items_center().min_w(0)
          .child(div().truncate().text_size(13).font_medium().text_color(t.foreground).child(basename(r.path)))
          .when(Boolean(lines), (el) => el.child(div().flex_none().text_size(11.5).text_color(t.accent).child(lines))))
        .child(div().truncate().text_size(11).text_color(status ? t.accent : t.dim).child((r.on ? r.on + ": " : "") + where)))
      .when(!pv.editing, (el) => el
        .when(textual, (el) => el.child(this.button(t, "pv-mention", "corner-down-left", "Put this file (and the selected lines) in the agent's prompt", (_e, cx) => {
          const to = this.target();
          if (!to) { notify({ title: "No agent in this tab", level: "info", timeout: 2500 }); return; }
          const s = this.selection();
          const cwd = terminals().find((k) => k.address === to)?.cwd ?? null;
          insertText(mentionText(r.path, cwd, s.line, s.endLine) + " ", to, cx);
        }, "Mention")))
        .child(this.button(t, "pv-copy", "copy", "Copy path (with the line)", (_e, cx) => {
          const s = this.selection();
          cx.write_to_clipboard(display(r.path, r.on) + (s.line ? `:${s.line}${s.endLine ? "-" + s.endLine : ""}` : ""));
          notify({ title: "Copied", body: basename(r.path), level: "info", timeout: 1500 });
        }))
        .when(pv.kind !== "binary", (el) => el.child(this.button(t, "pv-code", "vscode", "Open in VS Code at this line", () => openInEditor(r.path, this.selection().line, r.on)))))
      // Edit / Save / Cancel and Open with its app, from huntaway-files' preview.
      .children(pv.tools(t))
      .when(Boolean(expand), (el) => el.child(div().w(1).h(16).mx(2).flex_none().bg(t.border)).child(expand))
      .when(!pv.editing, (el) => el.child(this.button(t, "pv-close", "x", "Close file", onClose)));
  }

  /** A segment of the view bar: like the panel's tabs (raised when on), a size smaller. */
  segment(t, id, name, label, tip, on, action) {
    return h_flex().id(id).h(24).flex_none().px(label ? 8 : 0).when(!label, (el) => el.w(24)).gap(5).items_center().justify_center().rounded(5)
      .cursor_pointer().text_size(12).text_color(on ? t.foreground : t.muted)
      .when(on, (el) => el.bg(t.raised)).when(!on, (el) => el.hover((s) => s.bg(t.hover).text_color(t.foreground)))
      .when(Boolean(tip), (el) => el.tooltip(tip))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action)
      .when(Boolean(name), (el) => el.child(icon(name, 13)))
      .when(Boolean(label), (el) => el.child(label));
  }

  /** Under the header, for Markdown: Preview / Split / Code; for an image: its zoom. Else null. */
  viewBar(t) {
    const pv = this.pv;
    if (pv.kind === "markdown" && typeof pv.text === "string" && !pv.error) {
      const views = [["preview", "eye", "Preview", "Rendered"], ["split", "columns-2", "Split", "Source beside the rendered page"], ["code", "code", "Code", "Source only"]];
      return h_flex().gap(2).items_center()
        .children(views.map(([v, name, label, tip]) => this.segment(t, `pv-mode-${v}`, name, label, tip, pv.mdView === v, (_e, cx) => pv.view(v, cx))));
    }
    if (pv.kind === "image" && pv.image && pv.imageSize) {
      return h_flex().gap(2).items_center()
        .child(this.segment(t, "pv-zoom-out", "minus", null, "Zoom out (Ctrl+-)", false, (_e, cx) => pv.zoomStep(-1, cx)))
        .child(this.segment(t, "pv-zoom-level", null, pv.zoom ? `${Math.round(pv.zoom * 100)}%` : `Fit · ${Math.round(pv.scale() * 100)}%`,
          pv.zoom ? "Fit (Ctrl+0)" : "Actual size (Ctrl+1)", false, (_e, cx) => pv.setZoom(pv.zoom ? null : 1, cx)))
        .child(this.segment(t, "pv-zoom-in", "plus", null, "Zoom in (Ctrl++)", false, (_e, cx) => pv.zoomStep(1, cx)));
    }
    return null;
  }

  /** The lines around the one it points at, the target lit: in view whatever the editor's scroll. */
  excerpt(t, text) {
    const r = this.req;
    if (this.excerptCache?.text !== text) this.excerptCache = { text, lines: text.replace(/^﻿/, "").split(/\r?\n/) };
    const lines = this.excerptCache.lines;
    const a = Math.min(r.line, lines.length), b = Math.min(Math.max(a, r.endLine ?? a), lines.length);
    const from = Math.max(1, a - 3), to = Math.min(lines.length, b + 5, from + 14);
    const rows = [];
    for (let n = from; n <= to; n++) {
      const hit = n >= a && n <= b;
      rows.push(h_flex().h(19).items_center().when(hit, (el) => el.bg(t.accent + "22"))
        .child(div().w(44).flex_none().pr(10).text_right().text_color(hit ? t.accent : t.dim).child(String(n)))
        .child(div().flex_1().min_w(0).truncate().text_color(hit ? t.foreground : t.muted).child(lines[n - 1].replace(/\t/g, "  ") || " ")));
    }
    return v_flex().flex_none().border_b(1).border_color(t.border).bg(t.surface)
      .child(h_flex().h(26).pl(12).pr(6).items_center().text_size(11.5).text_color(t.dim)
        .child(div().flex_1().child(r.line > lines.length ? `Line ${r.line} is past the end (${lines.length} lines)` : b > a ? `Lines ${a}–${b}` : `Line ${a}`))
        .child(div().id("pv-ex-x").size(20).flex().items_center().justify_center().rounded(4).hover((s) => s.bg(t.hover).text_color(t.foreground))
          .tooltip("Hide the excerpt").on_click((_e, cx) => { this.excerptOff = true; cx.notify(); }).child(icon("x", 11))))
      .child(v_flex().pb(6).font_family(settings().font_family).text_size(12).children(rows));
  }

  recent(t, recent) {
    return h_flex().id("pv-recent").flex_none().h(34).px(8).gap(4).items_center().overflow_x_scroll().border_t(1).border_color(t.border)
      .child(icon("history", 12, t.dim))
      .children(recent.map((f, i) => h_flex().id(`pv-r${i}`).flex_none().h(24).px(8).items_center().rounded(5).text_size(11.5).text_color(t.muted)
        .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(f.path)
        .on_click(() => openFile(f.path, f.line, f.on))
        .child(basename(f.path) + (f.line ? `:${f.line}` : ""))));
  }

  /** The preview column. `back`: shown alone in a narrow panel, with a way back to the tree. */
  render(t, back, onClose, expand) {
    const r = this.req, pv = this.pv;
    const recent = (shared("threads.file.recent") ?? []).filter((f) => norm(f.path) !== r.path).slice(0, 6);
    const text = this.text();
    const excerpt = r.line && text !== null && !pv.loading && !pv.editing && !this.excerptOff ? this.excerpt(t, text) : null;
    // Markdown's Preview / Split / Code, or an image's zoom: a row of its own under the header,
    // threads' own (huntaway's boxed switch with the yellow selection doesn't fit the panel).
    const modes = this.viewBar(t);
    return v_flex().id("pv-col").size_full().min_w(0).min_h(0)
      .child(this.header(t, back, onClose, expand))
      .when(Boolean(modes), (el) => el.child(h_flex().flex_none().h(36).px(8).items_center().border_b(1).border_color(t.border).child(modes)))
      .when(Boolean(excerpt), (el) => el.child(excerpt))
      // Links in a Markdown file open here too.
      .child(pv.body(t, (path, on) => openFile(path, null, on ?? null, r.from ?? null)))
      .when(recent.length > 0, (el) => el.child(this.recent(t, recent)));
  }
}
