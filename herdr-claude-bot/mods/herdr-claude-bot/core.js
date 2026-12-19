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
/** A name for a new terminal of a bot no live one has (`taken`, a live name can't be taken twice):
 *  its main's the bot's terminal name while free, a chat's (and its main's when that is taken: a
 *  chat made main keeps its terminal) "<name>.2", ".3"… A name says nothing of which is the main. */
export function freeTermName(name, taken, main = false) {
  if (main && !taken.has(name)) return name;
  let n = 2;
  while (taken.has(`${name}.${n}`)) n++;
  return `${name}.${n}`;
}

/** A folder and terminal name from what a person typed: a-z 0-9 -, at most 24. */
export const slug = (s) => (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24).replace(/-+$/, "");
export const base = (p) => (p ?? "").replace(/[\\/]+$/, "").split(/[\\/]/).pop();

/** The pictures a bot can have: avatars/<id>.png. Ids are plain numbers, so a new set of art can replace
 *  the files without anyone losing their pick. */
export const AVATARS = Array.from({ length: 17 }, (_, i) => String(i + 1).padStart(2, "0"));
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

/** How the New bot dialog shows the folder a new bot gets: `~/.herdr-claude-bot/bots/<handle>` here,
 *  `<machine>: <home>/.herdr-claude-bot/bots/<handle>` on another machine (its home when known, else ~). */
export function botPath(on, w, handle) {
  const h = handle || "…";
  if (!on) return `~/.herdr-claude-bot/bots/${h}`;
  if (!w) return `${on}: ~/.herdr-claude-bot/bots/${h}`;
  const p = `${w.home}/.herdr-claude-bot/bots/${h}`;
  return `${on}: ${w.windows ? p.replace(/\//g, "\\") : p}`;
}
/** The connected machine names in `hc machine ls` output (JSON). */
export function parseHcMachines(stdout) {
  try {
    const j = JSON.parse(String(stdout ?? "").trim());
    return (j?.machines ?? []).filter((m) => m?.name && (!m.state || m.state === "connected")).map((m) => m.name);
  } catch { return []; }
}

/** The harness a bot runs: "claude" (default) or "hermes". */
export const harnessOf = (cfg) => (cfg?.harness === "hermes" ? "hermes" : "claude");
/** Herdr's program key for a bot's agent: "claude" or "hermes". */
export const programOf = (cfg) => (harnessOf(cfg) === "hermes" ? "hermes" : "claude");
/** A Hermes profile's home on a machine: the default profile is `~/.hermes`, a named one `~/.hermes/profiles/<id>`. */
export const hermesHomeOf = (home, profile) => { const h = (home ?? "").replace(/\\/g, "/").replace(/\/+$/, ""); return profile && profile !== "default" ? `${h}/.hermes/profiles/${profile}` : `${h}/.hermes`; };
/** Where a Hermes bot keeps its memory: the profile's memories folder (MEMORY.md, USER.md). */
export const hermesMemDir = (home, profile) => `${hermesHomeOf(home, profile)}/memories`;
/** The command line that starts a Hermes bot's agent (`hermes`, or `hermes -p <profile>` for a named profile). */
export const hermesArgv = (cfg) => ["hermes", ...(cfg?.profile && cfg.profile !== "default" ? ["-p", cfg.profile] : [])];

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

/** A memory file's content, in short: what tells an edit from a file only written again or touched
 *  (its time changes, this doesn't). This computer's files are summed here; another machine's there,
 *  by its own program (headsCall): only ever compared with sums of the same machine. */
export const memorySig = (text) => hash((text ?? "").replace(/^﻿/, "").replace(/\r\n/g, "\n")).toString(36);
/** One memory as the Memory tab keeps it: its header's description, its file's time and content sum.
 *  Its time is the newer of the file's and the header's `modified` (Claude Code writes that later). */
export function memoryEntry(text, mtime, sig = memorySig(text)) {
  const h = memoryHead(text);
  return { title: h.title, at: Math.max(h.at, mtime || 0), mtime: mtime || 0, sig };
}

/** Which memory files of a folder to read (again): `known` the cache's (name -> memoryEntry),
 *  `names` the folder's now, `times` their files' times (name -> ms; null: not known), `again` names
 *  a watch reported (lower case), `all` everything. A file is kept when it was read before (with its
 *  sum) and its file's time is still the one read then: an edit made while nothing watched it (the
 *  tab closed, Herdr off) changes the time, so its title is never left as it was. */
export const toRead = (known, names, times, again = new Set(), all = false) =>
  names.filter((n) => !(known[n]?.sig && !all && !again.has(n.toLowerCase()) && (times?.get(n) === undefined || known[n].mtime === times.get(n))));

/** memory.json as read (any JSON, or null): { dirs: { [dir]: { [name]: { title, at, mtime, sig } } },
 *  dots: { [botId]: { tasks: { file: state }, mem: { file: sum } | ms } } } with only what has the
 *  right kind (a file cut short or edited by hand loses that part, never the panel). */
export function cleanCache(j) {
  const obj = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);
  const num = (v) => (Number.isFinite(v) ? v : 0);
  const strings = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v === "string"));
  const dirs = {}, dots = {};
  for (const [dir, files] of Object.entries(obj(j?.dirs) ? j.dirs : {})) {
    if (!obj(files)) continue;
    const kept = {};
    for (const [n, e] of Object.entries(files)) if (obj(e)) kept[n] = { title: typeof e.title === "string" ? e.title : "", at: num(e.at), mtime: num(e.mtime), ...(typeof e.sig === "string" ? { sig: e.sig } : {}) };
    dirs[dir] = kept;
  }
  for (const [id, d] of Object.entries(obj(j?.dots) ? j.dots : {})) {
    if (!obj(d)) continue;
    const kept = {};
    if (obj(d.tasks)) kept.tasks = strings(d.tasks);
    // TRANSITION(0.2): mem as the newest time seen (0.1.4) stays readable (memNews); 0.2 起移除
    if (obj(d.mem)) kept.mem = strings(d.mem); else if (Number.isFinite(d.mem)) kept.mem = d.mem;
    dots[id] = kept;
  }
  return { dirs, dots };
}

/** Which memories are news since `seen` (what was last seen: file -> content sum; from before
 *  edits counted, the newest time seen; undefined: never seen, so nothing is news), of `now`
 *  (Map(file -> { sig, at })): Map(file -> "new" | "edited"). A file only written again or touched
 *  keeps its sum: not news. */
export function memNews(seen, now) {
  const out = new Map();
  if (seen === undefined || seen === null || !now) return out;
  for (const [f, c] of now) {
    // TRANSITION(0.2): what was seen kept from before edits counted (0.1.4: the newest time seen) reads as seen up to that time; 0.2 起移除
    const s = typeof seen === "number" ? (c.at <= seen ? c.sig : undefined) : seen[f];
    if (s === undefined) out.set(f, "new");
    else if (s !== c.sig) out.set(f, "edited");
  }
  return out;
}
/** What is seen of memories now (memNews's `seen`): file -> content sum. */
export const memSeen = (now) => Object.fromEntries([...(now ?? [])].map(([f, c]) => [f, c.sig]));
/** "2 new, 3 edited", "1 new", "4 edited" or "" for memNews's kinds. */
export function newsText(kinds) {
  const n = { new: 0, edited: 0 };
  for (const k of kinds) n[k]++;
  return [n.new ? `${n.new} new` : "", n.edited ? `${n.edited} edited` : ""].filter(Boolean).join(", ");
}

// ---- Removed bots (trash/<code>-<time>) ------------------------------------------------------

/** A path with / and no / at its end, and without the \\?\ before it that a folder watch gives on
 *  Windows (else no path it gives would be under the folder watched). */
