// Bots: the rules of a bot's folder under ~/.herdr-claude-bot, without any I/O (tests/herdr-claude-bot.test.mjs).
// A bot is a Claude Code session in its own folder: CLAUDE.md says who it is, .claude/rules/ holds
// how it works (written by this mod), and Claude's own auto memory is its memory.

/** 6 random letters and digits: what older bots' folders are named (`bot-<code>` their terminals),
 *  and a name for a passing file. */
const CODE = "abcdefghjkmnpqrstuvwxyz23456789"; // no i, l, o, 0, 1: easy to read back
export const shortId = (rand = Math.random) => Array.from({ length: 6 }, () => CODE[Math.floor(rand() * CODE.length)]).join("");

/** A bot's handle, picked in the New bot dialog: its folder's name and its terminal's. It never
 *  changes, since Claude keeps the bot's memory and conversations by its folder's path; the name the
 *  person sees (any language, changeable) is in bot.json. */
const HANDLE = "[a-z][a-z0-9-]{1,23}", OLD = "[a-z0-9]{6}";
export const isHandle = (h) => new RegExp(`^${HANDLE}$`).test(h ?? "") && !/--|-$/.test(h);
/** What is wrong with a handle, or null when it will do. `taken`: other bots' folders and terminal
 *  names, removed ones' too; `terms`: the names and addresses of live terminals. */
export function handleError(h, taken = [], terms = []) {
  if (!h) return "Give it a handle.";
  if (/[^a-z0-9-]/.test(h)) return "Use lowercase letters, numbers and - only.";
  if (!/^[a-z]/.test(h)) return "Start with a letter.";
  if (h.length < 2 || h.length > 24) return "2–24 characters.";
  if (h.includes("--")) return "No two - in a row.";
  if (h.endsWith("-")) return "Don’t end with -.";
  if (taken.includes(h)) return "Already used by another bot.";
  if (terms.includes(h)) return "A running terminal has this name.";
  return null;
}
/** A bot's terminal name: its handle, or `bot-<code>` for a bot made before handles (its bot.json
 *  has no `handle`). */
export const termNameOf = (id, cfg) => (cfg?.handle && cfg.handle === id ? id : `bot-${id}`);

/** A folder and terminal name from what a person typed: a-z 0-9 -, at most 24. */
export const slug = (s) => (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24).replace(/-+$/, "");
export const base = (p) => (p ?? "").replace(/[\\/]+$/, "").split(/[\\/]/).pop();

/** The pictures a bot can have: avatars/<id>.png. Ids are plain numbers, so a new set of art can replace
 *  the files without anyone losing their pick. */
export const AVATARS = Array.from({ length: 16 }, (_, i) => String(i + 1).padStart(2, "0"));
/** The tile colours behind a picture. */
export const TILES = ["#6ea0f5", "#4fc6c0", "#5fd08a", "#f0a35a", "#ef7aa6", "#b391f2", "#8b8b94"];
const hash = (s) => { let h = 0; for (const ch of s ?? "") h = (h * 31 + ch.codePointAt(0)) >>> 0; return h; };
/** A bot's picture and tile colour: what bot.json says, else one picked from its id (the same every time). */
export function lookOf(cfg, id) {
  const h = hash(id);
  return {
    avatar: AVATARS.includes(cfg?.avatar) ? cfg.avatar : AVATARS[h % AVATARS.length],
    color: /^#[0-9a-f]{6}$/i.test(cfg?.color ?? "") ? cfg.color : TILES[(h >>> 4) % TILES.length],
  };
}

/** Where Claude keeps the auto memory of a session started in `dir` (every other character becomes "-"). */
export const memoryDir = (home, dir) => `${home.replace(/\\/g, "/")}/.claude/projects/${dir.replace(/[^A-Za-z0-9]/g, "-")}/memory`;

