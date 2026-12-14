// Reading a Claude Code session log a piece at a time. A log can pass 100 MB, and Herdr can only
// read a whole file (readTextFile stops at 1 MiB), so a small helper program reads a byte range:
// node, else Python, else PowerShell on Windows (found once, at the first read). It returns whole
// lines only, with pasted images' data emptied out (the chat shows a chip for them). The view
// keeps where the loaded part starts and ends, reads only what was added at the end, and reads
// earlier parts when the person scrolls up.
import { exec, readTextFile, appHome, home, window } from "herdr";
import { readdir } from "fs/promises";
import { projectSlug, parseLines } from "./parse.js";

const CHUNK = 1 << 20;          // 1 MiB a read
const MOST = 6 << 20;           // a single line longer than this is skipped (exec output stops at 8 MiB)
// The helpers are files beside this one (read.cjs, read.py, read.ps1), run by their path: a long
// program passed inline (node -e) is the kind of command virus scanners flag.
const HERE = () => `${appHome().replace(/\\/g, "/")}/mods/terminal-chat/providers/claude`;

// Found once and kept; only a found helper is kept: a search still running when the mod reloads
// belongs to the stopped build and never ends, and this module can outlive that build.
let tool = null;          // { name, run(args) }

async function works(cmd, args, want = "ok") {
  try { const r = await exec(cmd, args, { timeout: 8000 }); return r.code === 0 && r.stdout.trim() === want; } catch { return false; }
}

/** The helper to read with, found once: node, python3, python, then PowerShell on Windows. */
async function helper() {
  if (tool) return tool;
  return (async () => {
    const dir = HERE();
    if ((await exec("node", ["--version"], { timeout: 8000 }).catch(() => null))?.code === 0) return (tool = { name: "node", run: (a) => exec("node", [`${dir}/read.cjs`, ...a], { timeout: 20000 }) });
    for (const py of ["python3", "python"]) {
      if (await works(py, ["-c", "print('ok')"])) return (tool = { name: py, run: (a) => exec(py, [`${dir}/read.py`, ...a], { timeout: 20000 }) });
    }
    if (window()?.platform === "windows") {
      return (tool = { name: "powershell", run: (a) => exec("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", `${dir}/read.ps1`, ...a], { timeout: 20000 }) });
    }
    return { name: null, run: async () => ({ code: 1, stdout: "", stderr: "no helper" }) };
  })();
}

/** One range read: { size, from, to, records } (from/to: the bytes of the whole lines read). */
async function readRange(path, mode, a, b) {
  const h = await helper();
  for (let max = CHUNK; max <= MOST; max *= 2) {
    const r = await h.run([path, mode, String(a), String(b), String(max)]).catch(() => null);
    if (r?.code !== 0) return null;
    const nl = r.stdout.indexOf("\n");
    const [size, from, to] = r.stdout.slice(0, nl).trim().split(" ").map(Number);
    if (!Number.isFinite(size)) return null;
    // A part with no whole line (one long line): read more, unless there is nothing more.
    const atEdge = mode === "after" ? to > from || a + max >= size : to > from || (mode === "tail" ? size <= max : b <= max);
    if (atEdge || max * 2 > MOST) return { size, from, to, records: parseLines(r.stdout.slice(nl + 1)) };
  }
  return null;
}

/** Where a running Claude Code keeps its session: ~/.claude/sessions/<pid>.json names it.
 *  `known`: the session found last time; while the file still names it, nothing else is read. */
export async function findSession(pid, known = null, cwd = null) {
  if (!pid) return null;
  const root = `${home()}/.claude`;
  const text = await readTextFile(`${root}/sessions/${pid}.json`).catch(() => null);
  let s = null;
  try { s = text ? JSON.parse(text) : null; } catch { s = null; }
  // Claude started by a shell the terminal still names as its program (powershell -Command
  // claude): no file under the shell's pid. Then the one Claude whose folder is the terminal's;
  // with two in that folder, none (better no conversation than another one).
  if (!s?.sessionId && cwd) {
    const norm = (x) => String(x ?? "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
    const found = [];
    for (const name of (await readdir(`${root}/sessions`).catch(() => [])) ?? []) {
      if (!/^\d+\.json$/.test(name)) continue;
      try { const x = JSON.parse(await readTextFile(`${root}/sessions/${name}`)); if (x?.sessionId && norm(x.cwd) === norm(cwd)) found.push(x); } catch { /* not ours */ }
    }
    if (found.length === 1) s = found[0];
  }
  if (!s?.sessionId) return null;
  if (known?.path && known.id === s.sessionId) return known;
  const dir = `${root}/projects/${projectSlug(s.cwd)}`;
  let path = `${dir}/${s.sessionId}.jsonl`;
  let names = await readdir(dir).catch(() => null);
  if (!names?.includes(`${s.sessionId}.jsonl`)) {
    // Not under its starting folder's name: look through the projects once.
    path = null;
    for (const d of (await readdir(`${root}/projects`).catch(() => [])) ?? []) {
      names = await readdir(`${root}/projects/${d}`).catch(() => null);
      if (names?.includes(`${s.sessionId}.jsonl`)) { path = `${root}/projects/${d}/${s.sessionId}.jsonl`; break; }
    }
  }
  return { id: s.sessionId, cwd: s.cwd ?? null, name: s.name ?? null, path, dir: path ? path.slice(0, path.lastIndexOf("/")) : dir };
}

/** One session's log as loaded so far. */
export class Log {
  constructor(path) {
    this.path = path;
    this.records = [];
    this.start = null;    // byte where the loaded part starts (0: the whole log is in)
    this.end = null;      // byte after its last whole line
    this.size = 0;
    this.prepended = 0;   // loading history leaves the cursor at the tail unchanged
  }

  /** The last part of the log, the first time. */
  async open() {
    const r = await readRange(this.path, "tail", 0, 0);
    if (!r) throw new Error("Couldn't open the conversation log");
    Object.assign(this, { prepended: 0, records: r.records, start: r.from, end: r.to, size: r.size });
    return true;
  }

  /** What was added since the last read; true when something was. */
  async more() {
    if (this.end == null) return this.open();
    const r = await readRange(this.path, "after", this.end, 0);
    if (!r) throw new Error("Couldn't read the conversation log");
    // A smaller file is a new one (rewritten): start over.
    if (r.size < this.end) return this.open();
    this.size = r.size;
    if (r.to <= this.end) return false;
    this.records.push(...r.records);
    this.end = r.to;
    return true;
  }

  /** The part before what is loaded; the number of records added at the front. */
  async older() {
    if (!this.start) return 0;
    const r = await readRange(this.path, "before", 0, this.start);
    if (!r) return 0;
    this.records.unshift(...r.records);
    this.prepended += r.records.length;
    this.start = r.from;
    return r.records.length;
  }
}

export const helperName = () => tool?.name ?? null;
