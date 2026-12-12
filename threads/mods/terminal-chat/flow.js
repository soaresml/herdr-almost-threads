// Chat mode: how the list grows and moves without jumping. A virtual list keeps its place as a
// distance from the top and can only be moved to an item's top or to the end, so:
// - Items are measured newest first, and the list shows a run of measured items to the end. What
//   is above it stands as a skeleton, a fixed height, and joins the list only while the list is
//   held at the end (nothing seen moves) or when the person reaches the top (then the list is put
//   back where they were, within half a row: it can only centre a row).
// - Opening or closing a row changes heights only from that row down, and the change is animated:
//   rows that come grow from nothing and fade in, rows that go shrink away, a row that changes
//   eases from its old height to its new one. Frames are drawn only while that runs.

/** An item's lasting part of its key: "tool|id|0|done" -> "tool|id". */
export const stemOf = (key) => String(key).split("|").slice(0, 2).join("|");

/** Where the shown run begins: from `first` (items.length: none shown yet), moved up over measured
 *  items while `grow` (held at the end, or at the top). `has(i)`: item i is measured. */
export function runStart(n, first, has, grow) {
  let f = Math.max(0, Math.min(n, first));
  if (!grow) return f;
  while (f > 0 && has(f - 1)) f--;
  return f;
}

/** What to measure next, at most `max`: new items in or under the shown run, then upward from it. */
export function measureOrder(n, first, has, max) {
  const out = [];
  for (let i = first; i < n && out.length < max; i++) if (!has(i)) out.push(i);
  for (let i = Math.min(first, n) - 1; i >= 0 && out.length < max; i--) if (!has(i)) out.push(i);
  return out;
}

/** After rows join above row `at` (`heights`: the list's; `y`: how far down the view `at` was;
 *  `vh`: the view's height): the row to scroll to the centre so `at` comes back to `y`. The list
 *  can only centre a row (or bring one to its nearest edge), so this is within half a row. */
export function centerFor(heights, at, y, vh) {
  let top = 0, best = 0, miss = Infinity;
  const want = heights.slice(0, at).reduce((a, h) => a + h, 0) - y;
  for (let k = 0; k < heights.length; k++) {
    const off = top + heights[k] / 2 - vh / 2, d = Math.abs(off - want);
    if (d < miss) { miss = d; best = k; }
    top += heights[k];
  }
  return best;
}

/** Apple's default ease-out feel, as a cubic: quick at first, settling at the end. */
export const ease = (p) => 1 - Math.pow(1 - Math.max(0, Math.min(1, p)), 3);
export const lerp = (a, b, p) => a + (b - a) * p;

/** One frame of an open/close: each animated row's height and opacity at progress p (0..1).
 *  rows: [{ from, to, fade: "in" | "out" | null }]. */
export function frameOf(rows, p) {
  const e = ease(p);
  return rows.map((r) => ({ h: Math.max(0, Math.round(lerp(r.from, r.to, e))), o: r.fade === "in" ? e : r.fade === "out" ? 1 - e : 1 }));
}

/** While rows open (heights[start..stop), the clicked row first; `offset`, `view`: the list's
 *  scroll and height): the row to bring on screen so what opened shows down to its bottom, the
 *  clicked row going no higher than the top; -1 when nothing needs to move. A row below the view
 *  brought on screen ends at the view's bottom edge, so the answer is the lowest row of the region
 *  whose bottom lies below the view and no further than a view's height under the clicked row's top. */
export function followTo(heights, start, stop, offset, view) {
  let top = 0;
  for (let i = 0; i < start; i++) top += heights[i];
  let y = top, k = -1;
  for (let i = start; i < stop; i++) {
    y += heights[i];
    if (y - view > top + 0.5) break;
    if (y > offset + view + 0.5) k = i;
  }
  return k;
}

const CARD = new Set(["tool", "group", "detail"]);

/** Which part of a card is at `y` (from the card's top edge, past its border and padding `top`):
 *  parts' heights `hs` and the space above each (`aboves`, the first's not counted). -1: none. */
export function partAt(y, hs, aboves, top = 0) {
  let at = top;
  for (let i = 0; i < hs.length; i++) {
    if (hs[i] == null) return -1;
    if (i) at += aboves[i] ?? 0;
    if (y >= at && y < at + hs[i]) return i;
    at += hs[i];
  }
  return -1;
}

/** Runs of tools, groups and what is opened under them, each as one "card" item (`parts`, each
 *  keeping its `above`), keyed by its first part's stem so it stays the same row as it changes.
 *  Items already have `above` / `below`; the card takes its first's and its last's. */
export function cards(list) {
  const out = [];
  for (let i = 0; i < list.length; i++) {
    if (!CARD.has(list[i].kind)) { out.push(list[i]); continue; }
    let j = i;
    while (j + 1 < list.length && CARD.has(list[j + 1].kind)) j++;
    const parts = list.slice(i, j + 1);
    const tag = (k) => String(k).split("|").join("~");
    out.push({ kind: "card", key: `card|${tag(stemOf(parts[0].key))}|${parts.map((p) => tag(p.key)).join(";")}`, parts,
      above: parts[0].above, below: parts.at(-1).below });
    i = j;
  }
  return out;
}
