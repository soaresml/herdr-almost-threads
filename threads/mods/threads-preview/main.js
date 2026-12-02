// The side panel's Preview tab: the file an agent pointed at, opened at its line. Files come from
// a Ctrl+click on a path in a terminal (link.js), from Mentions, or from Go to. The selected lines
// can go back to the agent as `path:12-20` in its prompt, the way a chat app attaches a file.
// Shared state: "threads.file" = { path, line, on, from, at } (what to show), "threads.file.recent".
import { View, div } from "gpui-kit";
import { h_flex, v_flex, Editor, EditorState } from "gpui-base";
import { theme, settings, shared, terminals, readTextFile, notify, checking, window } from "herdr";
import { icon, currentThread, threads } from "./model.js";
import { openFile, openInEditor, openUrl, insertText, mentionText, showPanel } from "./actions.js";

const LANG = { ts: "js", tsx: "js", mts: "js", cts: "js", jsx: "js", mjs: "js", cjs: "js", toml: "yaml", yml: "yaml", jsonc: "json",
  json5: "json", jsonl: "json", svelte: "html", vue: "html", htm: "html", xml: "html", svg: "html", markdown: "md", mdx: "md", ps1: "sh", bash: "sh", zsh: "sh" };
const IMAGE = /\.(png|jpe?g|gif|webp|bmp|ico)$/i;
const MAX = 2_000_000;
const base = (p) => (p ?? "").replace(/[\\/]+$/, "").split(/[\\/]/).pop();
const dir = (p) => { const s = (p ?? "").replace(/\\/g, "/"); return s.slice(0, s.lastIndexOf("/")); };

/** UTF-16 offsets of the start and end of 1-based lines a..b. */
function lineRange(text, a, b = a) {
  let start = 0, line = 1;
  while (line < a) { const n = text.indexOf("\n", start); if (n === -1) break; start = n + 1; line++; }
  let end = start;
  while (line <= b) { const n = text.indexOf("\n", end); if (n === -1) { end = text.length; break; } end = line === b ? n : n + 1; line++; }
  if (end > start && text[end - 1] === "\r") end--;
  return { start, end };
}
const lineAt = (text, offset) => { let n = 1; for (let i = text.indexOf("\n"); i !== -1 && i < offset; i = text.indexOf("\n", i + 1)) n++; return n; };

export default class Preview extends View {
  init(_props, cx) {
    this.req = null; this.text = null; this.error = null; this.state = null; this.loading = false; this.token = 0;
    if (checking()) return;
    // Another mod or link.js sets "threads.file"; pick it up while the panel shows.
    cx.spawn(async (cx) => {
      for (;;) {
        const r = shared("threads.file");
        if (r && r.at !== this.req?.at) this.open(r, cx);
        await cx.sleep(window()?.visible === false ? 2000 : 250);
      }
    });
  }

