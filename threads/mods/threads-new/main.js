// New tab / New sub-agent: one dialog for starting work (on screen in Herdr's words; the code
// still says thread for a tab and lead for its main agent).
// New tab: a new tab in the chosen space running the agent (optionally in a new git worktree,
// through Herdr's worktree dialog). No first message here: you type it into the agent itself,
// with its own input (commands, @ files, pasted images), once it is shown.
// New sub-agent: one under the shown tab's main agent (`hc run --bg --keep --parent`), shown live
// in the side panel; Herdr types a note into the main agent when it finishes unless turned off.
// Terminal, first under RUN: a shell, as a new tab or under the main agent (shown in the panel at
// once). Nothing to fill in: you type into the terminal itself, where you see what happens.
// New tab picks one of the spaces (listed under their machine's name when there are several);
// it never makes a space.
// New space (props.add: the sidebar's new-space button, a machine's +, or New space at the end of
// a machine's spaces in New tab) always makes a new space, even in a folder another space already
// works in: two spaces may share a folder. It is on one machine (props.machine, "" for this
// computer, else the shown space's; picked from a dropdown in its title row when there are several), and the
// folders it searches and lists, the agents it offers, are that machine's only.
// Claude Code can start in Code Mode (`--settings` with CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1).
// props: { delegate?: boolean, space?: id, add?: boolean, machine?: string (New space's machine;
// for New tab, the machine whose space to start with) }. Ctrl+Enter starts;
// Shift+Ctrl+Enter keeps you here.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { run, theme, props, closeOverlay, openOverlay, spaces, terminals, knownAgents, hc, notify, checking, shared, setShared, home, readTextFile } from "herdr";
import { threads, currentThread, icon, programIcon, badge, watch, iconsFrom, machineOf, machineList, machineName } from "./model.js";
import { isWindows, peekSoon, peek, inThreads } from "./actions.js";
import { norm, here, place, listDirs, folderIndex, searchFolders } from "./folders.js";

// The space and folder lists' height: they scroll inside it.
const LIST_H = 366;

// Its own copy of the icons: it is also shared on its own, for any layout (see RECIPE).
iconsFrom("threads-new");

