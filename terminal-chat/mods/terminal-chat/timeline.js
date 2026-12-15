// Chat mode's timeline: the log's rows (parse.js) as the virtual list's items, and how each is
// drawn, in a responsive reading column with compact work lines. A virtual list's items take no handlers: each item has
// one key, and the list's on_item_click (main.js `clicked`) acts on it ("kind|id|state").
import { div, svg, image } from "gpui-kit";
import { v_flex, h_flex, TextView } from "gpui-base";
import { theme } from "herdr";
import { icon, ICON } from "./ui.js";
import { imageParts } from "./content.js";
import { THUMB } from "./pics.js";
import { duration, codePreview, splitMarkdown, shortPath, baseName, toolState, toolTime } from "./text.js";
import { withFileRows } from "./file-links.js";
import { fontFrom, scaled, mathCode, mdChunks, chunkGap, plainMd } from "./rich.js";
import { isMermaid, mmdColors, fitDiagram, mix } from "./mermaid.js";
import { deliveryButtons } from "./flow.js";
import { messageFont } from "./appearance.js";
import { LOOK } from "./look.js";
const { color: K, radius: R, size: S, space: SP, motion: M } = LOOK;

/** An element id from a key: letters, digits, - and _ only (with "|" or ":" in an id, sizes and
 *  motion on it don't arrive). */
export const idOf = (s) => String(s).replace(/[^A-Za-z0-9_-]/g, "_");
export const MONO = () => reading.tool;
export const C = {
  add: "#34d399", del: "#f87171", addBg: "#34d3991a", delBg: "#f871711a", addFg: "#c6f3df", delFg: "#f8d0d0", diffFg: "#c9c9cf",
  code: "#0c0c0e", line: LOOK.color.line,
  syntax: { keyword: "#c792ea", string: "#a5d6a7", comment: "#6f7480", function: "#82aaff", number: "#f78c6c" },
};
// Setting the reading size should not make the controls outgrow a narrow pane.
let reading = LOOK.reading, F = fontFrom({});
export function setFont(style) {
  reading = style;
  F = fontFrom({ font_size: Math.min(16, style.size), font_weight: style.weight });
}
export const font = () => F;
export const fs = (n) => scaled(n, F.k);
export const lh = (n) => `${scaled(n, F.k)}px`;
const TEXT = () => F.size, LH = () => `${F.lh}px`;
const bodySize = () => reading.size, leading = () => `${reading.line}px`;
/** UI sizes are relative to the chat controls' base size. */
export const TS = Object.fromEntries(Object.entries(LOOK.type).map(([k, r]) => [k, () => Math.round(F.size * r * 2) / 2]));
// Prepared once per text (math as code), not on every frame.
const prepared = new Map();
function prepOnce(text) {
  let v = prepared.get(text);
  if (v === undefined) { if (prepared.size > 600) prepared.clear(); v = mathCode(text); prepared.set(text, v); }
  return v;
}
/** Markdown in a TextView. Inline code is Herdr's own (spec v1, option 1): its faint background
 *  and room, nothing painted over it. `on` (what it sits on) is kept for callers. */
export function markdown(id, text, _on) {
  const { family, weight } = messageFont(text, reading);
  return TextView.markdown(id, prepOnce(text)).font_family(family).font_weight(weight);
}
const OUT_LINES = 12;                         // a tool's output shown when opened
const CODE_LINES = 80;                        // a code block's lines drawn

const clock = (ms) => { if (!ms) return ""; const d = new Date(ms); return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); };

/**
 * The rows flattened into items, oldest first: { key, kind, ... , gap (space above), last }.
 * `view`: open (Set of opened keys), shut (running turns closed), status, born (new keys).
 */
