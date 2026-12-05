// The Files tab's tree: the thread's project folder, with search, Git marks and live refresh.
// Adapted from huntaway-files' panel (herdr-huntaway, Apache 2.0) for threads:
//  - it shows the current thread's folder (where its agent works), not whichever terminal has focus;
//  - a file opens in this tab's preview (beside the tree, or in its place when the panel is
//    narrow), never in a tab of its own: in threads a tab is a thread;
//  - Alt+click, and Mention in the menu, put the path in the thread agent's prompt;
//  - the file the preview shows is revealed (its folders opened) and lit in the tree;
//  - flat like the other panel tabs: no glass, no rounded frame, no change summary (Changes has it).
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, Scrollbar, VirtualListScrollHandle, v_virtual_list } from "gpui-base";
import { spaces, watchFolder, shared, openOverlay, notify, machines, layout, terminals, window } from "herdr";
import { norm, join, dirname, basename, key, contains, relative, display, homeDir, compareEntries, isRoot } from "./lib/paths.js";
import { listFolders, fileTimes, fileIndex, rank, gitTop, gitStatus, gitLines, openDefault, download, MAX_PER_FOLDER } from "./lib/system.js";
import { menuHeight } from "./menu.js";
import { MOD, REQUEST, icon, iconButton, fileLook, markColor, MARK_LABEL } from "./lib/ui.js";
import { currentThread, threads, find } from "./model.js";
import { insertText, mentionText, inThreads } from "./actions.js";

const ROW = 26, INDENT = 14;
const NOISE = new Set([".git", ".DS_Store", "Thumbs.db", "desktop.ini"]);
// Hidden items, shown only when asked for: dot names and Windows' own `$` and System Volume
// Information folders.
const isHidden = name => name.startsWith(".") || name.startsWith("$") || name.toLowerCase() === "system volume information";
const hiddenPath = rel => rel.split("/").some(isHidden);
const PRIORITY = { C: 6, D: 5, M: 4, R: 3, A: 2, U: 1 };
const SNAPS = 8; // folders whose last listing is kept, to show at once when switched back to
// Folders of build output and dependencies (lib/system.js SKIP, which search leaves out): a change
// in one doesn't read git again. threads-changes/main.js has the same list.
const SKIP = new Set(["node_modules", ".git", ".hg", ".svn", "dist", "build", "out", "target", ".next", ".nuxt", ".turbo",
  ".cache", "__pycache__", ".venv", "venv", ".gradle", ".idea", "vendor", "coverage", ".pytest_cache", ".mypy_cache", "bin", "obj"]);
const skippedChange = rel => rel.split("/").some(n => SKIP.has(n));

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** When a file changed, short: `14:05` today, `Nov 3` this year, `Nov 2025` before. */
function when(ms) {
  const d = new Date(ms), now = new Date();
  if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate())
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return `${MONTHS[d.getMonth()]} ${d.getFullYear() === now.getFullYear() ? d.getDate() : d.getFullYear()}`;
}

export function read(name, fallback) { try { const v = localStorage.getItem(name); return v === null ? fallback : JSON.parse(v); } catch { return fallback; } }
export function write(name, value) { try { localStorage.setItem(name, JSON.stringify(value)); } catch {} }

/** Whether the Files tab shows: the panel open and its stack on "files". */
export function filesShown() {
  // Elsewhere (shared on its own) it is a block or a window: loaded means shown.
  if (!inThreads()) return true;
  const l = layout(), panel = find(l, "panel"), body = find(l, "panel-body");
  return Boolean(panel && !panel.hidden && body?.active === "files");
}
/** Shown and the window awake: only then the tree reads, runs git and watches. */
const onScreen = () => filesShown() && window()?.visible !== false;

/** The folder the tree shows: where the thread works — its lead agent's folder, else its first
 *  pane's, else its space's (a space's folder is only where new terminals start, and can be old). */
function followed() {
  const th = currentThread(threads());
  if (!th) return null;
  const on = th.space.machine ?? null;
  const lead = th.lead ? terminals().find(k => k.address === th.lead.address)?.cwd : null;
  const cwd = lead || th.cwd || th.space.folder || (on ? null : homeDir());
  return cwd ? { space: th.space.id, thread: th, root: norm(cwd), on } : null;
}

export class Tree {
  /** `onOpen(path, on)`: a file was chosen. */
  init(cx, handle, onOpen) {
    this.handle = handle; this.onOpen = onOpen;
    this.dirs = new Map(); this.open = new Set(); this.sel = null; this.lit = null;
    this.git = null; this.marks = new Map(); this.inherit = new Map(); this.folderMarks = new Map(); this.lines = new Map();
    this.times = new Map();
    this.query = ""; this.results = []; this.index = null;
    this.scroll = VirtualListScrollHandle.new();
    this.range = { start: 0, end: 0 };
    this.version = 0; this.rowsCache = null;
    this.showHidden = read("showHidden", true);
    this.lastRequest = shared(REQUEST)?.n ?? null;
    this.search = InputState.new({ placeholder: "Search files" });
    this.search.on("change", (_e, cx) => this.queryChanged(cx));
    this.search.on("submit", (_e, cx) => { const r = this.rows().find(r => r.kind === "result"); if (r) this.activate(r, cx); });
    this.search.on("focus", (_e, cx) => { this.searchFocused = true; cx.notify(); });
    this.search.on("blur", (_e, cx) => { this.searchFocused = false; cx.notify(); });
    this.sync(cx);
    cx.timer.every(10000, cx => this.tick(cx));
  }

