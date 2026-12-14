// Chat mode's foot: the composer (T3's: 16 px corners, 28 px chips, a 32 px send button), the
// drawers that grow from its top edge (the / and @ menus, Claude's question), the cards that pop
// up over a chip (model and effort, permission mode, usage), and what stands at the end of the timeline with buttons on it, so outside the
// virtual list: the permission waiting on a tool, the plan to approve, the queued messages.
// Drawing only: every handler calls back into the view (main.js).
import { div, svg, PathBuilder } from "gpui-kit";
import { v_flex, h_flex, Textarea, Input, Popup } from "gpui-base";
import { icon, ICON } from "./ui.js";
import { shortPath } from "./text.js";
import { isFileToken } from "./content.js";
import { theme, settings } from "herdr";
import { stepX } from "./menus.js";
import { mix } from "./mermaid.js";
import { LOOK } from "./look.js";
const { color: K, radius: R, size: S, space: SP, motion: M, width: PW } = LOOK;
import { MONO, C, fs, lh, markdown, TS } from "./timeline.js";
import { level, tokens, clock, countdown } from "./meter.js";

const kbd = (t, s) => div().flex_none().px(4).min_w(18).h(16).rounded(R.xs).border_1().border_b_2().border_color(t.input)
  .text_size(TS.tiny()).text_color(t.muted).flex().items_center().justify_center().child(s);
const spinnerIcon = (size, color) => svg(ICON("spinner")).size(size).flex_none().text_color(color).spin(900);
const MODES = { default: ["Ask first", "lock"], acceptEdits: ["Accept edits", "pen-line"], auto: ["Auto", "shield-check"], plan: ["Plan", "list-todo"], bypassPermissions: ["Full access", "shield-off"] };

/** A drawer's frame: inset 22 px, top corners 16, its bottom hidden 17 px behind the composer.
 *  It comes in as T3's popovers do, here with opacity and a 4 px rise (no scale in Herdr). */
function drawerFrame(view, t, id, children) {
  const on = view.drawerOn === id;
  return div().id(`drawer-${id}`).relative().mx(22).mb(-17).top(on ? 0 : M.rise).opacity(on ? 1 : 0)
    .transition("opacity", M.fade).spring("top", M.pop)
    .child(v_flex().w_full().pt(6).px(4).pb(23).rounded_t(R.md).shadow_lg().border_1().border_b_0().border_color(K.lineStrong).bg(t.popover).children(children));
}

/** A chip's card (ChatGPT's): popped up right over its chip and lined up with it (gpui's Popup,
 *  which draws it above everything and keeps it inside the window), as wide as it needs. It fades
 *  in with a 6 px rise; a press outside it closes it (`close`), as does Esc (main.js keyDown). */
function popCard(t, id, on, width, kids, close) {
  return div().pb(6).child(v_flex().id(`pop-${id}`).relative().top(on ? 0 : M.rise).opacity(on ? 1 : 0)
    .transition("opacity", M.fade).spring("top", M.pop)
    .w(width).p(SP.cardPad).rounded(R.card).bg(t.popover).border_1().border_color(K.lineStrong).shadow_lg()
    .on_mouse_down_out((_e, cx) => close(cx)).children(kids));
}

/** A chip with its card: `card` (or null, closed) pinned above it, its left edge on the chip's for a
 *  chip on the left of the composer, its right edge for one on the right. */
const withCard = (id, chipEl, card, right = false) =>
  Popup.new(`popup-${id}`, chipEl).anchor(right ? "bottom_right" : "bottom_left").when(Boolean(card), (p) => p.content(card));

/** After ↑ or ↓ moved the choice: the menu's list scrolls to its row (a child index). */
function keepInView(view, row) {
  if (!view.menuJump || !view.menuScroll) return;
  view.menuJump = false;
  view.menuScroll.scroll_to_item(row);
}

/** The / menu: commands, then skills; each row a name, its argument hint, what it does, where
 *  it comes from, and "Opens in terminal" for those that draw a screen there. */
