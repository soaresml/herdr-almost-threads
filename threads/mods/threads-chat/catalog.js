// Chat mode: what the / menu lists. Claude Code says it itself: a short `claude -p` asked over
// stream-json for its `initialize` answers with its commands, skills, models and agents, costs no
// tokens and leaves no session behind (about 2 s, one process). Commands that only draw a screen
// in the terminal (/resume, /rewind…) aren't in that answer: they are listed here, and sending
// one switches the tab to its terminal. When the probe can't run, the skill and command folders
// are read instead. No imports. (The idea of asking `initialize`, and of marking the commands
// that open in the terminal, come from stablyai/orca, MIT; the code here is new.)

/** The helper that asks: node, run with the folder as its working folder and the answer's file. */
export const PROBE = `const{spawn,execSync}=require('child_process');const fs=require('fs');const[cwd,out]=process.argv.slice(1);
const p=spawn('claude',['-p','--input-format','stream-json','--output-format','stream-json','--verbose'],{shell:process.platform==='win32',stdio:['pipe','pipe','ignore'],cwd,windowsHide:true});
let buf='',done=false;const kill=()=>{try{if(process.platform==='win32')execSync('taskkill /pid '+p.pid+' /t /f',{stdio:'ignore'});else p.kill()}catch{}};
const bail=(c)=>{kill();process.exit(c)};setTimeout(()=>{if(!done)bail(2)},30000);
p.on('exit',()=>{if(!done)process.exit(3)});
p.stdout.on('data',(d)=>{buf+=d;let i;while((i=buf.indexOf('\\n'))>=0){const l=buf.slice(0,i);buf=buf.slice(i+1);let r;try{r=JSON.parse(l)}catch{continue}
if(r.type==='control_response'&&r.response&&r.response.request_id==='r1'){done=true;fs.writeFileSync(out,JSON.stringify(r.response.response||{}));p.stdin.end();
p.on('exit',()=>process.exit(0));setTimeout(()=>bail(0),8000)}}});
p.stdin.write(JSON.stringify({type:'control_request',request_id:'r1',request:{subtype:'initialize'}})+'\\n');`;

/** Built-in commands that open a screen in the terminal, with what they do. `bare`: only
 *  without arguments (with one, /model sonnet just sets it). */
const TERMINAL = [
  ["resume", "Pick a past conversation to continue"],
  ["rewind", "Go back to an earlier point in this conversation"],
  ["permissions", "See and change what Claude may do without asking"],
  ["hooks", "See and change hooks"],
  ["memory", "Edit Claude's memory files"],
  ["status", "Version, model, account and connections"],
  ["login", "Sign in with another account"],
  ["logout", "Sign out"],
  ["theme", "Change the terminal's colors"],
  ["ide", "Connect an editor"],
  ["plugin", "Add and manage plugins"],
  ["add-dir", "Add a folder Claude may work in", true],
  ["tasks", "Background tasks"],
  ["export", "Save this conversation to a file or the clipboard", true],
  ["doctor", "Check the installation"],
  ["help", "Commands and shortcuts"],
  ["feedback", "Send feedback"],
  ["release-notes", "What's new"],
  ["statusline", "Set up the status line"],
  ["terminal-setup", "Set up Shift+Enter for new lines"],
  ["vim", "Turn vim keys on or off"],
  ["btw", "Ask a side question without adding it to the conversation"],
  ["privacy-settings", "Privacy settings"],
  ["model", null, true],
  ["config", null, true],
  ["mcp", null, true],
  ["effort", null, true],
  ["output-style", null, true],
  ["agents", null],
];
const TERMINAL_MAP = new Map(TERMINAL.map(([n, d, bare]) => [n, { description: d, bare: Boolean(bare) }]));

/** Whether a command opens a screen in the terminal: `/model` does, `/model sonnet` doesn't. */
export function opensInTerminal(name, args = "") {
  const t = TERMINAL_MAP.get(String(name ?? "").replace(/^\//, ""));
  if (!t) return false;
  return t.bare ? !String(args ?? "").trim() : true;
}

/** Where a command comes from, as the menu's badge: Built-in, Personal, Project, a plugin's name. */
function sourceOf(c) {
  if (c.builtin) return "Built-in";
  const end = String(c.descriptionEnding ?? "").trim();
  if (/^\(user\)$/.test(end)) return "Personal";
  if (/^\(project\)$/.test(end)) return "Project";
  const plug = /^\(([^)]+)\)/.exec(String(c.description ?? ""));
  if (plug) return plug[1];
  if (/:/.test(c.name)) return c.name.split(":")[0];
  return "App";
}
const cleanDescription = (c) => String(c.description ?? "").replace(/^\([^)]+\)\s*/, "").replace(/\s*\((user|project)\)\s*$/, "").trim();
const isSkill = (c) => !c.builtin;

/**
 * The probe's answer as the menu's catalog: { commands: [{ name, description, hint, source,
 * skill, terminal, aliases }], models: [{ value, label, description, efforts }], agents, version }.
 * Built-ins that only run in the terminal are added (marked `terminal`).
 */
