// The side panel's Agents tab: the tab's agents as a tree (the main agent, then what each one
// started with `hc run`, and what those started), each a card: its name and status, then the
// last thing it printed worth reading (an agent's own hints, such as "? for shortcuts", are
// skipped) and its buttons. What one started is drawn inside its card, under a "2 sub-agents"
// line that folds them (folded, it says what waits there: "1 needs you · 1 working"); nested
// cards alternate between `surface` and `canvas`, so whose is whose reads from the boxes.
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

// A folded card's summary of what waits under it, most urgent first.
const WAITS = [["blocked", "needs you"], ["working", "working"], ["done", "done"]];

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

  card(t, n) {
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
    const actions = h_flex().flex_none().gap(1).items_center()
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
    // What it started: their count, as words (all agents: sub-agents), and folded, what waits.
    const kids = n.kids.length, all = this.below(n);
    const noun = n.kids.every((k) => k.agent) ? `${kids} sub-agent${kids === 1 ? "" : "s"}` : `started ${kids}`;
    const waits = WAITS.map(([st, word]) => [st, word, all.filter((k) => k.status === st && !k.ended).length]).filter(([, , c]) => c > 0);
    return v_flex().id(`ag-${n.address}`).flex_none().px(10).py(8).gap(4).rounded(8).border_1()
      .border_color(n.focused ? t.input : t.border).bg(n.depth % 2 ? t.canvas : t.surface)
      // The card's own part: a click looks at it (an ended one: its last lines).
      .child(v_flex().id(`agc-${n.address}`).gap(4).mx(-4).px(4).py(2).rounded(6).cursor_pointer().hover((st) => st.bg(t.hover))
        .when(Boolean(n.ended), (el) => el.opacity(0.6))
        .tooltip(n.ended ? (tail ? "Hide its last lines" : "Its last lines") : n.paneless ? "Peek (Esc closes)" : "Go to its pane")
        .on_click((_e, cx) => (n.ended ? this.toggleTail(n.address, cx) : jumpTo(n.address)))
        .child(h_flex().h(22).gap(8).items_center()
          .child((n.agent ? programIcon(n.program, 15, t.muted) : null) ?? icon(n.agent ? "bot" : "terminal", 15, t.muted))
          .child(div().flex_1().min_w(0).truncate().text_size(13).font_medium().text_color(t.foreground).child(label))
          .child(div().flex_none().text_size(11).text_color(t.dim).child(n.address))
          .child(h_flex().flex_none().gap(4).items_center().text_size(11.5).font_semibold().text_color(s.color)
            .when(Boolean(s.spin), (el) => el.child(svg(ICON("spinner")).size(11).spin(900)))
            .child(s.text)))
        // The last line, then its buttons (side panel, pane, Stop; × for an ended one).
        .when(Boolean(line) || n.paneless, (el) => el.child(h_flex().min_h(22).gap(6).items_center()
          .child(div().flex_1().min_w(0).text_size(12).text_color(t.muted).truncate().child(line))
          .child(actions)))
        .when(Boolean(tail), (el) => el.child(div().max_h(220).overflow_hidden().rounded(5).bg(t.canvas).px(8).py(6)
          .font_family(settings().font_family).text_size(11.5).text_color(t.muted)
          .children((tail.text ?? "Reading…").split(/\r?\n/).slice(-14).map((l) => div().truncate().child(l.trimEnd() || " "))))))
      // What it started, inside its card, under a line that folds them.
      .when(kids > 0, (el) => el.child(v_flex().gap(6).pt(2)
        .child(h_flex().id(`fold-${n.address}`).h(22).gap(6).items_center().cursor_pointer().text_size(11.5).text_color(t.dim)
          .hover((st) => st.text_color(t.foreground))
          .tooltip(folded ? "Show them" : "Fold them away")
          .on_click((_e, cx) => { folded ? this.folded.delete(n.address) : this.folded.add(n.address); cx.notify(); })
          .child(icon(folded ? "chevron-right" : "chevron-down", 12))
          .child(div().font_medium().child(noun))
          .when(folded && waits.length > 0, (el) => el.children(waits.map(([st, word, c]) => h_flex().gap(4).items_center()
            .child(div().text_color(t.dim).child("·"))
            .child(div().size(6).rounded(3).bg(t[st]))
            .child(div().text_color(t[st]).child(`${c} ${word}`))))))
        .when(!folded, (el) => el.children(n.kids.map((k) => this.card(t, k))))));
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
      .child(v_flex().id("agents-list").flex_1().min_h(0).p(10).gap(6).overflow_y_scrollbar()
        .when(done.length > 1, (el) => el.child(h_flex().flex_none().justify_end()
          .child(h_flex().id("clear-ended").h(22).px(8).gap(5).items_center().rounded(5).text_size(11.5).text_color(t.dim)
            .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Remove the ones that ended from the list")
            .on_click((_e, cx) => this.remove(done, cx)).child(icon("x", 11)).child(`Clear ended (${done.length})`))))
        .when(!rows.length, (el) => el.child(v_flex().py(30).gap(8).items_center().text_color(t.dim)
          .child(icon("bot", 26)).child(div().text_size(13).child("No agents in this tab"))
          .child(div().text_size(12).text_center().child("Start one with New sub-agent, or an agent here can run hc run --bg."))))
        .children(this.tree(rows).map((n) => this.card(t, n))))
      .child(h_flex().flex_none().p(10).border_t(1).border_color(t.border)
        .child(h_flex().id("delegate").flex_1().h(34).gap(8).items_center().justify_center().rounded(8).bg(t.raised).cursor_pointer()
          .text_size(13).font_medium().text_color(lead ? t.foreground : t.dim).hover((s) => s.bg(t.hover))
          .tooltip(lead ? `A new sub-agent of ${lead.address}, shown here` : "A new agent in this tab")
          .on_click(() => openOverlay({ mod: "threads-new", kind: "dialog", frame: "none", width: 560, props: { delegate: true } }))
          .child(icon("split", 14)).child("New sub-agent")));
  }
}
