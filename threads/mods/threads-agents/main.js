// The side panel's Agents tab: the thread's agents as a tree (the lead, then what each one started
// with `hc run`), each a card with its status and the last thing it printed. Actions on each card:
// watch it live in a panel tab, peek, give it a pane in the thread, focus it, stop it (asks twice).
// The bottom button delegates a new task to a sub-agent of the lead (threads-new).
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, theme, hc, layout, window, openOverlay, notify, checking } from "herdr";
import { threads, currentThread, agentTree, icon, programIcon, find, watch, ICON } from "./model.js";

// The last line worth reading from a terminal's screen: above an agent's input box (the last two
// rules of ─), skipping blank and decoration lines.
export function lastLine(text) {
  const lines = (text ?? "").split(/\r?\n/).map((l) => l.replace(/\s+$/, ""));
  const rules = [];
  lines.forEach((l, i) => { if ((l.match(/[─━]/g) ?? []).length >= 20) rules.push(i); });
  const end = rules.length >= 2 ? rules[rules.length - 2] : lines.length;
  for (let i = end - 1; i >= 0; i--) {
    const l = lines[i].replace(/^[\s│┃|╭╰╮╯>❯›]+/, "").replace(/[│┃]\s*$/, "").trim();
    if (l.length > 1 && /[\p{L}\p{N}]/u.test(l)) return l;
  }
  return "";
}

const STATUS = {
  working: (t) => ({ text: "Working", color: t.working, spin: true }),
  blocked: (t) => ({ text: "Needs you", color: t.blocked }),
  done: (t) => ({ text: "Done", color: t.done }),
  idle: (t) => ({ text: "Idle", color: t.dim }),
};

export default class Agents extends View {
  init(_props, cx) {
    this.lines = {}; // address -> last line
    this.stopping = null; // address waiting for its second click
    if (checking()) return;
    cx.timer.every(3500, (cx) => this.poll(cx));
    this.poll(cx);
  }

  shown() {
    const panel = find(layout(), "panel"), body = find(layout(), "panel-body");
    return window()?.visible !== false && panel && !panel.hidden && (body?.active ?? "agents") === "agents";
  }

  poll(cx) {
    if (!this.shown() || this.polling) return;
    const rows = agentTree(currentThread());
    // Working ones every time; the rest once, until they change.
    const due = rows.filter((r) => r.status === "working" || !(r.address in this.lines)).slice(0, 8);
    if (!due.length) return;
    this.polling = true;
    cx.spawn(async (cx) => {
      await Promise.all(due.map(async (r) => {
        try {
          const out = await hc(["read", r.address]);
          if (out.code === 0) this.lines[r.address] = lastLine(out.stdout);
        } catch {}
      }));
      this.polling = false;
      cx.notify();
    });
  }

  action(t, id, name, tip, act, danger) {
    return div().id(id).size(24).flex_none().flex().items_center().justify_center().rounded(5).text_color(danger ? t.blocked : t.dim)
      .hover((s) => s.bg(t.raised).text_color(danger ? t.blocked : t.foreground)).tooltip(tip)
      .on_click((_e, cx) => { cx.stop_propagation(); act(cx); }).child(icon(name, 13));
  }