export function slashMenu(view, t) {
  const m = view.menu;
  const rows = [];
  let lastGroup = null, chosen = 0;
  m.items.forEach((c, i) => {
    const group = c.loose ? "Mentioned in the description" : c.skill ? "Skills" : "Commands";
    if (group !== lastGroup) { rows.push(div().px(12).pt(lastGroup ? 8 : 6).pb(4).text_size(TS.tiny()).text_color(t.dim).child(group)); lastGroup = group; }
    const on = i === m.at;
    if (on) chosen = rows.length;
    const q = m.query.toLowerCase();
    const at = q ? c.name.toLowerCase().indexOf(q) : -1;
    const name = at >= 0
      ? [div().child("/" + c.name.slice(0, at)), div().text_color(t.accent).child(c.name.slice(at, at + q.length)), div().child(c.name.slice(at + q.length))]
      : [div().child("/" + c.name)];
    const term = c.terminal || view.p.commands.opensInTerminal(c.name, "");
    rows.push(h_flex().id(`mi-${i}`).h(S.row).flex_none().px(SP.menuX).gap(SP.row).items_center().rounded(R.menuRow).cursor_pointer()
      .when(on, (h) => h.bg(t.selected)).hover((s) => s.bg(t.hover)).active((s) => s.bg(t.selected))
      .on_click((_e, cx) => view.pickMenu(i, cx))
      .child(icon(c.skill ? "sparkles" : "terminal", 14, on ? t.muted : t.dim))
      .child(h_flex().flex_none().max_w(260).overflow_hidden().text_size(TS.ui()).font_weight(500).text_color(t.foreground).children(name))
      .when(Boolean(c.hint), (h) => h.child(div().flex_none().max_w(160).truncate().font_family(MONO()).text_size(TS.tiny()).text_color(t.dim).child(c.hint)))
      .child(div().flex_1().min_w(0).truncate().text_size(TS.meta()).text_color(on ? t.muted : t.dim).child(c.description))
      .when(term, (h) => h.child(h_flex().flex_none().h(20).px(7).gap(4).rounded(R.full).bg(`${t.working}1a`).text_size(TS.tiny()).text_color(t.working)
        .child(icon("terminal", 12, t.working)).child("Opens in terminal")))
      .when(!term && c.source !== "Built-in", (h) => h.child(div().flex_none().h(20).px(7).rounded(R.full).bg(t.hover).text_size(TS.tiny()).text_color(t.muted)
        .flex().items_center().child(c.source))));
  });
  if (!m.items.length) rows.push(div().px(20).pt(14).pb(28).text_size(TS.meta()).text_color(t.dim).child(view.catalogLoading ? "Loading commands…" : m.inline ? "No matching skill (commands work only at the start)." : "No matching command."));
  // Reserve the count before laying out the hints. Very narrow panes use a second line.
  const width = view.mw / fs(14) * 14;
  const small = width < 610, compact = width < 425;
  const count = small ? `${m.items.length} / ${m.total ?? m.items.length}`
    : `${m.inline ? "Skills only" : `${m.total} commands`} · ${m.items.length} match${m.items.length === 1 ? "" : "es"}`;
  const hint = (key, label) => h_flex().flex_none().gap(4).child(kbd(t, key))
    .when(!compact, (h) => h.child(label));
  rows.push(h_flex().w_full().flex_none().px(10).pt(6).pb(2).gap(small ? 6 : 12).flex_wrap().text_size(TS.tiny()).text_color(t.muted)
    .child(h_flex().flex_none().gap(4).child(kbd(t, "↑")).child(kbd(t, "↓")).when(!small, (h) => h.child("choose")))
    .child(hint("Tab", m.inline ? "insert" : "complete"))
    .when(!m.inline, (h) => h.child(hint("Enter", "run")))
    .child(hint("Esc", "close"))
    .child(div().flex_1()).child(div().flex_none().whitespace_nowrap().child(count)));
  keepInView(view, chosen);
  return drawerFrame(view, t, "slash", [v_flex().id("slash-list").max_h(288).overflow_y_scroll().track_scroll(view.menuScroll).children(rows.slice(0, -1)), rows.at(-1)]);
}

/** The @ menu: files of the folder, by name. */
export function atMenu(view, t) {
  const m = view.menu;
  const rows = m.items.map((p, i) => {
    const on = i === m.at;
    const slash = p.lastIndexOf("/");
    return h_flex().id(`fi-${i}`).h(S.row).flex_none().px(SP.menuX).gap(SP.row).items_center().rounded(R.menuRow).cursor_pointer()
      .when(on, (h) => h.bg(t.selected)).hover((s) => s.bg(t.hover)).active((s) => s.bg(t.selected))
      .on_click((_e, cx) => view.pickMenu(i, cx))
      .child(icon("file", 14, t.dim))
      .child(div().flex_none().text_size(TS.meta()).font_weight(500).text_color(t.foreground).child(p.slice(slash + 1)))
      .child(div().flex_1().min_w(0).truncate().text_size(TS.meta()).text_color(t.dim).child(slash > 0 ? p.slice(0, slash) : ""));
  });
  if (!rows.length) rows.push(div().px(20).pt(14).pb(28).text_size(TS.meta()).text_color(t.dim).child(view.filesLoading ? "Listing files…" : "No matching file."));
  keepInView(view, m.at);
  return drawerFrame(view, t, "at", [div().px(12).pt(6).pb(4).text_size(TS.tiny()).text_color(t.dim).child("Files"),
    v_flex().id("at-list").max_h(288).overflow_y_scroll().track_scroll(view.menuScroll).children(rows)]);
}

/** An effort's name as the chip and the card say it: "Medium", "Xhigh". */
export const effortName = (l) => (l === "xhigh" ? "xHigh" : l ? l[0].toUpperCase() + l.slice(1) : "");
export const EFFORT_TRACK = PW.effort - 2 - 2 * 14;      // the slider's width inside its card (14 px padding)
const TRACK = EFFORT_TRACK;

/** The model chip's card (ChatGPT's, the mock-up's direction B): a centred button, the effort
 *  (accent, bold) over "Opus 5.5 ›", that turns the card to the model list; then the effort
 *  slider, drawn here: a 30 px pill track, the accent fill up to a white 24 px knob, a 4 px dot
 *  per level the model has, each level's name centred under its dot, the current one lit. The fill
 *  and the knob spring natively; a press, a drag (main.js effortDown / Move / Up) or ← → moves it,
 *  and it is typed as /effort once, when let go or when the keys rest. */
