// The thread details card: floats at the top right of the thread (a layout floating block).
// Where it runs (machine, folder, open in editor), its git (branch, ahead/behind, changed lines,
// the pull request when `gh` knows one) and its sub-agents, each listed with its state: a click
// peeks at it over the tab (Esc closes), no side panel needed. The folder, Changes and sub-agents
// rows open that side-panel tab, and close it again on a second click. Hidden while shared
// "threads.details" is false (header button, Ctrl+Shift+D).
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, theme, shared, setShared, exec, window, checking, nextCommand, layout } from "herdr";
import { threads, currentThread, agentTree, icon, programIcon, folderLabel, elapsed, ago, find, ICON } from "./model.js";
import { jumpTo } from "./actions.js";

const SUBS_SHOWN = 5;
const PR_EVERY = 5 * 60 * 1000; // the pull request, asked again at most this often for one tab

const W = 300;
const win = () => window()?.platform === "windows";

export default class Details extends View {
  init(_props, cx) {
    this.git = {}; // cwd -> { ahead, behind, add, del, files, pr }
    this.busy = new Set();
    this.last = {}; // cwd -> when looked
    this.pr = {}; // cwd -> { host: on GitHub, key, at, pr }: the last pull request asked
    this.seen = null; this.seenStatus = null; // thread id + folder (and + status), to look again when it changes
    if (checking()) return;
    // Ctrl+Shift+D (keys.json "layout:threads": threads-details.toggle).
    cx.spawn(async (cx) => {
      for (;;) {
        if ((await nextCommand()) === "toggle") setShared("threads.details", shared("threads.details") === false);
        cx.notify();
      }
    });
    // Again every 20 s, only while Herdr is the window in front (changes come from what you do there).
    cx.timer.every(20000, (cx) => { if (window()?.active && window()?.visible !== false && shared("threads.details") !== false) { const th = currentThread(); if (th?.cwd) this.look(th, cx, true); } });
  }

  /** Reads the tab's git (and pull request). Not forced: at most every 5 s, the last call coming
   *  through when that time is up. */
  look(th, cx, force) {
    const cwd = th.cwd, on = th.space.machine ?? null;
    if (!cwd || this.busy.has(cwd)) return;
    const wait = 5000 - (Date.now() - (this.last[cwd] ?? 0));
    if (!force && wait > 0) {
      if (!this.later) {
        this.later = true;
        cx.spawn(async (cx) => {
          await cx.sleep(wait);
          this.later = false;
          const now = currentThread();
          if (now?.cwd && shared("threads.details") !== false) this.look(now, cx, false);
        });
      }
      return;
    }
    this.busy.add(cwd);
    this.last[cwd] = Date.now();
    cx.spawn(async (cx) => {
      const info = { ahead: 0, behind: 0, add: 0, del: 0, files: 0, pr: null, repo: false };
      try {
        const [counts, num, untracked] = await Promise.all([
          exec("git", ["rev-list", "--left-right", "--count", "HEAD...@{upstream}"], { cwd, on }),
          exec("git", ["diff", "--numstat", "HEAD"], { cwd, on }),
          exec("git", ["ls-files", "--others", "--exclude-standard"], { cwd, on }),
        ]);
        info.repo = num.code === 0;
        if (counts.code === 0) [info.ahead, info.behind] = counts.stdout.trim().split(/\s+/).map(Number);
        for (const line of num.stdout.split("\n")) {
          const [a, d] = line.split("\t");
          if (a === undefined || d === undefined) continue;
          info.files++; info.add += Number(a) || 0; info.del += Number(d) || 0;
        }
        info.files += untracked.stdout.split("\n").filter(Boolean).length;
        // The pull request: GitHub only (gh), asked when the tab or its branch changes and at most
        // every 5 minutes otherwise; GitLab and others never run gh.
        const want = info.repo && th.branch && th.branch !== "main" && th.branch !== "master";
        const prKey = `${th.id}:${th.branch}`;
        const old = this.pr[cwd];
        if (want && old && old.key === prKey && Date.now() - old.at < PR_EVERY) info.pr = old.pr;
        else if (want) {
          if (old?.host === undefined || old.key !== prKey) {
            const url = await exec("git", ["remote", "get-url", "origin"], { cwd, on }).catch(() => null);
            this.pr[cwd] = { ...(old ?? {}), host: /github\.com[:/]/i.test(url?.stdout ?? "") };
          }
          let pr = null;
          if (this.pr[cwd].host) {
            const r = await exec("gh", ["pr", "view", "--json", "number,state,url,title"], { cwd, on, timeout: 8000 }).catch(() => null);
            if (r?.code === 0) { try { pr = JSON.parse(r.stdout); } catch {} }
          }
          this.pr[cwd] = { ...this.pr[cwd], key: prKey, at: Date.now(), pr };
          info.pr = pr;
        }
      } catch {}
      this.git[cwd] = info;
      this.busy.delete(cwd);
      cx.notify();
    });
  }

