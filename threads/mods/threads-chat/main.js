// Chat mode: a tab's Claude Code session as a conversation, in place of its terminals (the layout's
// "view" stack shows this block in place of "main"; threads-header's 聊天｜終端 switches it and
// remembers each tab's choice in shared "threads.chat"). Claude keeps running in its terminal:
// this reads its session log (reader.js) and its screen (hc read), and types into it (hc send).
// It does nothing until shown: no reads, no timers, no watches; it stops again when hidden or
// while the window can't be seen. props.part "pick": the popup that picks which agent of the tab.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, TextareaState, Textarea, TextView, v_virtual_list, VirtualListScrollHandle, Scrollbar } from "gpui-base";
import { theme, layout, shared, setShared, props, terminals, agents, window, hc, exec, appHome, watchFolder, closeOverlay, pickFiles, checking, settings } from "herdr";
import { threads, currentThread, icon, programIcon, ICON, agentTitle, elapsed, folderLabel } from "./model.js";
import { find, jumpTo, mentionText, showTerminal, showChat } from "./actions.js";
import * as C from "./chat.js";
import { Log, findSession } from "./reader.js";

const COL = 600;                 // the conversation's column, at most (the approved mock-up's)
const MONO = () => settings().font_family ?? "JetBrains Mono";
const GREEN = "#5fc27e";
const QUEUE = "threads.chat.queue";
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp)$/i;
const squash = (s) => String(s ?? "").replace(/\s+/g, "");
const zoom = () => settings().zoom ?? 1;
/** What chat.js's steps need: hc, and a pause (there is no setTimeout; the task's cx sleeps). */
const ioOf = (cx) => ({ hc: (args) => hc(args), pause: (ms) => cx.sleep(ms) });

