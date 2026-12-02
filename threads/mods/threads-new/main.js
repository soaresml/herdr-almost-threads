// New thread / Delegate: one dialog for starting agent work.
// New thread: a new tab in the chosen project space running the agent with the task as its first
// message (optionally in a new git worktree, through Herdr's worktree dialog).
// Delegate: a sub-agent of the shown thread's lead agent (`hc run --bg --keep --parent`), shown live
// in the side panel; Herdr types a note into the lead when it finishes unless that is turned off.
// Claude Code can start in Code Mode (`--settings` with CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1).
// props: { delegate?: boolean, space?: id }. Ctrl+Enter starts; Shift+Ctrl+Enter keeps you here.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextareaState, Textarea } from "gpui-base";
import { run, theme, props, closeOverlay, openOverlay, spaces, knownAgents, hc, notify, checking, shared, setShared } from "herdr";
import { threads, currentThread, icon, programIcon, badge, watch } from "./model.js";

const CODE_MODE = '{"env":{"CLAUDE_CODE_EXPERIMENTAL_CODE_MODE":"1"}}';
const isClaude = (a) => a?.key === "claude" || /claude/i.test(a?.run?.[0] ?? "");
// hc names: 1-32 of a-z 0-9 - _
const slug = (s) => (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24).replace(/-+$/, "");
// Split an arguments field like a shell would, keeping quoted parts together.
const words = (s) => [...(s ?? "").matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);

export default class NewThread extends View {
  init(_props, cx) {
    const p = props() ?? {};
    const th = currentThread();
    this.mode = p.delegate && th?.lead ? "delegate" : "thread";
    this.space = p.space ?? spaces().find((s) => s.active)?.id ?? spaces()[0]?.id;
    this.agents = null;
    const last = shared("threads.new.last") ?? {};
    this.agent = last.agent ?? "claude";
    this.extra = new Set(); // more agents (Shift+click): the same first message, one thread each
    this.codeMode = Boolean(last.codeMode);
    this.notifyLead = last.notifyLead !== false;
    this.worktree = false;
    this.error = null;
    this.task = TextareaState.new({ placeholder: "What should it do?  (Ctrl+Enter to start)", rows: 5 });
    this.task.set_soft_wrap(true);
    this.args = InputState.new({ value: last.args ?? "", placeholder: "Extra arguments, e.g. --model opus" });
    this.branch = InputState.new({ value: "", placeholder: "Branch name for the worktree" });
    this.name = InputState.new({ value: "", placeholder: "Name (optional): a-z 0-9 -" });
    this.task.focus();
    cx.timer.after(200, () => this.task?.focus());
    if (checking()) return;
    const on = spaces().find((s) => s.id === this.space)?.machine ?? null;
    cx.spawn(async (cx) => {
      try { this.agents = (await knownAgents({ on })).filter((a) => a.installed); } catch { this.agents = []; }
      if (this.agents.length && !this.agents.some((a) => a.key === this.agent)) this.agent = this.agents[0].key;
      cx.notify();
    });
  }

  close() {
    for (const s of [this.task, this.args, this.branch, this.name]) s?.release();
    closeOverlay(props()?.overlay);
  }

  argv(key = this.agent) {
    const a = (this.agents ?? []).find((x) => x.key === key);
    if (!a) return null;
    return [...a.run, ...(isClaude(a) && this.codeMode ? ["--settings", CODE_MODE] : []), ...words(this.args.value())];
  }

  start(stay, cx) {
    const task = this.task.value().trim();
    const argv = this.argv();
    if (!argv) { this.error = "Pick an agent."; cx.notify(); return; }
    setShared("threads.new.last", { agent: this.agent, codeMode: this.codeMode, notifyLead: this.notifyLead, args: this.args.value() });
    const space = spaces().find((s) => s.id === this.space);
    if (this.mode === "delegate") return this.delegate(task, argv, cx);
    if (this.worktree) {
      const branch = this.branch.value().trim();
      if (!branch) { this.error = "Name the worktree's branch."; cx.notify(); return; }
      // The worktree dialog makes the checkout, then a space there running argv (the task as its prompt).
      const folder = threads().find((x) => x.space.id === space?.id)?.cwd ?? space?.folder;
      this.close();
      openOverlay({ mod: "worktree", kind: "dialog", width: 460, height: 280,
        props: { space: space?.id, folder, action: "new", branch, argv: task ? [...argv, task] : argv } });
      return;
    }
    // The first agent's thread is shown (unless kept in the background); the others start beside it.
    const keys = [this.agent, ...[...this.extra].filter((k) => k !== this.agent)];
    keys.forEach((key, i) => run("tab.new", { space: space?.id, argv: this.argv(key), ...(task ? { task } : {}), focus: !stay && i === 0 }));
    this.close();
  }