export function items(view, budget) {
  const out = [];
  const rows = view.rows;
  if (view.log?.start > 0) out.push({ key: "more", kind: "more", gap: 0 });
  const blocked = view.status === "blocked";
  const lastTurn = rows.findLastIndex((r) => r.kind === "turn");
  rows.forEach((r, ri) => {
    switch (r.kind) {
      case "user":
        out.push({ key: `user|${r.key}`, kind: "user", r });
        break;
      case "hc": { const open = view.open.has(r.key); out.push({ key: `hc|${r.key}|${open ? 1 : 0}`, kind: "hc", r, open }); break; }
      case "command": {
        out.push({ key: `cmdu|${r.key}`, kind: "cmd-user", r });
        if (r.output) { const open = view.open.has(r.key); out.push({ key: `cmd|${r.key}|${open ? 1 : 0}`, kind: "cmd", r, open }); }
        break;
      }
      case "bash": out.push({ key: `bash|${r.key}|${r.output ? 1 : 0}`, kind: "bash", r }); break;
      case "divider": out.push({ key: `div|${r.key}`, kind: "divider", r }); break;
      case "note": out.push({ key: `note|${r.key}`, kind: "note", r }); break;
      case "reply": {
        const parts = r.parts.length ? r.parts : splitMarkdown(r.text);
        const final = !r.mid;                   // copy and time under a turn's last text only
        parts.forEach((p, i) => {
          if (isMermaid(p) && view.diagrams) {
            // A diagram: its header (Show source), then the picture or its source.
            const id = `${r.key}:${i}`, src = view.open.has(`mmd:${id}`);
            const e = view.diagrams.peek(p.code, diagramColors());
            const state = e?.state ?? "wait";
            out.push({ key: `mmdh|${id}|${src ? 1 : 0}|${state}`, kind: "mmd-head", p, r, i, src, state });
            out.push(src ? { key: `code|${id}|src`, kind: "code", p, r, i, under: true } : { key: `mmd|${id}|${state}`, kind: "mmd", p, r, i, state });
          } else if (p.code != null) out.push({ key: `code|${r.key}:${i}`, kind: "code", p, r, i });
          else out.push({ key: `md|${r.key}:${i}`, kind: "md", md: p.md, r, i });
        });
        if (final) out.push({ key: `acts|${r.key}`, kind: "acts", r });
        break;
      }
      case "turn": {
        const running = r.running;
        const open = running ? !view.shut.has(r.key) : view.open.has(r.key);
        // Background work left after the last turn (a monitor): said beside its time, not as work.
        const bg = !running && ri === lastTurn ? view.bg?.label ?? null : null;
        out.push({ key: `fold|${r.key}|${open ? 1 : 0}|${running ? 1 : 0}|${bg ?? ""}`, kind: "fold", r, open, blocked: running && blocked, bg });
        if (!open) break;
        workItems(view, r.items, out, running && ri === lastTurn ? view.pendingTool : null, running);
        break;
      }
      default: break;
    }
  });
  for (const p of view.pending_sends ?? []) {
    out.push({ key: `p|${p.at}|${p.state ?? "sending"}`, kind: "pending", r: p });
    if (p.state === "unconfirmed") {
      out.push({ key: `resolve|${p.at}`, kind: "resolve" });
    }
  }
  out.push({ key: "end", kind: "end" });
  return withFileRows(out, view.fileIndex, budget, view.localFiles);
}

/** A fold's items (its tools, groups, texts) and what is opened under them. */
function workItems(view, list, out, pending, live) {
  const tool = (t, inGroup) => {
    if (pending && t.id === pending.id && view.status === "blocked") return;   // drawn under the list as the approval
    const open = view.open.has(t.id);
    out.push({ key: `tool|${t.id}|${open ? 1 : 0}|${t.status}|${live ? 1 : 0}`, kind: "tool", t, open, inGroup, live });
    if (open) out.push({ key: `det|${t.id}|${t.status}`, kind: "detail", t });
  };
  for (const it of list) {
    if (it.kind === "text") out.push({ key: `step|${it.key}`, kind: "step", text: it.text });
    else if (it.kind === "thinking") out.push({ key: `think|${it.key}`, kind: "thinking" });
    else if (it.kind === "group") {
      const open = view.open.has(it.key);
      out.push({ key: `group|${it.key}|${open ? 1 : 0}`, kind: "group", g: it, open });
      if (open) for (const t of it.tools) tool(t, true);
    } else tool(it.tool, false);
  }
  const todos = view.todos;
  if (view.status === "working" && todos?.length && list.some((i) => i.tool?.name === "TodoWrite")) out.push({ key: `todos|${todos.map((t) => t.status[0]).join("")}`, kind: "todos", todos });
}

// ---------------------------------------------------------------------------------------------
// Drawing one item (no handlers here)

/** The space above an item (T3's spacing between rows). */
export function gapOf(it, prev) {
  if (!prev) return 0;
  switch (it.kind) {
    case "mmd": return 0;
    case "md": case "code": case "mmd-head":
      if (it.under) return 0;
      return it.i ? 10 : prev.kind === "fold" || prev.kind === "tool" || prev.kind === "group" || prev.kind === "detail" ? 8 : 2;
    case "tool": case "group": case "thinking": return prev.kind === "fold" ? 0 : prev.kind === "step" ? 4 : 0;
    case "detail": return 2;
    case "fold": return prev.kind === "md" || prev.kind === "code" || prev.kind === "mmd" ? 8 : 0;
    case "step": return 4;
    case "todos": return 2;
    case "acts": return 6;
    case "cmd": return 8;
    default: return 0;
  }
}

/** The bottom space after an item: 16 under a person's message or a final answer. */
export function padOf(it, next) {
  switch (it.kind) {
    case "user": case "pending": return next?.kind === "file" || next?.kind === "resolve" ? 4 : 20;
    case "file": return next?.kind === "file" ? 2 : 8;
    case "hc": case "bash": return 16;
    case "cmd-user": return it.r.output ? 0 : 16;
    case "cmd": return 16;
    case "acts": return 16;
    case "fold": return it.open ? 6 : 14;
    case "detail": return 6;
    case "divider": return 20;
    case "note": return 12;
    case "tool": case "group": case "thinking": case "step": case "todos":
      return next && !["tool", "group", "thinking", "detail", "step", "todos"].includes(next.kind) ? 8 : 0;
    default: return 0;
  }
}

/** One item at width `w`; `it.above` / `it.below`: its space above and below (gapOf, padOf). */
export function draw(view, it, t, w) {
  const el = it.edge ? cardPiece(view, it, t, w) : div().w(w).pt(it.above ?? 0).pb(it.below ?? 0).child(drawBody(view, it, t, w));
  // A new item fades in (and a reply's parts one after another), as T3's 600 ms ease-out.
  const born = view.born.get(it.key);
  if (born == null) return el;
  const ease = { duration: born.ms ?? 600, delay: born.delay ?? 0, easing: "ease-out" };
  return div().id(`in-${idOf(it.key)}`).w(w).when(Boolean(it.edge) && !it.measuring, (d) => d.h_full()).relative().top(born.on ? 0 : M.rise).opacity(born.on ? 1 : 0)
    .transition("opacity", ease).transition("top", ease).child(el);
}