/** The chat's address for the shown tab (threads-header keeps it), or null. */
function wanted() {
  const tab = currentThread()?.id;
  return tab ? (shared("threads.chat") ?? {})[tab] ?? null : null;
}
/** Whether this block shows now: the stack's chat child, the window visible. */
function shownNow() {
  const v = find(layout(), "view");
  return v?.active === "chat" && !v.hidden && window()?.visible !== false;
}
const dur = (ms) => { const s = Math.round(ms / 1000); return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${Math.floor(s / 3600)}h ${Math.floor(s / 60) % 60}m`; };

export default class Chat extends View {
  init(p, cx) {
    this.part = p?.part ?? props()?.part ?? null;
    if (this.part === "pick") return;
    this.addr = null;
    this.reset(null);
    this.list = VirtualListScrollHandle.new();
    this.input = TextareaState.new({ placeholder: "回覆 Claude…" });
    this.input.set_auto_grow(1, 8);
    this.input.on("submit", (e, cx) => { if (!e.shift) this.submit(cx); });
    this.input.on("change", (_e, cx) => this.typed(cx));
    this.input.on("paste_other", (_e, cx) => this.pasteImage(cx));
    this.W = 0; this.H = 0; this.footH = 140;
    if (checking()) return;
  }

  /** Forget the shown session (another agent, or none). */
  reset(addr) {
    this.addr = addr;
    this.sess = null; this.sessAt = 0; this.log = null; this.loading = false;
    this.rows = []; this.chat = null; this.dirty = true; this.readAt = 0;
    this.screenAt = 0; this.preview = []; this.dialog = null; this.dialogAt = 0; this.line = {};
    this.status = null; this.pending = []; this.note = null; this.sending = false;
    this.open = new Set(); this.shut = new Set(); this.heights = new Map(); this.mw = 0;
    this.pinned = true; this.older = false; this.copied = null; this.images = []; this.subsOpen = false;
    this.watchHandle?.cancel(); this.watchHandle = null;
  }

  // ------------------------------------------------------------------ running only while shown

  start(cx) {
    if (this.loop) return;
    this.loop = cx.timer.every(500, (cx) => { this.tick(cx); });
    cx.timer.after(0, (cx) => { this.tick(cx); this.input.focus(); });
  }

  stop() {
    this.loop?.cancel(); this.loop = null;
    this.watchHandle?.cancel(); this.watchHandle = null; this.watching = null;
    this.handOver();
  }

  /** Leaving with messages still queued: they go to Claude Code's own queue, so none is lost. */
  handOver() {
    const q = this.queue();
    if (!this.addr || !q.length) return;
    this.setQueue([]);
    (async () => { for (const text of q) await hc(["send", this.addr, ...(text.startsWith("-") ? ["--"] : []), text]).catch(() => null); })();
  }

  watch(cx) {
    const dir = this.sess?.dir, path = this.log?.path;
    if (!dir || this.watching === dir) return;
    this.watchHandle?.cancel();
    this.watching = dir;
    const norm = (s) => String(s).replace(/\\/g, "/").toLowerCase();
    cx.spawn(async (cx) => {
      while (this.loop && this.watching === dir) {
        this.watchHandle = watchFolder(dir);
        const paths = await this.watchHandle;
        if (!this.loop || this.watching !== dir) break;
        if (!paths.length) { await cx.sleep(1000); continue; }
        if (paths.some((x) => norm(x) === norm(path) || norm(x) === norm(dir))) { this.dirty = true; this.tick(cx); }
      }
    });
  }

  async tick(cx) {
    // One step at a time; one that never ends (its program hung) is given up after 30 s.
    if (this.ticking && Date.now() - this.ticking < 30000) return;
    if (!shownNow()) { this.stop(); return; }
    const mine = this.ticking = Date.now();
    try { await this.step(cx); } finally { if (this.ticking === mine) this.ticking = 0; }
  }

  async step(cx) {
    const now = Date.now();
    const addr = wanted();
    if (addr !== this.addr) { this.handOver(); this.watchHandle?.cancel(); this.watching = null; this.reset(addr); this.input.focus(); cx.notify(); }
    if (!addr) return;
    const k = terminals().find((x) => x.address === addr);
    const a = agents().find((x) => x.address === addr);
    const status = a?.status ?? k?.status?.state ?? null;
    const moved = status !== this.status;
    this.status = status;
    let changed = moved;
    // Which session: again every few seconds (/clear and /resume start another).
    if (!this.sess || now - this.sessAt > 5000) {
      this.sessAt = now;
      const s = await findSession(k?.foreground?.pid ?? k?.pid, this.sess);
      if (s && (s.id !== this.sess?.id || s.path !== this.sess?.path)) {
        this.sess = s; this.log = s.path ? new Log(s.path) : null; this.dirty = true;
        this.rows = []; this.heights.clear(); this.pinned = true; this.watching = null; this.watch(cx);
        changed = true;
      } else if (!s && !this.sess) { this.sess = { missing: true }; changed = true; }
    }
    // The log: when the folder watch says it changed, and now and then while Claude works.
    if (this.log && (this.dirty || moved || (status === "working" && now - this.readAt > 4000))) {
      this.dirty = false; this.readAt = now;
      const first = this.log.end == null;
      if (first) { this.loading = true; cx.notify(); }
      try {
        const more = await this.log.more();
        if (more || first || moved) { this.rebuild(); changed = true; }
        if (this.readError) { this.readError = null; changed = true; }
      } catch (e) {
        // Shown, and read again next time: a failed read never leaves the chat stuck.
        this.readError = String(e?.message ?? e); this.dirty = true; changed = true;
      }
      this.loading = false;
    }
    // The screen: what it is doing now while it works, the question while it asks.
    const every = status === "working" ? 2000 : status === "blocked" ? 1500 : 20000;
    if (moved || now - this.screenAt > every) {
      this.screenAt = now;
      const screen = await C.readScreen(ioOf(cx), addr);
      const d = status === "blocked" ? C.parseDialog(screen) : null;
      if ((d?.sig ?? null) !== (this.dialog?.sig ?? null)) { this.dialog = d; this.dialogAt = Date.now(); }
      this.preview = status === "working" ? C.livePreview(screen) : [];
      // A question covers the status line: keep the last one read.
      const line = C.statusLine(screen);
      if (line.model) this.line = line;
      changed = true;
    }
    // The queue: the next message once Claude is free.
    const q = this.queue();
    if (q.length && !this.sending && status !== "working" && status !== "blocked") {
      this.sending = true;
      const r = await C.sendText(ioOf(cx), addr, q[0]);
      this.sending = false;
      if (r.ok) { this.setQueue(this.queue().slice(1)); this.pending.push({ text: q[0], at: Date.now() }); }
      else if (r.reason !== "working" && r.reason !== "blocked") this.note = r.note;
      changed = true;
    }
    if (changed) cx.notify();
  }

  rebuild() {
    if (!this.log) return;
    const live = this.status === "working" || this.status === "blocked";
    this.chat = C.buildChat(this.log.records, { live, cwd: this.sess?.cwd });
    this.rows = this.chat.rows;
    // A message sent from here shows at once, and gives way to its row in the log.
    const users = this.rows.filter((r) => r.kind === "user").slice(-10).map((r) => squash(r.text));
    this.pending = this.pending.filter((p) => !users.includes(squash(p.text)) && Date.now() - p.at < 120000);
  }

  queue() { return (shared(QUEUE) ?? {})[this.addr] ?? []; }
  setQueue(list) {
    const all = { ...(shared(QUEUE) ?? {}) };
    if (list.length) all[this.addr] = list; else delete all[this.addr];
    setShared(QUEUE, all);
  }

  // ------------------------------------------------------------------ sending

  submit(cx) {
    const raw = this.input.value().replace(/\n$/, "");
    const text = [C.cleanText(raw), ...this.images].filter(Boolean).join("\n");
    if (!text || !this.addr) return;
    this.input.set_value("");
    this.images = [];
    this.note = null;
    if (this.status === "working" || this.status === "blocked" || this.queue().length) {
      this.setQueue([...this.queue(), text]);
      cx.notify();
      return;
    }
    this.pending.push({ text, at: Date.now() });
    this.pinned = true;
    cx.notify();
    cx.spawn(async (cx) => {
      this.sending = true;
      const r = await C.sendText(ioOf(cx), this.addr, text);
      this.sending = false;
      if (r.reason === "working" || r.reason === "blocked") this.setQueue([...this.queue(), text]);
      if (!r.ok) {
        this.pending = this.pending.filter((p) => p.text !== text);
        if (r.reason !== "working" && r.reason !== "blocked") { this.note = r.note; if (!this.input.value()) this.input.set_value(text); }
      }
      this.dirty = true;
      cx.notify();
    });
  }

  /** A digit typed into an empty box while Claude asks: that option. */
  typed(cx) {
    const v = this.input.value();
    if (this.dialog && /^[1-9]$/.test(v.trim())) { this.input.set_value(""); this.answer(Number(v.trim()), cx); }
  }

  answer(n, cx) {
    const d = this.dialog;
    if (!d || Date.now() - this.dialogAt < 400) return;
    cx.spawn(async (cx) => {
      const r = await C.answer(ioOf(cx), this.addr, d.sig, n);
      if (!r.ok) this.note = r.note;
      this.screenAt = 0; this.dialog = null; this.dirty = true;
      cx.notify();
    });
  }

  stopTurn(cx) {
    cx.spawn(async (cx) => { const r = await C.interrupt(ioOf(cx), this.addr); if (!r.ok) this.note = r.note; cx.notify(); });
  }

  sendNow(i, cx) {
    const q = this.queue(), text = q[i];
    if (text == null) return;
    this.setQueue(q.filter((_, j) => j !== i));
    cx.spawn(async (cx) => {
      this.sending = true;
      await C.interrupt(ioOf(cx), this.addr);
      await C.settled(ioOf(cx), this.addr);
      const r = await C.sendText(ioOf(cx), this.addr, text);
      this.sending = false;
      if (r.ok) this.pending.push({ text, at: Date.now() });
      else { this.setQueue([text, ...this.queue()]); this.note = r.note; }
      cx.notify();
    });
  }

  editQueued(i, cx) {
    const q = this.queue();
    if (q[i] == null) return;
    this.setQueue(q.filter((_, j) => j !== i));
    this.input.set_value(q[i]);
    this.input.focus();
    cx.notify();
  }

  /** An image on the clipboard (a paste with no text): saved beside Herdr, sent as its path. */
  pasteImage(cx) {
    if (window()?.platform !== "windows") { this.note = "這台電腦還不能貼圖片，請把圖片檔拖進來"; cx.notify(); return; }
    const file = `${appHome()}/data/threads-chat/paste-${Date.now()}.png`.replace(/\//g, "\\");
    const ps = `Add-Type -AssemblyName System.Windows.Forms; $i=[Windows.Forms.Clipboard]::GetImage(); if($i){ New-Item -ItemType Directory -Force -Path (Split-Path '${file}') | Out-Null; $i.Save('${file}', [Drawing.Imaging.ImageFormat]::Png); 'ok' }`;
    cx.spawn(async (cx) => {
      const r = await exec("powershell", ["-NoProfile", "-NonInteractive", "-STA", "-Command", ps]).catch(() => null);
      if (r?.stdout.trim() === "ok") this.images.push(file); else this.note = "剪貼簿裡沒有圖片";
      cx.notify();
    });
  }

  dropped(paths, cx) {
    const cwd = this.sess?.cwd ?? null;
    const files = [];
    for (const p of paths ?? []) { if (IMAGE_EXT.test(p)) this.images.push(p); else files.push("@" + mentionText(p, cwd)); }
    if (files.length) { const v = this.input.value(); this.input.set_value((v && !/\s$/.test(v) ? v + " " : v) + files.join(" ") + " "); }
    this.input.focus();
    cx.notify();
  }

  pickMention(cx) {
    cx.spawn(async (cx) => {
      const ps = await pickFiles({ prompt: "提到檔案", multiple: true });
      if (ps?.length) this.dropped(ps.filter((p) => !IMAGE_EXT.test(p)), cx);
    });
  }

  // ------------------------------------------------------------------ the list's items

  /** The rows flattened into items with one action each (a virtual list takes one click handler). */
  items() {
    const out = [];
    if (this.log?.start > 0) out.push({ key: "more", kind: "more", gap: 8 });
    for (const r of this.rows) {
      if (r.kind === "user") out.push({ key: r.key, kind: "user", r, gap: 14 });
      else if (r.kind === "hc") out.push({ key: `hc|${r.key}|${this.open.has(r.key) ? 1 : 0}`, kind: "hc", r, gap: 12 });
      else if (r.kind === "note") out.push({ key: r.key, kind: "note", r, gap: 10 });
      else if (r.kind === "reply") {
        r.parts.forEach((p, i) => {
          if (p.md != null) out.push({ key: `${r.key}:${i}`, kind: "md", md: p.md, gap: i ? 8 : 12 });
          else { out.push({ key: `code|${r.key}:${i}`, kind: "code-head", p, gap: i ? 8 : 12 }); out.push({ key: `${r.key}:${i}:b`, kind: "code-body", p, gap: 0 }); }
        });
      } else if (r.kind === "work") {
        // A running turn's work is open unless closed; a finished one shut unless opened.
        const open = r.running ? !this.shut.has(r.key) : this.open.has(r.key);
        out.push({ key: `work|${r.key}|${open ? 1 : 0}`, kind: "work", r, open, gap: 12 });
        if (!open) continue;
        r.steps.forEach((s, i) => {
          const last = i === r.steps.length - 1;
          if (s.text) out.push({ key: `${r.key}:t${i}`, kind: "step-text", text: s.text, gap: 4, last });
          else {
            const shown = this.open.has(`tool:${s.tool.id}`);
            out.push({ key: `tool|${s.tool.id}|${shown ? 1 : 0}|${s.tool.status}`, kind: "tool", tool: s.tool, gap: 4, last: last && !shown });
            if (shown) out.push({ key: `${s.tool.id}:d|${s.tool.status}`, kind: "tool-detail", tool: s.tool, gap: 4, last });
          }
        });
      }
    }
    for (const p of this.pending) out.push({ key: `p:${p.at}`, kind: "pending", r: p, gap: 14 });
    out.push({ key: "end", kind: "end", gap: 0 });
    return out;
  }

  clicked(key, cx) {
    const [kind, id] = key.split("|");
    if (kind === "hc") this.flip(this.open, id);
    else if (kind === "work") {
      const r = this.rows.find((x) => x.key === id);
      if (r?.running) this.flip(this.shut, id); else this.flip(this.open, id);
    } else if (kind === "tool") this.flip(this.open, `tool:${id}`);
    else if (kind === "code") {
      const [rk, i] = [id.slice(0, id.lastIndexOf(":")), Number(id.slice(id.lastIndexOf(":") + 1))];
      const part = this.rows.find((x) => x.key === rk)?.parts?.[i];
      if (part) { cx.write_to_clipboard(part.code); this.copied = id; cx.timer.after(1500, (cx) => { this.copied = null; cx.notify(); }); }
    } else if (kind === "more") this.loadOlder(cx);
    cx.notify();
  }

  flip(set, k) { if (set.has(k)) set.delete(k); else set.add(k); }

  loadOlder(cx) {
    if (this.older || !this.log?.start) return;
    this.older = true;
    cx.spawn(async (cx) => {
      const before = this.items().length;
      const n = await this.log.older();
      this.older = false;
      if (n) { this.rebuild(); const added = this.items().length - before; this.pinned = false; cx.timer.after(0, () => this.list.scroll_to_item(Math.max(0, added), "top")); }
      cx.notify();
    });
  }

  wheel(cx) {
    cx.timer.after(0, (cx) => {
      const o = this.list.offset(), v = this.list.viewport_size(), c = this.list.content_size();
      const pinned = o.y + v.height >= c.height - 4;
      if (pinned !== this.pinned) { this.pinned = pinned; cx.notify(); }
      if (o.y < 200 && this.log?.start > 0) this.loadOlder(cx);
    });
  }

  // ------------------------------------------------------------------ drawing one item (no handlers here)

  item(it, t, w) {
    // Inside an open work row: a guide line on the left, as the mock-up's (1 px, 5 px in, 12 px to the text).
    const wrap = (el, opts = {}) => opts.line
      ? div().w(w).child(div().ml(5).pl(12).pt(it.gap).pb(it.last ? 2 : 0).border_l_1().border_color(t.input).child(el))
      : div().w(w).pt(it.gap).child(el);
    switch (it.kind) {
      case "user": case "pending": {
        const r = it.r;
        const bubble = v_flex().max_w(Math.floor(w * 0.8)).bg(t.popover).border_1().border_color(t.border).rounded(12).px(12).py(8).gap(4)
          .text_size(13.5).line_height("22px").text_color(t.foreground).when(it.kind === "pending", (b) => b.opacity(0.6))
          .when(Boolean(r.images), (b) => b.child(h_flex().gap(5).text_size(12).text_color(t.muted).child(icon("image", 13)).child(`圖片 ×${r.images}`)))
          .when(Boolean(r.text), (b) => b.child(TextView.markdown(`u-${it.key}`, r.text.replace(/\n/g, "  \n")).w_full()));
        return wrap(h_flex().w_full().justify_end().child(bubble));
      }
      case "hc": {
        const r = it.r, open = this.open.has(r.key);
        const from = r.from?.name ?? r.from?.address ?? "其他 agent";
        const first = r.text.split("\n").find((l) => l.trim()) ?? "";
        return wrap(h_flex().w_full().child(v_flex().max_w(Math.floor(w * 0.85)).border_1().border_color(t.working + "66").rounded(12).px(12).py(6).gap(4)
          .text_size(12.5).line_height("20px").text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover))
          .child(h_flex().gap(4).min_w(0).child(div().flex_none().font_medium().text_color(t.working).child(`來自 ${from}`))
            .when(!open, (h) => h.child(div().flex_none().child("·")).child(div().min_w(0).truncate().child(first)).child(div().flex_none().child("›"))))
          .when(open, (b) => b.child(TextView.markdown(`hc-${r.key}`, r.text).w_full().text_color(t.foreground)))));
      }
      case "note":
        return wrap(div().text_size(12).text_color(t.dim).child(it.r.text));
      case "more":
        return wrap(h_flex().w_full().justify_center().text_size(12).text_color(t.dim).cursor_pointer().hover((s) => s.text_color(t.foreground))
          .child(this.older ? "正在載入…" : "載入更早的對話"));
      case "md":
        return wrap(TextView.markdown(`md-${it.key}`, it.md).w_full().text_size(13.5).line_height("22px").text_color(t.foreground));
      case "code-head": {
        const id = it.key.slice(5);
        return wrap(h_flex().w_full().h(26).px(10).items_center().bg(t.popover).border_1().border_color(t.border).rounded_t(8)
          .text_size(11).text_color(t.dim).child(div().flex_1().child(it.p.lang || "code"))
          .child(h_flex().gap(4).cursor_pointer().hover((s) => s.text_color(t.foreground)).child(icon(this.copied === id ? "check" : "copy", 12)).child(this.copied === id ? "已複製" : "複製")));
      }
      case "code-body":
        return wrap(v_flex().w_full().px(10).py(8).border_1().border_t_0().border_color(t.border).rounded_b(8).overflow_hidden()
          .font_family(MONO()).text_size(12).line_height("18px").text_color(t.foreground)
          .children(it.p.code.split("\n").slice(0, 400).map((l) => div().whitespace_nowrap().child(l || " "))));
      case "work": {
        const r = it.r;
        const ms = r.running && r.started ? Date.now() - r.started : r.ms;
        const names = r.names.slice(0, 3).join("、") + (r.names.length > 3 ? "…" : "");
        return wrap(h_flex().gap(6).items_center().text_size(12.5).text_color(t.dim).cursor_pointer().hover((s) => s.text_color(t.foreground))
          .child(icon(it.open ? "chevron-down" : "chevron-right", 13))
          .when(r.running, (h) => h.child(svg(ICON("spinner")).size(12).flex_none().text_color(t.working).spin(900)))
          .child(`用了 ${r.count} 個工具 · ${names}${ms >= 1000 ? `　${dur(ms)}` : ""}`));
      }
      case "step-text":
        return wrap(TextView.markdown(`st-${it.key}`, it.text).w_full().text_size(12.5).line_height("20px").text_color(t.muted), { line: true });
      case "tool": {
        const x = it.tool;
        const mark = x.status === "ok" ? div().flex_none().text_color(GREEN).child("✓")
          : x.status === "error" ? div().flex_none().text_color(t.blocked).child("✗")
          : svg(ICON("spinner")).size(11).flex_none().text_color(t.working).spin(900);
        return wrap(h_flex().w_full().min_w(0).gap(8).items_center().font_family(MONO()).text_size(12).text_color(t.dim).cursor_pointer().hover((s) => s.text_color(t.muted))
          .child(mark).child(div().flex_none().font_medium().text_color(t.foreground).child(x.name))
          .child(div().min_w(0).truncate().child(x.target || ""))
          .when(Boolean(x.diff), (h) => h.child(div().flex_none().child(x.diff))), { line: true });
      }
      case "tool-detail": {
        const x = it.tool;
        const block = (label, b) => v_flex().gap(1).child(div().text_size(11).text_color(t.dim).child(label))
          .children(b.lines.map((l) => div().whitespace_nowrap().child(l || " ")))
          .when(b.total > b.lines.length, (v) => v.child(div().text_color(t.dim).child(`…共 ${b.total} 行`)));
        return wrap(v_flex().w_full().gap(6).p(8).rounded(6).bg(t.popover).overflow_hidden().font_family(MONO()).text_size(11.5).line_height("17px").text_color(t.muted)
          .when(x.input.lines.some((l) => l.trim()), (v) => v.child(block("輸入", x.input)))
          .child(x.output ? block(x.status === "error" ? "錯誤" : "輸出", x.output) : div().text_color(t.dim).child("還在執行…")), { line: true });
      }
      case "end":
        return div().w(w).h(16);
      default:
        return div();
    }
  }

  // ------------------------------------------------------------------ the parts under the list

  subAgents() {
    const th = currentThread();
    const term = new Map(terminals().map((k) => [k.address, k]));
    const under = (a) => { for (let p = term.get(a)?.parent, n = 0; p && n < 20; p = term.get(p)?.parent, n++) if (p === this.addr) return true; return false; };
    return (th?.subs ?? []).filter((s) => s.agent && under(s.address));
  }

  live(t, w) {
    const subs = this.subAgents();
    const busy = subs.filter((s) => s.status === "working").length;
    const out = [];
    if (subs.length) {
      out.push(h_flex().id("subs").gap(6).items_center().text_size(12.5).text_color(t.muted).cursor_pointer().hover((s) => s.text_color(t.foreground))
        .on_click((_e, cx) => { if (subs.length === 1) jumpTo(subs[0].address); else { this.subsOpen = !this.subsOpen; cx.notify(); } })
        .when(busy > 0, (h) => h.child(svg(ICON("spinner")).size(11).flex_none().text_color(t.working).spin(900)))
        .child(`派出 ${subs.length} 個 sub-agent${busy ? ` · ${busy} 個進行中` : ""} ›`));
      if (this.subsOpen && subs.length > 1) out.push(v_flex().gap(2).pl(18).children(subs.map((s) => h_flex().id(`sub-${s.address}`).gap(6).items_center().h(24)
        .text_size(12.5).text_color(t.muted).cursor_pointer().hover((x) => x.text_color(t.foreground)).on_click(() => jumpTo(s.address))
        .child(div().size(6).flex_none().rounded(3).bg(t[s.status] ?? t.idle)).child(div().min_w(0).truncate().child(s.name || agentTitle({ title: s.title, program: s.program }))))));
    }
    if (this.status === "working" && this.preview.length) {
      out.push(v_flex().pl(10).border_l_2().border_color(t.working).font_family(MONO()).text_size(11.5).line_height("17px").text_color(t.dim)
        .children(this.preview.map((l) => div().truncate().child(l))));
    }
    return out.length ? v_flex().w(w).gap(8).pb(10).children(out) : null;
  }

  queued(t, w) {
    const q = this.queue();
    if (!q.length) return null;
    const act = (id, label, f) => div().id(id).cursor_pointer().hover((s) => s.text_color(t.foreground)).on_click(f).child(label);
    return v_flex().w(w).gap(6).pb(10).children(q.map((text, i) => h_flex().gap(8).items_center().px(10).py(5).bg(t.popover).border_1().border_color(t.border).rounded(9)
      .text_size(12).text_color(t.muted)
      .child(div().min_w(0).flex_1().truncate().child(`排隊中：${text.split("\n")[0]}`))
      .child(h_flex().flex_none().gap(4).text_color(t.dim)
        .child(act(`q-e-${i}`, "編輯", (_e, cx) => this.editQueued(i, cx))).child("·")
        .child(act(`q-n-${i}`, "立即送出", (_e, cx) => this.sendNow(i, cx))).child("·")
        .child(act(`q-x-${i}`, "✕", (_e, cx) => { this.setQueue(this.queue().filter((_, j) => j !== i)); cx.notify(); })))));
  }

  card(t, w) {
    if (this.status !== "blocked") return null;
    const d = this.dialog;
    const goTerm = div().id("perm-term").ml_auto().text_size(12).text_color(t.dim).underline().cursor_pointer().hover((s) => s.text_color(t.foreground))
      .on_click(() => showTerminal()).child("在終端回答");
    const tm = /^(\S+) command$/.exec(d?.title ?? "");
    const title = !d ? "Claude 在等你回答" : tm ? `Claude 想執行 ${tm[1]}` : /file/i.test(d.title ?? "") ? `Claude 想${/create/i.test(d.title) ? "建立" : "修改"}檔案` : d.title;
    const label = (o) => o.label === "Yes" ? "允許一次" : o.label === "No" ? "拒絕" : o.label.length > 48 ? o.label.slice(0, 47) + "…" : o.label;
    const ready = Date.now() - this.dialogAt >= 400;
    return v_flex().w(w).mb(10).gap(6).px(14).py(12).rounded(12).border_1().border_color(t.blocked).bg(t.canvas)
      .child(h_flex().gap(6).items_center().text_size(13).font_semibold().text_color(t.foreground).child(icon("shield-alert", 14, t.blocked)).child(title))
      .when(Boolean(d?.description), (v) => v.child(div().text_size(12).text_color(t.muted).child(d.description)))
      .when(Boolean(d?.detail), (v) => v.child(v_flex().px(9).py(7).rounded(7).bg(t.popover).font_family(MONO()).text_size(12).line_height("18px").text_color(t.foreground)
        .children(d.detail.split("\n").slice(0, 8).map((l) => div().truncate().child(l)))))
      .when(Boolean(d?.question), (v) => v.child(div().text_size(12).text_color(t.muted).child(d.question)))
      .child(h_flex().flex_wrap().gap(6).items_center().pt(4)
        .children((d?.options ?? []).map((o, i) => div().id(`opt-${o.n}`).px(10).py(3).rounded(7).border_1().text_size(12)
          .border_color(i === 0 ? t.foreground : t.input).bg(i === 0 ? t.foreground : t.raised).text_color(i === 0 ? "#111111" : t.foreground)
          .when(ready, (b) => b.cursor_pointer().hover((s) => s.opacity(0.85))).when(!ready, (b) => b.opacity(0.6))
          .tooltip(o.label).on_click((_e, cx) => this.answer(o.n, cx)).child(`${o.n} ${label(o)}`)))
        .child(goTerm));
  }

  composer(t, w) {
    const working = this.status === "working";
    const asking = this.status === "blocked";
    const empty = !this.input.value().trim() && !this.images.length;
    const model = this.line.model ? `${this.line.model}${this.line.effort ? ` · ${this.line.effort}` : ""}` : C.modelLabel(this.chat?.model ?? "");
    const send = working && empty
      ? div().id("stop").size(26).flex_none().rounded(7).bg(t.blocked).flex().items_center().justify_center().cursor_pointer().tooltip("中斷")
        .on_click((_e, cx) => this.stopTurn(cx)).child(div().size(9).rounded(2).bg("#ffffff"))
      : div().id("send").size(26).flex_none().rounded(13).bg(t.foreground).flex().items_center().justify_center().cursor_pointer()
        .when(empty, (b) => b.opacity(0.4)).tooltip(working || asking ? "排隊（Claude 停下後送出）" : "送出（Enter）")
        .on_click((_e, cx) => this.submit(cx)).child(icon("arrow-up", 14, "#111111"));
    // While Claude asks, the box folds to one line under the question (typing a digit answers it).
    if (asking) {
      return h_flex().w(w).px(11).py(7).gap(6).items_center().rounded(12).border_1().border_color(t.input).bg(t.canvas).opacity(0.55)
        .child(div().flex_1().min_w(0).text_size(13).child(Textarea.new(this.input).w_full()))
        .child(div().flex_none().text_size(12).text_color(t.dim).child("等你回答上面的問題"))
        .when(Boolean(model), (h) => h.child(div().flex_none().px(7).rounded(6).border_1().border_color(t.input).text_size(11.5).text_color(t.dim).child(model)))
        .child(send);
    }
    return v_flex().w(w).px(11).pt(9).pb(7).gap(6).rounded(12).border_1().border_color(t.input).bg(t.canvas)
      .when(this.images.length > 0, (v) => v.child(h_flex().gap(6).flex_wrap().children(this.images.map((p, i) => h_flex().id(`img-${i}`).gap(4).h(22).px(7).rounded(6).border_1().border_color(t.input)
        .text_size(11.5).text_color(t.muted).child(icon("image", 12)).child(div().max_w(160).truncate().child(p.split(/[\\/]/).pop()))
        .child(div().id(`img-x-${i}`).cursor_pointer().hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => { this.images.splice(i, 1); cx.notify(); }).child("✕"))))))
      .child(div().w_full().text_size(13).child(Textarea.new(this.input).w_full()))
      .child(h_flex().gap(6).items_center()
        .child(div().id("mention").size(22).flex_none().rounded(6).flex().items_center().justify_center().text_color(t.dim).cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("提到檔案（@）").on_click((_e, cx) => this.pickMention(cx)).child(icon("at-sign", 14)))
        .child(div().flex_1())
        .when(Boolean(model), (h) => h.child(div().px(7).rounded(6).border_1().border_color(t.input).text_size(11.5).text_color(t.dim).child(model)))
        .child(send));
  }

  empty(t) {
    const a = agents().find((x) => x.address === this.addr);
    const k = terminals().find((x) => x.address === this.addr);
    const pic = a ? programIcon(a.program, 28, t.muted) : null;
    const msg = this.readError ? `讀不到對話紀錄：${this.readError}` : this.loading ? "正在讀取對話…" : this.sess?.missing ? "找不到這個 Claude 的對話紀錄" : null;
    return v_flex().flex_1().items_center().justify_center().gap(8)
      .when(Boolean(pic), (v) => v.child(pic))
      .child(div().text_size(15).font_medium().text_color(t.foreground).child(a ? agentTitle(a) : "Claude"))
      .child(div().text_size(12.5).text_color(t.dim).child(folderLabel(this.sess?.cwd ?? k?.cwd ?? "")))
      .when(Boolean(msg), (v) => v.child(div().pt(6).text_size(12).text_color(t.dim).child(msg)));
  }

  // ------------------------------------------------------------------ the view

  render(cx) {
    if (this.part === "pick") return this.picker(cx);
    const t = theme();
    const shown = shownNow();
    if (shown && !this.loop && !checking()) this.start(cx);
    if (!shown && this.loop) this.stop();
    const W = this.W, H = this.H;
    const w = Math.max(200, Math.min(COL, W - 40));
    if (w !== this.mw) { this.mw = w; this.heights.clear(); }
    const items = this.addr ? this.items() : [];
    const pending = items.filter((it) => !this.heights.has(it.key)).slice(0, 60);
    const ready = items.filter((it) => this.heights.has(it.key));
    if (this.pinned && ready.length && !pending.length) cx.timer.after(0, () => this.list.scroll_to_bottom());
    const TOP = 18;
    const listH = Math.max(0, H - this.footH - TOP);
    const hasRows = this.rows.length || this.pending.length;
    const z = zoom();
    const root = v_flex().size_full().bg(t.surface).rounded(8).overflow_hidden().relative()
      .on_size_change((size, cx) => { const W = size.width / z, H = size.height / z; if (W !== this.W || H !== this.H) { this.W = W; this.H = H; cx.notify(); } })
      .on_drop((e, cx) => this.dropped(e.paths, cx));
    if (!this.addr) return root.child(v_flex().flex_1().items_center().justify_center().text_size(13).text_color(t.dim).child("這個 tab 沒有 Claude"));
    // Items waiting for their height, drawn where nothing shows at the real width.
    const measure = div().absolute().top(0).left(0).w(w).opacity(0).children(pending.map((it) =>
      div().w(w).on_size_change((size, cx) => { const h = Math.ceil(size.height / z); if (this.heights.get(it.key) !== h) { this.heights.set(it.key, h); cx.notify(); } }).child(this.item(it, t, w))));
    // The list spans the pane (its scrollbar at the pane's edge); each item centres the column.
    const list = div().relative().w_full().h(listH).flex_none().mt(TOP)
      .on_scroll_wheel((_e, cx) => this.wheel(cx))
      .child(v_virtual_list("chat-rows", ready.length, ready.map((it) => this.heights.get(it.key)), (i) => ready[i].key,
        (range) => ready.slice(range.start, range.end).map((it) => h_flex().w_full().justify_center().child(this.item(it, t, w))))
        .size_full().track_scroll(this.list).on_item_click((key, cx) => this.clicked(key, cx)))
      .child(Scrollbar.vertical("chat-rows").absolute().inset_0());
    const foot = v_flex().w_full().items_center().px(20).pt(6).pb(14).flex_none()
      .on_size_change((size, cx) => { const h = Math.ceil(size.height / z); if (h !== this.footH) { this.footH = h; cx.notify(); } })
      .when(Boolean(this.live(t, w)), (v) => v.child(this.live(t, w)))
      .when(Boolean(this.queued(t, w)), (v) => v.child(this.queued(t, w)))
      .when(Boolean(this.card(t, w)), (v) => v.child(this.card(t, w)))
      .when(Boolean(this.note), (v) => v.child(h_flex().w(w).pb(6).gap(6).text_size(12).text_color(t.muted).child(icon("circle-alert", 12)).child(this.note)
        .child(div().id("note-x").cursor_pointer().text_color(t.dim).on_click((_e, cx) => { this.note = null; cx.notify(); }).child("✕"))))
      .child(this.composer(t, w));
    return root.child(measure)
      .child(hasRows ? list : this.empty(t).h(listH + TOP))
      .when(!this.pinned && hasRows, (r) => r.child(div().id("to-end").absolute().right(24).bottom(this.footH + 12).size(28).rounded(14).bg(t.raised)
        .border_1().border_color(t.border).flex().items_center().justify_center().cursor_pointer().text_color(t.muted)
        .on_click((_e, cx) => { this.pinned = true; this.list.scroll_to_bottom(); cx.notify(); }).child(icon("chevron-down", 15))))
      .child(foot);
  }

  // ------------------------------------------------------------------ the agent picker popup

  picker() {
    const t = theme();
    const tab = props()?.tab;
    const th = threads().find((x) => x.id === tab);
    const map = shared("threads.chat") ?? {};
    const list = (th?.agents ?? []).filter((a) => C.isClaude(a));
    return v_flex().size_full().p(4).gap(2).bg(t.popover).rounded(8).border_1().border_color(t.border)
      .children(list.map((a) => h_flex().id(`pick-${a.address}`).h(30).px(8).gap(8).items_center().rounded(6).text_size(13)
        .text_color(map[tab] === a.address ? t.foreground : t.muted).when(map[tab] === a.address, (h) => h.bg(t.selected))
        .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_click(() => { showChat(a.address, tab); closeOverlay(props()?.overlay); })
        .child(programIcon(a.program, 14, t.muted) ?? div()).child(div().min_w(0).flex_1().truncate().child(agentTitle(a)))
        .child(div().size(6).flex_none().rounded(3).bg(t[a.status] ?? t.idle))));
  }
}
