// Chat mode: Claude Code's session log (JSONL) into the timeline the chat shows, the way T3 Code
// lays one out (design and numbers only; no code from it): a finished turn folds into one
// "Worked for 1m 12s" row with its final answer outside; each tool is one line with its own icon,
// and runs of reading or searching group into one; a tool still waiting for an answer is the
// pending approval, question or plan. No imports but text.js, so `node tests/chat.test.mjs` can load it.
import { shortPath, baseName, duration, splitMarkdown, colorLine } from "../../text.js";

// ---------------------------------------------------------------------------------------------
// Small helpers

// The bot starts in its own state folder, even when delegated work belongs to another repo.
// Keep successful file operations with their turn, including when its tool groups are folded.
function fileContext(turn, sessionFolder) {
  const paths = new Set();
  const folder = turn.cwd ?? sessionFolder;
  const cwd = typeof folder === "string" ? folder.replace(/\\/g, "/") : "";
  let root = /(?:^|\/)\.herdr-claude-bot\/bots\//i.test(cwd) ? null : cwd;
  for (const { tool } of turn.steps) {
    if (tool?.kind === "agent") root = null; // The parent only sees a report.
    if (tool?.kind !== "read" && tool?.kind !== "edit") continue;
    if (tool.status !== "ok") { root = null; continue; }
    const path = tool.input.file_path ?? tool.input.notebook_path;
    if (typeof path === "string" && path) paths.add(path);
  }
  return { root, paths: [...paths] };
}

/** Claude Code's folder name for a project: every character but a letter or digit becomes "-". */
export const projectSlug = (cwd) => String(cwd ?? "").replace(/[^A-Za-z0-9]/g, "-");

/** "claude-opus-5-5" -> "Opus 5.5"; anything else as it is. */
export function modelLabel(id) {
  const m = /claude-(opus|sonnet|haiku|fable)-(\d+)(?:-(\d+))?/i.exec(id ?? "");
  if (!m) return id ?? "";
  return `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${m[2]}${m[3] ? "." + m[3] : ""}`;
}

// Herdr names the program by how the terminal started, so after Claude exits, a shell started as
// "powershell -Command claude" is still "claude" there: a shell in front means Claude is gone.
const SHELL = /(^|[\\/])(powershell|pwsh|cmd|bash|sh|zsh|fish|nu)(\.exe)?$/i;
/** Whether a terminal runs Claude Code: what it reports to Herdr, else its program. */
export const isClaude = (k) => k?.app === "claude-code" || k?.status?.app === "claude-code" ||
  (k?.program?.key === "claude" && !SHELL.test(k?.foreground?.name ?? "")) ||
  /(^|[\\/])claude(\.exe)?$/i.test(k?.foreground?.name ?? "");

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

/** "t1y2 project-agent.2" -> { address: "t1y2", name: "project-agent.2" }. */
export function hcSender(from) {
  const [address, ...rest] = String(from ?? "").trim().split(/\s+/);
  return { address: address || null, name: rest.join(" ") || null };
}

/** Who Herdr's own note (an <hc> with no from: "t42 gl-228 hit an error: …", "t1zs x exited …")
 *  is about: the address and name it starts with, else Herdr itself. */
export function noteSender(text) {
  const m = /^\s*((?:[\w.-]+\/)?t[0-9a-z]+)\s+(\S+)\s/.exec(String(text ?? ""));
  return m ? { address: m[1], name: m[2] } : { address: null, name: "Herdr" };
}

const firstLine = (s, n = 160) => { const l = String(s ?? "").split("\n").find((x) => x.trim()) ?? ""; const t = l.trim(); return t.length > n ? t.slice(0, n - 1) + "…" : t; };
const lineCount = (s) => (s ? String(s).replace(/\n$/, "").split("\n").length : 0);
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const time = (rec) => { const t = Date.parse(rec?.timestamp ?? ""); return Number.isFinite(t) ? t : null; };