export function pickMenu(view, t) {
  const m = view.menu;
  const on = m.pageOn !== false;
  const page = (kids) => v_flex().id(`mdl-${m.page}`).relative().left(on ? 0 : m.page === "list" ? M.rise : -M.rise).opacity(on ? 1 : 0)
    .transition("opacity", M.fade).spring("left", M.pop).children(kids);
  if (m.page === "list") {
    const rows = m.items.map((x, i) => h_flex().id(`pk-${i}`).h(S.row).flex_none().px(SP.menuX).gap(SP.row).items_center().rounded(R.menuRow).cursor_pointer()
      .when(i === m.at, (h) => h.bg(t.selected)).hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => view.pickMenu(i, cx))
      .child(div().w(14).flex_none().child(x.current ? icon("check", 14, t.foreground) : div()))
      .child(div().flex_none().text_size(TS.ui()).text_color(t.foreground).child(x.label))
      .child(div().flex_1().min_w(0).truncate().text_size(TS.meta()).text_color(t.dim).child(x.description ?? "")));
    return popCard(t, m.kind, view.drawerOn === m.kind, PW.effort, [page([
      h_flex().id("mdl-back").h(S.row).flex_none().px(8).gap(4).items_center().rounded(R.sm).cursor_pointer().text_size(TS.meta()).text_color(t.muted)
        .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => view.modelPage("slider", cx))
        .child(icon("chevron-left", 14, t.dim)).child("Back"),
      ...rows,
      div().px(12).pt(6).pb(6).text_size(TS.tiny()).text_color(t.dim).child("Sent as a command: it also becomes the default for new sessions, as in the terminal."),
    ])], (cx) => view.closeMenu(cx, true));
  }
  const levels = m.efforts ?? [];
  const n = levels.length, at = Math.max(0, Math.min(n - 1, m.eff ?? 0));
  const model = m.picked || view.line?.model || m.items.find((x) => x.current)?.label || "Model";
  const head = h_flex().w_full().justify_center().mb(12).child(v_flex().id("mdl-head").items_center().px(10).py(4).rounded(R.sm).cursor_pointer()
    .hover((s) => s.bg(t.hover)).on_click((_e, cx) => view.modelPage("list", cx))
    .child(div().text_size(TS.body()).font_weight(600).text_color(t.accent).child(effortName(levels[at] ?? m.effort) || "Effort"))
    .child(div().mt(2).text_size(TS.ui()).text_color(t.muted).child(`${model} ›`)));
  const x = (i) => stepX(i, n, TRACK);
  const z = settings().zoom || 1;
  const lx = (e) => (e.local_position?.x ?? 0) / z;
  const lit = mix("#ffffff", 0.6, t.accent);
  const track = div().id("eff-track").relative().w(TRACK).h(30).flex_none().rounded(R.full).bg(t.raised).cursor_pointer()
    .on_mouse_down("left", (e, cx) => view.effortDown(lx(e), cx))
    .on_window_mouse_move((e, cx) => view.effortMove(lx(e), cx))
    .on_window_mouse_up("left", (_e, cx) => view.effortUp(cx))
    .child(div().id("eff-fill").absolute().left(0).top(0).h(30).rounded(R.full).bg(t.accent).w(x(at) + 15).spring("width", M.thumb))
    .children(levels.map((_l, i) => div().absolute().top(13).left(x(i) - 2).size(4).rounded(R.full).bg(i <= at ? lit : t.dim)))
    .child(div().id("eff-thumb").absolute().top(3).left(x(at) - 12).size(24).rounded(R.full).bg("#ececef").shadow_sm().spring("left", M.thumb));
  const names = div().relative().w(TRACK).h(16).mt(6)
    .children(levels.map((l, i) => div().id(`eff-n-${l}`).absolute().top(0).left(x(i) - 30).w(60).flex().justify_center()
      .text_size(TS.tiny()).text_color(t.foreground).font_weight(i === at ? 600 : 400).opacity(i === at ? 1 : 0.45).transition("opacity", M.fade)
      .cursor_pointer().on_click((_e, cx) => { m.eff = i; view.applyEffort(i, cx); }).child(effortName(l))));
  return popCard(t, m.kind, view.drawerOn === m.kind, PW.effort, [page([
    v_flex().px(10).py(10).child(head)
      .when(n > 1, (v) => v.child(track).child(names))
      .when(n <= 1, (v) => v.child(div().text_size(TS.meta()).text_color(t.dim).child("This model has one effort level"))),
  ])], (cx) => view.closeMenu(cx, true));
}

/** The permission mode chip's menu: each mode, what it does, the current one ticked; Full access
 *  asks once more in it before switching. */
export function modeMenu(view, t) {
  const m = view.menu;
  const rows = m.items.map((x, i) => h_flex().id(`md-${i}`).h(S.row).px(SP.menuX).gap(SP.row).items_center().rounded(R.menuRow).cursor_pointer()
    .when(i === m.at, (h) => h.bg(t.selected)).hover((s) => s.bg(t.hover))
    .on_click((_e, cx) => view.pickMenu(i, cx))
    .child(div().w(14).flex_none().child(x.current ? icon("check", 14, t.foreground) : div()))
    .child(div().flex_none().w(14).child(icon((MODES[x.value] ?? MODES.default)[1], 14, t.dim)))
    .child(div().flex_none().text_size(TS.ui()).text_color(t.foreground).child(x.label))
    .child(div().flex_1().min_w(0).truncate().text_size(TS.meta()).text_color(t.dim).child(x.description)));
  const full = m.items.find((x) => x.value === "bypassPermissions");
  const ask = m.confirm && full ? h_flex().mx(6).mt(4).px(10).py(6).gap(SP.row).items_center().rounded(R.seg).bg(t.canvas).text_size(TS.meta()).text_color(t.muted)
    .child(icon("shield-off", 14, t.working)).child(div().flex_1().min_w(0).child("Skips every permission prompt. Switch?"))
    .child(div().id("md-yes").px(10).h(24).flex().items_center().rounded(R.sm).bg(t.raised).text_color(t.foreground).cursor_pointer()
      .hover((s) => s.bg(t.hover)).on_click((_e, cx) => view.pickMode(full, cx, true)).child("Switch"))
    .child(div().id("md-no").px(8).h(24).flex().items_center().rounded(R.sm).cursor_pointer().hover((s) => s.text_color(t.foreground))
      .on_click((_e, cx) => { m.confirm = false; cx.notify(); }).child("Cancel")) : null;
  return popCard(t, m.kind, view.drawerOn === m.kind, PW.popWide, [div().px(12).pt(6).pb(4).text_size(TS.tiny()).text_color(t.dim).child(m.title), ...rows,
    ...(ask ? [ask] : []), div().px(12).pt(6).pb(6).text_size(TS.tiny()).text_color(t.dim).child("Shift+Tab in the box: the next mode, as in the terminal")],
    (cx) => view.closeMenu(cx, true));
}

/** Claude's question (AskUserQuestion): its header, "1/2", collapse and skip; the options as
 *  radios (several: boxes), each with its key; the composer is the "own words" field. */
