// The side panel's Preview tab: the file an agent pointed at, shown here instead of in another
// app. Files come from a Ctrl+click on a path in a terminal (link.js), from Mentions, from Go to,
// or from a link in a Markdown file shown here.
// The file itself is drawn by huntaway-files' Preview (vendored in ./huntaway): code with syntax
// colors, Markdown as Preview / Split / Code, images with zoom, a note with Open with its app for
// binary files (zip, pdf...) and files too large to read, and editing with Save.
// This view adds what an agent's file needs: the line it pointed at (an excerpt with that line lit,
// and the editor's cursor there), Mention (puts `path:12-20` back in the agent's prompt, the way a
// chat app attaches a file), Open in VS Code at the line, and the recent files.
// Shared state: "threads.file" = { path, line, endLine, on, from, at } (what to show),
// "threads.file.recent".
import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, settings, shared, terminals, notify, checking, window, watchFolder } from "herdr";
import { icon, currentThread, threads } from "./model.js";
import { openFile, openInEditor, insertText, mentionText, showPanel } from "./actions.js";
import { Preview as FilePreview } from "./huntaway/preview.js";
import { norm, dirname, basename, display } from "./huntaway/paths.js";

const KIND_ICON = { image: "image", binary: "files", markdown: "file-text", text: "file-text" };

/** UTF-16 offset of the start of 1-based line `n`. */
function lineStart(text, n) {
  let at = 0;
  for (let line = 1; line < n; line++) { const i = text.indexOf("\n", at); if (i === -1) break; at = i + 1; }
  return at;
}
const lineAt = (text, offset) => { let n = 1; for (let i = text.indexOf("\n"); i !== -1 && i < offset; i = text.indexOf("\n", i + 1)) n++; return n; };

export default class Preview extends View {
  init(_props, cx) {
    this.req = null; this.pv = new FilePreview(); this.jumped = null; this.excerptOff = false;
    this.handle = cx.focus_handle();
    if (checking()) return;
    // Another mod or link.js sets "threads.file"; pick it up. Once a file has loaded, put the
    // editor's cursor on the asked-for line (once per load).
    cx.spawn(async (cx) => {
      for (;;) {
        const r = shared("threads.file");
        if (r && r.at !== this.req?.at) this.open(r, cx);
        const pv = this.pv;
        if (pv.path && !pv.loading && pv.state && this.jumped !== pv.token) { this.jumped = pv.token; this.jump(); cx.notify(); }
        await cx.sleep(window()?.visible === false ? 2000 : 250);
      }
    });
  }

  async close() { this.pv?.close(); }

  open(r, cx) {
    const path = norm(r.path), on = r.on ?? null;
    const same = this.pv.path === path && this.pv.on === on && !this.pv.error;
    this.req = { ...r, path, on };
    this.excerptOff = false;
    if (same) { this.jump(); cx.notify(); return; }
    this.pv.open(path, on, cx);
    this.jumped = null;
    if (!on) this.watch(path, cx);
    cx.notify();
  }

