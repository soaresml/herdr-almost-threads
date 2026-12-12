// Chat mode's text: how Markdown is prepared for Herdr's TextView and how big the text is.
// No imports, so `node tests/chat.test.mjs` can load it. `mdChunks` is adapted from
// ChmaraX/herdr-chat (MIT, herdr-app/mods/chat/rich.js).

/**
 * The chat's text follows Herdr's text settings, as the terminal does: `font_size` (14 when
 * unset) is the body size and `font_weight` its weight; every other size scales with the body
 * (`k`). `lh` is the body's line height, 1.625 times the size (as ChatGPT's answers, measured).
 */
export function fontFrom(s) {
  const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.min(hi, Math.max(lo, n)) : d; };
  const size = num(s?.font_size, 10, 28, 14);
  const weight = Math.round(num(s?.font_weight, 100, 900, 400));
  return { size, weight, k: size / 14, lh: Math.round(size * 1.625 * 4) / 4, key: `${size}/${weight}/${s?.font_family ?? ""}/${s?.ui_font_family ?? ""}` };
}

/** A size given at 14 px body text, scaled to the body (`k`), to half pixels. */
export const scaled = (n, k) => Math.round(n * k * 2) / 2;

const FENCE = /^ {0,3}(`{3,}|~{3,})/;

/**
 * Where the inline code spans are in Markdown: [start, end) offsets (UTF-16, as `highlight_range`
 * takes them), backticks included. Fenced and indented code blocks have none. Herdr's TextView
 * draws inline code on a faint background tight to the letters, with no setting for its colour
 * or room; timeline.js paints a lighter one over each span (rich.js codeTint). Room inside the
 * span can't be narrowed: any space character in it takes a whole cell of the code font.
 */
export function codeSpans(md) {
  const s = String(md ?? "");
  const out = [];
  if (!s.includes("`")) return out;
  let para = null, fence = null, at = 0;
  const flush = () => { if (para != null) spansIn(s.slice(para, at - 1), para, out); para = null; };
  for (const line of s.split("\n")) {
    const start = at;
    at += line.length + 1;
    if (fence) {
      const f = FENCE.exec(line);
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !line.trim().slice(f[1].length).trim()) fence = null;
      continue;
    }
    const f = FENCE.exec(line);
    if (f) { flush(); fence = f[1]; continue; }
    if (!line.trim()) { flush(); continue; }
    if (para == null && /^(?: {4}|\t)/.test(line)) continue;
    if (para == null) para = start;
  }
  at = s.length + 1;
  flush();
  return out;
}

/** The code spans in one paragraph `p` starting at `base` (a run of n backticks closes at the next run of n). */
function spansIn(p, base, out) {
  let i = 0;
  while (i < p.length) {
    const c = p[i];
    if (c === "\\" && i + 1 < p.length) { i += 2; continue; }
    if (c !== "`") { i++; continue; }
    let j = i;
    while (p[j] === "`") j++;
    const n = j - i;
    let k = j, close = -1;
    while (k < p.length) {
      if (p[k] !== "`") { k++; continue; }
      let e = k;
      while (p[e] === "`") e++;
      if (e - k === n) { close = k; break; }
      k = e;
    }
    if (close < 0) { i = j; continue; }
    if (p.slice(j, close).trim()) out.push([base + i, base + close + n]);
    i = close + n;
  }
}

/** The background painted under inline code: 24 lighter than `bg` (darker on a light theme). */
export function codeTint(bg) {
  const m = /^#([0-9a-f]{6})/i.exec(String(bg ?? ""));
  if (!m) return "#ffffff17";
  const v = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  const d = 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2] > 140 ? -24 : 24;
  return `#${v.map((x) => Math.max(0, Math.min(255, x + d)).toString(16).padStart(2, "0")).join("")}`;
}

/**
 * TeX math as code: TextView draws no math, and `_` or `*` inside `$…$` would turn into italics.
 * Inline `$…$` and `$$…$$` on one line become code spans (dollars dropped); a `$$` block on lines
 * of its own is left as it is (TextView shows it as a code block). As pandoc: an opening `$` has
 * no space after it, a closing one none before it and no digit after it; and a digit first with a
 * space inside is money ("$5 and $10 off, $3 more" stays).
 */
export function mathCode(md) {
  const s = String(md ?? "");
  if (!s.includes("$")) return s;
  let fence = null, block = false;
  return s.split("\n").map((line) => {
    const f = FENCE.exec(line);
    if (fence) { if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !line.trim().slice(f[1].length).trim()) fence = null; return line; }
    if (f) { fence = f[1]; return line; }
    const t = line.trim().replace(/^(>\s*)+/, "");
    if (block) { if (t.endsWith("$$")) block = false; return line; }
    if (t.startsWith("$$") && (t === "$$" || !t.slice(2).includes("$$"))) { block = true; return line; }
    return mathSpans(line);
  }).join("\n");
}