export function askDrawer(view, t) {
  const tool = view.pendingTool;
  const qs = view.p.askQuestions(tool);
  const st = view.askState();
  const q = qs[st.q] ?? qs[0];
  if (!q) return null;
  const a = st.answers[st.q] ?? { picks: [] };
  const head = h_flex().id("ask-head").px(14).pr(12).py(6).gap(6).items_center().text_size(TS.meta()).text_color(t.muted)
    .child(div().flex_none().child(q.header || "Question"))
    .when(st.closed, (h) => h.child(div().min_w(0).truncate().text_color(t.dim).child(`· ${q.question}`)))
    .child(div().flex_1())
    .when(qs.length > 1, (h) => h.child(h_flex().gap(2).items_center()
      .child(div().id("ask-prev").px(4).rounded(R.xs).cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => view.askGo(-1, cx)).child(icon("chevron-left", 12, t.dim)))
      .child(div().text_color(t.dim).child(`${st.q + 1}/${qs.length}`))
      .child(div().id("ask-next").px(4).rounded(R.xs).cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => view.askGo(1, cx)).child(icon("chevron-right", 12, t.dim)))))
    .child(div().id("ask-fold").cursor_pointer().on_click((_e, cx) => { st.closed = !st.closed; cx.notify(); }).child(icon(st.closed ? "chevron-up" : "chevron-down", 14, t.dim)))
    .child(div().id("ask-skip").cursor_pointer().tooltip("Skip (Esc in the terminal)").on_click((_e, cx) => view.askSkip(cx)).child(icon("x", 14, t.dim)));
  const opts = q.options.map((o, i) => {
    const on = a.picks.includes(i);
    const mark = q.multiSelect
      ? div().size(16).flex_none().mt(3).rounded(R.xs).border_1().border_color(on ? t.accent : t.dim).when(on, (d) => d.bg(t.accent)).flex().items_center().justify_center()
        .when(on, (d) => d.child(icon("check", 12, "#ffffff")))
      : div().size(16).flex_none().mt(3).rounded(R.full).border_1().border_color(on ? t.accent : t.dim).when(on, (d) => d.bg(t.accent)).flex().items_center().justify_center()
        .when(on, (d) => d.child(div().size(6).rounded(R.full).bg("#ffffff")));
    return h_flex().id(`opt-${i}`).items_start().gap(10).px(8).py(6).mx(-8).rounded(R.sm).cursor_pointer()
      .text_color(on ? t.foreground : "#ececefb3").hover((s) => s.bg("#ececef0a"))
      .on_click((_e, cx) => view.askPick(i, cx))
      .child(mark)
      .child(v_flex().flex_1().min_w(0).child(div().text_size(TS.body()).font_weight(500).child(o.label))
        .when(Boolean(o.description) && o.description !== o.label, (v) => v.child(div().text_size(TS.tiny()).text_color(t.dim).child(o.description))))
      .child(kbd(t, `Alt+${i + 1}`));
  });
  const body = v_flex().px(14).pb(2)
    .child(div().pt(2).pb(6).child(markdown(`askq-${tool.id}-${st.q}`, q.question, t.popover).w_full().text_size(TS.body()).line_height(lh(22.4)).text_color("#ececefd9")))
    .children(opts)
    .when(q.multiSelect, (v) => v.child(div().pt(4).text_size(TS.tiny()).text_color(t.dim).child("Choose any; type below to add your own.")));
  return drawerFrame(view, t, "ask", st.closed ? [head] : [head, body]);
}

/** The pictures waiting to go, as chips over the text (each also a token where it was pasted):
 *  a click shows it large, ✕ takes it out of the text too. */
const attachRow = (view, t) => h_flex().px(14).pt(10).gap(6).flex_wrap().children(view.images.map((p, i) => h_flex().id(`img-${i}`).gap(4).h(24).px(8).rounded(R.sm)
  .border_1().border_color(t.input).text_size(TS.meta()).text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.raised))
  .on_click((_e, cx) => view.openPreview(view.images, i, cx)).child(icon("image", 12))
  .child(div().flex_none().text_color(t.foreground).child(`Image ${i + 1}`))
  .child(div().max_w(160).truncate().child(String(p).split(/[\\/]/).pop()))
  .child(div().id(`img-x-${i}`).cursor_pointer().hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => { cx.stop_propagation(); view.removeImage(i, cx); }).child(icon("x", 12)))));

/** A picture's token in the text: a small chip, "Image k". A file's: its icon, its name and ✕
 *  (a click takes it out). */
const imageToken = (view, t) => (tok) => h_flex().h(Math.max(16, (tok.line_height ?? 22) - 4)).px(5).gap(3).items_center().rounded(R.xs)
  .bg(tok.selected ? t.selected : t.raised).text_size(TS.meta()).text_color(t.foreground)
  .when(isFileToken(tok.token), (h) => h.child(icon("file", 11, t.muted)).child(div().max_w(200).truncate().child(tok.token.label)).child(icon("x", 10, t.dim)))
  .when(!isFileToken(tok.token), (h) => h.child(icon("image", 11, t.muted)).child(tok.token.label || "Image"));

// Usage colours: 70% amber, 90% red (chip text, numbers, bars); the ring's own blue below that.
// A share's colour from the theme (spec: working is "needs you", blocked a failure): 70% and 90%.
const TONE = (lvl) => lvl === "warn" ? theme().working : lvl === "bad" ? theme().blocked : null;
const BAR = (lvl) => TONE(lvl) ?? theme().accent;

/** What the chips and the card show: the context (from the log, its window from the status line
 *  when saved), and the limits when "Usage limits in chat" is on and Claude has sent them. */
function usageOf(view) {
  const line = view.line ?? {};
  const saved = view.limitsOn ? view.limits : null;
  const size = view.p.usage.contextWindow({ saved, model: view.model, used: view.usage, screenPct: line.context });
  const info = view.usage ? view.p.usage.contextInfo(view.usage, size) : null;
  return { ctx: info && { ...info, level: level(info.pct) }, five: saved?.five ?? null, seven: saved?.seven ?? null, saved };
}

