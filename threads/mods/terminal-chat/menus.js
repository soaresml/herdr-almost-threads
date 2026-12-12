// Chat mode: the / and @ menus' rows, for any agent's command list (a catalog: { commands })
// and the folder's files. No imports, so `node tests/chat.test.mjs` can load it.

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
    .sort((a, b) => Number(a.s > 3) - Number(b.s > 3) || Number(a.c.skill) - Number(b.c.skill) || a.s - b.s || a.c.name.localeCompare(b.c.name))
    .slice(0, limit)
    .map((x) => (x.s > 3 ? { ...x.c, loose: true } : x.c));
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

/** What the empty box says in each state of the chat, for agent `name` (main.js placeholderNow). */
export function placeholders(name) {
  return {
    idle: `Message ${name}`,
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
