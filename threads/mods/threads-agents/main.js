// The side panel's Agents tab: the tab's agents as a tree (the main agent, then what each one
// started with `hc run`, and what those started). The main agent and what it started are cards
// of two lines (icon, name, "started 2" when it started others, address, status; then the last
// thing it printed and the buttons); what those started, a level further down, are one line each
// (their last line is in the tooltip). What one started hangs on a rail: the left border of
// their own column, as tall as they are, under the parent's icon; a dot on the rail and a short
// branch reach each one's first row. Colour is only for status. On this tab's main agent,
// "started 4" folds what it started (a sub-agent's few are plain on its rail).
// One whose parent ended, back in its home tab (strays.js), hangs on the main agent and says
// "parent ended" by its address.
// A click looks at it, as everywhere (actions.js jumpTo): an agent with a pane gets focus, one
// without is peeked at. Buttons keep one in view (side panel, or a pane) or stop it (asks twice;
// stopped, it is removed too, as is any stopped one it finds). One that ended by itself (failed
// or finished) stays, dimmed, with how it ended: a click shows its last lines in the card, ×
// hides it into Finished (reversible), "Clear ended" removes them (hc rm). terminals() lists only
// live terminals, so the ended ones come from hc ls --all.
// The bottom button delegates a new task to a sub-agent of the lead (threads-new).
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, theme, hc, layout, window, openOverlay, notify, checking, settings, shared, setShared } from "herdr";
import { threads, currentThread, agentTree, icon, programIcon, find, unwatch, folderLabel, ackTerminalDone, ICON } from "./model.js";
import { jumpTo, openInPanel } from "./actions.js";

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
// a bare "[default]", Claude's timer ("✻ Brewed for 58s · done", "✻ Processing… (56s").
const HINT = /\/clear to save|for shortcuts|← for agents|update installed|restart to update|esc to interrupt|bypass permissions|auto-accept|context left|^new task\?|· \/model$|^\S*(gpt|codex|o\d)\S*\s+(minimal|low|medium|high|xhigh)\b|^\[[\w-]+\]$|\bfor \d+[hms](\s\d+[ms])*(\s·|$)|^\W*[a-z]+(…|\.\.\.)\s\(\d/i;

// The rail: what one started sits RAIL in from its card (under its icon) and PAD past the rail's
// 2 px. A short branch reaches each one's first row; the last turns into the rail with an ELBOW
// corner, where the rail ends (one box draws both: no seam to come apart). No dots.
const RAIL = 17, PAD = 12, ELBOW = 8;

/** An address as this machine's list shows it: a remote one's machine is said elsewhere. */
const shortAddress = (a) => (a ?? "").slice((a ?? "").lastIndexOf("/") + 1);
/** The code/id to show and copy for a row: a native sub-agent's id, else the terminal address. */
const codeOf = (r) => r.native ? (r.nativeId || shortAddress(r.address)) : shortAddress(r.address);
const shownCode = (r) => { const c = codeOf(r); return r.native && c.length > 16 ? `${c.slice(0, 8)}…` : c; };
/** hc rm; this computer's prefixed address (lenovo-m4/t1c) is not known to hc, retry bare. */
const hcRm = (a) => hc(["rm", a]).catch(() => { const b = shortAddress(a); if (b !== a) hc(["rm", b]).catch(() => {}); });
/** The hide label lives in the terminal's own core: any machine looking at it sees it. */
const hcHide = (a) => hc(["label", a, "threads.hidden=1"]).catch(() => { const b = shortAddress(a); if (b !== a) return hc(["label", b, "threads.hidden=1"]); });
const hcUnhide = (a) => hc(["label", a, "threads.hidden="]).catch(() => { const b = shortAddress(a); if (b !== a) return hc(["label", b, "threads.hidden="]); });

const STATUS = {
  working: (t) => ({ text: "Working", color: t.working, spin: true }),
  blocked: (t) => ({ text: "Needs you", color: t.blocked }),
  done: (t) => ({ text: "Done", color: t.done }),
  failed: (t) => ({ text: "Failed", color: t.blocked }),
  interrupted: (t) => ({ text: "Interrupted", color: t.dim }),
  idle: (t) => ({ text: "Idle", color: t.dim }),
};

/** How an ended one ended: "Exited 1" (its own failure, lit), "Done" (0), "Stopped" (killed). */
const ended = (r, t) => r.reason === "killed" ? { text: "Stopped", color: t.dim }
  : r.exit === 0 ? { text: "Done", color: t.done } : { text: r.exit != null ? `Exited ${r.exit}` : "Ended", color: t.blocked };



export default class Agents extends View {
  init(_props, cx) {
    this.lines = {}; // address -> last line
    this.readAs = {}; // address -> its status when its line was read
    this.stopping = null; // address waiting for its second click
    this.folded = new Set(); // addresses whose branch is folded away
    this.showHidden = false; // whether the ×ed sub-agents are shown dimmed in this tab
    this.tall = {}; // address (or rail-address) -> its measured height, to end a rail at its last dot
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
        paneless: true, argv: k.argv ?? null, ended: true, exit: k.exit_code ?? null, reason: k.reason ?? null, kind: k.agent ?? null, labels: k.labels ?? {} });
    }
    return out;
  }

  poll(cx) {
    if (!this.shown() || this.polling) return;
    const th = currentThread(threads(this.showHidden));
    const rows = agentTree(th, this.endedRows(th), this.showHidden);
    // Working ones every time; the rest once, and again when their status changes (one read
    // while it worked would keep its spinner line) (an ended one: once).
    const due = rows.filter((r) => r.status === "working" || !(r.address in this.lines) || this.readAs[r.address] !== r.status).slice(0, 8);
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
          if (out.code === 0) { this.lines[r.address] = lastLine(out.stdout); this.readAs[r.address] = r.status; }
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

  /** × on a live sub-agent whose turn ended: hide it from the list only — it keeps running and
   *  its parent is not woken (no kill, no note). Shared, so every copy hides it. */
  hideAgent(address, cx) {
    const h = { ...(shared("threads.hiddenAgents") ?? {}) };
    h[address] = 1;
    setShared("threads.hiddenAgents", h);
    hcHide(address);
    unwatch(address);
    cx.notify();
  }

  /** Hide a native subagent (a label row; no terminal of its own): shared, like hideAgent. */
  hideNative(address, cx) {
    const h = { ...(shared("threads.hiddenAgents") ?? {}) };
    h[address] = 1;
    setShared("threads.hiddenAgents", h);
    if (this.tail?.address === address) this.tail = null;
    cx.notify();
  }

  /** Unhide a sub-agent that was ×ed (it keeps running): drop the map entry and its label. */
  unhideAgent(address, cx) {
    const h = { ...(shared("threads.hiddenAgents") ?? {}) };
    delete h[address];
    setShared("threads.hiddenAgents", h);
    hcUnhide(address);
    cx.notify();
  }

  copyCode(r, cx) {
    const code = codeOf(r);
    if (!code) return;
    cx.write_to_clipboard(code);
    notify({ title: "Copiado", body: code, level: "info", timeout: 1800 });
  }

  remove(addresses, cx) {
    for (const a of addresses) { unwatch(a); delete this.lines[a]; hcRm(a); }
    if (this.all) this.all = this.all.filter((k) => !addresses.includes(k.address));
    cx.notify();
  }

  /** A native subagent (from the owner terminal's herdr.subagent.* labels): its task and result. */
  toggleNative(r, cx) {
    if (this.tail?.address === r.address) { this.tail = null; cx.notify(); return; }
    const st = r.status === "working" ? "Working" : r.status === "done" ? "Done" : r.status === "failed" ? "Failed" : r.status === "interrupted" ? "Interrupted" : r.status;
    const lines = [`${r.nativeHarness} · ${r.nativeRole || "subagent"} · ${st}`];
    if (r.nativeModel) lines.push(`Model: ${r.nativeModel}${r.nativeEffort ? ` · effort ${r.nativeEffort}` : ""}`);
    if (r.nativeGoal) lines.push(`Task: ${r.nativeGoal}`);
    if (r.nativeSummary) lines.push("", r.nativeSummary);
    if (r.nativeDuration) lines.push(`(${(r.nativeDuration / 1000).toFixed(1)}s)`);
    this.tail = { address: r.address, text: lines.join("\n") };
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
   *  The main one a step up (popover, input border), what it started on surface.
   *  Below the top, but for the last on its rail, a branch from the rail to its first row (the
   *  card's own, fixed in size: nothing to stretch). */
  card(t, r, depth, last = false) {
    const native = Boolean(r.native);
    // A pane-less live sub-agent is done when its last turn ended. Codex/pi report raw "done" for a
    // while then drop to "idle"; idle with turn > 0 is still Done (a fresh idle at turn 0 shows Stop).
    const doneRaw = Boolean(!native && r.paneless && !r.ended && (r.raw === "done" || (r.raw === "idle" && (r.turn ?? 0) > 0)));
    const mainStatus = !native && r.rawStatus === "done" ? (r.doneUnread ? "done" : "idle") : r.status;
    const s = r.ended ? ended(r, t) : native ? (STATUS[r.status] ?? STATUS.idle)(t) : (doneRaw ? STATUS.done : STATUS[mainStatus] ?? STATUS.idle)(t);
    const what = r.agent ? "agent" : "terminal";
    // A terminal says where it is (its own argv is how hc started the shell: no use to read).
    const where = !r.agent && r.cwd ? folderLabel(r.cwd) : "";
    const tail = (r.ended || native) && this.tail?.address === r.address ? this.tail : null;
    const label = this.label(r);
    const said = this.lines[r.address];
    const route = native && r.nativeModel ? `${r.nativeModel}${r.nativeEffort ? ` · ${r.nativeEffort}` : ""}` : "";
    const saidLine = native ? (r.status === "working" ? "Working…" : (r.nativeSummary || r.nativeGoal || "")) : (said && said !== label ? said : "") || where;
    const line = route ? (saidLine ? `${route} · ${saidLine}` : route) : saidLine;
    const stopping = this.stopping === r.address;
    const folded = this.folded.has(r.address);
    const slim = depth >= 2;
    const mid = slim ? 17 : 19; // the middle of its first row
    const look = native ? (tail ? "Hide its task" : "Its task") : r.ended ? (tail ? "Hide its last lines" : "Its last lines") : r.paneless ? "Peek (Esc closes)" : "Go to its pane";
    // A live sub-agent whose turn ended (pi, Claude… stay alive) is Done: the same × that removes
    // an ended one (it ends the agent first, then its record); Stop is only for a working one.
    const settled = doneRaw;
    const nativeDone = native && r.status !== "working";
    const hiddenShown = Boolean(this.showHidden && r.hidden);
    const hasButtons = (!native && ((r.paneless && !r.ended) || Boolean(r.ended))) || nativeDone || hiddenShown;
    const buttons = h_flex().flex_none().gap(0).items_center()
      // Kept in view on purpose: beside the tab, or as one of its panes. Then Stop.
      .when(!native && r.paneless && !r.ended && !settled, (el) => el
        // Keep it as a pane is peek's (a glance first, then the choice), and the side panel's watch bar.
        .child(this.action(t, `w-${r.address}`, "external", "Open in the side panel", () => openInPanel(r.address)))
        .child(stopping
          ? div().id(`s2-${r.address}`).h(22).px(8).flex().items_center().rounded(5).bg(t.blocked + "26").text_size(11.5).font_semibold().text_color(t.blocked)
            .tooltip("Click again to stop it").on_click((_e, cx) => { cx.stop_propagation(); this.stop(r, label, cx); })
            .child("Stop?")
          : this.action(t, `s-${r.address}`, "square", `Stop this ${what}`, (cx) => this.ask(r.address, cx), true)))
      // Ended records hide into Finished too (reversible); only "Clear ended" deletes them.
      .when(r.ended && !hiddenShown, (el) => el.child(this.action(t, `rm-${r.address}`, "x", "Hide from the list (Finished brings it back)", (cx) => this.hideAgent(r.address, cx))))
      .when(settled && !hiddenShown, (el) => el.child(this.action(t, `rm-${r.address}`, "x", "Hide from the list (it keeps running; Show hidden brings it back)", (cx) => this.hideAgent(r.address, cx))))
      .when(nativeDone && !hiddenShown, (el) => el.child(this.action(t, `rm-${r.address}`, "x", "Hide from the list (Show hidden brings it back)", (cx) => this.hideNative(r.address, cx))))
      .when(hiddenShown, (el) => el.child(this.action(t, `un-${r.address}`, "undo-2", "Show it in the list again (unhide)", (cx) => this.unhideAgent(r.address, cx))));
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
      .when(Boolean(chip), (el) => el.child(chip))
      // Native sub-agents keep their id visible even in the slim (depth >= 2) row, so it can be
      // copied where it matters most: a sub-agent of a sub-agent.
      .when(!slim || r.native, (el) => el.child(div().id(`addr-${r.address}`).flex_none().text_size(slim ? 10.5 : 11).text_color(t.dim).cursor_pointer()
        .hover((st) => st.text_color(t.foreground))
        .tooltip(r.orphan ? `Its parent, ${shortAddress(r.missing)}, has ended` : `${r.native ? "Copy code" : "Copy address"}: ${codeOf(r)}`)
        .on_click((_e, cx) => { cx.stop_propagation(); this.copyCode(r, cx); })
        .child(r.orphan ? `${shortAddress(r.address)} · parent ended` : shownCode(r))))
      .child(h_flex().flex_none().gap(4).items_center().text_size(11.5).font_semibold().text_color(s.color)
        .when(Boolean(s.spin), (el) => el.child(svg(ICON("spinner")).size(11).spin(900)))
        .child(s.text))
      .when(slim && hasButtons, (el) => el.child(buttons));
    return v_flex().id(`agc-${r.address}`).relative().px(10).py(slim ? 4 : 8).gap(3).rounded(8).border_1()
      .border_color(r.focused || depth === 0 ? t.input : t.border).bg(depth === 0 ? t.popover : t.surface).when(Boolean(r.ended || hiddenShown), (el) => el.opacity(0.6))
      .cursor_pointer().hover((st) => st.border_color(t.input))
      .tooltip(slim && line ? `${line}\n${shortAddress(r.address)} · ${look}` : look)
      .on_click((_e, cx) => {
        if (native) { this.copyCode(r, cx); return this.toggleNative(r, cx); }
        if (r.ended) return this.toggleTail(r.address, cx);
        if (!r.paneless && r.rawStatus === "done") ackTerminalDone(r.address);
        jumpTo(r.address);
      })
      // On its rail: a branch to its first row, from the rail's right edge (the last one's is the
      // rail's own corner, drawn by branch()).
      .when(depth > 0 && !last, (el) => el.child(div().absolute().left(-PAD).top(mid - 1).w(PAD).h(2).bg(t.input)))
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

  /** A card and, unless folded, what it started: their own column, its left border the rail. */
  /** A card and, unless folded, what it started: their own column with the rail down its left,
   *  drawn as one box: its left border the rail, its bottom border the last one's branch, the
   *  corner between them rounded. It is as tall as the column less what hangs below the last
   *  one's first row (both measured: a box can't stretch to its parent here, and covering the
   *  rest would show through a see-through theme). */
  branch(t, n, depth = 0, last = false) {
    const kids = n.root && this.folded.has(n.address) ? [] : n.kids;
    const lastKid = kids[kids.length - 1];
    const lastMid = depth + 1 >= 2 ? 17 : 19; // the last one's first row's middle, as card() puts its branch
    const railH = this.tall[`rail-${n.address}`], below = lastKid ? this.tall[lastKid.address] : null;
    const measure = (key) => (size, cx) => {
      const h = size.height / (settings().zoom || 1);
      if (Math.abs((this.tall[key] ?? 0) - h) > 0.5) { this.tall[key] = h; cx.notify(); }
    };
    return v_flex().id(`ag-${n.address}`).flex_none()
      .when(depth > 0, (el) => el.on_size_change(measure(n.address)))
      .child(this.card(t, n, depth, last))
      .when(kids.length > 0, (el) => el.child(v_flex().id(`rail-${n.address}`).relative().ml(RAIL).pl(PAD + 2).mt(depth ? 4 : 8).gap(depth ? 4 : 8)
        .on_size_change(measure(`rail-${n.address}`))
        .when(railH != null && below != null, (el) => el.child(div().absolute().left(0).top(0).w(PAD + 2).h(Math.max(0, railH - below + lastMid + 1))
          .border_l(2).border_b(2).border_color(t.input).rounded_bl(ELBOW)))
        .children(kids.map((k, i) => this.branch(t, k, depth + 1, i === kids.length - 1)))));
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
    // Include the ×ed ones to count them and, when Show hidden is on, list them dimmed.
    const th = currentThread(threads(true));
    const allRows = agentTree(th, this.endedRows(th), true);
    const gone = new Set();
    const rows = allRows.filter((r) => {
      if (!this.showHidden) {
        if (r.hidden || (r.parent && gone.has(r.parent))) { gone.add(r.address); return false; }
      }
      return true;
    });
    const hiddenCount = allRows.filter((r) => r.hidden).length;
    const lead = th?.lead;
    const done = rows.filter((r) => r.ended).map((r) => r.address);
    return v_flex().size_full().min_h(0).bg(t.canvas)
      .child(v_flex().id("agents-list").flex_1().min_h(0).p(10).gap(8).overflow_y_scrollbar()
        .when(done.length > 1 || hiddenCount > 0, (el) => el.child(h_flex().flex_none().justify_end().gap(6)
          .when(hiddenCount > 0, (el) => el.child(h_flex().id("finished-hidden").h(22).px(8).gap(5).items_center().rounded(5).text_size(11.5).text_color(t.dim)
            .hover((s) => s.bg(t.hover).text_color(t.foreground))
            .tooltip(this.showHidden ? "Hide the finished ones again (they keep running)" : "Finished / hidden sub-agents: × hid them from the list, they keep running")
            .on_click((_e, cx) => { this.showHidden = !this.showHidden; cx.notify(); })
            .child(icon(this.showHidden ? "chevron-down" : "chevron-right", 11)).child(`Finished ${hiddenCount}`)))
          .when(done.length > 1, (el) => el.child(h_flex().id("clear-ended").h(22).px(8).gap(5).items_center().rounded(5).text_size(11.5).text_color(t.dim)
            .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Remove the ones that ended from the list")
            .on_click((_e, cx) => this.remove(done, cx)).child(icon("x", 11)).child(`Clear ended (${done.length})`)))))
        .when(!rows.length, (el) => el.child(v_flex().py(30).gap(8).items_center().text_color(t.dim)
          .child(icon("bot", 26)).child(div().text_size(13).child("No agents in this tab"))
          .child(div().text_size(12).text_center().child("Start one with New sub-agent, or an agent here can run hc run --bg."))))
        .children(this.tree(rows).map((n) => this.branch(t, { ...n, root: true }))))
      .child(h_flex().flex_none().p(10).border_t(1).border_color(t.border)
        .child(h_flex().id("delegate").flex_1().h(34).gap(8).items_center().justify_center().rounded(8).bg(t.raised).cursor_pointer()
          .text_size(13).font_medium().text_color(lead ? t.foreground : t.dim).hover((s) => s.bg(t.hover))
          .tooltip(lead ? `A new sub-agent of ${lead.address}, shown here` : "A new agent in this tab")
          .on_click(() => openOverlay({ mod: "threads-new", kind: "dialog", frame: "none", width: 560, props: { delegate: true } }))
          .child(icon("split", 14)).child("New sub-agent")));
  }
}
