// Chat mode's rules, with no imports so `node tests/chat.test.mjs` can load it: reading Claude
// Code's session log (JSONL) into the rows the chat shows, reading its screen (the prompt, a
// question it asks, what it is doing now), and the steps of sending into it. The chat mod
// (threads-chat) does the reading and drawing; threads-header uses the few helpers about tabs.
// Ideas from adamentwistle/herdr-claude-chat (MIT): Ctrl+S sets a half-typed line aside before a
// send, and a question's options are read again before a key is pressed.

// ---------------------------------------------------------------------------------------------
// Where the log is

/** Claude Code's folder name for a project: every character but a letter or digit becomes "-". */
export const projectSlug = (cwd) => String(cwd ?? "").replace(/[^A-Za-z0-9]/g, "-");

/** "claude-opus-5-5" -> "Opus 5.5"; anything else as it is. */
export function modelLabel(id) {
  const m = /claude-(opus|sonnet|haiku|fable)-(\d+)(?:-(\d+))?/i.exec(id ?? "");
  if (!m) return id ?? "";
  return `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${m[2]}${m[3] ? "." + m[3] : ""}`;
}

/** Whether a terminal runs Claude Code: what it reports to Herdr, else its program. */
export const isClaude = (k) => k?.app === "claude-code" || k?.status?.app === "claude-code" || k?.program?.key === "claude" ||
  /(^|[\\/])claude(\.exe)?$/i.test(k?.foreground?.name ?? "");

// ---------------------------------------------------------------------------------------------
// Reading the log

/** Lines of JSONL into records; a line that isn't JSON (cut short, or not ours) is skipped. */
export function parseLines(text) {
  const out = [];
  for (const line of String(text ?? "").split("\n")) {
    const s = line.trim();
    if (!s || s[0] !== "{") continue;
    try { out.push(JSON.parse(s)); } catch { /* skipped */ }
  }
  return out;
}

const ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g;
export const stripAnsi = (s) => String(s ?? "").replace(ANSI, "");
const PASTED = /<\/?pasted_content\b[^>]*>/g;
const IMAGE_TOKEN = /\[Image #\d+\]\s*/g;
const HC = /^\s*<hc from="([^"]*)"[^>]*>([\s\S]*?)<\/hc>\s*$/;
const INTERRUPTED = /^\[Request interrupted by user[^\]]*\]$/;
const tag = (s, name) => { const m = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(s); return m ? m[1].trim() : null; };

/** "t1y2 project-agent.2" -> { address: "t1y2", name: "project-agent.2" }. */
export function hcSender(from) {
  const [address, ...rest] = String(from ?? "").trim().split(/\s+/);
  return { address: address || null, name: rest.join(" ") || null };
}

/** What a person's line in the log is: a prompt, another agent's message, a note, or nothing to show. */
export function userEntry(rec) {
  if (rec.isMeta || rec.isSidechain || rec.isVisibleInTranscriptOnly && !rec.isCompactSummary) return null;
  if (rec.isCompactSummary) return { kind: "note", text: "對話已壓縮" };
  const c = rec.message?.content;
  let text, images = 0;
  if (typeof c === "string") text = c;
  else if (Array.isArray(c)) {
    if (c.some((b) => b?.type === "tool_result")) return null;
    text = c.filter((b) => b?.type === "text").map((b) => b.text).join("\n");
    images = c.filter((b) => b?.type === "image").length;
  } else return null;
  text = text.replace(PASTED, "").trim();
  if (INTERRUPTED.test(text)) return { kind: "note", text: "已中斷" };
  const hc = HC.exec(text);
  if (hc) return { kind: "hc", from: hcSender(hc[1]), text: hc[2].trim() };
  if (/^<(task-notification|system-reminder|local-command-caveat|artifact-content-authored-by-others)\b/.test(text)) return null;
  const cmd = tag(text, "command-name");
  if (cmd) {
    const args = tag(text, "command-args");
    return { kind: "user", text: args ? `${cmd} ${args}` : cmd, images: 0 };
  }
  const out = tag(text, "local-command-stdout") ?? tag(text, "bash-stdout") ?? tag(text, "bash-stderr");
  if (out !== null) { const first = stripAnsi(out).split("\n").map((l) => l.trim()).filter(Boolean); return first.length ? { kind: "note", text: first.slice(0, 3).join("\n") } : null; }
  const bash = tag(text, "bash-input");
  if (bash !== null) return { kind: "user", text: `! ${bash}`, images: 0 };
  text = text.replace(IMAGE_TOKEN, "").trim();
  if (!text && !images) return null;
  return { kind: "user", text, images };
}