const SHOWN = 400;    // lines kept of a tool's output or a diff
const LINE_CHARS = 4096, OUTPUT_CHARS = 80 * 1024;  // bound both a single line and an entire preview
function shownLines(lines, most = SHOWN) {
  const out = [];
  let left = OUTPUT_CHARS;
  for (const line of lines) {
    if (out.length >= most || left <= 0) break;
    const cap = Math.min(left, LINE_CHARS);
    const s = line.length <= cap ? line : line.slice(0, cap).replace(/[\uD800-\uDBFF]$/, "") + "… [truncated]";
    out.push(s);
    left -= s.length;
  }
  return out;
}
/** Text as lines to show, at most SHOWN, and how many there were. */
export function textLines(s, most = SHOWN) {
  const t = stripAnsi(String(s ?? "")).replace(/\r\n?/g, "\n").replace(/^(\s*\n)+/, "").replace(/\s+$/, "");
  const all = t ? t.split("\n") : [];
  return { lines: shownLines(all, most), total: all.length };
}

/** A tool result's text (its blocks joined; an image is "[image]"). */
export function resultText(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((b) => (b?.type === "text" ? b.text : b?.type === "image" ? "[image]" : "")).filter(Boolean).join("\n");
}



// ---------------------------------------------------------------------------------------------
// One tool call: its icon, its sentence, what it shows when opened

/** Which kind of tool, which picks the icon (T3's set) and how runs of them group. */
export function toolKind(name) {
  if (/^mcp__/.test(name ?? "")) return "mcp";
  switch (name) {
    case "Read": case "NotebookRead": return "read";
    case "Write": case "Edit": case "MultiEdit": case "NotebookEdit": return "edit";
    case "Bash": case "PowerShell": case "REPL": case "BashOutput": case "KillShell": case "KillBash": case "TaskOutput": case "TaskStop": return "command";
    case "Grep": case "Glob": case "LS": case "ToolSearch": return "search";
    case "WebFetch": case "WebSearch": return "web";
    case "Agent": case "Task": return "agent";
    case "TodoWrite": case "TaskCreate": case "TaskUpdate": return "todo";
    case "AskUserQuestion": return "ask";
    case "ExitPlanMode": case "EnterPlanMode": return "plan";
    case "Skill": return "skill";
    default: return "other";
  }
}
export const KIND_ICON = { read: "eye", edit: "square-pen", command: "terminal", search: "search", web: "globe", agent: "bot", todo: "list-todo", ask: "message-circle", plan: "list-todo", skill: "sparkles", mcp: "hammer", other: "wrench", thinking: "brain", error: "circle-alert", background: "zap" };

const host = (u) => { try { return new URL(u).host; } catch { return firstLine(u, 60); } };

/** The diff an edit made, as lines starting with "+", "-" or " " (from the result's patch when
 *  Claude wrote one, else from what was asked), and the lines added and removed. */
