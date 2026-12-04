// Bots: long-running Claude Code sessions with their own folder, work items and sub-agents, kept in
// ~/.herdr-claude-bot; their memory is Claude's own auto memory.
// One mod, for any layout. props.part: "work" (default: the Work panel), "list" (the bots, for a
// sidebar), "engine" (draws nothing: keeps the state other mods read fresh), "new" (the dialog),
// "menu" and "remove" (a bot's right-click menu, and what asks before taking it away; props.id).
import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextareaState, Textarea } from "gpui-base";
import { home, theme, props, checking, openOverlay, closeOverlay, pickFolder, notify, run, layout, setShared, exec, window, nextCommand, watchFolder, settings, spaces, shared } from "herdr";
import * as B from "./bots.js";
import * as M from "./memory.js";
import { base, slug, projectsOf, memoryDir, newest, ago, starterClaude, lookOf, AVATARS, TILES } from "./core.js";

const ICON = (name) => `mods/herdr-claude-bot/icons/${name}.svg`;
const icon = (name, size, color) => { const el = svg(ICON(name)).size(size).flex_none(); return color ? el.text_color(color) : el; };
const STATE = {
  needs_you: ["Needs you", "blocked"], stalled: ["Stalled", "blocked"], unchecked: ["No result", "blocked"],
  working: ["Working", "working"], waiting: ["Waiting", "muted"], done: ["Done", "done"], canceled: ["Canceled", "dim"],
};
const has = (node, mod) => node?.content?.mod === mod || (node?.children ?? []).some((c) => has(c, mod));
// The sidebar of threads opens the same menu: keep its height there in step (threads-sidebar/main.js).
const botMenu = (id) => openOverlay({ mod: "herdr-claude-bot", kind: "popup", width: 200, height: 142, props: { part: "menu", id } });
const pictureOf = (id) => openOverlay({ mod: "herdr-claude-bot", kind: "dialog", frame: "none", width: 340, props: { part: "picture", id } });
const renameOf = (id) => openOverlay({ mod: "herdr-claude-bot", kind: "dialog", frame: "none", width: 360, props: { part: "rename", id } });
/** A bot's face: its picture on a tile of its colour. */
const face = (look, size) => div().size(size).flex_none().rounded(Math.round(size * 0.3)).bg(look.color + "33").flex().items_center().justify_center()
  .child(image(`mods/herdr-claude-bot/avatars/${look.avatar}.png`).size(Math.round(size * 0.9)));
const newBot = () => openOverlay({ mod: "herdr-claude-bot", kind: "dialog", frame: "none", width: 780, props: { part: "new" } });
const mono = () => settings().font_family ?? "JetBrains Mono";

// A project's badge as the threads sidebar draws it (same two letters, same color), without importing it.
const MARK = { ansi6: "#4fc6c0", ansi3: "#f0a35a", ansi4: "#6ea0f5", ansi5: "#b391f2", ansi2: "#5fd08a", ansi1: "#ef7aa6" };
function monogram(name) {
  const parts = (name ?? "").replace(/^[~.]+/, "").trim().split(/[\s\-_.\/\\]+/).filter(Boolean);
  if (!parts.length) return "~";
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  const w = [...parts[0]];
  return (w.length > 1 ? w[0] + w[w.length - 1] : w[0]).toUpperCase();
}
function badge(name) {
  const space = spaces().find((s) => s.name === name), stored = space && (shared("space.colors") ?? {})[space.id];
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  const c = stored ? (stored.startsWith("#") ? stored : MARK[stored] ?? MARK.ansi6) : Object.values(MARK)[h % 6];
  return div().flex_none().h(20).min_w(24).px(3).rounded(4).bg(c + "24").flex().items_center().justify_center().text_size(11).font_bold().text_color(c).child(monogram(name));
}

