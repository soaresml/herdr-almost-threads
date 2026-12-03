// The side panel's Agents tab: the tab's agents as a tree (the main agent, then what each one
// started with `hc run`, and what those started), laid out like a grouped list: the main agent
// as the heading, then "SUB-AGENTS" and one card per agent it started. A card is that agent and
// everything under it, as rows: what one started runs below it, indented to its name, along a
// thin line dropped from its icon (a thread of replies), so a card is a family and the line
// says whose is whose; no card sits inside another. A row: icon, name, a small "⌄ 2" that folds
// what it started (folded: "› 2" and a dot in the most urgent of their statuses), its status
// (colored only when it is doing something); then the last thing it printed worth reading (an
// agent's own hints, such as "? for shortcuts", are skipped) and its buttons, always there but
// `dim` (Stop turns `blocked` only on hover). The address is in the tooltip.
// A click looks at it, as everywhere (actions.js jumpTo): an agent with a pane gets focus, one
// without is peeked at. Buttons keep one in view (side panel, or a pane) or stop it (asks twice;
// stopped, it is removed too, as is any stopped one it finds). One that ended by itself (failed
// or finished) stays, dimmed, with how it ended: a click shows its last lines in the card, ×
// removes it (hc rm), "Clear ended" all of them. terminals() lists only live terminals, so the
// ended ones come from hc ls --all.
// The bottom button delegates a new task to a sub-agent of the lead (threads-new).
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, theme, hc, layout, window, openOverlay, notify, checking, settings } from "herdr";
import { threads, currentThread, agentTree, icon, programIcon, find, unwatch, folderLabel, ICON } from "./model.js";
import { jumpTo, openInPanel, openAsPane } from "./actions.js";

// The last line worth reading from a terminal's screen: above an agent's input box (the last two
// rules of ─), skipping blank and decoration lines.
export function lastLine(text) {
  const lines = (text ?? "").split(/\r?\n/).map((l) => l.replace(/\s+$/, ""));
  const rules = [];
  lines.forEach((l, i) => { if ((l.match(/[─━]/g) ?? []).length >= 20) rules.push(i); });
  const end = rules.length >= 2 ? rules[rules.length - 2] : lines.length;
  for (let i = end - 1; i >= 0; i--) {
    const l = lines[i].replace(/^[\s│┃|╭╰╮╯>❯›]+/, "").replace(/[│┃]\s*$/, "").trim();
    if (l.length > 1 && /[\p{L}\p{N}]/u.test(l) && !HINT.test(l)) return l;
  }
  return "";
}

// An agent's own chrome under its answer, not something it said.
const HINT = /\/clear to save|for shortcuts|← for agents|update installed|restart to update|esc to interrupt|bypass permissions|auto-accept|context left|^new task\?/i;

// Which status a folded row's dot shows for what it hides: the most urgent.
const RANK = { blocked: 3, working: 2, done: 1 };

const STATUS = {
  working: (t) => ({ text: "Working", color: t.working, spin: true }),
  blocked: (t) => ({ text: "Needs you", color: t.blocked }),
  done: (t) => ({ text: "Done", color: t.done }),
  idle: (t) => ({ text: "Idle", color: t.dim }),
};

/** How an ended one ended: "Exited 1" (its own failure, lit), "Done" (0), "Stopped" (killed). */
const ended = (r, t) => r.reason === "killed" ? { text: "Stopped", color: t.dim }
  : r.exit === 0 ? { text: "Done", color: t.done } : { text: r.exit != null ? `Exited ${r.exit}` : "Ended", color: t.blocked };



