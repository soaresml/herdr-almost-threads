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
