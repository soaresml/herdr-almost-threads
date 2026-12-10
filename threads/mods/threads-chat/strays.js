// Strays: where each terminal without a pane belongs, and which have lost their tab.
// No imports (node tests/strays.test.mjs): model.js feeds it Herdr's data.
//
// A terminal without a pane belongs to the tab of its nearest ancestor with a pane. When that
// chain breaks (an ancestor ended, or was removed with hc rm), it goes back to its home: the tab
// it was last seen in (written as a label while the chain held), else the tab its Herdr "where"
// label names, when exactly one tab has that name. With neither, it is a stray: listed by
// threads-strays, agent or not (one that never had a parent is never a stray). An ancestor that ended is on record (certain); one with no
// record at all counts only once confirmed gone (`gone`, kept by threads-sidebar: missing twice
// in a row, then not in hc ls --all as live), so a reconnect, a core restart or an app start
// doesn't scatter anything.

/** Every name the strays feature uses, in one place. */
export const STRAYS = {
  mod: "threads-strays",
  title: "Threads Strays",
  label: "threads-strays.tab", // the home tab, as a terminal label
  gone: "threads-strays.gone", // shared: { address: when it was confirmed gone (ms) }
  line: (n) => `${n} without a tab`,
  heading: "Without a tab",
};

/** The machine of an address ("box/t7" -> "box"), null for this computer. */
export const machineOfAddress = (a) => (a && a.includes("/") ? a.slice(0, a.lastIndexOf("/")) : null);

/**
 * terms: [{ address, parent, labels, agent, state, finished_ms }]: live ones are placed; an ended
 *        one (still on record until hc rm) is a link in the chain that is known to have ended
 * paneTab: Map address -> tab id, for terminals with a pane
 * tabs: Map tab id -> "Space / Tab" (the tabs that exist)
 * gone: { address: ms } ancestors confirmed gone
 * down: Set of machine names that aren't reachable now (their terminals are left as they are)
 * Returns
 *   subs: Map address -> { tab, orphan, missing, since }: placed in a tab (orphan: its own parent
 *         is the one that ended, so it says "parent ended")
 *   homes: Map address -> tab: home labels to write (placed through a live chain, label differs)
 *   missing: Set of ancestors not live and not yet confirmed gone (to check)
 *   strays: [{ address, agent, missing, since, reason: "parent" | "tab", under }] newest loss first
 */