export function editDiff(name, input = {}, result = null) {
  const i = input ?? {};
  const lines = [];
  const patch = result?.structuredPatch;
  if (Array.isArray(patch) && patch.length) {
    patch.forEach((h, n) => { if (n) lines.push("@@"); for (const l of h.lines ?? []) lines.push(String(l)); });
  } else if (name === "Write") {
    for (const l of String(i.content ?? "").replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n")) lines.push("+" + l);
  } else {
    const edits = name === "MultiEdit" ? (i.edits ?? []) : [i];
    edits.forEach((e, n) => {
      if (n) lines.push("@@");
      for (const l of String(e.old_string ?? "").replace(/\r\n?/g, "\n").split("\n")) if (e.old_string) lines.push("-" + l);
      for (const l of String(e.new_string ?? "").replace(/\r\n?/g, "\n").split("\n")) if (e.new_string) lines.push("+" + l);
    });
  }
  const add = lines.filter((l) => l[0] === "+").length, del = lines.filter((l) => l[0] === "-").length;
  return { lines: shownLines(lines), total: lines.length, add, del };
}

/**
 * One tool call as the chat shows it: { verb, target, mono } is its line ("Read" "src/a.ts"),
 * `mono` when the target is code (a command), `diff` +/- counts for an edit.
 */
export function toolLine(name, input = {}, cwd = null) {
  const i = input ?? {};
  const mcp = /^mcp__(.+?)__(.+)$/.exec(name ?? "");
  if (mcp) return { verb: mcp[1].replace(/^claude_ai_/, "").replace(/[_-]+/g, " "), target: mcp[2].replace(/_/g, " ") };
  switch (name) {
    case "Read": return { verb: "Read", target: shortPath(i.file_path, cwd) + (i.offset || i.limit ? ` · lines ${i.offset ?? 1}${i.limit ? `–${(i.offset ?? 1) + i.limit - 1}` : "+"}` : "") };
    case "Write": return { verb: "Wrote", target: shortPath(i.file_path, cwd) };
    case "Edit": case "MultiEdit": return { verb: "Edited", target: shortPath(i.file_path, cwd) };
    case "NotebookEdit": return { verb: "Edited", target: shortPath(i.notebook_path, cwd) };
    case "Bash": case "PowerShell":
      return i.description ? { verb: i.run_in_background ? "Started" : "Ran", target: firstLine(i.description) } : { verb: i.run_in_background ? "Started" : "Ran", target: firstLine(i.command), mono: true };
    case "REPL": return i.description ? { verb: "Ran", target: firstLine(i.description) } : { verb: "Ran code", target: firstLine(i.code), mono: true };
    case "BashOutput": case "TaskOutput": return { verb: "Checked", target: "background output" };
    case "KillShell": case "KillBash": case "TaskStop": return { verb: "Stopped", target: "a background task" };
    case "Grep": return { verb: "Searched for", target: `"${firstLine(i.pattern, 80)}"${i.path ? ` in ${shortPath(i.path, cwd)}` : ""}` };
    case "Glob": return { verb: "Listed", target: firstLine(i.pattern, 100) };
    case "LS": return { verb: "Listed", target: shortPath(i.path, cwd) };
    case "ToolSearch": return { verb: "Looked up tools", target: firstLine(i.query, 80) };
    case "WebFetch": return { verb: "Fetched", target: host(i.url) };
    case "WebSearch": return { verb: "Searched the web for", target: `"${firstLine(i.query, 80)}"` };
    case "Agent": case "Task": return { verb: "Sub-agent", target: firstLine(i.description || i.prompt, 100) };
    case "TodoWrite": {
      const todos = i.todos ?? [];
      return { verb: "Updated todos", target: `${todos.filter((t) => t.status === "completed").length}/${todos.length} done` };
    }
    case "AskUserQuestion": return { verb: "Asked", target: firstLine(i.questions?.[0]?.question, 120) };
    case "ExitPlanMode": return { verb: "Proposed a plan", target: "" };
    case "EnterPlanMode": return { verb: "Started planning", target: "" };
    case "Skill": return { verb: "Used skill", target: firstLine(i.skill || i.command, 80) };
    default: {
      const v = Object.values(i).find((x) => typeof x === "string" && x.trim());
      return { verb: name ?? "Tool", target: v ? firstLine(v, 100) : "" };
    }
  }
}

const DENIED = /^(The user doesn't want to proceed|User rejected|\[Request interrupted by user)/;

/** A tool_use block (and its result, once there) as a timeline tool. */
function makeTool(b, at, cwd) {
  const kind = toolKind(b.name);
  const line = toolLine(b.name, b.input, cwd);
  const t = { id: b.id, name: b.name, kind, icon: KIND_ICON[kind], ...line, status: "running", at, end: null, input: b.input ?? {}, output: null, diff: null, result: null };
  if (kind === "edit") t.diff = editDiff(b.name, b.input);
  return t;
}

function finishTool(t, block, rec) {
  const text = resultText(block.content);
  t.end = time(rec);
  t.result = rec.toolUseResult ?? null;
  t.status = block.is_error ? (DENIED.test(text.trim()) ? "denied" : "error") : "ok";
  // Turned down at its permission question (Esc while it ran says "interrupted" instead).
  t.declined = t.status === "denied" && /^(The user doesn't want to proceed|User rejected)/.test(text.trim());
  t.output = textLines(text);
  if (t.kind === "edit" && t.status === "ok" && t.result && typeof t.result === "object") t.diff = editDiff(t.name, t.input, t.result);
}

/** A run of reading, searching and commands as one line: "Read 3 files, searched 2 times". */
export function groupLabel(tools) {
  const n = (k) => tools.filter((t) => t.kind === k).length;
  const parts = [];
  if (n("read")) parts.push(`read ${plural(n("read"), "file")}`);
  if (n("search")) parts.push(`searched ${plural(n("search"), "time")}`);
  if (n("web")) parts.push(`fetched ${plural(n("web"), "page")}`);
  if (n("command")) parts.push(`ran ${plural(n("command"), "command")}`);
  if (n("edit")) parts.push(`edited ${plural(n("edit"), "file")}`);
  const rest = tools.length - ["read", "search", "web", "command", "edit"].reduce((k, x) => k + n(x), 0);
  if (rest && parts.length) parts.push(`used ${plural(rest, "other tool")}`);
  const s = parts.join(", ");
  return s ? s[0].toUpperCase() + s.slice(1) : plural(tools.length, "tool");
}
const GROUPS = new Set(["read", "search", "web", "command"]);

// ---------------------------------------------------------------------------------------------
// A person's line in the log

const PASTED = /<\/?pasted_content\b[^>]*>/g;
const IMAGE_TOKEN = /\[Image #\d+\]\s*/g;
const IMAGE_SOURCE = /^\[Image: source: (.+)\]$/;
const HC = /^\s*<hc from="([^"]*)"[^>]*>([\s\S]*?)<\/hc>\s*$/;
const HC_NOTE = /^\s*<hc>([\s\S]*?)<\/hc>\s*$/;
const INTERRUPTED = /^\[Request interrupted by user[^\]]*\]$/;
const tag = (s, name) => { const m = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(s); return m ? m[1].trim() : null; };
const HIDDEN = /^<(task-notification|system-reminder|local-command-caveat|artifact-content-authored-by-others|user-prompt-submit-hook)\b/;

// A peer can arrive as a queued prompt (while working) or a system-authored user record
// (while idle). Prefer the report itself: the surrounding text is Claude's delivery notice.
function peerNote(rec, raw) {
  const origin = rec.attachment?.origin ?? rec.origin;
  if (origin?.kind === "peer" && origin.handback && typeof origin.handbackReportText === "string") {
    return { kind: "hc", from: { address: origin.from ?? null, name: "Sub-agent" }, text: origin.handbackReportText, raw };
  }
  if (rec.promptSource === "user" || origin?.kind === "user") return null;
  // Older logs without origin: match the whole frame, before removing paste markers. The
  // indented report may itself quote a closing tag. Remove only the two spaces Claude added.
  const peer = /^<agent-message\s+from="([^"]+)"[^>]*>\s*\[Subagent hand-back\]/.exec(raw);
  if (peer && raw.endsWith("</agent-message>")) {
    const text = raw.slice(peer[0].length, -"</agent-message>".length).replace(/\r\n?/g, "\n")
      .replace(/^[^\n]*?The report follows:[ \t]*\n|^[ \t]*\n?/, "").replace(/^  /gm, "").trimEnd();
    return { kind: "hc", from: { address: peer[1], name: "Sub-agent" }, text, raw };
  }
  // Earlier Claude versions deliver a completed task in an XML notice. Keep routine
  // background status notifications (no result) out of the conversation.
  if (raw.startsWith("<task-notification>") && raw.endsWith("</task-notification>")) {
    const id = tag(raw, "task-id"), summary = tag(raw, "summary"), result = tag(raw, "result");
    if (id && summary && result) return { kind: "hc", from: { address: id, name: "Task" }, text: summary + "\n\n" + result, raw };
  }
  return null;
}