  open(r, cx) {
    const same = this.req && this.req.path === r.path && (this.req.on ?? null) === (r.on ?? null) && this.text !== null;
    this.req = r;
    this.excerptOff = false;
    if (same) { this.jump(cx); cx.notify(); return; }
    this.state?.release(); this.state = null; this.text = null; this.error = null;
    if (IMAGE.test(r.path)) { this.error = "image"; cx.notify(); return; }
    this.loading = true; const token = ++this.token;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const text = await readTextFile(r.path, { on: r.on ?? null });
        if (token !== this.token) return;
        if (text === null) this.error = "This file doesn't exist (or isn't readable).";
        else if (text.includes("\0")) this.error = "Binary file — no preview.";
        else if (text.length > MAX) this.error = "Too large to preview here; open it in VS Code.";
        else {
          this.text = text;
          this.lines = text.split(/\r?\n/);
          const t = theme(), ext = (r.path.match(/\.([^./\\]+)$/)?.[1] ?? "txt").toLowerCase();
          this.state = EditorState.new({
            language: LANG[ext] ?? ext, value: text, readonly: true, soft_wrap: false,
            font_family: settings().font_family, font_size: 12.5,
            syntax: { keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6, boolean: t.ansi6 },
          });
          this.jump(cx);
        }
      } catch (e) { if (token === this.token) this.error = String(e?.message ?? e); }
      finally { if (token === this.token) { this.loading = false; cx.notify(); } }
    });
  }

  /**
   * Select the asked-for line, which scrolls the editor to it. The editor only scrolls as far as
   * needed, so it first goes a screen further down, then back: the line ends up near the top
   * third instead of on the bottom edge.
   */
  jump(cx) {
    if (!this.state || this.text === null) return;
    const { line, endLine } = this.req;
    if (!line) { this.state.set_selected_range({ start: 0, end: 0 }); return; }
    // A cursor at the line's start, not a selection: selecting a long line scrolls sideways.
    const at = lineRange(this.text, line).start, target = { start: at, end: at };
    const total = lineAt(this.text, this.text.length);
    const below = lineRange(this.text, Math.min(total, (endLine ?? line) + 24)).start;
    this.state.set_selected_range({ start: below, end: below });
    const state = this.state;
    if (cx) cx.timer.after(60, (cx) => { if (this.state === state) { state.set_selected_range(target); cx.notify(); } });
    else state.set_selected_range(target);
  }

  /** Lines the person selected, else the line it was opened at. */
  selection() {
    if (!this.state || this.text === null) return { line: this.req?.line ?? null, endLine: this.req?.endLine ?? null };
    const r = this.state.selected_range();
    if (r.start === r.end) return { line: this.req?.line ?? null, endLine: null };
    const a = lineAt(this.text, r.start), b = lineAt(this.text, Math.max(r.start, r.end - 1));
    return { line: a, endLine: b > a ? b : null };
  }

  /** The agent to tell: the one whose link opened this, if still there, else the thread's lead. */
  target() {
    const from = this.req?.from;
    if (from && terminals().some((k) => k.address === from && k.state === "live")) return from;
    return currentThread(threads())?.lead?.address ?? null;
  }

  button(t, id, name, tip, action, label) {
    return h_flex().id(id).h(26).flex_none().px(label ? 8 : 0).when(!label, (el) => el.w(26)).gap(5).items_center().justify_center().rounded(6)
      .text_size(12).text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(tip).on_click(action)
      .child(icon(name, 13)).when(Boolean(label), (el) => el.child(label));
  }

  render() {
    const t = theme();
    const r = this.req;
    const recent = (shared("threads.file.recent") ?? []).filter((f) => f.path !== r?.path).slice(0, 6);
    const header = r
      ? h_flex().flex_none().h(40).pl(12).pr(6).gap(6).items_center().border_b(1).border_color(t.border)
        .child(icon(IMAGE.test(r.path) ? "image" : "file-text", 14, t.muted))
        .child(v_flex().flex_1().min_w(0)
          .child(h_flex().gap(6).items_center().min_w(0)
            .child(div().truncate().text_size(13).font_medium().text_color(t.foreground).child(base(r.path)))
            .when(Boolean(r.line), (el) => el.child(div().flex_none().text_size(11.5).text_color(t.working).child(r.endLine ? `L${r.line}–${r.endLine}` : `L${r.line}`))))
          .child(div().truncate().text_size(11).text_color(t.dim).child((r.on ? r.on + ": " : "") + dir(r.path))))
        .child(this.button(t, "pv-mention", "corner-down-left", "Put this file (and the selected lines) in the agent's prompt", (_e, cx) => {
          const to = this.target();
          if (!to) { notify({ title: "No agent in this thread", level: "info", timeout: 2500 }); return; }
          const s = this.selection();
          const cwd = terminals().find((k) => k.address === to)?.cwd ?? null;
          insertText(mentionText(r.path, cwd, s.line, s.endLine) + " ", to, cx);
        }, "Mention"))
        .child(this.button(t, "pv-code", "code", "Open in VS Code at this line", () => openInEditor(r.path, this.selection().line, r.on)))
        .child(this.button(t, "pv-copy", "copy", "Copy path", (_e, cx) => {
          const s = this.selection();
          cx.write_to_clipboard(r.path + (s.line ? `:${s.line}${s.endLine ? "-" + s.endLine : ""}` : ""));
          notify({ title: "Copied", body: base(r.path), level: "info", timeout: 1500 });
        }))
        .child(this.button(t, "pv-reload", "refresh-cw", "Reload from disk", (_e, cx) => { const q = this.req; this.req = null; this.text = null; this.open({ ...q }, cx); }))
      : null;

    let body;
    if (!r) body = this.empty(t);
    else if (this.loading) body = this.note(t, "Loading…");
    else if (this.error === "image") body = this.note(t, "Images open with their app.", this.button(t, "pv-img", "external", "Open with its app", () => openUrl(r.path), "Open"));
    else if (this.error) body = this.note(t, this.error);
    else if (this.state) body = div().flex_1().min_h(0).child(Editor.new(this.state).size_full());
    else body = this.note(t, "");
    const excerpt = r?.line && this.lines && !this.loading && !this.error && !this.excerptOff ? this.excerpt(t, r) : null;

    return v_flex().size_full().bg(t.canvas)
      .when(Boolean(header), (el) => el.child(header))
      .when(Boolean(excerpt), (el) => el.child(excerpt))
      .child(body)
      .when(recent.length > 0, (el) => el.child(h_flex().id("pv-recent").flex_none().h(34).px(8).gap(4).items_center().overflow_x_scroll().border_t(1).border_color(t.border)
        .child(icon("history", 12, t.dim))
        .children(recent.map((f, i) => h_flex().id(`pv-r${i}`).flex_none().h(24).px(8).items_center().rounded(5).text_size(11.5).text_color(t.muted)
          .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(f.path)
          .on_click(() => openFile(f.path, f.line, f.on))
          .child(base(f.path) + (f.line ? `:${f.line}` : ""))))));
  }

  /** The lines around the one it points at, the target lit: always in view, whatever the editor's scroll. */
  excerpt(t, r) {
    const a = r.line, b = Math.max(a, r.endLine ?? a);
    const from = Math.max(1, a - 3), to = Math.min(this.lines.length, b + 5, from + 14);
    const rows = [];
    for (let n = from; n <= to; n++) {
      const hit = n >= a && n <= b;
      rows.push(h_flex().h(19).items_center().when(hit, (el) => el.bg(t.working + "22"))
        .child(div().w(44).flex_none().pr(10).text_right().text_color(hit ? t.working : t.dim).child(String(n)))
        .child(div().flex_1().min_w(0).truncate().text_color(hit ? t.foreground : t.muted).child(this.lines[n - 1].replace(/\t/g, "  ") || " ")));
    }
    return v_flex().flex_none().border_b(1).border_color(t.border).bg(t.surface)
      .child(h_flex().h(26).pl(12).pr(6).items_center().text_size(11.5).text_color(t.dim)
        .child(div().flex_1().child(b > a ? `Lines ${a}–${b}` : `Line ${a}`))
        .child(div().id("pv-ex-x").size(20).flex().items_center().justify_center().rounded(4).hover((s) => s.bg(t.hover).text_color(t.foreground))
          .tooltip("Hide the excerpt").on_click((_e, cx) => { this.excerptOff = true; cx.notify(); }).child(icon("x", 11))))
      .child(v_flex().pb(6).font_family(settings().font_family).text_size(12).children(rows));
  }

  note(t, text, extra) {
    return v_flex().flex_1().gap(10).items_center().justify_center().text_size(12.5).text_color(t.dim).child(text).when(Boolean(extra), (el) => el.child(extra));
  }

  empty(t) {
    return v_flex().flex_1().gap(8).items_center().justify_center().px(28).text_color(t.dim)
      .child(icon("file-text", 22, t.dim))
      .child(div().text_size(13).font_medium().text_color(t.muted).child("No file open"))
      .child(div().text_size(12).text_center().child("Ctrl+click a path an agent printed, or pick one under Mentions."))
      .child(this.button(t, "pv-mentions", "at-sign", "Show Mentions", () => showPanel("mentions"), "Mentions"));
  }
}