export default class Agents extends View {
  init(_props, cx) {
    this.lines = {}; // address -> last line
    this.stopping = null; // address waiting for its second click
    this.folded = new Set(); // addresses whose sub-agents are folded away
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

  /** A quiet button: `dim` until hovered (a dangerous one turns `blocked` then, not before). */
  action(t, id, name, tip, act, danger) {
    return div().id(id).size(24).flex_none().flex().items_center().justify_center().rounded(5).text_color(t.dim)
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

  /** One agent's two lines: icon, name, its fold, status; then its last line and buttons. A
   *  click looks at it (an ended one: shows its last lines). `lead`: the heading's larger type. */
  row(t, n, lead = false) {
    const s = n.ended ? ended(n, t) : (STATUS[n.status] ?? STATUS.idle)(t);
    const what = n.agent ? "agent" : "terminal";
    // A terminal says where it is (its own argv is how hc started the shell: no use to read).
    const where = !n.agent && n.cwd ? folderLabel(n.cwd) : "";
    const tail = n.ended && this.tail?.address === n.address ? this.tail : null;
    const label = n.name || (n.paneless ? n.program?.name || n.address : n.title);
    const said = this.lines[n.address] || where;
    const line = said && said !== label && !tail ? said : "";
    const stopping = this.stopping === n.address;
    const folded = this.folded.has(n.address);
    const all = folded ? this.below(n) : [];
    const urgent = all.reduce((a, k) => (!k.ended && (RANK[k.status] ?? 0) > (RANK[a] ?? 0) ? k.status : a), null);
    const busy = n.ended || n.status !== "idle";
    const actions = h_flex().flex_none().gap(0).items_center()
      // Kept in view on purpose: beside the tab, or as one of its panes. Then Stop.
      .when(n.paneless && !n.ended, (el) => el
        .child(this.action(t, `w-${n.address}`, "panel-right", "Open in the side panel", () => openInPanel(n.address)))
        .child(this.action(t, `k-${n.address}`, "external", "Open as a pane in this tab", () => openAsPane(n.address)))
        .child(stopping
          ? div().id(`s2-${n.address}`).h(22).px(8).flex().items_center().rounded(5).bg(t.blocked + "26").text_size(11.5).font_semibold().text_color(t.blocked)
            .tooltip("Click again to stop it").on_click((_e, cx) => { cx.stop_propagation(); this.stop(n, label, cx); })
            .child("Stop?")
          : this.action(t, `s-${n.address}`, "square", `Stop this ${what}`, (cx) => this.ask(n.address, cx), true)))
      .when(Boolean(n.ended), (el) => el.child(this.action(t, `rm-${n.address}`, "x", "Remove from the list", (cx) => this.remove([n.address], cx))));
    return v_flex().id(`agc-${n.address}`).gap(2).mx(-6).px(6).py(4).rounded(7).cursor_pointer().hover((st) => st.bg(t.hover))
      .when(Boolean(n.focused) && !lead, (el) => el.bg(t.selected))
      .when(Boolean(n.ended), (el) => el.opacity(0.55))
      .tooltip(`${n.address} · ${n.ended ? (tail ? "Hide its last lines" : "Its last lines") : n.paneless ? "Peek (Esc closes)" : "Go to its pane"}`)
      .on_click((_e, cx) => (n.ended ? this.toggleTail(n.address, cx) : jumpTo(n.address)))
      .child(h_flex().h(22).gap(8).items_center()
        .child((n.agent ? programIcon(n.program, lead ? 16 : 14, t.muted) : null) ?? icon(n.agent ? "bot" : "terminal", lead ? 16 : 14, t.muted))
        .child(div().min_w(0).truncate().text_color(t.foreground)
          .when(lead, (el) => el.text_size(14).font_semibold()).when(!lead, (el) => el.text_size(13).font_medium()).child(label))
        // What it started: a quiet count that folds them.
        .when(n.kids.length > 0, (el) => el.child(h_flex().id(`fold-${n.address}`).flex_none().h(18).pl(3).pr(6).gap(2).items_center().rounded(9)
          .text_size(11).text_color(t.dim).hover((st) => st.bg(t.raised).text_color(t.foreground))
          .tooltip(folded ? `Show the ${this.below(n).length} it started` : "Fold what it started")
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => { cx.stop_propagation(); folded ? this.folded.delete(n.address) : this.folded.add(n.address); cx.notify(); })
          .child(icon(folded ? "chevron-right" : "chevron-down", 11))
          .child(String(folded ? all.length : n.kids.length))
          .when(Boolean(urgent), (el) => el.child(div().ml(2).size(6).rounded(3).bg(t[urgent])))))
        .child(div().flex_1())
        .child(h_flex().flex_none().gap(4).items_center().text_size(11.5).text_color(s.color)
          .when(busy, (el) => el.font_semibold())
          .when(Boolean(s.spin), (el) => el.child(svg(ICON("spinner")).size(11).spin(900)))
          .when(n.status === "blocked" && !n.ended, (el) => el.child(icon("shield-alert", 11)))
          .child(s.text)))
      // The last line, then its buttons (side panel, pane, Stop; × for an ended one).
      .when(Boolean(line) || n.paneless, (el) => el.child(h_flex().min_h(22).gap(6).items_center().pl(lead ? 24 : 22)
        .child(div().flex_1().min_w(0).text_size(12).text_color(t.muted).truncate().child(line))
        .child(actions)))
      .when(Boolean(tail), (el) => el.child(div().ml(lead ? 24 : 22).mt(2).max_h(220).overflow_hidden().rounded(5).bg(t.canvas).px(8).py(6)
        .font_family(settings().font_family).text_size(11.5).text_color(t.muted)
        .children((tail.text ?? "Reading…").split(/\r?\n/).slice(-14).map((l) => div().truncate().child(l.trimEnd() || " ")))));
  }

  /** What one started, under it: a thin line dropped from its icon, and their rows (each with
   *  what it started, the same way) beside it, at its name. */
  thread(t, n, lead = false) {
    if (!n.kids.length || this.folded.has(n.address)) return null;
    const x = lead ? 8 : 7; // the icon's middle
    return h_flex().items_stretch().pt(4)
      .child(div().flex_none().w(2).ml(x - 1).mr((lead ? 24 : 22) - x - 1).rounded(1).bg(t.border))
      .child(v_flex().flex_1().min_w(0).gap(6).children(n.kids.map((k) => v_flex().child(this.row(t, k)).child(this.thread(t, k) ?? div()))));
  }

  /** A sub-agent and everything under it: one card. */
  family(t, n) {
    return v_flex().id(`ag-${n.address}`).flex_none().px(12).py(8).rounded(10).bg(t.surface).border_1().border_color(t.border)
      .child(this.row(t, n)).child(this.thread(t, n) ?? div());
  }

  /** A main agent: the heading, then the cards of what it started (none: just its row). */
  section(t, n) {
    const folded = this.folded.has(n.address);
    return v_flex().flex_none().gap(10)
      .child(v_flex().px(6).child(this.row(t, n, true)))
      .when(n.kids.length > 0 && !folded, (el) => el
        .child(div().px(6).pt(2).text_size(11).font_semibold().text_color(t.dim).child(`SUB-AGENTS · ${this.below(n).length}`))
        .children(n.kids.map((k) => this.family(t, k))));
  }

  /** The tree from agentTree's rows (in order, each one level at most below the one before). */
  tree(rows) {
    const roots = [], stack = [];
    for (const r of rows) {
      const node = { ...r, kids: [] };
      stack.length = Math.min(stack.length, r.depth);
      (stack.length ? stack[stack.length - 1].kids : roots).push(node);
      stack.push(node);
    }
    return roots;
  }

  /** Everything under a card, at any depth. */
  below(n) { return n.kids.flatMap((k) => [k, ...this.below(k)]); }

  render() {
    const t = theme();
    const th = currentThread(threads());
    const rows = agentTree(th, this.endedRows(th));
    const lead = th?.lead;
    const done = rows.filter((r) => r.ended).map((r) => r.address);
    return v_flex().size_full().min_h(0).bg(t.canvas)
      .child(v_flex().id("agents-list").flex_1().min_h(0).px(12).py(12).gap(18).overflow_y_scrollbar()
        .when(done.length > 1, (el) => el.child(h_flex().flex_none().justify_end()
          .child(h_flex().id("clear-ended").h(22).px(8).gap(5).items_center().rounded(5).text_size(11.5).text_color(t.dim)
            .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Remove the ones that ended from the list")
            .on_click((_e, cx) => this.remove(done, cx)).child(icon("x", 11)).child(`Clear ended (${done.length})`))))
        .when(!rows.length, (el) => el.child(v_flex().py(30).gap(8).items_center().text_color(t.dim)
          .child(icon("bot", 26)).child(div().text_size(13).child("No agents in this tab"))
          .child(div().text_size(12).text_center().child("Start one with New sub-agent, or an agent here can run hc run --bg."))))
        .children(this.tree(rows).map((n) => this.section(t, n))))
      .child(h_flex().flex_none().p(10).border_t(1).border_color(t.border)
        .child(h_flex().id("delegate").flex_1().h(34).gap(8).items_center().justify_center().rounded(8).bg(t.raised).cursor_pointer()
          .text_size(13).font_medium().text_color(lead ? t.foreground : t.dim).hover((s) => s.bg(t.hover))
          .tooltip(lead ? `A new sub-agent of ${lead.address}, shown here` : "A new agent in this tab")
          .on_click(() => openOverlay({ mod: "threads-new", kind: "dialog", frame: "none", width: 560, props: { delegate: true } }))
          .child(icon("split", 14)).child("New sub-agent")));
  }
}