  delegate(task, argv, cx) {
    const th = currentThread();
    const lead = th?.lead;
    if (!lead) { this.error = "This thread has no agent to delegate from."; cx.notify(); return; }
    if (!task) { this.error = "Write the task for the sub-agent."; cx.notify(); return; }
    const name = slug(this.name.value()) || `${slug(this.agent) || "agent"}-${slug(task.split(/\s+/).slice(0, 3).join(" ")) || Date.now().toString(36).slice(-4)}`.slice(0, 32);
    const on = th.space.machine;
    const args = ["run", "--bg", "--keep", "--json", "--parent", lead.address, "--name", name.replace(/-+$/, ""),
      ...(th.cwd ? ["--cwd", th.cwd] : []), ...(on ? ["--on", on] : []), ...(this.notifyLead ? [] : ["--no-notify"]), "--", ...argv, task];
    this.busy = true; cx.notify();
    cx.spawn(async (cx) => {
      const r = await hc(args).catch((e) => ({ code: 1, stderr: String(e) }));
      this.busy = false;
      if (r.code !== 0) {
        let msg = r.stderr || r.stdout;
        try { msg = JSON.parse(r.stdout || r.stderr).error?.message ?? msg; } catch {}
        this.error = (msg || "Couldn't start it.").trim().split("\n")[0];
        cx.notify();
        return;
      }
      let address = null;
      try { address = JSON.parse(r.stdout).address ?? JSON.parse(r.stdout).terminal; } catch {}
      address ??= (r.stdout.match(/\b(?:[\w-]+\/)?t[0-9a-z]+\b/) ?? [])[0];
      this.close();
      if (address) watch(address);
      notify({ title: "Delegated", body: `${name} is working under ${lead.address}`, level: "success", timeout: 3000 });
    });
  }

  chip(t, id, on, child, action) {
    return h_flex().id(id).flex_none().h(30).px(10).gap(7).items_center().rounded(7).border_1().cursor_pointer()
      .border_color(on ? t.accent : t.border).bg(on ? t.accent + "1c" : t.surface).text_size(13).text_color(on ? t.foreground : t.muted)
      .hover((s) => s.border_color(on ? t.accent : t.input).text_color(t.foreground)).on_click(action).child(child);
  }

  toggle(t, id, on, label, tip, action) {
    return h_flex().id(id).flex_none().gap(8).items_center().cursor_pointer().text_size(12.5).text_color(on ? t.foreground : t.muted).tooltip(tip)
      .hover((s) => s.text_color(t.foreground)).on_click(action)
      .child(div().w(28).h(16).rounded(8).p(2).flex().bg(on ? t.accent : t.input).when(on, (el) => el.justify_end())
        .child(div().size(12).rounded(6).bg("#ffffff")))
      .child(label);
  }

  label(t, text) { return div().text_size(11.5).font_medium().text_color(t.dim).child(text); }