const baseName = (p) => String(p ?? "").replace(/[\\/]+$/, "").split(/[\\/]/).pop();
/** A path as the chat shows it: inside the folder, from there; else its last two parts. */
export function shortPath(p, cwd) {
  const norm = (x) => String(x ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
  const a = norm(p), c = norm(cwd);
  if (c && a.toLowerCase().startsWith(c.toLowerCase() + "/")) return a.slice(c.length + 1);
  const parts = a.split("/");
  return parts.length > 2 ? parts.slice(-2).join("/") : a;
}
const firstLine = (s, n = 120) => { const l = String(s ?? "").split("\n").find((x) => x.trim()) ?? ""; return l.length > n ? l.slice(0, n - 1) + "…" : l.trim(); };
const lineCount = (s) => (s ? String(s).split("\n").length : 0);

/** One tool call as a line: its name and what it acted on (and +/- lines for an edit). */
export function toolSummary(name, input = {}, cwd = null) {
  const i = input ?? {};
  const mcp = /^mcp__(.+?)__(.+)$/.exec(name ?? "");
  if (mcp) return { name: mcp[2], target: mcp[1] };
  switch (name) {
    case "Bash": case "PowerShell": return { name, target: firstLine(i.description || i.command) };
    case "Read": return { name, target: shortPath(i.file_path, cwd) };
    case "Write": return { name, target: shortPath(i.file_path, cwd), diff: `+${lineCount(i.content)}` };
    case "Edit": return { name, target: shortPath(i.file_path, cwd), diff: `+${lineCount(i.new_string)} −${lineCount(i.old_string)}` };
    case "MultiEdit": return { name, target: shortPath(i.file_path, cwd), diff: `${(i.edits ?? []).length} 處` };
    case "NotebookEdit": return { name, target: shortPath(i.notebook_path, cwd) };
    case "Grep": return { name, target: `"${firstLine(i.pattern, 60)}"` };
    case "Glob": return { name, target: firstLine(i.pattern, 80) };
    case "Agent": case "Task": return { name, target: firstLine(i.description || i.prompt, 80) };
    case "WebFetch": return { name, target: firstLine(i.url) };
    case "WebSearch": return { name, target: firstLine(i.query) };
    case "Skill": return { name, target: firstLine(i.skill) };
    case "REPL": return { name, target: firstLine(i.description || i.code, 100) };
    case "TodoWrite": return { name, target: `${(i.todos ?? []).length} 項` };
    default: {
      const v = Object.values(i).find((x) => typeof x === "string" && x.trim());
      return { name: name ?? "Tool", target: v ? firstLine(v, 80) : "" };
    }
  }
}

const OUTPUT_LINES = 12;
/** The first lines of a tool's result, and how many there were. */
export function resultText(content) {
  let s = typeof content === "string" ? content : Array.isArray(content)
    ? content.map((b) => (b?.type === "text" ? b.text : b?.type === "image" ? "[圖片]" : "")).filter(Boolean).join("\n") : "";
  s = stripAnsi(s).replace(/\r\n?/g, "\n").replace(/\n+$/, "");
  const lines = s ? s.split("\n") : [];
  return { lines: lines.slice(0, OUTPUT_LINES).map((l) => (l.length > 400 ? l.slice(0, 399) + "…" : l)), total: lines.length };
}

/** A tool's input as a few lines to read: the command, the text written, or the arguments. */
export function inputText(name, input = {}) {
  const i = input ?? {};
  let s;
  if (name === "Bash" || name === "PowerShell") s = i.command;
  else if (name === "Write") s = i.content;
  else if (name === "Edit") s = [i.old_string && `- ${String(i.old_string).split("\n").join("\n- ")}`, i.new_string && `+ ${String(i.new_string).split("\n").join("\n+ ")}`].filter(Boolean).join("\n");
  else if (name === "REPL") s = i.code;
  else if (name === "Read") s = [i.file_path, i.offset || i.limit ? `行 ${i.offset ?? 1}${i.limit ? `，${i.limit} 行` : ""}` : ""].filter(Boolean).join("\n");
  else s = JSON.stringify(i, null, 2);
  const lines = String(s ?? "").replace(/\r\n?/g, "\n").split("\n");
  return { lines: lines.slice(0, OUTPUT_LINES).map((l) => (l.length > 400 ? l.slice(0, 399) + "…" : l)), total: lines.length };
}

/** A reply's text as Markdown parts and fenced code blocks (each its own card with a Copy). */
export function splitMarkdown(text) {
  const parts = [];
  const lines = String(text ?? "").replace(/\r\n?/g, "\n").split("\n");
  let md = [], code = null;
  const flush = () => { const s = md.join("\n").trim(); if (s) parts.push({ md: s }); md = []; };
  for (const line of lines) {
    const fence = /^\s*(```+|~~~+)\s*([\w+#.-]*)\s*$/.exec(line);
    if (code) {
      if (fence && fence[1][0] === code.mark[0] && fence[1].length >= code.mark.length && !fence[2]) { parts.push({ code: code.lines.join("\n"), lang: code.lang }); code = null; }
      else code.lines.push(line);
    } else if (fence) { flush(); code = { mark: fence[1], lang: fence[2] || "", lines: [] }; }
    else md.push(line);
  }
  if (code) parts.push({ code: code.lines.join("\n"), lang: code.lang });
  flush();
  return parts;
}

const time = (rec) => { const t = Date.parse(rec?.timestamp ?? ""); return Number.isFinite(t) ? t : null; };

/**
 * The chat's rows from the log's records (the part loaded so far), oldest first:
 * - { kind: "user", key, text, images }        what the person typed (or a /command)
 * - { kind: "hc", key, from, text }            another agent's message (hc send)
 * - { kind: "note", key, text }                a quiet line: interrupted, compacted, command output
 * - { kind: "work", key, tools, notes, steps, count, names, ms, running }  a turn's work before
 *   its reply (`steps`: its tool calls and the text between them, in order)
 * - { kind: "reply", key, parts }              Claude's reply, Markdown and code parts
 * A turn's tool calls and the text between them fold into one "work" row; the text after its
 * last tool call is the reply. `live`: the last turn is still running (its work stays open).
 * Also returns the session's facts: model, title (Claude's own), permission mode.
 */
export function buildChat(records, { live = false, cwd = null } = {}) {
  const rows = [];
  const tools = new Map();
  let turn = null, model = null, title = null, mode = null, n = 0;
  const flush = (running) => {
    if (!turn || !turn.steps.length) { turn = null; return; }
    const steps = turn.steps;
    let last = -1;
    steps.forEach((s, i) => { if (s.tool) last = i; });
    if (last >= 0) {
      const work = steps.slice(0, last + 1);
      const ts = work.map((s) => s.tool ? [s.at, s.tool.end] : [s.at]).flat().filter((x) => x != null);
      const list = work.filter((s) => s.tool).map((s) => s.tool);
      const names = [...new Set(list.map((t) => t.name))];
      rows.push({
        kind: "work", key: `w:${list[0].id}`, tools: list, notes: work.filter((s) => s.text).map((s) => s.text),
        steps: work.map((s) => (s.tool ? { tool: s.tool } : { text: s.text, key: s.key })),
        count: list.length, names, ms: ts.length ? Math.max(...ts) - Math.min(...ts) : 0, running: running && steps.length - 1 === last,
        started: ts.length ? Math.min(...ts) : null,
      });
    }
    for (const s of steps.slice(last + 1)) if (s.text) rows.push({ kind: "reply", key: s.key, parts: splitMarkdown(s.text) });
    turn = null;
  };
  for (const rec of records) {
    if (rec.type === "ai-title" && rec.aiTitle) { title = rec.aiTitle; continue; }
    if (rec.type === "permission-mode" && rec.permissionMode) { mode = rec.permissionMode; continue; }
    if (rec.isSidechain) continue;
    if (rec.type === "user") {
      const c = rec.message?.content;
      if (Array.isArray(c)) for (const b of c) {
        if (b?.type !== "tool_result") continue;
        const t = tools.get(b.tool_use_id);
        if (!t) continue;
        t.status = b.is_error ? "error" : "ok";
        t.output = resultText(b.content);
        t.end = time(rec);
      }
      const e = userEntry(rec);
      if (!e) continue;
      if (e.kind === "note") { flush(false); rows.push({ ...e, key: `n:${rec.uuid ?? n++}` }); continue; }
      flush(false);
      rows.push({ ...e, key: `${e.kind === "hc" ? "h" : "u"}:${rec.uuid ?? n++}` });
      turn = { steps: [] };
      continue;
    }
    if (rec.type !== "assistant") continue;
    if (rec.message?.model && rec.message.model !== "<synthetic>") model = rec.message.model;
    if (!turn) turn = { steps: [] };
    const blocks = Array.isArray(rec.message?.content) ? rec.message.content : [];
    blocks.forEach((b, i) => {
      if (b?.type === "text" && b.text?.trim()) turn.steps.push({ text: b.text, at: time(rec), key: `r:${rec.uuid ?? n++}:${i}` });
      else if (b?.type === "tool_use") {
        const s = toolSummary(b.name, b.input, cwd);
        const t = { id: b.id, name: s.name, target: s.target, diff: s.diff ?? null, status: "running", input: inputText(b.name, b.input), output: null, end: null };
        tools.set(b.id, t);
        turn.steps.push({ tool: t, at: time(rec) });
      }
    });
  }
  flush(live);
  return { rows, model, title, mode };
}

// ---------------------------------------------------------------------------------------------
// Reading the screen (hc read): plain text, one row per line

const RULE = /^─{10,}\s*$/;
const DASHED = /^\s*╌{10,}\s*$/;
const OPTION = /^\s*(?:❯\s*)?(\d+)\.\s+(.*\S)\s*$/;
const FOOTER = /esc to (cancel|interrupt|go back)|enter to (confirm|select)|tab to amend|ctrl\+x r/i;
const lines = (screen) => String(screen ?? "").replace(/\r/g, "").split("\n").map((l) => l.replace(/\s+$/, ""));

/** The prompt box: its text (empty while nothing is typed), or null when it isn't on screen
 *  (a question is). Claude Code draws it between the last two rules, starting with ❯. */
export function promptBody(screen) {
  const ls = lines(screen);
  const rules = ls.flatMap((l, i) => (RULE.test(l) ? [i] : []));
  if (rules.length < 2) return null;
  const rows = ls.slice(rules.at(-2) + 1, rules.at(-1));
  if (!/^❯/.test(rows[0] ?? "")) return null;
  const clean = rows.map((r, i) => (i ? r.replace(/^ {1,2}/, "") : r.replace(/^❯[  ]?/, "")));
  let text = clean.join("\n").trim();
  // An empty prompt in a new session shows a hint, not typed text.
  if (clean.length === 1 && /^Try ".*"$/.test(text)) text = "";
  return { text, lines: clean };
}

/** A line set aside with Ctrl+S is waiting (Claude Code puts it back after the next send). */
export const stashHeld = (screen) => /\bdraft stashed\b|›\s*stashed\s*$/m.test(String(screen ?? ""));

/**
 * The question Claude Code asks (a permission, a choice): { title, description, detail (the
 *  boxed command or text), question, options:
 * [{ n, label, selected }], sig }, or null when none with numbered options is on screen. `sig`
 * tells two questions apart: a key is pressed only while the same one is still there.
 */
export function parseDialog(screen) {
  const ls = lines(screen);
  let r = -1;
  ls.forEach((l, i) => { if (RULE.test(l)) r = i; });
  if (r < 0) return null;
  const body = ls.slice(r + 1);
  // The prompt box has a second rule under it; a question replaces the box.
  if (/^❯/.test(body.find((l) => l.trim()) ?? "")) return null;
  const options = [];
  let question = null, title = null;
  const detail = [], description = [];
  let inDetail = false, seenDash = false;
  for (let i = 0; i < body.length; i++) {
    const l = body[i];
    if (FOOTER.test(l)) break;
    const o = OPTION.exec(l);
    if (o) { options.push({ n: Number(o[1]), label: o[2].trim(), selected: /^\s*❯/.test(l) }); continue; }
    if (options.length && /^\s{4,}\S/.test(l)) { options.at(-1).label += " " + l.trim(); continue; }
    if (options.length) continue;
    const s = l.trim();
    if (!s) continue;
    if (DASHED.test(l)) { inDetail = !inDetail; seenDash = true; continue; }
    if (!title) { title = s; continue; }
    if (inDetail) { detail.push(s); continue; }
    if (/[?？]$/.test(s)) { question = s; continue; }
    if (!seenDash) description.push(s);
  }
  if (!options.length) return null;
  // Without a boxed part (a plain question), what it says is the detail.
  const text = (seenDash ? detail : description).join("\n");
  const desc = seenDash ? description.join("\n") : "";
  const sig = [title, desc, text, question, options.map((o) => `${o.n}.${o.label}`).join("|")].join("\n");
  return { title, description: desc, detail: text, question, options, sig };
}

/** What Claude Code is doing now: the last few lines above its prompt (or question), without tips. */
export function livePreview(screen, count = 4) {
  const ls = lines(screen);
  const rules = ls.flatMap((l, i) => (RULE.test(l) ? [i] : []));
  const end = rules.length >= 2 ? rules.at(-2) : rules.length ? rules.at(-1) : ls.length;
  const out = [];
  for (let i = end - 1; i >= 0 && out.length < count; i--) {
    const s = ls[i].trim();
    if (!s || /^⎿?\s*Tip:/.test(s.replace(/^⎿\s*/, "")) || /^\(ctrl\+b /.test(s)) continue;
    if (/^❯ /.test(s)) break;
    out.unshift(s.length > 200 ? s.slice(0, 199) + "…" : s);
  }
  return out;
}

/** The model and effort from the status line under the prompt ("Opus 5.5 │ medium"), if shown. */
export function statusLine(screen) {
  const ls = lines(screen);
  const rules = ls.flatMap((l, i) => (RULE.test(l) ? [i] : []));
  const tail = ls.slice(rules.length ? rules.at(-1) + 1 : 0).join("\n");
  const m = /\b(Opus|Sonnet|Haiku|Fable)\s+(\d+(?:\.\d+)?)/.exec(tail);
  const e = /│\s*\S*\s*\b(low|medium|high|xhigh|max)\b/.exec(tail);
  return { model: m ? `${m[1]} ${m[2]}` : null, effort: e ? e[1] : null };
}

// ---------------------------------------------------------------------------------------------
// Sending. `io`: { hc(args) -> Promise<{ code, stdout, stderr }>, pause(ms) -> Promise }.

export const NOTES = {
  empty: "沒有要送的內容",
  gone: "Claude 沒有在跑",
  blocked: "Claude 在等你回答上面的問題",
  working: "Claude 正在忙",
  draft: "終端的輸入列有打到一半的字，先到終端處理",
  failed: "沒送出去",
  changed: "問題已經換了，請再看一次",
  stuck: "字留在終端的輸入列，沒有送出",
};
const refuse = (reason) => ({ ok: false, reason, note: NOTES[reason] });
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g;
/** Text for hc send: newlines stay; other control characters could act on the terminal. */
export const cleanText = (text) => String(text ?? "").replace(/\r\n?/g, "\n").replace(CONTROL, "").trim();
const parseJson = (s) => { try { return JSON.parse(s); } catch { return null; } };

/** The terminal now: live, Claude still its program, and its status (working / blocked / done / idle). */
export async function stateOf(io, terminal) {
  if (!/^[\w][\w:./-]*$/.test(terminal ?? "")) return { live: false };
  const r = await io.hc(["get", "--json", terminal]).catch(() => null);
  const k = r?.code === 0 ? parseJson(r.stdout) : null;
  if (k?.state !== "live" || !isClaude(k)) return { live: false };
  return { live: true, status: k.status?.state ?? null };
}

export const readScreen = async (io, terminal) => (await io.hc(["read", terminal, "--lines", "0"]).catch(() => null))?.stdout ?? "";

/**
 * Sends a message as if typed in the terminal's prompt, then Enter. Refuses while Claude works
 * (the chat queues it instead), while a question is up (a key could answer it) or Claude is gone.
 * A half-typed line in the prompt is set aside first with Ctrl+S; Claude Code puts it back after
 * the send. One already set aside can't be: then it refuses and leaves the line be.
 */
export async function sendText(io, terminal, raw) {
  const text = cleanText(raw);
  if (!text) return refuse("empty");
  const now = await stateOf(io, terminal);
  if (!now.live) return refuse("gone");
  if (now.status === "blocked") return refuse("blocked");
  if (now.status === "working") return refuse("working");
  const screen = await readScreen(io, terminal);
  const body = promptBody(screen);
  if (!body) return refuse("blocked");
  let aside = false;
  if (body.text) {
    if (stashHeld(screen)) return refuse("draft");
    await io.hc(["keys", terminal, "ctrl+s"]).catch(() => null);
    await io.pause(150);
    const again = await readScreen(io, terminal);
    const after = promptBody(again);
    if (!after) return refuse("draft");
    if (!after.text) aside = true;
    // The same text still there and nothing set aside: Claude Code's suggested next prompt (grey
    // text, which a plain read can't tell from typing). Typing replaces it.
    else if (after.text !== body.text || stashHeld(again)) return refuse("draft");
  }
  const sent = await io.hc(["send", terminal, ...(text.startsWith("-") ? ["--"] : []), text]).catch(() => null);
  if (sent?.code !== 0) {
    if (aside) await io.hc(["keys", terminal, "ctrl+s"]).catch(() => null);
    return refuse(/blocked/i.test(sent?.stderr ?? "") ? "blocked" : "failed");
  }
  return { ok: true, aside };
}

/** Stops the running turn (the stop key, as Esc in the terminal). Never into a question. */
export async function interrupt(io, terminal) {
  const now = await stateOf(io, terminal);
  if (!now.live) return refuse("gone");
  if (now.status === "blocked") return refuse("blocked");
  if (now.status !== "working") return { ok: true };
  const r = await io.hc(["interrupt", "--json", "--timeout", "2", terminal]).catch(() => null);
  return r?.code === 0 ? { ok: true } : refuse("failed");
}

/** Waits (up to `ms`) until Claude stops working; true once it has. */
export async function settled(io, terminal, ms = 6000) {
  for (let waited = 0; waited <= ms; waited += 300) {
    const s = await stateOf(io, terminal);
    if (!s.live) return false;
    if (s.status !== "working") return true;
    await io.pause(300);
  }
  return false;
}

/** Answers the question on screen with option `n`, only if it is still the question `sig`. */
export async function answer(io, terminal, sig, n) {
  const now = await stateOf(io, terminal);
  if (!now.live) return refuse("gone");
  const d = parseDialog(await readScreen(io, terminal));
  if (!d || d.sig !== sig || !d.options.some((o) => o.n === n)) return refuse("changed");
  const r = await io.hc(["keys", terminal, String(n)]).catch(() => null);
  return r?.code === 0 ? { ok: true } : refuse("failed");
}

// ---------------------------------------------------------------------------------------------
// Which agent a tab's chat shows (threads-header keeps it; shared "threads.chat")

/** The agent to show when chat mode is turned on in a tab: the focused one if it runs Claude,
 *  else the tab's first that does. `agents`: the tab's AgentInfo list. */
export function chatTarget(agents) {
  const claude = (agents ?? []).filter((a) => a.app === "claude-code" || a.program?.key === "claude");
  return (claude.find((a) => a.focused) ?? claude[0])?.address ?? null;
}