/** What stands for messages not in the list yet (main.js layoutList): still bars, the shape of a
 *  message and an answer, at a fixed height (main.js SKEL), without motion (nothing to redraw). */
export function skeleton(t, w) {
  const bar = (frac, h = 12) => div().w(Math.round(w * frac)).h(h).rounded(R.sm).bg(t.raised);
  return v_flex().w(w).h(168).pt(16).gap(10).opacity(0.7)
    .child(h_flex().w_full().justify_end().child(bar(0.42, 36).rounded(R.lg)))
    .child(bar(0.92)).child(bar(0.78)).child(bar(0.86)).child(bar(0.4));
}

const bubble = (t, w) => v_flex().max_w(Math.floor(w * 0.8)).bg(t.messageBubble).rounded(R.lg).p(12).gap(8)
  .text_size(TEXT()).line_height(LH()).text_color(t.foreground);
// Markdown in a TextView (its inline code is always 0.8 of `size`, in the terminal's font). `html`
// false shows tags as text; `on`: the background it sits on.
const mdView = (id, text, t, size = TEXT(), lh = LH(), color = null, html = true, on = t.canvas) =>
  markdown(id, text, on).w_full().text_size(size).line_height(lh).text_color(color ?? t.foreground).raw_html(html);
/** An answer's prose as its pieces (rich.js mdChunks), with our space between them. */
// A long TextView is initially zero tall, even inside a non-empty card. Watch its
// own wrapper while measuring. Keep exactly the same constraints in the visible tree.
function measured(it, id, text, child) {
  if (text.length < 512) return child;
  const box = div().w_full().min_w(0).child(child);
  return it?.observe ? it.observe(id, box) : box;
}

function prose(id, text, t, color, it) {
  const parts = mdChunks(text);
  const block = (name, p) => measured(it, name, p.text, mdView(name, p.text, t, bodySize(), leading(), color));
  if (parts.length === 1) return block(id, parts[0]);
  return v_flex().w_full().min_w(0).children(parts.map((p, j) => {
    const gap = chunkGap(p.heading, parts[j - 1] ?? null, reading.gap);
    return div().w_full().pt(gap).child(block(`${id}-${j}`, p));
  }));
}
/** A person's words as typed (rich.js plainMd): no Markdown, still selectable. */
function userView(id, text, t, it) {
  const { family, weight } = messageFont(text, reading);
  return measured(it, id, text, TextView.markdown(id, plainMd(text))
    .font_family(family).font_weight(weight).w_full().text_size(bodySize()).line_height(leading())
    .text_color(t.messageText).raw_html(false));
}
const chevron = (open, size = 12, color) => icon(open ? "chevron-down" : "chevron-right", size, color);
const spinnerIcon = (size, color) => svg(ICON("spinner")).size(size).flex_none().text_color(color).spin(900);

