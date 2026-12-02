// Finds what an agent's output points at: files (with a line), other terminals, web links and
// pull requests. Pure text in, candidates out; the caller checks which files exist and which
// addresses are live. No imports, so it runs under node for tests too.

// Characters a file name can hold (letters of any script, digits, and the usual punctuation).
const NAME = String.raw`[\p{L}\p{N}_@+$%&=~-][\p{L}\p{N}_.@+$%&=~-]*`;
// An optional root (C:\, C:/, /, ~/, ./, ../), then folders, then a name with an extension,
// then an optional :line, :line:col or :line-line, or #L12.
const PATH = new RegExp(
  String.raw`(?<![\p{L}\p{N}_./\\:-])` +
  String.raw`((?:[A-Za-z]:[\\/]|~[\\/]|\.{1,2}[\\/]|[\\/])?(?:${NAME}[\\/])*${NAME}\.[A-Za-z][A-Za-z0-9]{0,9})` +
  String.raw`(?:(?::|#L|, line )(\d{1,6})(?:(?::|-L?)(\d{1,6}))?)?` +
  String.raw`(?![\p{L}\p{N}_/\\])`,
  "gu");
const URL_RE = /\bhttps?:\/\/[^\s<>"'`⧉）」』]+/g;
const PR_RE = /\b(?:PR|pull request|pull|issue|Issue)\s*#(\d{1,6})\b|\bgithub\.com\/[\w.-]+\/[\w.-]+\/(?:pull|issues)\/(\d+)/g;
const ADDR_RE = /(?<![\p{L}\p{N}_./\\-])((?:[\w-]+\/)?t\d[0-9a-z]{0,4})(?![\p{L}\p{N}_/\\-])/gu;
// Well-known files without an extension (or that are only an extension), with an optional folder
// and :line. Case matters: "license" in a sentence is a word, "LICENSE" is the file.
const NAMED = new RegExp(
  String.raw`(?<![\p{L}\p{N}_.\\/:-])((?:[A-Za-z]:[\\/]|~[\\/]|\.{1,2}[\\/]|[\\/])?(?:${NAME}[\\/])*` +
  String.raw`(?:Dockerfile|Containerfile|Makefile|GNUmakefile|Justfile|Rakefile|Gemfile|Procfile|Jenkinsfile|Vagrantfile|Brewfile|LICENSE|COPYING|NOTICE|CODEOWNERS|` +
  String.raw`\.gitignore|\.gitattributes|\.dockerignore|\.editorconfig|\.npmrc|\.nvmrc|\.env|\.env\.local|\.prettierrc|\.eslintrc))` +
  String.raw`(?::(\d{1,6}))?(?![\p{L}\p{N}_./\\-])`,
  "gu");

// Extensions that look like files but are mostly something else in prose.
const NOT_FILES = new Set(["e.g", "i.e", "etc", "vs", "a.m", "p.m"]);
const VERSION = /^v?\d+(\.\d+)+$/;

const trimUrl = (u) => u.replace(/[).,;:!?\]}'"。，、；：！？]+$/, "");

/**
 * Candidates in `text`, newest (lowest on screen) first, each once:
 *   { kind: "file", raw, path, line, endLine }
 *   { kind: "url", url }
 *   { kind: "pr", number }
 *   { kind: "address", address }
 */
