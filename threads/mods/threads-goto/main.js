// Go to (Ctrl+Shift+G): one box that jumps anywhere — any thread in any project, any live agent or
// terminal (its pane, or its live terminal in the side panel), and the files the agents mentioned
// or you opened (the Files tab, at the line). Type to filter; Up/Down, Enter; Esc closes.
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { theme, props, closeOverlay, terminals, shared } from "herdr";
import { threads, icon, programIcon, badge, ICON, openThread, folderLabel, machineOf, strays } from "./model.js";
import { jumpTo, openFile } from "./actions.js";
import { run } from "herdr";

const base = (p) => (p ?? "").replace(/[\\/]+$/, "").split(/[\\/]/).pop();

/** Subsequence match score (higher is better), or -1. Word starts and runs count more. */
function score(hay, q) {
  if (!q) return 0;
  const h = hay.toLowerCase();
  const direct = h.indexOf(q);
  if (direct !== -1) return 1000 - direct + (direct === 0 || /[\s/\\._-]/.test(h[direct - 1]) ? 200 : 0);
  let s = 0, at = 0, run_ = 0;
  for (const ch of q) {
    const i = h.indexOf(ch, at);
    if (i === -1) return -1;
    run_ = i === at ? run_ + 1 : 0;
    s += 10 + run_ * 5 - Math.min(i - at, 10);
    at = i + 1;
  }
  return s;
}

export default class GoTo extends View {
  init(_props, cx) {
    this.at = 0;
    this.query = "";
    this.input = InputState.new({ value: "", placeholder: "Go to a tab, agent or file…" });
    this.input.on("change", (_e, cx) => { this.query = this.input.value().trim().toLowerCase(); this.at = 0; cx.notify(); });
    this.input.on("submit", (_e, cx) => this.pick(this.items()[this.at], cx));
    this.input.focus();
    cx.timer.after(150, () => this.input?.focus());
  }

  close() { closeOverlay(props()?.overlay); }

  items() {
    const q = this.query;
    const out = [];
    const ths = threads();
    const term = new Map(terminals().map((k) => [k.address, k]));
    for (const th of ths) {
      out.push({ kind: "thread", key: "t:" + th.id, th, text: `${th.title} ${th.space.name} ${th.branch ?? ""} ${machineOf(th.space) ?? ""}`, rank: th.active ? -1 : 3 });
    }
    const where = new Map();
    for (const th of ths) for (const a of th.agents) where.set(a.address, th);
    const lost = new Set(strays().map((s) => s.address)); // no tab to name: "without a tab"
    for (const k of terminals()) {
      if (k.state !== "live") continue;
      const th = where.get(k.address) ?? ths.find((t) => t.subs.some((s) => s.address === k.address));
      out.push({ kind: "agent", key: "a:" + k.address, k, th, stray: lost.has(k.address), text: `${k.name ?? ""} ${k.address} ${k.program?.name ?? ""} ${th?.title ?? ""}`, rank: k.program?.agent ? 2 : 1 });
    }
    const files = new Map();
    for (const f of [...(shared("threads.file.recent") ?? []), ...(shared("threads.mentions") ?? [])]) {
      const key = (f.on ?? "") + "|" + f.path.toLowerCase();
      if (!files.has(key)) files.set(key, f);
    }
    for (const f of files.values()) out.push({ kind: "file", key: "f:" + f.path, f, text: f.path, rank: 2 });
    if (!q) {
      // Nothing typed: other threads first (newest change), then agents, then files.
      const order = { thread: 0, agent: 1, file: 2 };
      return out.filter((x) => !(x.kind === "thread" && x.th.active))
        .sort((a, b) => order[a.kind] - order[b.kind] || (b.th?.changed_at ?? 0) - (a.th?.changed_at ?? 0)).slice(0, 40);
    }
    return out.map((x) => ({ ...x, s: score(x.text, q) + x.rank })).filter((x) => x.s > x.rank - 1)
      .sort((a, b) => b.s - a.s).slice(0, 40);
  }

