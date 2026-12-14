// Chat mode: how the list grows and moves without jumping. A virtual list keeps its place as a
// distance from the top and can only be moved to an item's top or to the end, so:
// - Items are measured newest first, and the list shows a run of measured items to the end. What
//   is above it stands as a skeleton, a fixed height, and joins the list only while the list is
//   held at the end (nothing seen moves) or when the person reaches the top (then the list is put
//   back where they were, within half a row: it can only centre a row).
// - Opening or closing a row changes heights only from that row down, and the change is animated:
//   rows that come grow from nothing and fade in, rows that go shrink away, a row that changes
//   eases from its old height to its new one. Frames are drawn only while that runs.

// The virtual list reports clicks by row. Share the button widths with hit testing so
// pressing empty space or the gap beside an unconfirmed message does nothing.
export function deliveryButtons(width, size) {
  const dismiss = Math.min(Math.round(size * 5.5), Math.floor(width * 0.39));
  const show = Math.min(Math.round(size * 10), width - dismiss - 4);
  return { show, dismiss, gap: 4, short: show < size * 9 };
}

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
  return rows.map((r) => ({ h: Math.max(0, Math.round(lerp(r.from, r.to, e))), o: lerp(r.opacity ?? (r.fade === "in" ? 0 : 1), r.fade === "out" ? 0 : 1, e) }));
}

/** Whether the list stays at the end (follows what comes next): only whether its view's bottom
 *  is the content's bottom, read after anything moved (a scroll, a row opened or closed). */
export const atEnd = (offset, view, content) => offset + view >= content - 4;

// A TextView can return zero during its first layout while Markdown is being prepared.
// The surrounding bubble's padding is already nonzero; only settle once all its text is there.
export const layoutSize = (height, bodies) =>
  height == null || [...bodies.values()].some((h) => !h) ? null : height;

const CARD = new Set(["tool", "group", "detail"]);

/** Runs of tools, groups and what is opened under them are one card drawn across their rows:
 *  each stays an item of its own (clicked as itself), told its place in the run (`edge`: "first",
 *  "mid", "last", or "only"), which draws that piece's edges. */
export function edges(list) {
  for (let i = 0; i < list.length; i++) {
    if (!CARD.has(list[i].kind)) continue;
    const first = !CARD.has(list[i - 1]?.kind), last = !CARD.has(list[i + 1]?.kind);
    list[i].edge = first && last ? "only" : first ? "first" : last ? "last" : "mid";
  }
  return list;
}

/** The step rows' heights are rounded up to at zoom `z`, so every row starts on a whole pixel of the
 *  screen (at 125 % and 175 % display scaling too, when a step of 4 or less does it) and a card's
 *  pieces meet with no seam: 4 at zoom 1. */
export function snapStep(z) {
  for (const [k, most] of [[4, 4], [1, 8]]) for (let n = 1; n <= most; n++) { const v = (n * z) / k; if (Math.abs(v - Math.round(v)) < 0.01) return n; }
  return 1;
}
export const snap = (h, step) => Math.ceil(h / step - 1e-6) * step;