export const slashes = (p) => (p ?? "").replace(/\\/g, "/").replace(/^\/\/\?\//, "").replace(/\/+$/, "");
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

/** "just now", "5m ago", "3h ago", "3d ago" within 7 days, then the date: "12/1" ("2025/12/1" in
 *  another year), local time. */
export function ago(at, now) {
  if (!at) return "";
  const m = Math.max(0, Math.floor((now - at) / 60000));
  if (m < 2) return "just now";
  if (m < 60) return `${m}m ago`;
  if (m < 1440) return `${Math.floor(m / 60)}h ago`;
  const d = Math.floor(m / 1440);
  if (d < 7) return `${d}d ago`;
  const t = new Date(at), md = `${t.getMonth() + 1}/${t.getDate()}`;
  return t.getFullYear() === new Date(now).getFullYear() ? md : `${t.getFullYear()}/${md}`;
}
/** The full local time, for a tooltip over ago's: "2026-12-08 14:32". */
export function fullTime(at) {
  if (!at) return "";
  const t = new Date(at), p = (n) => String(n).padStart(2, "0");
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())} ${p(t.getHours())}:${p(t.getMinutes())}`;
}

/** A Hermes profile's cron jobs file (cron/jobs.json) parsed: the jobs the Bot panel's Cron tab
 *  lists. Their fields are cron/jobs.py's: schedule_display, next_run_at, last_run_at, last_status,
 *  enabled/state/paused_at. `bad`: it isn't JSON. Only reads; `hermes cron` owns the file. */
export function parseCronJobs(text) {
  let doc = null;
  try { doc = JSON.parse(text ?? "null"); } catch { return { jobs: [], bad: true }; }
  const raw = Array.isArray(doc?.jobs) ? doc.jobs : [];
  const at = (s) => { const t = typeof s === "number" ? s : Date.parse(s ?? ""); return Number.isFinite(t) && t > 0 ? t : null; };
  const jobs = raw.map((j) => {
    const sched = String(j?.schedule_display ?? j?.schedule?.display ?? j?.schedule?.expr ?? "").trim();
    const name = String(j?.name ?? "").trim() || sched || "cron job";
    return {
      id: String(j?.id ?? ""), name: name.slice(0, 80), sched,
      next: at(j?.next_run_at), last: at(j?.last_run_at),
      status: String(j?.last_status ?? "").trim(), deliver: String(j?.deliver ?? "").trim(),
      enabled: j?.enabled !== false && j?.state !== "paused" && !j?.paused_at,
    };
  });
  return { jobs };
}

/** A cron job's next run, ahead: "in 35m", "in 2h 10m", "in 3d 4h", or the date ("12/16") past a
 *  week; "due now" once it is due or overdue. */
export function until(at, now) {
  if (!at) return "";
  const m = Math.floor((at - now) / 60000);
  if (m <= 0) return "due now";
  if (m < 60) return `in ${m}m`;
  if (m < 1440) { const h = Math.floor(m / 60), r = m % 60; return r ? `in ${h}h ${r}m` : `in ${h}h`; }
  const d = Math.floor(m / 1440);
  if (d < 7) { const h = Math.floor((m % 1440) / 60); return h ? `in ${d}d ${h}h` : `in ${d}d`; }
  const t = new Date(at), md = `${t.getMonth() + 1}/${t.getDate()}`;
  return t.getFullYear() === new Date(now).getFullYear() ? md : `${t.getFullYear()}/${md}`;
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
  Hermes: hc run --bg --keep --name <name> --cwd "<project>" -- hermes -z "<task>" (the prompt goes with -z)
  More work in that project goes to the same one: hc send <name> "<task>". Start another only to work in parallel or on something unrelated.
- A task says what to do, how to check it, and "end with: what changed, how you checked it, what you learned".
- Other machines: hc machine ls lists the machines this computer's hc reaches. A project on one of
  them is listed under Projects as <machine>:<path> (that path is on that machine); run work there with
  --on: hc run --on <machine> --bg --keep --name <name> --cwd "<path there>" -- claude "<task>" (or codex),
  hc send <name> "<task>"; read or run commands there with hc exec --on <machine> "<command>".
- Two sub-agents changing one repository at once each get their own git worktree.
- When one finishes, look at the diff and test results yourself before calling it done.
- Don't write a project's CLAUDE.md or AGENTS.md unless the person asks.

## Work items
Each piece of work you hand out has a file in ${dir}/work/; more work on the same thing goes back into it. What you do yourself needs none. Change the files only with these commands, in Bash; a text given as - comes from stdin (<<'EOF'):
  sh ~/.herdr-claude-bot/bots/${base(dir)}/.claude/work new "<title>" --project <folder> --worker <sub-agent> --task -
  sh ~/.herdr-claude-bot/bots/${base(dir)}/.claude/work set <id> <status> [--for <what it waits for>] [--ask <what the person decides>] [--result <text>] [--worker <sub-agent>]
  sh ~/.herdr-claude-bot/bots/${base(dir)}/.claude/work list
Status is working, needs_you (anything the person has to decide or answer: --ask), waiting (on anything else: --for), done (finished, for the person to check: its Result says what changed and how it was checked; more on it later sets it back to working) or canceled. Set it when it changes, and add to the Result each time one of its sub-agents finishes.

## Memory
- The work you hand out and its status live only in work/. Everything else you keep goes in memory: about the person, how you run the work, or anything they ask you to remember, in your auto memory; what is only about one project, in that project's memory instead (the folder of its index below).
- Before you hand out work in a project, read that project's memory index, then the files in it that matter for the task.${memories.map((m) => `\n  ${m.project}: ${m.index}`).join("")}
- A sub-agent's report is only for checking its work, never for any memory: Claude sub-agents keep their project's memory themselves.
- Change CLAUDE.md only when the person asks.
`;

/** How a Hermes bot works (its AGENTS.md says who it is; this is appended there, rewritten at each start). */
export const RULES_HERMES = (dir, profile = "default") => { const hz = profile && profile !== "default" ? `hermes -p ${profile} -z` : "hermes -z"; return `# How you work (from the herdr-claude-bot mod, Hermes bot, rewritten at each start)

You are a long-running Hermes bot in Herdr. This folder is yours: AGENTS.md says who you are and your projects.

- You plan, hand out work and check it. Answer small questions yourself; give code changes to a sub-agent in the project's folder.
- Only work in the folders listed under Projects in AGENTS.md. Ask before touching any other.
- Start a sub-agent, then end your turn. A note wakes you when it finishes:
  Claude: hc run --bg --keep --name <name> --cwd "<project>" -- claude "<task>"
  Codex: hc run --bg --keep --name <name> --cwd "<project>" -- codex "<task>"
  Hermes: hc run --bg --keep --parent "$(cat ${dir}/.claude/self)" --name <name> --cwd "<project>" -- ${hz} "<task>" (prompt with -z; --parent wakes you when it ends: Hermes tool shells have no HC_TERMINAL_ID, .claude/self is your terminal)
  More work in that project goes to the same one: hc send <name> "<task>". Start another only to work in parallel or on something unrelated.
- A task says what to do, how to check it, and "end with: what changed, how you checked it, what you learned".
- Other machines: hc machine ls lists the machines this computer's hc reaches. A project on one of
  them is listed under Projects as <machine>:<path> (that path is on that machine); run work there with
  --on: hc run --on <machine> --bg --keep --parent "$(cat ${dir}/.claude/self)" --name <name> --cwd "<path there>" -- ${hz} "<task>" (or claude/codex),
  hc send <name> "<task>"; read or run commands there with hc exec --on <machine> "<command>".
- Two sub-agents changing one repository at once each get their own git worktree.
- When one finishes, look at the diff and test results yourself before calling it done.
- Don't write a project's CLAUDE.md or AGENTS.md unless the person asks.

## Work items
Each piece of work you hand out has a file in ${dir}/work/; more work on the same thing goes back into it. What you do yourself needs none. Change the files only with these commands, in Bash; a text given as - comes from stdin (<<'EOF'):
  sh ${dir}/.claude/work new "<title>" --project <folder> --worker <sub-agent> --task -
  sh ${dir}/.claude/work set <id> <status> [--for <what it waits for>] [--ask <what the person decides>] [--result <text>] [--worker <sub-agent>]
  sh ${dir}/.claude/work list
Status is working, needs_you (anything the person has to decide or answer: --ask), waiting (on anything else: --for), done (finished, for the person to check: its Result says what changed and how it was checked; more on it later sets it back to working) or canceled. Set it when it changes, and add to the Result each time one of its sub-agents finishes.

## Memory
- The work you hand out and its status live only in work/. Everything else you keep goes in your Hermes memory (MEMORY.md and USER.md of this Hermes profile), shared with the person's other Hermes sessions.
- A sub-agent's report is only for checking its work, never for memory: the sub-agent keeps its own.
- Change AGENTS.md only when the person asks.
`; };