export function extractRefs(text) {
  const lines = (text ?? "").split(/\r?\n/);
  const out = [];
  const seen = new Set();
  const add = (key, ref) => { if (!seen.has(key)) { seen.add(key); out.push(ref); } };
  for (let i = lines.length - 1; i >= 0; i--) {
    let line = lines[i];
    const found = [];
    for (const m of line.matchAll(URL_RE)) {
      const url = trimUrl(m[0]);
      found.push({ at: m.index, key: "u:" + url, ref: { kind: "url", url } });
    }
    for (const m of line.matchAll(PR_RE)) {
      const n = Number(m[1] ?? m[2]);
      const issue = /^issue|\/issues\//i.test(m[0]) || m[0].includes("/issues/");
      found.push({ at: m.index, key: "p:" + n, ref: { kind: "pr", number: n, issue } });
    }
    // Paths and addresses inside a URL aren't separate references.
    line = line.replace(URL_RE, (u) => " ".repeat(u.length));
    for (const m of line.matchAll(PATH)) {
      const path = m[1];
      const base = path.split(/[\\/]/).pop();
      // No domain filter: "deploy.sh" and "Dockerfile.dev" are files, and a bare "example.com"
      // goes away when the caller checks that the file exists.
      if (NOT_FILES.has(base.toLowerCase()) || VERSION.test(path)) continue;
      const lineNo = m[2] ? Number(m[2]) : null;
      const end = m[3] && lineNo && Number(m[3]) >= lineNo && !m[0].includes(`:${m[2]}:${m[3]}`) ? Number(m[3]) : null;
      found.push({ at: m.index, key: "f:" + path.replace(/\\/g, "/").toLowerCase() + ":" + (lineNo ?? ""), ref: { kind: "file", raw: m[0], path, line: lineNo, endLine: end } });
    }
    for (const m of line.matchAll(NAMED)) {
      const lineNo = m[2] ? Number(m[2]) : null;
      found.push({ at: m.index, key: "f:" + m[1].replace(/\\/g, "/").toLowerCase() + ":" + (lineNo ?? ""), ref: { kind: "file", raw: m[0], path: m[1], line: lineNo, endLine: null } });
    }
    for (const m of line.matchAll(ADDR_RE)) found.push({ at: m.index, key: "a:" + m[1], ref: { kind: "address", address: m[1] } });
    // Right to left on a line, so "newest first" holds inside a line too.
    found.sort((a, b) => b.at - a.at);
    for (const f of found) add(f.key, f.ref);
  }
  return out;
}

/** Joins a found path to a folder; returns an absolute path with forward slashes. */
export function resolvePath(path, cwd, home) {
  let p = path.replace(/\\/g, "/");
  const h = (home ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
  if (p.startsWith("~/")) p = h + p.slice(1);
  else if (!/^[A-Za-z]:\//.test(p) && !p.startsWith("/")) p = (cwd ?? "").replace(/\\/g, "/").replace(/\/+$/, "") + "/" + p;
  // Fold ./ and ../
  const parts = [];
  for (const seg of p.split("/")) {
    if (seg === "." || (seg === "" && parts.length)) continue;
    if (seg === ".." && parts.length > 1) { parts.pop(); continue; }
    parts.push(seg);
  }
  return parts.join("/");
}

// Absolute folders in text: C:\a\b, C:/a/b, /c/a/b (Git Bash), ~/a/b.
const ABS_DIR = /(?:\b[A-Za-z]:[\\/]|(?<![\w.~])\/[a-z]\/|~[\\/])[^\s"'`<>|*?,;:()\[\]{}]+/g;

/**
 * Folders an agent works in, as the text shows them (paths it printed, `cd` targets), most
 * mentioned first: a relative path it prints is often relative to one of these, not to the
 * folder its terminal started in. Each folder brings its parents, up to `depth` levels.
 */
export function rootsIn(text, home, depth = 3) {
  const h = (home ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
  const count = new Map();
  for (const m of (text ?? "").matchAll(ABS_DIR)) {
    let p = m[0].replace(/\\/g, "/").replace(/[.\/]+$/, "");
    if (/^\/[a-z]\//.test(p)) p = p[1].toUpperCase() + ":" + p.slice(2);
    else if (p.startsWith("~/")) p = h + p.slice(1);
    // A trailing name with an extension is a file: keep its folder.
    const segs = p.split("/");
    if (/\.[A-Za-z][A-Za-z0-9]{0,9}$/.test(segs[segs.length - 1])) segs.pop();
    for (let i = 0; i <= depth && segs.length > 1; i++) {
      const dir = segs.join("/");
      if (dir.length <= 3 || dir.toLowerCase() === h.toLowerCase()) break;
      count.set(dir, (count.get(dir) ?? 0) + 1);
      segs.pop();
    }
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([d]) => d);
}