/** The context ring: 18 px, a 2.4 px stroke, filled clockwise from the top. */
function ring(pct, lvl) {
  const r = 7, c = 9, sw = 2.4;
  const full = () => PathBuilder.stroke(sw).move_to(c, c - r).arc_to(r, r, 0, false, true, c, c + r).arc_to(r, r, 0, false, true, c, c - r);
  const a = Math.max(0, Math.min(100, pct)) / 100 * Math.PI * 2;
  const arc = pct >= 100 ? full() : PathBuilder.stroke(sw).move_to(c, c - r).arc_to(r, r, 0, pct > 50, true, c + r * Math.sin(a), c - r * Math.cos(a));
  return div().size(18).flex_none().relative()
    .child(div().absolute().inset_0().child(globalThis.window.paint_path(full().build(), "#34343a")))
    .when(pct > 0, (d) => d.child(div().absolute().inset_0().child(globalThis.window.paint_path(arc.build(), BAR(lvl)))));
}

/** A usage bar: 6 px, its fill in the share's colour; `tick` marks a share (auto-compact). */
function meter(pct, lvl, tick = null) {
  return div().relative().w_full().h(10).my(3)
    .child(div().absolute().left(0).right(0).top(2).h(6).rounded(R.full).bg("#2c2c31").overflow_hidden()
      .child(div().h_full().rounded(R.full).bg(BAR(lvl)).w(`${Math.max(0, Math.min(100, pct))}%`)))
    .when(tick != null, (d) => d.child(div().absolute().top(0).h(10).w(2).bg("#ffffff8c").left(`${Math.max(0, Math.min(99.5, tick))}%`)));
}

/** The usage card: a chip's card over the chip that opened it (context or 5h). */
function usageCard(view, t, w, u) {
  const on = Boolean(view.usageOn);
  const head = (s) => div().text_size(TS.ui()).font_weight(500).text_color(t.dim).child(s);
  const kv = (k, v) => h_flex().w_full().gap(10).justify_between().text_size(TS.ui()).text_color(t.muted)
    .child(div().child(k)).child(div().flex_none().font_weight(500).text_color(t.foreground).child(v));
  const big = (s, lvl, sub) => h_flex().gap(6).items_baseline()
    .child(div().text_size(TS.body()).font_weight(600).text_color(TONE(lvl) ?? t.foreground).child(s))
    .when(Boolean(sub), (h) => h.child(div().text_size(TS.ui()).text_color(t.dim).child(sub)));
  const section = (first, kids) => v_flex().w_full().when(!first, (v) => v.mt(12).pt(12).border_t_1().border_color(t.border)).children(kids);
  const now = Date.now();
  const limit = (name, x, withCountdown) => {
    const lvl = x.passed ? "" : x.level, pct = x.passed ? 0 : x.pct;
    const when = x.resetsAt == null ? "—" : !withCountdown ? clock(x.resetsAt, true)
      : x.passed ? `${clock(x.resetsAt)} (reset)` : `${clock(x.resetsAt)} (${countdown(x.resetsAt, now)})`;
    return [head(name), big(`${pct}%`, lvl), meter(pct, lvl), kv("Resets", when)];
  };
  const parts = [];
  const c = u.ctx;
  if (c) parts.push(section(true, [head("Context"), big(tokens(c.used), c.level, `/ ${tokens(c.window)} · ${c.pct}%`),
    meter(c.pct, c.level, c.compactAt / c.window * 100), kv("Until auto-compact", c.left > 0 ? tokens(c.left) : "Next reply")]));
  const r = view.relay;
  const note = (s) => div().mt(2).text_size(TS.meta()).text_color(t.muted).child(s);
  if (!view.limitsOn) {
    parts.push(section(!c, [head("5-hour and 7-day limits"),
      h_flex().id("usage-turn-on").mt(4).gap(6).items_center().text_size(TS.ui()).text_color(t.accent).cursor_pointer().hover((s) => s.underline())
        .on_click((_e, cx) => view.openUsageSettings(cx, true)).when(view.usageInLayout, (h) => h.child(icon("settings", 13, t.accent))).child("Turn on usage limits"),
      div().mt(2).text_size(TS.meta()).text_color(t.dim).child(view.usageInLayout ? `In Settings > Look. It changes ${view.p.name}'s status line setting.`
        : `It changes ${view.p.name}'s status line setting; turning it off puts yours back.`)]));
  } else if (r?.error && r.on) {
    parts.push(section(!c, [head("5-hour and 7-day limits"), note(r.error)]));
  } else if (!u.five && !u.seven) {
    parts.push(section(!c, [head("5-hour and 7-day limits"), note(u.saved ? `${view.p.name} doesn't report limits for this account` : `Shown after ${view.p.name}'s next reply`)]));
  } else {
    if (u.five) parts.push(section(parts.length === 0, limit("5-hour limit", u.five, true)));
    if (u.seven) parts.push(section(parts.length === 0, limit("7-day limit", u.seven, false)));
  }
  // The chat's own switch (a layout without it in Settings): turned off here too.
  if (view.limitsOn && !view.usageInLayout) parts.push(h_flex().id("usage-turn-off").mt(10).text_size(TS.meta()).text_color(t.dim).cursor_pointer()
    .hover((s) => s.text_color(t.foreground).underline()).on_click((_e, cx) => view.openUsageSettings(cx, false)).child("Turn off usage limits"));
  return popCard(t, "usage", on, PW.pop, [v_flex().w_full().px(12).py(10).children(parts)], (cx) => view.closeUsage(cx, true));
}

/** The composer: the text, then the chips (attach, model, effort, permission mode, context)
 *  and on the right Stop (while Claude works) and Send, which queues while it works. */