function drawBody(view, it, t, w) {
  switch (it.kind) {
    case "more":
      return h_flex().w_full().h(28).justify_center().text_size(TS.meta()).text_color(t.dim).cursor_pointer().hover((s) => s.text_color(t.foreground))
        .child(view.older ? "Loading…" : "Load earlier messages");
    case "user": case "pending": {
      const r = it.r;
      // Pictures sit where "[Image k]" marks them (sent from here), else over the text; a click
      // on the message shows them large (main.js `clicked`).
      const pics = r.images ?? [];
      const thumb = (p) => { const rel = view.thumb(p); return rel === undefined ? null : rel
        ? image(rel).w(THUMB.w).h(THUMB.h).rounded(R.sm).flex_none()
        : h_flex().w(THUMB.w).h(THUMB.h).rounded(R.sm).bg(t.raised).items_center().justify_center().child(icon("image", 18, t.dim)); };
      const parts = pics.length ? imageParts(r.text, pics.length) : [];
      const placed = new Set(parts.filter((x) => x.image != null).map((x) => x.image));
      const topAt = pics.map((_, i) => i).filter((i) => !placed.has(i) && thumb(pics[i]));
      const body = placed.size ? parts : (r.text ? [{ text: r.text }] : []);
      // Only a picture itself shows it large (main.js `clicked`, pics.js): measuring, each part's
      // size is kept, so a click's place in the row tells which picture it is on.
      const geo = pics.length && it.measuring && it.kind === "user" ? { w: 0, kids: [] } : null;
      const kid = (k, el, spec) => {
        if (!geo) return pics.length ? div().child(el) : el;
        geo.kids[k] = { h: 0, ...spec };
        return div().id(`uk-${idOf(it.key)}-${k}`).on_size_change((size) => { geo.kids[k].h = size.height / (view.z || 1); }).child(el);
      };
      // Text after a picture starts on its own line: the space or line break after "[Image k]" goes.
      const lead = (s, afterPic) => afterPic ? s.replace(/^[ \t]*\n?/, "") : s.replace(/^\n+/, "");
      const kids = [];
      if (topAt.length) kids.push(kid(kids.length, h_flex().gap(THUMB.gap).flex_wrap().children(topAt.map((i) => thumb(pics[i]))), { pics: topAt }));
      for (const [k, x] of body.entries()) kids.push(x.image != null
        ? kid(kids.length, thumb(pics[x.image]) ?? div(), thumb(pics[x.image]) ? { pic: x.image } : {})
        : kid(kids.length, x.text.trim() ? userView(`u-${it.key}-${k}`, lead(x.text, body[k - 1]?.image != null).replace(/\s+$/, ""), t, it) : div(), {}));
      if (geo) view.geo.set(it.key, geo);
      const b = bubble(t, w).when(it.kind === "pending", (x) => x.opacity(0.6)).children(kids)
        .when(Boolean(geo), (x) => x.id(`ub-${idOf(it.key)}`).on_size_change((size) => { geo.w = size.width / (view.z || 1); }));
      const missing = r.state === "unconfirmed";
      return v_flex().w_full().items_end().gap(4).child(b)
        .when(it.kind === "pending", (v) => v.child(h_flex().pr(4).gap(6).text_size(TS.meta()).text_color(t.muted)
          .when(!missing, (h) => h.child(spinnerIcon(11, t.dim)))
          .child(missing ? "Not confirmed" : r.state === "running" ? "Running…" : r.steer ? `Steered · ${view.p.name} reads it at its next step` : "Sending…")));
    }
    case "resolve": {
      const { show, dismiss, short, gap } = deliveryButtons(w, TEXT());
      const button = (label, width, color) => h_flex().w(width).h(fs(28)).justify_center().rounded(R.sm)
        .text_color(color).cursor_pointer().hover((s) => s.bg(t.hover)).active((s) => s.bg(t.selected)).child(label);
      return h_flex().w_full().justify_end().gap(gap).text_size(TS.ui())
        .child(button(short ? "Terminal" : "Show the terminal", show, t.accent))
        .child(button("Dismiss", dismiss, t.muted));
    }
    case "file": {
      const f = it.file;
      const label = baseName(f.path) + (f.line ? `:${f.line}` : "");
      return h_flex().w_full().h(30).gap(8).px(8).rounded(R.sm).cursor_pointer().text_size(TS.ui()).text_color(t.accent)
        .when(!it.measuring, (h) => h.id(`file-${idOf(it.key)}`).tooltip(f.path))
        .hover((s) => s.bg(t.hover)).active((s) => s.bg(t.selected)).child(icon("file-text", 14))
        .child(div().max_w(Math.max(64, w * 0.55)).truncate().child(label))
        .child(div().flex_1().min_w(0).truncate().text_size(TS.meta()).text_color(t.muted).child(f.folder))
        .child(icon("external-link", 13));
    }
    case "hc": {
      const r = it.r;
      const who = r.from?.name ?? r.from?.address ?? "Another agent";
      const first = r.text.split("\n").find((l) => l.trim()) ?? "";
      return v_flex().w_full().items_end().child(v_flex().w(Math.min(420, Math.floor(w * 0.8))).when(it.open, (v) => v.w(Math.floor(w * 0.8)))
        .bg(t.popover).rounded(R.lg).px(12).py(8).gap(8).cursor_pointer().hover((s) => s.bg(t.raised))
        .child(h_flex().gap(6).items_center().min_w(0).text_size(TEXT())
          .child(icon("message-circle", 14, t.dim)).child(div().flex_none().text_color(t.foreground).child(who))
          .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(it.open ? "" : first))
          .child(chevron(it.open, 14, t.dim)))
        .when(it.open, (v) => v.child(measured(it, "report", r.text, mdView(`hc-${it.key}`, r.text, t, bodySize(), leading(), t.messageText, false, t.popover)))));
    }
    case "cmd-user": {
      const r = it.r;
      // A long path or word in it wraps inside the bubble (min_w 0 lets the text shrink to it); the
      // skill's ✦ sits 8 px before it, centred on its first line.
      return v_flex().w_full().items_end().gap(4).child(bubble(t, w).child(h_flex().min_w(0).gap(8).items_start()
        .when(r.skill, (h) => h.child(div().flex_none().h(F.lh).flex().items_center().child(icon("sparkles", 14, t.muted))))
        .child(div().flex_1().min_w(0).font_family(MONO()).text_size(TS.ui()).child(`${r.name}${r.args ? " " + r.args : ""}`))));
    }
    case "cmd": {
      // A cut markdown preview ends before a table it would split (half a table shows as raw pipes).
      const mdCut = (ls, n) => { let k = n; if (/^\s*\|/.test(ls[k] ?? "")) while (k > 0 && /^\s*\|/.test(ls[k - 1])) k--; return k || n; };
      const r = it.r, o = r.output;
      const lines = String(o.md ?? o.text ?? "").split("\n");
      const long = lines.length > 10;
      const shown = it.open || !long ? lines : lines.slice(0, o.md != null ? mdCut(lines, 8) : 8);
      const md = o.md != null ? shown.join("\n") : null;
      return v_flex().w_full().gap(6).rounded(R.md).border_1().border_color(t.border).bg(t.surface).px(12).py(10).text_size(TS.ui())
        .child(h_flex().gap(8).items_center().text_color(t.muted)
          .child(icon("terminal", 14, t.dim)).child(div().font_family(MONO()).text_size(TS.meta()).text_color(t.foreground).child(r.name))
          .child("· Local command").child(div().flex_1())
          .when(long, (h) => h.child(h_flex().gap(4).text_size(TS.meta()).text_color(t.dim).cursor_pointer().hover((s) => s.text_color(t.foreground))
            .child(it.open ? "Show less" : `Show all ${lines.length} lines`).child(chevron(it.open, 12)))))
        .child(o.md != null
          ? measured(it, "command", md, mdView(`cmd-${r.key}-${it.open ? 1 : 0}`, md, t, fs(13), lh(20), null, false, t.surface))
          : v_flex().font_family(MONO()).text_size(TS.meta()).line_height(lh(20)).text_color(t.muted).w_full().min_w(0).children(shown.map((l) => div().w_full().min_w(0).child(l || " "))));
    }
    case "bash": {
      const r = it.r;
      return v_flex().w_full().gap(6)
        .child(v_flex().w_full().items_end().child(bubble(t, w).child(div().min_w(0).font_family(MONO()).text_size(TS.ui()).child(`!${r.command}`))))
        .when(Boolean(r.output), (v) => v.child(v_flex().w_full().rounded(R.md).border_1().border_color(t.border).bg(C.code).px(10).py(8)
          .font_family(MONO()).text_size(TS.meta()).line_height(lh(20)).text_color(r.error ? C.del : t.muted)
          .children(r.output.lines.slice(0, 20).map((l) => div().w_full().min_w(0).child(l || " ")))
          .when(r.output.total > 20, (x) => x.child(div().text_color(t.dim).child(`… ${r.output.total - 20} more lines`)))));
    }
    case "divider":
      return h_flex().w_full().gap(10).items_center().text_size(TS.meta()).text_color(t.dim)
        .child(div().flex_1().h(1).bg(t.border)).child(it.r.text).child(div().flex_1().h(1).bg(t.border));
    case "note":
      return h_flex().w_full().gap(6).items_center().text_size(TS.meta()).text_color(t.dim).child(icon("circle-x", 12, t.dim)).child(it.r.text);
    case "md":
      return div().w_full().child(prose(`md-${it.key}`, it.md, t, t.messageText, it));
    case "code": return codeBlock(view, it, t, w);
    case "mmd-head": return diagramHead(view, it, t);
    case "mmd": return diagramBody(view, it, t, w);
    case "acts": {
      const r = it.r;
      return h_flex().w_full().px(4).gap(8).items_center().text_size(TS.meta()).text_color(t.dim).opacity(0.75).hover((s) => s.opacity(1))
        .when(r.interrupted, (h) => h.child(div().px(6).h(18).rounded(R.full).bg(t.raised).text_size(TS.tiny()).text_color(t.muted).flex().items_center().child("Interrupted")))
        .child(h_flex().size(24).rounded(R.sm).items_center().justify_center().hover((s) => s.bg(t.raised).text_color(t.foreground))
          .child(icon(view.copied === r.key ? "check" : "copy", 14)))
        .child(clock(r.at));
    }
    case "fold": return foldRow(view, it, t);
    case "tool": return toolRow(view, it, t);
    case "group": {
      const g = it.g;
      const running = g.tools.some((x) => x.status === "running");
      return cardLine(t, it.open, div().w(S.mark).flex_none().flex().justify_center().child(icon(g.icon, S.mark, t.dim)),
        [div().flex_1().min_w(0).truncate().text_color(t.muted).child(g.label)], running ? spinnerIcon(12, t.dim) : null);
    }
    case "detail": return detail(view, it, t);
    case "step": return div().w_full().pl(30).pr(4).child(measured(it, "step", it.text, mdView(`st-${it.key}`, it.text, t, fs(13.5), lh(21), t.muted)));
    case "thinking": return workLine(t, { icon: "brain", children: [div().text_color(t.muted).child("Thinking")], running: true, pulse: true, key: it.key });
    case "todos":
      return v_flex().w_full().pl(30).text_size(TS.ui()).line_height(lh(24)).text_color(t.muted)
        .children(it.todos.slice(0, 12).map((x) => div().truncate()
          .text_color(x.status === "completed" ? t.dim : x.status === "in_progress" ? t.foreground : t.muted)
          .when(x.status === "completed", (d) => d.line_through())
          .child(`${x.status === "completed" ? "✓" : x.status === "in_progress" ? "◌" : "○"} ${x.status === "in_progress" && x.activeForm ? x.activeForm : x.content}`)));
    case "end": return div().w_full().h(8);
    default: return div();
  }
}

