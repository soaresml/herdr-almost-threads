// The side panel's Agents tab: the tab's agents as a tree (the main agent, then what each one
// started with `hc run`, and what those started). The main agent and what it started are cards
// of two lines (icon, name, "started 2" when it started others, address, status; then the last
// thing it printed and the buttons); what those started, a level further down, are one line each
// (their last line is in the tooltip). What one started hangs on a rail: the left border of
// their own column, as tall as they are, under the parent's icon; a dot on the rail and a short
// branch reach each one's first row. Colour is only for status. On this tab's main agent,
// "started 4" folds what it started (a sub-agent's few are plain on its rail).
// Agents can live in other tabs (a sub-agent given its own pane, often in a worktree's space):
// the tab that started one lists it too, with a tag saying where it is (its space's badge and
// name) and a button that goes there; its own tab starts with "Started by" and the agent that
// started it (a click goes back), its own tree hanging on a rail below.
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
import { threads, currentThread, agentTree, icon, programIcon, badge, find, unwatch, folderLabel, ICON } from "./model.js";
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
// Also an agent's status lines: Claude's "Using Opus … · /model", Codex's "gpt-… high · ~\path",
// a bare "[default]".
const HINT = /\/clear to save|for shortcuts|← for agents|update installed|restart to update|esc to interrupt|bypass permissions|auto-accept|context left|^new task\?|· \/model$|^\S*(gpt|codex|o\d)\S*\s+(minimal|low|medium|high|xhigh)\b|^\[[\w-]+\]$/i;

// The rail: what one started sits RAIL in from its card (under its icon) and PAD past the rail's
// 2 px; on the rail, by each one's first row, a DOT and a branch to its card.
const RAIL = 17, PAD = 12, DOT = 8;