  /**
   * Every 10 s: read again what watching can't follow. This computer only when its watch failed;
   * another machine (no watching there) while the tab shows: every 10 s while the thread works,
   * at once when its status changes, else every minute.
   */
  tick(cx) {
    const ctx = this.ctx;
    if (!ctx) return;
    // Left unread while hidden: read it once it shows (the window waking draws nothing by itself).
    if (this.unread) { if (onScreen()) { this.fill(cx); cx.notify(); } return; }
    // Hidden: let the folder go (a pending watch keeps it open); fill() watches again on showing.
    if (this.watchCall && !onScreen()) { this.unwatch(); this.unread = true; return; }
    if (!ctx.on) { if (this.watchFailed && onScreen()) this.refresh(cx, { quiet: true }); return; }
    const status = spaces().find(s => s.id === ctx.space)?.status ?? null;
    const statusChanged = status !== this.remoteStatus;
    this.remoteStatus = status;
    const shown = filesShown(), reappeared = shown && this.remoteHidden;
    this.remoteHidden = !shown;
    if (!shown) return;
    if (machines().find(m => m.name === ctx.on)?.layout === "unavailable") return;
    const due = (this.remoteAt ?? 0) + (status === "working" ? 10000 : 60000) - 500;
    if (!statusChanged && !reappeared && Date.now() < due) return;
    this.remoteAt = Date.now();
    this.refresh(cx, { quiet: true });
  }

  close() { this.ctx = null; this.unwatch(); this.search?.release?.(); }

  /** Lets go of the folder being watched: a pending watch holds it open (Windows won't move it). */
  unwatch() { const w = this.watchCall; this.watchCall = null; w?.cancel?.(); }

  // ---- where we are ----------------------------------------------------------

  sync(cx) {
    const next = followed();
    this.thread = next?.thread ?? null;
    const k = next ? JSON.stringify([next.root, next.on]) : null;
    if (k === this.ctx?.key) { if (next) this.ctx.space = next.space; if (this.unread && onScreen()) this.fill(cx); return; }
    this.remember();
    // Folders seen lately show as they were left while they read again (no blank "Loading…").
    this.snaps ??= new Map();
    if (this.ctx && this.dirs.size) {
      this.snaps.delete(this.ctx.key);
      this.snaps.set(this.ctx.key, { dirs: this.dirs, git: this.git, marks: this.marks, inherit: this.inherit, folderMarks: this.folderMarks, lines: this.lines, times: this.times });
      for (const old of [...this.snaps.keys()].slice(0, Math.max(0, this.snaps.size - SNAPS))) this.snaps.delete(old);
    }
    const snap = k ? this.snaps.get(k) : null;
    this.unwatch();
    this.ctx = next ? { key: k, root: next.root, on: next.on, space: next.space } : null;
    this.dirs = snap?.dirs ?? new Map(); this.sel = null; this.git = snap?.git ?? null; this.marks = snap?.marks ?? new Map(); this.inherit = snap?.inherit ?? new Map(); this.folderMarks = snap?.folderMarks ?? new Map(); this.lines = snap?.lines ?? new Map();
    for (const d of this.dirs.values()) d.loading = false;
    this.times = snap?.times ?? new Map(); this.timesWanted = null;
    this.fresh = true;
    this.index = null; this.results = []; this.watchFailed = false; this.changed();
    const saved = next ? read("open", {})[key(next.root, next.on)] : null;
    this.open = new Set((saved ?? []).map(rel => join(next.root, rel)));
    if (!next) return;
    this.remoteAt = Date.now(); this.remoteStatus = spaces().find(s => s.id === next.space)?.status ?? null;
    this.unread = true;
    if (onScreen()) this.fill(cx);
  }

  /** Reads the followed folder, its git marks, and watches it. Hidden (the Files tab closed or
   *  the window asleep) it waits: the tab follows every switch, and the panel starts closed. */
  fill(cx) {
    const ctx = this.ctx;
    if (!ctx) return;
    const fresh = this.fresh;
    this.unread = false; this.fresh = false;
    this.load([ctx.root, ...this.open], cx, { quiet: this.dirs.size > 0 });
    this.refreshGit(cx);
    this.watch(cx);
    if (this.index) this.index.stale = true;
    if (this.query) cx.timer.after(0, cx => this.runSearch(cx));
    // fill runs inside render (sync) or a timer (tick, which redraws after it): never notify here.
    if (fresh && this.lit) this.reveal(this.lit.path, this.lit.on, cx, true);
  }