export function composer(view, t, w) {
  const working = view.status === "working";
  const empty = !view.text().trim() && !view.images.length;
  const line = view.line ?? {};
  const model = line.model ?? (view.model ? view.p.modelLabel(view.model) : null);
  const mode = view.modeNow();
  const [modeLabel, modeIcon] = MODES[mode] ?? MODES.default;
  // Keep the same controls and hit targets when a split leaves little room.
  const compact = w < fs(600), icons = w < fs(395);
  const modelLabel = line.effort ? `${model} · ${effortName(line.effort)}` : model;
  const chip = (id, kids, action, tip, color) => h_flex().id(id).h(28).px(compact ? 4 : 8).gap(compact ? 4 : 6).items_center().rounded(R.sm).text_size(TS.ui()).text_color(color ?? t.muted)
    .cursor_pointer().hover((s) => s.bg(t.raised).text_color(color ?? t.foreground)).active((s) => s.bg(t.selected)).when(Boolean(tip), (h) => h.tooltip(tip)).on_click(action).children(kids);
  const sendIcon = working ? (view.steerDefault ? "corner-up-right" : "list-plus") : "arrow-up";
  const send = div().id("send").size(32).flex_none().rounded(R.full).flex().items_center().justify_center()
    .bg(empty ? "#ececef1f" : t.accent).text_color(empty ? t.dim : "#ffffff")
    .when(!empty, (b) => b.cursor_pointer().hover((s) => s.opacity(0.9)).active((s) => s.opacity(0.7)))
    .tooltip(working ? (view.steerDefault ? "Steer now (Enter)" : "Queue: sent when this turn ends (Enter) · Ctrl+Enter steers now") : view.status === "blocked" ? "Send" : "Send (Enter)")
    .on_click((e, cx) => view.submit(cx, { steer: Boolean(e?.modifiers?.control || e?.modifiers?.platform) }))
    .child(view.sending ? spinnerIcon(14, empty ? t.dim : "#ffffff") : icon(sendIcon, 14, empty ? t.dim : "#ffffff"));
  const stop = div().id("stop").size(32).flex_none().rounded(R.full).bg(t.blocked).flex().items_center().justify_center().cursor_pointer()
    .active((s) => s.opacity(0.72)).tooltip("Stop (Esc)").on_click((_e, cx) => view.stopTurn(cx)).child(div().size(8).rounded(1.5).bg("#ffffff"));
  const editor = view.slash
    ? Input.new(view.single).w_full().text_size(TS.body()).text_color(t.foreground)
    : Textarea.new(view.input).w_full().text_size(TS.body()).text_color(t.foreground).token(imageToken(view, t))
      .on_token_click((e, cx) => {
        if (isFileToken(e.token)) { view.removeFile(e.token.id, cx); return; }
        const i = view.images.indexOf(e.token.text); if (i >= 0) view.openPreview(view.images, i, cx);
      });
  const u = usageOf(view);
  const usage = (from) => view.usageOpen && (view.usageFrom ?? "ctx") === from ? usageCard(view, t, w, u) : null;
  return v_flex().w_full().rounded(R.lg).bg(t.surface).border_1().border_color(K.line).relative()
    .when(view.images.length > 0, (v) => v.child(attachRow(view, t)))
    .when(Boolean(view.editing), (v) => v.child(h_flex().px(16).pt(10).gap(6).text_size(TS.meta()).text_color(t.dim)
      .child(icon("pencil", 12)).child("Editing a queued message ·")
      .child(div().id("edit-cancel").text_color(t.muted).underline().cursor_pointer().on_click((_e, cx) => view.cancelEdit(cx)).child("Cancel"))))
    // One line high to start (main.js set_auto_grow), 8 px over the chips under it.
    .child(div().relative().w_full().px(16).pt(14).pb(4).text_size(TS.body()).line_height(lh(22.75))
      .child(editor))
    .child(h_flex().min_h(44).px(8).pb(8).gap(compact ? 3 : 6).items_center().flex_wrap()
      .child(chip("attach", [icon("paperclip", 16, t.dim)], (_e, cx) => view.attach(cx), "Attach files or pictures"))
      .when(Boolean(model), (h) => h.child(withCard("model", chip("model", [icon("bot", 14, t.dim),
        ...(icons ? [] : [div().max_w(compact ? fs(104) : fs(210)).truncate().child(compact ? model : modelLabel), icon("chevron-down", 12, t.dim)])],
        (_e, cx) => view.openPick("model", cx), compact ? modelLabel : "Model and effort"), view.menu?.kind === "model" ? pickMenu(view, t) : null)))
      .child(withCard("mode", chip("mode", [icon(modeIcon, 14, mode === "default" ? t.dim : t.working), ...(compact ? [] : [div().child(modeLabel)])], (_e, cx) => view.openMode(cx),
        `${modeLabel} (Shift+Tab: the next mode)`, mode === "default" ? null : mode === "plan" ? "#9fb4ff" : t.working), view.menu?.kind === "mode" ? modeMenu(view, t) : null))
      .child(div().flex_1())
      .when(Boolean(u.ctx), (h) => h.child(withCard("ctx", chip("ctx", [ring(u.ctx.pct, u.ctx.level), ...(compact ? [] : [div().child(tokens(u.ctx.used))])], (_e, cx) => view.toggleUsage(cx, "ctx"),
        `Context: ${tokens(u.ctx.used)} of ${tokens(u.ctx.window)}`, TONE(u.ctx.level)), usage("ctx"), true)))
      .when(!u.ctx && line.context != null, (h) => h.child(withCard("ctx", chip("ctx", [div().text_size(TS.meta()).child(`${line.context}%`)], (_e, cx) => view.toggleUsage(cx, "ctx"), "Context used"), usage("ctx"), true)))
      .when(Boolean(u.five), (h) => h.child(withCard("five", chip("five", [div().child(`5h ${u.five.passed ? 0 : u.five.pct}%`)], (_e, cx) => view.toggleUsage(cx, "five"),
        "5-hour limit", TONE(u.five.passed ? "" : u.five.level)), usage("five"), true)))
      .when(working, (h) => h.child(stop))
      .child(send.ml(4)));
}

/** The permission waiting on a tool, as that tool's line in the timeline (T3): what it will
 *  run or change, why, and the options Claude Code offers (read from its screen), with keys. */