/** "Worked for 1m 12s ›" (a finished turn), or the running one: "Working for 0:42". */
function foldRow(view, it, t) {
  const r = it.r;
  if (r.running) {
    const ms = r.started ? Date.now() - r.started : r.ms;
    const sp = view.spin;
    const label = it.blocked ? `${view.askPending ? "Waiting for your answer" : "Waiting for approval"} · ${duration(ms, true)}` : `Working for ${duration(ms, true)}`;
    return h_flex().w_full().gap(6).items_center().pt(4).pb(8).border_b_1().border_color(C.line).text_size(TEXT()).text_color(t.muted)
      .cursor_pointer().hover((s) => s.text_color(t.foreground))
      .child(chevron(it.open, 14))
      .when(!it.blocked, (h) => h.child(spinnerIcon(14, t.muted)))
      .child(div().id(`pulse-${idOf(r.key)}`).when(!it.blocked, (d) => d.loop("opacity", { from: 1, to: 0.45, period: 1200 })).child(label))
      .when(Boolean(sp?.tokens) && !it.blocked, (h) => h.child(div().text_size(TS.meta()).text_color(t.dim).child(`↓ ${sp.tokens} tokens`)))
      .child(div().flex_1()).child(div().text_size(TS.meta()).text_color(t.dim).child(clock(r.started)));
  }
  const declined = r.interrupted && r.items.some((i) => i.tool?.declined);
  // A later run of tools in the turn (between its texts) says what they did; the first, how long.
  const label = r.sub && !r.interrupted ? r.label : declined ? `Declined after ${duration(r.ms)}` : r.interrupted ? `You stopped after ${duration(r.ms)}` : `Worked for ${duration(r.ms)}`;
  return h_flex().w_full().gap(4).items_center().pt(4).pb(8).border_b_1().border_color(C.line).text_size(TEXT()).text_color(t.muted)
    .cursor_pointer().hover((s) => s.text_color(t.foreground))
    .child(chevron(it.open, 14)).child(label)
    .child(div().flex_1())
    .when(Boolean(it.bg), (h) => h.child(h_flex().gap(5).items_center().text_size(TS.meta()).text_color(t.dim)
      .child(div().size(5).rounded(R.full).bg(t.dim)).child(it.bg)).child(div().w(8)))
    .when(!r.sub, (h) => h.child(div().text_size(TS.meta()).text_color(t.dim).child(clock(r.started))));
}