  render() {
    const t = theme();
    const th = currentThread(threads());
    const delegate = this.mode === "delegate";
    const agent = (this.agents ?? []).find((a) => a.key === this.agent);
    const field = (child) => h_flex().h(34).px(10).items_center().rounded(7).border_1().border_color(t.border).bg(t.surface).child(child);
    return v_flex().id("new-root").size_full().rounded(12).border_1().border_color(t.input).bg(t.popover).overflow_hidden()
      .on_key_down((e, cx) => {
        if (e.key === "escape") this.close();
        else if (e.key === "enter" && (e.modifiers?.control || e.modifiers?.platform)) this.start(Boolean(e.modifiers?.shift), cx);
      })
      .child(h_flex().h(48).px(16).gap(4).items_center().border_b(1).border_color(t.border)
        .child(this.chip(t, "m-thread", !delegate, h_flex().gap(6).items_center().child(icon("square-pen", 13)).child("New thread"), (_e, cx) => { this.mode = "thread"; this.error = null; cx.notify(); }))
        .child(this.chip(t, "m-delegate", delegate, h_flex().gap(6).items_center().child(icon("split", 13)).child("Delegate"), (_e, cx) => { this.mode = "delegate"; this.error = null; cx.notify(); })
          .when(!th?.lead, (el) => el.opacity(0.5)))
        .child(div().flex_1())
        .child(div().id("x").size(26).flex().items_center().justify_center().rounded(6).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click(() => this.close()).child(icon("x", 14))))
      .child(v_flex().flex_1().min_h(0).px(16).py(12).gap(10)
        .when(!delegate, (el) => el.child(this.label(t, "PROJECT")).child(h_flex().gap(6).flex_wrap()
          .children(spaces().slice(0, 8).map((s) => this.chip(t, `sp-${s.id}`, s.id === this.space, h_flex().gap(7).items_center().child(badge(s, 15)).child(div().max_w(120).truncate().child(s.name)),
            (_e, cx) => { this.space = s.id; cx.notify(); })))))
        .when(delegate, (el) => el.child(this.label(t, "UNDER")).child(h_flex().gap(8).items_center().text_size(13).text_color(t.muted)
          .child(programIcon(th?.lead?.program, 15, t.muted) ?? div())
          .child(div().text_color(t.foreground).child(th?.title ?? "—")).child(div().text_color(t.dim).child(th?.lead?.address ?? ""))))
        .child(this.label(t, "AGENT"))
        .child(h_flex().gap(6).flex_wrap()
          .when(this.agents === null, (el) => el.child(div().text_size(12.5).text_color(t.dim).child("Looking for agents…")))
          .when(this.agents?.length === 0, (el) => el.child(div().text_size(12.5).text_color(t.dim).child("No agents found on this machine.")))
          .children((this.agents ?? []).slice(0, 8).map((a) => this.chip(t, `ag-${a.key}`, a.key === this.agent,
            h_flex().gap(7).items_center().child(programIcon(a, 15, t.muted) ?? div()).child(a.name),
            (e, cx) => {
              if (e?.modifiers?.shift && !delegate && a.key !== this.agent) { this.extra.has(a.key) ? this.extra.delete(a.key) : this.extra.add(a.key); }
              else { this.agent = a.key; this.extra.clear(); }
              cx.notify();
            }).when(this.extra.has(a.key) && !delegate, (el) => el.border_color(t.accent).bg(t.accent + "1c").text_color(t.foreground))))
          .when(!delegate && (this.agents?.length ?? 0) > 1, (el) => el.child(div().text_size(11.5).text_color(t.dim).child(this.extra.size ? `${this.extra.size + 1} threads, same message` : "Shift+click: several at once"))))
        .child(this.label(t, delegate ? "TASK" : "FIRST MESSAGE"))
        .child(div().h(116).rounded(7).border_1().border_color(t.border).bg(t.surface).px(10).py(8)
          .child(Textarea.new(this.task).size_full().text_size(13.5).text_color(t.foreground)))
        .child(field(Input.new(this.args).flex_1().h(32).text_size(13).text_color(t.foreground)))
        .when(delegate, (el) => el.child(field(Input.new(this.name).flex_1().h(32).text_size(13).text_color(t.foreground))))
        .when(!delegate && this.worktree, (el) => el.child(field(Input.new(this.branch).flex_1().h(32).text_size(13).text_color(t.foreground)))))
      .child(h_flex().h(56).px(16).gap(16).items_center().border_t(1).border_color(t.border)
        .when(isClaude(agent), (el) => el.child(this.toggle(t, "codemode", this.codeMode, h_flex().gap(5).items_center().child(icon("zap", 12)).child("Code Mode"),
          "Claude writes JavaScript that calls several tools at once (experimental). Not for computer use or Chrome.", (_e, cx) => { this.codeMode = !this.codeMode; cx.notify(); })))
        .when(delegate, (el) => el.child(this.toggle(t, "notify", this.notifyLead, "Tell the lead when done", "Herdr types a note into the lead agent when this finishes", (_e, cx) => { this.notifyLead = !this.notifyLead; cx.notify(); })))
        .when(!delegate, (el) => el.child(this.toggle(t, "wt", this.worktree, "New worktree", "Its own branch and checkout (Herdr's worktree dialog)", (_e, cx) => { this.worktree = !this.worktree; cx.notify(); })))
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.blocked).child(this.error ?? ""))
        .child(h_flex().id("go").flex_none().h(32).px(14).gap(7).items_center().rounded(8).bg(t.solid ?? t.foreground).cursor_pointer()
          .text_size(13).font_semibold().text_color(t.solid_foreground ?? t.background).hover((s) => s.opacity(0.9))
          .tooltip(delegate ? "Ctrl+Enter" : "Ctrl+Enter · Shift+Ctrl+Enter starts it in the background")
          .on_click((_e, cx) => this.start(false, cx))
          .child(this.busy ? "Starting…" : delegate ? "Delegate" : "Start").child(icon("arrow-up", 14))));
  }
}