export function approval(view, t, w) {
  const x = view.pendingTool, d = view.dialog;
  if (!d) return null;
  const known = Boolean(x) && view.dialogKind === "permission";
  const verb = !known ? (d.title ?? `${view.p.name} asks`) : x.kind === "command" ? "Run a command" : x.kind === "edit" ? `${x.verb === "Wrote" ? "Create" : "Edit"} ${x.target}` : `${x.verb} ${x.target ?? ""}`;
  const text = known ? (x.kind === "command" ? String(x.input.command ?? "") : "") : d.detail;
  const why = known ? (x.input.description ?? d.description ?? "") : d.description || d.question || "";
  const ready = Date.now() - view.dialogAt >= 400;
  const btn = (o, i) => h_flex().id(`ap-${o.n}`).h(28).px(10).gap(6).items_center().rounded(R.sm).border_1().text_size(TS.meta())
    .border_color(i === 0 ? t.accent : t.input).bg(i === 0 ? t.accent : "#00000000").text_color(i === 0 ? "#ffffff" : t.foreground)
    .when(ready, (b) => b.cursor_pointer().hover((s) => s.opacity(0.88))).when(!ready, (b) => b.opacity(0.6))
    .tooltip(o.label).on_click((_e, cx) => view.answerOption(o.n, cx))
    .child(div().px(4).rounded(R.xs).border_1().border_color(K.lineStrong).text_size(TS.tiny()).child(String(o.n))).child(view.p.screen.optionLabel(o));
  const diff = known && x.kind === "edit" && x.diff?.total ? x.diff.lines.slice(0, 14) : null;
  return v_flex().w(w).pt(2).pb(14)
    .child(h_flex().min_h(24).gap(6).items_center().text_size(TS.body())
      .child(div().w(24).flex().justify_center().child(icon(known ? x.icon : "shield-alert", 16, t.working)))
      .child(div().min_w(0).truncate().text_color(t.foreground).child(verb)))
    .when(Boolean(text), (v) => v.child(div().id("approval-command").min_w(0).max_h(Math.max(72, view.H * 0.23)).overflow_y_scrollbar().ml(30).mt(4).px(10).py(8).rounded(8).border_1().border_color(t.border).bg(C.code)
      .font_family(MONO()).text_size(TS.meta()).line_height(lh(20)).text_color(t.foreground).child(String(text).split("\n").slice(0, 8).join("\n"))))
    .when(Boolean(diff), (v) => v.child(v_flex().id("approval-diff").min_w(0).max_h(Math.max(72, view.H * 0.28)).overflow_y_scrollbar().ml(30).mt(4).rounded(8).border_1().border_color(t.border)
      .children(diff.map((l) => div().w_full().flex_none().px(10).font_family(MONO()).text_size(TS.meta()).line_height(lh(20)).min_w(0)
        .when(l[0] === "+", (e) => e.bg(C.addBg).text_color(C.addFg)).when(l[0] === "-", (e) => e.bg(C.delBg).text_color(C.delFg))
        .when(l[0] !== "+" && l[0] !== "-", (e) => e.text_color(C.diffFg)).child(l || " ")))))
    .when(Boolean(why), (v) => v.child(div().ml(30).mt(6).text_size(TS.meta()).text_color(t.muted).child(why)))
    .child(h_flex().ml(30).mt(8).gap(8).flex_wrap().items_center().text_size(TS.meta())
      .child(h_flex().gap(5).items_center().mr(4).text_color(t.working).child(icon("shield-alert", 12, t.working)).child("Waiting for approval"))
      .children(d.options.map(btn))
      .child(div().id("ap-term").size(28).rounded(R.sm).border_1().border_color(t.input).flex().items_center().justify_center().cursor_pointer()
        .hover((s) => s.bg(t.raised)).tooltip("Answer in the terminal").on_click((_e, cx) => view.toTerminal(cx)).child(icon("terminal", 12, t.foreground))));
}

/** The plan Claude proposes (ExitPlanMode): a card, folded when long, then the choices. */
export function planCard(view, t, w) {
  const x = view.pendingTool, d = view.dialog;
  if (!x || !d) return null;
  const lines = String(x.input.plan ?? "").split("\n");
  const open = view.open.has(`plan:${x.id}`);
  const long = lines.length > 14;
  const shown = open || !long ? lines.slice(0, 200) : lines.slice(0, 12);
  const btn = (o, i) => h_flex().id(`pl-${o.n}`).h(28).px(10).gap(6).items_center().rounded(R.sm).border_1().text_size(TS.meta())
    .border_color(i === 0 ? t.accent : t.input).bg(i === 0 ? t.accent : "#00000000").text_color(i === 0 ? "#ffffff" : t.foreground)
    .cursor_pointer().hover((s) => s.opacity(0.88)).tooltip(o.label).on_click((_e, cx) => view.answerOption(o.n, cx))
    .child(div().px(4).rounded(R.xs).border_1().border_color(K.lineStrong).text_size(TS.tiny()).child(String(o.n))).child(o.label.length > 48 ? o.label.slice(0, 47) + "…" : o.label);
  return v_flex().w(w).pb(14).gap(4)
    .child(v_flex().w_full().rounded(R.md).border_1().border_color(K.lineStrong).bg(t.surface).px(20).py(18)
      .child(h_flex().gap(8).items_center().text_size(TS.body()).font_weight(500).child(icon("list-todo", 14, t.muted)).child("Plan"))
      .child(div().id("plan-body").mt(12).max_h(open ? 420 : 300).overflow_y_scroll()
        .child(markdown(`plan-${x.id}-${open ? 1 : 0}`, shown.join("\n"), t.surface).w_full().text_size(TS.body()).line_height(lh(22.75)).text_color(t.messageText)))
      .when(long, (v) => v.child(h_flex().mt(8).justify_center().child(h_flex().id("plan-more").h(28).px(10).gap(6).items_center().rounded(R.sm)
        .border_1().border_color(t.input).text_size(TS.meta()).cursor_pointer().hover((s) => s.bg(t.raised))
        .on_click((_e, cx) => { if (open) view.open.delete(`plan:${x.id}`); else view.open.add(`plan:${x.id}`); cx.notify(); })
        .child(open ? "Fold plan" : "Expand plan").child(icon(open ? "chevron-up" : "chevron-down", 12))))))
    .child(h_flex().mt(4).gap(8).flex_wrap().items_center().text_size(TS.meta())
      .child(h_flex().gap(5).items_center().mr(4).text_color(t.working).child(icon("shield-alert", 12, t.working)).child(d.question ?? "Go ahead with this plan?"))
      .children(d.options.map(btn)));
}