  row(t, id, name, label, opts = {}) {
    return h_flex().id(id).h(32).px(10).gap(10).items_center().rounded(7).text_size(13)
      .text_color(opts.dim ? t.muted : t.foreground).when(Boolean(opts.on), (el) => el.bg(t.raised))
      .when(Boolean(opts.click), (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click(opts.click))
      .when(Boolean(opts.tip), (el) => el.tooltip(opts.tip))
      .child(icon(name, 15, t.muted))
      .child(div().flex_1().min_w(0).truncate().child(label))
      .when(Boolean(opts.tail), (el) => el.child(opts.tail));
  }

  cornerButton(t, id, name, tip, action) {
    return div().id(id).size(24).flex().items_center().justify_center().rounded(5).text_color(t.dim)
      .hover((s) => s.bg(t.raised).text_color(t.foreground)).tooltip(tip)
      .on_click((_e, cx) => { cx.stop_propagation(); action(); }).child(icon(name, 14));
  }

  openEditor(th) {
    const on = th.space.machine ?? null;
    if (win() && !on) exec("cmd", ["/c", "code", th.cwd]);
    else exec("code", [th.cwd], { on });
  }

  /** Whether the side panel shows that tab now. */
  showing(child) {
    const panel = find(layout(), "panel"), body = find(layout(), "panel-body");
    return Boolean(panel && !panel.hidden && body?.active === child);
  }

  /** Opens that side-panel tab; when it already shows, closes the panel (a toggle, like the header's). */
  showPanel(child) {
    if (this.showing(child)) { setShared("threads.panel.hiddenByUser", true); run("layout.hide", { id: "panel" }); return; }
    if (shared("threads.panel.hiddenByUser")) setShared("threads.panel.hiddenByUser", false);
    run("layout.select", { stack: "panel-body", child });
    run("layout.show", { id: "panel" });
  }

  /** One sub-agent or terminal the tab's agents started: its state at a glance (the most urgent of
   *  it and the ones it started, so nothing that needs you hides a level down), how many it started,
   *  and a click peeks at it. */
  subRow(t, k, below = []) {
    const order = { blocked: 0, working: 1 };
    const urgent = [k, ...below].reduce((a, b) => ((order[b.status] ?? 2) < (order[a.status] ?? 2) ? b : a));
    const st = urgent.status;
    const word0 = (x) => (x.status === "working" ? "working" : x.status === "blocked" ? "needs you" : "idle");
    const tip = urgent === k ? "Peek at it (Esc closes)" : `${word0(k)[0].toUpperCase()}${word0(k).slice(1)}; ${urgent.name || "one it started"} ${word0(urgent)}. Peek at it (Esc closes)`;
    const color = st === "working" ? t.working : st === "blocked" ? t.blocked : t.dim;
    const word = st === "working" ? "Working" : st === "blocked" ? "Needs you" : k.agent ? "Idle" : "Running";
    const label = k.name || (k.agent ? k.program?.name : k.argv?.join(" ")) || k.address;
    return h_flex().id(`d-sub-${k.address}`).h(28).pl(34).pr(10).gap(8).items_center().rounded(7).cursor_pointer()
      .text_size(12.5).text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(tip).on_click(() => jumpTo(k.address))
      .child((k.agent ? programIcon(k.program, 13, t.muted) : null) ?? icon(k.agent ? "bot" : "terminal", 13, t.muted))
      .child(div().flex_1().min_w(0).truncate().child(label))
      .when(below.length > 0, (el) => el.child(h_flex().flex_none().h(18).px(5).gap(3).items_center().rounded(5).bg(t.raised)
        .text_size(11).text_color(t.muted).child(icon("bot", 11, t.muted)).child(String(below.length))))
      .child(h_flex().flex_none().gap(4).items_center().text_size(11.5).text_color(color)
        .when(st === "working", (el) => el.child(svg(ICON("spinner")).size(10).spin(900)))
        .when(st !== "working", (el) => el.child(div().size(6).rounded(3).bg(color)))
        .child(word));
  }

  render(cx) {
    const t = theme();
    if (shared("threads.details") === false) return div();
    const th = currentThread(threads());
    if (!th) return div();
    // Another tab or folder: read it now. Only its agents' status changed: within the 5 s limit.
    const key = `${th.id}:${th.cwd}`, status = `${key}:${th.status}`;
    if (key !== this.seen) { this.seen = key; this.seenStatus = status; this.look(th, cx, true); }
    else if (status !== this.seenStatus) { this.seenStatus = status; this.look(th, cx, false); }
    const g = th.cwd ? this.git[th.cwd] : null;
    const subs = th.subs.filter((k) => k.agent);
    const working = subs.filter((k) => k.status === "working").length;
    // Listed: only what the tab's own agents started; what those started is a count on their row
    // (the whole tree is the Agents tab's). Families that need you first, then working, then the rest.
    const own = new Set(th.agents.map((a) => a.address));
    const fams = [];
    let top = -1; // the depth of the last of the tab's own agents passed in the tree's order
    for (const n of agentTree(th)) {
      if (own.has(n.address)) { top = n.depth; continue; }
      if (n.depth <= top + 1 || !fams.length) fams.push({ k: n, below: [] });
      else fams[fams.length - 1].below.push(n);
    }
    const order = { blocked: 0, working: 1 };
    const rank = (f) => Math.min(...[f.k, ...f.below].map((x) => order[x.status] ?? 2));
    const kids = fams.sort((a, b) => rank(a) - rank(b));
    const first = kids.filter((f) => f.k.agent).length;
    const deeper = subs.length - first;
    const terms = th.subs.length - subs.length;
    const count = [first ? `${first} sub-agent${first > 1 ? "s" : ""}${deeper ? ` · +${deeper}` : ""}` : "", terms ? `${terms} terminal${terms > 1 ? "s" : ""}` : ""].filter(Boolean).join(" · ");
    const sep = () => div().h(1).mx(10).my(4).bg(t.border);
    const stat = h_flex().gap(6).text_size(12.5).flex_none()
      .when((g?.add ?? 0) > 0, (el) => el.child(div().text_color(t.ansi2).child(`+${g.add}`)))
      .when((g?.del ?? 0) > 0, (el) => el.child(div().text_color(t.ansi1).child(`−${g.del}`)))
      .when(Boolean(g) && !g.add && !g.del, (el) => el.child(div().text_color(t.dim).child(g.files ? `${g.files} new` : "clean")));
    return v_flex().w(W).py(5).px(5).gap(0)
      // Top right: Open in VS Code, then × closes the card (the header's button brings it back).
      .child(this.row(t, "d-machine", "monitor", th.space.machine ?? "This computer", {
        tail: h_flex().flex_none().gap(2).items_center()
          .when(Boolean(th.cwd), (el) => el.child(this.cornerButton(t, "d-editor", "vscode", "Open in VS Code", () => this.openEditor(th))))
          .child(this.cornerButton(t, "d-close", "x", "Close", () => setShared("threads.details", false))),
      }))
      .child(this.row(t, "d-folder", "folder", folderLabel(th.cwd) || "—", { dim: true, on: this.showing("files"), tip: this.showing("files") ? "Hide files" : "Show files", click: () => this.showPanel("files") }))
      .child(sep())
      .when(Boolean(th.branch), (el) => el.child(this.row(t, "d-branch", "git-branch", th.branch, {
        tail: h_flex().gap(5).text_size(12).flex_none()
          .when((g?.ahead ?? 0) > 0, (el) => el.child(div().text_color(t.ansi2).child(`↑${g.ahead}`)))
          .when((g?.behind ?? 0) > 0, (el) => el.child(div().text_color(t.ansi1).child(`↓${g.behind}`))),
      })))
      .when(Boolean(g?.repo), (el) => el.child(this.row(t, "d-changes", "git-compare", g.files ? `Changes · ${g.files} file${g.files > 1 ? "s" : ""}` : "Changes", { tail: stat, on: this.showing("changes"), click: () => this.showPanel("changes") })))
      .when(Boolean(g?.pr), (el) => el.child(this.row(t, "d-pr", "git-pull-request", `#${g.pr.number} ${g.pr.title ?? ""}`, {
        tip: g.pr.url, tail: div().text_size(12).text_color(g.pr.state === "OPEN" ? t.ansi2 : t.dim).child((g.pr.state ?? "").toLowerCase()),
        click: () => (win() ? exec("cmd", ["/c", "start", "", g.pr.url]) : exec(window()?.platform === "macos" ? "open" : "xdg-open", [g.pr.url])),
      })))
      .when(Boolean(th.branch) || Boolean(g?.repo), (el) => el.child(sep()))
      .child(this.row(t, "d-agents", "bot", count || "No sub-agents", {
        dim: !count, on: this.showing("agents"), tip: this.showing("agents") ? "Hide the Agents tab" : "All of them in the Agents tab", click: () => this.showPanel("agents"),
        tail: working ? h_flex().gap(4).items_center().text_size(12).text_color(t.working).child(svg(ICON("spinner")).size(11).spin(900)).child(`${working} working`) : null,
      }))
      .children(kids.slice(0, SUBS_SHOWN).map((f) => this.subRow(t, f.k, f.below)))
      .when(kids.length > SUBS_SHOWN, (el) => el.child(h_flex().id("d-more").h(24).pl(34).items_center().rounded(7).cursor_pointer()
        .text_size(12).text_color(t.dim).hover((s) => s.text_color(t.foreground)).on_click(() => this.showPanel("agents"))
        .child(`${kids.length - SUBS_SHOWN} more in the Agents tab`)))
      .child(this.row(t, "d-time", "clock", th.status === "working" ? `Working for ${elapsed(th.working_since)}` : th.changed_at ? `Last change ${ago(th.changed_at)}${ago(th.changed_at) === "now" ? "" : " ago"}` : "Quiet", { dim: true }));
  }
}
