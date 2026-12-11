// Chat mode's usage: the context the conversation fills, and the 5-hour and 7-day limits.
// The context comes from the log (the last reply's tokens). The limits only reach Claude Code's
// status line command, so with "Usage limits in chat" on (Settings > Look) Threads puts its relay
// (usage-relay.cjs, .py or .ps1 beside this file) in front of that command: the relay saves what
// Claude Code hands it, one file per session, and passes the same text on to the person's own
// status line, whose output is the screen's as before. Only `statusLine` in Claude's settings.json
// changes; the rest of the file stays byte for byte, and turning the switch off puts the old
// value back as it was written. No imports: tests/chat.test.mjs runs these rules.

/** Claude Code keeps this much of the window free: room for the summary it writes (at most 20K
 *  output tokens) and a 13K buffer. /context shows the two together as "Autocompact buffer". */
export const COMPACT_RESERVE = 33000;

/** The colour a share calls for: "" up to 69%, "warn" from 70%, "bad" from 90%. */
export function level(pct) {
  if (!Number.isFinite(pct)) return "";
  return pct >= 90 ? "bad" : pct >= 70 ? "warn" : "";
}

/** 197000 -> "197K", 1000000 -> "1M", 1250000 -> "1.3M", 840 -> "840". */
export function tokens(n) {
  if (!Number.isFinite(n)) return "";
  if (n >= 999500) { const m = n / 1e6; return `${m >= 10 || Math.abs(m - Math.round(m)) < 0.05 ? Math.round(m) : m.toFixed(1)}M`; }
  if (n >= 1000) return `${Math.round(n / 1000)}K`;
  return String(Math.round(n));
}

/** The context window: what the status line said (exact), else from the model and what's used.
 *  Claude 5 models (the status line says 1M for them), a model named with [1m], or more used than
 *  200K fits, mean 1M; so does a share on the screen ("context 20%") only 1M explains. */
export function contextWindow({ saved = null, model = null, used = null, screenPct = null } = {}) {
  const exact = saved?.context_window?.context_window_size;
  if (Number.isFinite(exact) && exact > 0) return exact;
  if (/\[1m\]/i.test(String(model ?? ""))) return 1000000;
  const gen = /claude-(?:opus|sonnet|haiku|fable)-(\d+)/i.exec(String(model ?? ""));
  if (gen && Number(gen[1]) >= 5) return 1000000;
  if (Number.isFinite(used) && used > 200000) return 1000000;
  if (Number.isFinite(used) && Number.isFinite(screenPct) && screenPct > 0 && used / (screenPct / 100) > 400000) return 1000000;
  return 200000;
}