/** An address as this machine's list shows it: a remote one's machine is said elsewhere. */
const shortAddress = (a) => (a ?? "").slice((a ?? "").lastIndexOf("/") + 1);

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
    this.folded = new Set(); // addresses whose branch is folded away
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

  /** One agent. depth 0-1: a card of two lines; deeper: one line (the last line in its tooltip).
   *  Below the top, a dot on its rail and a branch to its first row (the card's own, fixed in
   *  size: nothing to stretch). */
  card(t, r, depth) {
    const s = r.ended ? ended(r, t) : (STATUS[r.status] ?? STATUS.idle)(t);
    const what = r.agent ? "agent" : "terminal";
    // A terminal says where it is (its own argv is how hc started the shell: no use to read).
    const where = !r.agent && r.cwd ? folderLabel(r.cwd) : "";
    const tail = r.ended && this.tail?.address === r.address ? this.tail : null;
    const label = this.label(r);
    const said = this.lines[r.address];
    const line = (said && said !== label ? said : "") || where;
    const stopping = this.stopping === r.address;
    const folded = this.folded.has(r.address);
    const slim = depth >= 2;
    // In another tab: where it is, and a button that goes there (it has its own pane already).
    const away = r.away ?? null;
    const mid = slim ? 17 : 19; // the middle of its first row
    const look = r.ended ? (tail ? "Hide its last lines" : "Its last lines") : r.paneless ? "Peek (Esc closes)" : "Go to its pane";
    const buttons = h_flex().flex_none().gap(0).items_center()
      // Kept in view on purpose: beside the tab, or as one of its panes. Then Stop.
      .when(r.paneless && !r.ended, (el) => el
        .child(this.action(t, `w-${r.address}`, "panel-right", "Open in the side panel", () => openInPanel(r.address)))
        .child(this.action(t, `k-${r.address}`, "external", "Open as a pane in this tab", () => openAsPane(r.address)))
        .child(stopping
          ? div().id(`s2-${r.address}`).h(22).px(8).flex().items_center().rounded(5).bg(t.blocked + "26").text_size(11.5).font_semibold().text_color(t.blocked)
            .tooltip("Click again to stop it").on_click((_e, cx) => { cx.stop_propagation(); this.stop(r, label, cx); })
            .child("Stop?")
          : this.action(t, `s-${r.address}`, "square", `Stop this ${what}`, (cx) => this.ask(r.address, cx), true)))
      .when(Boolean(r.ended), (el) => el.child(this.action(t, `rm-${r.address}`, "x", "Remove from the list", (cx) => this.remove([r.address], cx))))
      .when(Boolean(away), (el) => el.child(this.action(t, `go-${r.address}`, "arrow-right", `Go to it in ${away?.space.name}`, () => jumpTo(r.address))));
    const hasButtons = (r.paneless && !r.ended) || Boolean(r.ended) || Boolean(away);
    // What this tab's main agent started: a chip that folds them (a sub-agent's are few, on its rail).
    const chip = r.root && r.kids.length > 0 && h_flex().id(`fold-${r.address}`).flex_none().h(20).pl(5).pr(8).gap(4).items_center().rounded(10)
      .bg(t.raised).text_size(11.5).text_color(t.muted).hover((st) => st.text_color(t.foreground))
      .tooltip(folded ? "Show what it started" : "Fold what it started")
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); folded ? this.folded.delete(r.address) : this.folded.add(r.address); cx.notify(); })
      .child(icon(folded ? "chevron-right" : "chevron-down", 11)).child(`started ${r.kids.length}`);
    const first = h_flex().h(slim ? 26 : 22).gap(8).items_center()
      .child((r.agent ? programIcon(r.program, slim ? 13 : 15, t.muted) : null) ?? icon(r.agent ? "bot" : "terminal", slim ? 13 : 15, t.muted))
      .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).font_medium()
        .text_size(depth === 0 ? 13.5 : slim ? 12.5 : 13).when(depth === 0, (el) => el.font_semibold()).child(label))
      .when(Boolean(r.here), (el) => el.child(div().flex_none().h(18).px(6).flex().items_center().rounded(6).bg(t.raised)
        .text_size(11).text_color(t.foreground).child("this tab")))
      .when(Boolean(away), (el) => el.child(this.where(t, away)))
      .when(Boolean(chip), (el) => el.child(chip))
      .when(!slim, (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(shortAddress(r.address))))
      .child(h_flex().flex_none().gap(4).items_center().text_size(11.5).font_semibold().text_color(s.color)
        .when(Boolean(s.spin), (el) => el.child(svg(ICON("spinner")).size(11).spin(900)))
        .child(s.text))
      .when(slim && hasButtons, (el) => el.child(buttons));
    return v_flex().id(`agc-${r.address}`).relative().px(10).py(slim ? 4 : 8).gap(3).rounded(8).border_1()
      .border_color(r.focused ? t.input : t.border).bg(t.surface).when(Boolean(r.ended), (el) => el.opacity(0.6))
      .cursor_pointer().hover((st) => st.border_color(t.input))
      .tooltip(slim && line ? `${line}\n${shortAddress(r.address)} · ${look}` : look)
      .on_click((_e, cx) => (r.ended ? this.toggleTail(r.address, cx) : jumpTo(r.address)))
      // On its rail: a dot, and a branch to its first row.
      .when(depth > 0, (el) => el
        .child(div().absolute().left(-(PAD + 1)).top(mid - 1).w(PAD).h(2).bg(t.input))
        .child(div().absolute().left(-(PAD + 2 + DOT / 2)).top(mid - DOT / 2).size(DOT).rounded(DOT / 2).bg(t.canvas).border_2().border_color(t.input)))
      .child(first)
      .when(!slim && (Boolean(line) || hasButtons) && !tail, (el) => el.child(h_flex().min_h(24).gap(6).items_center()
        .child(div().flex_1().min_w(0).text_size(12).text_color(t.muted).truncate().child(line))
        .when(hasButtons, (el) => el.child(buttons))))
      .when(!slim && Boolean(tail) && hasButtons, (el) => el.child(h_flex().justify_end().child(buttons)))
      .when(Boolean(tail), (el) => el.child(div().max_h(220).overflow_hidden().rounded(5).bg(t.canvas).px(8).py(6)
        .font_family(settings().font_family).text_size(11.5).text_color(t.muted)
        .children((tail.text ?? "Reading…").split(/\r?\n/).slice(-14).map((l) => div().truncate().child(l.trimEnd() || " ")))));
  }

  label(r) { return r.name || (r.paneless ? r.program?.name || r.address : r.title); }

  /** Where an agent in another tab is: its space's badge and name (the tab in the tooltip). */
  where(t, th) {
    return h_flex().flex_none().max_w(120).h(20).pl(5).pr(7).gap(4).items_center().rounded(10).bg(t.raised)
      .text_size(11).text_color(t.muted).tooltip(`In ${th.space.name} › ${th.title}`)
      .child(badge(th.space, 14)).child(div().min_w(0).truncate().child(th.space.name));
  }

  /** This tab's agent was started from another tab: that agent, one line (a click goes there). */
  startedBy(t, from) {
    const s = (STATUS[from.status] ?? STATUS.idle)(t);
    return h_flex().id("started-by").flex_none().h(32).px(8).gap(7).items_center().rounded(8).border_1().border_dashed().border_color(t.input)
        .cursor_pointer().hover((st) => st.bg(t.surface)).tooltip(`Go to it in ${from.thread.space.name} › ${from.thread.title}`)
        .on_click(() => jumpTo(from.address))
        .child(h_flex().flex_none().gap(3).items_center().text_size(11).text_color(t.dim).child(icon("arrow-up-left", 11)).child("Started by"))
        .child(programIcon(from.program, 13, t.muted) ?? icon("bot", 13, t.muted))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_medium().text_color(t.foreground).child(from.name))
        .child(this.where(t, from.thread))
        .child(h_flex().flex_none().gap(4).items_center().text_size(11.5).font_semibold().text_color(s.color)
          .when(Boolean(s.spin), (el) => el.child(svg(ICON("spinner")).size(11).spin(900)))
          .child(s.text));
  }

  /** How many more the agent that started this tab's started elsewhere (a click goes to it). */
  startedMore(t, from, th) {
    const more = from.thread.away.filter((k) => k.away && k.away !== th && k.parent === from.address).length;
    return more > 0 && h_flex().id("started-more").flex_none().ml(4).h(22).gap(5).items_center().text_size(11.5).text_color(t.dim)
      .cursor_pointer().hover((st) => st.text_color(t.foreground)).tooltip("Go to the agent that started them")
      .on_click(() => jumpTo(from.address))
      .child(icon("arrow-up-left", 11)).child(`${more} more started by it`);
  }

  /** A card and, unless folded, what it started: their own column, its left border the rail. */
  branch(t, n, depth = 0) {
    const kids = n.root && this.folded.has(n.address) ? [] : n.kids;
    return v_flex().id(`ag-${n.address}`).flex_none()
      .child(this.card(t, n, depth))
      .when(kids.length > 0, (el) => el.child(v_flex().ml(RAIL).pl(PAD).mt(depth ? 4 : 8).gap(depth ? 4 : 8)
        .border_l(2).border_color(t.input)
        .children(kids.map((k) => this.branch(t, k, depth + 1)))));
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

  render() {
    const t = theme();
    const th = currentThread(threads());
    const rows = agentTree(th, this.endedRows(th));
    const roots = this.tree(rows);
    const from = th?.from ?? null;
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
        // Started from another tab: who started it, then this tab's tree on a rail below it.
        .when(Boolean(from), (el) => el.child(this.startedBy(t, from))
          .child(v_flex().flex_none().ml(RAIL).pl(PAD).gap(8).border_l(2).border_color(t.input)
            .children(roots.map((n) => this.branch(t, { ...n, root: true, here: true }, 1))))
          .child(this.startedMore(t, from, th) || div()))
        .when(!from, (el) => el.children(roots.map((n) => this.branch(t, { ...n, root: true })))))
      .child(h_flex().flex_none().p(10).border_t(1).border_color(t.border)
        .child(h_flex().id("delegate").flex_1().h(34).gap(8).items_center().justify_center().rounded(8).bg(t.raised).cursor_pointer()
          .text_size(13).font_medium().text_color(lead ? t.foreground : t.dim).hover((s) => s.bg(t.hover))
          .tooltip(lead ? `A new sub-agent of ${lead.address}, shown here` : "A new agent in this tab")
          .on_click(() => openOverlay({ mod: "threads-new", kind: "dialog", frame: "none", width: 560, props: { delegate: true } }))
          .child(icon("split", 14)).child("New sub-agent")));
  }
}