/** The line where a Hermes bot's AGENTS.md says its persona ends and the rules (rewritten at each start) begin. */
export const RULES_MARK = "<!-- herdr-claude-bot:rules (rewritten at each start) -->";
/** A Hermes bot's AGENTS.md: the persona part the person edits, then the mark and the rules. */
export function withRules(doc, rules) {
  const t = (doc ?? "").replace(/\r\n/g, "\n");
  const i = t.indexOf(RULES_MARK);
  const persona = (i >= 0 ? t.slice(0, i) : t).replace(/\s+$/, "");
  return `${persona}\n\n${RULES_MARK}\n${rules}`;
}
/** The persona part of a Hermes bot's AGENTS.md (what its starter wrote and the person edits), without the rules. */
export function personaOf(doc) {
  const t = (doc ?? "").replace(/\r\n/g, "\n");
  const i = t.indexOf(RULES_MARK);
  return (i >= 0 ? t.slice(0, i) : t).replace(/\s+$/, "");
}
/** A new bot's CLAUDE.md: who it is. The person and the bot change it later. */
export function starterClaude({ name, purpose, projects, limit }) {
  const line = (p) => { const o = typeof p === "string" ? { path: p, machine: null } : p; return `- ${o.machine ? `${o.machine}:` : ""}${o.path}`; };
  return `# ${name}\n\n${purpose.trim() || "Plans work, hands it to sub-agents and checks it."}\n\n## Projects\n\n${projects.length ? projects.map(line).join("\n") : "- (none yet)"}\n\n## Limits\n\n- At most ${limit} sub-agents at once.\n`;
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
  return {
    file, id: head.id || base(file).replace(/\D.*$/, "") || "?", title: head.title,
    status: STATUSES.includes(head.status) ? head.status : "working",
    project: head.project ?? "", done_means: head.done_means ?? "", waiting_for: head.waiting_for ?? "", accepted: head.accepted ?? "",
    workers: (head.workers ?? "").replace(/^\[|\]$/g, "").split(",").map((w) => w.trim().replace(/^["']|["']$/g, "")).filter(Boolean),
    question: section("Question"),
    result: section("Result"),
  };
}

/** Which item each sub-agent works for now: a bot hands one sub-agent the next piece of work in the
 *  same project, so it is named in several items, and only the one changed last is its current one
 *  (the bot writes there when it hands the work out). Same time: the higher number. Map(name -> file). */
export function owners(items) {
  const out = new Map(), best = new Map();
  for (const i of items) {
    const key = [i.at ?? 0, Number(i.id) || 0];
    for (const w of i.workers) {
      const b = best.get(w);
      if (!b || key[0] > b[0] || (key[0] === b[0] && key[1] > b[1])) { best.set(w, key); out.set(w, i.file); }
    }
  }
  return out;
}

/** What is really going on, what runs first and the file's word after it: a sub-agent of the item
 *  that asks for an approval or works says more than a word the bot may not have changed yet.
 *  `live`: name or address -> status of running terminals; `botWorking`: the bot is in a turn;
 *  `mine(w)`: the item is sub-agent w's current one (owners). Canceled is the person's word and stays.
 *  Done is "tocheck" until the person accepts it (`checked`: isAccepted), then "done"; done without
 *  a Result and not accepted, "unchecked". */
export function stateOf(item, live, botWorking, mine = () => true) {
  if (item.status === "canceled") return "canceled";
  const running = item.workers.filter(mine).map((w) => live.get(w)).filter(Boolean);
  if (running.includes("blocked") || running.includes("error")) return "needs_you";
  if (running.includes("working")) return "working";
  if (item.status === "needs_you") return "needs_you";
  if (item.status === "done") return item.checked ? "done" : item.result ? "tocheck" : "unchecked";
  if (item.status === "waiting") return item.waiting_for ? "waiting" : "stalled";
  return botWorking ? "working" : "stalled";
}

/** The sub-agent of an item that waits for an approval (its current item), or null: then a
 *  needs_you item waits for a decision. */
export const approver = (item, live, mine = () => true) =>
  item.workers.find((w) => mine(w) && (live.get(w) === "blocked" || live.get(w) === "error")) ?? null;

/** What a bot asks the person to decide: its Question, else the last paragraph of its Result (where
 *  a bot that skipped the Question says what it waits for), else "". */
export function askText(item) {
  if (item.question?.trim()) return item.question.trim();
  // TRANSITION(0.2): a bot on the rules from before the work command may set needs_you without a Question (037); the work command refuses that, 0.2 起移除
  const paras = (item.result ?? "").replace(/\r\n/g, "\n").trim().split(/\n\s*\n/);
  const last = paras[paras.length - 1] ?? "";
  // One paragraph of several lines (a log): its last line.
  return (paras.length > 1 ? last : last.split("\n").filter((l) => l.trim()).pop() ?? "").trim();
}

/** What a click on a work item's card or row does: show its one running sub-agent, when what the
 *  card is about is that agent at work or asking for approval ({ peek: name }); else open the card
 *  in place ({ open: true }). `live`: the item's own sub-agents that run now. */
export function clickOf(item, live) {
  const agentsCard = item.state === "working" || (item.state === "needs_you" && item.ask === "approve");
  return agentsCard && live.length === 1 ? { peek: live[0] } : { open: true };
}

/** What a Claude Code permission prompt on a screen asks, as "Bash command: <its description>" or
 *  "Create file: notes.md": the title and the line under it, between the rule over the prompt and
 *  its "Do you want to …?". Null when the screen holds no such prompt (another agent's, say). */
export function approvalOf(screen) {
  const lines = String(screen ?? "").replace(/\r/g, "").split("\n").map((l) => l.replace(/^\s*│|│\s*$/g, "").trim());
  let q = -1;
  for (let n = lines.length - 1; n >= 0 && q < 0; n--) if (/^Do you want to .+\?$/.test(lines[n])) q = n;
  if (q < 0) return null;
  let rule = -1;
  for (let n = q - 1; n >= Math.max(0, q - 40) && rule < 0; n--) if (/^[╭─╮]{10,}$/.test(lines[n])) rule = n;
  if (rule < 0) return null;
  const said = lines.slice(rule + 1, q).filter(Boolean), [title, what] = said;
  if (!title || title.length > 40 || /^╌/.test(title)) return null;
  return what && !/^╌/.test(what) ? `${title}: ${what}` : title;
}
const ORDER = { needs_you: 0, tocheck: 1, stalled: 2, unchecked: 3, working: 4, waiting: 5, done: 6, canceled: 7 };
export const sortWork = (items) => [...items].sort((a, b) => ORDER[a.state] - ORDER[b.state] || Number(b.id) - Number(a.id));

/** What the lists say under a bot's name: Needs you first, then the work done for the person to
 *  check ("2 to check"), then what runs, then why nothing does. `check`: its To check items;
 *  `working`: its sub-agents at work; `busy`: it or a chat in a turn. */
export function botNote({ starting = false, needs = 0, check = 0, working = 0, busy = false, off = false, done = false, stalled = 0 }) {
  if (starting) return "Starting…";
  if (needs) return needs === 1 ? "Needs you" : `Needs you · ${needs}`;
  if (check) return `${check} to check`;
  if (working) return `Working · ${working} sub-agent${working > 1 ? "s" : ""}`;
  if (busy) return "Working";
  if (off) return "Not running";
  if (done) return "Done";
  return stalled ? `${stalled} stalled` : "Idle";
}
/** The dot on a bot's face: "blocked" while it needs the person, "working" while it or a sub-agent
 *  works, "online" while it runs free for more; none while it is being started or isn't running
 *  (its words say so). */
export function faceDot({ starting = false, needs = 0, working = 0, status = "off" }) {
  if (starting) return null;
  if (needs) return "blocked";
  if (working || status === "working") return "working";
  return status === "off" ? null : "online";
}

// ---- To check: a done item waits for the person to accept it (its card's ✓) -------------------
/** Whether the person accepted a done item: its `accepted` time, which the ✓ writes in its header
 *  (and the work command takes out when the bot opens it again). `since`: when this bot's To check
 *  began (.claude/accepted-before, written once). */
export function isAccepted(item, since) {
  if (item.accepted) return true;
  // TRANSITION(0.2): a done item from before To check (its file older than `since`) counts as accepted, so updating doesn't fill To check with every old item; 0.2 起移除
  return since > 0 && item.at > 0 && item.at < since;
}
/** The ✓s and Undos written lately (`marks`: Map(file -> { accepted, at: when the write ended, or
 *  began while `writing` })) laid over items just read (`began`: when that read began). A read begun
 *  before a write ended may bring the file as it was: the mark stands in for it. One that shows the mark settles it; one begun after
 *  the write that still differs means the file changed since: the file wins. Marks last `ttl`.
 *  { items, settled: the files whose marks are done with }. */
export function overlayMarks(items, marks, began, now, ttl = 120000) {
  const settled = [];
  const out = items.map((i) => {
    const m = marks.get(i.file);
    if (!m) return i;
    if (now - m.at > ttl || (i.accepted ?? "") === m.accepted || (!m.writing && began >= m.at)) { settled.push(i.file); return i; }
    return { ...i, accepted: m.accepted, checked: Boolean(m.accepted), at: Math.max(i.at ?? 0, m.at) };
  });
  for (const [file, m] of marks) if (!settled.includes(file) && now - m.at > ttl) settled.push(file);
  return { items: out, settled };
}
/** A work file's text with its header's `accepted:` line set to `value` (a local "2026-12-08T10:31"),
 *  or taken out (`value` empty): everything else as it was, line ends included. */
export function setAccepted(text, value) {
  const crlf = /\r\n/.test(text), lines = text.replace(/\r\n/g, "\n").split("\n");
  if (lines[0] !== "---") return text;
  const end = lines.indexOf("---", 1);
  if (end < 0) return text;
  const head = lines.slice(1, end).filter((l) => !/^\s*accepted\s*:/.test(l));
  if (value) head.push(`accepted: ${value}`);
  const out = ["---", ...head, ...lines.slice(end)].join("\n");
  return crlf ? out.replace(/\n/g, "\r\n") : out;
}
/** The time the ✓ writes: local, to the minute. */
export function acceptStamp(at) {
  const t = new Date(at), p = (n) => String(n).padStart(2, "0");
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}T${p(t.getHours())}:${p(t.getMinutes())}`;
}

/** Finished work items (done and accepted, or canceled) no one changed for 30 days: their files
 *  move to work/archive/, which nothing reads. `times`: file name -> last changed (ms). The item with
 *  the highest number stays, so a bot looking at work/ for the next number never starts over. */
export const ARCHIVE_AFTER = 30 * 24 * 3600 * 1000;
export function archivable(items, times, now) {
  const num = (i) => Number(/^(\d+)/.exec(base(i.file))?.[1] ?? -1);
  const top = Math.max(-1, ...items.map(num));
  return items.filter((i) => ((i.status === "done" && i.checked) || i.status === "canceled") && num(i) !== top
    && times.has(base(i.file)) && now - times.get(base(i.file)) > ARCHIVE_AFTER).map((i) => i.file);
}

/** What a bot is told when a conversation starts, is cleared or compacted (its SessionStart hook
 *  prints this, .claude/open-work.txt): its open work items, by file. Only text for people: a hook
 *  from before chats prints it as it is. */
// TRANSITION(0.2): whose each item is goes in open-work-owners.txt, not on these lines, because a bot not restarted since before 0.1.4 still has the hook that `cat`s this file; from 0.2 every bot has openWorkHook, 0.2 起移除 (the separate file may stay; this constraint goes)
const openOf = (items) => items.filter((i) => i.status === "working" || i.status === "needs_you" || i.status === "waiting")
  .sort((a, b) => base(a.file).localeCompare(base(b.file)));
export function openWorkText(items) {
  const open = openOf(items);
  if (!open.length) return "No open work items in work/.\n";
  return `Open work items in work/ (read an item's file before you go on with it):\n${open.map((i) => `- ${base(i.file)}: ${i.title} (${i.status})`).join("\n")}\n`;
}
/** Whose each open item is, beside it (.claude/open-work-owners.txt): "<file>\t<term>\t<session>"
 *  lines for those `ownerOf(item)` knows ({ term, session } of the conversation its sub-agents were
 *  started from; null: everyone's). The hook (`openWorkHook`) marks the others' in each conversation. */
export function openWorkOwners(items, ownerOf) {
  return openOf(items).map((i) => [i, ownerOf(i)]).filter(([, o]) => o).map(([i, o]) => `${base(i.file)}\t${o.term || "-"}\t${o.session || "-"}\n`).join("");
}

// ---- Chats: more conversations in one bot's folder ---------------------------------------------
// The bot's own conversation is the one its terminal (named after its handle) holds; any other
// Claude started in its folder (its "…" menu's New chat, a tab's +) is one of its chats. Its
// SessionStart hook writes which session each terminal holds (`sessionHook`, .claude/sessions.txt);
// the mod keeps the chats and which chat started each sub-agent in .claude/chats.json.

const SESSION_OF = `sed -n 's/.*"session_id" *: *"\\([^"]*\\)".*/\\1/p' | head -n 1`;
/** The hook that writes down the session a terminal holds, at every start, clear, compaction and
 *  resume (a clear starts another session): "<terminal>\t<session>" lines. It prints nothing (what
 *  a SessionStart hook prints goes to Claude). sh: Claude Code runs hooks in Git Bash on Windows. */
export const sessionHook = (dir) => `[ -n "$HC_TERMINAL_ID" ] && s=$(${SESSION_OF}) && [ -n "$s" ] && printf '%s\\t%s\\n' "$HC_TERMINAL_ID" "$s" >> "${dir}/.claude/sessions.txt"; true`;
/** The hook that tells a conversation the open work (openWorkText): a line another conversation's
 *  sub-agents work on (openWorkOwners: its terminal and session aren't this one's) ends
 *  " — another chat's". Without the owners' file, the list as it is. */
export const openWorkHook = (dir) => `s=$(${SESSION_OF}); o=$(tr '\\n' '|' 2>/dev/null < "${dir}/.claude/open-work-owners.txt"); awk -v t="$HC_TERMINAL_ID" -v s="$s" -v o="$o" 'BEGIN { n = split(o, l, "|"); for (i = 1; i <= n; i++) { if (split(l[i], p, "\\t") >= 3 && p[1] != "" && p[2] != t && p[3] != s) theirs[p[1]] = 1 } } { f = $0; sub(/^- /, "", f); sub(/:.*/, "", f); if (f in theirs) print $0 " — another chat\\047s"; else print }' "${dir}/.claude/open-work.txt"`;

/** What the session hook wrote: Map(terminal, as its machine writes it -> the session it holds now). */
export function parseSessions(text) {
  const out = new Map();
  for (const line of (text ?? "").split(/\r?\n/)) {
    const [term, session] = line.split("\t").map((s) => (s ?? "").trim());
    if (term && /^[0-9a-f][0-9a-f-]{7,}$/i.test(session)) out.set(term, session);
  }
  return out;
}

/** A bot's .claude/chats.json: { chats: [{ id, session, term, title, name, num, open, at }], workers: { sub-agent: chat id or "main" } }. */
export function parseChats(text) {
  let j = null;
  try { j = JSON.parse(text ?? "null"); } catch {}
  // Written by the mod alone, but a file can be cut short or edited by hand: only what has the right
  // kind is kept (a chat's name is drawn; a wrong kind there would break the panel).
  const str = (v) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
  const chats = (Array.isArray(j?.chats) ? j.chats : []).filter((c) => c && typeof c === "object" && str(c.id))
    .map(({ gone, ...c }) => ({ ...c, id: str(c.id), session: str(c.session) || null, term: str(c.term), title: str(c.title), name: str(c.name), num: Number.isInteger(c.num) && c.num > 0 ? c.num : 0, open: c.open === true, at: Number.isFinite(c.at) ? c.at : 0, ...(Number.isFinite(gone) ? { gone } : {}) }));
  const workers = {};
  if (j?.workers && typeof j.workers === "object" && !Array.isArray(j.workers)) for (const [w, c] of Object.entries(j.workers)) if (typeof c === "string" && c) workers[w] = c;
  return { chats, workers };
}

/** A conversation's name from its terminal's title (Claude sets it to the conversation's, /rename's
 *  or its own): without the spinner before it; "" while Claude has none. */
export const chatTitle = (raw) => { const t = (raw ?? "").replace(/^[^\p{L}\p{N}]+/u, "").trim(); return !t || /^claude( code)?$/i.test(t) ? "" : t; };
/** What a chat is called, in the lists as in its tab: the person's name for it (its tab named), else
 *  Claude's title (its own for the conversation, which its tab shows; never replaced), else, while
 *  Claude has none, its number's: the bot's name, "<bot> 2", "<bot> 3"… (`num`, its own from when it
 *  was first seen: it goes with it). */
export const chatLabel = (c, bot) => c.name || c.title || (c.num > 1 ? `${bot} ${c.num}` : bot);
/** The first number no chat has. */
export const freeNum = (chats) => { const used = new Set(chats.map((c) => c.num)); let n = 1; while (used.has(n)) n++; return n; };

/** At most one chat for each conversation (session), whatever wrote them and in whatever order: the
 *  one in a tab now (`live`, ids), else an open one, else the closed one closed last; the names go
 *  with the conversation (the one kept takes the person's name and Claude's title from the others
 *  when it has none: it is changed in place). One with no session yet stays as it is. Order kept. */
export function oneEach(chats, live = new Set()) {
  const rank = (c) => (live.has(c.id) ? 3 : c.open ? 2 : 1);
  const best = new Map();
  for (const c of chats) {
    if (!c.session) continue;
    const b = best.get(c.session);
    if (!b || rank(c) > rank(b) || (rank(c) === rank(b) && !c.open && c.at > b.at)) best.set(c.session, c);
  }
  const named = (s, key) => chats.filter((c) => c.session === s && c[key]).sort((x, y) => y.at - x.at)[0]?.[key] ?? "";
  // In place: the callers pass their own copies, and syncChats goes on with the same records.
  for (const c of best.values()) { c.name ||= named(c.session, "name"); c.title ||= named(c.session, "title"); c.num ||= chats.find((x) => x.session === c.session && x.num)?.num ?? 0; }
  return chats.filter((c) => !c.session || best.get(c.session) === c);
}

/** A bot's chats brought up to date with what runs. A bot is a Herdr space, each chat one of its
 *  tabs. Its main is its own conversation, `main` (bot.json `session`), wherever its tab is: tab
 *  order is only the order they show in. `live`: its tabs' Claude terminals in tab order, [{ term
 *  (as its machine writes it), title (Claude's for it), name (the tab's, when someone named it),
 *  own (the terminal is the bot's own, named for it: `open` starts it by `main`), at }];
 *  `sessions`: parseSessions; `spaceThere`: its space is open. A live terminal is the chat whose
 *  session it holds, else (its session not written down yet) the bot's own one's when it is its own
 *  terminal, else the open one it was (a /clear changes the session; the main's /clear moves the
 *  main with it), else a new chat. An open chat no longer running had its tab closed while its
 *  space stays: it is closed. Its space closed, the bot stopped: its chats stay open, to come back
 *  with it in their order. `running`: the terminals still running (one is never closed, wherever
 *  its tab went); `closing`: those whose tab went a moment ago, still running as Claude ends.
 *
 *  What is kept and shown, whatever wrote chats.json before (oneEach, then one order): the main
 *  first, the open ones in their tabs' order (those not in a tab in theirs), then the closed ones,
 *  the last closed first (`keep` of them, with a session to resume, not taken off the list: `gone`,
 *  kept a minute for its Undo); one closed before its session was known is kept a minute, unlisted,
 *  for its session to be looked up (settleChats). A chat's `name` is the person's (its tab named),
 *  never Claude's `title`; `num` its number from when it was first seen (core.js chatLabel). Rows: the main while its space is there (dim once it ended), the live
 *  ones, the closing ones, the closed ones. Returns { saved: the new chats.json, live: [chat] in
 *  `live`'s order, closed: [chat] listed, rows: [chat] (the main's `main: true`), main: its
 *  session now, renames: [{ term, name }] tabs to name again (a chat resumed, or its tab's name
 *  lost) }. */
export function syncChats(saved, live, sessions, spaceThere, now, keep = 5, running = new Set(), closing = new Set(), main = null) {
  const all = saved.chats.map((c) => ({ ...c })), seen = new Set();
  // The main's record as it was: a /clear in it gives it another session, and the main goes with it.
  const was = main ? all.find((c) => c.session === main && c.open) ?? all.find((c) => c.session === main) ?? null : null;
  // A conversation's chat: its open one first (a closed copy left by another writer is no other chat).
  const ofSession = (s) => all.find((x) => x.session === s && x.open && !seen.has(x.id)) ?? all.find((x) => x.session === s && !seen.has(x.id));
  const ownFree = main && !live.some((k) => sessions.get(k.term) === main);
  const renames = [];
  const shown = live.map((k) => {
    // By the session it holds; else by its terminal (the record written as it started; one with a
    // session before a stand-in another writer left); else, its own terminal, the bot's own conversation.
    let session = sessions.get(k.term) ?? null;
    let c = (session && ofSession(session)) || (all.find((x) => x.open && x.term === k.term && x.session && !seen.has(x.id)) ?? all.find((x) => x.open && x.term === k.term && !seen.has(x.id)));
    if (!c && !session && k.own && ownFree) { session = main; c = ofSession(main); }
    if (!c) { c = { id: session ?? `t-${k.term}-${k.at || now}`, session, term: k.term, title: "", name: "", open: true, at: now }; all.push(c); }
    seen.add(c.id);
    if (session) c.session = session;
    c.term = k.term; c.open = true; delete c.gone;
    const title = chatTitle(k.title);
    if (title) c.title = title;
    if (k.name) c.name = k.name;
    return c;
  });
  // One whose tab went to another space still runs: the session its terminal holds now is its (a /clear there).
  for (const c of all) {
    const now2 = c.open && !seen.has(c.id) && running.has(c.term) ? sessions.get(c.term) : null;
    if (now2 && now2 !== c.session && !all.some((o) => o !== c && o.session === now2)) c.session = now2;
  }
  // A terminal taken for a new chat before its session was written down, then found to be another's: no chat.
  const terms = new Set(shown.map((c) => c.term));
  const standIn = (c) => c.open && !seen.has(c.id) && !c.session && terms.has(c.term);
  for (const c of all) if (c.open && !seen.has(c.id) && spaceThere && !running.has(c.term)) { c.open = false; c.at = now; }
  const chats = oneEach(all.filter((c) => !standIn(c)), seen);
  const mainNow = was?.session ?? main;
  const own = mainNow ? chats.find((c) => c.session === mainNow) ?? null : null;
  if (own) delete own.gone;
  const others = (c) => c !== own;
  const closed = chats.filter((c) => others(c) && !c.open && c.session && !c.gone).sort((a, b) => b.at - a.at).slice(0, keep);
  const undoing = chats.filter((c) => others(c) && !c.open && c.gone && now - c.gone < 60000);
  // Closed before its session was read: kept a minute, unlisted, for the session to be looked up (settleChats).
  const unread = chats.filter((c) => !c.open && !c.session && !c.gone && now - c.at < 60000);
  const away = chats.filter((c) => others(c) && c.open && !seen.has(c.id));
  const out = [...new Set([...(own ? [own] : []), ...shown, ...away, ...closed, ...undoing, ...unread])];
  // Each its number from when it is first seen (the first free), kept with it whatever happens (Make
  // main, a drag, Close, Resume): what it is called while Claude has no title for it (chatLabel).
  for (const c of out) if (!c.num) c.num = freeNum(out);
  // A tab the person named whose name was lost (resumed, started again): named again. Never one
  // they didn't name: its tab shows Claude's title, as the lists do.
  live.forEach((k, i) => { if (!k.name && shown[i].name) renames.push({ term: k.term, name: shown[i].name }); });
  const ending = new Set(chats.filter((c) => c.open && !seen.has(c.id) && spaceThere && running.has(c.term) && closing.has(c.term)));
  const listed = new Set([...shown, ...closed, ...ending, ...(own && spaceThere && (seen.has(own.id) || !own.open || ending.has(own)) ? [own] : [])]);
  const order = [...(own ? [own] : []), ...shown, ...ending, ...closed].filter((c, i, l) => l.indexOf(c) === i && listed.has(c));
  return { saved: { chats: out, workers: saved.workers }, live: shown, closed, main: mainNow, renames,
    rows: order.map((c) => ({ ...c, ...(ending.has(c) ? { open: false, closing: true } : {}), ...(c === own ? { main: true } : {}) })) };
}

/** chats.json as it should be, whatever wrote it: one shape (syncChats with nothing running). */
export const tidyChats = (saved, main, now) => syncChats(saved, [], new Map(), false, now, 5, new Set(), new Set(), main).saved;

/** What syncChats wrote, settled before it is saved: the sessions of chats closed before theirs was
 *  read (`sessions`, sessions.txt read again), then one chat for each conversation again (`live`:
 *  the ids in a tab), and the closed ones Claude kept nothing of (closed before anything was said)
 *  dropped (`kept`: the sessions Claude keeps, null when not known), but never the main's (`main`: the
 *  bot's own conversation; it starts again by that session, with the name it was given). */
export function settleChats(chats, sessions, kept, live = new Set(), main = null) {
  const filled = chats.map((c) => (!c.open && !c.session && sessions.has(c.term) ? { ...c, session: sessions.get(c.term) } : c));
  return oneEach(filled, live).filter((c) => c.open || !kept || kept.has(c.session) || (main && c.session === main));
}

/** chats.json with a chat just started in `term` (its session given, so it is known at once): a new
 *  one, or `chat` resumed (its id, the person's name for it, Claude's title and its number kept). */
export function startedChat(saved, chat, session, term, now) {
  const c = { id: chat?.id ?? session, session, term, title: chat?.title || "", name: chat?.name || "", num: chat?.num || 0, open: true, at: now };
  const chats = saved.chats.some((x) => x.id === c.id) ? saved.chats.map((x) => (x.id === c.id ? c : x)) : [...saved.chats, c];
  return { chats, workers: saved.workers };
}

/** What Resume on a chat's row does: "main" when it is the bot's own conversation (`main`: the bot
 *  starts, and its main comes back with it), "show" when its conversation runs already (`running`:
 *  the sessions running now: its tab is shown), else "start" (a tab resuming it). Never a second
 *  terminal for one conversation. */
/** The conversations running now, by what was written down as each terminal started (not by tabs: a
 *  terminal just started has none yet): the open chats whose terminal runs (`terms`). */
export const runningSessions = (chats, terms) => new Set(chats.filter((c) => c.open && c.session && terms.has(c.term)).map((c) => c.session));
export const resumeOf = (chat, main, running) => (chat.session && chat.session === main ? "main" : running.has(chat.session) ? "show" : "start");

/** Which of a bot's tabs' terminals is its main (`tabs`: [{ term, own }]): the one holding its
 *  session, else the one its main's chat is in (a /clear there, not written down yet), else its own
 *  terminal while its session isn't known; null: its main isn't running in its space. */
export function mainTermOf(tabs, sessions, main, chats) {
  if (!main) return null;
  const holds = tabs.find((t) => sessions.get(t.term) === main);
  if (holds) return holds.term;
  const rec = chats.find((c) => c.session === main && c.open);
  if (rec && tabs.some((t) => t.term === rec.term)) return rec.term;
  // Its own terminal by name only when nothing says it is another's (a chat made main leaves the bot's
  // terminal to the conversation that was the main).
  return tabs.find((t) => t.own && !sessions.has(t.term) && !chats.some((c) => c.open && c.term === t.term && c.session !== main))?.term ?? null;
}

/** Takes a closed chat off the list (`gone`: now) or puts it back (null). `chat` "*": every closed one. */
export function forgetChat(saved, chat, now, back = false) {
  const hit = (c) => !c.open && (chat === "*" ? !c.gone : c.id === chat);
  const put = (c) => { if (!back) return { ...c, gone: now }; const { gone, ...rest } = c; return rest; };
  return { chats: saved.chats.map((c) => (hit(c) ? put(c) : c)), workers: saved.workers };
}

/** How the bot's own conversation starts: by its session, resumed when Claude has it and the
 *  session hook wrote it down (bot.json `tracked`), else a new one by that id (never the folder's
 *  latest: that may be one of its chats); a bot from before that goes on with its folder's latest;
 *  with nothing kept, a new one by that id. `kept`: the session ids
 *  Claude keeps for the folder. */
/** --name for the bot's own conversation as it starts: what it is called (chatLabel; the bot's name
 *  for a new bot) while Claude has no title of its own for it, never over one (a chat made main keeps its own). */
export const mainName = (chat, bot) => (chat?.title ? [] : ["--name", chatLabel(chat ?? {}, bot)]);
export function mainStart({ session, tracked, kept }) {
  if (!kept.size) return ["--session-id", session];
  if (tracked) return kept.has(session) ? ["--resume", session] : ["--session-id", session];
  // TRANSITION(0.2): a bot whose session the hook never wrote down (started before 0.1.4's chats) goes on with its folder's latest conversation; 0.2 起移除
  return ["--continue"];
}
/** The chats that come back when a bot starts, after its main (`main`: its session): open when it
 *  stopped, in their order, with a session Claude still keeps, and not running already (`running`: their terminals). */
export const chatsBack = (chats, kept, running, main = null) => chats.filter((c) => c.open && c.session && c.session !== main && kept.has(c.session) && !running.has(c.term));

/** Which conversation each of a bot's sub-agents was started from (its parent terminal), kept after
 *  it ends: `subs` [{ name, term, parent }] running now; `chatOf(term)`: the chat id of a terminal,
 *  "main" for the bot's own, else null. Only names its work items use are kept. */
export function ownWorkers(workers, subs, chatOf, named) {
  const out = {};
  for (const [w, c] of Object.entries(workers ?? {})) if (named.has(w)) out[w] = c;
  for (const k of subs) {
    const c = chatOf(k.parent);
    if (c) for (const n of [k.name, k.term]) if (n && named.has(n)) out[n] = c;
  }
  return out;
}
/** The conversation a work item belongs to: that of the first of its sub-agents whose is known
 *  ("main" or a chat id); null: not known, it is everyone's. */
export const chatOfItem = (item, workers) => item.workers.map((w) => workers?.[w]).find(Boolean) ?? null;

/** Which conversation made each work item, as the work command and its write hook keep it
 *  (.claude/work-made.txt, "<file>\t<terminal>\t<session>\t<time>" lines, the first for a file
 *  counts): Map(file -> { term, session }). */
export function parseMade(text) {
  const out = new Map();
  for (const line of (text ?? "").split(/\r?\n/)) {
    const [file, term, session] = line.split("\t").map((s) => (s ?? "").trim().replace(/^-$/, ""));
    if (file && (term || session) && !out.has(file)) out.set(file, { term, session });
  }
  return out;
}
/** The conversation that made an item (parseMade's): "main" (the bot's own), a chat id, or null
 *  when it is none of them now. By its session, else by the session its terminal holds now (a /clear
 *  starts another), else by the terminal. `mainSession`, `mainTerm`: the bot's own conversation's;
 *  `chats`: chats.json's; `sessions`: parseSessions. */
export function chatOfMade(made, { mainSession, mainTerm, chats, sessions }) {
  if (!made) return null;
  for (const s of [made.session, made.term ? sessions.get(made.term) : null]) {
    if (!s) continue;
    if (s === mainSession) return "main";
    const c = chats.find((x) => x.session === s);
    if (c) return c.id;
  }
  if (made.term && made.term === mainTerm) return "main";
  return chats.find((x) => x.open && x.term === made.term)?.id ?? null;
}
/** The hook that writes down which conversation made a work item it writes by hand (Write, Edit):
 *  the work command's, which prints nothing and never fails the tool. */
export const workHook = (dir) => `sh "${dir}/.claude/work" _wrote 2>/dev/null; true`;

/** Work items that share a number: [[file, file, …]] (a bot in two conversations may take the same next one). */
export function sameNumbers(items) {
  const by = new Map();
  for (const i of items) { const n = String(Number(i.id)) === "NaN" ? String(i.id) : String(Number(i.id)); by.set(n, [...(by.get(n) ?? []), i.file]); }
  return [...by.values()].filter((fs) => fs.length > 1).map((fs) => fs.map(base).sort());
}

/** Whether a change the bots' folder watch saw can change what the lists show: not pictures and
 *  other binary files, not the bots' .claude/ (this mod and Claude write there) but for the session
 *  hooks' sessions.txt and work-made.txt, and not what is under a work/ folder's own folders (reports, archive/). */
export function worthReading(path, root) {
  const p = slashes(path), r = slashes(root);
  if (/\.(png|jpe?g|gif|webp|bmp|ico|svg|pdf|zip|gz|mp4|webm|mov)$/i.test(p)) return false;
  if (!p.toLowerCase().startsWith(r.toLowerCase() + "/")) return true;
  const rest = p.slice(r.length + 1).split("/");
  if (rest[0] !== "bots" || rest.length < 3) return true;
  if (rest[2] === ".claude") return rest.length === 4 && (rest[3] === "sessions.txt" || rest[3] === "work-made.txt");
  return !(rest[2] === "work" && rest.length > 4);
}

/** What one tick of the bots' engine does (bots.js `tick`). `publish`: the list other mods show, from
 *  what was read and what runs now, at every tick once anything was read, whatever a read does (one
 *  that failed or never ended held that list as it was); but not for STALE_HOLD after another copy
 *  changed the files (`stale`) until this one read them again: what it holds is older than what that
 *  copy published (a chat taken off the list would come back). `load`: read the files again on a change,
 *  when another copy asked (`stale`), else now and then. A read is awaited in the copy that started it,
 *  and a copy that closes (a layout or mod reloaded, a panel gone) drops what it awaits while the
 *  module and its "reading" stay: so a read whose copy stopped ticking for WATCH_LOST (`reader`: when it
 *  last ticked, Infinity when it is this copy), or that has run for STUCK_READ, no longer holds the
 *  next. `watch`: watch the folder from this
 *  copy when no copy does, or when the one that does stopped ticking (closed without saying so).
 *  `watcher`: null, Infinity when it is this copy, else when it last ticked. */
export const STUCK_READ = 60000, WATCH_LOST = 5000, STALE_HOLD = 15000;

/** Work under way by key (a read of a repo, a bot being started, a machine being reached) that
 *  counts as over after `ms`: a call awaited by a copy that closed (a reload, a panel gone) never
 *  ends, and its mark must not hold the next one off for good. `done` only takes the mark it made. */
export function inFlight(ms) {
  const marks = new Map(); // key -> when it began
  const has = (key, now = Date.now()) => marks.has(key) && now - marks.get(key) < ms;
  return {
    has,
    /** Marks `key` begun and returns its mark; null when it is under way already. */
    begin(key, now = Date.now()) { if (has(key, now)) return null; marks.set(key, now); return now; },
    done(key, mark) { if (marks.get(key) === mark) marks.delete(key); },
  };
}
/** Whether a read of one machine's bots, begun at `began`, goes over the list: not when the list
 *  holds a read of it begun later (`took`). Not only the latest read: one begun later by a copy that
 *  closed never ends, and would hold the list (and a dialog waiting for it) empty for good. */
export const takesRead = (took, began) => began >= (took ?? 0);

/** `remote`: another machine is connected; a watch sees only this computer's folder, so its bots are
 *  read every 30 s whatever watches here. */
export function tickPlan({ now, force = false, dirty = false, stale = 0, loadedAt = 0, readingSince = 0, reader = Infinity, bots = 0, watcher = null, remote = false }) {
  const reading = readingSince > 0 && now - readingSince < STUCK_READ && !(now - reader > WATCH_LOST);
  const due = dirty || force || stale > loadedAt || now - loadedAt > (watcher !== null && !remote ? 300000 : 30000);
  const behind = stale > loadedAt && now - stale < STALE_HOLD;
  return { publish: loadedAt > 0 && !behind, load: due && !reading, watch: bots > 0 && (watcher === null || now - watcher > WATCH_LOST) };
}

/** The bot's sub-agents no item names, open or not (one kept for later work stays its item's). */
export const untracked = (subs, items) => {
  const named = new Set(items.flatMap((i) => i.workers));
  return subs.filter((s) => !named.has(s.name) && !named.has(s.address));
};

// ---- When files last changed (bots.js fileTimes) ---------------------------------------------
/** The call that lists when the files in `dirs` last changed: a "D\t<folder>" line for each, then
 *  "<ms>\t<name>" lines (parseTimes). On Windows, Git Bash's sh when there is one (`sh`: its path):
 *  GNU stat, .md files, a tenth of a second; else PowerShell, every file, seconds to start.
 *  Elsewhere sh's stat (GNU or BSD), .md files. */
export function timesCall(dirs, windows, sh = null) {
  if (windows && sh) return [sh, ["-c", `for d in "$@"; do printf 'D\\t%s\\n' "$d"; (cd "$d" && stat -c '%.3Y	%n' -- *.md | sed 's/^\\([0-9]*\\)\\.\\([0-9]*\\)/\\1\\2/') 2>/dev/null; done`, "sh", ...dirs]];
  if (windows) return ["powershell", ["-NoProfile", "-NonInteractive", "-Command", `${PS_UTF8}foreach($d in @(${dirs.map((d) => "'" + d.replace(/\//g, "\\").replace(/'/g, "''") + "'").join(",")})){"D\`t$d";Get-ChildItem -LiteralPath $d -File -ErrorAction SilentlyContinue|%{"$([long](($_.LastWriteTimeUtc-[datetime]'1970-01-01').TotalMilliseconds))\`t$($_.Name)"}}`]];
  return ["sh", ["-c", `for d in "$@"; do printf 'D\\t%s\\n' "$d"; (cd "$d" || exit; if stat -c %Y . >/dev/null; then stat -c "%Y000\t%n" -- *.md; else stat -f "%m000\t%N" -- *.md; fi) 2>/dev/null; done`, "sh", ...dirs]];
}
/** What timesCall printed: Map(folder, in lower case with / -> Map(name -> ms)). */
export function parseTimes(stdout) {
  const out = new Map();
  let cur = null;
  for (const line of (stdout ?? "").split(/\r?\n/)) {
    const tab = line.indexOf("\t");
    if (tab < 0) continue;
    const head = line.slice(0, tab), rest = line.slice(tab + 1);
    if (head === "D") { cur = new Map(); out.set(rest.replace(/\\/g, "/").toLowerCase(), cur); }
    else if (cur && /^\d+$/.test(head)) cur.set(rest, Number(head));
  }
  return out;
}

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
 *  "B\t<bot>" for each bot's folder, "W\t<bot>\t<file>\t<ms>" for each file in its work/ (when it last changed), "T\t<name>" for
 *  each removed bot, and "C\t<bot>\t<file>" before the text of its bot.json, CLAUDE.md,
 *  .claude/open-work.txt, .claude/open-work-owners.txt, .claude/chats.json, .claude/sessions.txt, .claude/work-made.txt, .claude/accepted-before and work/*.md (and "C\ttrash/<name>\tbot.json" for a removed one's). */
export function scanCall(root, windows) {
  if (windows) return ["powershell", ["-NoProfile", "-NonInteractive", "-Command", `${PS_UTF8}$s=[char]30;$r=${psQuote(native(root, true))};`
    + `function C($b,$f,$p){if(Test-Path -LiteralPath $p -PathType Leaf){"$($s)C\`t$b\`t$f";Get-Content -LiteralPath $p -Encoding UTF8 -EA 0|%{$_ -replace "[\`0$s]",''}}};`
    + `Get-ChildItem -LiteralPath "$r\\bots" -Directory -Force -EA 0|%{$b=$_.Name;$d=$_.FullName;"$($s)B\`t$b";C $b 'bot.json' (Join-Path $d 'bot.json');C $b 'CLAUDE.md' (Join-Path $d 'CLAUDE.md');C $b 'AGENTS.md' (Join-Path $d 'AGENTS.md');C $b '.claude/open-work.txt' (Join-Path $d '.claude\\open-work.txt');C $b '.claude/open-work-owners.txt' (Join-Path $d '.claude\\open-work-owners.txt');C $b '.claude/chats.json' (Join-Path $d '.claude\\chats.json');C $b '.claude/sessions.txt' (Join-Path $d '.claude\\sessions.txt');C $b '.claude/work-made.txt' (Join-Path $d '.claude\\work-made.txt');C $b '.claude/accepted-before' (Join-Path $d '.claude\\accepted-before');`
    + `Get-ChildItem -LiteralPath (Join-Path $d 'work') -File -Force -EA 0|%{"$($s)W\`t$b\`t$($_.Name)\`t$([long](($_.LastWriteTimeUtc-[datetime]'1970-01-01').TotalMilliseconds))";if($_.Name -like '*.md'){C $b "work/$($_.Name)" $_.FullName}}};`
    + `Get-ChildItem -LiteralPath "$r\\trash" -Directory -Force -EA 0|%{"$($s)T\`t$($_.Name)";C ('trash/'+$_.Name) 'bot.json' (Join-Path $_.FullName 'bot.json')};exit 0`]];
  return ["sh", ["-c", `r="$1"; c() { [ -f "$3" ] && { printf '\\036C\\t%s\\t%s\\n' "$1" "$2"; tr -d '\\000\\036' < "$3"; printf '\\n'; }; }; `
    + `for b in "$r"/bots/*/; do [ -d "$b" ] || continue; n=$(basename "$b"); printf '\\036B\\t%s\\n' "$n"; c "$n" bot.json "\${b}bot.json"; c "$n" CLAUDE.md "\${b}CLAUDE.md"; c "$n" AGENTS.md "\${b}AGENTS.md"; c "$n" .claude/open-work.txt "\${b}.claude/open-work.txt"; c "$n" .claude/open-work-owners.txt "\${b}.claude/open-work-owners.txt";c "$n" .claude/chats.json "\${b}.claude/chats.json"; c "$n" .claude/sessions.txt "\${b}.claude/sessions.txt"; c "$n" .claude/work-made.txt "\${b}.claude/work-made.txt"; c "$n" .claude/accepted-before "\${b}.claude/accepted-before"; `
    + `for f in "$b"work/*; do [ -f "$f" ] || continue; w=$(basename "$f"); m=$(stat -c %Y "$f" 2>/dev/null || stat -f %m "$f" 2>/dev/null); printf '\\036W\\t%s\\t%s\\t%s000\\n' "$n" "$w" "$m"; case "$w" in *.md) c "$n" "work/$w" "$f";; esac; done; done; `
    + `for t in "$r"/trash/*/; do [ -d "$t" ] || continue; n=$(basename "$t"); printf '\\036T\\t%s\\n' "$n"; c "trash/$n" bot.json "\${t}bot.json"; done; true`, "sh", root]];
}
/** What scanCall printed: { bots: Map(bot -> its work/ files), times: Map("<bot>/<file>" -> ms), trash: [names], texts: Map("<bot>/<file>"
 *  or "trash/<name>/bot.json" -> its text, lines joined by \n, without the newlines at its end) }. */
export function parseScan(stdout) {
  const bots = new Map(), trash = [], texts = new Map(), times = new Map();
  let cur = null;
  const end = () => { if (cur) texts.set(cur.key, cur.lines.join("\n").replace(/\n+$/, "")); cur = null; };
  for (const line of (stdout ?? "").split(/\r?\n/)) {
    if (!line.startsWith("\x1e")) { cur?.lines.push(line); continue; }
    end();
    const [kind, a, b, c] = line.slice(1).split("\t");
    if (kind === "B" && a) { if (!bots.has(a)) bots.set(a, []); }
    else if (kind === "W" && a && b) { if (!bots.has(a)) bots.set(a, []); bots.get(a).push(b); if (/^\d+$/.test(c ?? "")) times.set(`${a}/${b}`, Number(c)); }
    else if (kind === "T" && a) trash.push(a);
    else if (kind === "C" && a && b) cur = { key: `${a}/${b}`, lines: [] };
  }
  end();
  return { bots, times, trash, texts };
}
/** Two texts the same but for line ends and the newlines at their end (what parseScan keeps of a file). */
export const sameText = (a, b) => a !== null && b !== null && (a ?? "").replace(/\r\n/g, "\n").replace(/\n+$/, "") === (b ?? "").replace(/\r\n/g, "\n").replace(/\n+$/, "");

/** The program call that lists folders on a machine: "D\t<i>" before the names in the i-th folder, nothing for one that isn't there. */
export function listCall(dirs, windows) {
  if (windows) return ["powershell", ["-NoProfile", "-NonInteractive", "-Command", `${PS_UTF8}$i=0;foreach($d in @(${dirs.map((d) => psQuote(native(d, true))).join(",")})){if(Test-Path -LiteralPath $d -PathType Container){"D\`t$i";Get-ChildItem -LiteralPath $d -Force -Name -EA 0};$i++};exit 0`]];
  return ["sh", ["-c", `i=0; for d in "$@"; do if [ -d "$d" ]; then printf 'D\\t%s\\n' "$i"; ls -1A "$d"; fi; i=$((i+1)); done; true`, "sh", ...dirs]];
}
/** The program call that reads memory folders on a machine in one go: "\x1eD\t<i>" before the i-th
 *  folder (nothing for one that isn't there), then for each .md file in it "\x1eF\t<ms>\t<sum>\t<name>"
 *  (its content's sum, by that machine's own program: MD5 in PowerShell, cksum in sh) and its first
 *  40 lines (its header is all the Memory tab needs). */
export function headsCall(dirs, windows) {
  if (windows) return ["powershell", ["-NoProfile", "-NonInteractive", "-Command", `${PS_UTF8}$s=[char]30;$i=0;foreach($d in @(${dirs.map((d) => psQuote(native(d, true))).join(",")})){if(Test-Path -LiteralPath $d -PathType Container){"$($s)D\`t$i";`
    + `Get-ChildItem -LiteralPath $d -File -Filter *.md -Force -EA 0|%{"$($s)F\`t$([long](($_.LastWriteTimeUtc-[datetime]'1970-01-01').TotalMilliseconds))\`t$((Get-FileHash -LiteralPath $_.FullName -Algorithm MD5 -EA 0).Hash)\`t$($_.Name)";Get-Content -LiteralPath $_.FullName -TotalCount 40 -Encoding UTF8 -EA 0|%{$_ -replace "[\`0$s]",''}}};$i++};exit 0`]];
  return ["sh", ["-c", `i=0; for d in "$@"; do if [ -d "$d" ]; then printf '\\036D\\t%s\\n' "$i"; for f in "$d"/*.md; do [ -f "$f" ] || continue; t=$(stat -c %Y "$f" 2>/dev/null || stat -f %m "$f"); c=$(cksum < "$f" | cut -d " " -f 1); printf '\\036F\\t%s000\\t%s\\t%s\\n' "$t" "$c" "$(basename "$f")"; head -n 40 "$f" | tr -d '\\000\\036'; printf '\\n'; done; fi; i=$((i+1)); done; true`, "sh", ...dirs]];
}
/** What headsCall printed: for each folder Map(name -> { at, sig, text }), or null when it isn't there. */
export function parseHeads(stdout, n) {
  const out = Array.from({ length: n }, () => null);
  let dir = null, file = null;
  for (const line of (stdout ?? "").split(/\r?\n/)) {
    const d = /^\x1eD\t(\d+)$/.exec(line), f = /^\x1eF\t(\d+)\t([^\t]*)\t(.+)$/.exec(line);
    if (d) { const i = Number(d[1]); dir = i < n ? (out[i] = new Map()) : null; file = null; }
    else if (f && dir) { file = { at: Number(f[1]), sig: f[2], lines: [] }; dir.set(f[3], file); }
    else if (file) file.lines.push(line);
  }
  for (const m of out) if (m) for (const [k, v] of m) m.set(k, { at: v.at, sig: v.sig, text: v.lines.join("\n") });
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

// ---- What a Result points to -------------------------------------------------------------------
// A bot writes its Result as it likes; the panel finds in it what can be opened. Each kind is only a
// candidate here: the mod makes it a link once it has seen the thing exists (bots.js `linksOf`).

// Not part of a path or an address: white space, quotes, and the CJK and full-width punctuation
// a sentence around it may use (、。「」（）：；！？…).
const CJK_STOP = "\\s<>\"'`\\u3000-\\u303f\\uff01-\\uff0f\\uff1a-\\uff20\\uff3b-\\uff40\\uff5b-\\uff65";
const STOP = `${CJK_STOP}|*?`; // a path has none of | * ?; an address may have ?
const URL_RE = new RegExp(`https?://[^${CJK_STOP}]+`, "g");
const ABS_RE = new RegExp(`(?<![\\p{L}\\p{N}_.~-])(?:[A-Za-z]:[\\\\/]|~[\\\\/]|(?<![\\p{L}\\p{N}_./\\\\:-])/(?=[\\p{L}\\p{N}._~-]))[^${STOP}]*`, "gu");
const SEG = "[\\p{L}\\p{N}_.@+-]+";
const REL_FILE_RE = new RegExp(`(?<![\\p{L}\\p{N}_./\\\\~:@+-])(?:\\.{1,2}[\\\\/])?(?:${SEG}[\\\\/])+[\\p{L}\\p{N}_@+-][\\p{L}\\p{N}_.@+-]*\\.[\\p{L}\\p{N}]{1,8}(?![\\p{L}\\p{N}_/\\\\])`, "gu");
const REL_DIR_RE = new RegExp(`(?<![\\p{L}\\p{N}_./\\\\~:@+-])(?:\\.{1,2}[\\\\/])?(?:${SEG}[\\\\/]){2,}(?![\\p{L}\\p{N}_.@+-])`, "gu");
const HASH_RE = /(?<![\p{L}\p{N}_#\/\\.-])[0-9a-f]{7,40}(?![\p{L}\p{N}_])/gu;
const PR_RE = /\b(?:PR|pull request)\s?#(\d{1,6})(?!\d)/gi;

/** Cuts what a sentence puts after a path or an address: . , ; : ! ? quotes, and a ) or ] with no
 *  opening one inside. */
function trimEnd(s) {
  for (;;) {
    const c = s[s.length - 1];
    if (!c) return s;
    if (".,;:!?'\"".includes(c)) { s = s.slice(0, -1); continue; }
    if (c === ")" && (s.match(/\(/g) ?? []).length < (s.match(/\)/g) ?? []).length) { s = s.slice(0, -1); continue; }
    if (c === "]" && (s.match(/\[/g) ?? []).length < (s.match(/\]/g) ?? []).length) { s = s.slice(0, -1); continue; }
    return s;
  }
}

/** What in a text may be opened: [{ kind: "url" | "path" | "hash" | "pr", start, end, text, value }]
 *  in order, none overlapping. `value`: the address; the path with /; the hash; the PR's number. */
export function linkCandidates(text) {
  const t = text ?? "", found = [];
  const add = (kind, re, rank, value = (s) => s) => {
    for (const m of t.matchAll(re)) {
      const s = kind === "url" || kind === "path" ? trimEnd(m[0]) : m[0];
      if (s.length < (kind === "path" ? 3 : 1)) continue;
      if (kind === "hash" && !(/\d/.test(s) && /[a-f]/.test(s))) continue;
      found.push({ kind, start: m.index, end: m.index + s.length, text: s, value: value(s, m), rank });
    }
  };
  const slash = (s) => s.replace(/\\/g, "/");
  add("url", URL_RE, 0);
  add("path", ABS_RE, 1, slash);
  add("path", REL_FILE_RE, 2, slash);
  add("path", REL_DIR_RE, 2, slash);
  add("pr", PR_RE, 3, (_s, m) => Number(m[1]));
  add("hash", HASH_RE, 4);
  // Earliest first; at the same place the longer, then the surer kind. Overlaps go.
  found.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start) || a.rank - b.rank);
  const out = [];
  for (const f of found) if (!out.length || f.start >= out[out.length - 1].end) out.push(f);
  return out.map(({ rank, ...f }) => f);
}

/** Where a path may be: as written when absolute (~ is `home`), else under each of `bases` (the
 *  bot's folder, the item's project). With /, without ./ and ../, and no / at its end. */
export function pathPlaces(path, bases, home) {
  const tidy = (p) => {
    const parts = [];
    for (const part of p.split("/")) { if (part === "..") parts.pop(); else if (part !== "." && part !== "") parts.push(part); }
    return (p.startsWith("/") ? "/" : "") + parts.join("/");
  };
  const p = path.replace(/\\/g, "/");
  if (/^[A-Za-z]:\//.test(p) || p.startsWith("/")) return [tidy(p)];
  if (p.startsWith("~/")) return home ? [tidy(`${home}/${p.slice(2)}`)] : [];
  return [...new Set(bases.filter(Boolean).map((b) => tidy(`${b.replace(/\\/g, "/")}/${p}`)))];
}

/** A text as HTML for TextView, each link's place an <a href="hcb:<n>"> (n: its index in `links`,
 *  [{ start, end }] in order), the rest escaped, lines kept. */
export function linkedHtml(text, links) {
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const lines = (s) => esc(s).replace(/\r?\n/g, "<br>");
  let out = "", at = 0;
  links.forEach((l, n) => { out += lines(text.slice(at, l.start)) + `<a href="hcb:${n}">${lines(text.slice(l.start, l.end))}</a>`; at = l.end; });
  return out + lines(text.slice(at));
}

/** The program call that says, for a project folder on a machine, its origin's address ("R\t<url>")
 *  and which of `hashes` are commits there that a remote branch has ("H\t<hash>"): only those have a
 *  page to open. Prints nothing for a folder that isn't a git repository. */
export function gitCall(project, hashes, windows) {
  if (windows) return ["powershell", ["-NoProfile", "-NonInteractive", "-Command", `${PS_UTF8}$p=${psQuote(native(project, true))};$u=git -C $p remote get-url origin 2>$null;if($LASTEXITCODE -eq 0 -and $u){"R\`t$u"};`
    + `foreach($h in @(${hashes.map(psQuote).join(",")})){git -C $p cat-file -e "$h^{commit}" 2>$null;if($LASTEXITCODE -eq 0){$r=git -C $p for-each-ref --count=1 --contains $h --format=x refs/remotes 2>$null;if($r){"H\`t$h"}}};exit 0`]];
  return ["sh", ["-c", `p="$1"; shift; u=$(git -C "$p" remote get-url origin 2>/dev/null) && [ -n "$u" ] && printf 'R\\t%s\\n' "$u"; `
    + `for h in "$@"; do git -C "$p" cat-file -e "$h^{commit}" 2>/dev/null && [ -n "$(git -C "$p" for-each-ref --count=1 --contains "$h" --format=x refs/remotes 2>/dev/null)" ] && printf 'H\\t%s\\n' "$h"; done; true`, "sh", project, ...hashes]];
}
/** What gitCall printed: { remote: url or null, hashes: Set }. */
export function parseGit(stdout) {
  let remote = null;
  const hashes = new Set();
  for (const line of (stdout ?? "").split(/\r?\n/)) {
    if (line.startsWith("R\t")) remote = line.slice(2).trim() || null;
    else if (line.startsWith("H\t")) hashes.add(line.slice(2).trim());
  }
  return { remote, hashes };
}

/** The web pages of a repository from its remote's address, when its host is one whose page
 *  addresses are known (GitHub, GitLab): { commit(hash), pr(n) }, else null. */
export function webOf(remote) {
  const r = (remote ?? "").trim();
  const m = /^(?:https?:\/\/(?:[^@/]+@)?|ssh:\/\/(?:[^@/]+@)?|[^@/\s]+@)([^/:\s]+)(?::\d+)?[:/](.+?)(?:\.git)?\/?$/.exec(r);
  if (!m) return null;
  const host = m[1].toLowerCase(), path = m[2].replace(/^\/+/, "");
  if (!/^[^/\s]+\/[^\s]+$/.test(path)) return null;
  const base = `https://${host}/${path}`;
  if (host === "github.com") return { commit: (h) => `${base}/commit/${h}`, pr: (n) => `${base}/pull/${n}` };
  if (host === "gitlab.com" || host.startsWith("gitlab.")) return { commit: (h) => `${base}/-/commit/${h}`, pr: (n) => `${base}/-/merge_requests/${n}` };
  return null;
}

/** The program call that prints the end of a bot's three newest conversations (Claude's .jsonl files
 *  in `dir`, ~/.claude/projects/<its folder>): its own and its chats', where an answer may be typed.
 *  Only the person's lines ("type":"user", no tool result): the rest (tool output, pictures read)
 *  can be megabytes, too much for the mod's script to go through in time. On Windows the last 4 MB
 *  of each file are read directly (Get-Content -Tail took 14 s on a 26 MB conversation). */
export function typedCall(dir, windows) {
  // No double quote in the PowerShell text (a command line mangles them): [char]34 makes them.
  if (windows) return ["powershell", ["-NoProfile", "-NonInteractive", "-Command", `${PS_UTF8}$q=[char]34;$u=$q+'type'+$q+':'+$q+'user'+$q;$r=$q+'tool_result'+$q;Get-ChildItem -LiteralPath ${psQuote(native(dir, true))} -Filter *.jsonl -File -EA 0|Sort-Object LastWriteTimeUtc -Descending|Select-Object -First 3|%{$s=[IO.File]::Open($_.FullName,'Open','Read','ReadWrite');try{$n=[Math]::Min($s.Length,4MB);$cut=$n -lt $s.Length;[void]$s.Seek(-$n,'End');$t=(New-Object IO.StreamReader($s,[Text.Encoding]::UTF8)).ReadToEnd()}finally{$s.Close()};$l=$t -split [char]10;if($cut){$l=$l|Select-Object -Skip 1};$l|Select-Object -Last 300}|?{$_.Contains($u) -and -not $_.Contains($r)};exit 0`]];
  return ["sh", ["-c", `ls -t "$1"/*.jsonl 2>/dev/null | head -n 3 | while IFS= read -r f; do tail -n 300 "$f"; done | grep -F '"type":"user"' | grep -vF '"tool_result"'; true`, "sh", dir]];
}
/** When the person last typed to the bot, in ms, from the end of its conversation (typedCall); 0
 *  when not there. Not what reaches it otherwise: sub-agents' notes and other messages (<hc …>),
 *  tool results, commands and what Claude adds itself all start with "<" or aren't typed text. */
export function lastTyped(stdout) {
  let at = 0;
  const all = String(stdout ?? "");
  // Line by line with indexOf (a regex split of megabytes runs out of the script's time).
  for (let i = 0; i < all.length;) {
    let j = all.indexOf("\n", i);
    if (j < 0) j = all.length;
    const line = all.slice(i, j);
    i = j + 1;
    if (!line.includes('"user"') || line.includes('"tool_result"')) continue;
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if (e?.type !== "user" || e.isMeta || e.isSidechain || e.message?.role !== "user") continue;
    const c = e.message.content;
    const text = typeof c === "string" ? c : Array.isArray(c) && !c.some((b) => b?.type === "tool_result") ? c.filter((b) => b?.type === "text").map((b) => b.text).join("\n") : "";
    const s = text.trim();
    if (!s || s.startsWith("<") || s.startsWith("[Request interrupted")) continue;
    const t = Date.parse(e.timestamp ?? "");
    if (t > at) at = t;
  }
  return at;
}

// ---- Unread dots on the panel's Tasks and Memory --------------------------------------------
/** What the Tasks tab shows that counts as news: each item's state, by file name (a changed Result alone isn't). */
export const tasksSeen = (items) => Object.fromEntries(items.map((i) => [base(i.file), i.state]));
/** Whether a tab has news since `seen` (undefined: never seen, so nothing is news). Tasks: an item
 *  not seen before or in another state; Memory (`now`: Map(file -> { sig, at })): a memory new or
 *  edited (memNews). */
export function unread(tab, seen, now) {
  if (seen === undefined || seen === null || now === undefined || now === null) return false;
  if (tab === "mem") return memNews(seen, now).size > 0;
  return Object.entries(now).some(([f, s]) => seen[f] !== s);
}
/** The rows of a tab that are news since `seen`, when the person comes to it: Tasks, the item files
 *  new or in another state; Memory, the memory files new or edited (memNews says which). */
export function newRows(tab, seen, now) {
  if (seen === undefined || seen === null || !now) return [];
  if (tab === "mem") return [...memNews(seen, now).keys()];
  return Object.entries(now).filter(([f, s]) => seen[f] !== s).map(([f]) => f);
}
/** What changes when the panel goes from `prev` to `cur` ({ id, tab, seeing }: whether the person
 *  can see that bot's tab now: the panel open on it and Herdr in front). `mark`: what counts as seen
 *  (the tab seen now, whatever changed in it, and one just left, seen up to leaving); `enter`: the
 *  tab come to (its rows that were news get their dots); `leave`: the rows' dots go. */
export function seenNow(prev, cur) {
  const same = prev?.seeing && cur?.seeing && prev.id === cur.id && prev.tab === cur.tab;
  const mark = [];
  if (cur?.seeing && cur.id) mark.push({ id: cur.id, tab: cur.tab });
  if (prev?.seeing && prev.id && !same) mark.push({ id: prev.id, tab: prev.tab });
  return { mark, enter: cur?.seeing && cur.id && !same ? { id: cur.id, tab: cur.tab } : null, leave: Boolean(prev?.seeing && !same) };
}