/** The text of a record's content: a string, or its text blocks joined. */
function contentText(c) {
  if (typeof c === "string") return c;
  if (Array.isArray(c)) return c.filter((b) => b?.type === "text").map((b) => b.text).join("\n");
  return "";
}

/**
 * What a person's (or Claude Code's own) line is:
 * - { kind: "user", text, images }       a prompt (images: how many pictures it carried)
 * - { kind: "hc", from, text }           an agent message or notification
 * - { kind: "command", name, args }      a slash command or skill (/compact x)
 * - { kind: "output", text }             a local command's printed output
 * - { kind: "bash", command }            ! in the prompt   - { kind: "bash-out", text, error }
 * - { kind: "interrupted" }   - { kind: "compacted" }   - { kind: "images", paths }   - null
 */
export function userEntry(rec) {
  const c = rec.message?.content ?? (rec.type === "system" ? rec.content : undefined);
  if (rec.isCompactSummary) return { kind: "compacted" };
  if (rec.isSidechain) return null;
  if (Array.isArray(c) && c.some((b) => b?.type === "tool_result")) return null;
  let text = contentText(c);
  const images = Array.isArray(c) ? c.filter((b) => b?.type === "image").length : 0;
  if (!images && !rec.isVisibleInTranscriptOnly) {
    const note = peerNote(rec, text.trim());
    if (note) return note;
  }
  if (rec.isMeta) {
    const paths = text.split("\n").map((l) => IMAGE_SOURCE.exec(l.trim())?.[1]).filter(Boolean);
    if (paths.length) return { kind: "images", paths };
    // A local command's own report (/context's table) comes as a meta line after its output.
    if (text.trim() && !/^Base directory for this skill/.test(text) && !HIDDEN.test(text.trim())) return { kind: "meta", text: text.trim() };
    return null;
  }
  if (rec.isVisibleInTranscriptOnly) return null;
  text = text.replace(PASTED, "").trim();
  if (INTERRUPTED.test(text)) return { kind: "interrupted" };
  const hc = HC.exec(text);
  if (hc) return { kind: "hc", from: hcSender(hc[1]), text: hc[2].trim(), raw: text };
  // Herdr's own note: its address and name show as the sender, so the text goes on after them.
  const note = HC_NOTE.exec(text);
  if (note) { const from = noteSender(note[1]); return { kind: "hc", from, text: (from.address ? note[1].trim().replace(/^\S+\s+\S+\s+/, "") : note[1]).trim(), raw: text }; }
  if (HIDDEN.test(text)) return null;
  // A prompt discussing a frame may quote a command in its report. Keep that example literal.
  if (text.includes("<agent-message") && !/^<(?:command-|local-command-|bash-)/.test(text)) return { kind: "user", text, images };
  const cmd = tag(text, "command-name");
  if (cmd) return { kind: "command", name: cmd.startsWith("/") ? cmd : "/" + cmd, args: tag(text, "command-args") ?? "" };
  const out = tag(text, "local-command-stdout") ?? tag(text, "local-command-stderr");
  if (out !== null) return { kind: "output", text: stripAnsi(out).trim() };
  const bash = tag(text, "bash-input");
  if (bash !== null) return { kind: "bash", command: bash };
  const so = tag(text, "bash-stdout"), se = tag(text, "bash-stderr");
  if (so !== null || se !== null) return { kind: "bash-out", text: [so, se].filter(Boolean).join("\n"), error: Boolean(se) };
  text = text.replace(IMAGE_TOKEN, "").trim();
  if (!text && !images) return null;
  return { kind: "user", text, images };
}