  card(t, r) {
    const s = (STATUS[r.status] ?? STATUS.idle)(t);
    const line = this.lines[r.address];
    const label = r.name || (r.paneless ? r.program?.name || r.address : r.title);
    const stopping = this.stopping === r.address;
    return h_flex().id(`ag-${r.address}`).flex_none().items_start().pl(r.depth * 18)
      .when(r.depth > 0, (el) => el.child(div().w(12).h(22).mr(6).flex_none().border_l(1.5).border_b(1.5).border_color(t.input).rounded_bl(6)))
      .child(v_flex().id(`agc-${r.address}`).flex_1().min_w(0).px(10).py(8).gap(4).rounded(8).border_1().border_color(r.focused ? t.input : t.border).bg(t.surface)
        .cursor_pointer().hover((st) => st.border_color(t.input))
        .on_click(() => (r.paneless ? watch(r.address) : run("pane.focus", { pane: r.pane })))
        .child(h_flex().gap(8).items_center()
          .child(programIcon(r.program, 15, t.muted) ?? icon("bot", 15, t.muted))
          .child(div().flex_1().min_w(0).truncate().text_size(13).font_medium().text_color(t.foreground).child(label))
          .child(div().flex_none().text_size(11).text_color(t.dim).child(r.address))
          .child(h_flex().flex_none().gap(4).items_center().text_size(11.5).font_semibold().text_color(s.color)
            .when(Boolean(s.spin), (el) => el.child(svg(ICON("spinner")).size(11).spin(900)))
            .child(s.text)))
        .when(Boolean(line), (el) => el.child(div().text_size(12).text_color(t.muted).truncate().child(line)))
        .child(h_flex().gap(2).items_center()
          .child(div().flex_1().text_size(11).text_color(t.dim).child(r.paneless ? (r.children ? `sub-agent · started ${r.children}` : "sub-agent") : r.children ? `in this thread · started ${r.children}` : "in this thread"))
          .when(r.paneless, (el) => el
            .child(this.action(t, `w-${r.address}`, "eye", "Watch live in the panel", () => watch(r.address)))
            .child(this.action(t, `k-${r.address}`, "maximize", "Open in the thread as a pane", () => run("terminal.keep", { terminal: r.address, place: "right" }))))
          .when(!r.paneless, (el) => el.child(this.action(t, `f-${r.address}`, "terminal", "Focus its pane", () => run("pane.focus", { pane: r.pane }))))
          .child(this.action(t, `p-${r.address}`, "external", "Peek over the thread", () => run("terminal.peek", { terminal: r.address })))
          .when(r.paneless, (el) => el.child(stopping
            ? div().id(`s2-${r.address}`).h(22).px(8).flex().items_center().rounded(5).bg(t.blocked + "26").text_size(11.5).font_semibold().text_color(t.blocked)
              .on_click((_e, cx) => { cx.stop_propagation(); this.stopping = null; run("terminal.kill", { terminal: r.address }); notify({ title: "Stopped", body: label, level: "info", timeout: 2500 }); cx.notify(); })
              .child("Stop?")
            : this.action(t, `s-${r.address}`, "square", "Stop it and what it started", (cx) => { this.stopping = r.address; cx.notify(); }, true)))));
  }

  render() {
    const t = theme();
    const th = currentThread(threads());
    const rows = agentTree(th);
    const lead = th?.lead;
    return v_flex().size_full().min_h(0).bg(t.canvas)
      .child(v_flex().id("agents-list").flex_1().min_h(0).p(10).gap(8).overflow_y_scrollbar()
        .when(!rows.length, (el) => el.child(v_flex().py(30).gap(8).items_center().text_color(t.dim)
          .child(icon("bot", 26)).child(div().text_size(13).child("No agents in this thread"))
          .child(div().text_size(12).text_center().child("Start one with New thread, or an agent here can run hc run --bg."))))
        .children(rows.map((r) => this.card(t, r))))
      .child(h_flex().flex_none().p(10).border_t(1).border_color(t.border)
        .child(h_flex().id("delegate").flex_1().h(34).gap(8).items_center().justify_center().rounded(8).bg(t.raised).cursor_pointer()
          .text_size(13).font_medium().text_color(lead ? t.foreground : t.dim).hover((s) => s.bg(t.hover))
          .tooltip(lead ? `A new sub-agent of ${lead.address}, shown here` : "A new agent in this thread")
          .on_click(() => openOverlay({ mod: "threads-new", kind: "dialog", frame: "none", width: 560, height: 470, props: { delegate: true } }))
          .child(icon("split", 14)).child("Delegate a task")));
  }
}