/** The context in numbers: { used, window, pct, compactAt, left } (left: tokens until auto-compact). */
export function contextInfo(used, window) {
  if (!Number.isFinite(used) || !Number.isFinite(window) || window <= 0) return null;
  const compactAt = Math.max(0, window - COMPACT_RESERVE);
  return { used, window, pct: Math.min(100, Math.round(used / window * 100)), compactAt, left: Math.max(0, compactAt - used) };
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const two = (n) => String(n).padStart(2, "0");
/** "19:30" in local time, with the weekday first ("Thu 09:00") when asked. */
export function clock(ms, weekday = false) {
  const d = new Date(ms);
  return `${weekday ? DAYS[d.getDay()] + " " : ""}${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** How long until a time: "in 4 h 2 min", "in 18 min", "in under a minute"; null once past. */
export function countdown(ms, now = Date.now()) {
  const left = ms - now;
  if (!Number.isFinite(left) || left <= 0) return null;
  const mins = Math.ceil(left / 60000);
  if (left < 60000) return "in under a minute";
  const h = Math.floor(mins / 60), m = mins % 60;
  if (h >= 24) { const d = Math.floor(h / 24), hh = h % 24; return `in ${d} d${hh ? ` ${hh} h` : ""}`; }
  return h ? `in ${h} h${m ? ` ${m} min` : ""}` : `in ${m} min`;
}

/** A limit as the card shows it: { pct, level, resetsAt (ms), passed }, or null when absent. */
export function limitOf(x, now = Date.now()) {
  const pct = Number(x?.used_percentage);
  if (!Number.isFinite(pct)) return null;
  const r = Number(x?.resets_at);
  // resets_at is in seconds; a number in milliseconds is taken as it is.
  const resetsAt = Number.isFinite(r) && r > 0 ? (r < 1e11 ? r * 1000 : r) : null;
  const passed = resetsAt != null && resetsAt <= now;
  const p = Math.max(0, Math.min(100, Math.round(pct)));
  return { pct: p, level: level(p), resetsAt, passed };
}

/** A saved status line file: { at, session, window, five, seven } (five/seven: limitOf), or null. */
export function readSaved(text, now = Date.now()) {
  let j = null;
  try { j = text ? JSON.parse(text) : null; } catch { return null; }
  if (!j || typeof j !== "object") return null;
  return {
    at: Number(j.at) || null,
    session: j.session_id ?? null,
    context_window: j.context_window ?? null,
    five: limitOf(j.rate_limits?.five_hour, now),
    seven: limitOf(j.rate_limits?.seven_day, now),
  };
}

// ---------------------------------------------------------------- Claude's settings.json

/** A relay command is Threads' when it runs usage-relay from a threads-chat folder. */
export const isRelay = (cmd) => /threads-chat[\\/]+usage-relay\.(cjs|py|ps1)\b/.test(String(cmd ?? ""));

/** The command to put in statusLine: the relay, then (piped, so it runs in the shell Claude Code
 *  uses, as before) the person's own command. Grouped in ( ) when it chains commands itself. */
export function relayCommand(relay, original) {
  const own = String(original ?? "").trim();
  if (!own) return `${relay} --quiet`;
  return `${relay} | ${/[|&;]/.test(own) ? `(${own})` : own}`;
}

/** The person's own command inside a relay command (when the saved value is missing). */
export function ownCommand(cmd) {
  const s = String(cmd ?? "");
  if (!isRelay(s) || /\s--quiet\s*$/.test(s)) return null;
  const at = s.indexOf(" | ");
  if (at < 0) return null;
  const rest = s.slice(at + 3).trim();
  return /^\(.*\)$/s.test(rest) ? rest.slice(1, -1) : rest;
}

// Where a JSON value ends, from its first character; -1 when it doesn't parse that far.
function valueEnd(text, i) {
  const c = text[i];
  if (c === '"') {
    for (let j = i + 1; j < text.length; j++) { if (text[j] === "\\") j++; else if (text[j] === '"') return j + 1; }
    return -1;
  }
  if (c === "{" || c === "[") {
    let depth = 0;
    for (let j = i; j < text.length; j++) {
      const d = text[j];
      if (d === '"') { const e = valueEnd(text, j); if (e < 0) return -1; j = e - 1; }
      else if (d === "{" || d === "[") depth++;
      else if (d === "}" || d === "]") { depth--; if (depth === 0) return j + 1; }
    }
    return -1;
  }
  const m = /^(?:true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(text.slice(i));
  return m ? i + m[0].length : -1;
}
const lastOf = (list, key) => { for (let i = list.length - 1; i >= 0; i--) if (list[i].key === key) return list[i]; return null; };
const skipWs = (text, i) => { while (i < text.length && /\s/.test(text[i])) i++; return i; };

/** The top-level members of a JSON object's text, in order: { key, start, colon, vStart, vEnd }
 *  (start: the key's quote). null when the text isn't one object. */
export function members(text) {
  let i = skipWs(text, text.charCodeAt(0) === 0xfeff ? 1 : 0);
  if (text[i] !== "{") return null;
  const out = [];
  i = skipWs(text, i + 1);
  if (text[i] === "}") return skipWs(text, i + 1) === text.length ? { list: out, open: text.indexOf("{"), close: i } : null;
  for (;;) {
    if (text[i] !== '"') return null;
    const kEnd = valueEnd(text, i);
    if (kEnd < 0) return null;
    let key;
    try { key = JSON.parse(text.slice(i, kEnd)); } catch { return null; }
    const colon = skipWs(text, kEnd);
    if (text[colon] !== ":") return null;
    const vStart = skipWs(text, colon + 1);
    const vEnd = valueEnd(text, vStart);
    if (vEnd < 0) return null;
    out.push({ key, start: i, vStart, vEnd });
    i = skipWs(text, vEnd);
    if (text[i] === ",") { i = skipWs(text, i + 1); continue; }
    if (text[i] === "}") return skipWs(text, i + 1) === text.length ? { list: out, open: text.indexOf("{"), close: i } : null;
    return null;
  }
}

// The file's own way of writing: its line ending and the indent of a top-level member.
function styleOf(text, m) {
  const nl = text.includes("\r\n") ? "\r\n" : "\n";
  const first = m.list[0];
  let indent = "  ";
  if (first) { const ls = text.lastIndexOf("\n", first.start); indent = text.slice(ls + 1, first.start); if (/\S/.test(indent)) indent = ""; }
  return { nl, indent };
}
// A value written as the file writes: nested lines indented one more step than the member.
function writeValue(value, { nl, indent }) {
  const step = indent || "  ";
  return JSON.stringify(value, null, step).split("\n").join(nl + indent);
}

/** Claude's settings with the relay in statusLine. Returns { text, original } (original: the old
 *  value's text exactly as written, or null when there was none), or { error }, or { same: true }
 *  when the relay is in already. Nothing else in the file changes. */
export function wrapSettings(text, relay) {
  const src = text ?? "";
  if (!src.trim()) {
    const value = { type: "command", command: relayCommand(relay, null) };
    return { text: `{\n  "statusLine": ${writeValue(value, { nl: "\n", indent: "  " })}\n}\n`, original: null, created: true };
  }
  const m = members(src);
  if (!m) return { error: "Claude's settings.json isn't plain JSON, so Threads left it alone" };
  const style = styleOf(src, m);
  const at = lastOf(m.list, "statusLine");
  if (at) {
    let old;
    try { old = JSON.parse(src.slice(at.vStart, at.vEnd)); } catch { return { error: "statusLine in Claude's settings.json can't be read" }; }
    if (old && typeof old === "object" && isRelay(old.command)) return { same: true };
    const own = old && typeof old === "object" && old.type === "command" ? old.command : null;
    const value = old && typeof old === "object" ? { ...old, type: "command", command: relayCommand(relay, own) } : { type: "command", command: relayCommand(relay, null) };
    return { text: src.slice(0, at.vStart) + writeValue(value, style) + src.slice(at.vEnd), original: src.slice(at.vStart, at.vEnd) };
  }
  const value = writeValue({ type: "command", command: relayCommand(relay, null) }, style);
  const last = m.list.at(-1);
  if (!last) return { text: src.slice(0, m.close) + `${style.nl}${style.indent || "  "}"statusLine": ${value}${style.nl}` + src.slice(m.close), original: null };
  return { text: src.slice(0, last.vEnd) + `,${style.nl}${style.indent}"statusLine": ${value}` + src.slice(last.vEnd), original: null };
}

/** Claude's settings with statusLine as it was: `original` its old text (null: there was none;
 *  undefined: not known, so taken out of the relay command). Returns { text }, { same: true }
 *  when the relay isn't there (the person changed it since: theirs stays), or { error }. */
export function unwrapSettings(text, original) {
  const src = text ?? "";
  const m = members(src);
  if (!m) return { error: "Claude's settings.json isn't plain JSON, so Threads left it alone" };
  const at = lastOf(m.list, "statusLine");
  if (!at) return { same: true };
  let now;
  try { now = JSON.parse(src.slice(at.vStart, at.vEnd)); } catch { return { same: true }; }
  if (!now || typeof now !== "object" || !isRelay(now.command)) return { same: true };
  if (original === undefined) {
    const own = ownCommand(now.command);
    if (own) {
      const value = Object.fromEntries(Object.entries(now).map(([k, v]) => [k, k === "command" ? own : v]));
      return { text: src.slice(0, at.vStart) + writeValue(value, styleOf(src, m)) + src.slice(at.vEnd) };
    }
    original = null;
  }
  if (original != null) return { text: src.slice(0, at.vStart) + original + src.slice(at.vEnd) };
  // There was none: the member goes, with the comma that joined it.
  const i = m.list.indexOf(at);
  if (i > 0) return { text: src.slice(0, m.list[i - 1].vEnd) + src.slice(at.vEnd) };
  if (m.list.length > 1) return { text: src.slice(0, at.start) + src.slice(m.list[1].start) };
  return { text: src.slice(0, m.open + 1) + src.slice(m.close) };
}