  /** Expanded folders survive switching threads and restarts (the 40 most recent roots). */
  remember() {
    if (!this.ctx) return;
    const all = read("open", {}), k = key(this.ctx.root, this.ctx.on);
    delete all[k];
    all[k] = [...this.open].map(p => relative(this.ctx.root, p, this.ctx.on)).filter(Boolean).slice(0, 300);
    const keys = Object.keys(all);
    for (const old of keys.slice(0, Math.max(0, keys.length - 40))) delete all[old];
    write("open", all);
  }

  changed() { this.version++; }

  /** The file the preview shows: open its folders, light and select its row. */
  /** `drawing`: called from render (sync), which may not ask for another one: the frame being
   *  drawn already shows it. */
  reveal(path, on, cx, drawing = false) {
    this.lit = path ? { path: norm(path), on: on ?? null } : null;
    const ctx = this.ctx;
    if (!this.lit || !ctx || (on ?? null) !== ctx.on || !contains(ctx.root, this.lit.path, ctx.on)) { this.changed(); return; }
    const want = [];
    for (let d = dirname(this.lit.path); contains(ctx.root, d, ctx.on) && key(d, ctx.on) !== key(ctx.root, ctx.on); d = dirname(d)) {
      if (!this.open.has(d)) { this.open.add(d); want.push(d); }
      if (isRoot(d)) break;
    }
    if (want.length) { this.load(want, cx); this.remember(); }
    this.sel = this.lit.path; this.pendingScroll = this.lit.path;
    this.changed();
    if (!drawing) cx.notify();
  }

  /** A folder (Ctrl+clicked in a terminal): open it and the folders around it, and select it. */
  revealFolder(path, cx) {
    const ctx = this.ctx, p = norm(path);
    if (!ctx || !contains(ctx.root, p, ctx.on)) return;
    if (this.query) { this.search.set_value(""); this.query = ""; this.results = []; }
    const want = [];
    for (let d = p; contains(ctx.root, d, ctx.on) && key(d, ctx.on) !== key(ctx.root, ctx.on); d = dirname(d)) {
      if (!this.open.has(d)) { this.open.add(d); want.push(d); }
      if (isRoot(d)) break;
    }
    if (want.length) { this.load(want, cx); this.remember(); }
    this.sel = p; this.pendingScroll = p;
    this.changed(); cx.notify();
  }

  // ---- loading -------------------------------------------------------------------

  /** Lists folders. Their files' times are read again for `times`: "all", or the folders a watched
   *  change was in (a Set); either way also for each folder whose listing changed. */
  load(paths, cx, { quiet = false, times = "all" } = {}) {
    const ctx = this.ctx;
    if (!ctx || !paths.length) return;
    const unique = [...new Set(paths)];
    for (const p of unique) { const d = this.dirs.get(p); if (d) d.loading = true; else if (!quiet) this.dirs.set(p, { entries: null, loading: true }); }
    this.changed();
    cx.spawn(async cx => {
      let result;
      try { result = await listFolders(unique, ctx.on); }
      catch (e) { result = new Map(unique.map(p => [p, { entries: [], error: String(e?.message ?? e) }])); }
      if (this.ctx !== ctx) return;
      const timed = [];
      const names = d => d?.entries?.map(e => (e.dir ? "/" : "") + e.name).join("\n") ?? null;
      for (const [p, v] of result) {
        if (p !== ctx.root && !this.open.has(p)) { this.dirs.delete(p); continue; }
        if (v.error && p !== ctx.root && /no longer exists/.test(v.error)) { this.open.delete(p); this.dirs.delete(p); continue; }
        const entries = v.entries.sort(compareEntries), was = this.dirs.get(p);
        const next = { entries: entries.slice(0, MAX_PER_FOLDER), more: entries.length > MAX_PER_FOLDER, error: v.error ?? null, loading: false };
        if (times === "all" || times?.has(p) || !this.times.has(p) || names(was) !== names(next)) timed.push(p);
        this.dirs.set(p, next);
      }
      this.changed(); cx.notify();
      this.loadTimes(timed, cx);
    });
  }

  /** Modified times, read apart from the listing (they need PowerShell or `stat`): at most one
   *  read every 10 s, for whatever folders asked meanwhile. */
  loadTimes(paths, cx) {
    for (const p of paths) (this.timesWanted ??= new Set()).add(p);
    if (this.timesBusy || !this.timesWanted?.size) return;
    this.timesBusy = true;
    cx.timer.after(Math.max(50, (this.timesAt ?? 0) + 10000 - Date.now()), cx => {
      const ctx = this.ctx, paths = [...(this.timesWanted ?? [])].filter(p => ctx && (p === ctx.root || this.open.has(p)));
      this.timesWanted = null;
      if (!paths.length) { this.timesBusy = false; return; }
      this.timesAt = Date.now();
      cx.spawn(async cx => {
        try {
          const found = await fileTimes(paths, ctx.on);
          if (this.ctx === ctx) for (const [p, m] of found) this.times.set(p, m);
        } catch {} finally {
          this.timesBusy = false; cx.notify();
          if (this.timesWanted?.size) this.loadTimes([], cx);
        }
      });
    });
  }

