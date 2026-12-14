// Chat mode: text helpers any agent's timeline uses (paths, durations, Markdown parts, code
// colouring). No imports, so `node tests/chat.test.mjs` can load it.

/** A path as the chat shows it: inside the folder, from there; else its last two parts. */
export function shortPath(p, cwd) {
  const norm = (x) => String(x ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
  const a = norm(p), c = norm(cwd);
  if (c && a.toLowerCase().startsWith(c.toLowerCase() + "/")) return a.slice(c.length + 1);
  const parts = a.split("/");
  return parts.length > 2 ? parts.slice(-2).join("/") : a;
}
export const baseName = (p) => String(p ?? "").replace(/[\\/]+$/, "").split(/[\\/]/).pop();

/** 72000 -> "1m 12s" (a finished turn); with `clock`, "1:12" (a running one). */
export function duration(ms, clock = false) {
  const s = Math.max(0, Math.round((ms ?? 0) / 1000));
  if (clock) return s < 3600 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m${s % 60 ? ` ${s % 60}s` : ""}`;
  return `${Math.floor(s / 3600)}h ${Math.floor(s / 60) % 60}m`;
}

/** A tool card row's mark: "ok", "fail" (with the exit code or the error's first line), "run"
 *  while its turn runs, "stop" when the turn ended with no result, "declined" when turned down. */
export function toolState(tool, live) {
  if (tool.status === "running") return { state: live ? "run" : "stop", note: "" };
  if (tool.status === "ok") return { state: "ok", note: "" };
  if (tool.status === "denied") return { state: "declined", note: "declined" };
  const first = (tool.output?.lines ?? []).map((l) => String(l).trim()).find(Boolean) ?? "";
  const code = /^Exit code (\d+)/i.exec(first);
  return { state: "fail", note: code ? `exit ${code[1]}` : first.length > 48 ? `${first.slice(0, 47)}…` : first || "error" };
}

/** How long a tool took: "0.3s" under a minute, else as duration(); "" while it runs. */
export function toolTime(tool) {
  if (!tool.at || !tool.end) return "";
  const ms = Math.max(0, tool.end - tool.at);
  return ms < 60000 ? `${(ms / 1000).toFixed(1)}s` : duration(ms);
}

/** A reply's text as Markdown parts and fenced code blocks (each drawn as its own block). */
export function splitMarkdown(text) {
  const parts = [];
  const lines = String(text ?? "").replace(/\r\n?/g, "\n").split("\n");
  let md = [], code = null;
  const flush = () => { const s = md.join("\n").trim(); if (s) parts.push({ md: s }); md = []; };
  for (const line of lines) {
    const fence = /^\s*(```+|~~~+)\s*([\w+#.-]*)\s*$/.exec(line);
    if (code) {
      if (fence && fence[1][0] === code.mark[0] && fence[1].length >= code.mark.length && !fence[2]) { parts.push({ code: code.lines.join("\n"), lang: code.lang }); code = null; }
      else code.lines.push(line);
    } else if (fence) { flush(); code = { mark: fence[1], lang: fence[2] || "", lines: [] }; }
    else md.push(line);
  }
  if (code) parts.push({ code: code.lines.join("\n"), lang: code.lang, open: true });
  flush();
  return parts;
}

// ---------------------------------------------------------------------------------------------
// Code colouring: a few token kinds per line, enough to read code (Herdr's TextView has none)

const KEYWORDS = new Set(("as async await break case catch class const continue def default del do elif else enum export extends false " +
  "finally fn for from func function go if impl import in interface is lambda let loop match mod module mut new nil none not null " +
  "of or package pass pub raise return self static struct super switch this throw true try type typeof undefined use var void " +
  "where while with yield and None True False param foreach elseif fi then esac local echo").split(" "));
const TOKEN = /(\/\/.*$|#(?![\w{[]).*$|--\s.*$|\/\*.*?\*\/|"(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?|`(?:[^`\\]|\\.)*`?|\b\d[\d_.xXa-fA-F]*\b|\b[A-Za-z_$][\w$]*\b(?=\s*\()|\b[A-Za-z_$][\w$]*\b)/g;
const HASH_COMMENT = /^(py|python|sh|bash|zsh|shell|ps1|powershell|pwsh|rb|ruby|yaml|yml|toml|r|perl|pl|make|makefile|dockerfile|conf|ini)$/i;
/** Language-less fences and prose need no syntax colouring. */
export const plainCode = (lang) => /^(|text|txt|plain|plaintext|markdown|md)$/i.test(String(lang ?? "").trim());

/** One line of code as [{ text, kind }] runs: kind keyword | string | comment | number | function | null. */
export function colorLine(line, lang = "") {
  const out = [];
  let at = 0;
  const hash = HASH_COMMENT.test(lang) || !lang;
  const s = String(line ?? "");
  for (const m of s.matchAll(TOKEN)) {
    const t = m[0];
    let kind = null;
    if (t.startsWith("//") || t.startsWith("/*") || (t.startsWith("--") && /^(sql|lua|hs|haskell)$/i.test(lang))) kind = "comment";
    else if (t.startsWith("#")) kind = hash ? "comment" : null;
    else if (t.startsWith("--")) continue;
    else if (/^["'`]/.test(t)) kind = "string";
    else if (/^\d/.test(t)) kind = "number";
    else if (KEYWORDS.has(t)) kind = "keyword";
    else if (/^\s*\(/.test(s.slice(m.index + t.length))) kind = "function";
    if (!kind) continue;
    if (m.index > at) out.push({ text: s.slice(at, m.index), kind: null });
    out.push({ text: t, kind });
    at = m.index + t.length;
  }
  if (at < s.length) out.push({ text: s.slice(at), kind: null });
  return out;
}

/** Soft rows for highlighted code. A flex row of coloured runs cannot wrap a long token
 *  by itself. Keep the runs' colour across breaks and leave the source untouched for Copy. */
export function codeRows(line, lang, columns) {
  const rows = [[]];
  const runs = plainCode(lang) ? [{ text: line }] : colorLine(line, lang);
  let used = 0;
  for (const run of runs) {
    let part = "";
    for (const c of run.text) {
      const n = c.codePointAt(0);
      const width = n >= 0x1100 && (n <= 0x11ff || n >= 0x2e80) ? 2 : 1;
      if (used + width > columns && used) {
        if (part) rows.at(-1).push({ kind: run.kind, text: part });
        rows.push([]);
        part = ""; used = 0;
      }
      part += c; used += width;
    }
    if (part) rows.at(-1).push({ kind: run.kind, text: part });
  }
  return rows;
}

/** Keep a minified file from building millions of native elements in one virtual item.
 *  The original code remains on the reply for Copy, including tabs and hidden rows. */
export function codePreview(code, lang, columns, most = 80) {
  const source = String(code);
  const lines = source.slice(0, 65536).replace(/\t/g, "  ").split("\n");
  const rows = [];
  let remaining = 4096;
  for (const line of lines.slice(0, most)) {
    const limit = Math.min(16384, (320 - rows.length) * columns);
    if (!limit) return { rows, clipped: true };
    const prefix = line.slice(0, limit).replace(/[\uD800-\uDBFF]$/, "");
    let indent = false;
    for (const runs of codeRows(prefix, lang, columns)) {
      remaining -= runs.length;
      if (rows.length >= 320 || remaining < 0) return { rows, clipped: true };
      rows.push({ runs, indent });
      indent = true;
    }
    if (line.length > prefix.length) return { rows, clipped: true };
  }
  return { rows, clipped: source.length > 65536 || lines.length > most };
}