/** What the Memory tab shows of one memory file: its description (else its name) and when Claude last changed it. */
/** A YAML scalar as written: "…" with its escapes undone (\" \\ \n), '…' with '' as ', else as is. */
function unquote(s) {
  if (/^".*"$/.test(s)) { try { return JSON.parse(s); } catch { return s.slice(1, -1).replace(/\\(["\\])/g, "$1"); } }
  if (/^'.*'$/.test(s)) return s.slice(1, -1).replace(/''/g, "'");
  return s;
}
export function memoryHead(text) {
  const t = (text ?? "").replace(/^﻿/, "").replace(/\r\n/g, "\n");
  const m = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(t);
  const field = (k) => {
    const v = m && new RegExp(`^\\s*${k}:[ \\t]*(.*)$`, "m").exec(m[1]);
    return v ? unquote(v[1].trim()) : "";
  };
  const at = Date.parse(field("modified"));
  return { title: field("description") || field("name"), at: Number.isFinite(at) ? at : 0 };
}

/** The memories of one folder (name -> { title, at }) whose header has no time (Claude Code adds
 *  `modified` later) and whose file time wasn't asked yet. */
export const timeless = (known) => Object.keys(known).filter((n) => !known[n].at && !known[n].byFile);
/** Gives those the time their file last changed (`times`: name -> ms); asked once per reading of
 *  the file, found or not. */
export function fileTimed(known, names, times) {
  for (const n of names) if (known[n]) known[n] = { ...known[n], at: times.get(n) ?? 0, byFile: true };
  return known;
}

// ---- Removed bots (trash/<code>-<time>) ------------------------------------------------------

const slashes = (p) => (p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A removed bot's folder name in trash/: its code and when it was removed; null when it isn't one. */
export function removedOf(name) {
  const m = new RegExp(`^(${HANDLE}|${OLD})-(\\d{10,16})$`).exec(name ?? "");
  return m && (isHandle(m[1]) || new RegExp(`^${OLD}$`).test(m[1])) ? { id: m[1], at: Number(m[2]) } : null;
}

/** What deleting a removed bot may delete, or null when anything about it looks wrong: its folder
 *  in trash/, and Claude's folder for it (its memory and conversations), unless `others` (the codes
 *  of the bots kept and of the other removed ones) has its code: that folder is theirs too. */
export function purgeTargets(home, root, name, others = []) {
  const r = removedOf(name), h = slashes(home), rt = slashes(root);
  if (!r || !h || !rt.startsWith(h + "/")) return null;
  const claude = memoryDir(h, `${rt}/bots/${r.id}`).replace(/\/memory$/, "");
  return { folder: `${rt}/trash/${name}`, claude: others.includes(r.id) ? null : claude };
}

/** The last check before anything is deleted: a removed bot's folder in trash/, or Claude's folder
 *  for a bot, and nothing else (not trash/ itself, not Claude's projects folder, no "..") . */
export function deletable(path, home, root) {
  const p = slashes(path), h = slashes(home), rt = slashes(root);
  if (!p || !h || !rt || p.split("/").includes("..")) return false;
  const id = (s) => isHandle(s) || new RegExp(`^${OLD}$`).test(s);
  const trash = new RegExp(`^${escRe(rt)}/trash/([^/]+)$`).exec(p), claude = new RegExp(`^${escRe(h)}/\\.claude/projects/[A-Za-z0-9-]*-herdr-claude-bot-bots-([a-z0-9-]+)$`).exec(p);
  return Boolean(trash && removedOf(trash[1])) || Boolean(claude && id(claude[1]));
}

/** A memory file's text without its header, as plain lines (no ** or [[ ]]), and its type. */
export function memoryBody(text) {
  const t = (text ?? "").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const m = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(t);
  const type = (m && /^\s*type:[ \t]*(.*)$/m.exec(m[1])?.[1].trim().replace(/^(["'])(.*)\1$/, "$2")) || "";
  const body = (m ? t.slice(m[0].length) : t).replace(/\*\*(.+?)\*\*/g, "$1").replace(/\[\[([^\]]+)\]\]/g, "$1").replace(/\n{3,}/g, "\n\n").trim();
  return { type, text: body };
}

/** "just now", "5m ago", "3h ago", "yesterday", "4d ago", "2w ago", then the date. */
export function ago(at, now) {
  if (!at) return "";
  const m = Math.max(0, Math.floor((now - at) / 60000));
  if (m < 2) return "just now";
  if (m < 60) return `${m}m ago`;
  if (m < 1440) return `${Math.floor(m / 60)}h ago`;
  const d = Math.floor(m / 1440);
  if (d < 2) return "yesterday";
  if (d < 14) return `${d}d ago`;
  if (d < 60) return `${Math.floor(d / 7)}w ago`;
  return new Date(at).toISOString().slice(0, 10);
}

/** The newest `n` memories across sources ([{ label, items: [{ at }] }]), each with its source's label. */
export const newest = (sources, n) => sources.flatMap((s) => s.items.filter((i) => i.at).map((i) => ({ ...i, from: s.label }))).sort((a, b) => b.at - a.at).slice(0, n);

// How every bot works, in .claude/rules/. Kept short on purpose: whatever the mod can do itself isn't a rule.
// `memories`: [{ project, index }], where each project's MEMORY.md is.
export const RULES = (dir, memories = []) => `# How you work (from the herdr-claude-bot mod, rewritten at each start)

You are a long-running bot in Herdr. This folder is yours: CLAUDE.md says who you are and your projects.

- You plan, hand out work and check it. Answer small questions yourself; give code changes to a sub-agent in the project's folder.
- Only work in the folders listed under Projects in CLAUDE.md. Ask before touching any other.
- Start a sub-agent, then end your turn. A note wakes you when it finishes:
  Claude: hc run --bg --keep --name <name> --cwd "<project>" -- claude "<task>"
  Codex: hc run --bg --keep --name <name> --cwd "<project>" -- codex "<task>"
  More work in that project goes to the same one: hc send <name> "<task>". Start another only to work in parallel or on something unrelated.
- A task says what to do, how to check it, and "end with: what changed, how you checked it, what you learned".
- Two sub-agents changing one repository at once each get their own git worktree.
- When one finishes, look at the diff and test results yourself before calling it done.
- Don't write a project's CLAUDE.md or AGENTS.md unless the person asks.

## Work items
Keep a file in ${dir}/work/ for each piece of work you hand out, named like 012-short-title.md; more work on the same thing goes back into its file. What you do yourself needs none.
---
id: 12
title: Short title
status: working
project: C:/path/to/project
workers: [sub-agent-name]
waiting_for:
---
## Question
Only while status is needs_you: the question, then options as "- " lines, best first.
## Result
Needed for done: what changed and how you checked it.
Status is working, needs_you, waiting (say what for), done or canceled. Change the file when its status changes, and each time one of its sub-agents finishes.

## Memory
- The work you hand out and its status live only in work/. Everything else you keep goes in memory: about the person, how you run the work, or anything they ask you to remember, in your auto memory; what is only about one project, in that project's memory instead (the folder of its index below).
- Before you hand out work in a project, read that project's memory index, then the files in it that matter for the task.${memories.map((m) => `\n  ${m.project}: ${m.index}`).join("")}
- A sub-agent's report is only for checking its work, never for any memory: Claude sub-agents keep their project's memory themselves.
- Change CLAUDE.md only when the person asks.
`;

/** A new bot's CLAUDE.md: who it is. The person and the bot change it later. */
export function starterClaude({ name, purpose, projects, limit }) {
  return `# ${name}\n\n${purpose.trim() || "Plans work, hands it to sub-agents and checks it."}\n\n## Projects\n\n${projects.length ? projects.map((p) => `- ${p}`).join("\n") : "- (none yet)"}\n\n## Limits\n\n- At most ${limit} sub-agents at once.\n`;
}

/** The folders under Projects in CLAUDE.md. */
export function projectsOf(text) {
  const s = /(?:^|\n)## Projects[ \t]*\n([\s\S]*?)(?=\n## |$)/.exec((text ?? "").replace(/\r\n/g, "\n"));
  return (s?.[1] ?? "").split("\n").map((l) => /^\s*[-*]\s+(.+)$/.exec(l)?.[1].trim().replace(/^`|`$/g, "")).filter((p) => p && /^(~|\/|[A-Za-z]:[\\/])/.test(p));
}

const STATUSES = ["working", "needs_you", "waiting", "done", "canceled"];

/** A work item from its file; null when it isn't one. */
export function parseWork(text, file) {
  const t = (text ?? "").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const m = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(t);
  if (!m) return null;
  const head = {};
  for (const line of m[1].split("\n")) {
    const at = line.indexOf(":");
    if (at > 0) head[line.slice(0, at).trim()] = line.slice(at + 1).trim().replace(/^(["'])(.*)\1$/, "$2");
  }
  if (!head.title) return null;
  const body = t.slice(m[0].length);
  const section = (name) => {
    const s = new RegExp(`(?:^|\\n)## ${name}[ \\t]*\\n([\\s\\S]*?)(?=\\n## |$)`).exec(body);
    return (s?.[1] ?? "").trim();
  };
  const q = section("Question").split("\n");
  return {
    file, id: head.id || base(file).replace(/\D.*$/, "") || "?", title: head.title,
    status: STATUSES.includes(head.status) ? head.status : "working",
    project: head.project ?? "", done_means: head.done_means ?? "", waiting_for: head.waiting_for ?? "",
    workers: (head.workers ?? "").replace(/^\[|\]$/g, "").split(",").map((w) => w.trim().replace(/^["']|["']$/g, "")).filter(Boolean),
    question: q.filter((l) => !/^\s*[-*]\s/.test(l)).join("\n").trim(),
    options: q.filter((l) => /^\s*[-*]\s/.test(l)).map((l) => l.replace(/^\s*[-*]\s+/, "").trim()).filter(Boolean).slice(0, 4),
    result: section("Result"),
  };
}

/** What is really going on: the file's word checked against what runs.
 *  `live`: name or address -> status of running terminals; `botWorking`: the bot is in a turn. */
export function stateOf(item, live, botWorking) {
  const running = item.workers.map((w) => live.get(w)).filter(Boolean);
  if (item.status === "done") return item.result ? "done" : "unchecked";
  if (item.status === "canceled") return "canceled";
  if (item.status === "needs_you" || running.includes("blocked") || running.includes("error")) return "needs_you";
  if (item.status === "waiting") return item.waiting_for ? "waiting" : "stalled";
  if (running.includes("working") || botWorking) return "working";
  return "stalled";
}
const ORDER = { needs_you: 0, stalled: 1, unchecked: 2, working: 3, waiting: 4, done: 5, canceled: 6 };
export const sortWork = (items) => [...items].sort((a, b) => ORDER[a.state] - ORDER[b.state] || Number(b.id) - Number(a.id));

/** Finished work items (done or canceled) no one changed for 30 days: their files move to
 *  work/archive/, which nothing reads. `times`: file name -> last changed (ms). The item with the
 *  highest number stays, so a bot looking at work/ for the next number never starts over. */
export const ARCHIVE_AFTER = 30 * 24 * 3600 * 1000;
export function archivable(items, times, now) {
  const num = (i) => Number(/^(\d+)/.exec(base(i.file))?.[1] ?? -1);
  const top = Math.max(-1, ...items.map(num));
  return items.filter((i) => (i.status === "done" || i.status === "canceled") && num(i) !== top
    && times.has(base(i.file)) && now - times.get(base(i.file)) > ARCHIVE_AFTER).map((i) => i.file);
}

/** What a bot is told when a conversation starts, is cleared or compacted (its SessionStart hook
 *  prints this): its open work items, by file. */
export function openWorkText(items) {
  const open = items.filter((i) => i.status === "working" || i.status === "needs_you" || i.status === "waiting")
    .sort((a, b) => base(a.file).localeCompare(base(b.file)));
  if (!open.length) return "No open work items in work/.\n";
  return `Open work items in work/ (read an item's file before you go on with it):\n${open.map((i) => `- ${base(i.file)}: ${i.title} (${i.status})`).join("\n")}\n`;
}

/** Whether a change the bots' folder watch saw can change what the lists show: not pictures and
 *  other binary files, not the bots' .claude/ (this mod and Claude write there), and not what is
 *  under a work/ folder's own folders (reports, archive/). */
export function worthReading(path, root) {
  const p = slashes(path), r = slashes(root);
  if (/\.(png|jpe?g|gif|webp|bmp|ico|svg|pdf|zip|gz|mp4|webm|mov)$/i.test(p)) return false;
  if (!p.toLowerCase().startsWith(r.toLowerCase() + "/")) return true;
  const rest = p.slice(r.length + 1).split("/");
  if (rest[0] !== "bots" || rest.length < 3) return true;
  if (rest[2] === ".claude") return false;
  return !(rest[2] === "work" && rest.length > 4);
}

/** What one tick of the bots' engine does (bots.js `tick`). `publish`: the list other mods show, from
 *  what was read and what runs now, at every tick once anything was read, whatever a read does (one
 *  that failed or never ended held that list as it was). `load`: read the files again on a change,
 *  when another copy asked (`stale`), else now and then. A read is awaited in the copy that started it,
 *  and a copy that closes (a layout or mod reloaded, a panel gone) drops what it awaits while the
 *  module and its "reading" stay: so a read whose copy stopped ticking for WATCH_LOST (`reader`: when it
 *  last ticked, Infinity when it is this copy), or that has run for STUCK_READ, no longer holds the
 *  next. `watch`: watch the folder from this
 *  copy when no copy does, or when the one that does stopped ticking (closed without saying so).
 *  `watcher`: null, Infinity when it is this copy, else when it last ticked. */
export const STUCK_READ = 60000, WATCH_LOST = 10000;
/** `remote`: another machine is connected; a watch sees only this computer's folder, so its bots are
 *  read every 30 s whatever watches here. */
export function tickPlan({ now, force = false, dirty = false, stale = 0, loadedAt = 0, readingSince = 0, reader = Infinity, bots = 0, watcher = null, remote = false }) {
  const reading = readingSince > 0 && now - readingSince < STUCK_READ && !(now - reader > WATCH_LOST);
  const due = dirty || force || stale > loadedAt || now - loadedAt > (watcher !== null && !remote ? 300000 : 30000);
  return { publish: loadedAt > 0, load: due && !reading, watch: bots > 0 && (watcher === null || now - watcher > WATCH_LOST) };
}

/** The bot's sub-agents no item names, open or not (one kept for later work stays its item's). */
export const untracked = (subs, items) => {
  const named = new Set(items.flatMap((i) => i.workers));
  return subs.filter((s) => !named.has(s.name) && !named.has(s.address));
};

// ---- Other machines ----------------------------------------------------------------------------
// Bots live on the machine their folder is on: this computer, or one Herdr reaches through
// herdr-core (`machines()`), whose files and programs a mod reaches only through it. A bot here is
// known by its handle, one there by "<machine>/<handle>", as Herdr writes that machine's terminals.

/** A bot's key: its handle here, "<machine>/<handle>" on another machine (`on`). */
export const keyOf = (on, name) => (on ? `${on}/${name}` : name);
/** The machine (null: this computer) and the handle in a bot's key. */
export function splitKey(key) {
  const at = (key ?? "").lastIndexOf("/");
  return at < 0 ? { on: null, name: key ?? "" } : { on: key.slice(0, at), name: key.slice(at + 1) };
}
/** The machine a terminal's address is on ("vps/t7" -> "vps"; "t7" -> null), and the address as that machine writes it. */
export const machineOf = (address) => splitKey(address).on;
export const bareAddress = (address) => splitKey(address).name;

/** A path as that machine's programs take it. */
export const native = (path, windows) => (windows ? path.replace(/\//g, "\\") : path);

/** A machine's home from what `cmd /c echo %USERPROFILE%` or `printf %s "$HOME"` printed, with /. */
export const homeFrom = (stdout) => ((stdout ?? "").split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? "").replace(/\\/g, "/").replace(/\/+$/, "");

/** UTF-8 text as base64 (herdr-core's file.write takes its data so). */
export function b64(text) {
  const bytes = [];
  for (const ch of text ?? "") {
    const c = ch.codePointAt(0);
    if (c < 0x80) bytes.push(c);
    else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else bytes.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  const abc ="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += abc[(n >> 18) & 63] + abc[(n >> 12) & 63] + (i + 1 < bytes.length ? abc[(n >> 6) & 63] : "=") + (i + 2 < bytes.length ? abc[n & 63] : "=");
  }
  return out;
}

const psQuote = (s) => `'${s.replace(/'/g, "''")}'`;
const PS_UTF8 = "[Console]::OutputEncoding=[Text.Encoding]::UTF8;";
/** The program call that reads a bots' folder on a machine in one go, each line kind after \x1e:
 *  "B\t<bot>" for each bot's folder, "W\t<bot>\t<file>" for each file in its work/, "T\t<name>" for
 *  each removed bot, and "C\t<bot>\t<file>" before the text of its bot.json, CLAUDE.md,
 *  .claude/open-work.txt and work/*.md (and "C\ttrash/<name>\tbot.json" for a removed one's). */
export function scanCall(root, windows) {
  if (windows) return ["powershell", ["-NoProfile", "-NonInteractive", "-Command", `${PS_UTF8}$s=[char]30;$r=${psQuote(native(root, true))};`
    + `function C($b,$f,$p){if(Test-Path -LiteralPath $p -PathType Leaf){"$($s)C\`t$b\`t$f";Get-Content -LiteralPath $p -Encoding UTF8 -EA 0}};`
    + `Get-ChildItem -LiteralPath "$r\\bots" -Directory -Force -EA 0|%{$b=$_.Name;$d=$_.FullName;"$($s)B\`t$b";C $b 'bot.json' (Join-Path $d 'bot.json');C $b 'CLAUDE.md' (Join-Path $d 'CLAUDE.md');C $b '.claude/open-work.txt' (Join-Path $d '.claude\\open-work.txt');`
    + `Get-ChildItem -LiteralPath (Join-Path $d 'work') -File -Force -EA 0|%{"$($s)W\`t$b\`t$($_.Name)";if($_.Name -like '*.md'){C $b "work/$($_.Name)" $_.FullName}}};`
    + `Get-ChildItem -LiteralPath "$r\\trash" -Directory -Force -EA 0|%{"$($s)T\`t$($_.Name)";C ('trash/'+$_.Name) 'bot.json' (Join-Path $_.FullName 'bot.json')};exit 0`]];
  return ["sh", ["-c", `r="$1"; c() { [ -f "$3" ] && { printf '\\036C\\t%s\\t%s\\n' "$1" "$2"; cat "$3"; printf '\\n'; }; }; `
    + `for b in "$r"/bots/*/; do [ -d "$b" ] || continue; n=$(basename "$b"); printf '\\036B\\t%s\\n' "$n"; c "$n" bot.json "\${b}bot.json"; c "$n" CLAUDE.md "\${b}CLAUDE.md"; c "$n" .claude/open-work.txt "\${b}.claude/open-work.txt"; `
    + `for f in "$b"work/*; do [ -f "$f" ] || continue; w=$(basename "$f"); printf '\\036W\\t%s\\t%s\\n' "$n" "$w"; case "$w" in *.md) c "$n" "work/$w" "$f";; esac; done; done; `
    + `for t in "$r"/trash/*/; do [ -d "$t" ] || continue; n=$(basename "$t"); printf '\\036T\\t%s\\n' "$n"; c "trash/$n" bot.json "\${t}bot.json"; done; true`, "sh", root]];
}
/** What scanCall printed: { bots: Map(bot -> its work/ files), trash: [names], texts: Map("<bot>/<file>"
 *  or "trash/<name>/bot.json" -> its text, lines joined by \n, without the newlines at its end) }. */
export function parseScan(stdout) {
  const bots = new Map(), trash = [], texts = new Map();
  let cur = null;
  const end = () => { if (cur) texts.set(cur.key, cur.lines.join("\n").replace(/\n+$/, "")); cur = null; };
  for (const line of (stdout ?? "").split(/\r?\n/)) {
    if (!line.startsWith("\x1e")) { cur?.lines.push(line); continue; }
    end();
    const [kind, a, b] = line.slice(1).split("\t");
    if (kind === "B" && a) { if (!bots.has(a)) bots.set(a, []); }
    else if (kind === "W" && a && b) { if (!bots.has(a)) bots.set(a, []); bots.get(a).push(b); }
    else if (kind === "T" && a) trash.push(a);
    else if (kind === "C" && a && b) cur = { key: `${a}/${b}`, lines: [] };
  }
  end();
  return { bots, trash, texts };
}
/** Two texts the same but for line ends and the newlines at their end (what parseScan keeps of a file). */
export const sameText = (a, b) => a !== null && b !== null && (a ?? "").replace(/\r\n/g, "\n").replace(/\n+$/, "") === (b ?? "").replace(/\r\n/g, "\n").replace(/\n+$/, "");

/** The program call that lists folders on a machine: "D\t<i>" before the names in the i-th folder, nothing for one that isn't there. */
export function listCall(dirs, windows) {
  if (windows) return ["powershell", ["-NoProfile", "-NonInteractive", "-Command", `${PS_UTF8}$i=0;foreach($d in @(${dirs.map((d) => psQuote(native(d, true))).join(",")})){if(Test-Path -LiteralPath $d -PathType Container){"D\`t$i";Get-ChildItem -LiteralPath $d -Force -Name -EA 0};$i++};exit 0`]];
  return ["sh", ["-c", `i=0; for d in "$@"; do if [ -d "$d" ]; then printf 'D\\t%s\\n' "$i"; ls -1A "$d"; fi; i=$((i+1)); done; true`, "sh", ...dirs]];
}
/** The program call that reads memory folders on a machine in one go: "\x1eD\t<i>" before the i-th
 *  folder (nothing for one that isn't there), then for each .md file in it "\x1eF\t<ms>\t<name>"
 *  and its first 40 lines (its header is all the Memory tab needs). */
export function headsCall(dirs, windows) {
  if (windows) return ["powershell", ["-NoProfile", "-NonInteractive", "-Command", `${PS_UTF8}$s=[char]30;$i=0;foreach($d in @(${dirs.map((d) => psQuote(native(d, true))).join(",")})){if(Test-Path -LiteralPath $d -PathType Container){"$($s)D\`t$i";`
    + `Get-ChildItem -LiteralPath $d -File -Filter *.md -Force -EA 0|%{"$($s)F\`t$([long](($_.LastWriteTimeUtc-[datetime]'1970-01-01').TotalMilliseconds))\`t$($_.Name)";Get-Content -LiteralPath $_.FullName -TotalCount 40 -Encoding UTF8 -EA 0}};$i++};exit 0`]];
  return ["sh", ["-c", `i=0; for d in "$@"; do if [ -d "$d" ]; then printf '\\036D\\t%s\\n' "$i"; for f in "$d"/*.md; do [ -f "$f" ] || continue; t=$(stat -c %Y "$f" 2>/dev/null || stat -f %m "$f"); printf '\\036F\\t%s000\\t%s\\n' "$t" "$(basename "$f")"; head -n 40 "$f"; printf '\\n'; done; fi; i=$((i+1)); done; true`, "sh", ...dirs]];
}
/** What headsCall printed: for each folder Map(name -> { at, text }), or null when it isn't there. */
export function parseHeads(stdout, n) {
  const out = Array.from({ length: n }, () => null);
  let dir = null, file = null;
  for (const line of (stdout ?? "").split(/\r?\n/)) {
    const d = /^\x1eD\t(\d+)$/.exec(line), f = /^\x1eF\t(\d+)\t(.+)$/.exec(line);
    if (d) { const i = Number(d[1]); dir = i < n ? (out[i] = new Map()) : null; file = null; }
    else if (f && dir) { file = { at: Number(f[1]), lines: [] }; dir.set(f[2], file); }
    else if (file) file.lines.push(line);
  }
  for (const m of out) if (m) for (const [k, v] of m) m.set(k, { at: v.at, text: v.lines.join("\n") });
  return out;
}

/** What listCall printed: for each folder its names, or null when it isn't there. */
export function parseList(stdout, n) {
  const out = Array.from({ length: n }, () => null);
  let cur = -1;
  for (const line of (stdout ?? "").split(/\r?\n/)) {
    const m = /^D\t(\d+)$/.exec(line);
    if (m) { cur = Number(m[1]); if (cur < n) out[cur] = []; }
    else if (line && cur >= 0 && cur < n) out[cur].push(line);
  }
  return out;
}