// ---------------------------------------------------------------------------------------------
// The timeline

/**
 * The chat's rows from the log's records (the part loaded so far), oldest first:
 * - { kind: "user", key, text, images: [path|null], at }
 * - { kind: "hc", key, from, text, at }
 * - { kind: "command", key, name, args, output: { md } | { text } | null, skill, at }
 * - { kind: "bash", key, command, output, error, at }
 * - { kind: "turn", key, sub, label, items, ms, running, interrupted, started }   a fold over a run of
 *     tool calls (sub: not the turn's first; label: what its tools did):
 *     items: { kind: "tool", key, tool } | { kind: "group", key, label, icon, tools } | { kind: "thinking", key }
 * - { kind: "reply", key, text, parts, at, mid, interrupted }   Claude's text (mid: more of the turn follows)
 * - { kind: "divider", key, text }       compacted
 * - { kind: "note", key, text }          a stop with nothing to fold
 * A turn's text stays outside; the tool calls between texts fold, a run each (the running
 * turn's last run, `live`, ungrouped at its end). Also: model, title, permission mode, the
 * context used (last reply's tokens), the newest todos, the prompts sent (for ↑), and `pending`:
 * the last tool of the running turn with no result yet (the approval, question or plan).
 */
/**
 * Messages taken back: Esc right after sending one, before Claude answers, puts its text back in
 * Claude Code's prompt, and the log keeps it as a branch nothing grows on: the next message hangs
 * from the same parent, with no reply between. Their uuids, to leave them out as the terminal does.
 */
