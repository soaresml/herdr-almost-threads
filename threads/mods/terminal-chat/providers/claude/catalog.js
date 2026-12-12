// Chat mode: what the / menu lists. Claude Code says it itself: a short `claude -p` asked over
// stream-json for its `initialize` (probe.cjs) answers with its commands, skills, models and agents,
// costs no tokens and leaves no session behind (about 2 s, one process). Commands that only draw a screen
// in the terminal (/resume, /rewind…) aren't in that answer: they are listed here, and sending
// one switches the tab to its terminal. When the probe can't run, the skill and command folders
// are read instead. No imports. (The idea of asking `initialize`, and of marking the commands
// that open in the terminal, come from stablyai/orca, MIT; the code here is new.)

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
  ["statusline", "Set up the status line"],
  ["terminal-setup", "Set up Shift+Enter for new lines"],
  ["btw", "Ask a side question without adding it to the conversation"],
  ["privacy-settings", "Privacy settings"],
  ["model", null, true],
  ["config", null, true],
  ["mcp", null, true],
  ["effort", null, true],
  ["output-style", null, true],
  ["agents", null],
];
/** Built-in commands the terminal's / menu has that `claude -p` doesn't report (it leaves out what
 *  only works in the interactive app), as read off Claude Code 2.1.346's menu: name, what it does,
 *  whether it draws a screen in the terminal (`"bare"`: only without arguments), its argument. */
const INTERACTIVE = [
  ["access", "View the verification programs your account is in", true],
  ["artifacts", "Browse your published and shared artifacts", true],
  ["autofix-pr", "Monitor and autofix any issues with the current PR"],
  ["background", "Send this session to the background and free the terminal"],
  ["branch", "Create a branch of the current conversation at this point"],
  ["bug", "Report a bug or share your session", true],
  ["cd", "Move this session to a new working directory", false, "<path>"],
  ["changelog", "View release notes", true],
  ["chrome", "Open Claude in Chrome settings", true],
  ["copy", "Copy the last response to the clipboard (/copy 2 for the one before)", false, "[n]"],
  ["design-login", "Authorize design-system access for /design-sync", true],
  ["desktop", "Continue the current session in Claude Desktop"],
  ["diff", "Toggle the diff panel showing uncommitted changes", true],
  ["exit", "Exit the CLI"],
  ["fork", "Copy this conversation into a new background session"],
  ["install-github-app", "Set up Claude GitHub Actions for a repository", true],
  ["install-slack-app", "Install the Claude Slack app", true],
  ["keybindings", "Open your keyboard shortcuts file"],
  ["mobile", "Show a QR code to download the Claude mobile app", true],
  ["plan", "Turn on plan mode or view the plan"],
  ["powerup", "Learn Claude Code features in short lessons", true],
  ["radio", "Listen to Claude FM lo-fi radio", true],
  ["rate-limit-options", "Manage usage limits and upgrade options", true],
  ["remote-control", "Control this session from your phone or claude.ai/code", true],
  ["remote-env", "Choose the default environment for cloud agents", true],
  ["scroll-speed", "Adjust mouse wheel scroll speed", true],
  ["skills", "List available skills", true],
  ["stickers", "Check Claude Code sticker availability", true],
  ["subtask", "Send a subagent off with your full context", false, "<task>"],
  ["teleport", "Resume a cloud session here", true],
  ["tui", "Set the terminal UI renderer (classic | fullscreen)", "bare", "[classic|fullscreen]"],
  ["upgrade", "Upgrade your plan for higher rate limits", true],
  ["voice", "Toggle voice mode"],
  ["web-setup", "Set up cloud sessions with your GitHub account", true],
  ["ship", "Open a pull request if there is none, then watch it until it is merged or closed"],
  ["steward", "Watch this branch's open pull request and handle what comes up"],
];
const TERMINAL_MAP = new Map([
  ...TERMINAL.map(([n, d, bare]) => [n, { description: d, bare: Boolean(bare) }]),
  ...INTERACTIVE.filter((x) => x[2]).map(([n, d, screen]) => [n, { description: d, bare: screen === "bare" }]),
]);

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
// A bundled skill (claude-api, claude-in-chrome…) is built in but carries the short line the
// terminal's menu shows (`menuDescription`); a built-in command has none.
const cleanDescription = (c) => String(c.menuDescription || c.description || "").replace(/^\([^)]+\)\s*/, "").replace(/\s*\((user|project)\)\s*$/, "").trim();
const isSkill = (c) => !c.builtin || Boolean(c.menuDescription);
// Built-ins the answer has that the terminal's menu doesn't show.
const HIDDEN = new Set(["heapdump", "workflow-launch-exec", "design-consent", "design-revoke"]);
// An MCP server's prompt: "gitnexus:detect_impact (MCP)", typed as /gitnexus:detect_impact.
const MCP = /\s*\(MCP\)$/;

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
    if (!c?.name || c.name.startsWith("__") || HIDDEN.has(c.name) || /^\(removed\)|^Renamed to /.test(c.description ?? "")) continue;
    const mcp = MCP.test(c.name), name = c.name.replace(MCP, "");
    if (seen.has(name)) continue;
    seen.add(name);
    commands.push({ name, description: cleanDescription(c), hint: c.argumentHint ?? "", source: mcp ? "MCP" : sourceOf(c), skill: !mcp && isSkill(c),
      terminal: TERMINAL_MAP.has(name) && !TERMINAL_MAP.get(name).bare, aliases: c.aliases ?? [] });
  }
  for (const [name, description] of TERMINAL) {
    if (seen.has(name) || !description) continue;
    seen.add(name);
    commands.push({ name, description, hint: "", source: "Built-in", skill: false, terminal: true, aliases: [] });
  }
  for (const [name, description, screen, hint] of INTERACTIVE) {
    if (seen.has(name)) continue;
    commands.push({ name, description, hint: hint ?? "", source: "Built-in", skill: false, terminal: screen === true, aliases: [] });
  }
  const models = (a.models ?? []).map((m) => ({ value: m.value, label: m.displayName ?? m.value, description: m.description ?? "", efforts: m.supportedEffortLevels ?? [] }));
  return { commands, models, agents: (a.agents ?? []).map((x) => ({ name: x.name, description: x.description ?? "" })), version: a.claude_code_version ?? null, mode: a.current_permission_mode ?? null };
}

/** The catalog with skills and commands found on disk that it lacks: one added since Claude Code
 *  was last asked shows at once (the answer is kept 6 hours). */
export function withFound(catalog, found = []) {
  if (!catalog) return catalog;
  const have = new Set(catalog.commands.map((c) => c.name));
  const add = found.filter((f) => f.name && !have.has(f.name))
    .map((f) => ({ name: f.name, description: String(f.description ?? ""), hint: f.hint ?? "", source: f.source, skill: Boolean(f.skill), terminal: false, aliases: [] }));
  return add.length ? { ...catalog, commands: [...catalog.commands, ...add] } : catalog;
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