function mathSpans(p) {
  let out = "", i = 0;
  const code = (body) => {
    const run = Math.max(0, ...[...body.matchAll(/`+/g)].map((m) => m[0].length));
    const ticks = "`".repeat(run + 1);
    const pad = body.startsWith("`") || body.endsWith("`") ? " " : "";
    return `${ticks}${pad}${body}${pad}${ticks}`;
  };
  while (i < p.length) {
    const c = p[i];
    if (c === "\\" && i + 1 < p.length) { out += p.slice(i, i + 2); i += 2; continue; }
    if (c === "`") {
      // A code span stays as it is.
      let j = i;
      while (p[j] === "`") j++;
      const end = p.indexOf(p.slice(i, j), j);
      if (end < 0) { out += p.slice(i, j); i = j; continue; }
      out += p.slice(i, end + j - i); i = end + j - i; continue;
    }
    if (c !== "$") { out += c; i++; continue; }
    if (p[i + 1] === "$") {
      const end = p.indexOf("$$", i + 2);
      const body = end < 0 ? "" : p.slice(i + 2, end).trim();
      if (body) { out += code(body); i = end + 2; } else { out += "$$"; i += 2; }
      continue;
    }
    let k = -1;
    if (p[i + 1] && !/\s/.test(p[i + 1])) {
      for (let j = i + 1; j < p.length; j++) {
        if (p[j] === "\\") { j++; continue; }
        if (p[j] === "$" && p[j + 1] !== "$" && p[j - 1] !== "$" && !/\s/.test(p[j - 1]) && !/\d/.test(p[j + 1] ?? "")) { k = j; break; }
      }
    }
    // Money, not math: "$5 and $10" (a digit first and a space inside).
    if (k > 0 && /^\d/.test(p.slice(i + 1, k)) && /\s/.test(p.slice(i + 1, k))) k = -1;
    if (k < 0) { out += c; i++; continue; }
    out += code(p.slice(i + 1, k));
    i = k + 1;
  }
  return out;
}

// Markdown as the pieces drawn one TextView each, so the space between paragraphs, lists, tables
// and headings is ours (TextView's own is under half a line): a heading line alone; else split at
// blank lines outside code fences and not inside a list (a loose list stays one piece, its item
// spacing TextView's). Reference-style link definitions need the whole text: then one piece.
const HEADING = /^ {0,3}#{1,6}(\s|$)/;
const LIST = /^ {0,3}([-*+]|\d{1,9}[.)])(\s|$)/;
const REFDEF = /^ {0,3}\[[^\]]+\]:\s/m;
export function mdChunks(text) {
  const src = String(text ?? "");
  if (REFDEF.test(src)) return [{ text: src, heading: false }];
  const out = [];
  let cur = [], fence = null, blank = false;
  const push = () => { if (cur.length) out.push({ text: cur.join("\n"), heading: false }); cur = []; };
  for (const line of src.split("\n")) {
    if (fence) {
      cur.push(line);
      const f = FENCE.exec(line);
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !line.trim().slice(f[1].length).trim()) fence = null;
      continue;
    }
    if (!line.trim()) { blank = cur.length > 0; continue; }
    if (HEADING.test(line)) { push(); out.push({ text: line, heading: true }); blank = false; continue; }
    if (blank) {
      if (LIST.test(cur[0]) && (LIST.test(line) || /^\s/.test(line))) cur.push("");
      else push();
      blank = false;
    }
    const f = FENCE.exec(line);
    if (f) fence = f[1];
    cur.push(line);
  }
  push();
  return out.length ? out : [{ text: " ", heading: false }];
}

/** The space above a piece (at a 14 px body), after `prev` (null: the first). */
export const chunkGap = (heading, prev) => (prev == null ? 0 : heading ? 20 : prev.heading ? 6 : 12);

/** A person's message as Markdown that shows exactly what they typed: every mark escaped, leading
 *  spaces kept (no-break spaces, so they don't make a code block), each line its own line and
 *  blank lines kept. Nothing in it becomes a heading, list, rule, code, link or math. */
export function plainMd(text) {
  return String(text ?? "").replace(/\r\n?/g, "\n").split("\n").map((line) => {
    const lead = /^[ \t]*/.exec(line)[0];
    const body = line.slice(lead.length).replace(/[\\`*_{}\[\]<>()#+\-!|~$=&^]/g, "\\$&").replace(/^(\d+)([.)])/, "$1\\$2");
    const pad = lead.replace(/\t/g, "    ").replace(/ /g, "\u00a0");
    return pad + body || "\u00a0";
  }).join("  \n");
}
