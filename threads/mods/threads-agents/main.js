// The side panel's Agents tab: the tab's agents as a tree (the main agent, then what each one
// started with `hc run`, and what those started), each a card with its status and the last
// thing it printed. A card's footer names whose it is ("under stock-api"); what one started
// hangs below it on one unbroken line dropped from its icon, a branch off it per card; each agent
// the main agent started gives its whole branch a hue (lines and its cards' left edge), so a
// family reads as one. "started 2" folds a branch.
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

// The tree's lines: a child's column is GUTTER wide, its line LINE in (under the parent card's
// icon), the branch meeting the card at ELBOW, the middle of its first row.
const GUTTER = 26, LINE = 17, ELBOW = 27;

/** The branch hues: the theme's blue, magenta and cyan, then their bright ones (never yellow, red
 *  or green: those say a status). */
const hues = (t) => [t.ansi4 ?? "#7aa2ff", t.ansi5 ?? "#c792ea", t.ansi6 ?? "#4fd1c5", t.ansi12 ?? "#9ab8ff", t.ansi13 ?? "#e0a8f0", t.ansi14 ?? "#7fe3d8"];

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

  card(t, r, parent, hue) {
    const s = r.ended ? ended(r, t) : (STATUS[r.status] ?? STATUS.idle)(t);
    const what = r.agent ? "agent" : "terminal";
    // A terminal says where it is (its own argv is how hc started the shell: no use to read).
    const where = !r.agent && r.cwd ? folderLabel(r.cwd) : "";
    const tail = r.ended && this.tail?.address === r.address ? this.tail : null;
    const line = this.lines[r.address];
    const label = this.label(r);
    const stopping = this.stopping === r.address;
    const folded = this.folded.has(r.address);
    return v_flex().id(`agc-${r.address}`).relative().overflow_hidden().px(10).py(8).gap(4).rounded(8).border_1()
      .border_color(r.focused ? t.input : t.border).bg(t.surface).when(Boolean(r.ended), (el) => el.opacity(0.6))
      .cursor_pointer().hover((st) => st.border_color(t.input))
      .tooltip(r.ended ? (tail ? "Hide its last lines" : "Its last lines") : r.paneless ? "Peek (Esc closes)" : "Go to its pane")
      .on_click((_e, cx) => (r.ended ? this.toggleTail(r.address, cx) : jumpTo(r.address)))
      // Its branch's hue, along its left edge.
      .when(Boolean(hue), (el) => el.child(div().absolute().left(0).top(0).bottom(0).w(2).bg(hue)))
      .child(h_flex().gap(8).items_center()
        .child((r.agent ? programIcon(r.program, 15, t.muted) : null) ?? icon(r.agent ? "bot" : "terminal", 15, t.muted))
        .child(div().flex_1().min_w(0).truncate().text_size(13).font_medium().text_color(t.foreground).child(label))
        .child(div().flex_none().text_size(11).text_color(t.dim).child(r.address))
        .child(h_flex().flex_none().gap(4).items_center().text_size(11.5).font_semibold().text_color(s.color)
          .when(Boolean(s.spin), (el) => el.child(svg(ICON("spinner")).size(11).spin(900)))
          .child(s.text)))
      .when(Boolean(line) && line !== label && !tail, (el) => el.child(div().text_size(12).text_color(t.muted).truncate().child(line)))
      .when(Boolean(tail), (el) => el.child(div().max_h(220).overflow_hidden().rounded(5).bg(t.canvas).px(8).py(6)
        .font_family(settings().font_family).text_size(11.5).text_color(t.muted)
        .children((tail.text ?? "Reading…").split(/\r?\n/).slice(-14).map((l) => div().truncate().child(l.trimEnd() || " ")))))
      .child(h_flex().gap(6).items_center()
        // Whose it is: "under" its parent (a terminal adds its folder); the main agent: in this tab.
        .child(h_flex().flex_shrink(1).min_w(0).gap(4).items_center().text_size(11).text_color(t.dim)
          .child(div().flex_none().child(parent ? "under" : r.paneless ? (r.agent ? "sub-agent" : "terminal") : "in this tab"))
          .when(Boolean(parent), (el) => el.child(div().min_w(0).truncate().font_medium().text_color(t.muted).child(parent)))
          .when(Boolean(where), (el) => el.child(div().flex_none().child(`· ${where}`))))
        // What it started: a chip that folds them.
        .when(r.kids.length > 0, (el) => el.child(h_flex().id(`fold-${r.address}`).flex_none().h(20).pl(5).pr(8).gap(4).items_center().rounded(10)
          .bg(t.raised).text_size(11.5).text_color(t.muted).hover((st) => st.text_color(t.foreground))
          .tooltip(folded ? "Show what it started" : "Fold what it started")
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => { cx.stop_propagation(); folded ? this.folded.delete(r.address) : this.folded.add(r.address); cx.notify(); })
          .child(icon(folded ? "chevron-right" : "chevron-down", 11)).child(`started ${r.kids.length}`)))
        .child(div().flex_1())
        // Kept in view on purpose: beside the tab, or as one of its panes. Then Stop.
        .when(r.paneless && !r.ended, (el) => el
          .child(this.action(t, `w-${r.address}`, "panel-right", "Open in the side panel", () => openInPanel(r.address)))
          .child(this.action(t, `k-${r.address}`, "external", "Open as a pane in this tab", () => openAsPane(r.address))))
        .when(Boolean(r.ended), (el) => el.child(this.action(t, `rm-${r.address}`, "x", "Remove from the list", (cx) => this.remove([r.address], cx))))
        .when(r.paneless && !r.ended, (el) => el.child(stopping
          ? div().id(`s2-${r.address}`).h(22).px(8).flex().items_center().rounded(5).bg(t.blocked + "26").text_size(11.5).font_semibold().text_color(t.blocked)
            .tooltip("Click again to stop it").on_click((_e, cx) => { cx.stop_propagation(); this.stop(r, label, cx); })
            .child("Stop?")
          : this.action(t, `s-${r.address}`, "square", `Stop this ${what}`, (cx) => this.ask(r.address, cx), true))));
  }

  label(r) { return r.name || (r.paneless ? r.program?.name || r.address : r.title); }

  /** A card and, unless folded, what it started below it: each on the branch line, in a GUTTER
   *  column (the line runs on past every child but the last, which turns into it). A main
   *  agent's children each start a hue; the rest keep their parent's. */
  branch(t, n, parent = null, hue = null) {
    const kids = this.folded.has(n.address) ? [] : n.kids;
    const palette = hues(t);
    return v_flex().id(`ag-${n.address}`).flex_none()
      .child(this.card(t, n, parent, hue))
      .children(kids.map((k, i) => {
        const h = hue ?? (n.depth === 0 ? palette[i % palette.length] : null);
        const c = h ? h.slice(0, 7) + "b3" : t.input, last = i === kids.length - 1;
        return h_flex().items_stretch()
          .child(div().relative().w(GUTTER).flex_none()
            .when(!last, (el) => el
              .child(div().absolute().left(LINE).top(0).bottom(0).border_l(1.5).border_color(c))
              .child(div().absolute().left(LINE).top(ELBOW).w(GUTTER - LINE).border_t(1.5).border_color(c)))
            .when(last, (el) => el.child(div().absolute().left(LINE).top(0).w(GUTTER - LINE).h(ELBOW + 1)
              .border_l(1.5).border_b(1.5).border_color(c).rounded_bl(7))))
          .child(v_flex().flex_1().min_w(0).pt(8).child(this.branch(t, k, this.label(n), h)));
      }));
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
        .children(this.tree(rows).map((n) => this.branch(t, n))))
      .child(h_flex().flex_none().p(10).border_t(1).border_color(t.border)
        .child(h_flex().id("delegate").flex_1().h(34).gap(8).items_center().justify_center().rounded(8).bg(t.raised).cursor_pointer()
          .text_size(13).font_medium().text_color(lead ? t.foreground : t.dim).hover((s) => s.bg(t.hover))
          .tooltip(lead ? `A new sub-agent of ${lead.address}, shown here` : "A new agent in this tab")
          .on_click(() => openOverlay({ mod: "threads-new", kind: "dialog", frame: "none", width: 560, props: { delegate: true } }))
          .child(icon("split", 14)).child("New sub-agent")));
  }
}
