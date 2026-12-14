// Herdr's lazy rows cannot dispatch individual TextView clicks. Keep web links inline and
// give the list its own file targets, one clickable row per unique location in a message.
import { plainMd } from "./rich.js";

const slash = (s) => String(s ?? "").replace(/\\/g, "/");
const drive = /^[a-z]:\//i;
const unsafe = (s) => !s || /^\/\//.test(s) || /[:<>"|?*\x00-\x1f\x7f]/.test(s.replace(drive, "")) ||
  /(?:^|\/)(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|\/|$)/i.test(s);

export function resolveFile(path, cwd, home) {
  let p = slash(path);
  if (unsafe(p)) return null;
  const base = slash(cwd);
  // Git Bash prints Windows drive paths as /c/...; preserve actual POSIX paths on Unix.
  if (drive.test(base) && /^\/[a-z]\//i.test(p)) p = p[1].toUpperCase() + ":" + p.slice(2);
  if (p.startsWith("~/")) { if (!home) return null; p = slash(home) + p.slice(1); }
  else if (!drive.test(p) && !p.startsWith("/")) { if (!base) return null; p = base + "/" + p; }
  if (unsafe(p) || (!drive.test(p) && (!p.startsWith("/") || drive.test(base)))) return null;
  const root = drive.test(p) ? p.slice(0, 3) : "/";
  const parts = [];
  for (const part of p.slice(root.length).split("/")) {
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  }
  return parts.length ? root + parts.join("/") : null;
}

// Never hand an executable or arbitrary URI to the system. Other files are revealed instead.
export function standaloneOpen(path, platform) {
  const doc = /\.(?:md|markdown|html?|txt|pdf|png|jpe?g|gif|webp|bmp|json|log)$/i.test(path);
  if (platform === "windows") {
    const p = path.replace(/\//g, "\\");
    return ["explorer.exe", doc ? [p] : ["/select,", p]];
  }
  if (platform === "macos") return ["open", doc ? [path] : ["-R", path]];
  return ["xdg-open", [doc ? path : path.slice(0, path.lastIndexOf("/")) || "/"]];
}

function target(raw, md) {
  let p = raw;
  if (md) p = p.replace(/\s+["'][^"']*["']$/, "").replace(/^<(.*)>$/, "$1").replace(/\\([()])/g, "$1");
  if (md) p = p.replace(/#(?!L\d).*$/, "");
  const uri = /^file:/i.test(p);
  if (uri && !/^file:\/\/(?:localhost)?\/(?!\/)/i.test(p)) return null;
  if (uri) p = p.replace(/^file:\/\/(?:localhost)?/i, "");
  if (md || uri) {
    try { p = decodeURIComponent(p); } catch { return null; }
  }
  p = slash(p).replace(/^\/([A-Za-z]:\/)/, "$1");
  // Bare web addresses in prose or a Markdown destination aren't project-relative files.
  if (/^(?:www\.|[\w.-]+\.(?:com|net|org|edu|gov|dev|io|ai|co|tw)(?:\/|$))/i.test(p)) return null;
  const ref = /(?::|#L)([1-9]\d{0,6})(?:(:|-L?)([1-9]\d{0,6}))?$/.exec(p);
  if (ref) p = p.slice(0, ref.index);
  if (!md && /^\.+[a-z0-9]+$/i.test(p)) return null;
  if (!md && /^v?\d+(?:\.\d+)+(?:\b|[-.])/i.test(p) && !p.includes("/")) return null;
  if (!md && /^(?:node|vue|next|nuxt|react|angular|express|three|d3)\.js$/i.test(p)) return null;
  if (unsafe(p) || p.length > 2048 || !/\.[a-z][a-z0-9]{0,14}$/i.test(p)) return null;
  if (!md && !p.includes("/") && !/\.(?:md|markdown|html?|txt|pdf|png|jpe?g|svg|webp|js|jsx|ts|tsx|mjs|cjs|css|json|ya?ml|toml|xml|py|rs|sh|ps1|log|go|java|c|cpp|cs|rb|php|sql)$/i.test(p)) return null;
  const line = ref ? Number(ref[1]) : null;
  return { path: p, line, endLine: ref && ref[2] !== ":" && +ref[3] >= line ? +ref[3] : null };
}

// Consume existing links, URLs and inline code as a whole before looking for bare paths.
// Quoted paths, code spans and Markdown destinations allow spaces and parentheses.
const TOKENS = new RegExp([
  /(!?\[([^[\]\n]*)\]\(((?:[^()\n]|\([^()\n]*\))*)\))/.source, // anchor, label, destination
  /!?\[[^[\]\n]*\]\[[^[\]\n]*\]|(?:https?:\/\/|www\.|file:\/\/)[^\s<>`，。；、]+|<[^>\n]+>/.source,
  String.raw`(\x60+)([^\x60\n]*)\4|(["'])([^"'\n]+)\6`, // code span or quoted name
  // A drive prefix lets us recognize an unquoted path with spaces up to the file extension.
  /(?<![\p{L}\p{N}_./\\:-])(?:@?[a-z]:[\\/][^:"'`<>|?*\n,;，；。！？、]{1,512}?\.[a-z][a-z0-9]{0,14}(?![\w/\\-]|\.[\p{L}\p{N}_-])|[\p{L}\p{N}_./\\+@%~=-]+)(?:(?::|#L)\d+(?:(?::|-L?)\d+)?)?/.source,
].join("|"), "giu");

const DEF = /^ {0,3}\[([^\]]+)\]:\s+(.+)$/;
const REF = /^\[([^\]]+)\]\[([^\]]*)\]$/;
const refName = (s) => s.trim().toLowerCase().replace(/\s+/g, " ");

function scan(text, user) {
  const files = [], seen = new Set(), defs = new Map();
  const lines = text.split(/\r\n?|\n/);
  const remember = (f) => {
    const path = f.path.replace(/^\.\//, "");
    const key = JSON.stringify([drive.test(path) ? path.toLowerCase() : path, f.line, f.endLine]);
    if (!seen.has(key)) { seen.add(key); files.push(f); }
  };
  // Exclude fenced examples both from discovery and from reference definitions.
  let fence = null;
  const skip = new Set();
  lines.forEach((line, i) => {
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence || mark) {
      if (!fence) fence = mark;
      else if (mark?.[0] === fence[0] && mark.length >= fence.length) fence = null;
      skip.add(i);
      return;
    }
    const def = DEF.exec(line);
    if (def) {
      const local = target(def[2].trim(), true);
      if (local) { defs.set(refName(def[1]), local); lines[i] = ""; }
      skip.add(i);
    }
  });
  const prose = lines.map((line, i) => {
    if (skip.has(i) || (!line.includes(".") && !defs.size)) return line;
    let at = 0, out = "";
    // QuickJS recompiles a complex Unicode pattern when matchAll clones it for each line.
    TOKENS.lastIndex = 0;
    let m;
    while ((m = TOKENS.exec(line))) {
      const [full, anchor, label, href, code, body, quote, quoted] = m;
      if (full.startsWith("!") || /^(?:https?:\/\/|www\.|<)/i.test(full)) continue;
      const ref = !anchor && full.startsWith("[") && REF.exec(full);
      const raw = href ?? body ?? quoted ?? full.replace(/\.+$/, "").replace(/^@/, "");
      if (!ref && !raw.includes(".")) continue;
      if (code && /\s/.test(raw) && !/^(?:[a-z]:[\\/]|[~.]?[\\/])/i.test(raw)) continue;
      if (!anchor && !ref && !code && !quote && !/[\\/]/.test(raw) &&
          (raw.includes("=") || /^\s*(?:\(|=)/.test(line.slice(m.index + full.length)))) continue;
      const f = ref ? defs.get(refName(ref[2] || ref[1])) : target(raw, !!anchor);
      if (!f) continue;
      remember(f);
      // Keep bare paths and code as written. Strip only the non-functional link destination.
      if (anchor || ref) {
        out += line.slice(at, m.index) + ((ref ? ref[1] : label) || f.path);
        at = m.index + full.length;
      }
    }
    return out + line.slice(at);
  });
  const markdown = user ? plainMd(text) : prose.join("\n");
  return { markdown: !user && defs.size ? markdown.trimEnd() : markdown, files };
}

export const fileLinks = (text) => scan(text, false);
export const userFileLinks = (text) => scan(text, true);

/** Discover paths newest first, at the same pace as virtual-list measurement. Each log
 *  refresh rebuilds the rows, so cache by stable item key and verify the original text. */
export function withFileRows(items, index, budget) {
  const result = [];
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i], user = item.kind === "user";
    const text = user ? item.r.text : item.md;
    if ((user || item.kind === "md") && text?.includes(".")) {
      let hit = index.get(item.key);
      if (hit?.text !== text) {
        if (budget <= 0) { result.push(item); continue; }
        budget--;
        const { markdown, files } = scan(text, user);
        hit = { text, markdown, files };
        index.set(item.key, hit);
      }
      if (!user) item.md = hit.markdown;
      for (let j = hit.files.length - 1; j >= 0; j--) {
        result.push({ kind: "file", key: `file|${item.key.slice(item.key.indexOf("|") + 1)}:${j}`, file: hit.files[j] });
      }
    }
    result.push(item);
  }
  return result.reverse();
}