/** One work line: a 24 px icon column, the sentence, then time, a failure mark, a chevron. */
function workLine(t, { icon: name, children, open = false, expandable = false, running = false, failed = false, pulse = false, at = null, warn = false, key = null }) {
  return h_flex().w_full().min_h(fs(24)).gap(6).items_center().px(2).rounded(R.sm).text_size(TEXT()).line_height(LH())
    .when(expandable, (h) => h.cursor_pointer().hover((s) => s.bg(t.hover)))
    .child(div().w(24).flex_none().flex().justify_center()
      .when(pulse && Boolean(key), (d) => d.id(`ip-${idOf(key)}`).loop("opacity", { from: 1, to: 0.45, period: 1200 }))
      .child(icon(name, 16, warn ? t.working : t.dim)))
    .child(h_flex().flex_1().min_w(0).gap(5).items_center().overflow_hidden().children(children))
    .when(running, (h) => h.child(spinnerIcon(12, t.dim)))
    .when(failed, (h) => h.child(icon("x", 12, C.del)))
    .when(expandable, (h) => h.child(div().opacity(0.7).child(chevron(open, 12, t.dim))));
}

/** One row of a tool card (flow.js edges): the card's fill and side lines, its top edge on the
 *  first row and its bottom on the last. The space above the first and below the last stays outside
 *  it; the rest is inside. It fills its slot (rows' heights are snapped, flow.js snap). */
function cardPiece(view, it, t, w) {
  const top = it.edge === "first" || it.edge === "only", end = it.edge === "last" || it.edge === "only";
  const line = mix("#ffffff", parseInt(K.line.slice(7), 16) / 255, t.canvas);
  const piece = v_flex().w_full().px(SP.cardPad).bg(mix("#ffffff", K.card, t.canvas)).border_l_1().border_r_1().border_color(line)
    .when(!it.measuring, (v) => v.flex_1())
    .pt((top ? SP.cardPad : 0) + (top ? 0 : it.above ?? 0)).pb((end ? SP.cardPad : 0) + (end ? 0 : it.below ?? 0))
    .when(top, (v) => v.border_t_1().rounded_t(R.card)).when(end, (v) => v.border_b_1().rounded_b(R.card))
    .child(drawBody(view, it, t, w));
  return v_flex().w(w).when(!it.measuring, (v) => v.h_full()).pt(top ? it.above ?? 0 : 0).pb(end ? it.below ?? 0 : 0).child(piece);
}

/** A tool card's row: a 16 px mark, what it says, something at the end, then a chevron. */
function cardLine(t, open, mark, kids, end) {
  return h_flex().w_full().min_h(fs(S.row)).px(SP.rowX).gap(SP.row).items_center().rounded(R.row).text_size(TEXT()).line_height(LH())
    .cursor_pointer().hover((s) => s.bg(t.hover))
    .child(mark).children(kids).when(Boolean(end), (h) => h.child(end))
    .child(div().flex_none().opacity(0.7).child(chevron(open, 12, t.dim)));
}

/** A tool in its card: ✓ / ✗ and the exit code / a spinner / a dot (stopped with no result), the
 *  tool's name, its target dimmed, the lines it changed, how long it took. */
