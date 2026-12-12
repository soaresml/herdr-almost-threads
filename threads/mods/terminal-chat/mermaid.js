// Mermaid diagrams in the chat: a closed ```mermaid block drawn as a picture. mermaid/render.cjs
// (beautiful-mermaid in one file, built from threads/build/mermaid-entry.mjs) writes an SVG; it is
// run with node by its path, only for a diagram on screen that isn't made yet (main.js `tick`, which
// runs only while the chat shows). Each stays in data/terminal-chat/mermaid/<hash>.svg beside
// <hash>.json: { w, h }, or { error, ascii } when it can't be drawn (then the text shows).
// The block (a header with Show source, a click to enlarge) follows ChmaraX/herdr-chat (MIT,
// herdr-app/mods/chat/rich.js `mermaid`); mix comes from its host/mermaid.ts.

/** A part of a reply (parse.js splitMarkdown) that is a finished mermaid block. */
export const isMermaid = (p) => p?.code != null && /^mermaid$/i.test(String(p.lang ?? "")) && !p.open;

/** A text's file name: 64 bits of two hashes (FNV-1a and djb2), as base 36. */
export function mmdHash(s) {
  let a = 0x811c9dc5, b = 5381;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619) >>> 0;
    b = (Math.imul(b, 33) + c) >>> 0;
  }
  return a.toString(36).padStart(7, "0") + b.toString(36).padStart(7, "0");
}

const hex = (c) => {
  const m = /^#([0-9a-f]{6})/i.exec(String(c ?? ""));
  return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : null;
};
/** color-mix(in srgb, a p, b) with hex colours. */
export function mix(a, p, b) {
  const x = hex(a), y = hex(b);
  if (!x || !y) return a;
  return "#" + x.map((v, i) => Math.round(v * p + y[i] * (1 - p)).toString(16).padStart(2, "0")).join("");
}

/** The diagram's colours: its card's background, the code's text colour, the theme's accent. */
export const mmdColors = (bg, fg, accent, muted, border) =>
  ({ bg, fg, line: mix(fg, 0.5, bg), accent, muted, surface: mix(fg, 0.07, bg), border });

/** A diagram's size in the column: no wider than maxW nor taller than maxH, never enlarged. */
export function fitDiagram(w, h, maxW, maxH) {
  if (!(w > 0 && h > 0)) return { w: 0, h: 0 };
  const k = Math.min(1, maxW / w, maxH / h);
  return { w: Math.max(1, Math.floor(w * k)), h: Math.max(1, Math.floor(h * k)) };
}

/** A render's answer (<hash>.json) as an entry: { state: "ok", w, h } or { state: "text", error, ascii }. */
export function entryOf(json, path) {
  let r = null;
  try { r = JSON.parse(json); } catch { r = null; }
  if (r && r.w > 0 && r.h > 0) return { state: "ok", w: r.w, h: r.h, path };
  // beautiful-mermaid draws flowcharts, sequence, class, state and ER diagrams and XY charts.
  const kind = /Invalid mermaid header: "([\w-]+)/.exec(String(r?.error ?? ""))?.[1];
  const error = kind ? `${kind} diagrams aren't supported` : String(r?.error ?? "the diagram couldn't be read").split("\n")[0].slice(0, 160);
  return { state: "text", error, ascii: String(r?.ascii ?? "") };
}

/** The diagrams made or being made. io: { dir (absolute, "/"), script, exec, readText, writeText,
 *  mkdir, unlink }. */
export class Diagrams {
  constructor(io) { this.io = io; this.got = new Map(); this.queue = new Map(); this.busy = false; }

  /** A diagram's entry, or undefined when not asked for yet. */
  peek(source, colors) { return this.got.get(mmdHash(`${JSON.stringify(colors)}\n${source}`)); }

  /** A diagram's entry; one not made yet waits for `run` ({ state: "wait" }). */
  want(source, colors) {
    const h = mmdHash(`${JSON.stringify(colors)}\n${source}`);
    let e = this.got.get(h);
    if (!e) { e = { state: "wait" }; this.got.set(h, e); this.queue.set(h, { source, colors }); }
    return e;
  }

  get waiting() { return this.queue.size > 0 && !this.busy; }

  /** Makes what waits: from the files made before, else one node run for the lot (same colours). */
  async run() {
    if (this.busy) return false;
    this.busy = true;
    const io = this.io;
    try {
      while (this.queue.size) {
        const batch = [...this.queue.entries()];
        const key = JSON.stringify(batch[0][1].colors);
        const todo = [];
        for (const [h, it] of batch) {
          if (JSON.stringify(it.colors) !== key) continue;
          this.queue.delete(h);
          const old = await io.readText(`${io.dir}/${h}.json`).catch(() => null);
          if (old) this.got.set(h, entryOf(old, `${io.dir}/${h}.svg`));
          else todo.push([h, it]);
        }
        if (!todo.length) continue;
        await io.mkdir(io.dir).catch(() => null);
        for (const [h, it] of todo) await io.writeText(`${io.dir}/${h}.mmd`, it.source).catch(() => null);
        const job = `${io.dir}/job-${Date.now()}.json`;
        await io.writeText(job, JSON.stringify({ colors: todo[0][1].colors, items: todo.map(([h]) => ({ src: `${io.dir}/${h}.mmd`, out: `${io.dir}/${h}` })) })).catch(() => null);
        // A file run by its path, not a program passed inline: virus scanners flag those.
        const r = await io.exec("node", [io.script, job], { timeout: 30000 }).catch(() => null);
        for (const [h] of todo) {
          const json = await io.readText(`${io.dir}/${h}.json`).catch(() => null);
          this.got.set(h, json ? entryOf(json, `${io.dir}/${h}.svg`)
            : { state: "text", error: r ? "the diagram couldn't be drawn" : "drawing it needs Node.js", ascii: "" });
          io.unlink(`${io.dir}/${h}.mmd`).catch(() => null);
        }
        io.unlink(job).catch(() => null);
      }
    } finally { this.busy = false; }
    return true;
  }
}