export function withdrawn(records) {
  const out = new Set();
  let last = null;
  const prompt = (r) => r.type === "user" && !r.isSidechain && !r.isMeta && r.uuid &&
    (typeof r.message?.content === "string" || (Array.isArray(r.message?.content) && !r.message.content.some((c) => c?.type === "tool_result")));
  for (const r of records) {
    if (r.type === "assistant" && !r.isSidechain) last = null;
    else if (prompt(r)) {
      if (peerNote(r, contentText(r.message.content).trim())) continue;
      if (last && last.parent != null && r.parentUuid === last.parent) out.add(last.uuid);
      last = { uuid: r.uuid, parent: r.parentUuid };
    }
  }
  return out;
}

export function buildTimeline(records, { live = false, cwd = null } = {}) {
  const rows = [];
  const tools = new Map();
  let turn = null, model = null, title = null, mode = null, usage = null, todos = null, n = 0;
  let lastCommand = null, lastUser = null;
  // Positions in the current record buffer let sends match replies without wall clocks.
  let lastResponse = -1;
  const history = [];
  const key = (p, rec) => `${p}:${rec?.uuid ?? n++}`;

  // A turn's text always stays outside (as the terminal shows it): only the tool calls (and
  // thinking) between texts fold, each run into one row. The first row says how long the turn
  // took; later ones, what their tools did. A running turn ends in a running row.
  const close = (running) => {
    if (!turn) return;
    const steps = turn.steps;
    const files = fileContext(turn, cwd);
    if (turn.user) turn.user.fileContext = files;
    turn.closed = true;
    const ms = turn.ms ?? (turn.end && turn.start ? turn.end - turn.start : 0);
    const segs = [];
    for (const s of steps) {
      const top = segs.at(-1);
      if (s.kind === "text") segs.push({ text: s });
      else if (top?.run) top.run.push(s);
      else segs.push({ run: [s] });
    }
    if (running && !segs.at(-1)?.run) segs.push({ run: [] });
    const lastText = segs.findLastIndex((g) => g.text);
    let folds = 0;
    segs.forEach((g, i) => {
      if (g.text) {
        const s = g.text;
        rows.push({ kind: "reply", key: s.key, fileContext: files, text: s.text, parts: splitMarkdown(s.text), at: s.at, mid: i !== lastText || (running && i < segs.length - 1), interrupted: !running && turn.interrupted && i === lastText });
        return;
      }
      const isLast = i === segs.length - 1;
      const tools = g.run.filter((s) => s.kind === "tool").map((s) => s.tool);
      if (!tools.length && !(running && isLast)) return;      // thinking alone: no row, as before
      rows.push({
        kind: "turn", key: folds ? `${turn.key}:${folds}` : turn.key, sub: folds > 0,
        label: tools.length ? groupLabel(tools) : "",
        items: group(g.run, running && isLast), ms, running: running && isLast,
        interrupted: !running && turn.interrupted && isLast, started: turn.start,
      });
      folds++;
    });
    if (!running && turn.interrupted && !steps.length) rows.push({ kind: "note", key: `${turn.key}:stop`, text: "Interrupted" });
    turn = null;
  };
  const open = (rec, user = null) => {
    turn = { key: key("t", rec), user, cwd: rec.cwd, steps: [], start: time(rec), end: time(rec), ms: null, interrupted: false };
  };

  const gone = withdrawn(records);
  for (let [recordIndex, rec] of records.entries()) {
    if (rec.uuid && gone.has(rec.uuid)) continue;
    // A message typed while Claude worked (a steer) is logged as an attachment when Claude takes it
    // in: shown where it landed, as the person's message, splitting the turn there.
    if (rec.type === "attachment" && rec.attachment?.type === "queued_command") {
      const { commandMode, prompt } = rec.attachment;
      if (prompt == null || (commandMode !== "prompt" && commandMode !== "task-notification")) continue;
      rec = { ...rec, type: "user", message: { role: "user", content: prompt } };
    }
    const type = rec.type;
    if (type === "ai-title" && rec.aiTitle) { title = rec.aiTitle; continue; }
    if (type === "custom-title" && rec.customTitle) { title = rec.customTitle; continue; }
    if (type === "permission-mode" && rec.permissionMode) { mode = rec.permissionMode; continue; }
    if (rec.isSidechain) continue;
    if (type === "system") {
      if (rec.subtype === "turn_duration" && turn) { turn.ms = rec.durationMs ?? turn.ms; continue; }
      if (rec.subtype === "turn_duration" && rows.length) {
        // The turn closed already (its reply is out): give the fold its time.
        for (let i = rows.length - 1; i >= 0 && rows[i].kind !== "user" && rows[i].kind !== "hc"; i--) if (rows[i].kind === "turn") { rows[i].ms = rec.durationMs ?? rows[i].ms; break; }
        continue;
      }
      if (rec.subtype === "compact_boundary") { lastResponse = recordIndex; close(false); rows.push({ kind: "divider", key: key("d", rec), text: "Conversation compacted" }); continue; }
      if (rec.subtype !== "local_command") continue;
    }
    if (type === "user" || type === "system") {
      const c = rec.message?.content;
      if (Array.isArray(c)) for (const b of c) {
        if (b?.type !== "tool_result") continue;
        const t = tools.get(b.tool_use_id);
        if (!t) continue;
        finishTool(t, b, rec);
        if (turn) turn.end = time(rec) ?? turn.end;
      }
      const e = userEntry(rec);
      if (!e || (rec.attachment?.commandMode === "task-notification" && e.kind !== "hc")) continue;
      if (e.kind === "interrupted" || e.kind === "output" || e.kind === "bash-out" || e.kind === "compacted") lastResponse = recordIndex;
      switch (e.kind) {
        case "images": if (lastUser && lastUser.images.every((p) => p == null)) lastUser.images = lastUser.images.map((_, i) => e.paths[i] ?? null); continue;
        case "interrupted": if (turn) { turn.interrupted = true; turn.end = time(rec) ?? turn.end; } else rows.push({ kind: "note", key: key("n", rec), text: "Interrupted" }); continue;
        case "compacted":
          close(false);
          // A boundary and its summary describe the same compaction. A page may start on either.
          if (rows.at(-1)?.kind !== "divider") rows.push({ kind: "divider", key: key("d", rec), text: "Conversation compacted" });
          continue;
        case "output": if (lastCommand && !lastCommand.output && e.text) lastCommand.output = { text: e.text }; continue;
        case "meta": if (lastCommand && (!lastCommand.output || lastCommand.output.text != null) && !lastCommand.skill) lastCommand.output = { md: e.text }; continue;
        case "bash-out": {
          const b = rows.findLast((r) => r.kind === "bash");
          if (b && !b.output) { b.output = textLines(e.text); b.error = e.error; }
          continue;
        }
        default: break;
      }
      close(false);
      const at = time(rec);
      if (e.kind === "command") {
        lastCommand = { kind: "command", recordIndex, key: key("c", rec), name: e.name, args: e.args, output: null, skill: false, at };
        rows.push(lastCommand);
        history.push(`${e.name}${e.args ? " " + e.args : ""}`);
        open(rec);
        continue;
      }
      lastCommand = null;
      if (e.kind === "bash") { rows.push({ kind: "bash", recordIndex, key: key("b", rec), command: e.command, output: null, error: false, at }); history.push(`!${e.command}`); open(rec); continue; }
      if (e.kind === "hc") { rows.push({ kind: "hc", key: key("h", rec), from: e.from, text: e.text, raw: e.raw, at }); lastUser = null; open(rec); continue; }
      lastUser = { kind: "user", recordIndex, key: key("u", rec), text: e.text, images: Array.from({ length: e.images }, () => null), at };
      rows.push(lastUser);
      if (e.text) history.push(e.text);
      open(rec, lastUser);
      continue;
    }
    if (type !== "assistant") continue;
    lastResponse = recordIndex;
    const msg = rec.message ?? {};
    if (msg.model && msg.model !== "<synthetic>") {
      model = msg.model;
      const u = msg.usage;
      if (u) usage = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
    }
    // A skill: the command row is followed by Claude's work, not by printed output.
    if (lastCommand && !lastCommand.output) lastCommand.skill = true;
    if (!turn) open(rec);
    turn.cwd ??= rec.cwd;
    const at = time(rec);
    turn.end = at ?? turn.end;
    const blocks = Array.isArray(msg.content) ? msg.content : [];
    blocks.forEach((b, i) => {
      if (b?.type === "text" && b.text?.trim()) {
        if (msg.model === "<synthetic>" && /^No response requested\.?$/.test(b.text.trim())) return;
        turn.steps.push({ kind: "text", text: b.text, at, key: `r:${rec.uuid ?? n++}:${i}` });
      } else if (b?.type === "thinking" || b?.type === "redacted_thinking") {
        if (turn.steps.at(-1)?.kind !== "thinking") turn.steps.push({ kind: "thinking", at, key: `k:${rec.uuid ?? n++}:${i}` });
      } else if (b?.type === "tool_use") {
        const t = makeTool(b, at, cwd);
        tools.set(b.id, t);
        if (b.name === "TodoWrite") todos = b.input?.todos ?? todos;
        turn.steps.push({ kind: "tool", tool: t, at, key: `x:${b.id}` });
      }
    });
  }
  const running = live && turn && !turn.closed;
  // The pending tool: the running turn's last call with no result yet.
  let pending = null;
  if (running) for (let i = turn.steps.length - 1; i >= 0; i--) { const s = turn.steps[i]; if (s.kind === "tool") { if (s.tool.status === "running") pending = s.tool; break; } }
  close(running);
  return { rows, model, title, mode, usage, todos, history, pending, lastResponse };
}