function toolRow(view, it, t) {
  const x = it.t;
  const st = toolState(x, it.live);
  const mark = div().w(S.mark).flex_none().flex().items_center().justify_center()
    .child(st.state === "run" ? spinnerIcon(14, t.dim) : st.state === "ok" ? icon("circle-check", S.mark, C.add) : st.state === "fail" ? icon("circle-x", S.mark, C.del)
      : div().size(6).rounded(R.full).bg(t.dim));
  const mono = (d) => d.font_family(MONO()).text_size(TS.meta());
  const kids = [
    mono(div().flex_none().font_weight(600).text_color(t.foreground)).child(String(x.name ?? x.verb).replace(/^mcp__/, "").split("__").pop()),
    mono(div().flex_1().min_w(0).truncate().text_color(t.dim)).child(x.target ?? ""),
  ];
  if (x.diff && (x.diff.add || x.diff.del)) kids.push(h_flex().flex_none().gap(4).font_family(MONO()).text_size(TS.meta())
    .child(div().text_color(C.add).child(`+${x.diff.add}`)).child(div().text_color(C.del).child(`−${x.diff.del}`)));
  if (st.note) kids.push(div().flex_none().max_w(220).truncate().font_family(MONO()).text_size(TS.meta()).text_color(st.state === "fail" ? C.del : t.dim).child(st.note));
  return div().when(it.inGroup, (d) => d.pl(24))
    .child(cardLine(t, it.open, mark, kids, div().flex_none().min_w(32).flex().justify_end().text_size(TS.meta()).text_color(t.dim).child(toolTime(x))));
}

/** What a tool shows when opened: a diff, a command and its output, a question's answers, a plan. */
function detail(view, it, t) {
  const x = it.t;
  const box = () => v_flex().w_full().rounded(R.sm).border_1().border_color(t.border).overflow_hidden();
  // Command output and diffs wrap inside the reading column.
  const mono = (lines, color = t.muted) => v_flex().w_full().min_w(0).font_family(MONO()).text_size(TS.meta()).line_height(lh(20)).text_color(color)
    .children(lines.map((l) => div().w_full().min_w(0).child(l || " ")));
  const outLines = (o) => {
    if (!o || !o.total) return null;
    const lines = o.lines.slice(0, OUT_LINES);
    return v_flex().gap(0).child(mono(lines, x.status === "error" ? C.del : t.muted))
      .when(o.total > lines.length, (v) => v.child(div().pt(2).text_size(TS.meta()).text_color(t.dim).child(`… ${o.total - lines.length} more lines`)));
  };
  let el;
  if (x.kind === "edit" && x.diff?.total) {
    const lines = x.diff.lines.slice(0, 60);
    el = box().child(h_flex().px(10).py(5).bg(t.surface).border_b_1().border_color(t.border).text_size(TS.meta()).text_color(t.muted)
      .child(div().flex_1().min_w(0).truncate().child(x.target))
      .child(h_flex().gap(4).font_family(MONO()).child(div().text_color(C.add).child(`+${x.diff.add}`)).child(div().text_color(C.del).child(`−${x.diff.del}`))))
      .children(lines.map((l) => div().w_full().px(10).font_family(MONO()).text_size(TS.meta()).line_height(lh(20)).min_w(0)
        .when(l[0] === "+", (d) => d.bg(C.addBg).text_color(C.addFg)).when(l[0] === "-", (d) => d.bg(C.delBg).text_color(C.delFg))
        .when(l[0] !== "+" && l[0] !== "-", (d) => d.text_color(l === "@@" ? t.dim : C.diffFg)).child(l === "@@" ? "⋯" : l || " ")))
      .when(x.diff.total > lines.length, (v) => v.child(div().px(10).py(4).text_size(TS.meta()).text_color(t.dim).child(`… ${x.diff.total - lines.length} more lines`)));
  } else if (x.kind === "command") {
    const cmd = String(x.input.command ?? x.input.code ?? "").split("\n").slice(0, 6);
    el = v_flex().w_full().gap(6)
      .when(cmd.some((l) => l.trim()), (v) => v.child(box().bg(C.code).px(10).py(8).child(mono(cmd, t.foreground))))
      .child(outLines(x.output) ?? div().text_size(TS.meta()).text_color(t.dim).child(x.status === "running" ? "Running…" : "No output"));
  } else if (x.kind === "ask") {
    const qs = view.p.askQuestions(x), ans = view.p.askAnswers(x) ?? {};
    el = v_flex().w_full().gap(4).text_size(TS.ui()).children(qs.map((q) => h_flex().gap(6).min_w(0)
      .child(div().flex_none().text_color(t.muted).child(q.question)).child(div().text_color(t.dim).child("→"))
      .child(div().min_w(0).truncate().text_color(t.foreground).child(ans[q.question] ?? (x.status === "running" ? "…" : "—")))));
  } else if (x.kind === "plan" && x.input.plan) {
    const plan = String(x.input.plan).split("\n").slice(0, 60).join("\n");
    el = measured(it, "plan", plan, mdView(`plan-${x.id}`, plan, t, fs(13.5), lh(21), null, false));
  } else if (x.kind === "agent") {
    el = v_flex().w_full().gap(6)
      .child(div().text_size(TS.ui()).text_color(t.muted).child(String(x.input.prompt ?? "").split("\n").slice(0, 4).join(" ").slice(0, 400)))
      .child(outLines(x.output) ?? div().text_size(TS.meta()).text_color(t.dim).child("Working…"));
  } else if (x.kind === "read") {
    el = v_flex().w_full().gap(4).child(div().text_size(TS.meta()).text_color(t.dim).child(shortPath(x.input.file_path, view.cwd)))
      .child(outLines(x.output) ?? div());
  } else {
    const input = Object.entries(x.input ?? {}).filter(([, v]) => v != null && v !== "").slice(0, 6)
      .map(([k, v]) => `${k}: ${typeof v === "string" ? v.split("\n")[0] : JSON.stringify(v)}`.slice(0, 200));
    el = v_flex().w_full().gap(6).when(input.length > 0, (v) => v.child(mono(input, t.dim))).child(outLines(x.output) ?? div());
  }
  // Under its row's text: past the row's padding, mark and gap.
  return div().w_full().min_w(0).overflow_hidden().pl(SP.rowX + S.mark + SP.row).pr(SP.rowX).pb(SP.cardPad).child(el);
}