/** Opens one of the bot's files: in threads' Files tab, else with the system's program. */
function openFile(path) {
  if (has(layout(), "threads-panel")) {
    setShared("threads.file", { path, line: null, on: null, from: null, at: Date.now() });
    run("layout.select", { stack: "panel-body", child: "files" });
    run("layout.show", { id: "panel" });
    return;
  }
  const p = window()?.platform;
  if (p === "windows") exec("cmd", ["/c", "start", "", path.replace(/\//g, "\\")]);
  else exec(p === "macos" ? "open" : "xdg-open", [path]);
}

export default class Bots extends View {
  init(p, cx) {
    this.part = p?.part ?? props()?.part ?? "work";
    if (this.part === "new") {
      this.name = InputState.new({ placeholder: "Name" });
      this.purpose = TextareaState.new({ placeholder: "What it is for: what it plans, how it hands out work, what it asks you first" });
      this.purpose.set_auto_grow(3, 6);
      this.projects = []; this.limit = 3;
      // A picture picked at random, to change with a click on it.
      this.look = { avatar: AVATARS[Math.floor(Math.random() * AVATARS.length)], color: TILES[Math.floor(Math.random() * TILES.length)] };
      // The part of CLAUDE.md being filled in lights up on the right.
      this.lit = "name";
      for (const [state, key] of [[this.name, "name"], [this.purpose, "purpose"]]) {
        state.on("focus", (_e, cx) => { this.lit = key; cx.notify(); });
        state.on("change", (_e, cx) => cx.notify());
      }
      this.name.focus();
      return;
    }
    if (["menu", "remove", "picture", "rename"].includes(this.part)) {
      this.handle = cx.focus_handle();
      if (this.part === "rename") {
        this.newName = InputState.new({ placeholder: "Name" });
        this.newName.on("submit", (_e, cx) => this.saveName(cx));
        this.newName.focus();
      } else this.handle.focus();
      if (this.part !== "menu" && !checking()) cx.spawn(async (cx) => {
        await B.reload(); this.ready = true;
        if (this.part === "rename") this.newName.set_value(B.get(props().id)?.name ?? "");
        cx.notify();
      });
      return;
    }
    this.tab = "work"; this.id = null; this.closed = false; this.replyTo = null;
    // Its name, edited where it shows: a click turns it into a field; Enter or leaving saves, Escape cancels.
    this.editName = InputState.new({ placeholder: "Name" });
    this.editName.on("submit", (_e, cx) => this.renamed(cx, true));
    this.editName.on("blur", (_e, cx) => this.renamed(cx, true));
    this.watches = new Map(); this.memFor = null; this.memBot = null; this.seenAt = null; this.drill = null;
    this.find = InputState.new({ placeholder: "Search" });
    this.find.on("change", (_e, cx) => cx.notify());
    this.reply = InputState.new({ placeholder: "Your answer" });
    this.reply.on("submit", (_e, cx) => { const i = this.replyTo, text = this.reply.value().trim(); if (i && text) this.answer(i, text, cx); });
    if (checking()) return;
    cx.spawn(async (cx) => { for (;;) { const c = await nextCommand(); if (c === "new") newBot(); cx.notify(); } });
    cx.timer.every(2000, (cx) => { this.serve(cx); });
    this.serve(cx);
  }

  renamed(cx, save) {
    const id = this.naming;
    if (!id) return;
    this.naming = null;
    const name = this.editName.value().trim();
    if (save && name && name !== B.get(id)?.name) cx.spawn(async (cx) => { await B.update(id, { name }).catch((e) => notify({ title: "Couldn't rename it", body: String(e?.message ?? e), level: "error" })); cx.notify(); });
    cx.notify();
  }

  /** Pictures to pick from, and tile colours under them. */
  picker(t, look, pick) {
    const tile = (a) => div().id(`pk-${a}`).size(56).flex().items_center().justify_center().rounded(12).cursor_pointer().bg(look.color + "33")
      .when(a === look.avatar, (el) => el.border_2().border_color(t.accent)).when(a !== look.avatar, (el) => el.hover((s) => s.bg(look.color + "55")))
      .on_click((_e, cx) => { pick({ avatar: a }, cx); }).child(image(`mods/herdr-claude-bot/avatars/${a}.png`).size(48));
    const swatch = (c) => div().id(`pc-${c}`).size(22).rounded(11).cursor_pointer().bg(c).border_2().border_color(c === look.color ? t.foreground : "#00000000")
      .on_click((_e, cx) => { pick({ color: c }, cx); });
    return v_flex().gap(10)
      .child(div().flex().flex_wrap().gap(8).children(AVATARS.map(tile)))
      .child(h_flex().gap(8).items_center().children(TILES.map(swatch)));
  }

  serve(cx) { cx.spawn(async (cx) => { await B.tick(this, cx); }); }
  async close() { B.release(this); for (const w of this.watches?.values() ?? []) w.cancel(); }

  button(t, id, label, action, solid) {
    return div().id(id).h(28).px(11).flex().flex_none().items_center().rounded(7).border_1().cursor_pointer().text_size(12.5)
      .border_color(solid ? t.foreground : t.border).bg(solid ? t.foreground : t.raised).text_color(solid ? t.background : t.foreground).when(Boolean(solid), (el) => el.font_semibold())
      .hover((s) => s.opacity(0.88)).on_click(action).child(div().max_w(220).truncate().child(label));
  }
  small(t, id, name, tip, action) {
    return div().id(id).size(28).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.dim).cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(tip).on_click(action).child(icon(name, 14));
  }

  answer(item, text, cx) {
    const id = this.id;
    cx.spawn(async (cx) => {
      if (await B.tell(id, `[Work ${item.id}] My answer: ${text}. Update the work item and carry on.`)) {
        this.answered = { file: item.file, at: Date.now() }; this.replyTo = null; this.reply.set_value("");
      }
      cx.notify();
    });
  }

  card(t, i) {
    const [word, color] = STATE[i.state], asks = i.state === "needs_you";
    const sent = this.answered?.file === i.file && Date.now() - this.answered.at < 60000;
    const line = (text) => div().text_size(12.5).text_color(t.muted).child(text);
    return v_flex().id(`w-${i.file}`).flex_none().p(12).gap(6).rounded(10).border_1().border_color(asks ? t.blocked + "80" : t.border).bg(t.surface)
      .child(h_flex().gap(8).items_center().text_size(13)
        .child(div().id(`wt-${i.file}`).flex_1().min_w(0).truncate().font_medium().text_color(t.foreground).cursor_pointer().tooltip(`${i.title} (open its file)`)
          .on_click(() => openFile(i.file)).child(`${i.id}  ${i.title}`))
        .when(i.state === "working", (el) => el.child(svg(ICON("spinner")).size(11).flex_none().text_color(t.working).spin(900)))
        .child(div().flex_none().text_size(12).text_color(t[color]).child(word)))
      .when(Boolean(i.project || i.workers.length) && !asks, (el) => el.child(div().truncate().text_size(12).text_color(t.dim).child([base(i.project), ...i.workers].filter(Boolean).join(" · "))))
      .when(i.state === "waiting", (el) => el.child(line(i.waiting_for)))
      .when(i.state === "stalled", (el) => el.child(line("Nothing is running for this.")).child(h_flex().child(this.button(t, `s-${i.file}`, "Ask the bot to look", (_e, cx) => this.answer(i, "nothing is running for this; check it and continue or say what it waits for", cx)))))
      .when(i.state === "unchecked", (el) => el.child(line("Marked done without a result.")))
      .when(asks && sent, (el) => el.child(line("Sent. The bot is taking it from here.")))
      .when(asks && !sent, (el) => el
        .child(line(i.question || "A sub-agent is waiting for approval. Open it under Agents."))
        .when(Boolean(i.question), (el) => el.child(h_flex().gap(6).flex_wrap()
          .children(i.options.map((o, n) => this.button(t, `o-${n}-${i.file}`, o, (_e, cx) => this.answer(i, o, cx), n === 0).tooltip(o)))
          .child(this.button(t, `r-${i.file}`, "Reply…", (_e, cx) => { this.replyTo = i; this.reply.focus(); cx.notify(); }))))
        .when(this.replyTo?.file === i.file, (el) => el.child(h_flex().h(34).px(10).items_center().rounded(7).border_1().border_color(t.input).bg(t.canvas)
          .child(Input.new(this.reply).flex_1().h(32).text_size(13).text_color(t.foreground)))));
  }

  work(t, v) {
    const open = v.items.filter((i) => i.state !== "done" && i.state !== "canceled"), ended = v.items.filter((i) => !open.includes(i));
    return [
      ...(v.status === "blocked" ? [h_flex().flex_none().p(12).gap(8).items_center().rounded(10).border_1().border_color(t.blocked + "80").bg(t.surface).text_size(13)
        .child(icon("shield-alert", 14, t.blocked)).child(div().flex_1().child("The bot is waiting for your approval.")).child(this.button(t, "appr", "Show", (_e, cx) => cx.spawn(async (cx) => B.open(v.id, cx))))] : []),
      ...open.map((i) => this.card(t, i)),
      ...v.loose.map((k) => h_flex().flex_none().p(12).gap(8).items_center().rounded(10).border_1().border_color(t.border).bg(t.surface).text_size(13)
        .child(div().flex_1().min_w(0).truncate().child(k.name || k.address))
        .child(div().flex_none().text_size(12).text_color(t.muted).child("Untracked"))),
      ...(!open.length && !v.loose.length ? [v_flex().flex_none().py(28).gap(6).items_center().text_color(t.dim).child(icon("circle-check", 20, t.dim)).child(div().text_size(13).child(v.status === "off" ? "Start the bot and tell it what to do." : "No open work."))] : []),
      ...(ended.length ? [h_flex().id("ended").flex_none().h(28).gap(6).items_center().cursor_pointer().text_size(12.5).text_color(t.dim).hover((s) => s.text_color(t.foreground))
        .on_click((_e, cx) => { this.closed = !this.closed; cx.notify(); }).child(icon(this.closed ? "chevron-down" : "chevron-right", 13)).child(`Finished ${ended.length}`)] : []),
      ...(this.closed ? ended.slice(0, 30).map((i) => this.card(t, i)) : []),
    ];
  }

  // ---- Memory tab: Claude's own memory of this bot and of each of its projects ----------------

  /** Whose memory the tab shows: this bot, then its projects. */
  memSources(v) {
    return [{ key: v.memDir, label: "This bot", bot: true, look: v.look }, ...projectsOf(v.claude).map((p) => ({ key: memoryDir(home(), p), label: base(p) }))];
  }

  /** Reads when the tab opens on a bot, then watches its folders while the tab shows. Nothing while closed. */
  syncMemory(v, cx) {
    const dirs = v && this.tab === "memory" ? this.memSources(v).map((s) => s.key) : [];
    const want = dirs.length ? `${v.id}|${dirs.join("|")}` : null;
    if (want === this.memFor) return;
    for (const w of this.watches.values()) w.cancel();
    this.watches.clear();
    // Each time the tab opens, "new" counts from the last time it was looked at.
    if (want && (!this.memFor || v.id !== this.memBot)) this.seenAt = null;
    if (v?.id !== this.memBot) this.drill = null;
    this.memFor = want; this.memBot = want ? v.id : null;
    if (!want) return;
    cx.spawn(async (cx) => {
      if (this.seenAt === null) { const before = await M.look(v.id); this.seenAt = before || Date.now(); }
      this.reading = true; cx.notify();
      for (const d of dirs) { if (this.memFor !== want) return; await M.scan(d); cx.notify(); }
      this.reading = false; cx.notify();
      for (const d of dirs) this.watchMemory(d, want, cx);
    });
  }
  watchMemory(dir, want, cx) {
    cx.spawn(async (cx) => {
      while (this.memFor === want) {
        const w = watchFolder(dir);
        this.watches.set(dir, w);
        let paths;
        try { paths = await w; } catch { return; } // no such folder yet: looked at again next time the tab opens
        if (this.memFor !== want) return;
        await M.scan(dir, paths);
        cx.notify();
      }
    });
  }

  newBadge(t, n) {
    return div().flex_none().h(18).px(6).flex().items_center().rounded(9).bg(t.done + "33").text_color(t.done).text_size(11).font_semibold().child(n > 1 ? `${n} new` : "new");
  }

  /** One memory: click opens its file; the line under the pointer ends with an arrow. */
  memLine(t, key, i, sub, isNew) {
    const hot = this.hov === key;
    return h_flex().id(key).flex_none().px(8).py(6).gap(8).items_start().rounded(7).cursor_pointer().when(hot, (el) => el.bg(t.hover))
      .on_hover((h, cx) => { if (h) this.hov = key; else if (this.hov === key) this.hov = null; cx.notify(); })
      .tooltip(i.title).on_click(() => openFile(i.file))
      .child(v_flex().flex_1().min_w(0)
        .child(h_flex().gap(6).items_center().child(div().min_w(0).truncate().text_size(13).text_color(t.foreground).child(i.title)).when(isNew, (el) => el.child(this.newBadge(t, 1))))
        .child(div().truncate().text_size(12).text_color(t.dim).child(sub)))
      .when(hot, (el) => el.child(div().pt(2).child(icon("external", 13, t.done))));
  }

  /** The bot or one project: how many it remembers, how many are new, when it last learned. Click to see them all. */
  sourceRow(t, s, seen, now, extra) {
    const n = s.items.length, fresh = s.items.filter((i) => i.at > seen).length;
    return h_flex().id(`ms-${s.key}`).flex_none().h(36).px(8).gap(9).items_center().rounded(7).cursor_pointer().text_size(13).hover((el) => el.bg(t.hover))
      .on_click((_e, cx) => { this.drill = s.key; this.find.set_value(""); cx.notify(); })
      .child(s.bot ? face(s.look, 22) : badge(s.label))
      .child(div().min_w(0).truncate().font_medium().child(s.label))
      .when(fresh > 0, (el) => el.child(this.newBadge(t, fresh))).child(div().flex_1())
      .child(div().flex_none().text_size(12).text_color(t.dim).child(n ? `${n} · ${ago(s.items[0].at, now) || "—"}` : "none yet"))
      .when(Boolean(extra), (el) => el.child(extra));
  }

  /** Everything one source remembers, newest first, with a search. */
  memoryList(t, s, seen, now) {
    const q = this.find.value().trim().toLowerCase();
    const shown = q ? s.items.filter((i) => i.title.toLowerCase().includes(q) || i.name.toLowerCase().includes(q)) : s.items;
    return [
      h_flex().id("m-back").flex_none().h(34).px(4).gap(8).items_center().rounded(7).cursor_pointer().text_size(13).hover((el) => el.bg(t.hover))
        .on_click((_e, cx) => { this.drill = null; cx.notify(); })
        .child(icon("chevron-left", 14, t.muted)).child(div().min_w(0).truncate().font_semibold().child(s.label)).child(div().flex_1())
        .child(div().flex_none().text_size(12).text_color(t.dim).child(`${s.items.length} memor${s.items.length === 1 ? "y" : "ies"}`))
        .when(s.items.length > 0, (el) => el.child(this.link(t, "m-index", "MEMORY.md", "Open Claude's index of these memories", `${s.key}/MEMORY.md`))),
      h_flex().flex_none().h(30).px(10).gap(8).mb(4).items_center().rounded(7).border_1().border_color(t.border).bg(t.surface)
        .child(icon("search", 13, t.dim)).child(Input.new(this.find).flex_1().h(28).text_size(12.5).text_color(t.foreground)),
      ...shown.slice(0, 300).map((i) => this.memLine(t, `ml-${i.file}`, i, ago(i.at, now) || i.name, i.at > seen)),
      ...(shown.length ? [] : [div().flex_none().py(12).text_size(12.5).text_color(t.dim).child(q ? "Nothing matches." : "Nothing remembered yet.")]),
    ];
  }

  /** Small text that opens a file, inside a row that does something else on click. */
  link(t, id, label, tip, path) {
    return div().id(id).flex_none().text_size(12).text_color(t.muted).cursor_pointer().hover((el) => el.text_color(t.foreground)).tooltip(tip)
      .on_click((_e, cx) => { cx.stop_propagation(); openFile(path); }).child(label);
  }

  memory(t, v) {
    const now = Date.now(), seen = this.seenAt ?? Infinity;
    const sources = this.memSources(v).map((s) => ({ ...s, items: M.entries(s.key) }));
    const open = this.drill && sources.find((s) => s.key === this.drill);
    if (open) return this.memoryList(t, open, seen, now);
    const [bot, ...projects] = sources;
    const used = projects.filter((s) => s.items.length).sort((a, b) => b.items[0].at - a.items[0].at);
    const empty = projects.filter((s) => !s.items.length);
    const recent = newest(sources, 3);
    const label = (text) => div().flex_none().mt(6).mb(2).px(2).text_size(12).text_color(t.dim).child(text);
    const note = (text) => div().flex_none().px(8).py(6).text_size(12.5).text_color(t.dim).child(text);
    return [
      label("Just learned"),
      ...recent.map((i) => this.memLine(t, `mr-${i.file}`, i, `${i.from} · ${ago(i.at, now)}`, i.at > seen)),
      ...(recent.length ? [] : [note(this.reading ? "Reading…" : "Nothing yet. Claude saves what it learns by itself.")]),
      label(projects.length ? `This bot and ${projects.length} project${projects.length > 1 ? "s" : ""}` : "This bot"),
      this.sourceRow(t, bot, seen, now, this.link(t, "m-claude", "CLAUDE.md", "Open who it is and its projects", `${B.dirOf(v.id)}/CLAUDE.md`)),
      ...used.map((s) => this.sourceRow(t, s, seen, now)),
      ...(empty.length ? [note(`No memories yet: ${empty.map((s) => s.label).join(", ")}`)] : []),
    ];
  }

  workPanel(t, cx) {
    const all = B.list(), here = B.shownBot();
    if (here && here !== this.here) { this.id = here; this.replyTo = null; this.said = null; }
    this.here = here;
    if (!B.get(this.id)) this.id = all[0]?.id ?? null;
    const v = this.id ? B.view(this.id) : null;
    if (!checking()) this.syncMemory(v, cx);
    if (!v) return v_flex().size_full().bg(t.canvas).items_center().justify_center().gap(10).text_color(t.dim).child(icon("bot-message-square", 24, t.dim)).child(div().text_size(13).child("No bots yet.")).child(this.button(t, "first", "New bot", () => newBot(), true));
    const seg = (id, label) => div().id(`seg-${id}`).h(26).px(10).flex().items_center().rounded(6).cursor_pointer().text_size(12.5).text_color(this.tab === id ? t.foreground : t.muted).when(this.tab === id, (el) => el.bg(t.raised))
      .on_click((_e, cx) => { this.tab = id; cx.notify(); }).child(label);
    const off = v.status === "off", color = v.status === "blocked" ? t.blocked : v.status === "working" ? t.working : t.dim;
    const go = (fresh) => (_e, cx) => { cx.spawn(async (cx) => { await B.open(v.id, cx, fresh); cx.notify(); }); cx.notify(); };
    return v_flex().size_full().min_h(0).bg(t.canvas).text_color(t.foreground)
      .child(h_flex().flex_none().h(44).px(12).gap(6).items_center().border_b(1).border_color(t.border)
        .child(div().id("hd-face").relative().cursor_pointer().tooltip("Change its picture").on_click(() => pictureOf(v.id))
          .child(face(v.look, 26)).child(div().absolute().right(-2).bottom(-2).size(9).rounded(5).border_2().border_color(t.canvas).bg(color)))
        .when(this.naming === v.id, (el) => el.child(h_flex().w(200).h(28).px(8).items_center().rounded(6).border_1().border_color(t.accent).bg(t.surface)
          .on_key_down((e, cx) => { if (e.key === "escape") { this.renamed(cx, false); cx.stop_propagation(); } })
          .child(Input.new(this.editName).flex_1().h(26).text_size(13).text_color(t.foreground))))
        .when(this.naming !== v.id, (el) => el.child(div().id("hd-name").min_w(0).truncate().px(4).py(2).rounded(5).cursor_text().text_size(13).font_semibold().hover((s) => s.bg(t.hover)).tooltip("Rename")
          .on_click((_e, cx) => { this.naming = v.id; this.editName.set_value(v.name); this.editName.focus(); cx.notify(); }).child(v.name)))
        .child(div().flex_1()).child(seg("work", v.needs ? `Tasks ${v.needs}` : "Tasks")).child(seg("memory", "Memory"))
        .when(off, (el) => el.child(this.button(t, "start", B.isStarting(v.id) ? "Starting…" : "Start", go(false), true)))
        .when(!off, (el) => el.child(this.small(t, "fresh", this.asking ? "check" : "refresh", this.asking ? "Click again: end this conversation and start a new one" : "New conversation (memory stays)", (e, cx) => {
          if (this.asking) { this.asking = false; go(true)(e, cx); return; }
          this.asking = true; cx.notify(); cx.timer.after(3000, (cx) => { this.asking = false; cx.notify(); });
        }))))
      .child(v_flex().id("bot-body").flex_1().min_h(0).p(12).gap(8).overflow_y_scrollbar().children(this.tab === "work" ? this.work(t, v) : this.memory(t, v)));
  }

  listPart(t) {
    const here = B.shownBot();
    return v_flex().size_full().min_h(0).p(8).gap(1).bg(t.chrome ?? t.surface)
      .child(h_flex().flex_none().h(28).px(8).items_center().text_size(12.5).text_color(t.dim).child(div().flex_1().child("Bots")).child(this.small(t, "l-new", "plus", "New bot", () => newBot())))
      .children(B.list().map((b) => {
        const v = B.view(b.id);
        return h_flex().id(`l-${b.id}`).flex_none().h(34).px(8).gap(8).items_center().rounded(7).cursor_pointer().text_size(13).when(here === b.id, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => cx.spawn(async (cx) => B.open(b.id, cx)))
          .on_mouse_down("right", () => botMenu(b.id))
          .child(face(b.look, 22)).child(div().flex_1().min_w(0).truncate().child(b.name))
          .when(v.needs > 0, (el) => el.child(div().flex_none().text_size(12).text_color(t.blocked).child("Needs you")));
      }));
  }

  dialog(t) {
    const close = () => closeOverlay(props().overlay);
    const make = (_e, cx) => {
      if (this.busy) return;
      if (!this.name.value().trim()) { this.error = "Give it a name."; cx.notify(); return; }
      this.busy = true; this.error = null; cx.notify();
      cx.spawn(async (cx) => {
        try {
          const id = await B.create({ name: this.name.value(), purpose: this.purpose.value(), projects: this.projects, limit: this.limit, ...this.look });
          setShared("herdr-claude-bot.open", { id, at: Date.now() });
          close();
        } catch (e) { this.busy = false; this.error = String(e?.message ?? e); cx.notify(); }
      });
    };
    const light = (key) => (_e, cx) => { this.lit = key; cx.notify(); };
    const name = this.name.value().trim(), purpose = this.purpose.value().trim();
    const label = (text) => div().mt(4).text_size(11.5).font_medium().text_color(t.dim).child(text);
    const field = (state) => h_flex().h(34).px(10).items_center().rounded(7).border_1().border_color(t.border).bg(t.surface).child(Input.new(state).flex_1().h(32).text_size(13).text_color(t.foreground));
    const project = (p, n) => h_flex().id(`p-${n}`).h(40).px(10).gap(9).items_center().rounded(7).bg(t.surface).text_size(13).on_click(light("projects"))
      .child(badge(base(p))).child(v_flex().flex_1().min_w(0).child(div().truncate().font_medium().child(base(p))).child(div().truncate().text_size(11.5).text_color(t.dim).child(p)))
      .child(this.small(t, `rm-${n}`, "x", "Remove", (_e, cx) => { this.projects.splice(n, 1); this.lit = "projects"; cx.notify(); }));
    const step = (id, text, by) => div().id(id).w(22).h_full().flex().items_center().justify_center().cursor_pointer().text_color(t.muted).hover((s) => s.text_color(t.foreground))
      .on_click((_e, cx) => { this.limit = Math.min(9, Math.max(1, this.limit + by)); this.lit = "limit"; cx.notify(); }).child(text);
    const left = v_flex().flex_1().min_w(0)
      .child(h_flex().px(16).pt(16).pb(4).gap(12).items_center()
        .child(div().id("nb-face").relative().cursor_pointer().tooltip("Pick its picture").on_click((_e, cx) => { this.picking = !this.picking; cx.notify(); })
          .child(face(this.look, 44)).child(div().absolute().right(-4).bottom(-4).size(18).rounded(9).bg(t.raised).border_1().border_color(t.border).flex().items_center().justify_center().child(icon("pencil", 10, t.foreground))))
        .child(v_flex().min_w(0).child(div().truncate().text_size(15).font_semibold().child(name || "New bot"))
          .child(div().truncate().text_size(12).text_color(t.dim).child(purpose.split("\n")[0] || "Plans work, hands it to sub-agents and checks it."))))
      .when(Boolean(this.picking), (el) => el.child(div().mx(16).mt(8).p(12).rounded(10).border_1().border_color(t.border).bg(t.surface)
        .child(this.picker(t, this.look, (change, cx) => { this.look = { ...this.look, ...change }; if (change.avatar) this.picking = false; cx.notify(); }))))
      .child(v_flex().px(16).py(12).gap(8)
        .child(label("NAME")).child(field(this.name))
        .child(label("WHAT IT IS FOR")).child(div().px(10).py(6).rounded(7).border_1().border_color(t.border).bg(t.surface).child(Textarea.new(this.purpose).w_full().text_size(13).text_color(t.foreground)))
        .child(label("PROJECTS"))
        .children(this.projects.map(project))
        .child(h_flex().id("add").h(34).px(10).gap(8).items_center().rounded(7).border_1().border_dashed().border_color(t.border).cursor_pointer().text_size(13).text_color(t.muted)
          .hover((s) => s.text_color(t.foreground).bg(t.hover))
          .on_click((_e, cx) => { this.lit = "projects"; cx.spawn(async (cx) => { const p = await pickFolder({ prompt: "Add" }); if (p && !this.projects.includes(p)) this.projects.push(p); cx.notify(); }); })
          .child(icon("plus", 14)).child("Add a folder…"))
        .child(label("SUB-AGENTS AT ONCE"))
        .child(h_flex().child(h_flex().h(24).px(2).gap(4).items_center().rounded(6).border_1().border_color(t.border).text_size(13)
          .child(step("lim-", "−", -1)).child(div().w(14).flex().justify_center().child(String(this.limit))).child(step("lim+", "+", 1)))));
    return v_flex().id("bot-new").w_full().rounded(12).border_1().border_color(t.input).bg(t.popover).text_color(t.foreground).overflow_hidden()
      .on_key_down((e, cx) => { if (e.key === "escape") close(); else if (e.key === "enter" && (e.modifiers?.control || e.modifiers?.platform)) make(e, cx); })
      .child(h_flex().h(48).px(16).gap(8).items_center().border_b(1).border_color(t.border).text_size(14).font_medium().child(icon("bot-message-square", 15, t.muted)).child("New bot").child(div().flex_1()).child(this.small(t, "bx", "x", "Close", close)))
      .child(h_flex().items_start().child(left).child(this.preview(t, name, purpose)))
      .child(h_flex().h(56).px(16).gap(10).items_center().border_t(1).border_color(t.border)
        .child(div().flex_1().min_w(0).truncate().text_size(this.error ? 12 : 11.5).text_color(this.error ? t.blocked : t.dim).when(!this.error, (el) => el.font_family(mono()))
          .child(this.error ?? `~/.herdr-claude-bot/bots/${slug(name) || "bot"}`))
        .child(this.button(t, "cancel", "Cancel", close))
        .child(this.button(t, "make", this.busy ? "Making…" : "Make and start", make, true)));
  }

  /** The CLAUDE.md the new bot starts with, as it will be written; the part being filled in is lit. */
  preview(t, name, purpose) {
    const text = starterClaude({ name: name || "Name", purpose, projects: this.projects, limit: this.limit }).replace(/\n+$/, "");
    const [head, ...sections] = text.split(/\n(?=## )/);
    const [title, ...rest] = head.split("\n");
    const parts = [["name", title], ["purpose", rest.join("\n").trim()], ...sections.map((s) => [/^## Projects/.test(s) ? "projects" : "limit", s.trim()])];
    return v_flex().w(320).flex_none().self_stretch().border_l(1).border_color(t.border).bg(t.surface)
      .child(h_flex().h(36).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border).text_size(12.5).text_color(t.muted)
        .child(icon("file-text", 14, t.muted)).child("CLAUDE.md").child(div().flex_1()).child(div().text_size(11.5).text_color(t.dim).child("what the bot reads first")))
      .child(v_flex().px(14).py(12).gap(10).text_size(12)
        .children(parts.map(([key, body]) => v_flex().px(12).mx(-14).py(2).border_l(2).font_family(mono()).border_color(this.lit === key ? t.accent : "#00000000").when(this.lit === key, (el) => el.bg(t.accent + "1f"))
          // Blank lines are left out: the gaps between parts stand for them. What it is for wraps; paths are cut.
          .children(body.split("\n").filter(Boolean).map((l) => div().min_h(18).when(key !== "purpose", (el) => el.truncate()).text_color(/^#/.test(l) ? t.foreground : t.muted).when(/^#/.test(l), (el) => el.font_semibold()).child(l)))))
        .child(div().text_size(11.5).text_color(t.dim).child("Change it later by telling the bot.")));
  }

  menu(t) {
    const id = props().id, close = () => closeOverlay(props().overlay);
    const row = (key, name, label, color, act) => h_flex().id(key).h(30).px(9).gap(10).items_center().rounded(6).cursor_pointer().text_color(color ?? t.foreground).hover((s) => s.bg(t.hover))
      .on_click(() => { act(); close(); }).child(icon(name, 14, color ?? t.muted)).child(label);
    return v_flex().id("bot-menu").w_full().p(5).gap(1).rounded(10).bg(t.popover).text_size(13).track_focus(this.handle)
      .on_key_down((e) => { if (e.key === "escape") close(); })
      .child(row("bm-show", "external", "Show", null, () => setShared("herdr-claude-bot.open", { id, at: Date.now() })))
      .child(row("bm-rename", "pencil", "Rename…", null, () => renameOf(id)))
      .child(row("bm-picture", "image", "Change picture…", null, () => pictureOf(id)))
      .child(row("bm-remove", "trash", "Remove…", t.ansi1, () => openOverlay({ mod: "herdr-claude-bot", kind: "dialog", frame: "none", width: 440, props: { part: "remove", id } })));
  }

  pictureDialog(t) {
    const id = props().id, b = B.get(id), close = () => closeOverlay(props().overlay);
    const pick = (change, cx) => cx.spawn(async (cx) => {
      try { await B.update(id, change); } catch (e) { this.error = String(e?.message ?? e); }
      cx.notify();
    });
    return v_flex().id("bot-picture").w_full().rounded(12).border_1().border_color(t.input).bg(t.popover).text_color(t.foreground).overflow_hidden().track_focus(this.handle)
      .on_key_down((e) => { if (e.key === "escape" || e.key === "enter") close(); })
      .child(h_flex().h(48).px(16).gap(10).items_center().border_b(1).border_color(t.border).text_size(14).font_medium()
        .when(Boolean(b), (el) => el.child(face(b.look, 26))).child(div().flex_1().min_w(0).truncate().child(b ? b.name : this.ready ? "This bot is gone." : "One moment…"))
        .child(this.small(t, "px", "x", "Close", close)))
      .when(Boolean(b), (el) => el.child(div().p(16).child(this.picker(t, b.look, pick))))
      .child(h_flex().h(52).px(16).gap(10).items_center().border_t(1).border_color(t.border)
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(this.error ? t.blocked : t.dim).child(this.error ?? "It changes at once."))
        .child(this.button(t, "pd", "Done", close, true)));
  }

  saveName(cx) {
    const id = props().id, name = this.newName.value().trim();
    if (!name || this.busy) return;
    this.busy = true; cx.notify();
    cx.spawn(async (cx) => {
      try { await B.update(id, { name }); closeOverlay(props().overlay); }
      catch (e) { this.busy = false; this.error = String(e?.message ?? e); cx.notify(); }
    });
  }

  renameDialog(t) {
    const b = B.get(props().id), close = () => closeOverlay(props().overlay);
    return v_flex().id("bot-rename").w_full().rounded(12).border_1().border_color(t.input).bg(t.popover).text_color(t.foreground).overflow_hidden()
      .on_key_down((e) => { if (e.key === "escape") close(); })
      .child(h_flex().px(16).pt(16).pb(10).gap(10).items_center().text_size(14).font_medium()
        .when(Boolean(b), (el) => el.child(face(b.look, 26))).child(b || !this.ready ? "Rename" : "This bot is gone."))
      .child(div().px(16).child(h_flex().h(34).px(10).items_center().rounded(7).border_1().border_color(t.accent).bg(t.surface)
        .child(Input.new(this.newName).flex_1().h(32).text_size(13).text_color(t.foreground))))
      .child(div().px(16).pt(6).text_size(12).text_color(this.error ? t.blocked : t.dim).child(this.error ?? "Its folder keeps its name."))
      .child(h_flex().h(56).px(16).gap(8).items_center().justify_end()
        .child(this.button(t, "rn-cancel", "Cancel", close))
        .child(this.button(t, "rn-save", this.busy ? "Saving…" : "Save", (_e, cx) => this.saveName(cx), true)));
  }

  removeDialog(t) {
    const id = props().id, b = B.get(id), close = () => closeOverlay(props().overlay);
    const running = b ? B.runningFor(id) : [];
    const go = (_e, cx) => {
      if (this.busy || !b) return;
      this.busy = true; this.error = null; cx.notify();
      cx.spawn(async (cx) => {
        try { await B.remove(id); notify({ title: `${b.name} removed`, body: "Its folder is in ~/.herdr-claude-bot/trash.", level: "success" }); close(); }
        catch (e) { this.busy = false; this.error = String(e?.message ?? e); cx.notify(); }
      });
    };
    const line = (text) => div().text_size(13).text_color(t.muted).child(text);
    return v_flex().id("bot-remove").w_full().rounded(12).border_1().border_color(t.input).bg(t.popover).text_color(t.foreground).overflow_hidden().track_focus(this.handle)
      .on_key_down((e) => { if (e.key === "escape" && !this.busy) close(); })
      .child(v_flex().px(18).py(16).gap(8)
        .child(div().text_size(15).font_semibold().child(b ? `Remove ${b.name}?` : this.ready ? "This bot is already gone." : "One moment…"))
        .when(Boolean(b), (el) => el.child(line("Its conversation ends and its folder (CLAUDE.md and work) moves to ~/.herdr-claude-bot/trash. Your projects stay as they are.")))
        .when(running.length > 0, (el) => el.child(div().text_size(13).text_color(t.blocked).child(`Still running, and will keep running: ${running.slice(0, 6).join(", ")}${running.length > 6 ? ` and ${running.length - 6} more` : ""}`))))
      .child(h_flex().h(56).px(16).gap(8).items_center().border_t(1).border_color(t.border)
        .child(div().flex_1().min_w(0).text_size(12).text_color(t.blocked).child(this.error ?? ""))
        .child(this.button(t, "rm-cancel", b ? "Cancel" : "Close", () => { if (!this.busy) close(); }))
        .when(Boolean(b), (el) => el.child(div().id("rm-go").h(28).px(11).flex().flex_none().items_center().rounded(7).cursor_pointer().text_size(12.5).font_semibold().bg(t.blocked + "26").text_color(t.blocked)
          .hover((s) => s.opacity(0.88)).on_click(go).child(this.busy ? "Removing…" : "Remove"))));
  }

  render(cx) {
    const t = theme();
    if (this.part === "new") return this.dialog(t);
    if (this.part === "menu") return this.menu(t);
    if (this.part === "remove") return this.removeDialog(t);
    if (this.part === "picture") return this.pictureDialog(t);
    if (this.part === "rename") return this.renameDialog(t);
    // A bot another mod asked for: handled after this frame.
    const want = checking() ? null : B.takeOpen();
    if (want) cx.spawn(async (cx) => { await B.tick(this, cx, true); await B.open(want, cx); });
    return this.part === "engine" ? div() : this.part === "list" ? this.listPart(t) : this.workPanel(t, cx);
  }
}