export function placeAll({ terms, paneTab, tabs, gone = {}, down = new Set(), label = STRAYS.label }) {
  const all = new Map(), live = new Map();
  for (const k of terms) {
    if (!all.has(k.address) || k.state === "live") all.set(k.address, k);
    if (k.state === "live") live.set(k.address, k);
  }
  const subs = new Map(), homes = new Map(), missing = new Set(), lost = new Map();
  const byWhere = new Map();
  for (const [id, name] of tabs) byWhere.set(name, byWhere.has(name) ? null : id);

  for (const k of live.values()) {
    if (paneTab.has(k.address) || !k.parent) continue;
    if (k.labels?.["herdr.tab"] && tabs.has(k.labels["herdr.tab"])) continue; // Herdr shows it there
    // Up the chain: the first ancestor with a pane. On the way, the first that ended (its record
    // says so: certain) and the first with no record at all (removed, or only not listed yet).
    let tab = null, ended = null, absent = null;
    const chain = [k];
    const seen = new Set([k.address]);
    for (let a = k.parent; a; ) {
      if (seen.has(a) || seen.size > 64) break; // a loop: no tab
      seen.add(a);
      if (paneTab.has(a)) { tab = paneTab.get(a); break; }
      const up = all.get(a);
      if (!up) { absent = a; break; }
      if (up.state !== "live" && !ended) ended = up;
      chain.push(up);
      a = up.parent;
    }
    const at = (gap, since) => ({ orphan: k.parent === gap, missing: gap, since });
    if (tab) {
      subs.set(k.address, { tab, ...(ended ? at(ended.address, ended.finished_ms ?? null) : { orphan: false, missing: null, since: null }) });
      if (k.labels?.[label] !== tab) homes.set(k.address, tab);
      continue;
    }
    let gap, since;
    if (ended) { gap = ended.address; since = ended.finished_ms ?? gone[gap] ?? null; }
    else if (absent) {
      if (down.has(machineOfAddress(absent)) || down.has(machineOfAddress(k.address))) continue;
      if (!(absent in gone)) { missing.add(absent); continue; }
      gap = absent; since = gone[absent];
    } else continue; // a loop, or a live ancestor without a pane or parent: not ours to judge
    // Its home: its own label or its nearest ancestor's, if that tab is still there.
    const labelled = chain.map((c) => c.labels?.[label]).filter(Boolean);
    const home = labelled.find((id) => tabs.has(id));
    if (home) { subs.set(k.address, { tab: home, ...at(gap, since) }); continue; }
    const where = chain.map((c) => c.labels?.where).find(Boolean);
    const named = where ? byWhere.get(where) : null;
    if (named) { subs.set(k.address, { tab: named, ...at(gap, since) }); continue; }
    lost.set(k.address, { k, chain, missing: gap, since, reason: labelled.length ? "tab" : "parent" });
  }

  // Listed: every lost one (agent, server, command or shell) with no lost agent above it (an agent
  // speaks for what it started; one under a lost server is still listed itself). "under": the lost
  // ones below a listed one, which end with it.
  const strays = [];
  const listed = new Map();
  for (const [address, s] of lost) {
    if (s.chain.slice(1).some((c) => lost.get(c.address)?.k.agent)) continue;
    const row = { address, agent: Boolean(s.k.agent), missing: s.missing, since: s.since, reason: s.reason, under: 0 };
    listed.set(address, row);
    strays.push(row);
  }
  for (const s of lost.values()) {
    for (const c of s.chain.slice(1)) if (listed.has(c.address)) listed.get(c.address).under++;
  }
  strays.sort((a, b) => (b.since ?? 0) - (a.since ?? 0) || a.address.localeCompare(b.address));
  return { subs, homes, missing, strays };
}

/** "its parent t1mc ended 4m ago" / "its tab was closed just now", from ago()'s "now", "4m", "2h". */
export function strayReason(s, when) {
  const t = !when ? "" : when === "now" ? " just now" : ` ${when} ago`;
  return s.reason === "tab" ? `its tab was closed${t}` : `its parent ${s.missing.slice(s.missing.lastIndexOf("/") + 1)} ended${t}`;
}

/** The list as threads-strays shows it.
 *  rows: strays.js's list now (with its terminals)
 *  held: Map address -> row as it was at its trash press: shown in its place while it is being
 *        ended and folds away, even once a read no longer has it
 *  done: addresses ended and folded away: kept out should a later read still have them
 *  order: the addresses at the last trash press: those keep their places; new ones after them */
export function listRows(rows, { held = new Map(), done = new Set(), order = null } = {}) {
  const list = rows.filter((s) => !done.has(s.address));
  const have = new Set(list.map((s) => s.address));
  for (const [a, s] of held) if (!have.has(a) && !done.has(a)) list.push(s);
  if (!order) return list;
  const at = new Map(order.map((a, i) => [a, i]));
  const known = list.filter((s) => at.has(s.address)).sort((a, b) => at.get(a.address) - at.get(b.address));
  return known.concat(list.filter((s) => !at.has(s.address)));
}

/** What a terminal runs, as one line ("npm run dev"): an argument with a space in quotes, cut
 *  with "…" past `max` characters. "" without an argv. */
export function commandLine(argv, max = 40) {
  const line = (argv ?? []).map((a) => (/\s/.test(a) || a === "" ? `"${a}"` : a)).join(" ");
  return line.length > max ? line.slice(0, max - 1).trimEnd() + "…" : line;
}