export function parseCatalog(answer) {
  const a = answer ?? {};
  const seen = new Set();
  const commands = [];
  for (const c of a.commands ?? []) {
    if (!c?.name || c.name.startsWith("__") || /^\(removed\)|^Renamed to /.test(c.description ?? "") || seen.has(c.name)) continue;
    seen.add(c.name);
    commands.push({ name: c.name, description: cleanDescription(c), hint: c.argumentHint ?? "", source: sourceOf(c), skill: isSkill(c),
      terminal: TERMINAL_MAP.has(c.name) && !TERMINAL_MAP.get(c.name).bare, aliases: c.aliases ?? [] });
  }
  for (const [name, description] of TERMINAL) {
    if (seen.has(name) || !description) continue;
    commands.push({ name, description, hint: "", source: "Built-in", skill: false, terminal: true, aliases: [] });
  }
  const models = (a.models ?? []).map((m) => ({ value: m.value, label: m.displayName ?? m.value, description: m.description ?? "", efforts: m.supportedEffortLevels ?? [] }));
  return { commands, models, agents: (a.agents ?? []).map((x) => ({ name: x.name, description: x.description ?? "" })), version: a.claude_code_version ?? null, mode: a.current_permission_mode ?? null };
}

/** A SKILL.md's or command file's name and description from its frontmatter (the folder scan). */
export function frontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(String(text ?? ""));
  const out = {};
  if (!m) return out;
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([\w-]+):\s*(.*)$/.exec(line);
    if (kv) out[kv[1]] = kv[2].replace(/^["']|["']$/g, "").trim();
  }
  return out;
}

/** The catalog from the folder scan, when the probe can't run: built-ins Claude Code always
 *  has, then skills and commands found ({ name, description, source }). */
export function fallbackCatalog(found = []) {
  const BUILTIN = [
    ["clear", "Start a new conversation with empty context", "[name]"], ["compact", "Free up context by summarizing the conversation", "<instructions>"],
    ["context", "Show current context usage", ""], ["model", "Set the AI model", "<model>"], ["effort", "Set the model's effort level", "<low|medium|high|xhigh|max>"],
    ["rename", "Rename this conversation", "[name]"], ["usage", "Session cost and plan usage", ""], ["init", "Write a CLAUDE.md for this project", ""],
    ["review", "Review a pull request", ""], ["security-review", "Security review of pending changes", ""],
  ];
  return parseCatalog({ commands: [
    ...BUILTIN.map(([name, description, argumentHint]) => ({ name, description, argumentHint, builtin: true })),
    ...found.map((f) => ({ name: f.name, description: `${f.description ?? ""}${f.source === "Project" ? " (project)" : f.source === "Personal" ? " (user)" : ""}`, descriptionEnding: f.source === "Project" ? " (project)" : f.source === "Personal" ? " (user)" : "" })),
  ] });
}

/**
 * The / menu's rows for what is typed after "/": commands first, then skills; a name that starts
 * with the query before one that only contains it, then by name. `limit` rows at most.
 */
export function menuItems(catalog, query, limit = 50) {
  const q = String(query ?? "").toLowerCase();
  const score = (c) => {
    const names = [c.name, ...(c.aliases ?? [])].map((x) => x.toLowerCase());
    const bare = names.map((x) => x.split(":").pop());
    if (!q) return 3;
    if (names.some((x) => x === q) || bare.some((x) => x === q)) return 0;
    if (names.some((x) => x.startsWith(q)) || bare.some((x) => x.startsWith(q))) return 1;
    if (names.some((x) => x.includes(q))) return 2;
    if (c.description.toLowerCase().includes(q)) return 4;
    return -1;
  };
  return (catalog?.commands ?? [])
    .map((c) => ({ c, s: score(c) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => a.s - b.s || Number(a.c.skill) - Number(b.c.skill) || a.c.name.localeCompare(b.c.name))
    .slice(0, limit)
    .map((x) => x.c);
}

/** What the composer's text means for the menus: the / menu while it is one line starting with
 *  "/" (and no space yet), the @ menu while the word at the end starts with "@". */
export function menuOf(text) {
  const s = String(text ?? "");
  const slash = /^\/([^\s/]*)$/.exec(s);
  if (slash) return { kind: "slash", query: slash[1] };
  const at = /(^|\s)@([^\s@]*)$/.exec(s);
  if (at) return { kind: "at", query: at[2], start: s.length - at[2].length - 1 };
  return null;
}

/** Files for the @ menu: paths (relative to the folder, "/" separators) that match the query,
 *  file names first, then by length. */
export function fileItems(paths, query, limit = 40) {
  const q = String(query ?? "").toLowerCase();
  const out = [];
  for (const p of paths ?? []) {
    const lower = p.toLowerCase();
    const base = lower.slice(lower.lastIndexOf("/") + 1);
    const s = !q ? 2 : base.startsWith(q) ? 0 : base.includes(q) ? 1 : lower.includes(q) ? 2 : -1;
    if (s >= 0) out.push({ p, s });
  }
  return out.sort((a, b) => a.s - b.s || a.p.length - b.p.length || a.p.localeCompare(b.p)).slice(0, limit).map((x) => x.p);
}