  collapseAll(cx) {
    if (!this.open.size) return;
    for (const p of this.open) { this.dirs.delete(p); this.times.delete(p); }
    this.open.clear();
    if (this.sel && this.ctx && key(dirname(this.sel), this.ctx.on) !== key(this.ctx.root, this.ctx.on)) this.sel = null;
    this.changed(); this.remember(); cx.notify();
  }

  refresh(cx, { quiet = false, times = "all" } = {}) {
    if (!this.ctx) return;
    this.load([this.ctx.root, ...[...this.open].filter(p => this.dirs.has(p))], cx, { quiet, times });
    this.refreshGit(cx);
    if (this.index) this.index.stale = true;
    if (this.query) this.runSearch(cx);
    if (!quiet) { this.spinUntil = Date.now() + 500; cx.timer.after(520, cx => cx.notify()); }
  }

  watch(cx) {
    const ctx = this.ctx;
    if (!ctx || ctx.on || this.watching === ctx) return;
    this.watching = ctx;
    cx.spawn(async cx => {
      while (this.ctx === ctx) {
        let paths;
        const w = watchFolder(ctx.root);
        this.watchCall = w;
        try { paths = await w; }
        catch { if (this.ctx === ctx) this.watchFailed = true; break; }
        finally { if (this.watchCall === w) this.watchCall = null; }
        if (this.ctx !== ctx) break;
        // Hidden: let the watch go; fill() reads and watches again when it shows.
        if (!onScreen()) { this.unread = true; break; }
        for (const p of paths) (this.pending ??= new Set()).add(norm(p));
        if (!this.flushing) {
          this.flushing = true;
          cx.timer.after(150, cx => { this.flushing = false; this.flush(ctx, cx); });
        }
      }
      if (this.watching === ctx) this.watching = null;
    });
  }

