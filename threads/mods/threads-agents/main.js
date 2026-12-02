// The side panel's Agents tab: the thread's agents as a tree (the lead, then what each one started
// with `hc run`), each a card with its status and the last thing it printed. Actions on each card:
// watch it live in a panel tab, peek, give it a pane in the thread, focus it, stop it (asks twice;
// stopped, it is removed too, as is any stopped one it finds). One that ended by itself (failed
// or finished) stays, dimmed, with how it ended; the eye
// shows its last lines in the card; × removes it (hc rm), "Clear ended" all of them. terminals()
// lists only live terminals, so the ended ones come from hc ls --all, read with the last lines.
// The bottom button delegates a new task to a sub-agent of the lead (threads-new).
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, theme, hc, layout, window, openOverlay, notify, checking, settings } from "herdr";
import { threads, currentThread, agentTree, icon, programIcon, find, watch, unwatch, ICON } from "./model.js";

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

/** How an ended one ended: "Exited 1" (its own failure, lit), "Done" (0), "Stopped" (killed). */
const ended = (r, t) => r.reason === "killed" ? { text: "Stopped", color: t.dim }
  : r.exit === 0 ? { text: "Done", color: t.done } : { text: r.exit != null ? `Exited ${r.exit}` : "Ended", color: t.blocked };