  pick(x, cx) {
    if (!x) return;
    this.close();
    if (x.kind === "thread") openThread(x.th, run);
    else if (x.kind === "agent") jumpTo(x.k.address);
    else openFile(x.f.path, x.f.line ?? null, x.f.on ?? null, x.f.from ?? null);
  }

  draw(t, x, i) {
    const on = i === this.at;
    let pic, title, sub, right = null;
    if (x.kind === "thread") {
      const th = x.th;
      pic = badge(th.space, 16);
      title = th.title;
      // Another machine's tab says where: the same space name can be on two machines.
      sub = `${machineOf(th.space) ? machineOf(th.space) + " · " : ""}${th.space.name}${th.branch ? " · " + th.branch : ""}`;
      right = th.status === "working" ? svg(ICON("spinner")).size(11).text_color(t.working).spin(900)
        : th.status === "blocked" ? div().text_size(11).font_semibold().text_color(t.blocked).child("Approval")
        : th.status === "done" ? div().text_size(11).text_color(t.done).child("Done") : null;
    } else if (x.kind === "agent") {
      const k = x.k;
      pic = programIcon(k.program, 15, t.muted) ?? icon("terminal", 15, t.muted);
      title = k.name || k.template || k.program?.name || k.address;
      sub = `${k.address}${x.th ? " · " + x.th.title : x.stray ? " · without a tab" : ""}${k.cwd ? " · " + folderLabel(k.cwd) : ""}`;
      right = k.status === "working" ? svg(ICON("spinner")).size(11).text_color(t.working).spin(900)
        : k.status === "blocked" ? div().text_size(11).font_semibold().text_color(t.blocked).child("Needs you") : null;
    } else {
      pic = icon("file-text", 15, t.muted);
      title = base(x.f.path) + (x.f.line ? `:${x.f.line}` : "");
      sub = folderLabel(x.f.path.replace(/[\\/][^\\/]*$/, ""));
    }
    const kind = x.kind === "agent" ? (x.k.program?.agent ? "Agent" : "Terminal") : x.kind === "thread" ? "Tab" : "File";
    return h_flex().id(`g-${i}`).h(44).px(12).gap(10).items_center().rounded(8).cursor_pointer()
      .when(on, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => this.pick(x, cx))
      .child(div().w(20).flex().justify_center().child(pic))
      .child(v_flex().flex_1().min_w(0)
        .child(div().truncate().text_size(13.5).text_color(t.foreground).child(title))
        .child(div().truncate().text_size(11.5).text_color(t.dim).child(sub)))
      .when(Boolean(right), (el) => el.child(right))
      .child(div().flex_none().w(46).text_right().text_size(11).text_color(t.dim).child(kind));
  }

  render() {
    const t = theme();
    const items = this.items();
    if (this.at >= items.length) this.at = Math.max(0, items.length - 1);
    return v_flex().id("goto").size_full().rounded(12).border_1().border_color(t.input).bg(t.popover).overflow_hidden()
      .on_key_down((e, cx) => {
        if (e.key === "escape") this.close();
        else if (e.key === "down") { this.at = Math.min(items.length - 1, this.at + 1); cx.notify(); }
        else if (e.key === "up") { this.at = Math.max(0, this.at - 1); cx.notify(); }
        else if (e.key === "enter") this.pick(items[this.at], cx);
      })
      .child(h_flex().flex_none().h(50).px(14).gap(10).items_center().border_b(1).border_color(t.border)
        .child(icon("locate", 16, t.dim))
        .child(Input.new(this.input).flex_1().min_w(0).h(34).text_size(15).text_color(t.foreground)))
      .child(items.length
        ? v_flex().id("g-list").flex_1().min_h(0).overflow_y_scroll().p(6).children(items.map((x, i) => this.draw(t, x, i)))
        : v_flex().flex_1().items_center().justify_center().text_size(12.5).text_color(t.dim).child("Nothing matches."))
      .child(h_flex().flex_none().h(30).px(14).gap(14).items_center().border_t(1).border_color(t.border).text_size(11).text_color(t.dim)
        .child("↑↓ choose").child("Enter go").child("Esc close"));
  }
}