  /** Reloads only the folders that changed. */
  flush(ctx, cx) {
    const paths = [...(this.pending ?? [])]; this.pending = null;
    if (this.ctx !== ctx || !paths.length) return;
    if (!onScreen()) { this.unread = true; return; }
    const reload = new Set(), touched = new Set();
    let git = false, everything = false, files = false;
    for (const p of paths) {
      if (key(p, ctx.on) === key(ctx.root, ctx.on)) { everything = true; continue; }
      const rel = relative(ctx.root, p, ctx.on);
      if (/(^|\/)\.git(\/|$)/.test(rel)) { if (!/\/(objects|logs)\//.test(rel)) git = true; continue; }
      files = true;
      // Build output and dependencies (node_modules, dist, ...): a shown folder lists again, git waits.
      const skipped = skippedChange(rel);
      if (!skipped) git = true;
      const parent = dirname(p);
      if (this.dirs.has(parent)) { reload.add(parent); if (!skipped) touched.add(parent); }
    }
    if (everything) { this.refresh(cx, { quiet: true, times: null }); return; }
    if (reload.size) this.load([...reload], cx, { quiet: true, times: touched });
    if (files && this.index) this.index.stale = true;
    if (git) this.refreshGit(cx);
  }

  refreshGit(cx) {
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.gitBusy) { this.gitAgain = true; return; }
    this.gitBusy = true;
    cx.spawn(async cx => {
      try {
        const top = this.git?.root === ctx.root ? this.git.top : await gitTop(ctx.root, ctx.on);
        if (this.ctx !== ctx) return;
        if (!top) { this.git = { root: ctx.root, top: null }; this.marks = new Map(); this.inherit = new Map(); this.folderMarks = new Map(); this.lines = new Map(); return; }
        const [status, changes] = await Promise.all([gitStatus(top, ctx.on), gitLines(top, ctx.on)]);
        if (this.ctx !== ctx) return;
        const marks = new Map(), inherit = new Map(), folders = new Map(), lines = new Map();
        for (const [rel, n] of changes) lines.set(key(join(top, rel), ctx.on), n);
        for (const [rel, mark] of status?.files ?? []) {
          const dir = rel.endsWith("/"), abs = join(top, dir ? rel.slice(0, -1) : rel), k = key(abs, ctx.on);
          if (dir) inherit.set(k, mark); else marks.set(k, mark);
          if (mark === "I") continue;
          for (let d = dirname(abs); contains(top, d, ctx.on) && d !== abs; d = dirname(d)) {
            const dk = key(d, ctx.on), was = folders.get(dk);
            if (!was || PRIORITY[mark] > PRIORITY[was]) folders.set(dk, mark);
            if (dk === key(top, ctx.on) || isRoot(d)) break;
          }
        }
        this.git = { root: ctx.root, top, branch: status?.branch ?? null, ahead: status?.ahead ?? 0, behind: status?.behind ?? 0 };
        this.marks = marks; this.inherit = inherit; this.folderMarks = folders; this.lines = lines;
      } catch {} finally {
        this.gitBusy = false; this.changed(); cx.notify();
        if (this.gitAgain) { this.gitAgain = false; cx.timer.after(400, cx => this.refreshGit(cx)); }
      }
    });
  }

  markFor(path, dir) {
    const on = this.ctx?.on, k = key(path, on);
    const own = this.marks.get(k) ?? this.inherit.get(k);
    if (own) return own;
    if (this.inherit.size && this.git?.top) {
      for (let d = dirname(path); contains(this.git.top, d, on); d = dirname(d)) {
        const m = this.inherit.get(key(d, on));
        if (m) return m;
        if (key(d, on) === key(this.git.top, on) || isRoot(d)) break;
      }
    }
    return dir ? this.folderMarks.get(k) ?? null : null;
  }

  // ---- tree ------------------------------------------------------------------------

  rows() {
    const sig = `${this.version}|${this.query}|${this.results.length}|${this.searching}`;
    if (this.rowsCache?.sig === sig) return this.rowsCache.rows;
    const out = [], ctx = this.ctx;
    if (!ctx) out.push({ key: "status:none", kind: "status", text: "No tab", depth: 0 });
    else if (this.query) {
      for (const rel of this.results) out.push({ key: `result:${rel}`, kind: "result", path: join(ctx.root, rel), rel, name: basename(rel), depth: 0, dir: false });
      if (!this.results.length) out.push({ key: "status:search", kind: "status", text: this.searching ? "Searching…" : "No matching files", depth: 0 });
      else if (this.index?.limited) out.push({ key: "status:limited", kind: "status", text: "Search covers the first 50,000 files", depth: 0 });
    } else {
      const walk = (dir, depth) => {
        const d = this.dirs.get(dir);
        if (!d || d.entries === null) { out.push({ key: `status:${dir}`, kind: "status", text: "Loading…", depth, spin: true }); return; }
        if (d.error) out.push({ key: `status:${dir}`, kind: "status", text: d.error, depth, error: true });
        const list = d.entries.filter(e => !NOISE.has(e.name) && (this.showHidden || !isHidden(e.name)));
        if (!list.length && !d.error) out.push({ key: `status:${dir}`, kind: "status", text: depth ? "Empty folder" : "This folder is empty", depth });
        for (const e of list) {
          const path = join(dir, e.name), open = e.dir && this.open.has(path);
          out.push({ key: path, kind: e.dir ? "dir" : "file", path, parent: dir, name: e.name, depth, dir: e.dir, open });
          if (open && depth < 40) walk(path, depth + 1);
        }
        if (d.more) out.push({ key: `status:more:${dir}`, kind: "status", text: `Showing the first ${MAX_PER_FOLDER.toLocaleString()} entries`, depth });
      };
      walk(ctx.root, 0);
    }
    this.rowsCache = { sig, rows: out };
    return out;
  }

  toggle(path, cx, force) {
    const open = force ?? !this.open.has(path);
    if (!open) {
      for (const p of [...this.open]) if (contains(path, p, this.ctx?.on)) { this.open.delete(p); this.dirs.delete(p); this.times.delete(p); }
    } else if (!this.open.has(path)) {
      this.open.add(path);
      if (!this.dirs.has(path)) this.load([path], cx);
    }
    this.changed(); this.remember(); cx.notify();
  }

  activate(row, cx) {
    if (row.kind === "status") return;
    this.sel = row.path; this.changed();
    if (row.kind === "dir") this.toggle(row.path, cx);
    else this.onOpen(row.path, this.ctx?.on ?? null);
    cx.notify();
  }

  // ---- search ------------------------------------------------------------------------

  queryChanged(cx) {
    const value = this.search.value();
    if (value === this.query) return;
    this.query = value.trim() ? value : "";
    this.changed();
    const token = this.searchToken = (this.searchToken ?? 0) + 1;
    cx.timer.after(90, cx => { if (token === this.searchToken) this.runSearch(cx); });
    cx.notify();
  }

  runSearch(cx) {
    const ctx = this.ctx;
    if (!ctx || !this.query) { this.results = []; this.changed(); cx.notify(); return; }
    const pick = () => { this.results = rank(this.searchable(), this.query); this.sel = this.results[0] ? join(ctx.root, this.results[0]) : null; };
    if (this.index && this.index.root === ctx.root && !this.index.stale) { pick(); this.changed(); cx.notify(); return; }
    if (this.indexing) return;
    this.indexing = true; this.searching = true; this.changed(); cx.notify();
    cx.spawn(async cx => {
      try {
        const top = this.git?.root === ctx.root ? this.git.top : await gitTop(ctx.root, ctx.on);
        const idx = await fileIndex(ctx.root, ctx.on, top);
        if (this.ctx === ctx) this.index = { root: ctx.root, files: idx.files, limited: idx.limited, stale: false };
      } catch {
        if (this.ctx === ctx) this.index = { root: ctx.root, files: [], limited: false, stale: false };
      } finally {
        this.indexing = false; this.searching = false;
        if (this.ctx === ctx && this.query) pick();
        this.changed(); cx.notify();
      }
    });
  }

  searchable() {
    const files = this.index?.files ?? [];
    if (this.showHidden || /(^|[\s\\/])\./.test(this.query)) return files;
    return files.filter(rel => !hiddenPath(rel));
  }

  /** The agent a mention goes to: the thread's lead, else its first terminal. */
  agent() {
    const th = this.thread;
    return th?.lead?.address ?? th?.panes.find(p => p.terminal)?.terminal ?? null;
  }

  /** Puts the path in the thread agent's prompt (relative to its folder), without Enter. */
  mention(path, cx) {
    const to = this.agent();
    if (!to) { notify({ title: "No agent in this tab", level: "info", timeout: 2500 }); return; }
    const cwd = terminals().find(k => k.address === to)?.cwd ?? null;
    insertText(mentionText(path, cwd) + " ", to, cx);
  }

  toggleHidden(cx) {
    this.showHidden = !this.showHidden;
    write("showHidden", this.showHidden);
    this.changed();
    if (this.query) this.runSearch(cx);
    cx.notify();
  }

  clearSearch(cx) { this.search.set_value(""); this.query = ""; this.results = []; this.changed(); this.handle.focus(); cx.notify(); }

  // ---- menus and requests ------------------------------------------------------------

  entryTarget(path, dir) {
    const ctx = this.ctx;
    return { path, dir, root: ctx.root, on: ctx.on, space: ctx.space, isRoot: key(path, ctx.on) === key(ctx.root, ctx.on), agent: Boolean(this.agent()) };
  }

  menu(target) {
    openOverlay({ mod: MOD, kind: "popup", width: 230, height: menuHeight(target), props: { role: "menu", target } });
  }

  viewMenu() {
    const target = { view: true, showHidden: this.showHidden };
    openOverlay({ mod: MOD, kind: "popup", width: 240, height: menuHeight(target), props: { role: "menu", target } });
  }

  dialog(action, row) {
    openOverlay({ mod: MOD, kind: "dialog", width: 400, height: action === "delete" ? 176 : 186, props: { role: "dialog", action, target: this.entryTarget(row.path, row.dir) } });
  }

  /** Reports from this mod's menu and dialogs. */
  request(cx) {
    const r = shared(REQUEST);
    if (!r || r.n === this.lastRequest) return;
    this.lastRequest = r.n;
    // Done here, since the menu closes at once and would drop what is still waiting.
    if (r.action === "mention") { cx.timer.after(1, cx => this.mention(r.path, cx)); return; }
    if (r.action === "open") { this.onOpen(r.path, r.on ?? null); return; }
    if (r.action === "hidden") { cx.timer.after(1, cx => this.toggleHidden(cx)); return; }
    if (r.action === "collapse") { cx.timer.after(1, cx => this.collapseAll(cx)); return; }
    if (r.action === "open-default") {
      openDefault(r.path, r.on ?? null).catch(e => notify({ title: "Could not open", body: String(e?.message ?? e), level: "error" }));
      return;
    }
    if (r.action === "download") {
      notify({ title: `Downloading ${basename(r.path)}…`, body: `from ${r.on}`, timeout: 2500 });
      download(r.path, r.on, r.dir).then(
        dest => notify({ title: "Downloaded", body: display(dest, null), level: "success" }),
        e => notify({ title: "Could not download", body: String(e?.message ?? e), level: "error" }));
      return;
    }
    const ctx = this.ctx;
    if (!ctx || r.action !== "changed" || key(r.root, r.on) !== key(ctx.root, ctx.on)) return;
    const dirs = (r.dirs ?? []).filter(d => d === ctx.root || this.open.has(d));
    if (r.removed) for (const p of [...this.open]) if (contains(r.removed, p, ctx.on)) { this.open.delete(p); this.dirs.delete(p); }
    if (r.expand && !this.open.has(r.expand) && r.expand !== ctx.root) { this.open.add(r.expand); dirs.push(r.expand); }
    this.load(dirs.length ? dirs : [ctx.root], cx, { quiet: true });
    this.refreshGit(cx);
    if (this.index) this.index.stale = true;
    if (r.select) { this.sel = r.select; this.pendingScroll = r.select; }
    if (r.opened) this.onOpen(r.opened, r.on ?? null);
    this.changed(); this.remember();
  }

  // ---- keyboard ----------------------------------------------------------------------

  key(e, cx) {
    const k = e.keystroke;
    const rows = this.rows().filter(r => r.kind !== "status");
    const at = rows.findIndex(r => r.path === this.sel), row = rows[at];
    const select = i => { const r = rows[Math.max(0, Math.min(rows.length - 1, i))]; if (r) { this.sel = r.path; this.pendingScroll = r.path; this.changed(); } };
    const ctx = this.ctx;
    switch (k) {
      case "down": select(at < 0 ? 0 : at + 1); break;
      case "up": select(at < 0 ? 0 : at - 1); break;
      case "pagedown": select(at + 15); break;
      case "pageup": select(at - 15); break;
      case "home": select(0); break;
      case "end": select(rows.length - 1); break;
      case "right": if (row?.kind === "dir") { if (!row.open) this.toggle(row.path, cx, true); else select(at + 1); } break;
      case "left":
        if (row?.kind === "dir" && row.open) this.toggle(row.path, cx, false);
        else if (row && ctx && !this.query && key(dirname(row.path), ctx.on) !== key(ctx.root, ctx.on)) { this.sel = dirname(row.path); this.pendingScroll = this.sel; this.changed(); }
        break;
      case "enter": if (row) this.activate(row, cx); break;
      case "alt-enter": if (row) this.mention(row.path, cx); break;
      case "f2": if (row) this.dialog("rename", row); break;
      case "delete": if (row) this.dialog("delete", row); break;
      case "f5": this.refresh(cx); break;
      case "ctrl-f": case "cmd-f": this.search.focus(); break;
      case "ctrl-shift-.": case "cmd-shift-.": case "ctrl->": case "cmd->": this.toggleHidden(cx); break;
      case "escape": if (this.query) this.clearSearch(cx); else return; break;
      case "ctrl-c": case "cmd-c": if (row) { cx.write_to_clipboard(display(row.path, ctx?.on)); notify({ title: "Copied path", body: display(row.path, ctx?.on), level: "info", timeout: 1500 }); } break;
      default: return;
    }
    cx.stop_propagation(); cx.notify();
  }

  // ---- drawing -----------------------------------------------------------------------

  rowElement(row, t) {
    const pad = 6 + row.depth * INDENT;
    if (row.kind === "status") {
      return h_flex().h(ROW).w_full().pl(pad + 18).pr(8).gap(6).items_center().text_size(12).text_color(row.error ? t.blocked : t.dim)
        .when(Boolean(row.spin), el => el.child(svg(icon("spinner")).size(12).flex_none().text_color(t.dim).spin(900)))
        .child(div().flex_1().min_w(0).truncate().child(row.text));
    }
    const selected = this.sel && row.path === this.sel;
    // The file the preview shows: an accent bar on the left, whatever is selected.
    const shown = this.lit && row.kind !== "dir" && key(row.path, this.ctx?.on) === key(this.lit.path, this.ctx?.on);
    const mark = this.markFor(row.path, row.dir), ignored = mark === "I";
    const look = fileLook(row.name, row.dir, row.open, t);
    const nameColor = ignored ? t.dim : markColor(mark, t) ?? (row.name.startsWith(".") ? t.muted : t.foreground);
    const n = row.dir ? null : this.lines.get(key(row.path, this.ctx?.on));
    const counts = n && (n.add || n.del) ? h_flex().flex_none().gap(4).text_size(11).opacity(0.85)
      .when(Boolean(n.add), el => el.child(div().text_color(t.ansi2).child(`+${n.add}`)))
      .when(Boolean(n.del), el => el.child(div().text_color(t.ansi1).child(`−${n.del}`))) : null;
    const el = h_flex().relative().h(ROW).w_full().pl(pad).pr(8).gap(5).items_center().rounded(5)
      .when(Boolean(selected), el => el.bg(this.focusedList ? t.selected : t.hover))
      .when(Boolean(shown), el => el.child(div().absolute().left(0).top(5).bottom(5).w(2).rounded(1).bg(t.accent)))
      .child(row.dir ? svg(icon(row.open ? "chevron-down" : "chevron-right")).size(12).flex_none().text_color(t.dim) : div().w(12).flex_none())
      .child(svg(look.icon).size(15).flex_none().text_color(ignored ? t.dim : look.color));
    if (row.kind === "result") {
      const parent = row.rel.includes("/") ? row.rel.slice(0, row.rel.lastIndexOf("/")) : "";
      return el.child(div().flex_none().max_w(200).truncate().text_color(nameColor).child(row.name))
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(parent))
        .when(Boolean(counts), el => el.child(counts))
        .when(Boolean(MARK_LABEL[mark]), el => el.child(div().flex_none().text_size(11).font_semibold().text_color(markColor(mark, t)).child(MARK_LABEL[mark])));
    }
    const time = row.kind === "file" && !counts ? this.times.get(row.parent)?.get(row.name) : undefined;
    return el.child(div().flex_1().min_w(0).truncate().text_color(nameColor).when(Boolean(shown), el => el.font_medium()).child(row.name))
      .when(time !== undefined, el => el.child(div().flex_none().text_size(11).text_color(t.dim).child(when(time))))
      .when(Boolean(counts), el => el.child(counts))
      .when(Boolean(mark) && mark !== "I", el => row.dir
        ? el.child(div().size(6).flex_none().rounded(3).bg(markColor(mark, t)))
        : el.child(div().flex_none().w(12).text_size(11).font_semibold().text_right().text_color(markColor(mark, t)).child(MARK_LABEL[mark])));
  }

