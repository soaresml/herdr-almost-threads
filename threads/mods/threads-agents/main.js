// The side panel's Agents tab: the tab's agents as a tree (the main agent, then what each one
// started with `hc run`, and what those started), one compact row each, like a file tree: thin
// guide lines join a row to its parent, a chevron folds what one started (its count and their
// most urgent status stay on the row), the status sits on the right (the actions take its place
// on hover), and the last thing it printed is a dim second line when there is one worth reading
// (an agent's own hints, such as "? for shortcuts", are skipped).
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

// The tree's geometry: each level is GUIDE px; a row's chevron is centred at GUIDE - 8 + 4, so the
// guide line dropped to its children (at LINE in their column) runs under it.
const GUIDE = 20, LINE = 12, TOP = 16;
// Which of the statuses wins when a folded row stands for its own: the most urgent.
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
    this.hovered = null; // the row under the pointer: its actions replace its status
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

  /** The guide lines left of a row, one GUIDE-wide column per level: an ancestor's line runs on
   *  while it has a later sibling; the row's own column has the elbow (down to its middle, on
   *  down when a sibling follows, and across to it). */
  guides(t, r) {
    const cols = [];
    for (let c = 0; c < r.depth; c++) {
      const own = c === r.depth - 1, on = own || r.open[c + 1];
      cols.push(div().relative().w(GUIDE).flex_none()
        .when(on, (el) => el.child(div().absolute().left(LINE).top(0).w(1).bg(t.input)
          .when(own && r.last, (el) => el.h(TOP)).when(!(own && r.last), (el) => el.bottom(0))))
        // Across to the chevron, or (a row with none: its place is empty) on to the icon.
        .when(own, (el) => el.child(div().absolute().left(LINE).top(TOP).h(1).w(GUIDE - LINE + (r.children ? 2 : 18)).bg(t.input))));
    }
    return cols;
  }

  row(t, r) {
    const s = r.ended ? ended(r, t) : (STATUS[r.status] ?? STATUS.idle)(t);
    const what = r.agent ? "agent" : "terminal";
    // A terminal says where it is (its own argv is how hc started the shell: no use to read).
    const where = !r.agent && r.cwd ? folderLabel(r.cwd) : "";
    const tail = r.ended && this.tail?.address === r.address ? this.tail : null;
    const line = this.lines[r.address] || where;
    const label = r.name || (r.paneless ? r.program?.name || r.address : r.title);
    const stopping = this.stopping === r.address;
    const hover = this.hovered === r.address || stopping;
    const folded = this.folded.has(r.address);
    // Folded: what it started, counted, and their most urgent status as a dot.
    const urgent = folded ? r.below.reduce((a, k) => ((RANK[k.status] ?? 0) > (RANK[a] ?? 0) ? k.status : a), null) : null;
    const actions = h_flex().flex_none().gap(1).items_center()
      // Kept in view on purpose: beside the tab, or as one of its panes. Then Stop.
      .when(r.paneless && !r.ended, (el) => el
        .child(this.action(t, `w-${r.address}`, "panel-right", "Open in the side panel", () => openInPanel(r.address)))
        .child(this.action(t, `k-${r.address}`, "external", "Open as a pane in this tab", () => openAsPane(r.address)))
        .child(stopping
          ? div().id(`s2-${r.address}`).h(22).px(8).flex().items_center().rounded(5).bg(t.blocked + "26").text_size(11.5).font_semibold().text_color(t.blocked)
            .tooltip("Click again to stop it").on_click((_e, cx) => { cx.stop_propagation(); this.stop(r, label, cx); })
            .child("Stop?")
          : this.action(t, `s-${r.address}`, "square", `Stop this ${what}`, (cx) => this.ask(r.address, cx), true)))
      .when(Boolean(r.ended), (el) => el.child(this.action(t, `rm-${r.address}`, "x", "Remove from the list", (cx) => this.remove([r.address], cx))));
    const status = h_flex().flex_none().gap(4).items_center().text_size(11.5).text_color(s.color)
      .when(r.status !== "idle" || r.ended, (el) => el.font_semibold())
      .when(Boolean(s.spin), (el) => el.child(svg(ICON("spinner")).size(11).spin(900)))
      .when(r.status === "blocked" && !r.ended, (el) => el.child(icon("shield-alert", 11)))
      .child(s.text);
    return h_flex().id(`ag-${r.address}`).flex_none().items_stretch()
      .on_hover((h, cx) => { if (h) this.hovered = r.address; else if (this.hovered === r.address) this.hovered = null; cx.notify(); })
      .children(this.guides(t, r))
      .child(v_flex().id(`agc-${r.address}`).flex_1().min_w(0).my(1).px(4).py(4).rounded(6).cursor_pointer()
        .when(Boolean(r.focused), (el) => el.bg(t.selected)).hover((st) => st.bg(t.hover))
        .when(Boolean(r.ended), (el) => el.opacity(0.6))
        .tooltip(`${r.address} · ${r.ended ? (tail ? "Hide its last lines" : "Its last lines") : r.paneless ? "Peek (Esc closes)" : "Go to its pane"}`)
        .on_click((_e, cx) => (r.ended ? this.toggleTail(r.address, cx) : jumpTo(r.address)))
        .child(h_flex().h(22).gap(6).items_center()
          // The chevron's place is kept on every row, so icons line up level by level.
          .child(div().id(`fold-${r.address}`).size(16).flex_none().flex().items_center().justify_center().rounded(4)
            .when(r.children > 0, (el) => el.text_color(t.dim).hover((st) => st.bg(t.raised).text_color(t.foreground))
              .tooltip(folded ? "Show what it started" : "Fold what it started")
              .on_click((_e, cx) => { cx.stop_propagation(); folded ? this.folded.delete(r.address) : this.folded.add(r.address); cx.notify(); })
              .child(icon(folded ? "chevron-right" : "chevron-down", 12))))
          .child((r.agent ? programIcon(r.program, 14, t.muted) : null) ?? icon(r.agent ? "bot" : "terminal", 14, t.muted))
          .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(t.foreground)
            .when(r.depth === 0, (el) => el.font_semibold()).when(r.depth > 0, (el) => el.font_medium()).child(label))
          .when(folded, (el) => el.child(h_flex().flex_none().h(18).px(6).gap(4).items_center().rounded(9).bg(t.raised).text_size(11).text_color(t.muted)
            .when(Boolean(urgent), (el) => el.child(div().size(6).rounded(3).bg(urgent === "blocked" ? t.blocked : urgent === "working" ? t.working : t.done)))
            .child(`+${r.below.length}`)))
          .child(hover ? actions : status))
        .when(Boolean(line) && line !== label && !tail, (el) => el.child(div().pl(42).pr(4).truncate().text_size(12).text_color(t.dim).child(line)))
        .when(Boolean(tail), (el) => el.child(div().ml(42).mt(4).max_h(220).overflow_hidden().rounded(5).bg(t.canvas).px(8).py(6)
          .font_family(settings().font_family).text_size(11.5).text_color(t.muted)
          .children((tail.text ?? "Reading…").split(/\r?\n/).slice(-14).map((l) => div().truncate().child(l.trimEnd() || " "))))));
  }

  /** The rows shown: folded ones hide what they started (kept in `below` for the count). Each
   *  row learns whether it is the last of its siblings, and, per level above it, whether that
   *  ancestor's guide line still runs (a later sibling follows it). */
  shownRows(rows) {
    const out = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i], below = [];
      for (let j = i + 1; j < rows.length && rows[j].depth > r.depth; j++) below.push(rows[j]);
      let last = true;
      for (let j = i + 1; j < rows.length && rows[j].depth >= r.depth; j++) if (rows[j].depth === r.depth) { last = false; break; }
      out.push({ ...r, below, last });
      if (this.folded.has(r.address)) i += below.length;
    }
    // Visible order may skip folded rows: siblings are found in the full list above, so the
    // lines stay right. Then each ancestor's line, from the levels above.
    const open = [];
    for (const r of out) {
      open.length = r.depth;
      r.open = [...open];
      open[r.depth] = !r.last;
    }
    return out;
  }

  render() {
    const t = theme();
    const th = currentThread(threads());
    const rows = agentTree(th, this.endedRows(th));
    const lead = th?.lead;
    const done = rows.filter((r) => r.ended).map((r) => r.address);
    return v_flex().size_full().min_h(0).bg(t.canvas)
      .child(v_flex().id("agents-list").flex_1().min_h(0).px(8).py(8).overflow_y_scrollbar()
        .when(done.length > 1, (el) => el.child(h_flex().flex_none().justify_end()
          .child(h_flex().id("clear-ended").h(22).px(8).gap(5).items_center().rounded(5).text_size(11.5).text_color(t.dim)
            .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Remove the ones that ended from the list")
            .on_click((_e, cx) => this.remove(done, cx)).child(icon("x", 11)).child(`Clear ended (${done.length})`))))
        .when(!rows.length, (el) => el.child(v_flex().py(30).gap(8).items_center().text_color(t.dim)
          .child(icon("bot", 26)).child(div().text_size(13).child("No agents in this tab"))
          .child(div().text_size(12).text_center().child("Start one with New sub-agent, or an agent here can run hc run --bg."))))
        .children(this.shownRows(rows).map((r) => this.row(t, r))))
      .child(h_flex().flex_none().p(10).border_t(1).border_color(t.border)
        .child(h_flex().id("delegate").flex_1().h(34).gap(8).items_center().justify_center().rounded(8).bg(t.raised).cursor_pointer()
          .text_size(13).font_medium().text_color(lead ? t.foreground : t.dim).hover((s) => s.bg(t.hover))
          .tooltip(lead ? `A new sub-agent of ${lead.address}, shown here` : "A new agent in this tab")
          .on_click(() => openOverlay({ mod: "threads-new", kind: "dialog", frame: "none", width: 560, props: { delegate: true } }))
          .child(icon("split", 14)).child("New sub-agent")));
  }
}