  /** Reloads the file when it changes on disk (a local one), until another file opens. */
  watch(path, cx) {
    const dir = dirname(path), file = path.toLowerCase();
    cx.spawn(async (cx) => {
      while (this.pv.path === path) {
        let paths;
        try { paths = await watchFolder(dir); } catch { return; }
        if (this.pv.path !== path) return;
        if (paths.some((p) => { const n = norm(p).toLowerCase(); return n === file || n === dir.toLowerCase(); })) { this.pv.changed(cx); this.jumped = this.pv.token; }
      }
    });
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
    return h_flex().id(id).h(26).flex_none().px(label ? 8 : 0).when(!label, (el) => el.w(26)).gap(5).items_center().justify_center().rounded(6)
      .text_size(12).text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action)
      .child(icon(name, 13)).when(Boolean(label), (el) => el.child(label));
  }

  header(t) {
    const r = this.req, pv = this.pv;
    const status = pv.status();
    const where = status || display(dirname(r.path), r.on);
    const lines = r.line ? (r.endLine ? `L${r.line}–${r.endLine}` : `L${r.line}`) : "";
    const textual = this.text() !== null;
    return h_flex().flex_none().h(40).pl(12).pr(6).gap(4).items_center().border_b(1).border_color(t.border)
      .child(icon(KIND_ICON[pv.kind] ?? "file-text", 14, t.muted))
      .child(v_flex().flex_1().min_w(0).ml(4).tooltip(display(r.path, r.on))
        .child(h_flex().gap(6).items_center().min_w(0)
          .child(div().truncate().text_size(13).font_medium().text_color(t.foreground).child(basename(r.path)))
          .when(Boolean(lines), (el) => el.child(div().flex_none().text_size(11.5).text_color(t.working).child(lines))))
        .child(div().truncate().text_size(11).text_color(status ? t.accent : t.dim).child((r.on ? r.on + ": " : "") + where)))
      .when(!pv.editing, (el) => el
        .when(textual, (el) => el.child(this.button(t, "pv-mention", "corner-down-left", "Put this file (and the selected lines) in the agent's prompt", (_e, cx) => {
          const to = this.target();
          if (!to) { notify({ title: "No agent in this thread", level: "info", timeout: 2500 }); return; }
          const s = this.selection();
          const cwd = terminals().find((k) => k.address === to)?.cwd ?? null;
          insertText(mentionText(r.path, cwd, s.line, s.endLine) + " ", to, cx);
        }, "Mention")))
        .child(this.button(t, "pv-copy", "copy", "Copy path (with the line)", (_e, cx) => {
          const s = this.selection();
          cx.write_to_clipboard(display(r.path, r.on) + (s.line ? `:${s.line}${s.endLine ? "-" + s.endLine : ""}` : ""));
          notify({ title: "Copied", body: basename(r.path), level: "info", timeout: 1500 });
        }))
        .when(pv.kind !== "binary", (el) => el.child(this.button(t, "pv-code", "code", "Open in VS Code at this line", () => openInEditor(r.path, this.selection().line, r.on)))))
      // Edit / Save / Cancel and Open with its app, from huntaway-files' preview.
      .children(pv.tools(t));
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
      rows.push(h_flex().h(19).items_center().when(hit, (el) => el.bg(t.working + "22"))
        .child(div().w(44).flex_none().pr(10).text_right().text_color(hit ? t.working : t.dim).child(String(n)))
        .child(div().flex_1().min_w(0).truncate().text_color(hit ? t.foreground : t.muted).child(lines[n - 1].replace(/\t/g, "  ") || " ")));
    }
    return v_flex().flex_none().border_b(1).border_color(t.border).bg(t.surface)
      .child(h_flex().h(26).pl(12).pr(6).items_center().text_size(11.5).text_color(t.dim)
        .child(div().flex_1().child(r.line > lines.length ? `Line ${r.line} is past the end (${lines.length} lines)` : b > a ? `Lines ${a}–${b}` : `Line ${a}`))
        .child(div().id("pv-ex-x").size(20).flex().items_center().justify_center().rounded(4).hover((s) => s.bg(t.hover).text_color(t.foreground))
          .tooltip("Hide the excerpt").on_click((_e, cx) => { this.excerptOff = true; cx.notify(); }).child(icon("x", 11))))
      .child(v_flex().pb(6).font_family(settings().font_family).text_size(12).children(rows));
  }

  render() {
    const t = theme();
    const r = this.req, pv = this.pv;
    const recent = (shared("threads.file.recent") ?? []).filter((f) => norm(f.path) !== r?.path).slice(0, 6);
    if (!r || !pv.path) return v_flex().size_full().bg(t.canvas).child(this.empty(t)).when(recent.length > 0, (el) => el.child(this.recent(t, recent)));
    const text = this.text();
    const excerpt = r.line && text !== null && !pv.loading && !pv.editing && !this.excerptOff ? this.excerpt(t, text) : null;
    // Markdown's Preview / Split / Code, or an image's zoom: a row of its own under the header.
    const modes = pv.modes(t) ?? pv.zoomControls(t);
    return v_flex().id("pv-root").size_full().min_h(0).bg(t.canvas).text_color(t.foreground).text_size(13)
      .track_focus(this.handle)
      .on_key_down((e, cx) => { if (pv.key(e, cx)) cx.stop_propagation(); })
      .on_mouse_down("left", () => this.handle.focus())
      .child(this.header(t))
      .when(Boolean(modes), (el) => el.child(h_flex().flex_none().h(36).px(10).items_center().border_b(1).border_color(t.border).child(modes)))
      .when(Boolean(excerpt), (el) => el.child(excerpt))
      // Links in a Markdown file open here too.
      .child(pv.body(t, (path, on) => openFile(path, null, on ?? null, r.from ?? null)))
      .when(recent.length > 0, (el) => el.child(this.recent(t, recent)));
  }

  recent(t, recent) {
    return h_flex().id("pv-recent").flex_none().h(34).px(8).gap(4).items_center().overflow_x_scroll().border_t(1).border_color(t.border)
      .child(icon("history", 12, t.dim))
      .children(recent.map((f, i) => h_flex().id(`pv-r${i}`).flex_none().h(24).px(8).items_center().rounded(5).text_size(11.5).text_color(t.muted)
        .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(f.path)
        .on_click(() => openFile(f.path, f.line, f.on))
        .child(basename(f.path) + (f.line ? `:${f.line}` : ""))));
  }

  empty(t) {
    return v_flex().flex_1().gap(8).items_center().justify_center().px(28).text_color(t.dim)
      .child(icon("file-text", 22, t.dim))
      .child(div().text_size(13).font_medium().text_color(t.muted).child("No file open"))
      .child(div().text_size(12).text_center().child("Ctrl+click a path an agent printed, or pick one under Mentions."))
      .child(this.button(t, "pv-mentions", "at-sign", "Show Mentions", () => showPanel("mentions"), "Mentions"));
  }
}