  /** The search row (44 px, like the other panel tabs), with refresh and the ⋯ view menu;
   *  `extra`: an element at its end (collapse, while the tab is expanded). */
  header(t, extra) {
    const ctx = this.ctx;
    const loading = Boolean([...this.dirs.values()].some(d => d.loading) || this.gitBusy || (this.spinUntil && Date.now() < this.spinUntil));
    return h_flex().flex_none().h(44).px(10).gap(4).items_center().border_b(1).border_color(t.border)
      .child(h_flex().flex_1().min_w(0).h(30).px(9).gap(7).items_center().rounded(7).bg(t.surface).border(1).border_color(this.searchFocused ? t.accent : t.border)
        .child(svg(icon("search")).size(13).flex_none().text_color(t.dim))
        .child(Input.new(this.search).flex_1().min_w(0).h(28).text_size(12.5).text_color(t.foreground))
        .when(Boolean(this.query), el => el.child(iconButton("tf-clear", "x", "Clear (Esc)", (_e, cx) => this.clearSearch(cx), t, false, 20))))
      .child(h_flex().id("tf-refresh").size(26).flex_none().items_center().justify_center().rounded(5).cursor_pointer().hover(s => s.bg(t.hover)).tooltip("Refresh (F5)")
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => this.refresh(cx))
        .child(loading ? svg(icon("spinner")).size(14).text_color(t.muted).spin(800) : svg(icon("refresh")).size(14).text_color(t.muted)))
      .when(Boolean(ctx), el => el.child(iconButton("tf-more", "ellipsis", "More", () => this.viewMenu(), t, false, 26)))
      .when(Boolean(extra), el => el.child(extra));
  }

  /** The project folder and branch: a 28 px line over the tree. */
  rootLine(t) {
    const ctx = this.ctx;
    if (!ctx) return null;
    const g = this.git?.root === ctx.root ? this.git : null;
    const name = isRoot(ctx.root) ? display(ctx.root, ctx.on) : basename(ctx.root);
    return h_flex().id("tf-root").flex_none().h(28).px(12).gap(6).items_center().text_size(11.5).text_color(t.dim)
      .tooltip((ctx.on ? `${ctx.on}: ` : "") + display(ctx.root, ctx.on))
      .on_click(() => { if (!ctx.on) openDefault(ctx.root, null).catch(() => {}); })
      .child(svg(icon("folder-open")).size(13).flex_none().text_color(t.accent))
      .child(div().min_w(0).truncate().font_medium().text_color(t.muted).child(name))
      .when(Boolean(ctx.on), el => el.child(div().flex_none().child(ctx.on)))
      .when(Boolean(g?.branch), el => el.child(h_flex().flex_none().gap(4).items_center()
        .child(svg(icon("git-branch")).size(11).text_color(t.dim)).child(g.branch)
        .when(Boolean(g.ahead), el => el.child(div().text_color(t.ansi6).child(`↑${g.ahead}`)))
        .when(Boolean(g.behind), el => el.child(div().text_color(t.ansi4).child(`↓${g.behind}`)))));
  }

  render(_cx, t, extra) {
    const rows = this.rows();
    if (this.pendingScroll) {
      const i = rows.findIndex(r => r.path === this.pendingScroll);
      if (i >= 0 && (i < this.range.start || i >= this.range.end - 1)) this.scroll.scroll_to_item(i, "center");
      if (i >= 0) this.pendingScroll = null;
    }
    this.focusedList = this.handle.is_focused();
    return v_flex().id("tf-tree-col").size_full().min_h(0).overflow_hidden()
      .child(this.header(t, extra))
      .when(Boolean(this.ctx), el => el.child(this.rootLine(t)))
      .child(div().relative().flex_1().min_h(0).px(4)
        // A row's click doesn't carry its keys: the press, which reaches here first, says whether
        // Alt was held, and then the click mentions the path instead of opening it.
        .on_mouse_down("left", e => { this.altPress = Boolean(e.modifiers?.alt); })
        .on_mouse_down("right", () => {
          if (this.itemMenu) { this.itemMenu = false; return; }
          if (this.ctx) this.menu(this.entryTarget(this.ctx.root, true));
        })
        .child(v_virtual_list("tf-tree", rows.length, ROW, i => rows[i].key, (range) => {
          this.range = range;
          return rows.slice(range.start, range.end).map(r => this.rowElement(r, t));
        }).size_full().track_scroll(this.scroll)
          .on_item_click((k, cx) => {
            const r = this.rows().find(r => r.key === k), alt = this.altPress;
            this.altPress = false;
            if (alt && r && r.kind !== "status") { this.sel = r.path; this.changed(); this.mention(r.path, cx); cx.notify(); return; }
            this.handle.focus(); if (r) this.activate(r, cx);
          })
          .on_item_secondary_click((k, _e, cx) => {
            const r = this.rows().find(r => r.key === k);
            if (!r || r.kind === "status") return;
            this.itemMenu = true; this.sel = r.path; this.changed(); cx.notify();
            this.menu(this.entryTarget(r.path, r.dir));
          }))
        .child(Scrollbar.vertical("tf-tree").absolute().inset_0()));
  }
}