// Claude's extra settings as a file beside this mod, not inline JSON: a new tab starts its program
// inside the shell, and Windows PowerShell drops the quotes inside JSON it hands to a program
// ("Invalid JSON provided to --settings"). A path has none to lose. One file per combination
// (--settings is given once): code-mode.json, fullscreen.json, code-mode-fullscreen.json.
const settingsFile = (name) => {
  const p = `${norm(home())}/.config/herdr-app/mods/threads-new/${name}.json`;
  return isWindows() ? p.replace(/\//g, "\\") : p;
};
// Keeping Claude Code fullscreen. Claude writes a boot record when it starts fullscreen and clears it
// once it has been up 10 s or exits; Herdr ends a terminal by killing it, so a tab or space closed
// within 10 s of starting leaves the record, the next launch counts a failed start and falls back to
// the classic screen, and two such turn fullscreen off for that Claude version. Started with
// CLAUDE_CODE_NO_FLICKER=1, Claude renders fullscreen and keeps no such record (Anthropic's fullscreen
// docs). Only for people whose Claude setting already says "tui": "fullscreen", on this computer.
async function wantsFullscreen() {
  const text = await readTextFile(`${norm(home())}/.claude/settings.json`).catch(() => null);
  return /"tui"\s*:\s*"fullscreen"/.test(text ?? "");
}
// The Terminal choice before the agents: a plain shell.
const TERMINAL = "terminal";
// Folders where code usually lives, under home: their subfolders are suggested under Add space.
const CODE_ROOTS = ["Code", "code", "src", "dev", "Projects", "projects", "repos", "Repos", "GitHub", "git",
  "Desktop/Code", "Desktop/code", "Desktop/Projects", "Documents/Code", "Documents/GitHub", "source/repos"];
const isClaude = (a) => a?.key === "claude" || /claude/i.test(a?.run?.[0] ?? "");
// hc names: 1-32 of a-z 0-9 - _
const slug = (s) => (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24).replace(/-+$/, "");
// Split an arguments field like a shell would, keeping quoted parts together.
const words = (s) => [...(s ?? "").matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);
// tab.new / space.new: no argv is the machine's default shell.
const launch = (a) => (a.length ? { argv: a } : {});

export default class NewThread extends View {
  init(_props, cx) {
    const p = props() ?? {};
    const th = currentThread();
    this.mode = p.delegate && th?.lead ? "delegate" : p.add ? "space" : "thread";
    this.space = p.space ?? spaces().find((s) => s.active)?.id ?? spaces()[0]?.id;
    // Opened from a space (its + in the tab strip or the sidebar, its menu): that space, no chips.
    this.fixedSpace = Boolean(p.space) && spaces().some((s) => s.id === p.space);
    // New space's machine: props.machine ("" this computer), else the shown space's.
    this.machine = typeof p.machine === "string" ? p.machine || null : machineOf(spaces().find((s) => s.active));
    this.machinePicking = false;
    // New tab with props.machine (the sidebar shows that machine): a space there, the shown one if
    // it is, else the one whose tab changed last.
    if (this.mode === "thread" && !this.fixedSpace && typeof p.machine === "string" && machineOf(spaces().find((s) => s.id === this.space)) !== this.machine) {
      const recent = threads().filter((x) => machineOf(x.space) === this.machine).sort((a, b) => (b.changed_at ?? 0) - (a.changed_at ?? 0))[0];
      this.space = recent?.space.id ?? spaces().find((s) => machineOf(s) === this.machine)?.id ?? this.space;
    }
    // New tab's space list (picking), searched by name.
    this.picking = false;
    this.spaceQuery = InputState.new({ value: "", placeholder: "Search spaces" });
    this.spaceQuery.on("change", (_e, cx) => cx.notify());
    this.spaceQuery.on("submit", (_e, cx) => { const s = this.spaceRows()[0]; if (s) this.pickSpace(s.id, cx); });
    this.agents = null;
    const last = shared("threads.new.last") ?? {};
    // Terminal first: a Herdr tab is a terminal before it is an agent. The last choice is kept.
    this.agent = last.agent ?? TERMINAL;
    this.extra = new Set(); // more agents (Shift+click): one tab each
    this.codeMode = Boolean(last.codeMode);
    this.fullscreen = false; // see wantsFullscreen()
    this.notifyLead = last.notifyLead !== false;
    this.worktree = false;
    this.error = null;
    this.args = InputState.new({ value: last.args ?? "", placeholder: "Extra arguments, e.g. --model opus" });
    this.branch = InputState.new({ value: "", placeholder: "Branch name for the worktree" });
    this.name = InputState.new({ value: "", placeholder: "Name (optional): a-z 0-9 -" });
    // New space: the folder search, and the folder chosen.
    this.folder = InputState.new({ value: "", placeholder: "Search folders, or paste a path" });
    this.folder.on("change", (_e, cx) => this.folderChanged(cx));
    this.folder.on("submit", (_e, cx) => { const f = this.folderRows()[this.folderAt]; if (f) this.choose(f.path, cx); });
    this.newFolder = null; this.found = []; this.folderAt = 0; this.near = null;
    this.focusInput();
    cx.timer.after(200, () => this.focusInput());
    if (checking()) return;
    if (this.mode === "space") this.addProject(cx);
    cx.spawn(async () => { this.fullscreen = await wantsFullscreen(); });
    this.loadAgents(cx);
  }

  /** The machine this starts on: the new space's, else the chosen space's (the main agent's for a
   *  sub-agent). Everything asked of a machine (agents, folders, the start) goes there. */
  on() {
    if (this.mode === "space") return this.machine;
    return machineOf(this.mode === "delegate" ? currentThread()?.space : spaces().find((s) => s.id === this.space));
  }

  /** The agents installed on on(), asked again when that machine changes. */
  loadAgents(cx) {
    const on = this.on(), key = on ?? "";
    if (this.agentsOn === key) return;
    this.agentsOn = key; this.agents = null;
    cx.spawn(async (cx) => {
      let list;
      try { list = (await knownAgents({ on })).filter((a) => a.installed); } catch { list = []; }
      if (this.agentsOn !== key) return;
      this.agents = list;
      // Remembered for the placeholders next time: as many, as wide, as the agents found now.
      localStorage.setItem("agentNames", JSON.stringify(list.slice(0, 8).map((a) => a.name)));
      if (this.agent !== TERMINAL && list.length && !list.some((a) => a.key === this.agent)) this.agent = list[0].key;
      for (const k of [...this.extra]) if (!list.some((a) => a.key === k)) this.extra.delete(k);
      cx.notify();
    });
  }

  close() {
    for (const s of [this.args, this.branch, this.name, this.folder, this.spaceQuery]) s?.release();
    closeOverlay(props()?.overlay);
  }

  terminal() { return this.agent === TERMINAL; }
  focusInput() { (this.mode === "delegate" ? this.name : null)?.focus(); }

  argv(key = this.agent) {
    // The terminal: no argv, the machine's default shell.
    if (key === TERMINAL) return [];
    const a = (this.agents ?? []).find((x) => x.key === key);
    if (!a) return null;
    return [...a.run, ...(isClaude(a) ? this.claudeSettings() : []), ...words(this.args.value())];
  }

  /** Claude's --settings: Code Mode when it's on, and fullscreen kept on this computer (see
   *  wantsFullscreen). A remote machine can't read a file here, so it gets Code Mode only. */
  claudeSettings() {
    const keep = this.fullscreen && !this.on();
    const name = this.codeMode ? (keep ? "code-mode-fullscreen" : "code-mode") : keep ? "fullscreen" : null;
    return name ? ["--settings", settingsFile(name)] : [];
  }

  start(stay, cx) {
    const argv = this.argv();
    if (!argv) { this.error = "Pick an agent."; cx.notify(); return; }
    setShared("threads.new.last", { agent: this.agent, codeMode: this.codeMode, notifyLead: this.notifyLead, args: this.args.value() });
    if (this.mode === "delegate") return this.delegate(argv, cx);
    if (this.mode === "space") return this.startSpace(argv, cx);
    const space = spaces().find((s) => s.id === this.space);
    // Where the project's threads work (else its folder): tab.new would take the focused terminal's.
    const folder = threads().find((x) => x.space.id === space?.id)?.cwd ?? space?.folder ?? undefined;
    if (this.worktree) {
      const branch = this.branch.value().trim();
      if (!branch) { this.error = "Name the worktree's branch."; cx.notify(); return; }
      // The worktree dialog makes the checkout, then a space there running argv.
      this.close();
      openOverlay({ mod: "worktree", kind: "dialog", width: 460, height: 280,
        props: { space: space?.id, folder, action: "new", branch, ...launch(argv) } });
      return;
    }
    // The first agent's thread is shown (unless kept in the background); the others start beside it.
    const keys = [this.agent, ...[...this.extra].filter((k) => k !== this.agent)];
    keys.forEach((key, i) => run("tab.new", { space: space?.id, ...(folder ? { folder } : {}), ...launch(this.argv(key)), focus: !stay && i === 0 }));
    this.close();
  }

  /** New space: always a new one, on its machine, in the chosen folder, the first agent its first
   *  tab. More agents (Shift+click) start beside it once Herdr lists the space (the dialog waits:
   *  closing it would stop that), never in whatever space happens to be shown. */
  startSpace(argv, cx) {
    if (!this.newFolder) { this.error = "Pick the space's folder."; cx.notify(); return; }
    const on = this.on(), folder = this.native(this.newFolder);
    const more = this.terminal() ? [] : [...this.extra].filter((k) => k !== this.agent);
    const before = new Set(spaces().map((s) => s.id));
    run("space.new", { machine: on ?? "", folder, ...launch(argv), focus: true });
    if (!more.length) { this.close(); return; }
    this.busy = true; cx.notify();
    cx.spawn(async (cx) => {
      let made = null;
      for (let i = 0; i < 100 && !made; i++) { await cx.sleep(100); made = spaces().find((s) => !before.has(s.id) && machineOf(s) === on); }
      if (made) for (const key of more) run("tab.new", { space: made.id, folder, ...launch(this.argv(key)), focus: false });
      this.close();
    });
  }

  // ---- New tab: the space list ------------------------------------------------------

  /** Spaces matching the search, in Herdr's order (this computer's first, then each machine's). */
  spaceRows() {
    const q = this.spaceQuery.value().trim().toLowerCase();
    return spaces().filter((s) => !q || s.name.toLowerCase().includes(q));
  }

  pickSpace(id, cx) {
    this.space = id; this.picking = false; this.error = null;
    this.loadAgents(cx);
    this.focusInput();
    cx.notify();
  }

  /** Where a space works now, shortened under its machine's home (another machine's home is the
   *  one New space last learned there, folders.js place(); unknown, the path as it is). */
  spaceWhere(s, list = threads()) {
    const f = list.find((x) => x.space.id === s.id)?.cwd ?? s.folder;
    if (!f) return "";
    const m = machineOf(s);
    return this.shown(f, m ? this.knownPlace(m) ?? { win: false, home: "\u0000" } : { win: isWindows(), home: norm(home()) });
  }

  knownPlace(m) { try { return JSON.parse(localStorage.getItem(`place:${m}`) ?? "null"); } catch { return null; } }

  spaceList(t) {
    const names = machineList(), rows = this.spaceRows(), q = this.spaceQuery.value().trim(), list = threads();
    const out = [];
    for (const m of names.length ? names : [null]) {
      const mine = rows.filter((s) => machineOf(s) === m);
      if (q && !mine.length) continue;
      if (names.length) out.push(h_flex().flex_none().h(26).px(10).mt(out.length ? 6 : 0).gap(7).items_center().text_size(11.5).font_medium().text_color(t.dim)
        .child(icon(m ? "server" : "monitor", 13)).child(machineName(m)));
      out.push(...mine.map((s) => h_flex().id(`sp-${s.id}`).flex_none().h(34).px(10).gap(9).items_center().rounded(7).cursor_pointer()
        .when(s.id === this.space, (el) => el.bg(t.selected ?? t.hover)).hover((el) => el.bg(t.hover))
        .on_click((_e, cx) => this.pickSpace(s.id, cx))
        .child(badge(s, 16))
        .child(div().flex_none().max_w(200).truncate().text_size(13).text_color(t.foreground).child(s.name))
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(this.spaceWhere(s, list)))
        .child(div().flex_none().text_size(11.5).text_color(t.dim).child((s.tabs?.length ?? 0) === 1 ? "1 tab" : `${s.tabs?.length ?? 0} tabs`))));
      // The space to start in isn't there: New space on this machine, keeping what was filled in.
      if (!q) out.push(h_flex().id(`sp-new-${m ?? "local"}`).flex_none().h(32).px(10).gap(9).items_center().rounded(7).cursor_pointer()
        .text_size(12.5).text_color(t.dim).hover((el) => el.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => { this.mode = "space"; this.picking = false; this.machine = m; this.newFolder = null; this.worktree = false; this.loadAgents(cx); this.addProject(cx); })
        .child(icon("folder-plus", 14)).child(names.length ? `New space on ${machineName(m).replace(/^This/, "this")}…` : "New space…"));
    }
    if (q && !out.length) out.push(div().px(10).py(12).text_size(12.5).text_color(t.dim).child("No space matches."));
    return v_flex().h(LIST_H).flex_none().px(16).py(12).gap(10)
      .child(h_flex().gap(8).items_center()
        .child(div().id("sp-back").size(24).flex_none().flex().items_center().justify_center().rounded(5).text_color(t.dim)
          .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Back (Esc)").on_click((_e, cx) => { this.picking = false; this.focusInput(); cx.notify(); })
          .child(icon("chevron-left", 14)))
        .child(this.label(t, "SPACE")))
      .child(h_flex().h(34).px(10).gap(8).items_center().rounded(7).border_1().border_color(t.accent).bg(t.surface)
        .child(icon("search", 14, t.dim))
        .child(Input.new(this.spaceQuery).flex_1().h(32).text_size(13).text_color(t.foreground)))
      .child(v_flex().id("sp-list").flex_1().min_h(0).gap(1).overflow_y_scrollbar().children(out));
  }

  // ---- New space: the folder ----------------------------------------------------------

  /** A path written the way the space's machine writes it (backslashes on Windows). */
  native(p, at = this.place ?? here()) { return at.win ? norm(p).replace(/\//g, "\\") : norm(p); }
  shown(p, at = this.place ?? here()) {
    const n = norm(p), h = norm(at.home);
    const f = n.toLowerCase() === h.toLowerCase() ? "~" : n.toLowerCase().startsWith(h.toLowerCase() + "/") ? "~" + n.slice(h.length) : n;
    return at.win ? f.replace(/\//g, "\\") : f;
  }

  /** Folders of the spaces on the new space's machine (another machine's stay out, even when its
   *  paths look like this one's: two Windows machines both have C:\). */
  projectFolders() {
    const out = new Map();
    for (const s of spaces()) {
      if (machineOf(s) !== this.machine) continue;
      const f = threads().find((x) => x.space.id === s.id)?.cwd ?? s.folder;
      if (f) out.set(norm(f).toLowerCase(), norm(f));
    }
    return [...out.values()];
  }

  /** Folder (lowercase) -> how many spaces on the new space's machine work there. */
  spacesIn() {
    const list = threads(), out = new Map();
    for (const s of spaces()) {
      if (machineOf(s) !== this.machine) continue;
      const f = norm(list.find((x) => x.space.id === s.id)?.cwd ?? s.folder ?? "").toLowerCase();
      if (f) out.set(f, (out.get(f) ?? 0) + 1);
    }
    return out;
  }

  /** The folder picker, on the new space's machine: another machine is asked first where its home
   *  is and whether it runs Windows (folders.js place()); then its index starts. */
  addProject(cx) {
    this.adding = true; this.error = null; this.folderAt = 0;
    this.folder.focus();
    cx.timer.after(200, () => this.folder?.focus());
    const on = this.machine, key = on ?? "";
    if (this.placeOn !== key) {
      this.placeOn = key; this.place = on ? null : here(); this.unreachable = false;
      this.near = null; this.index = null; this.lists = new Map(); this.found = [];
      if (this.folder.value()) { this.folder.set_value(""); }
      if (!this.place) {
        cx.spawn(async (cx) => {
          try { const p = await place(on); if (this.placeOn !== key) return; this.place = p; this.ready(cx); }
          catch { if (this.placeOn === key) this.unreachable = true; }
          cx.notify();
        });
        cx.notify();
        return;
      }
    }
    this.ready(cx);
  }

  /** The machine is known: its index (made once per machine), and with nothing typed the folders
   *  beside its spaces and in its usual code folders. */
  ready(cx) {
    const on = this.machine, at = this.place;
    const projects = this.projectFolders();
    this.index = folderIndex(projects, on ? { on, ...at } : null);
    // With nothing typed: the folders your spaces work in (a second space there is fine), the
    // folders beside them (C:\Code\* when one is C:\Code\app), then those in the usual code folders
    // under home (~\Code, ~\source\repos...). Never what sits beside home or above it (C:\Users\*:
    // other accounts and system folders).
    if (this.near === null) {
      this.near = [...projects];
      const h = norm(at.home), hl = h.toLowerCase();
      const known = new Set(projects.map((p) => p.toLowerCase()));
      const aboveHome = (p) => { const l = p.toLowerCase(); return l === hl || hl.startsWith(l + "/") || !l.includes("/"); };
      const parents = [...new Set(projects.map((p) => p.slice(0, p.lastIndexOf("/"))).filter((p) => p && !aboveHome(p)))];
      cx.spawn(async (cx) => {
        const seen = new Set(known);
        const add = (p) => { const l = p.toLowerCase(); if (!seen.has(l)) { seen.add(l); this.near.push(p); } };
        const ls = (dir) => listDirs(dir, { on, win: at.win });
        // Another machine answers over ssh: ask its folders all at once, not one after another.
        const lists = on ? await Promise.all([...parents.slice(0, 6), ...CODE_ROOTS.map((r) => `${h}/${r}`)].map(async (d) => [d, await ls(d)])) : null;
        if (this.placeOn !== (on ?? "")) return;
        if (lists) for (const [dir, names] of lists) for (const n of names) add(`${dir}/${n}`);
        else {
          for (const dir of parents.slice(0, 6)) for (const n of await ls(dir)) add(`${dir}/${n}`);
          for (const root of CODE_ROOTS) {
            if (this.near.length >= 60) break;
            for (const n of await ls(`${h}/${root}`)) add(`${h}/${root}/${n}`);
          }
        }
        this.near = this.near.slice(0, 60);
        cx.notify();
      });
    }
    // The index grows in the background: redraw while it does and something is typed.
    cx.spawn(async (cx) => {
      while (this.adding && !this.index.done) { await cx.sleep(400); if (this.folder.value().trim()) { this.search(); cx.notify(); } }
      if (this.adding) { this.search(); cx.notify(); }
    });
    cx.notify();
  }

  /** A typed or pasted path (C:\, ~/, /): browsed folder by folder, as in huntaway's New space. */
  looksLikePath(q) { return /^([a-z]:[\\/]?|~[\\/]?|[\\/]|\\\\)/i.test(q); }

  /** A typed path split into the folder to list and the start of a name to filter by:
   *  "C:\Users\" lists C:\Users, "C:\Users\as" lists C:\Users keeping names starting "as". */
  typedPath(q = this.folder.value().trim()) {
    const full = norm(q.replace(/^~(?=[\\/]|$)/, this.place?.home ?? home()));
    if (/^[a-z]:$/i.test(full) || /[\\/]$/.test(q) || q === "~") return { dir: /^[a-z]:$/i.test(full) ? full + "/" : full, rest: "" };
    const cut = full.lastIndexOf("/");
    return { dir: cut <= 0 ? "/" : /^[a-z]:$/i.test(full.slice(0, cut)) ? full.slice(0, cut) + "/" : full.slice(0, cut), rest: full.slice(cut + 1) };
  }

  /** A folder's subfolders, read once while the dialog is open (a Promise until then). */
  subfolders(dir, cx) {
    this.lists ??= new Map();
    const k = dir.toLowerCase();
    if (!this.lists.has(k)) {
      this.lists.set(k, null);
      cx.spawn(async (cx) => { this.lists.set(k, await listDirs(dir.replace(/(.)\/$/, "$1"), { hidden: true, on: this.machine, win: this.place?.win })); cx.notify(); });
    }
    return this.lists.get(k);
  }

  /** How a folder is written in the field to browse into it: native slashes, ending in one. */
  inside(p) { const s = this.native(p); return /[\\/]$/.test(s) ? s : s + (this.place?.win ? "\\" : "/"); }

  /** Into a folder: the field becomes its path and lists what is inside. */
  browseInto(path, cx) {
    this.folder.set_value(this.inside(path));
    this.folderChanged(cx);
  }

  /** One folder up: with a name being typed, back to the folder it is in. */
  browseUp(cx) {
    const q = this.folder.value().trim();
    if (!this.looksLikePath(q)) return;
    const { dir, rest } = this.typedPath(q);
    if (rest !== "") { this.browseInto(dir, cx); return; }
    const d = dir.replace(/(.)\/$/, "$1");
    const cut = d.lastIndexOf("/");
    if (/^[a-z]:\/?$/i.test(dir) || d === "/" || cut < 0) return;
    this.browseInto(cut === 0 ? "/" : /^[a-z]:$/i.test(d.slice(0, cut)) ? d.slice(0, cut) + "/" : d.slice(0, cut), cx);
  }

  folderChanged(cx) {
    this.folderAt = 0;
    const q = this.folder.value().trim();
    this.typed = null;
    if (!this.place) { cx.notify(); return; }
    if (this.looksLikePath(q)) {
      const { dir } = this.typedPath(q);
      this.subfolders(dir, cx);
      const p = norm(q.replace(/^~(?=[\\/]|$)/, this.place.home));
      const token = this.typedToken = (this.typedToken ?? 0) + 1;
      // listDirs answers [] for a folder it can't read and for one that isn't there: ask its parent.
      const parent = p.slice(0, p.lastIndexOf("/")) || p, name = p.slice(p.lastIndexOf("/") + 1);
      cx.spawn(async (cx) => {
        const names = /^[a-z]:$/i.test(p) || p === "/" ? ["."] : await listDirs(parent, { hidden: true, on: this.machine, win: this.place.win });
        if (token !== this.typedToken) return;
        this.typed = names.includes(".") || names.some((n) => n.toLowerCase() === name.toLowerCase()) ? p : false;
        cx.notify();
      });
    }
    this.search();
    cx.notify();
  }

  search() {
    const q = this.folder.value().trim();
    this.found = q && !this.looksLikePath(q) ? searchFolders(this.index?.folders ?? [], q, 40) : [];
  }

  /** What the picker lists: for a path, itself (Use this folder) then its subfolders matching what
   *  is typed; else matches; else the folders beside your projects. */
  folderRows() {
    if (!this.place) return [];
    const q = this.folder.value().trim();
    if (this.looksLikePath(q)) {
      const { dir, rest } = this.typedPath(q), low = rest.toLowerCase();
      const names = this.lists?.get(dir.toLowerCase()) ?? [];
      const base = dir.endsWith("/") ? dir : dir + "/";
      const subs = names.filter((n) => n !== "." && (low.startsWith(".") || !n.startsWith(".")) && n.toLowerCase().startsWith(low))
        .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" })).slice(0, 200)
        .map((n) => ({ path: base + n, sub: true }));
      return [...(this.typed && rest === "" ? [{ path: this.typed, use: true }] : []), ...subs];
    }
    return (q ? this.found : this.near ?? []).map((path) => ({ path }));
  }

  /** The new space's folder. Always a new space, also where another space already works. */
  choose(path, cx) {
    this.newFolder = norm(path);
    this.adding = false; this.error = null;
    this.focusInput();
    cx.notify();
  }

  picker(t) {
    const rows = this.folderRows(), q = this.folder.value().trim(), inUse = this.spacesIn();
    const browsing = this.looksLikePath(q);
    const status = !this.place ? (this.unreachable ? `Can't reach ${this.machine}` : `Connecting to ${this.machine}…`)
      : browsing
      ? (this.typed === false && !rows.length ? "No such folder" : this.lists?.get(this.typedPath(q).dir.toLowerCase()) === null ? "Looking…" : "Tab: into · Shift+Tab: up")
      : q ? (rows.length ? (this.index?.done ? "" : "Still looking…") : this.index?.done ? "No folder matches" : "Looking…")
      : this.near === null || (!this.near.length && this.projectFolders().length) ? "" : rows.length ? "Suggested" : "Type a folder's name, or paste its path";
    return v_flex().h(LIST_H).flex_none().px(16).py(12).gap(10)
      .child(h_flex().gap(8).items_center()
        .child(div().id("add-back").size(24).flex_none().flex().items_center().justify_center().rounded(5).text_color(t.dim)
          .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Back (Esc)").on_click((_e, cx) => { this.adding = false; this.focusInput(); cx.notify(); })
          .child(icon("chevron-left", 14)))
        .child(this.label(t, "FOLDER")).child(div().flex_1())
        .child(div().text_size(11.5).text_color(t.dim).child(status)))
      .child(h_flex().h(34).px(10).gap(8).items_center().rounded(7).border_1().border_color(t.accent).bg(t.surface)
        .child(icon("search", 14, t.dim))
        .child(Input.new(this.folder).flex_1().h(32).text_size(13).text_color(t.foreground)))
      .child(v_flex().id("add-list").flex_1().min_h(0).gap(1).overflow_y_scrollbar()
        .children(rows.map((r, i) => {
          const name = r.path.slice(r.path.lastIndexOf("/") + 1) || r.path;
          return h_flex().id(`add-${i}`).flex_none().h(34).px(10).gap(9).items_center().rounded(7).cursor_pointer()
            .when(i === this.folderAt, (el) => el.bg(t.hover)).hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => this.choose(r.path, cx))
            .child(icon(r.use ? "folder-plus" : "folder", 15, t.accent))
            .child(div().flex_none().max_w(200).truncate().text_size(13).text_color(t.foreground).child(r.use ? "Use this folder" : name))
            // Already a space's folder: still a new space, beside it.
            .when((inUse.get(norm(r.path).toLowerCase()) ?? 0) > 0, (el) => el.child(div().flex_none().px(6).h(18).flex().items_center().rounded(4).bg(t.raised)
              .text_size(11).text_color(t.dim).tooltip("A space already works here; this makes another one")
              .child(inUse.get(norm(r.path).toLowerCase()) === 1 ? "1 space" : `${inUse.get(norm(r.path).toLowerCase())} spaces`)))
            .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(this.shown(r.path)))
            // Any folder row can be browsed into (Tab does the same for the highlighted one).
            .when(!r.use, (el) => el.child(div().id(`add-in-${i}`).size(22).flex_none().flex().items_center().justify_center().rounded(5)
              .text_color(t.dim).hover((s) => s.bg(t.raised).text_color(t.foreground)).tooltip("Look inside (Tab)")
              .on_click((_e, cx) => { cx.stop_propagation(); this.browseInto(r.path, cx); })
              .child(icon("chevron-right", 14))));
        })));
  }

  delegate(argv, cx) {
    const th = currentThread();
    const lead = th?.lead;
    if (!lead) { this.error = "This tab has no main agent to start a sub-agent under."; cx.notify(); return; }
    const term = this.terminal();
    const tail = Date.now().toString(36).slice(-4);
    // Nothing is required: the agent starts idle, a terminal is hc run with no argv (a shell).
    const name = slug(this.name.value()) || (term ? `shell-${tail}` : `${slug(this.agent) || "agent"}-${tail}`).slice(0, 32);
    const on = th.space.machine;
    // The parent lives on the machine the sub-agent runs on: give that machine's own core a bare
    // terminal id (a prefixed "lenovo-m4/t14" is unknown to it: "this core only runs local terminals").
    const parent = String(lead.address).slice(String(lead.address).lastIndexOf("/") + 1);
    const args = ["run", "--bg", "--keep", "--json", "--parent", parent, "--name", name.replace(/-+$/, ""),
      ...(th.cwd ? ["--cwd", th.cwd] : []), ...(on ? ["--on", on] : []), ...(this.notifyLead ? [] : ["--no-notify"]), ...(term ? [] : ["--", ...argv])];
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
      // It waits for you: peeked at, ready to type into. Outside threads no header is there to
      // peek once Herdr lists it: wait for it here (closing the dialog would stop this), then
      // Herdr's own peek.
      const solo = address && !inThreads();
      for (let i = 0; solo && i < 40 && !terminals().some((k) => k.address === address && k.state === "live"); i++) await cx.sleep(100);
      this.close();
      if (address) { if (solo) peek(address); else peekSoon(address); }
      notify({ title: term ? "Terminal started" : "Sub-agent started", body: `${name} under ${lead.address}`, level: "success", timeout: 3000 });
    });
  }

  /** While the agents are looked up: grey chips where they will be, one per agent found last time
   *  and about as wide (two, else), breathing, so the row reads as loading, not as Terminal only. */
  placeholders(t) {
    let names;
    try { names = JSON.parse(localStorage.getItem("agentNames") ?? "null"); } catch { names = null; }
    if (!Array.isArray(names) || !names.length) names = ["Claude Code", "Codex"];
    return names.map((n, i) => h_flex().id(`ag-wait-${i}`).flex_none().h(30).px(10).gap(7).items_center().rounded(7)
      .border_1().border_color(t.border).bg(t.surface).tooltip("Looking for agents…")
      .loop("opacity", { from: 0.35, to: 0.9, period: 1200 })
      .child(div().size(15).flex_none().rounded(4).bg(t.input))
      .child(div().h(10).w(Math.round(String(n).length * 7.2)).rounded(5).bg(t.input)));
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

  label(t, text, hint) {
    return h_flex().gap(6).items_center().text_size(11.5)
      .child(div().font_medium().text_color(t.dim).child(text))
      .when(Boolean(hint), (el) => el.child(div().text_color(t.dim).opacity(0.7).child(hint)));
  }

  /** New space's machine: a dropdown in the title row when there are several. Every machine is
   *  listed in the panel (inline segments clipped the row when there were many machines). */
  machineSwitch(t) {
    const names = machineList();
    if (!names.length) return null;
    const on = this.machine;
    return h_flex().id("machine-field").flex_none().h(28).px(8).gap(6).items_center().rounded(7).cursor_pointer()
      .border_1().border_color(this.machinePicking ? t.accent : t.border).bg(t.canvas)
      .hover((s) => s.border_color(t.input)).tooltip("Pick the space's machine")
      .on_click((_e, cx) => { this.machinePicking = !this.machinePicking; cx.notify(); })
      .child(icon(on ? "server" : "monitor", 13, t.muted))
      .child(div().max_w(110).truncate().text_size(12).text_color(t.foreground).child(machineName(on)))
      .child(icon(this.machinePicking ? "chevron-up" : "chevron-down", 13, t.dim));
  }

  /** One machine from the dropdown: a different one clears the folder and asks for its folders. */
  chooseMachine(m, cx) {
    this.machinePicking = false;
    if (m === this.machine) { cx.notify(); return; }
    this.machine = m; this.newFolder = null; this.error = null;
    this.loadAgents(cx); this.addProject(cx);
  }

  /** The machine dropdown's list: all machines of this connection, never clipped. */
  machinePicker(t) {
    return v_flex().h(LIST_H).flex_none().px(16).py(12).gap(10)
      .child(h_flex().gap(8).items_center()
        .child(div().id("mach-back").size(24).flex_none().flex().items_center().justify_center().rounded(5).text_color(t.dim)
          .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Back (Esc)")
          .on_click((_e, cx) => { this.machinePicking = false; cx.notify(); })
          .child(icon("chevron-left", 14)))
        .child(this.label(t, "MACHINE")))
      .child(v_flex().id("mach-list").flex_1().min_h(0).gap(1).overflow_y_scrollbar()
        .children(machineList().map((m) => {
          const on = m === this.machine;
          return h_flex().id(`machine-${m ?? "local"}`).flex_none().h(34).px(10).gap(9).items_center().rounded(7).cursor_pointer()
            .when(on, (el) => el.bg(t.selected ?? t.hover)).hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => this.chooseMachine(m, cx))
            .child(icon(m ? "server" : "monitor", 15, on ? t.accent : t.muted))
            .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(on ? t.foreground : t.muted).child(machineName(m)))
            .when(on, (el) => el.child(icon("check", 14, t.accent)));
        })));
  }

  /** A field that opens a list (the space for New tab, the folder for New space). */
  opener(t, id, tip, children, action) {
    return h_flex().id(id).h(34).px(10).gap(8).items_center().rounded(7).border_1().border_color(t.border).bg(t.surface).cursor_pointer()
      .hover((s) => s.border_color(t.input)).tooltip(tip).on_click(action)
      .children(children).child(icon("chevron-down", 14, t.dim));
  }

  render() {
    const t = theme();
    const th = currentThread(threads());
    const delegate = this.mode === "delegate", making = this.mode === "space";
    const agent = (this.agents ?? []).find((a) => a.key === this.agent);
    const term = this.terminal();
    const field = (child) => h_flex().h(34).px(10).items_center().rounded(7).border_1().border_color(t.border).bg(t.surface).child(child);
    // As tall as what it shows (Herdr sizes a dialog with no height to its content): the form
    // grows and shrinks with its fields; the space and folder lists keep LIST_H and scroll.
    return v_flex().id("new-root").w_full().rounded(12).border_1().border_color(t.input).bg(t.popover).overflow_hidden()
      .on_key_down((e, cx) => {
        if (this.machinePicking) {
          if (e.key === "escape") { this.machinePicking = false; cx.stop_propagation(); cx.notify(); }
          return;
        }
        if (this.adding && e.key === "tab") {
          // Tab into the highlighted folder (or the first), Shift+Tab up one.
          if (e.modifiers?.shift) this.browseUp(cx);
          else { const rows = this.folderRows(), r = rows[this.folderAt] ?? rows.find((x) => !x.use) ?? rows[0]; if (r) this.browseInto(r.path, cx); }
          cx.stop_propagation(); cx.notify();
          return;
        }
        if (this.picking && e.key === "escape") { this.picking = false; this.focusInput(); cx.stop_propagation(); cx.notify(); return; }
        if (this.adding && (e.key === "escape" || e.key === "down" || e.key === "up")) {
          const n = this.folderRows().length;
          if (e.key === "escape") { this.adding = false; this.focusInput(); }
          else if (n) this.folderAt = (this.folderAt + (e.key === "down" ? 1 : n - 1)) % n;
          cx.stop_propagation(); cx.notify();
          return;
        }
        if (e.key === "escape") this.close();
        else if (e.key === "enter" && (e.modifiers?.control || e.modifiers?.platform)) this.start(Boolean(e.modifiers?.shift), cx);
      })
      .child(h_flex().h(48).px(16).gap(4).items_center().border_b(1).border_color(t.border)
        // What it makes was chosen where it was opened (New tab, New space, New sub-agent): a
        // title, not a switch. New space's machine switch sits beside it.
        .child(h_flex().gap(8).items_center().text_size(14).font_medium().text_color(t.foreground)
          .child(icon(delegate ? "split" : making ? "folder-plus" : "square-pen", 14, t.muted))
          .child(delegate ? "New sub-agent" : making ? "New space" : this.fixedSpace ? "New tab in" : "New tab")
          .when(this.mode === "thread" && this.fixedSpace, (el) => {
            const s = spaces().find((x) => x.id === this.space);
            return el.child(badge(s, 15)).child(div().max_w(200).truncate().child(s?.name ?? ""));
          }))
        .child(div().flex_1())
        .when(making, (el) => el.child(this.machineSwitch(t) ?? div()).child(div().w(6)))
        .child(div().id("x").size(26).flex().items_center().justify_center().rounded(6).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click(() => this.close()).child(icon("x", 14))))
      .when(making && this.machinePicking, (el) => el.child(this.machinePicker(t)))
      .when(making && this.adding && !this.machinePicking, (el) => el.child(this.picker(t)))
      .when(this.mode === "thread" && this.picking, (el) => el.child(this.spaceList(t)))
      .when(!(making && (this.adding || this.machinePicking)) && !(this.mode === "thread" && this.picking), (el) => el.child(v_flex().flex_none().px(16).py(12).gap(10)
        .when(this.mode === "thread" && !this.fixedSpace, (el) => {
          const s = spaces().find((x) => x.id === this.space), m = machineOf(s);
          return el.child(this.label(t, "SPACE")).child(this.opener(t, "space-field", "Pick the space", [
            badge(s, 16),
            div().flex_none().max_w(200).truncate().text_size(13).text_color(t.foreground).child(s?.name ?? "—"),
            div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(s ? this.spaceWhere(s) : ""),
            ...(machineList().length ? [h_flex().flex_none().gap(5).items_center().text_size(11.5).text_color(t.dim).child(icon(m ? "server" : "monitor", 12)).child(machineName(m))] : []),
          ], (_e, cx) => { this.picking = true; this.spaceQuery.set_value(""); this.spaceQuery.focus(); cx.notify(); }));
        })
        .when(making, (el) => el.child(this.label(t, "FOLDER")).child(this.opener(t, "folder-field", "Pick the new space's folder", this.newFolder ? [
            icon("folder", 15, t.accent),
            div().flex_none().max_w(200).truncate().text_size(13).text_color(t.foreground).child(this.newFolder.slice(this.newFolder.lastIndexOf("/") + 1) || this.newFolder),
            div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(this.shown(this.newFolder)),
          ] : [icon("folder", 15, t.dim), div().flex_1().text_size(13).text_color(t.dim).child("Pick a folder")],
          (_e, cx) => this.addProject(cx))))
        .when(delegate, (el) => el.child(this.label(t, "UNDER")).child(h_flex().gap(8).items_center().text_size(13).text_color(t.muted)
          .child(programIcon(th?.lead?.program, 15, t.muted) ?? div())
          .child(div().text_color(t.foreground).child(th?.title ?? "—")).child(div().text_color(t.dim).child(th?.lead?.address ?? ""))))
        .child(this.label(t, "RUN"))
        .child(h_flex().gap(6).flex_wrap()
          // Herdr's terminals come first: a plain one is the default, the agents follow.
          .child(this.chip(t, "ag-terminal", term, h_flex().gap(7).items_center().child(icon("terminal", 14)).child("Terminal"),
            (_e, cx) => { this.agent = TERMINAL; this.extra.clear(); this.error = null; this.focusInput(); cx.notify(); })
            .tooltip(delegate ? "A shell under the main agent, opened in the panel" : "A shell in this space"))
          .child(div().w(1).h(18).mx(2).flex_none().bg(t.border))
          .when(this.agents === null, (el) => el.children(this.placeholders(t)))
          .when(this.agents?.length === 0, (el) => el.child(div().text_size(12.5).text_color(t.dim).child("No agents found on this machine.")))
          .children((this.agents ?? []).slice(0, 8).map((a) => this.chip(t, `ag-${a.key}`, a.key === this.agent,
            h_flex().gap(7).items_center().child(programIcon(a, 15, t.muted) ?? div()).child(a.name),
            (e, cx) => {
              if (e?.modifiers?.shift && !delegate && !term && a.key !== this.agent) { this.extra.has(a.key) ? this.extra.delete(a.key) : this.extra.add(a.key); }
              else { this.agent = a.key; this.extra.clear(); this.focusInput(); }
              cx.notify();
            }).when(this.extra.has(a.key) && !delegate, (el) => el.border_color(t.accent).bg(t.accent + "1c").text_color(t.foreground))))
          .when(!delegate && !term && (this.agents?.length ?? 0) > 1, (el) => el.child(div().text_size(11.5).text_color(t.dim).child(this.extra.size ? `${this.extra.size + 1} tabs, one each` : "Shift+click: several at once"))))
        .when(term, (el) => el.child(h_flex().gap(8).items_center().text_size(12).text_color(t.dim)
          .child(icon("terminal", 13, t.dim))
          .child(delegate ? "A shell under the main agent, opened in the panel: type into it there."
            : making ? "A shell in the new space: type into it there." : "A shell in the new tab: type into it there.")))
        .when(!term, (el) => el.child(h_flex().gap(8).items_center().text_size(12).text_color(t.dim)
            .child(icon("message", 13, t.dim))
            .child(delegate ? "It opens in the panel: tell it what to do there." : "Tell it what to do in the agent itself, once it opens."))
          .child(this.label(t, "ARGUMENTS", "optional"))
          .child(field(Input.new(this.args).flex_1().h(32).text_size(13).text_color(t.foreground))))
        .when(delegate, (el) => el.child(field(Input.new(this.name).flex_1().h(32).text_size(13).text_color(t.foreground))))
        .when(this.mode === "thread" && this.worktree, (el) => el.child(field(Input.new(this.branch).flex_1().h(32).text_size(13).text_color(t.foreground))))))
      .child(h_flex().h(56).px(16).gap(16).items_center().border_t(1).border_color(t.border)
        .when(isClaude(agent) && !term && !this.adding && !this.picking, (el) => el.child(this.toggle(t, "codemode", this.codeMode, h_flex().gap(5).items_center().child(icon("zap", 12)).child("Code Mode"),
          "Claude writes JavaScript that calls several tools at once (experimental). Not for computer use or Chrome.", (_e, cx) => { this.codeMode = !this.codeMode; cx.notify(); })))
        .when(delegate, (el) => el.child(this.toggle(t, "notify", this.notifyLead, "Tell the main agent when done", "Herdr types a note into the main agent when this finishes", (_e, cx) => { this.notifyLead = !this.notifyLead; cx.notify(); })))
        .when(this.mode === "thread" && !this.picking, (el) => el.child(this.toggle(t, "wt", this.worktree, "New worktree", "Its own branch and checkout (Herdr's worktree dialog)", (_e, cx) => { this.worktree = !this.worktree; cx.notify(); })))
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.blocked).child(this.error ?? ""))
        .child(h_flex().id("go").flex_none().h(32).px(14).gap(7).items_center().rounded(8).bg(t.solid ?? t.foreground).cursor_pointer()
          .text_size(13).font_semibold().text_color(t.solid_foreground ?? t.background).hover((s) => s.opacity(0.9))
          .tooltip(delegate ? "Ctrl+Enter" : "Ctrl+Enter · Shift+Ctrl+Enter starts it in the background")
          .on_click((_e, cx) => this.start(false, cx))
          .child(this.busy ? "Starting…" : "Start").child(icon("arrow-up", 14))));
  }
}
