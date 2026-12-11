// The source of threads-chat's mermaid/render.cjs: turns mermaid blocks into SVG files the chat shows
// with image(). Herdr draws SVG without a browser, so the SVG has no CSS variables, color-mix() or web
// fonts (flattenSvg). Built into one file, with beautiful-mermaid (MIT) and what it uses (elkjs
// EPL-2.0, entities BSD-2-Clause; their licenses are in mermaid/LICENSES.txt):
//   npm install beautiful-mermaid@1.1.3 esbuild   (in an empty folder)
//   esbuild mermaid-entry.mjs --bundle --minify --platform=node --format=cjs --outfile=render.cjs
// flattenSvg, resolve, mix and svgColors are adapted from ChmaraX/herdr-chat (MIT, host/mermaid.ts).
//
// node render.cjs <job.json>
//   job: { colors: { bg, fg, line, accent, muted, surface, border }, items: [{ src, out }] }
//   src is a .mmd file; writes out.svg, then out.json: { w, h } or { error, ascii }.
import { readFileSync, writeFileSync } from "node:fs";
import { renderMermaidSVG, renderMermaidASCII } from "beautiful-mermaid";

const MAX_SOURCE = 32 * 1024;

const parseHex = (c) => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(c).trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((x) => x + x).join("") : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
const toHex = (rgb) => "#" + rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
/** color-mix(in srgb, A p%, B) with hex colors. */
const mix = (a, p, b) => {
  const x = parseHex(a);
  const y = parseHex(b);
  return x && y ? toHex(x.map((v, i) => v * p + y[i] * (1 - p))) : a;
};

const closeParen = (s, open) => {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === "(") depth++;
    else if (s[i] === ")" && --depth === 0) return i;
  }
  return -1;
};
const args = (s) => {
  const out = [];
  let depth = 0;
  let cur = "";
  for (const c of s) {
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (c === "," && depth === 0) { out.push(cur.trim()); cur = ""; } else cur += c;
  }
  out.push(cur.trim());
  return out;
};

/** Resolves var() and color-mix() in a CSS value. */
function resolve(value, vars, depth = 0) {
  if (depth > 20) return value;
  let s = value;
  for (;;) {
    const i = s.search(/\b(var|color-mix)\(/);
    if (i < 0) return s;
    const fn = s.startsWith("var(", i) ? "var" : "color-mix";
    const open = i + fn.length;
    const close = closeParen(s, open);
    if (close < 0) return s;
    const inner = s.slice(open + 1, close);
    let rep;
    if (fn === "var") {
      const [name, ...fb] = args(inner);
      const v = vars.get(name);
      rep = v !== undefined ? resolve(v, vars, depth + 1) : fb.length ? resolve(fb.join(","), vars, depth + 1) : "none";
    } else {
      const [, a = "", b = ""] = args(inner).map((x) => resolve(x, vars, depth + 1));
      const pa = /^(.*?)\s+([\d.]+)%$/.exec(a);
      rep = mix(pa ? pa[1].trim() : a, pa ? Number(pa[2]) / 100 : 0.5, b.replace(/\s+[\d.]+%$/, "").trim());
    }
    s = s.slice(0, i) + rep + s.slice(close + 1);
  }
}

/** beautiful-mermaid's SVG, drawable without a browser. */
export function flattenSvg(svg, bg) {
  const vars = new Map();
  const collect = (decls) => {
    for (const d of decls.split(";")) {
      const m = /^\s*(--[\w-]+)\s*:\s*([\s\S]+?)\s*$/.exec(d);
      if (m) vars.set(m[1], m[2]);
    }
  };
  const root = /<svg\b[^>]*>/.exec(svg);
  if (!root) throw new Error("no <svg> element");
  collect(/ style="([^"]*)"/.exec(root[0])?.[1] ?? "");
  for (const m of svg.matchAll(/<style>([\s\S]*?)<\/style>/g)) {
    for (const r of m[1].matchAll(/(?:^|\})\s*svg\s*\{([^}]*)\}/g)) collect(r[1].replace(/\/\*[\s\S]*?\*\//g, ""));
  }
  const newRoot = root[0].replace(/ style="[^"]*"/, "").replace(/<svg\b/, '<svg font-family="sans-serif"');
  let out = svg.slice(0, root.index) + newRoot + svg.slice(root.index + root[0].length);
  out = out.replace(/<style>([\s\S]*?)<\/style>/g, (_, css) => {
    const rules = css
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/@import\s+url\([^)]*\)\s*;?/g, "")
      .replace(/(^|\})\s*svg\s*\{[^}]*\}/g, "$1")
      .replace(/font-family:\s*([^;}]*)/g, (_m, v) => `font-family: ${/mono/i.test(v) ? "monospace" : "sans-serif"}`)
      .replace(/:\s*([^;{}]*\b(?:var|color-mix)\([^;{}]*)/g, (_m, v) => `: ${resolve(v, vars)}`);
    return `<style>${rules.replace(/\n\s*\n/g, "\n")}</style>`;
  });
  out = out.replace(/"([^"]*\b(?:var|color-mix)\([^"]*)"/g, (_, v) => `"${resolve(v, vars)}"`);
  out = out.replace(/font-family="[^"]*"/g, (m) => (/mono/i.test(m) ? 'font-family="monospace"' : 'font-family="sans-serif"'));
  const vb = /viewBox="([\d.\s-]+)"/.exec(newRoot)?.[1]?.trim().split(/\s+/).map(Number);
  if (vb && vb.length === 4) out = out.replace(/(<\/style>)/, `$1\n<rect x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}" fill="${bg}"/>`);
  if (/\b(var|color-mix)\(|<foreignObject/i.test(out)) throw new Error("the SVG still needs a browser");
  return { svg: out, w: vb?.[2] ?? 0, h: vb?.[3] ?? 0 };
}

function render(source, colors) {
  if (source.length > MAX_SOURCE) return { error: `diagram too large (${Math.round(source.length / 1024)} KiB)` };
  let error;
  try {
    return flattenSvg(renderMermaidSVG(source, { ...colors, font: "sans-serif" }), colors.bg);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  let ascii = "";
  try { ascii = renderMermaidASCII(source); } catch { ascii = ""; }
  return { error, ascii };
}

const job = JSON.parse(readFileSync(process.argv[2], "utf8"));
for (const it of job.items ?? []) {
  let r;
  try { r = render(readFileSync(it.src, "utf8").replace(/\r\n?/g, "\n"), job.colors ?? {}); } catch (e) { r = { error: String(e?.message ?? e), ascii: "" }; }
  if (r.svg) writeFileSync(`${it.out}.svg`, r.svg);
  writeFileSync(`${it.out}.json`, JSON.stringify(r.svg ? { w: r.w, h: r.h } : { error: r.error, ascii: r.ascii }));
}
