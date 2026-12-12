// Chat mode: which picture of a person's message a click landed on. A virtual list's items take no
// handlers of their own (only the list's on_item_click, with the row's key), so the pictures can't
// take a click themselves: the press's place in the list (main.js), less the row's top, is matched
// against the message's parts as measured (timeline.js, in the measuring pass).

export const THUMB = { w: 168, h: 112, gap: 6 };
export const BUBBLE = { pad: 12, gap: 8 };

/** geo: { w: the bubble's width, kids: its parts top to bottom, each { h } and either
 *  `pics` (a wrapping row of pictures: their indexes) or `pic` (one picture), or neither (text).
 *  x, y: from the bubble's top left. Answers a picture's index, or null. */
export function picAt(geo, x, y) {
  if (!geo || !(geo.w > 0)) return null;
  const inner = geo.w - 2 * BUBBLE.pad;
  let top = BUBBLE.pad;
  for (const k of geo.kids ?? []) {
    if (y >= top && y < top + k.h) {
      const lx = x - BUBBLE.pad, ly = y - top;
      if (lx < 0) return null;
      if (k.pic != null) return lx < THUMB.w && ly < THUMB.h ? k.pic : null;
      if (!k.pics) return null;
      const step = THUMB.w + THUMB.gap, rowStep = THUMB.h + THUMB.gap;
      const per = Math.max(1, Math.floor((inner + THUMB.gap) / step));
      const col = Math.floor(lx / step), row = Math.floor(ly / rowStep);
      if (col >= per || lx - col * step >= THUMB.w || ly - row * rowStep >= THUMB.h) return null;
      return k.pics[row * per + col] ?? null;
    }
    top += k.h + BUBBLE.gap;
  }
  return null;
}

/** Where a row starts in the list: the heights of the rows above it. */
export function rowTop(keys, heights, key) {
  let y = 0;
  for (let i = 0; i < keys.length; i++) { if (keys[i] === key) return y; y += heights[i] ?? 0; }
  return null;
}

/** A picture's own size from its first bytes (PNG, JPEG, GIF, WebP, BMP), or null. */
export function imageSize(data) {
  const b = data instanceof Uint8Array ? data : data instanceof ArrayBuffer ? new Uint8Array(data) : null;
  if (!b || b.length < 24) return null;
  const u16 = (i) => (b[i] << 8) | b[i + 1], le16 = (i) => b[i] | (b[i + 1] << 8);
  const u32 = (i) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
  const le32 = (i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16)) + ((b[i + 3] << 24) >>> 0);
  const ok = (w, h) => (w > 0 && h > 0 ? { w, h } : null);
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return ok(u32(16), u32(20));
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return ok(le16(6), le16(8));
  if (b[0] === 0x42 && b[1] === 0x4d) return ok(le32(18), Math.abs(le32(22) | 0));
  if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45) {
    const kind = String.fromCharCode(b[12], b[13], b[14], b[15]);
    if (kind === "VP8 ") return ok(le16(26) & 0x3fff, le16(28) & 0x3fff);
    if (kind === "VP8L") { const v = le32(21); return ok((v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1); }
    if (kind === "VP8X") return ok(1 + (b[24] | (b[25] << 8) | (b[26] << 16)), 1 + (b[27] | (b[28] << 8) | (b[29] << 16)));
    return null;
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7) || m === 0xff) { i += m === 0xff ? 1 : 2; continue; }
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return ok(u16(i + 7), u16(i + 5));
      i += 2 + u16(i + 2);
    }
  }
  return null;
}

// The large view's frame: a 64 px top bar (name, count, open, close), 48 px page buttons at the
// sides (only with more than one picture), a 48 px zoom pill 20 px from the bottom. Fit puts the
// picture in what's left, 20 px clear of each; zoomed, it moves under them.
export const FRAME = { top: 84, bottom: 96, side: 96, alone: 40 };
/** The box a picture fits in, in a W×H layer: { x, y, w, h }. */
export function frameBox(W, H, many) {
  const s = many ? FRAME.side : FRAME.alone;
  return { x: s, y: FRAME.top, w: Math.max(60, W - 2 * s), h: Math.max(60, H - FRAME.top - FRAME.bottom) };
}
/** The picture a page button or arrow key goes to: no wrapping past the first or last. */
export const pageTo = (at, n, d) => Math.max(0, Math.min(n - 1, at + d));
// The large view's zoom: fit (never larger than the picture), or one of these steps.
export const STEPS = [0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8];
export const fitScale = (size, W, H) => (size ? Math.min(1, W / size.w, H / size.h) : 1);
/** The next step up (dir 1) or down (-1) from a scale. */
export function stepFrom(scale, dir) {
  if (dir > 0) return STEPS.find((s) => s > scale + 1e-6) ?? STEPS[STEPS.length - 1];
  return [...STEPS].reverse().find((s) => s < scale - 1e-6) ?? STEPS[0];
}
/** How far a picture of this drawn size may be moved off centre: none along a side it fits. */
export function clampPan(dx, dy, dw, dh, W, H) {
  const mx = Math.max(0, (dw - W) / 2), my = Math.max(0, (dh - H) / 2);
  return { dx: Math.max(-mx, Math.min(mx, dx)), dy: Math.max(-my, Math.min(my, dy)) };
}
/** A new scale keeping the point under the pointer (px, py: from the view's centre) where it is. */
export function zoomAt(pan, from, to, px, py) {
  const k = to / from;
  return { dx: px - (px - pan.dx) * k, dy: py - (py - pan.dy) * k };
}
