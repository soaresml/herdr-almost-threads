// Chat mode: the / and @ menus' rows, for any agent's command list (a catalog: { commands })
// and the folder's files. No imports, so `node tests/chat.test.mjs` can load it.

/**
 * The / menu's rows for what is typed after "/": commands first, then skills; a name that starts
 * with the query before one that only contains it, then by name. `limit` rows at most.
 */
export function menuItems(catalog, query, limit = 50, { inline = false } = {}) {
  const q = String(query ?? "").toLowerCase();
  // Mid-sentence only skills do anything (Claude Code runs a command only at the start; an MCP
  // prompt too): the rest isn't offered there.
  const usable = (c) => !inline || (c.skill && c.source !== "MCP");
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
  return (catalog?.commands ?? []).filter(usable)
    .map((c) => ({ c, s: score(c) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => Number(a.s > 3) - Number(b.s > 3) || Number(a.c.skill) - Number(b.c.skill) || a.s - b.s || a.c.name.localeCompare(b.c.name))
    .slice(0, limit)
    .map((x) => (x.s > 3 ? { ...x.c, loose: true } : x.c));
}

/** What the composer's text means for the menus: the / menu while it is one line starting with
 *  "/" (and no space yet), or (`inline`, skills only) while the word at the end starts with "/"
 *  after a space or line break, as @ does; the @ menu while the word at the end starts with "@".
 *  A / inside a word (https://, C:/, a/b) is no menu. */
export function menuOf(text) {
  const s = String(text ?? "");
  const slash = /^\/([^\s/]*)$/.exec(s);
  if (slash) return { kind: "slash", query: slash[1] };
  const mid = /\s\/([^\s/]*)$/.exec(s);
  if (mid) return { kind: "slash", query: mid[1], start: s.length - mid[1].length - 1, inline: true };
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

/** What the empty box says in each state of the chat, for agent `name` (main.js placeholderNow). */
export function placeholders(name) {
  return {
    idle: `Message ${name}`,
    compactWorking: "Queue a message",
    compactSteer: "Steer now",
    compactAsk: "Your answer",
    compactPermission: "Decline with feedback",
    compactPlan: "Request changes",
    working: `Queue a message for ${name} · Ctrl+Enter to steer now`,
    steer: `Steer ${name} · it reads this at its next step`,
    ask: "Type your own answer, or send nothing to use the selected option",
    permission: `Send a message to decline and tell ${name} what to do instead`,
    plan: "Send a message to keep planning and say what to change",
  };
}

/** Claude Code's permission modes, in its Shift+Tab order, each with what it does. */
export const MODE_LIST = [
  { value: "default", label: "Ask first", description: "Asks before each action" },
  { value: "acceptEdits", label: "Accept edits", description: "Edits files without asking; commands still ask" },
  { value: "plan", label: "Plan", description: "Plans only, changes nothing" },
  { value: "auto", label: "Auto", description: "Decides for itself what needs asking" },
  { value: "bypassPermissions", label: "Full access", description: "Never asks" },
];

export const EFFORTS = ["low", "medium", "high", "xhigh", "max"];

/** The effort levels of the model whose description starts with `label` (the catalog's first
 *  model when none does); all of them when the catalog doesn't say. */
export function effortsOf(catalog, label) {
  const models = catalog?.models ?? [];
  const m = models.find((x) => label && String(x.description ?? "").startsWith(label)) ?? models[0];
  return m?.efforts?.length ? m.efforts : EFFORTS;
}

/** A model's name as Claude Code's status line says it ("Sonnet 5.5"): from its description when
 *  that starts with one, else its label. */
export function modelName(item) {
  const m = /^((?:Opus|Sonnet|Haiku|Fable)\s+\d+(?:\.\d+)?)/.exec(String(item?.description ?? ""));
  return m ? m[1] : String(item?.label ?? "");
}

/** Where step `i` of `n` sits on a slider `w` wide (the mock-up's: from 12% to 88%, the middle for one). */
export const stepX = (i, n, w) => Math.round(w * (n <= 1 ? 0.5 : 0.12 + (i * 0.76) / (n - 1)));
/** The step nearest `x` on that slider. */
export function stepAt(x, n, w) {
  let best = 0;
  for (let i = 1; i < n; i++) if (Math.abs(stepX(i, n, w) - x) < Math.abs(stepX(best, n, w) - x)) best = i;
  return best;
}

/** Where `effort` sits among a model's `levels`: its own place, else the nearest in EFFORTS'
 *  order (a model without it keeps the closest one), else the middle. */
export function effortAt(levels, effort) {
  const i = levels.indexOf(effort);
  if (i >= 0) return i;
  const r = EFFORTS.indexOf(effort);
  if (r < 0) return Math.floor((levels.length - 1) / 2);
  let best = 0;
  levels.forEach((l, j) => { if (Math.abs(EFFORTS.indexOf(l) - r) < Math.abs(EFFORTS.indexOf(levels[best]) - r)) best = j; });
  return best;
}