/** Messages queued while Claude works (T3: dashed, no fill), each with Steer / Edit / Remove. */
export function queued(view, t, w) {
  const q = view.queue();
  if (!q.length) return null;
  const all = view.open.has("queue:all");
  const shown = all || q.length <= 2 ? q : q.slice(0, 2);
  const link = (id, kids, f, pri) => h_flex().id(id).gap(4).items_center().text_color(pri ? t.accent : t.muted).cursor_pointer()
    .hover((s) => s.text_color(t.foreground).underline()).on_click(f).children(kids);
  return v_flex().w(w).items_end().gap(12).pt(4).pb(16)
    .children(shown.map((m, i) => v_flex().id(`q-${i}`).w_full().items_end().gap(4)
      .child(v_flex().max_w(Math.floor(w * 0.8)).border_1().border_dashed().border_color(K.lineStrong).rounded(R.md).px(12).py(10).gap(6)
        .text_size(TS.body()).line_height(lh(22.4)).text_color(t.foreground)
        .when((m.images ?? []).length > 0, (v) => v.child(h_flex().gap(4).text_size(TS.meta()).text_color(t.muted).child(icon("image", 12)).child(`${m.images.length} picture${m.images.length > 1 ? "s" : ""}`)))
        .child(div().child(m.text.length > 400 ? m.text.slice(0, 399) + "…" : m.text)))
      .child(h_flex().pr(4).gap(10).items_center().text_size(TS.meta()).text_color(t.dim)
        .child(h_flex().gap(4).items_center().child(icon("clock", 12, t.dim)).child(i === 0 ? "Queued · next" : `#${i + 1}`))
        .when(i === 0, (h) => h.child(link(`q-steer-${i}`, [icon("corner-up-right", 12), div().child("Steer now")], (_e, cx) => view.steerQueued(i, cx), true)))
        .child(link(`q-edit-${i}`, [div().child("Edit")], (_e, cx) => view.editQueued(i, cx)))
        .child(link(`q-x-${i}`, [div().child("Remove")], (_e, cx) => view.removeQueued(i, cx))))))
    .when(q.length > 2, (v) => v.child(h_flex().id("q-all").pr(4).gap(4).items_center().text_size(TS.meta()).text_color(t.muted).cursor_pointer()
      .on_click((_e, cx) => { if (all) view.open.delete("queue:all"); else view.open.add("queue:all"); cx.notify(); })
      .child(all ? "Show fewer" : `Show all ${q.length} queued`).child(icon(all ? "chevron-up" : "chevron-down", 12))));
}

/** A question Claude Code asks that the chat doesn't know (trust, an update…): to the terminal. */
export function otherDialog(view, t, w) {
  const d = view.dialog;
  if (!d) return null;
  const ready = Date.now() - view.dialogAt >= 400;
  const btn = (id, kids, on, main = false) => h_flex().id(id).h(28).px(10).gap(6).items_center().rounded(R.sm).border_1().text_size(TS.ui())
    .border_color(main ? t.accent : t.input).bg(main ? t.accent : "#00000000").text_color(main ? "#ffffff" : t.foreground)
    .when(ready, (b) => b.cursor_pointer().hover((s) => s.opacity(0.85))).on_click((_e, cx) => on(cx)).children(kids);
  const key = (s) => div().px(4).rounded(R.xs).border_1().border_color(K.lineStrong).text_size(TS.tiny()).child(s);
  const head = h_flex().gap(8).items_center().child(icon("shield-alert", 14, t.working))
    .child(div().flex_1().min_w(0).text_size(TS.body()).font_weight(600).text_color(t.foreground).child(d.title ?? `${view.p.name} is asking in the terminal`));
  const notes = [d.description, d.detail, d.question].filter((x) => x && x !== d.title).join("\n");
  const card = v_flex().w(w).mb(14).px(16).py(14).gap(10).rounded(R.md).border_1().border_color(K.lineStrong).bg(t.surface).child(head);
  if (d.raw) {
    // Not one the chat can read: the terminal's own lines, as drawn.
    return card
      .child(v_flex().id("terminal-dialog").w_full().min_w(0).max_h(Math.max(72, view.H * 0.33)).overflow_y_scrollbar().rounded(R.sm).bg(C.code).px(10).py(8).font_family(MONO()).text_size(TS.meta()).line_height(lh(19)).text_color(t.muted)
        .children(d.raw.map((l) => div().w_full().flex_none().min_w(0).child(l || " "))))
      .child(h_flex().gap(8).flex_wrap()
        .child(btn("other-term", [icon("terminal", 12), div().child("Answer in the terminal")], (cx) => view.toTerminal(cx), true))
        .child(btn("other-esc", [div().child("Cancel"), key("Esc")], (cx) => view.cancelDialog(cx))));
  }
  return card
    .when(Boolean(notes), (v) => v.child(div().text_size(TS.ui()).line_height(lh(21)).text_color(t.muted).child(notes)))
    .child(h_flex().flex_wrap().gap(8)
      .children(d.options.map((o) => btn(`other-${o.n}`, [key(String(o.n)), div().child(o.label.length > 60 ? o.label.slice(0, 59) + "…" : o.label)],
        (cx) => view.answerOption(o.n, cx), o.selected)))
      .child(btn("other-esc", [div().child("Cancel"), key("Esc")], (cx) => view.cancelDialog(cx))));
}

export { shortPath };