/** A fenced code block: its language and Copy, then the lines coloured (colorLine). `it.under`:
 *  a diagram's source, under its header (diagramHead). */
function codeBlock(view, it, t, w) {
  const p = it.p;
  const id = `${it.r.key}:${it.i}`;
  const card = it.under ? v_flex().w_full().rounded_b(R.md).border_l_1().border_r_1().border_b_1() : v_flex().w_full().rounded(R.md).border_1();
  return card.border_color(t.border).bg(C.code).overflow_hidden()
    .child(h_flex().h(28).px(12).items_center().border_b_1().border_color(t.border).text_size(TS.meta()).text_color(t.dim)
      .child(div().flex_1().child(it.under ? "Source" : p.lang || "code"))
      .child(h_flex().gap(4).items_center().cursor_pointer().hover((s) => s.text_color(t.foreground))
        .child(icon(view.copied === id ? "check" : "copy", 12)).child(view.copied === id ? "Copied" : "Copy")))
    .child(codeLines(p.code, it.under ? null : p.lang, t, w));
}

/** Keep continuation rows inside the card. Leave some room for wider mono fonts;
 *  the inner runs may also wrap natively, including a single long unbroken identifier. */
function codeLines(code, lang, t, w) {
  const size = fs(LOOK.reading.codeSize);
  const cols = Math.max(8, Math.floor((w - 52) / (size * 0.64)));
  const { rows, clipped } = codePreview(code, lang, cols, CODE_LINES);
  return v_flex().w_full().min_w(0).px(14).py(12).font_family(reading.code).text_size(size).line_height(`${size * reading.leading}px`).text_color(CODE_FG)
    .children(rows.map(({ runs, indent }) =>
      h_flex().w_full().min_w(0).items_start().flex_wrap().pl(indent ? 16 : 0)
        .children(runs.length ? runs.map((r) => div().min_w(0).text_color(r.kind ? C.syntax[r.kind] : CODE_FG).child(r.text)) : [div().child(" ")])))
    .when(clipped, (v) => v.child(div().pt(4).text_size(TS.meta()).text_color(t.dim).child("… Preview shortened · Copy includes all code")));
}

// ---------------------------------------------------------------------------------------------
// Mermaid diagrams (mermaid.js makes them; the look follows ChmaraX/herdr-chat, MIT, rich.js)

const CODE_FG = "#d6d6dc";
/** The colours a diagram is drawn in: the code card's. */
export const diagramColors = () => { const t = theme(); return mmdColors(C.code, CODE_FG, t.accent ?? "#7aa2f7", t.muted ?? "#8b8d94", t.border ?? "#3f4147"); };
const DIAGRAM_H = 560;                        // the tallest a diagram is drawn in the column

/** A diagram's header: "mermaid" and how it shows, and Show source / Show diagram (a click flips it). */
function diagramHead(view, it, t) {
  const note = it.state === "wait" ? " · drawing…" : it.state === "text" ? " · shown as text" : "";
  return h_flex().w_full().h(28).px(12).gap(8).items_center().rounded_t(R.md).border_1().border_color(t.border).bg(C.code)
    .text_size(TS.meta()).text_color(t.dim)
    .child(div().flex_1().min_w(0).truncate().child(`mermaid${note}`))
    .child(h_flex().gap(4).items_center().cursor_pointer().hover((s) => s.text_color(t.foreground))
      .child(icon(it.src ? "image" : "code", 12)).child(it.src ? "Show diagram" : "Show source"));
}

/** A diagram: the picture (a click shows it large), else while it's drawn or when it can't be,
 *  its text (beautiful-mermaid's ASCII drawing, or the source). */
function diagramBody(view, it, t, w) {
  const e = it.measuring ? view.diagrams.peek(it.p.code, diagramColors()) : view.diagrams.want(it.p.code, diagramColors());
  const card = v_flex().w_full().rounded_b(R.md).border_l_1().border_r_1().border_b_1().border_color(t.border).bg(C.code).overflow_hidden();
  if (e?.state === "ok" && it.state === "ok") {
    const rel = view.thumb(e.path);
    const size = fitDiagram(e.w, e.h, w - 30, DIAGRAM_H);
    return card.items_center().p(14).cursor_pointer()
      .child(rel ? image(rel).w(size.w).h(size.h) : div().w(size.w).h(size.h));
  }
  const text = e?.state === "text" && e.ascii ? e.ascii : it.p.code;
  return card
    .when(e?.state === "text", (v) => v.child(div().px(14).pt(10).text_size(TS.meta()).text_color(t.dim).child(`Not drawn: ${e.error}`)))
    .child(codeLines(text, null, t, w));
}

export { clock, baseName };