/** A terminal's command as typed: hc keeps a shell line as one argument. */
const command = (r) => (r.argv?.length ? r.argv.join(" ") : "");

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

  /** Ended terminals whose parents lead to this tab's agents (hc keeps them until hc rm), only
   *  the ones that ended by themselves (Exited N, Done): their result is worth a look. Stopped
   *  ones (killed: Stop, exit, closed elsewhere) were ended on purpose: poll removes them. */
  endedRows(th, killed = false) {
    if (!th || !this.all) return [];
    const byAddr = new Map(this.all.map((k) => [k.address, k]));
    const inTab = new Set([...th.agents.map((a) => a.address), ...th.subs.map((s) => s.address)]);
    const out = [];
    for (const k of this.all) {
      if (k.state === "live" || !k.parent || (k.reason === "killed") !== killed) continue;
      let p = k.parent; const seen = new Set();
      while (p && !inTab.has(p) && !seen.has(p)) { seen.add(p); p = byAddr.get(p)?.parent; }
      if (!p || !inTab.has(p)) continue;
      out.push({ address: k.address, parent: k.parent, name: k.name || null, status: "ended", program: null,
        agent: Boolean(k.agent && !/^(powershell|pwsh|cmd|bash|sh|zsh|fish|nu)(\.exe)?$/i.test(k.agent) && /claude|codex|gemini|opencode|pi\b|amp|cursor|aider/i.test(k.agent)),
        paneless: true, argv: k.argv ?? null, ended: true, exit: k.exit_code ?? null, reason: k.reason ?? null, kind: k.agent ?? null });
    }
    return out;
  }

  poll(cx) {
    if (!this.shown() || this.polling) return;
    const th = currentThread();
    const rows = agentTree(th, this.endedRows(th));
    // Working ones every time; the rest once, until they change (an ended one: once).
    const due = rows.filter((r) => r.status === "working" || !(r.address in this.lines)).slice(0, 8);
    this.polling = true;
    cx.spawn(async (cx) => {
      try {
        const ls = await hc(["ls", "--all", "--json"]);
        if (ls.code === 0) this.all = JSON.parse(ls.stdout).terminals ?? [];
      } catch {}
      // Stopped ones under this tab: their records go (also a Stop whose own hc rm came too soon).
      const gone = this.endedRows(th, true).map((r) => r.address);
      if (gone.length) {
        await Promise.all(gone.map((a) => hc(["rm", a]).catch(() => {})));
        this.all = this.all.filter((k) => !gone.includes(k.address));
      }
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

  /** Stop: the second click (within 3 s; the first only asks) ends it and removes its record. */
  ask(address, cx) {
    this.stopping = address;
    cx.timer.after(3000, (cx) => { if (this.stopping === address) { this.stopping = null; cx.notify(); } });
    cx.notify();
  }

  stop(r, label, cx) {
    this.stopping = null;
    run("terminal.kill", { terminal: r.address });
    unwatch(r.address);
    cx.timer.after(1200, () => { hc(["rm", r.address]).catch(() => {}); });
    notify({ title: "Stopped", body: label, level: "info", timeout: 2500 });
    cx.notify();
  }

  remove(addresses, cx) {
    for (const a of addresses) { unwatch(a); delete this.lines[a]; hc(["rm", a]).catch(() => {}); }
    if (this.all) this.all = this.all.filter((k) => !addresses.includes(k.address));
    cx.notify();
  }

  /** An ended one's last lines, in its card: read once when the eye opens them. */
  toggleTail(address, cx) {
    if (this.tail?.address === address) { this.tail = null; cx.notify(); return; }
    this.tail = { address, text: null };
    cx.notify();
    cx.spawn(async (cx) => {
      let text = "";
      try { const r = await hc(["read", address, "--lines", "14"]); text = r.code === 0 ? r.stdout : (r.stderr || "Nothing kept."); } catch (e) { text = String(e); }
      if (this.tail?.address === address) { this.tail.text = text.replace(/\s+$/, "") || "(no output)"; cx.notify(); }
    });
  }

  card(t, r) {
    const s = r.ended ? ended(r, t) : (STATUS[r.status] ?? STATUS.idle)(t);
    const what = r.agent ? "agent" : "terminal";
    const cmd = !r.agent ? command(r) : "";
    const tail = r.ended && this.tail?.address === r.address ? this.tail : null;
    const line = this.lines[r.address];
    const label = r.name || (r.paneless ? r.program?.name || r.address : r.title);
    const stopping = this.stopping === r.address;
    return h_flex().id(`ag-${r.address}`).flex_none().items_start().pl(r.depth * 18).when(Boolean(r.ended), (el) => el.opacity(0.6))
      .when(r.depth > 0, (el) => el.child(div().w(12).h(22).mr(6).flex_none().border_l(1.5).border_b(1.5).border_color(t.input).rounded_bl(6)))
      .child(v_flex().id(`agc-${r.address}`).flex_1().min_w(0).px(10).py(8).gap(4).rounded(8).border_1().border_color(r.focused ? t.input : t.border).bg(t.surface)
        .cursor_pointer().hover((st) => st.border_color(t.input))
        .on_click(() => (r.paneless ? watch(r.address) : run("pane.focus", { pane: r.pane })))
        .child(h_flex().gap(8).items_center()
          .child((r.agent ? programIcon(r.program, 15, t.muted) : null) ?? icon(r.agent ? "bot" : "terminal", 15, t.muted))
          .child(div().flex_1().min_w(0).truncate().text_size(13).font_medium().text_color(t.foreground).child(label))
          .child(div().flex_none().text_size(11).text_color(t.dim).child(r.address))
          .child(h_flex().flex_none().gap(4).items_center().text_size(11.5).font_semibold().text_color(s.color)
            .when(Boolean(s.spin), (el) => el.child(svg(ICON("spinner")).size(11).spin(900)))
            .child(s.text)))
        .when(Boolean(line) && !tail, (el) => el.child(div().text_size(12).text_color(t.muted).truncate().child(line)))
        .when(Boolean(tail), (el) => el.child(div().max_h(220).overflow_hidden().rounded(5).bg(t.canvas).px(8).py(6)
          .font_family(settings().font_family).text_size(11.5).text_color(t.muted)
          .children((tail.text ?? "Reading…").split(/\r?\n/).slice(-14).map((l) => div().truncate().child(l.trimEnd() || " ")))))
        .child(h_flex().gap(2).items_center()
          .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim)
            .child(r.paneless ? [r.agent ? "sub-agent" : "terminal", cmd, r.children ? `started ${r.children}` : ""].filter(Boolean).join(" · ")
              : r.children ? `in this tab · started ${r.children}` : "in this tab"))
          .when(r.paneless, (el) => el
            .child(this.action(t, `w-${r.address}`, tail ? "eye-off" : "eye", r.ended ? (tail ? "Hide its last lines" : "Its last lines") : "Watch live in the panel",
              (cx) => (r.ended ? this.toggleTail(r.address, cx) : watch(r.address))))
            .when(!r.ended, (el) => el.child(this.action(t, `k-${r.address}`, "maximize", "Open in the tab as a pane", () => run("terminal.keep", { terminal: r.address, place: "right" })))))
          .when(!r.paneless, (el) => el.child(this.action(t, `f-${r.address}`, "terminal", "Focus its pane", () => run("pane.focus", { pane: r.pane }))))
          .when(!r.ended, (el) => el.child(this.action(t, `p-${r.address}`, "external", "Peek over the tab", () => run("terminal.peek", { terminal: r.address }))))
          .when(Boolean(r.ended), (el) => el.child(this.action(t, `rm-${r.address}`, "x", "Remove from the list", (cx) => this.remove([r.address], cx))))
          .when(r.paneless && !r.ended, (el) => el.child(stopping
            ? div().id(`s2-${r.address}`).h(22).px(8).flex().items_center().rounded(5).bg(t.blocked + "26").text_size(11.5).font_semibold().text_color(t.blocked)
              .tooltip("Click again to stop it").on_click((_e, cx) => { cx.stop_propagation(); this.stop(r, label, cx); })
              .child("Stop?")
            : this.action(t, `s-${r.address}`, "square", `Stop this ${what}`, (cx) => this.ask(r.address, cx), true)))));
  }

  render() {
    const t = theme();
    const th = currentThread(threads());
    const rows = agentTree(th, this.endedRows(th));
    const lead = th?.lead;
    const done = rows.filter((r) => r.ended).map((r) => r.address);
    return v_flex().size_full().min_h(0).bg(t.canvas)
      .child(v_flex().id("agents-list").flex_1().min_h(0).p(10).gap(8).overflow_y_scrollbar()
        .when(done.length > 1, (el) => el.child(h_flex().flex_none().justify_end()
          .child(h_flex().id("clear-ended").h(22).px(8).gap(5).items_center().rounded(5).text_size(11.5).text_color(t.dim)
            .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Remove the ones that ended from the list")
            .on_click((_e, cx) => this.remove(done, cx)).child(icon("x", 11)).child(`Clear ended (${done.length})`))))
        .when(!rows.length, (el) => el.child(v_flex().py(30).gap(8).items_center().text_color(t.dim)
          .child(icon("bot", 26)).child(div().text_size(13).child("No agents in this tab"))
          .child(div().text_size(12).text_center().child("Start one with New sub-agent, or an agent here can run hc run --bg."))))
        .children(rows.map((r) => this.card(t, r))))
      .child(h_flex().flex_none().p(10).border_t(1).border_color(t.border)
        .child(h_flex().id("delegate").flex_1().h(34).gap(8).items_center().justify_center().rounded(8).bg(t.raised).cursor_pointer()
          .text_size(13).font_medium().text_color(lead ? t.foreground : t.dim).hover((s) => s.bg(t.hover))
          .tooltip(lead ? `A new sub-agent of ${lead.address}, shown here` : "A new agent in this tab")
          .on_click(() => openOverlay({ mod: "threads-new", kind: "dialog", frame: "none", width: 560, height: 470, props: { delegate: true } }))
          .child(icon("split", 14)).child("New sub-agent")));
  }
}