/** A turn's steps as fold items: runs of reading, searching and commands become one group
 *  (a running turn keeps its last step on its own, so what it does now shows). */
function group(steps, running) {
  const out = [];
  let run = [];
  const flush = () => {
    if (run.length > 1) out.push({ kind: "group", key: `g:${run[0].tool.id}`, label: groupLabel(run.map((s) => s.tool)), icon: KIND_ICON[run[0].tool.kind], tools: run.map((s) => s.tool) });
    else if (run.length) out.push({ kind: "tool", key: run[0].key, tool: run[0].tool });
    run = [];
  };
  steps.forEach((s, i) => {
    const last = running && i === steps.length - 1;
    if (s.kind === "tool" && GROUPS.has(s.tool.kind) && (s.tool.status === "ok" || s.tool.status === "running") && !last) { run.push(s); return; }
    flush();
    if (s.kind === "tool") out.push({ kind: "tool", key: s.key, tool: s.tool });
    else if (s.kind === "text") out.push({ kind: "text", key: s.key, text: s.text });
    // Its text is empty in the log: a "Thinking" line only while it is what Claude does now.
    else if (s.kind === "thinking" && last) out.push({ kind: "thinking", key: s.key });
  });
  flush();
  return out;
}

/** The questions of an AskUserQuestion call: [{ question, header, multiSelect, options: [{ label, description }] }]. */
export function askQuestions(tool) {
  const qs = tool?.input?.questions;
  return Array.isArray(qs) ? qs.map((q) => ({ question: String(q.question ?? ""), header: String(q.header ?? ""), multiSelect: Boolean(q.multiSelect), options: (q.options ?? []).map((o) => ({ label: String(o.label ?? ""), description: String(o.description ?? "") })) })) : [];
}

/** An answered AskUserQuestion's answers ({ question: "label, label" }), from the result. */
export function askAnswers(tool) {
  const a = tool?.result?.answers;
  if (a && typeof a === "object") return a;
  const m = /answered:\s*(.*?)(?:\.\s*(?:You can|Read)|$)/s.exec(tool?.output?.lines?.join("\n") ?? "");
  if (!m) return null;
  const out = {};
  for (const p of m[1].matchAll(/"([^"]*)"="([^"]*)"/g)) out[p[1]] = p[2];
  return out;
}
