// The thread details card: floats at the top right of the thread (a layout floating block).
// Where it runs (machine, folder, open in editor), its git (branch, ahead/behind, changed lines,
// the pull request when `gh` knows one) and its people (sub-agents, panes). Rows click through to
// the side panel. Hidden while shared "threads.details" is false (header button, Ctrl+Shift+D).
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, theme, shared, setShared, exec, window, checking, nextCommand } from "herdr";
import { threads, currentThread, icon, folderLabel, elapsed, ago, ICON } from "./model.js";

const W = 300;
const win = () => window()?.platform === "windows";

export default class Details extends View {
  init(_props, cx) {
    this.git = {}; // cwd -> { ahead, behind, add, del, files, pr }
    this.busy = new Set();
    this.last = {}; // cwd -> when looked
    this.seen = null; // thread id + status, to look again when it changes
    if (checking()) return;
    // Ctrl+Shift+D (keys.json "layout:threads": threads-details.toggle).
    cx.spawn(async (cx) => {
      for (;;) {
        if ((await nextCommand()) === "toggle") setShared("threads.details", shared("threads.details") === false);
        cx.notify();
      }
    });
    cx.timer.every(20000, (cx) => { if (window()?.visible !== false && shared("threads.details") !== false) { const th = currentThread(); if (th?.cwd) this.look(th, cx, true); } });
  }

  look(th, cx, force) {
    const cwd = th.cwd, on = th.space.machine ?? null;
    if (!cwd || this.busy.has(cwd)) return;
    if (!force && Date.now() - (this.last[cwd] ?? 0) < 5000) return;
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
        if (info.repo && th.branch && th.branch !== "main" && th.branch !== "master") {
          const pr = await exec("gh", ["pr", "view", "--json", "number,state,url,title"], { cwd, on, timeout: 8000 }).catch(() => null);
          if (pr?.code === 0) { try { info.pr = JSON.parse(pr.stdout); } catch {} }
        }
      } catch {}
      this.git[cwd] = info;
      this.busy.delete(cwd);
      cx.notify();
    });
  }

  row(t, id, name, label, opts = {}) {
    return h_flex().id(id).h(32).px(10).gap(10).items_center().rounded(7).text_size(13)
      .text_color(opts.dim ? t.muted : t.foreground)
      .when(Boolean(opts.click), (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click(opts.click))
      .when(Boolean(opts.tip), (el) => el.tooltip(opts.tip))
      .child(icon(name, 15, t.muted))
      .child(div().flex_1().min_w(0).truncate().child(label))
      .when(Boolean(opts.tail), (el) => el.child(opts.tail));
  }

  openEditor(th) {
    const on = th.space.machine ?? null;
    if (win() && !on) exec("cmd", ["/c", "code", th.cwd]);
    else exec("code", [th.cwd], { on });
  }

  showPanel(child) {
    run("layout.select", { stack: "panel-body", child });
    run("layout.show", { id: "panel" });
  }

  render(cx) {
    const t = theme();
    if (shared("threads.details") === false) return div();
    const th = currentThread(threads());
    if (!th) return div();
    const key = `${th.id}:${th.status}:${th.cwd}`;
    if (key !== this.seen) { this.seen = key; this.look(th, cx, true); }
    const g = th.cwd ? this.git[th.cwd] : null;
    const subs = th.subs.filter((k) => k.agent);
    const working = subs.filter((k) => k.status === "working").length;
    const sep = () => div().h(1).mx(10).my(4).bg(t.border);
    const stat = h_flex().gap(6).text_size(12.5).flex_none()
      .when((g?.add ?? 0) > 0, (el) => el.child(div().text_color(t.done).child(`+${g.add}`)))
      .when((g?.del ?? 0) > 0, (el) => el.child(div().text_color(t.ansi1).child(`−${g.del}`)))
      .when(Boolean(g) && !g.add && !g.del, (el) => el.child(div().text_color(t.dim).child(g.files ? `${g.files} new` : "clean")));
    return v_flex().w(W).py(5).px(5).gap(0)
      .child(this.row(t, "d-machine", "monitor", th.space.machine ?? "This computer", {
        tail: div().id("d-editor").size(24).flex().items_center().justify_center().rounded(5).text_color(t.dim)
          .hover((s) => s.bg(t.raised).text_color(t.foreground)).tooltip("Open in VS Code")
          .on_click((_e, cx) => { cx.stop_propagation(); this.openEditor(th); }).child(icon("vscode", 14)),
      }))
      .child(this.row(t, "d-folder", "files", folderLabel(th.cwd) || "—", { dim: true, tip: "Show files", click: () => this.showPanel("files") }))
      .child(sep())
      .when(Boolean(th.branch), (el) => el.child(this.row(t, "d-branch", "git-branch", th.branch, {
        tail: h_flex().gap(5).text_size(12).flex_none()
          .when((g?.ahead ?? 0) > 0, (el) => el.child(div().text_color(t.done).child(`↑${g.ahead}`)))
          .when((g?.behind ?? 0) > 0, (el) => el.child(div().text_color(t.ansi1).child(`↓${g.behind}`))),
      })))
      .when(Boolean(g?.repo), (el) => el.child(this.row(t, "d-changes", "git-compare", g.files ? `Changes · ${g.files} file${g.files > 1 ? "s" : ""}` : "Changes", { tail: stat, click: () => this.showPanel("changes") })))
      .when(Boolean(g?.pr), (el) => el.child(this.row(t, "d-pr", "git-pull-request", `#${g.pr.number} ${g.pr.title ?? ""}`, {
        tip: g.pr.url, tail: div().text_size(12).text_color(g.pr.state === "OPEN" ? t.done : t.dim).child((g.pr.state ?? "").toLowerCase()),
        click: () => (win() ? exec("cmd", ["/c", "start", "", g.pr.url]) : exec(window()?.platform === "macos" ? "open" : "xdg-open", [g.pr.url])),
      })))
      .when(Boolean(th.branch) || Boolean(g?.repo), (el) => el.child(sep()))
      .child(this.row(t, "d-agents", "bot", subs.length ? `${subs.length} sub-agent${subs.length > 1 ? "s" : ""}` : "No sub-agents", {
        dim: !subs.length, click: () => this.showPanel("agents"),
        tail: working ? h_flex().gap(4).items_center().text_size(12).text_color(t.working).child(svg(ICON("spinner")).size(11).spin(900)).child(`${working} working`) : null,
      }))
      .child(this.row(t, "d-time", "clock", th.status === "working" ? `Working for ${elapsed(th.working_since)}` : th.changed_at ? `Last change ${ago(th.changed_at)}${ago(th.changed_at) === "now" ? "" : " ago"}` : "Quiet", { dim: true }))
      .child(h_flex().id("d-hide").h(22).mt(2).px(10).items_center().justify_end().text_size(11.5).text_color(t.dim).cursor_pointer()
        .hover((s) => s.text_color(t.foreground)).on_click(() => setShared("threads.details", false)).child("Hide"));
  }
}
