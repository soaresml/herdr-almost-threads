// The layout owns the mode. Standalone layouts without an option use Default.
import { LOOK } from "./look.js";
import { fontFrom } from "./rich.js";

export function resolveAppearance(s, mode, installed) {
  const base = LOOK.reading;
  const style = { ...base };
  if (mode === "terminal") {
    const { size, weight } = fontFrom(s);
    const family = s.font_family || "JetBrains Mono";
    Object.assign(style, { latin: family, cjk: family, code: family, tool: family, size, weight, cjkWeight: weight });
  } else {
    const available = (...names) => names.find((name) => installed.has(name)) ?? names.at(-1);
    style.latin = available(base.latin, "Helvetica Neue", "Geist");
    style.cjk = available(base.cjk, "Microsoft JhengHei UI", "PingFang TC", "Noto Sans CJK TC", style.latin);
    style.code = available(base.code, base.tool);
    if (style.cjk !== base.cjk) style.cjkWeight = base.weight;
  }
  return { ...style, line: Math.round(style.size * style.leading * 100) / 100, key: JSON.stringify(style) };
}

// Only the chat in Threads dark gets these reading surfaces. Other themes
// keep their own foreground / background pairs, especially on light canvases.
export function chatTheme(t) {
  const { text, canvas, bubble } = LOOK.reading;
  return t.canvas?.toLowerCase() === "#111113"
    ? { ...t, canvas, messageText: text, messageBubble: bubble }
    : { ...t, messageText: t.foreground, messageBubble: t.popover };
}

// One native TextView has one family. Keep a whole paragraph, table or list
// together so selection, links and Markdown layout still work.
const CJK = /[\p{Script=Han}\u3100-\u312f\u3000-\u303f\uff01-\uff60]/u;
export function messageFont(text, style) {
  return CJK.test(text) ? { family: style.cjk, weight: style.cjkWeight }
    : { family: style.latin, weight: style.weight };
}

// Keep the outer limit and its two inner gutters distinct. Narrow panes only
// pay the gutters once, even when the composer and the timeline share a column.
export function readingColumn(pane) {
  const { width, inset } = LOOK.reading;
  const pad = pane < 520 ? 12 : inset;
  return { inset: pad, w: Math.max(200, Math.min(width, pane) - 2 * pad) };
}
