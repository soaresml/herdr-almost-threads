// Terminal chat: an agent's session as a conversation, beside or in place of its terminal. The agent
// keeps running in its terminal: the chat reads its session log and its screen and types into it,
// all through its provider (providers/: Claude Code's is providers/claude.js). The look follows
// T3 Code's chat (timeline.js, composer.js).
// Where a copy sits (its props): a pane beside the terminal it shows ({ terminal }: any layout;
// the palette's "Chat with agent" opens one), a layout block that shows the agent a shared map
// names for the shown tab ({ follow, stack, child }: Threads' "view" stack, whose header switch
// keeps that map), or an overlay with neither (the palette's), which opens the pane and closes.
// It does nothing until shown: no reads, no timers, no watches; it stops again when hidden or
// while the window can't be seen.
import { View, div, image, PathBuilder, Background } from "gpui-kit";
import { v_flex, h_flex, TextareaState, InputState, v_virtual_list, VirtualListScrollHandle, ScrollHandle, Scrollbar } from "gpui-base";
import { theme, layout, shared, setShared, props, terminals, agents, panes, window, hc, exec, run, appHome, home, watchFolder, closeOverlay, pickFiles, checking, settings, layoutOptions, fonts, readTextFile, writeTextFile } from "herdr";
import { readdir, mkdir, unlink, readFile, writeFile } from "fs/promises";
import { icon, programIcon, agentTitle, folderLabel, mentionText, activeTab, findNode } from "./ui.js";
import { providerOf, PROVIDERS, FIRST } from "./providers/index.js";
import { menuItems, menuOf, fileItems, effortsOf, effortAt, stepAt, modelName, MODE_LIST, placeholders } from "./menus.js";
import { contentToMessage, messageToContent, isFileToken } from "./content.js";
import { claimRows, takenBack, prependDraft, deliveryState } from "./sent.js";
import { chatTheme, readingColumn, resolveAppearance } from "./appearance.js";
import { items as listItems, draw, gapOf, padOf, idOf, setFont, font, fs, TS, diagramColors, skeleton } from "./timeline.js";
import { Diagrams } from "./mermaid.js";
import { wantedKeys, keyContext, bindings as keyBindings, KEYS } from "./keys.js";
import { LOOK } from "./look.js";
import { fileProbe, openChatFile } from "./open-link.js";
import { checkFileBatch } from "./file-links.js";
import { deliveryButtons, layoutSize, stemOf, runStart, measureOrder, centerFor, frameOf, atEnd, edges, snapStep, snap } from "./flow.js";
import { picAt, rowTop, imageSize, fitScale, stepFrom, clampPan, zoomAt, frameBox, pageTo } from "./pics.js";
import { EFFORT_TRACK } from "./composer.js";
import { composer, slashMenu, atMenu, askDrawer, approval, planCard, queued, otherDialog } from "./composer.js";

const QUEUE = "terminal-chat.queue";
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp)$/i;
const CATALOG_AGE = 6 * 3600 * 1000;      // the command list is asked again after this
// The saved list's shape: an older one (before the terminal-only commands were added) is asked again.
const CATALOG_V = 2;
const MEASURE = 40;                         // items measured per frame
const SKEL = 168;                           // the skeleton standing for what isn't in the list yet (flow.js)
const zoom = () => settings().zoom ?? 1;
const dataDir = () => `${appHome().replace(/\\/g, "/")}/data/terminal-chat`;
const modDir = () => `${appHome().replace(/\\/g, "/")}/mods/terminal-chat`;
// Mermaid diagrams, made once each for every chat (mermaid.js).
let diagrams = null;
const diagramsOf = () => diagrams ??= new Diagrams({
  dir: `${dataDir()}/mermaid`, script: `${modDir()}/mermaid/render.cjs`, exec,
  readText: (p) => readFile(p, "utf8"), writeText: (p, s) => writeFile(p, s),
  mkdir: (p) => mkdir(p, { recursive: true }), unlink: (p) => unlink(p),
});
/** What send.js's steps need: hc, and a pause (there is no setTimeout; the task's cx sleeps). */
const ioOf = (cx) => ({ hc: (args) => hc(args), pause: (ms) => cx.sleep(ms) });
const asMessage = (m) => (typeof m === "string" ? { text: m, images: [] } : { text: m?.text ?? "", images: m?.images ?? [] });

/** The agent this copy shows: its pane's terminal, or the follow map's for the shown tab; else null. */
function wanted(p) {
  if (p?.terminal) return p.terminal;
  if (!p?.follow) return null;
  const tab = activeTab();
  return tab ? (shared(p.follow) ?? {})[tab] ?? null : null;
}
/** Whether this copy shows now (the window visible): the stack's chat child, or its pane in the
 *  shown tab. A pane only knows its terminal, so any chat pane of the shown tab showing that
 *  terminal counts. */
function shownNow(p) {
  if (window()?.visible === false) return false;
  if (p?.follow) { const v = findNode(layout(), p.stack); return v?.active === p.child && !v.hidden; }
  if (!p?.terminal) return false;
  const tab = activeTab();
  return panes().some((x) => x.mod === "terminal-chat" && x.tab === tab);
}
/** Whether a pane of the shown tab already shows a chat (to focus it instead of opening another). */

// Kept for the module's life (a copy per window may run; each reads for itself).
const catalogs = new Map();     // cwd -> { at, catalog }
const onDisk = new Map();       // cwd -> { at, found }: the skill folders, looked at when the / menu opens
const fileLists = new Map();    // cwd -> { at, files }
const thumbs = new Map();       // picture path -> app-relative copy, or null while copying

// Each agent's unsent message, by terminal address: the box is one, the drafts are each agent's.
const drafts = new Map();

export default class Chat extends View {
  init(p, cx) {
    this.where = { ...(props() ?? {}), ...(p ?? {}) };
    // An overlay with no agent named (the palette's): it opens the chat as a pane, then closes.
    this.launcher = !this.where.terminal && !this.where.follow;
    if (this.launcher) { if (!checking()) cx.timer.after(0, (cx) => this.launch(cx)); return; }
    this.p = FIRST;
    this.addr = null;
    this.reset(null);
    // "Usage limits in chat": the status line follows the switch even while chat is hidden.
    if (!checking()) this.syncUsage();
    this.list = VirtualListScrollHandle.new();
    this.menuScroll = ScrollHandle.new();   // the / and @ menus: kept on the chosen row
    // What the empty box says follows the chat's state (placeholderNow). It is the textarea's own
    // placeholder, which gives way to text being composed with an input method (a mod can't see a
    // composition). A placeholder can't change once made and a state can't be made during render,
    // so one textarea per placeholder is made here (makeInputs, again in an event when the agent's
    // name changes), and render only switches between them (pickInput) while the box is empty.
    // Nothing is ever said under the box: its bottom edge never moves.
    this.makeInputs(FIRST.name);
    // The / menu's line: one row, whose ↑ ↓ Tab Esc reach the composer's key handler.
    this.single = InputState.new({ placeholder: "" });
    this.single.on("submit", (e, cx) => { if (e.shift) this.leaveSlash(cx, "\n"); else this.submit(cx, { steer: Boolean(e.secondary) }); });
    this.single.on("change", (_e, cx) => this.typed(cx));
    this.slash = false; this.tokenN = 0;
    // The textarea takes ↑ ↓ Tab Esc as its own actions before any key handler hears them (GPUI
    // matches bindings first), so in the composer they are bound to ours, live only while render
    // flags the key as wanted (keys.js says why it can't be handed back).
    try { cx.bind_keys(keyBindings()); } catch (e) { this.keysError = String(e?.message ?? e); }
    this.W = 0; this.H = 0; this.footH = 140;
    this.pvFocus = cx.focus_handle();
  }

  /** Forget the shown session (another agent, or none). */
  reset(addr) {
    this.addr = addr;
    this.sess = null; this.sessAt = 0; this.log = null; this.loading = false;
    this.rows = []; this.tl = null; this.dirty = true; this.readAt = 0;
    this.model = null; this.usage = null; this.todos = null; this.pendingTool = null;
    this.screenAt = 0; this.dialog = null; this.dialogAt = 0; this.dialogKind = null; this.line = {}; this.spin = null; this.bg = null;
    this.sendJob = null; this.interrupting = false; this.lane = null;
    this.status = null; this.pending_sends = []; this.note = null; this.sending = false; this.gone = false; this.readError = null;
    this.open = new Set(); this.shut = new Set(); this.heights = new Map(); this.mw = 0; this.diagrams = diagramsOf();
    this.pinned = true; this.older = false; this.copied = null; this.images = []; this.born = new Map(); this.seen = null;
    this.preview = null; this.withdrawn = new Set(); this.takingBack = false; this.claimed = new Set(); this.lastSent = null; this.sendSeq = 0; this.geo = new Map(); this.downAt = null;
    this.measureJobs = new Map(); this.lastFrame = []; this.fileIndex = new Map();
    this.localFiles = addr && !addr.includes("/") ? { home: home(), platform: window()?.platform } : null;
    this.checkingLinks = false;
    this.firstStem = null; this.stemH = new Map(); this.anim = null; this.atTop = false; this.lastShown = [];
    this.limits = null; this.limitsText = null; this.usageOpen = false; this.usageOn = false; this.usageClosedAt = 0;
    this.menu = null; this.drawerOn = null; this.drawerWant = null; this.asks = new Map(); this.histAt = -1; this.editing = null; this.fresh = 0;
    this.watchHandle?.cancel(); this.watchHandle = null;
  }

  // ------------------------------------------------------------------ running only while shown

  start(cx) {
    if (this.loop) return;
    this.loop = cx.timer.every(500, (cx) => { this.tick(cx); });
    cx.timer.after(0, (cx) => { this.tick(cx); this.focusInput(); });
  }

  stop() {
    this.loop?.cancel(); this.loop = null;
    this.watchHandle?.cancel(); this.watchHandle = null; this.watching = null;
    this.handOver();
  }

  /** Leaving with messages still queued: they go to Claude Code's own queue, so none is lost. */
  handOver() {
    const q = this.queue().map(asMessage);
    if (!this.addr || !q.length) return;
    this.setQueue([]);
    const { addr, p } = this;
    (async () => { for (const m of q) { const text = p.send.messageText(m.text, m.images); await hc(["send", addr, ...(text.startsWith("-") ? ["--"] : []), text]).catch(() => null); } })();
  }

  watch(cx) {
    const dir = this.sess?.dir, path = this.log?.path, loop = this.loop;
    if (!dir || this.watching === dir) return;
    this.watchHandle?.cancel();
    this.watching = dir;
    const norm = (s) => String(s).replace(/\\/g, "/").toLowerCase();
    cx.spawn(async (cx) => {
      while (loop && this.loop === loop && this.watching === dir && this.log?.path === path) {
        this.watchHandle = watchFolder(dir);
        const paths = await this.watchHandle;
        if (this.loop !== loop || this.watching !== dir || this.log?.path !== path) break;
        if (!paths.length) { await cx.sleep(1000); continue; }
        if (paths.some((x) => norm(x) === norm(path) || norm(x) === norm(dir))) { this.dirty = true; this.tick(cx); }
      }
    });
  }

  async tick(cx) {
    // One step at a time; one that never ends (its program hung) is given up after 30 s.
    if (this.ticking && Date.now() - this.ticking < 30000) return;
    if (!shownNow(this.where)) { this.stop(); return; }
    const mine = this.ticking = Date.now();
    try { await this.step(cx); } finally { if (this.ticking === mine) this.ticking = 0; }
  }

  async step(cx) {
    const now = Date.now();
    const addr = wanted(this.where);
    if (addr !== this.addr) {
      this.keepDraft(); this.handOver(); this.watchHandle?.cancel(); this.watching = null; this.reset(addr); this.takeDraft(cx); this.focusInput(); cx.notify();
    }
    if (!addr) return;
    // A chat pane is called Chat (Herdr names a mod pane after its folder). Every chat pane gets the
    // same name, so any unnamed one of this tab can be named; one the person renamed keeps theirs.
    if (this.where.terminal) for (const x of panes()) if (x.mod === "terminal-chat" && !x.name && x.tab === activeTab()) run("pane.rename", { pane: x.pane, name: "Chat" });
    const k = terminals().find((x) => x.address === addr);
    const a = agents().find((x) => x.address === addr);
    this.p = providerOf(a, k) ?? this.p ?? FIRST;
    if (this.p.name !== this.inputsFor) this.makeInputs(this.p.name);
    // Herdr can say working after the turn ended while background work runs (a monitor): the
    // screen says which (live.js background), and then the chat is free, with a quiet mark.
    const raw = a?.status ?? k?.status?.state ?? null;
    if (raw !== "working") this.bg = null;
    let status = raw === "working" && this.bg ? "idle" : raw;
    const moved = status !== this.status;
    this.status = status;
    let changed = moved;
    // The agent left its terminal (the shell is still there): nothing is read off it or sent to it.
    const gone = Boolean(k) && !this.p.owns(k) && !this.p.owns(a);
    if (gone !== Boolean(this.gone)) { this.gone = gone; changed = true; }
    // Which session: again every few seconds (/clear and /resume start another).
    if (!this.sess || now - this.sessAt > 5000) {
      this.sessAt = now;
      const s = await this.p.findSession(k?.foreground?.pid ?? k?.pid, this.sess, k?.cwd ?? k?.foreground?.cwd);
      if (s && (s.id !== this.sess?.id || s.path !== this.sess?.path)) {
        const had = Boolean(this.sess?.id) && this.sess.id !== s.id;
        if (had) {
          // A command such as /clear can start a new log. Its history cannot confirm an old send.
          this.pending_sends = this.pending_sends.filter((p) => !this.p.send.startsNewSession?.(p.text));
          for (const p of this.pending_sends) { p.retired = true; p.state = "unconfirmed"; }
          this.withdrawn.clear(); this.claimed.clear(); this.lastSent = null;
        }
        this.sess = s; this.log = s.path ? new this.p.Log(s.path) : null; this.dirty = true;
        this.tl = null;
        this.rows = []; this.fileIndex = new Map(); this.checkingLinks = false; this.forget(); this.pinned = true; this.watching = null; this.seen = null; this.born.clear();
        this.firstStem = null; this.stemH.clear(); this.anim = null;
        if (had) this.note = "A new conversation started here (/clear or /resume)";
        changed = true;
        this.loadCatalog(cx);
      } else if (!s && !this.sess) { this.sess = { missing: true }; changed = true; }
    }
    // A hidden view drops its watch. On return the session can be identical but the log newer.
    if (this.loop && this.log && !this.watching) { this.watch(cx); this.dirty = true; this.screenAt = 0; }
    // The log: when the folder watch says it changed, and now and then while Claude works.
    if (this.log && (this.dirty || moved || ((status === "working" || status === "blocked") && now - this.readAt > 3000))) {
      if (await this.readLog(cx, moved)) changed = true;
    }
    // The screen: the question while it asks, the spinner while it works, the status lines.
    // Until delivery is resolved, keep checking even when the initial hc send is still pending.
    const every = this.activeSend() ? 1000 : raw === "working" ? 2000 : status === "blocked" || this.dialog ? 1500 : 20000;
    if (!gone && (moved || now - this.screenAt >= every)) {
      this.screenAt = now;
      const screen = await this.p.send.readScreen(ioOf(cx), addr);
      if (raw === "working") {
        const bg = this.p.screen.background(screen);
        if ((bg?.label ?? null) !== (this.bg?.label ?? null)) { this.bg = bg; changed = true; }
        const now2 = bg ? "idle" : "working";
        if (now2 !== status) { status = now2; this.status = status; if (this.log) this.rebuild(cx); }
      }
      // A question on screen, reported blocked or not (a confirm like "Switch model?" isn't).
      const d = status === "working" ? null : this.p.screen.dialogOn(screen, status === "blocked");
      if ((d?.sig ?? null) !== (this.dialog?.sig ?? null)) { this.dialog = d; this.dialogAt = Date.now(); this.drawerOn = null; this.drawerWant = null; }
      this.dialogKind = this.p.screen.dialogKind(this.dialog, this.pendingTool);
      this.spin = status === "working" ? this.p.screen.spinner(screen) : null;
      // A question covers the status lines: keep the last ones read.
      // (its own words, like "Switching to Sonnet 5.5", aren't the status line).
      const line = d ? {} : this.p.screen.statusLine(screen);
      if (line.model || line.mode) this.line = { ...this.line, ...Object.fromEntries(Object.entries(line).filter(([, v]) => v != null)) };
      if (!this.held()) await this.checkDelivery(screen, cx);
      await this.readLimits();
      changed = true;
    }
    // The switch's change landed (or failed): its result shows in the usage card.
    if (this.p.usage.result() !== this.relay) { this.relay = this.p.usage.result(); changed = true; }
    // The queue: the next message once Claude is free.
    const q = this.queue();
    if (q.length && !gone && !this.sending && !this.takingBack && status !== "working" && !this.held() && this.editing == null) {
      // Use the same lane, cursor, Esc and unknown-command check as a direct submission.
      this.setQueue(q.slice(1));
      this.sendNow(q[0], cx, false, { queued: true });
      changed = true;
    }
    // A running turn's clock: a frame a second while it shows. A picture copied for its thumbnail.
    if (status === "working" || status === "blocked" || this.redraw) { changed = true; this.redraw = false; }
    // Diagrams scrolled into view and not made yet (mermaid.js): made now, the chat redrawn after.
    if (this.diagrams.waiting) cx.spawn(async (cx) => { if (await this.diagrams.run()) cx.notify(); });
    if (changed) cx.notify();
  }

  async readLog(cx, moved = false) {
    this.dirty = false; this.readAt = Date.now();
    const first = this.log.end == null;
    if (first) { this.loading = true; cx.notify(); }
    try {
      const more = await this.log.more();
      if (more || first || moved) this.rebuild(cx);
      const recovered = this.readError != null;
      this.readError = null;
      return more || first || moved || recovered;
    } catch (e) {
      this.readError = String(e?.message ?? e);
      this.dirty = true;
      return true;
    } finally { this.loading = false; }
  }

  rebuild(cx) {
    if (!this.log) return;
    const live = this.status === "working" || this.status === "blocked";
    const tl = this.p.buildTimeline(this.log.records, { live, cwd: this.sess?.cwd });
    this.tl = tl; this.rows = tl.rows.filter((r) => !this.withdrawn.has(r.key)); this.model = tl.model; this.usage = tl.usage; this.todos = tl.todos;
    this.pendingTool = tl.pending;
    this.askPending = tl.pending?.name === "AskUserQuestion";
    this.dialogKind = this.p.screen.dialogKind(this.dialog, this.pendingTool);
    this.claimSent();
    // What arrived since the last look fades in (not what the first read finds).
    const keys = this.items().map((it) => it.key);
    if (this.seen) {
      let n = 0;
      for (const key of keys) if (!this.seen.has(key.split("|").slice(0, 2).join("|"))) {
        const delay = key.startsWith("md|") || key.startsWith("code|") ? Math.min(n++, 6) * 140 : 0;
        this.born.set(key, { on: false, delay });
        if (!this.pinned && !key.startsWith("p|") && !key.startsWith("file|")) this.fresh++;
      }
    }
    this.seen = new Set(keys.map((k) => k.split("|").slice(0, 2).join("|")));
    if ([...this.born.values()].some((b) => !b.on)) cx?.timer.after(32, (cx) => { for (const b of this.born.values()) b.on = true; cx.notify(); cx.timer.after(1800, (cx) => { this.born.clear(); cx.notify(); }); });
  }

  dropPending(p) { this.pending_sends = this.pending_sends.filter((x) => x !== p); }
  dismissPending(p, cx) { this.dropPending(p); cx.notify(); }

  /** The most recent typed message, including one logged before the terminal replied.
   *  A dismissed or unconfirmed bubble never keeps Esc bound or the fast poll running. */
  activeSend() {
    return this.pending_sends.findLast((p) => p.position != null && p.state !== "unconfirmed") ?? this.lastSent;
  }

  claimSent() {
    const above = this.log.prepended ?? 0;
    for (const { row, bubble } of claimRows(this.rows, this.pending_sends, this.claimed, above)) {
      this.claimed.add(row.key);
      this.dropPending(bubble);
      bubble.state = "recorded";
      bubble.key = row.key;
      bubble.recordIndex = row.recordIndex - above;
      this.lastSent = bubble;
    }
    if (this.lastSent && (this.tl.lastResponse - above >= this.lastSent.recordIndex ||
        !this.rows.some((r) => r.key === this.lastSent.key))) this.lastSent = null;
  }

  /** Observe the prompt while a message is in flight. A local command may be working well
   *  before it's logged. Once idle, read the transcript AFTER the screen: a fast reply can
   *  already have left a grey suggestion in the box before the folder watch fires. */
  async checkDelivery(screen, cx) {
    const p = this.activeSend() ?? this.pending_sends.findLast((x) => x.state === "unconfirmed" && !x.retired);
    if (!p) return;
    const prompt = this.p.screen.promptBody(screen)?.text;
    const working = this.status === "working" || Boolean(this.p.screen.spinner(screen));
    // A delivery acknowledgement can precede the first working status, especially for local commands.
    if (!working && p.state === "unconfirmed") return;
    if (working) p.sawWork = true;
    if (working || !p.submitted || prompt == null) {
      p.state = deliveryState(p, { working, prompt });
      return;
    }
    if (this.log) {
      await this.readLog(cx);
      if (this.readError || this.dirty || this.log.end !== this.log.size || p !== this.activeSend()) return;
    }
    if (this.interrupting) return;
    if (this.log && takenBack({ candidate: p, prompt, working, lastResponse: this.tl.lastResponse - (this.log.prepended ?? 0) }) &&
        this.p.send.returnedPrompt(p, prompt)) {
      await this.takeBack(p, prompt, cx);
      return;
    }
    for (const waiting of this.pending_sends) waiting.state = deliveryState(waiting, { working, prompt });
    if (p === this.lastSent) this.lastSent = null;
  }

  finishTracking(p) {
    if (p === this.lastSent) this.lastSent = null;
    else { p.state = "unconfirmed"; p.retired = true; }
  }

  restore(p, cx) {
    const draft = prependDraft(p, { text: this.text(), images: this.images });
    this.setText(draft.text, cx, draft.images);
    this.focusInput();
  }

  /** A take-back is inferred, so leave a different/newly edited prompt alone. No key is
   *  delivered to another terminal, a question or a turn that has started in the meantime. */
  async takeBack(p, prompt, cx) {
    const io = ioOf(cx), addr = this.addr, current = this.currentTarget();
    this.takingBack = true;
    try {
      const now = await this.p.send.stateOf(io, addr);
      if (!now.live || now.status === "working" || now.status === "blocked") return;
      const again = this.p.screen.promptBody(await this.p.send.readScreen(io, addr));
      if (!current() || p !== this.activeSend()) return;
      // Do not let a later poll turn a newly typed draft into our returned message.
      if (again?.text !== prompt) { this.finishTracking(p); return; }
      if (this.dirty || this.sending) return;
      const cleared = await io.hc(["keys", addr, "ctrl+c"]).catch(() => null);
      if (p !== this.activeSend()) return;
      if (cleared?.code !== 0) {
        this.finishTracking(p);
        this.note = "Couldn't clear the returned text. Check the terminal.";
        return;
      }
      this.dropPending(p);
      if (p.key) {
        this.withdrawn.add(p.key);
        this.rows = this.rows.filter((r) => r.key !== p.key);
        this.lastSent = null;
      }
      const typed = this.text().trim();
      this.restore(p, cx);
      this.note = typed ? "Taken back: the message is in the box again, above what you were typing" : "Taken back: the message is in the box again";
    } finally { this.takingBack = false; this.screenAt = 0; }
  }

  queue() { return ((shared(QUEUE) ?? {})[this.addr] ?? []).map(asMessage); }
  setQueue(list) {
    const all = { ...(shared(QUEUE) ?? {}) };
    if (list.length) all[this.addr] = list; else delete all[this.addr];
    setShared(QUEUE, all);
  }

  // ------------------------------------------------------------------ the command list

  /** The agent's commands for this folder: from the cache, asked again when old (the provider
   *  asks the agent); what is on disk when it can't be asked. */
  loadCatalog(cx) {
    const cwd = this.sess?.cwd;
    if (!cwd || this.catalogLoading) return;
    const had = catalogs.get(cwd);
    if (had && Date.now() - had.at < CATALOG_AGE) return;
    this.catalogLoading = true;
    cx.spawn(async (cx) => {
      const file = `${dataDir()}/catalog.json`;
      let cache = {};
      try { cache = JSON.parse((await readTextFile(file)) ?? "{}") ?? {}; } catch { cache = {}; }
      const hit = cache[cwd]?.v === CATALOG_V ? cache[cwd] : null;
      if (hit?.catalog) catalogs.set(cwd, { at: hit.at, catalog: hit.catalog });
      const store = async (catalog) => {
        catalogs.set(cwd, { at: Date.now(), catalog });
        let old = null;
        try { old = await readTextFile(file); } catch { old = null; }
        let all = {};
        try { all = JSON.parse(old ?? "{}") ?? {}; } catch { all = {}; }
        const keep = Object.entries(all).filter(([k, v]) => k !== cwd && v?.catalog).sort((a, b) => b[1].at - a[1].at).slice(0, 5);
        await mkdir(dataDir(), { recursive: true }).catch(() => null);
        await writeTextFile(file, JSON.stringify(Object.fromEntries([[cwd, { at: Date.now(), v: CATALOG_V, catalog }], ...keep])), old).catch(() => null);
      };
      let asked = false;
      if (!hit || Date.now() - hit.at > CATALOG_AGE) {
        const catalog = await this.p.commands.ask(cwd, { dataDir: dataDir(), modDir: modDir() });
        if (catalog) { await store(catalog); asked = true; }
        else if (!catalogs.get(cwd)) {
          catalogs.set(cwd, { at: Date.now() - CATALOG_AGE + 600000, catalog: this.p.commands.fallback(await this.p.commands.scan(cwd)) });
        }
      }
      this.catalogLoading = false;
      if (this.menu?.kind === "slash") this.updateMenu();
      cx.notify();
      // Asked again once the MCP servers have connected: their prompts join the list.
      if (asked) {
        const late = await this.p.commands.ask(cwd, { dataDir: dataDir(), modDir: modDir(), late: true });
        if (late && late.commands.length > (catalogs.get(cwd)?.catalog?.commands.length ?? 0)) {
          await store(late);
          if (this.menu?.kind === "slash") this.updateMenu();
          cx.notify();
        }
      }
    });
  }

  /** The skill folders again when the / menu opens (a few small reads, at most every 20 s). */
  scanDisk(cx) {
    const cwd = this.sess?.cwd;
    if (!cwd || Date.now() - (onDisk.get(cwd)?.at ?? 0) < 20000) return;
    onDisk.set(cwd, { at: Date.now(), found: onDisk.get(cwd)?.found ?? [] });
    cx.spawn(async (cx) => {
      onDisk.set(cwd, { at: Date.now(), found: await this.p.commands.scan(cwd) });
      if (this.menu?.kind === "slash") this.updateMenu();
      cx.notify();
    });
  }

  /** The folder's files for the @ menu (git's list, else the top two levels), kept a minute. */
  loadFiles(cx) {
    const cwd = this.sess?.cwd;
    if (!cwd || this.filesLoading) return;
    const had = fileLists.get(cwd);
    if (had && Date.now() - had.at < 60000) return;
    this.filesLoading = true;
    cx.spawn(async (cx) => {
      let files = [];
      const r = await exec("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd, timeout: 8000 }).catch(() => null);
      if (r?.code === 0) files = r.stdout.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 20000);
      else {
        for (const n of (await readdir(cwd).catch(() => [])) ?? []) {
          if (n.startsWith(".")) continue;
          const sub = await readdir(`${cwd}/${n}`).catch(() => null);
          if (sub) for (const m of sub.slice(0, 200)) files.push(`${n}/${m}`); else files.push(n);
        }
      }
      fileLists.set(cwd, { at: Date.now(), files });
      this.filesLoading = false;
      if (this.menu?.kind === "at") this.updateMenu();
      cx.notify();
    });
  }

  // ------------------------------------------------------------------ the composer

  /** The composer's message: its text with "[Image k]" where each picture sits (send.js). */
  text() { return (this.slash ? this.single.value() : contentToMessage(this.input.content()).text).replace(/\n$/, ""); }
  /** Puts a message in the composer; `images` are the pictures its marks point at. */
  setText(v, cx, images = this.images) {
    const slash = !images.length && (Boolean(menuOf(v)?.kind === "slash") || (/^\/\S*( [^\n]*)?$/.test(v) && this.slash));
    const content = messageToContent(slash ? "" : v, slash ? [] : images, () => `img-${++this.tokenN}`);
    this.input.set_value(content);
    this.images = contentToMessage(content).images;
    this.single.set_value(slash ? v : "");
    this.slash = slash;
    const end = slash ? v.length : content.text.length;
    (slash ? this.single : this.input).set_selected_range({ start: end, end });
    this.updateMenu();
    cx?.notify();
  }
  focusInput() { (this.slash ? this.single : this.input).focus(); }

  /** What the empty box says: what a message does now (queue, decline, answer, keep planning). */
  placeholderNow() {
    const short = this.mw > 0 && this.mw < fs(510);
    if (this.status === "blocked" && this.dialog) {
      if (this.askPending) return short ? "compactAsk" : "ask";
      if (this.dialogKind === "permission") return short ? "compactPermission" : "permission";
      if (this.dialogKind === "plan") return short ? "compactPlan" : "plan";
    }
    if (this.status === "working") {
      if (this.steerDefault) return short ? "compactSteer" : "steer";
      return short ? "compactWorking" : "working";
    }
    return "idle";
  }

  /** A textarea for each placeholder (menus.js placeholders), for agent `name`. Never from render:
   *  init, and the event that finds the agent's name changed. What is in the box stays. */
  makeInputs(name) {
    const was = this.input ?? null;
    this.inputsFor = name;
    this.inputs = new Map(Object.entries(placeholders(name)).map(([kind, placeholder]) => {
      const s = TextareaState.new({ placeholder });
      s.set_auto_grow(1, 8);            // one line to start, as tall as 8 before it scrolls
      s.on("submit", (e, cx) => { if (!e.shift) this.submit(cx, { steer: Boolean(e.secondary) }); });
      s.on("change", (_e, cx) => this.typed(cx));
      s.on("paste_other", (_e, cx) => this.pasteImage(cx));
      s.on("focus", (_e, cx) => { this.inputFocused = true; this.switchInput(this.placeholderNow(), cx); });
      s.on("blur", () => { this.inputFocused = false; });
      return [kind, s];
    }));
    this.input = this.inputs.get(this.placeholderNow?.() ?? "idle") ?? this.inputs.get("idle");
    if (was) { try { this.input.set_value(was.content()); } catch {} if (this.inputFocused) this.input.focus(); }
  }

  /** To the textarea for placeholder `kind`, while the box is empty; it keeps the keyboard if the
   *  box had it. Switches only (never makes one). */
  switchInput(kind, cx) {
    const want = this.inputs.get(kind);
    if (!want || want === this.input || this.slash || this.text() !== "" || this.images.length) return;
    const focused = this.inputFocused;
    this.input = want;
    if (focused) cx.timer.after(0, () => { if (this.input === want) want.focus(); });
  }

  /** Render: the placeholder that fits now, but only while the box doesn't have the keyboard: an
   *  input method may be composing in it, which a mod can't see, and a switch would drop it. With
   *  the keyboard it switches when the box takes it (focus) and when a message is sent. */
  pickInput(cx) {
    if (!this.inputFocused) this.switchInput(this.placeholderNow(), cx);
  }


  /** Leaving an agent: what is in the box is kept for it (text, picture chips where they sit, cursor). */
  keepDraft() {
    if (!this.addr) return;
    let draft = { text: this.text(), images: [...this.images] };
    // A preflight still in progress cannot send once we switch agents. Keep those words too.
    const typing = this.pending_sends.filter((p) => p.position == null);
    for (const p of typing.reverse()) draft = prependDraft(p, draft);
    if (!draft.text.trim() && !draft.images.length) { drafts.delete(this.addr); return; }
    if (!typing.length) { draft.slash = this.slash; draft.sel = (this.slash ? this.single : this.input).selected_range(); }
    drafts.set(this.addr, draft);
  }
  /** Coming to an agent: its own draft back, or an empty box. */
  takeDraft(cx) {
    const d = this.addr ? drafts.get(this.addr) : null;
    this.setText(d?.text ?? "", cx, d?.images ?? []);
    if (d?.sel && d.slash === this.slash) try { (this.slash ? this.single : this.input).set_selected_range(d.sel); } catch {}
    this.histAt = -1;
  }

  /** After an edit: the pictures are the tokens left, numbered again in order. */
  syncImages() {
    const content = this.input.content();
    this.images = contentToMessage(content).images;
    const spans = [...(content.tokens ?? [])].sort((a, b) => a.range.start - b.range.start);
    let k = 0;
    const labels = spans.map((s) => (isFileToken(s.token) ? s.token.label : `Image ${++k}`));
    if (spans.every((s, i) => s.token.label === labels[i])) return;
    const sel = this.input.selected_range();
    this.input.set_value({ text: content.text, tokens: spans.map((s, i) => ({ range: s.range, token: { ...s.token, label: labels[i] } })) });
    this.input.set_selected_range(sel);
  }

  /** A picture put where the cursor is, as a token (pasted, dropped or picked). */
  addImage(path, cx) {
    if (this.slash) this.leaveSlash(cx, "");
    this.input.replace_with_token({ id: `img-${++this.tokenN}`, text: String(path), label: `Image ${this.images.length + 1}` });
    this.syncImages();
  }

  /** A file that isn't a picture, as a chip where the cursor is (its name; sent as "@path"). */
  addFile(path, cx) {
    if (this.slash) this.leaveSlash(cx, "");
    this.input.replace_with_token({ id: `file-${++this.tokenN}`, text: `@${mentionText(path, this.sess?.cwd ?? null)}`, label: String(path).split(/[\\/]/).pop() });
    this.input.replace(" ");
  }

  /** A file chip clicked (its ✕): the chip goes. */
  removeFile(id, cx) {
    const content = this.input.content();
    const s = (content.tokens ?? []).find((x) => x.token.id === id);
    if (!s) return;
    const end = content.text[s.range.end] === " " ? s.range.end + 1 : s.range.end;
    const cut = end - s.range.start;
    this.input.set_value({ text: content.text.slice(0, s.range.start) + content.text.slice(end),
      tokens: content.tokens.filter((x) => x !== s).map((x) => (x.range.start > s.range.start ? { ...x, range: { start: x.range.start - cut, end: x.range.end - cut } } : x)) });
    this.input.set_selected_range({ start: s.range.start, end: s.range.start });
    this.typed(cx);
    this.focusInput();
  }

  /** A picture's ✕ in the composer: its token goes, and the marks after it count down. */
  removeImage(i, cx) {
    const m = contentToMessage(this.input.content());
    const text = m.text.replace(`[Image ${i + 1}]`, "").replace(/\[Image (\d+)\]/g, (s, k) => (Number(k) > i + 1 ? `[Image ${Number(k) - 1}]` : s));
    this.setText(text, cx, m.images.filter((_, j) => j !== i));
    this.focusInput();
  }

  /** Each change: the menus follow the text; a / at the start moves to the one-row line. */
  typed(cx) {
    const v = this.slash ? this.single.value() : this.input.value();
    // Emptied by a key (nothing is being composed then): the box says what fits now.
    if (!this.slash && v === "") this.switchInput(this.placeholderNow(), cx);
    if (!this.slash && /^\/[^\s\n]*$/.test(v)) {
      this.slash = true; this.single.set_value(v); this.single.set_selected_range({ start: v.length, end: v.length }); this.input.set_value("");
      cx.timer.after(0, () => this.single.focus());
    } else if (this.slash && !v.startsWith("/")) this.leaveSlash(cx, "");
    if (!this.slash) this.syncImages();
    this.histAt = -1;
    if (this.slash) this.scanDisk(cx);
    this.updateMenu();
    if (this.menu?.kind === "at") this.loadFiles(cx);
    cx.notify();
  }

  leaveSlash(cx, add) {
    const v = this.single.value() + add;
    this.slash = false;
    this.input.set_value(v); this.input.set_selected_range({ start: v.length, end: v.length }); this.single.set_value("");
    cx.timer.after(0, () => this.input.focus());
    this.updateMenu();
    cx.notify();
  }

  updateMenu() {
    const m = menuOf(this.text());
    if (this.menu && !["slash", "at"].includes(this.menu.kind) && !m) return;   // a chip's pick stays
    if (!m) { this.menu = null; this.drawerOn = null; this.drawerWant = null; return; }
    const cwd = this.sess?.cwd;
    if (m.kind === "slash") {
      const cat = this.p.commands.withFound(catalogs.get(cwd)?.catalog, onDisk.get(cwd)?.found);
      const list = menuItems(cat, m.query, 60, { inline: Boolean(m.inline) });
      const total = m.inline ? (cat?.commands ?? []).filter((c) => c.skill && c.source !== "MCP").length : cat?.commands.length ?? 0;
      this.menu = { kind: "slash", query: m.query, start: m.start, inline: Boolean(m.inline), items: list, at: Math.min(this.menu?.kind === "slash" ? this.menu.at : 0, Math.max(0, list.length - 1)), total };
    } else {
      const list = fileItems(fileLists.get(cwd)?.files ?? [], m.query, 40);
      this.menu = { kind: "at", query: m.query, start: m.start, items: list, at: 0 };
    }
    this.showDrawer(this.menu.kind);
  }

  /** A drawer comes in: drawn at opacity 0, then 1 (150 ms; render turns it on a frame later). */
  showDrawer(id) {
    if (this.drawerOn === id) return;
    this.drawerWant = id;
  }

  /** `outside`: a press outside a chip's card closed it, so that chip's own click right after
   *  doesn't open it again. */
  closeMenu(cx, outside = false) {
    if (outside && this.menu) this.menuShut = { kind: this.menu.kind, at: Date.now() };
    this.menu = null; this.drawerOn = null; this.drawerWant = null; cx.notify();
  }
  justShut(kind) { return this.menuShut?.kind === kind && Date.now() - this.menuShut.at < 300; }

  pickMenu(i, cx, run = true) {
    const m = this.menu;
    if (!m) return;
    const item = m.items[i];
    if (item == null) return;
    if (m.kind === "slash" && m.inline) {
      // Mid-sentence: the skill's name goes in where the / is, as Claude Code's Tab puts it.
      const cur = this.text();
      this.menu = null; this.drawerOn = null; this.drawerWant = null;
      this.setText(`${cur.slice(0, m.start)}/${item.name} `, cx);
    } else if (m.kind === "slash") {
      const v = `/${item.name} `;
      this.menu = null; this.drawerOn = null; this.drawerWant = null;
      if (run && !item.hint && !this.p.commands.opensInTerminal(item.name, "x")) { this.setText(`/${item.name}`, cx); this.submit(cx); return; }
      this.setText(v, cx);
    } else if (m.kind === "at") {
      const cur = this.text();
      const v = `${cur.slice(0, m.start)}@${item.includes(" ") ? `"${item}"` : item} `;
      this.menu = null; this.drawerOn = null; this.drawerWant = null;
      this.setText(v, cx);
    } else if (m.kind === "mode") {
      this.pickMode(item, cx);
      return;
    } else {
      // The card goes back to the slider, with that model's levels (its effort kept, or the nearest).
      if (!item.current) this.sendCommand(`/model ${item.value}`, cx);
      // Its name as the chip will say it (the status line's "Sonnet 5.5"), not its description.
      m.picked = modelName(item);
      m.items = m.items.map((x) => ({ ...x, current: x === item }));
      m.efforts = effortsOf(catalogs.get(this.sess?.cwd)?.catalog, item.description);
      m.effort = m.efforts[effortAt(m.efforts, m.effort)];
      this.syncSlider();
      this.modelPage("slider", cx);
      return;
    }
    this.focusInput();
    cx.notify();
  }

  /** Which of ↑ ↓ Tab Esc keyDown would take now (keys.js). */
  wantedKeys() {
    return wantedKeys({ menu: this.menu, slash: this.slash, text: this.text(), histAt: this.histAt, history: this.tl?.history?.length ?? 0, preview: this.preview,
      usageOpen: this.usageOpen, sending: Boolean(this.sendJob), working: this.status === "working", asking: this.dialogKind === "other",
      pending: Boolean(this.activeSend()) });
  }

  /** The composer's keys: the menus' ↑ ↓ Tab Enter Esc, Alt+digit for a question's options,
   *  ↑ ↓ in an empty box for the messages sent before, Esc to stop. */
  keyDown(e, cx) {
    const k = e.keystroke ?? e.key;
    if (this.preview && k === "escape") { this.closePreview(cx); cx.stop_propagation(); return true; }
    if (this.usageOpen && k === "escape") { this.closeUsage(cx); cx.stop_propagation(); return true; }
    const m = this.menu;
    if (m && m.items.length && (k === "up" || k === "down")) {
      m.at = (m.at + (k === "down" ? 1 : m.items.length - 1)) % m.items.length; this.menuJump = true; cx.stop_propagation(); cx.notify(); return true;
    }
    if (m?.slider && (k === "left" || k === "right")) { this.stepEffort(k === "right" ? 1 : -1, cx); cx.stop_propagation(); return true; }
    if (k === "shift-tab" && !this.slash) { this.cycleMode(cx); cx.stop_propagation(); return true; }
    if (m && k === "tab") { this.pickMenu(m.at, cx, false); cx.stop_propagation(); return true; }
    if (m && k === "escape") { this.closeMenu(cx); cx.stop_propagation(); return true; }
    if (!m && k === "escape" && this.dialog && this.dialogKind === "other") { this.cancelDialog(cx); cx.stop_propagation(); return true; }
    const digit = /^alt-([1-9])$/.exec(k);
    if (digit) {
      const n = Number(digit[1]);
      if (this.askPending && this.status === "blocked") this.askPick(n - 1, cx);
      else if (this.dialog && this.dialog.options.some((o) => o.n === n)) this.answerOption(n, cx);
      cx.stop_propagation();
      return true;
    }
    if (!m && (k === "up" || k === "down") && !this.text().trim() || (k === "up" || k === "down") && this.histAt >= 0 && !m) {
      const h = this.tl?.history ?? [];
      if (!h.length) return false;
      this.histAt = k === "up" ? Math.min(h.length - 1, this.histAt + 1) : this.histAt - 1;
      const at = this.histAt;
      this.setText(at >= 0 ? h[h.length - 1 - at] : "", cx, []);
      this.histAt = at;
      cx.stop_propagation();
      return true;
    }
    if (!m && k === "escape" && (this.sendJob || this.status === "working" || this.activeSend())) {
      this.stopTurn(cx); cx.stop_propagation(); return true;
    }
    return false;
  }

  // ------------------------------------------------------------------ sending

  /** Enter or Send: what it does depends on what Claude is doing. Working: queued (steer: typed
   *  in now, read at Claude's next step). A question: the answer, or for a permission, "no, do
   *  this instead". A command that draws in the terminal switches there. */
  submit(cx, { steer = false } = {}) {
    // Enter in a chip's card: the row chosen in a list; on the slider (applied already), done.
    if (this.menu && ["model", "mode"].includes(this.menu.kind) && !this.text().trim()) {
      if (this.menu.slider) { this.closeMenu(cx); this.focusInput(); } else this.pickMenu(this.menu.at, cx);
      return;
    }
    if (this.menu && ["slash", "at"].includes(this.menu.kind) && this.menu.items.length && !/\s/.test(this.text().slice(1))) {
      const it = this.menu.items[this.menu.at];
      if (this.menu.kind === "at" || (it && `/${it.name}` !== this.text())) { this.pickMenu(this.menu.at, cx); return; }
    }
    const raw = this.text();
    const text = this.p.send.cleanText(raw);
    const images = [...this.images];
    if (!this.addr) return;
    if (images.length && this.status === "blocked" && (this.askPending || this.dialogKind === "permission" || this.dialogKind === "plan")) {
      this.note = "This answer only takes text. Send pictures after the question closes.";
      cx.notify(); return;
    }
    if (this.status === "blocked" && this.askPending) { this.askSubmit(text, cx); return; }
    if (!text && !images.length) return;
    const clear = () => {
      this.setText("", cx, []); this.note = null; this.histAt = -1; this.menu = null; this.drawerOn = null; this.drawerWant = null;
      // Sent, with nothing composed yet: the box says what the next message does (Claude works now).
      this.switchInput(this.status === "blocked" ? this.placeholderNow() : this.steerDefault ? "steer" : "working", cx);
    };
    if (this.editing != null) {
      const q = this.queue(); q.splice(Math.min(this.editing, q.length), 0, { text, images }); this.setQueue(q); this.editing = null; clear(); cx.notify(); return;
    }
    if (this.status === "blocked" && this.dialog && (this.dialogKind === "permission" || this.dialogKind === "plan")) {
      if (this.settling()) return;
      clear();
      this.sendNow({ text, images: [] }, cx, false, { decline: this.dialog.sig });
      return;
    }
    if (text.startsWith("/") && !images.length) { clear(); this.sendCommand(text, cx); return; }
    if (this.status === "working" && (steer || this.steerDefault)) { clear(); this.sendNow({ text, images }, cx, true); return; }
    if (this.status === "working" || this.held() || this.queue().length) {
      this.setQueue([...this.queue(), { text, images }]); clear(); this.pinned = true; cx.notify(); return;
    }
    clear();
    this.sendNow({ text, images }, cx, false);
  }

  sendNow(m, cx, steer, { queued = false, decline = null } = {}) {
    if (!decline && (!this.sess || this.loading || this.takingBack)) {
      this.setQueue([...this.queue(), m]); cx.notify(); return;
    }
    const addr = this.addr, provider = this.p, current = this.currentTarget();
    const command = !decline && !steer && m.text.startsWith("/") && !m.images.length;
    const [name, ...args] = command ? m.text.slice(1).split(/\s+/) : [];
    const term = command && provider.commands.opensInTerminal(name, args.join(" "));
    const job = { ...m, steer, at: ++this.sendSeq, state: "sending" };
    this.sendJob = job;
    if (!term) this.pending_sends.push(job);
    this.pinned = true;
    this.busy(cx, async (io, task) => {
      io.cancelled = () => job.cancelled || !current();
      io.typing = () => {
        // Snapshot immediately before hc send, not on enqueue and not after its promise.
        job.position = (this.log?.records.length ?? 0) - (this.log?.prepended ?? 0);
        this.lastSent = null;
        for (const p of this.pending_sends) if (p.state === "unconfirmed") p.retired = true;
        this.screenAt = 0;
      };
      if (term) io.dispatched = () => { if (current()) this.toTerminal(); };
      io.followUp = (check) => task.spawn(async (next) => {
        const result = await check(ioOf(next));
        if (!result.ok && this.addr === addr && this.pending_sends.includes(job)) {
          this.dropPending(job); this.note = result.note; next.notify();
        }
      });
      let r;
      try {
        if (io.cancelled()) r = { ok: false, reason: "cancelled", note: provider.send.NOTES.cancelled };
        else if (decline) r = await provider.send.declineWith(io, addr, decline, m.text);
        else if (command && !term) r = await provider.send.sendCommand(io, addr, m.text);
        else r = await provider.send.sendText(io, addr, m.text, { images: m.images, steer });
      } catch (e) {
        r = { ok: false, note: String(e?.message ?? e) };
      }
      if (addr !== this.addr) return r;
      if (this.sendJob === job) this.sendJob = null;
      if (r.ok) {
        job.submitted = true; job.aside = r.aside;
        if (!this.log) this.sessAt = 0;
      } else {
        this.dropPending(job);
        if (this.lastSent === job) this.lastSent = null;
        if (r.reason === "working" || r.reason === "blocked") {
          this.setQueue(queued ? [m, ...this.queue()] : [...this.queue(), m]);
          return { ok: true };
        }
        this.restore(job, task);
      }
      return r;
    });
  }

  /** A question is on screen (reported blocked or not): what's sent waits in the queue. */
  held() { return this.status === "blocked" || Boolean(this.dialog); }

  /** Esc for the question on screen, if it's still the same one. */
  cancelDialog(cx) {
    const d = this.dialog;
    if (!d || this.settling()) return;
    this.dispatchStop(cx, (io, addr) => this.p.send.cancelDialog(io, addr, d.sig));
  }

  /** A slash command: sent like a message (queued while Claude works); one that draws a screen
   *  in the terminal (/resume, /model with nothing after it) switches the tab there. */
  sendCommand(command, cx) {
    const m = { text: command, images: [] };
    if (this.status === "working" || this.held() || this.queue().length) {
      this.setQueue([...this.queue(), m]); cx.notify(); return;
    }
    this.sendNow(m, cx, false);
  }

  /** Serializes typing steps. Esc and supplemental screen checks run outside this lane. */
  busy(cx, step) {
    const addr = this.addr;
    this.sending = true;
    cx.notify();
    cx.spawn(async (cx) => {
      // One step at a time: a model then its effort, picked quickly, must not type over each other.
      const prev = this.lane;
      const run = (async () => {
        await prev;
        if (this.addr !== addr) return null;
        try { return await step(ioOf(cx), cx); }
        catch (e) { return { ok: false, note: String(e?.message ?? e) }; }
      })();
      this.lane = run;
      const r = await run;
      if (this.addr !== addr) return;
      if (this.lane === run) { this.sending = false; this.lane = null; }
      if (r && !r.ok && r.note) this.note = r.note;
      this.dirty = true; this.screenAt = 0;
      cx.notify();
    });
  }

  /** A card that came up less than 400 ms ago takes no key or click: one meant for what was
   *  there before must not answer it. (Each answer also reads the screen again first and sends
   *  nothing when the question there is another: send.js `answer`.) */
  settling() { return Date.now() - (this.dialogAt ?? 0) < 400; }

  answerOption(n, cx) {
    const d = this.dialog;
    if (!d || this.settling()) return;
    this.busy(cx, async (io) => { const r = await this.p.send.answer(io, this.addr, d.sig, n); this.dialog = null; return r; });
  }

  /** The limits Claude's status line last sent for this session (the relay's file): read with the
   *  screen, so as often as that (2 s while Claude works, 20 s otherwise), and when the card opens. */
  async readLimits() {
    if (!this.p.usage.on() || !this.sess?.id) return false;
    const text = await this.p.usage.read(this.sess.id);
    if (text === this.limitsText) return false;
    this.limitsText = text; this.limits = this.p.usage.parse(text);
    return true;
  }

  /** The usage card, from either chip: open it (fading in), or close it. A press outside closes it
   *  first, so the chip's own click right after doesn't open it again. */
  toggleUsage(cx, from = "ctx") {
    if (this.usageOpen) return this.closeUsage(cx);
    if (Date.now() - this.usageClosedAt < 300) return;
    if (this.menu) this.closeMenu(cx);
    this.usageFrom = from;
    this.usageOpen = true; this.usageOn = false; cx.notify();
    cx.timer.after(16, (cx) => { if (this.usageOpen) { this.usageOn = true; cx.notify(); } });
    cx.spawn(async (cx) => { if (await this.readLimits()) cx.notify(); });
  }

  closeUsage(cx, outside = false) {
    if (!this.usageOpen) return;
    this.usageOpen = false; this.usageOn = false;
    if (outside) this.usageClosedAt = Date.now();
    cx.notify();
  }

  /** "Turn on usage limits": Settings > Look where the layout has the switch (Threads); else the
  *  chat's own switch, on or off. */
  openUsageSettings(cx, on = true) {
    this.closeUsage(cx);
    if (this.usageInLayout) { run("app.settings", { section: "look" }); return; }
    cx.spawn(async (cx) => { await this.p.usage.setOwn(on); this.syncUsage(); cx.notify(); });
  }

  /** Every provider's status line follows the switch (each does nothing while it is unchanged). */
  syncUsage() { for (const p of PROVIDERS) p.usage?.sync?.(); }

  /** A tab or its session may change while hc checks whether a key is still appropriate. */
  currentTarget() {
    const { addr, sess, claimed } = this;
    return () => Boolean(addr && this.claimed === claimed && this.addr === addr && wanted(this.where) === addr &&
      (!sess?.id || sess.id === this.sess?.id));
  }

  /** Esc and Stop do not wait on a paste, an unknown-command probe or a settings change. */
  stopTurn(cx) {
    const job = this.sendJob;
    if (job && job.position == null) { job.cancelled = true; return; }
    const pending = this.activeSend();
    if (!pending && this.status !== "working") return;
    this.dispatchStop(cx, async (io, addr) => {
      io.working = () => { if (pending) pending.sawWork = true; };
      const r = await this.p.send.interrupt(io, addr, { pending: Boolean(pending && !pending.stopRequested) });
      if (r.ok && pending) pending.stopRequested = true;
      return r;
    });
  }

  dispatchStop(cx, stop) {
    if (this.interrupting) return;
    const addr = this.addr, current = this.currentTarget();
    if (!current()) return;
    this.interrupting = true;
    cx.spawn(async (cx) => {
      try {
        const r = await stop({ ...ioOf(cx), cancelled: () => !current() }, addr);
        if (current() && !r.ok && r.note) this.note = r.note;
      } finally {
        if (addr === this.addr) {
          this.interrupting = false; this.dirty = true; this.screenAt = 0;
          cx.notify();
        }
      }
    });
  }

  /** The permission mode chip's menu: each mode and what it does, the current one ticked.
   *  Opening it changes nothing. */
  openMode(cx) {
    if (this.menu?.kind === "mode") { this.closeMenu(cx); return; }
    if (this.justShut("mode")) return;
    this.closeUsage(cx);
    const now = this.modeNow();
    const list = MODE_LIST.map((m) => ({ ...m, current: m.value === now }));
    this.menu = { kind: "mode", title: "Permission mode", items: list, at: Math.max(0, list.findIndex((x) => x.current)), confirm: false };
    this.drawerOn = null; this.drawerWant = null;
    this.showDrawer("mode");
    cx.notify();
  }

  /** A mode picked: Shift+Tab until the terminal shows it (send.js switchMode). Full access asks
   *  once more in the menu first. */
  pickMode(item, cx, sure = false) {
    if (item.current) { this.closeMenu(cx); this.focusInput(); return; }
    if (item.value === "bypassPermissions" && !sure) { this.menu.confirm = true; cx.notify(); return; }
    this.closeMenu(cx);
    this.focusInput();
    this.busy(cx, (io) => this.p.send.switchMode(io, this.addr, item.value));
  }

  cycleMode(cx) {
    this.busy(cx, async (io) => { const r = await this.p.send.pressKey(io, this.addr, "shift+tab"); await io.pause(400); return r; });
  }

  modeNow() { return this.line?.mode ?? this.tl?.mode ?? "default"; }

  /** To the terminal: in a pane, its terminal's pane takes the keyboard; in a block that follows
   *  a map, this tab's entry goes (the layout shows its terminals again) and its pane is focused. */
  toTerminal() {
    const w = this.where, addr = this.addr;
    if (w.follow) {
      const tab = activeTab(), map = { ...(shared(w.follow) ?? {}) };
      if (tab && tab in map) { delete map[tab]; setShared(w.follow, map); }
      if (w.stack && w.back) run("layout.select", { stack: w.stack, child: w.back });
    }
    const pane = addr && panes().find((x) => x.terminal === addr);
    if (pane) run("pane.focus", { pane: pane.pane });
  }

  // ------------------------------------------------------------------ the queue

  steerQueued(i, cx) {
    const q = this.queue(), m = q[i];
    if (!m) return;
    this.setQueue(q.filter((_, j) => j !== i));
    if (this.status === "working") this.sendNow(m, cx, true);
    else this.sendNow(m, cx, false);
  }

  editQueued(i, cx) {
    const q = this.queue();
    if (!q[i]) return;
    this.setQueue(q.filter((_, j) => j !== i));
    this.editing = i;
    this.setText(q[i].text, cx, [...q[i].images]);
    this.focusInput();
    cx.notify();
  }

  cancelEdit(cx) {
    const text = this.p.send.cleanText(this.text());
    if (text || this.images.length) { const q = this.queue(); q.splice(Math.min(this.editing ?? 0, q.length), 0, { text, images: this.images }); this.setQueue(q); }
    this.editing = null; this.setText("", cx, []); cx.notify();
  }

  removeQueued(i, cx) { this.setQueue(this.queue().filter((_, j) => j !== i)); cx.notify(); }

  // ------------------------------------------------------------------ Claude's question

  askState() {
    const id = this.pendingTool?.id ?? "-";
    if (!this.asks.has(id)) this.asks.set(id, { q: 0, answers: this.p.askQuestions(this.pendingTool).map(() => ({ picks: [] })), closed: false });
    return this.asks.get(id);
  }

  askPick(i, cx) {
    if (this.settling()) return;
    const qs = this.p.askQuestions(this.pendingTool), st = this.askState(), q = qs[st.q];
    if (!q || i < 0 || i >= q.options.length) return;
    const a = st.answers[st.q];
    if (q.multiSelect) a.picks = a.picks.includes(i) ? a.picks.filter((x) => x !== i) : [...a.picks, i].sort((x, y) => x - y);
    else { a.picks = [i]; if (st.q < qs.length - 1) st.q++; }
    cx.notify();
  }

  askGo(d, cx) { const st = this.askState(), n = this.p.askQuestions(this.pendingTool).length; st.q = Math.max(0, Math.min(n - 1, st.q + d)); cx.notify(); }

  /** Sends the answers: the picks, and what is typed as the shown question's own words. */
  askSubmit(text, cx) {
    const qs = this.p.askQuestions(this.pendingTool), st = this.askState(), d = this.dialog;
    if (!qs.length || !d || this.settling()) return;
    const answers = st.answers.map((a, i) => ({ picks: a.picks, other: i === st.q ? text : "" }));
    if (!answers.some((a) => a.picks.length || a.other)) { this.note = "Pick an option or type an answer"; cx.notify(); return; }
    this.setText("", cx);
    this.busy(cx, async (io) => this.p.send.answerAsk(io, this.addr, d.sig, qs, answers));
  }

  askSkip(cx) { this.cancelDialog(cx); }

  /** The model chip's menu: Claude Code's models (the current one ticked), and under them the
   *  current model's effort levels as one segmented row. Each pick is typed as a command. */
  openPick(kind, cx) {
    if (this.menu?.kind === kind) { this.closeMenu(cx); return; }
    if (this.justShut(kind)) return;
    this.closeUsage(cx);
    const cat = catalogs.get(this.sess?.cwd)?.catalog;
    const now = this.line?.model ?? this.p.modelLabel(this.model ?? "");
    const list = (cat?.models ?? []).map((m) => ({ value: m.value, label: m.label, description: m.description, current: Boolean(now) && m.description.startsWith(now) && m.value !== "default" }));
    if (!list.length) { this.note = "The model list isn't loaded yet"; cx.notify(); return; }
    this.menu = { kind, title: "Model", items: list, at: Math.max(0, list.findIndex((x) => x.current)),
      efforts: effortsOf(cat, now), effort: this.line?.effort ?? null, page: "slider", pageOn: true, slider: true };
    this.syncSlider();
    this.drawerOn = null; this.drawerWant = null;
    this.showDrawer(kind);
    cx.notify();
  }

  /** The slider for the menu's model: on the current effort (or the nearest). */
  syncSlider() {
    const m = this.menu;
    if (m?.efforts) m.eff = effortAt(m.efforts, m.effort);
  }

  /** The slider, drawn by us (composer.js effortSlider): a press on the track goes to the nearest
   *  step and starts a drag; moves anywhere in the window follow it; letting go applies it once.
   *  `x`: the pointer from the track's left edge, in the script's pixels. */
  effortDown(x, cx) {
    const m = this.menu;
    if (!m?.efforts) return;
    m.drag = true; m.eff = stepAt(x, m.efforts.length, EFFORT_TRACK); cx.notify();
  }
  effortMove(x, cx) {
    const m = this.menu;
    if (!m?.drag) return;
    const i = stepAt(x, m.efforts.length, EFFORT_TRACK);
    if (i !== m.eff) { m.eff = i; cx.notify(); }
  }
  effortUp(cx) {
    const m = this.menu;
    if (!m?.drag) return;
    m.drag = false;
    this.applyEffort(m.eff, cx);
  }

  /** The model card's two pages, the slider and the model list, faded and slid between. */
  modelPage(page, cx) {
    const m = this.menu;
    if (!m || m.kind !== "model") return;
    m.page = page; m.pageOn = false; m.slider = page === "slider";
    if (page === "list") m.at = Math.max(0, m.items.findIndex((x) => x.current));
    cx.notify();
    cx.timer.after(16, (cx) => { if (this.menu === m) { m.pageOn = true; cx.notify(); } });
  }

  /** The slider let go (or ← → settled) on step `i`: typed as /effort, once; the card stays. */
  applyEffort(i, cx) {
    const m = this.menu;
    const level = m?.efforts?.[i];
    if (!level || level === m.effort) return;
    m.effort = level;
    this.sendCommand(`/effort ${level}`, cx);
    cx.notify();
  }

  /** ← → on the slider: a step at once on screen, applied when the keys rest (400 ms). */
  stepEffort(d, cx) {
    const m = this.menu;
    if (!m?.efforts) return;
    const i = Math.max(0, Math.min(m.efforts.length - 1, (m.eff ?? 0) + d));
    m.eff = i;
    const tok = (this.stepTok = (this.stepTok ?? 0) + 1);
    cx.timer.after(400, (cx) => { if (this.stepTok === tok && this.menu === m) this.applyEffort(i, cx); });
    cx.notify();
  }

  // ------------------------------------------------------------------ pictures and files

  /** A picture on the clipboard (a paste with no text): saved beside Herdr, sent as its path. */
  pasteImage(cx) {
    if (window()?.platform !== "windows") { this.note = "Pasting a picture doesn't work on this computer yet: drop the file in"; cx.notify(); return; }
    const file = `${dataDir()}/paste-${Date.now()}.png`.replace(/\//g, "\\");
    cx.spawn(async (cx) => {
      const r = await exec("powershell", ["-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-File", `${modDir()}/paste-image.ps1`, file]).catch(() => null);
      if (r?.stdout.trim() === "ok") this.addImage(file, cx); else this.note = "No picture on the clipboard";
      cx.notify();
    });
  }

  dropped(paths, cx) {
    for (const p of paths ?? []) { if (IMAGE_EXT.test(p)) this.addImage(p, cx); else this.addFile(p, cx); }
    this.focusInput();
    cx.notify();
  }

  attach(cx) {
    cx.spawn(async (cx) => {
      const ps = await pickFiles({ prompt: "Attach", multiple: true });
      if (ps?.length) this.dropped(ps, cx);
    });
  }

  /** A picture's app-relative copy for image() (it reads only under the app folder): pasted
   *  ones are there already; others are copied once. undefined: not a picture to show. */
  thumb(path) {
    if (!path) return null;
    const p = String(path).replace(/\\/g, "/");
    const home = dataDir();
    if (p.toLowerCase().startsWith(home.toLowerCase() + "/")) return `data/terminal-chat/${p.slice(home.length + 1)}`;
    if (!IMAGE_EXT.test(p)) return undefined;
    if (thumbs.has(p)) return thumbs.get(p);
    thumbs.set(p, null);
    const name = `thumb-${[...p].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36)}${/\.\w+$/.exec(p)?.[0] ?? ".png"}`;
    (async () => {
      const bytes = await readFile(path);
      await mkdir(`${home}/thumbs`, { recursive: true }).catch(() => null);
      await writeFile(`${home}/thumbs/${name}`, bytes);
      thumbs.set(p, `data/terminal-chat/thumbs/${name}`); this.forget(); this.redraw = true;
    })().catch(() => null);
    return null;
  }

  // ------------------------------------------------------------------ the list

  clicked(key, cx) {
    const [kind, id] = key.split("|");
    const flip = (set, k) => { if (set.has(k)) set.delete(k); else set.add(k); };
    if (["hc", "cmd", "group", "tool", "fold", "mmdh"].includes(kind)) this.beginToggle(key, cx);
    if (kind === "file") {
      const file = this.lastShown.find((x) => x.it.key === key)?.it.file;
      if (file) openChatFile(file, this, cx);
      return;
    }
    if (kind === "resolve") {
      const p = this.pending_sends.find((x) => String(x.at) === id);
      if (p?.state !== "unconfirmed" || !this.downAt || Date.now() - this.downAt.at > 3000) return;
      const right = (this.W + this.mw) / 2 - this.downAt.x;
      const { show, dismiss, gap } = deliveryButtons(this.mw, font().size);
      if (right >= 0 && right < dismiss) this.dismissPending(p, cx);
      if (right >= dismiss + gap && right < dismiss + gap + show) this.toTerminal();
      return;
    }
    if (kind === "user" || kind === "p") {
      // A picture of a message, itself (not the row around it): shown large. The click that
      // closed the large view lands here too (the layer over the list doesn't stop it).
      if (this.preview || Date.now() - (this.previewShutAt ?? 0) < 500) return;
      const r = kind === "p" ? this.pending_sends.find((x) => `${x.at}` === id) : this.rows.find((x) => x.key === id);
      const i = r?.images?.length ? this.picClicked(key) : null;
      if (i != null) this.openPreview(r.images, i, cx);
    } else if (kind === "hc" || kind === "cmd" || kind === "group" || kind === "tool") flip(this.open, id);
    else if (kind === "fold") { const r = this.rows.find((x) => x.key === id); if (r?.running) flip(this.shut, id); else flip(this.open, id); }
    else if (kind === "acts") { const r = this.rows.find((x) => x.key === id); if (r) this.copy(r.key, r.text, cx); }
    else if (kind === "code") {
      const [rk, i] = [id.slice(0, id.lastIndexOf(":")), Number(id.slice(id.lastIndexOf(":") + 1))];
      const part = this.rows.find((x) => x.key === rk)?.parts?.[i];
      if (part) this.copy(id, part.code, cx);
    } else if (kind === "mmdh") flip(this.open, `mmd:${id}`);
    else if (kind === "mmd") {
      // A drawn diagram shows large; one shown as text is copied (one being drawn: nothing yet).
      const [rk, i] = [id.slice(0, id.lastIndexOf(":")), Number(id.slice(id.lastIndexOf(":") + 1))];
      const part = this.rows.find((x) => x.key === rk)?.parts?.[i];
      const e = part ? this.diagrams.peek(part.code, diagramColors()) : null;
      if (e?.state === "ok") this.openPreview([e.path], 0, cx, "Mermaid diagram", { [e.path]: { w: e.w, h: e.h } });
      else if (e?.state === "text") this.copy(id, part.code, cx);
    } else if (kind === "more") this.loadOlder(cx);
    cx.notify();
  }

  /** Which picture of a row the last press was on (pics.js), from where the press was in the list. */
  picClicked(key) {
    const d = this.downAt, geo = this.geo.get(key), z = this.z || 1;
    if (!d || !geo || Date.now() - d.at > 3000) return null;
    const top = rowTop(this.shownKeys ?? [], this.shownHeights ?? [], key);
    if (top == null) return null;
    const above = this.items().find((x) => x.key === key)?.above ?? 0;
    const y = d.y + this.list.offset().y / z - top - above;
    const x = d.x - (this.W - this.mw) / 2 - (this.mw - geo.w);
    return picAt(geo, x, y);
  }

  /** Pictures shown large over the chat (Esc, a click outside or × closes; ‹ › between them;
   *  Ctrl+wheel or − ＋ zoom, a drag or the wheel moves a zoomed one; keys in previewKey). `sizes`: known sizes by path. */
  openPreview(paths, at, cx, label = null, sizes = null) {
    const list = (paths ?? []).filter(Boolean);
    if (!list.length) return;
    this.preview = { paths: list, at: Math.min(at, list.length - 1), label, scale: null, dx: 0, dy: 0, sizes: new Map(Object.entries(sizes ?? {})), drag: null };
    const pv = this.preview;
    for (const p of list) if (!pv.sizes.has(p)) cx.spawn(async (cx) => {
      const size = await readFile(p).then(imageSize).catch(() => null);
      pv.sizes.set(p, size);
      if (this.preview === pv) cx.notify();
    });
    // The view takes the keyboard (Esc, ← →, 0, F) once it's drawn.
    cx.timer.after(0, () => { if (this.preview === pv) this.pvFocus.focus(); });
    cx.notify();
  }
  closePreview(cx) { this.preview = null; this.previewShutAt = Date.now(); this.focusInput(); cx.notify(); }

  previewLayer(t) {
    const pv = this.preview;
    const path = pv.paths[pv.at];
    const rel = this.thumb(path);
    const n = pv.paths.length, many = n > 1;
    const z = this.z || 1, W = Math.max(160, this.W), H = Math.max(160, this.H);
    const size = pv.sizes.get(path) ?? null;
    // Fit keeps the picture clear of the bars (pics.js frameBox); zoomed, it moves under them.
    const box = frameBox(W, H, many);
    const fit = fitScale(size, box.w, box.h), s = pv.scale ?? fit;
    const dw = size ? size.w * s : box.w, dh = size ? size.h * s : box.h;
    const pan = clampPan(pv.dx, pv.dy, dw, dh, box.w, box.h);
    pv.dx = pan.dx; pv.dy = pan.dy;
    const cxm = box.x + box.w / 2, cym = box.y + box.h / 2;
    const left = cxm - dw / 2 + pan.dx, top = cym - dh / 2 + pan.dy;
    const zoomTo = (to, px = 0, py = 0) => { if (!size) return; const m = zoomAt(pv, s, to, px, py); pv.scale = to; pv.dx = m.dx; pv.dy = m.dy; };
    const stop = (f) => (_e, cx) => { cx.stop_propagation(); f(cx); cx.notify(); };
    // A click carries no place: the press before it does.
    const onPic = (p) => { if (!p) return true; const x = p.x / z, y = p.y / z; return x >= left && x < left + dw && y >= top && y < top + dh; };
    const big = dw > box.w + 0.5 || dh > box.h + 0.5;
    const view = div().id("pv-view").absolute().top(0).left(0).w(W).h(H).overflow_hidden().when(big, (d) => d.cursor_grab())
      .on_scroll_wheel((e, cx) => {
        if (!size) return;
        cx.stop_propagation();
        if (e.modifiers?.control) {
          const lp = e.local_position ?? { x: cxm * z, y: cym * z };
          if (e.delta.y) zoomTo(stepFrom(s, e.delta.y > 0 ? 1 : -1), lp.x / z - cxm, lp.y / z - cym);
        } else { pv.dx += e.delta.x / z; pv.dy += e.delta.y / z; }
        cx.notify();
      })
      .on_mouse_down("left", (e) => { pv.drag = { x: e.position.x, y: e.position.y, at: e.local_position, dx: pv.dx, dy: pv.dy, moved: false }; })
      .on_mouse_move((e, cx) => {
        const d = pv.drag;
        if (!d || e.pressed_button !== "left" || !big) return;
        const mx = (e.position.x - d.x) / z, my = (e.position.y - d.y) / z;
        if (!d.moved && Math.hypot(mx, my) < 4) return;
        d.moved = true; pv.dx = d.dx + mx; pv.dy = d.dy + my; cx.notify();
      })
      .on_click((e, cx) => {
        cx.stop_propagation();
        const moved = pv.drag?.moved, at = pv.drag?.at; pv.drag = null;
        // A click on the dark around the picture closes it, as anywhere else outside it.
        if (!moved && !onPic(at)) this.closePreview(cx);
      })
      .child(rel && size ? image(rel).absolute().left(left).top(top).w(dw).h(dh)
        : div().absolute().left(box.x).top(box.y).w(box.w).h(box.h).flex().items_center().justify_center()
          .child(rel ? image(rel).size_full() : div().text_size(TS.ui()).text_color(t.dim).child(rel === null ? "Loading…" : "Can't show this picture")));
    // Round buttons, dark enough to show over a bright picture; one that can't go further stays
    // where it is, dimmed and dead.
    const round = (id, name, d, f, tip, off = false) => div().id(id).size(d).rounded(LOOK.radius.full).flex_none().bg("#232327e6").flex().items_center().justify_center()
      .when(off, (b) => b.opacity(0.4).on_click((_e, cx) => cx.stop_propagation()))
      .when(!off, (b) => b.cursor_pointer().hover((x) => x.bg("#ffffff2e")).tooltip(tip).on_click(f))
      .child(icon(name, 18, "#ededf0"));
    const go = (d) => stop(() => { const to = pageTo(pv.at, n, d); if (to !== pv.at) { pv.at = to; pv.scale = null; pv.dx = pv.dy = 0; } });
    const name = pv.label ?? String(path).split(/[\\/]/).pop();
    const fade = globalThis.window.paint_path(PathBuilder.fill().move_to("0%", "0%").line_to("100%", "0%").line_to("100%", "100%").line_to("0%", "100%").close().build(),
      Background.linear_gradient(180, "#000000b3", "#00000000")).absolute().top(0).left(0).size_full();
    const topBar = h_flex().absolute().top(0).left(0).w(W).h(64).pl(28).pr(14).gap(12).items_center()
      .child(fade)
      .child(div().min_w(0).truncate().text_size(TS.body()).font_weight(500).text_color("#ededf0").child(name))
      .when(many, (h) => h.child(div().flex_none().text_size(TS.body()).text_color(t.muted).child(`${pv.at + 1} / ${n}`)))
      .child(div().flex_1())
      .when(window()?.platform === "windows", (h) => h.child(round("pv-open", "external-link", 38, stop(() => { exec("explorer.exe", [String(path).replace(/\//g, "\\")]).catch(() => null); }), "Open in the default app")))
      .child(round("pv-x", "x", 38, stop((cx) => this.closePreview(cx)), "Close (Esc)"));
    const side = (id, name, d, x) => div().absolute().top(H / 2 - 24).left(x).child(round(id, name, 48, go(d), d < 0 ? "Previous (←)" : "Next (→)", pageTo(pv.at, n, d) === pv.at));
    const pill = h_flex().absolute().bottom(20).left(0).w(W).justify_center().child(h_flex().id("pv-zoom").h(48).px(5).gap(4).items_center().rounded(LOOK.radius.full)
      .bg("#202024f0").border_1().border_color(LOOK.color.line).on_click((_e, cx) => cx.stop_propagation())
      .child(round("pv-out", "minus", 38, stop(() => zoomTo(stepFrom(s, -1))), "Zoom out (Ctrl+wheel)", !size))
      .child(div().id("pv-pct").w(52).h(38).rounded(LOOK.radius.full).flex().items_center().justify_center().text_size(TS.body()).font_weight(500).text_color("#e6e6ea")
        .when(Boolean(size), (d) => d.cursor_pointer().hover((x) => x.bg("#ffffff1a")).tooltip("Actual size (0)").on_click(stop(() => zoomTo(1))))
        .child(size ? `${Math.round(s * 100)}%` : "–"))
      .child(round("pv-in", "plus", 38, stop(() => zoomTo(stepFrom(s, 1))), "Zoom in (Ctrl+wheel)", !size))
      .child(div().w(1).h(24).mx(4).bg("#ffffff24"))
      .child(round("pv-fit", "fullscreen-off", 38, stop(() => { pv.scale = null; pv.dx = pv.dy = 0; }), "Fit to window (F)", !size)));
    return div().id("preview").absolute().top(0).left(0).size_full().bg("#000000d9").track_focus(this.pvFocus)
      .on_key_down((e, cx) => { if (this.previewKey(e.keystroke ?? e.key, cx)) cx.stop_propagation(); })
      .on_click((_e, cx) => this.closePreview(cx))
      .on_scroll_wheel((_e, cx) => cx.stop_propagation())
      .child(view)
      .child(topBar)
      .when(many, (d) => d.child(side("pv-prev", "chevron-left", -1, 24)).child(side("pv-next", "chevron-right", 1, W - 72)))
      .child(pill);
  }

  /** The large view's keys: Esc closes, ← → step (no wrapping), 0 is 100%, F fits. */
  previewKey(k, cx) {
    const pv = this.preview;
    if (!pv) return false;
    if (k === "escape") { this.closePreview(cx); return true; }
    if (k === "left" || k === "right") {
      const to = pageTo(pv.at, pv.paths.length, k === "right" ? 1 : -1);
      if (to !== pv.at) { pv.at = to; pv.scale = null; pv.dx = pv.dy = 0; cx.notify(); }
      return true;
    }
    if (k === "0" || k === "f") {
      if (k === "f") { pv.scale = null; pv.dx = pv.dy = 0; }
      else if (pv.sizes.get(pv.paths[pv.at])) {
        // 100% about the middle of the picture as it shows now.
        const box = frameBox(Math.max(160, this.W), Math.max(160, this.H), pv.paths.length > 1);
        const size = pv.sizes.get(pv.paths[pv.at]);
        const s = pv.scale ?? fitScale(size, box.w, box.h);
        const m = zoomAt(pv, s, 1, 0, 0); pv.scale = 1; pv.dx = m.dx; pv.dy = m.dy;
      }
      cx.notify();
      return true;
    }
    return false;
  }

  copy(id, text, cx) {
    cx.write_to_clipboard(text);
    this.copied = id;
    cx.timer.after(1500, (cx) => { if (this.copied === id) { this.copied = null; cx.notify(); } });
  }

  loadOlder(cx) {
    if (this.older || !this.log?.start) return;
    this.older = true;
    cx.spawn(async (cx) => {
      const n = await this.log.older();
      this.older = false;
      if (n) {
        // Older messages are neither new nor faded in.
        const seen = this.seen, fresh = this.fresh;
        this.rebuild(cx);
        this.born.clear(); this.fresh = fresh; this.seen = new Set([...(seen ?? []), ...this.seen]);
        // They join the list above the skeleton when the person reaches the top (layoutList).
      }
      cx.notify();
    });
  }

  wheel(cx) {
    cx.timer.after(0, (cx) => {
      const o = this.list.offset(), v = this.list.viewport_size(), c = this.list.content_size();
      const pinned = atEnd(o.y, v.height, c.height);
      if (pinned !== this.pinned) { this.pinned = pinned; if (pinned) this.fresh = 0; cx.notify(); }
      // At the top, what waits above joins the list (layoutList); a little before it, older messages are read.
      const atTop = o.y <= 1;
      if (atTop !== this.atTop) { this.atTop = atTop; if (atTop) cx.notify(); }
      if (o.y < SKEL + 400 && this.log?.start > 0) this.loadOlder(cx);
    });
  }

  /**
   * What the list shows (flow.js): a run of measured items to the end, under a skeleton while
   * anything above isn't in it; and what to measure this frame. The run grows upward while the
   * list is held at the end, or when the person is at the top (then put back where they were).
   */
  layoutList(all, cx) {
    const items = all.filter((it) => it.kind !== "more");
    const n = items.length;
    const hOf = (it) => this.heights.get(it.hk) ?? this.stemH.get(stemOf(it.key));
    const showable = (i) => hOf(items[i]) != null;
    // Where the run began: its first row, else (that row changed: older messages joined its turn)
    // the first row shown last time that is still here.
    const at = new Map(items.map((it, i) => [stemOf(it.key), i]));
    let first = this.firstStem == null ? n : at.get(this.firstStem) ?? this.lastShown.map((x) => at.get(stemOf(x.it.key))).find((i) => i != null) ?? 0;
    const was = first;
    // Where that row was on screen, to keep it there if rows join above it.
    const oldY = (() => { if (was >= n) return 0; let y = 0; const st = stemOf(items[was].key); for (const x of this.lastShown) { if (stemOf(x.it.key) === st) return y; y += x.slot; } return SKEL; })()
      - this.list.offset().y / (this.z || 1);
    first = runStart(n, first, showable, this.pinned || this.atTop);
    const pending = measureOrder(n, first, (i) => this.heights.has(items[i].hk), MEASURE).map((i) => items[i]);
    if (this.measureJobs.size) {
      const active = new Set(pending.map((it) => it.hk));
      for (const key of this.measureJobs.keys()) if (!active.has(key)) this.measureJobs.delete(key);
    }
    for (const it of items) { const h = this.heights.get(it.hk); if (h != null) this.stemH.set(stemOf(it.key), h); }
    this.firstStem = first < n ? stemOf(items[first].key) : null;
    const skel = first > 0 || this.log?.start > 0;
    let shown = [];
    if (skel) shown.push({ it: { key: "skel", kind: "skel" }, h: SKEL, slot: SKEL });
    for (let i = first; i < n; i++) { const h = hOf(items[i]); if (h != null) shown.push({ it: items[i], h, slot: h }); }
    this.measuring = pending.length > 0;
    shown = this.animate(shown, cx);
    // Rows joined above while the person is at the top: the list put back where they were, on a row's top.
    if (first < was && !this.pinned && was < n) {
      const at = shown.findIndex((x) => x.it === items[was]);
      if (at > 0) { const j = centerFor(shown.map((x) => x.slot), at, oldY, this.list.viewport_size().height / (this.z || 1)); try { this.list.scroll_to_item(j, "center"); } catch { cx.timer.after(0, () => this.list.scroll_to_item(j, "center")); } }
      this.atTop = false;
      this.fadeIn(items.slice(first, was).map((it) => it.key), cx);
    }
    if (this.pinned && shown.length) { try { this.list.scroll_to_bottom(); } catch { cx.timer.after(0, () => this.list.scroll_to_bottom()); } }
    // Little to show and older messages unread: read them (no scroll will ask).
    if (this.log?.start > 0 && !this.older && shown.reduce((a, x) => a + x.slot, 0) < this.H) cx.timer.after(0, (cx) => this.loadOlder(cx));
    this.lastFrame = shown;
    this.lastShown = shown.filter((x) => !x.ghost);
    return { shown, pending };
  }

  /** Rows that come in fade in (as new messages do). */
  fadeIn(keys, cx) {
    if (!keys.length) return;
    for (const k of keys) this.born.set(k, { on: false, delay: 0, ms: 300 });
    cx.timer.after(32, (cx) => { for (const b of this.born.values()) b.on = true; cx.notify(); cx.timer.after(600, (cx) => { this.born.clear(); cx.notify(); }); });
  }

  /** A click that opens or closes a row: what the list showed from that row down, to ease from. */
  beginToggle(key, cx) {
    const at = this.lastFrame.findIndex((x) => x.it.key === key && !x.ghost);
    if (at < 0) return;
    // Nothing scrolls (ChatGPT's rule): the row clicked stays under the pointer and what opens grows
    // below it, the whole way through. The list follows what comes next again only if, once it's
    // done, its bottom is the content's bottom (wheel, flow.js atEnd): closing what opened at the end.
    this.anim = { from: this.lastFrame.slice(at), clicked: stemOf(key), made: Date.now(), at: null, ms: 240 };
    this.pinned = false;
  }

  /** One frame of an open/close (flow.js frameOf): rows from the clicked one to the first that
   *  didn't change, eased from their old heights; rows gone shrink away in place. The next frame
   *  is asked for at once (the window draws at the display's pace; a 16 ms timer is two of
   *  Windows' 15.6 ms ticks, 30 frames a second); nothing after. */
  animate(shown, cx) {
    const a = this.anim;
    if (!a) return shown;
    const start = shown.findIndex((x) => stemOf(x.it.key) === a.clicked);
    if (start < 0) { this.anim = null; return shown; }
    const before = new Map(a.from.map((x) => [stemOf(x.it.key), x]));
    // The region: up to the first row past the clicked one that was there before, unchanged.
    let end = start + 1;
    while (end < shown.length) { const o = before.get(stemOf(shown[end].it.key)); if (o && o.it.key === shown[end].it.key) break; end++; }
    const endStem = end < shown.length ? stemOf(shown[end].it.key) : null;
    const now = new Set(shown.map((x) => stemOf(x.it.key)));
    const ghosts = [];
    for (const o of a.from.slice(1)) { const st = stemOf(o.it.key); if (st === endStem) break; if (!now.has(st)) ghosts.push(o); }
    const region = shown.slice(start, end);
    const rows = [
      ...region.map((x) => { const o = before.get(stemOf(x.it.key)); return { x, from: o?.slot ?? 0, to: x.h, opacity: o?.o, fade: o ? null : "in" }; }),
      ...ghosts.map((o) => ({ x: { ...o, ghost: true }, from: o.slot, to: 0, opacity: o.o, fade: "out" })),
    ];
    // The clock starts once every new row is measured (a frame or two), else from what was.
    const ready = (!this.measuring && region.every((x) => this.heights.has(x.it.hk))) || Date.now() - a.made > 300;
    if (ready && a.at == null) a.at = Date.now();
    const p = a.at == null ? 0 : Math.min(1, (Date.now() - a.at) / a.ms);
    const f = frameOf(rows, p);
    const out = rows.map((r, i) => ({ ...r.x, slot: f[i].h, o: f[i].o, anim: true }));
    const res = [...shown.slice(0, start), ...out, ...shown.slice(end)];
    if (p >= 1) { this.anim = null; this.wheel(cx); }
    else cx.timer.after(0, (cx) => cx.notify());
    return res;
  }

  /** Every drawn height measured again. The measuring wrappers get new ids: one keeping its id
   *  and its size reports nothing, so it would never get its height back. */
  forget() { this.measureJobs.clear(); this.heights.clear(); this.mgen = (this.mgen ?? 0) + 1; }

  // TextView parses large inputs asynchronously. Keep measuring the same native elements
  // until all their bodies contribute height. A final callback coalesces child and row signals.
  measure(it, t, w, z, step) {
    const key = it.hk, jobs = this.measureJobs;
    let job = jobs.get(key);
    if (!job) { job = { bodies: new Map() }; jobs.set(key, job); }
    const finish = (cx) => {
      job.queued = false;
      if (jobs.get(key) !== job) return;
      const h = layoutSize(job.h, job.bodies);
      if (h == null) {
        // A Markdown block made entirely of invisible markup may legitimately stay empty.
        if (!job.waiting) {
          job.waiting = true;
          cx.timer.after(1200, (cx) => { if (jobs.get(key) === job) { job.bodies.clear(); finish(cx); } });
        }
        return;
      }
      jobs.delete(key);
      this.heights.set(key, h);
      cx.notify();
    };
    const changed = (cx) => {
      if (job.queued) return;
      job.queued = true;
      cx.timer.after(0, finish);
    };
    const id = `m${this.mgen ?? 0}-${idOf(key)}`;
    const observe = (part, el) => {
      if (!job.bodies.has(part)) job.bodies.set(part, 0);
      return el.id(`${id}-${idOf(part)}`).on_size_change((s, cx) => { job.bodies.set(part, s.height); changed(cx); });
    };
    return div().id(id).w(w).on_size_change((size, cx) => {
      job.h = snap(Math.max(0, Math.ceil(size.height / z - 0.01)), step);
      if (job.bodies.size) changed(cx); else finish(cx);
    }).child(draw(this, { ...it, measuring: true, observe }, t, w));
  }

  // Use the virtual list's own range, including after a scrollbar drag. Defer I/O until
  // after layout. A changed session has its own index and cannot receive an old result.
  checkLinks(visible, cx) {
    if (this.checkingLinks || !this.localFiles) return;
    const hits = visible.filter((x) => !x.ghost && x.it.links?.pending).map((x) => x.it.links);
    if (!hits.length) return;
    const index = this.fileIndex;
    this.checkingLinks = true;
    cx.timer.after(0, (cx) => cx.spawn(async (cx) => {
      if (index !== this.fileIndex) return;
      try { await checkFileBatch(hits.reverse(), fileProbe()); }
      finally {
        if (index === this.fileIndex) { this.checkingLinks = false; cx.notify(); }
      }
    }));
  }

  /** The list's items, each with its spacing (`above`, `below`) and the key its height is kept under (`hk`). */
  items() {
    if (!this.addr) return [];
    const list = listItems(this, MEASURE);
    list.forEach((it, i) => { it.above = gapOf(it, list[i - 1]); it.below = padOf(it, list[i + 1]); });
    edges(list);
    for (const it of list) it.hk = `${it.key}#${it.above},${it.below},${it.edge ?? ""}${it.alt ? ",alt" : ""}`;
    return list;
  }

  empty(t) {
    const a = agents().find((x) => x.address === this.addr);
    const k = terminals().find((x) => x.address === this.addr);
    const pic = a ? programIcon(a.program, 28, t.muted) : null;
    const msg = this.readError ? `Can't read the conversation: ${this.readError}` : this.loading ? "Reading the conversation…" : this.sess?.missing ? `This ${this.p.name}'s conversation log wasn't found` : null;
    return v_flex().flex_1().items_center().justify_center().gap(8)
      .when(Boolean(pic), (v) => v.child(pic))
      .child(div().text_size(TS.body()).font_weight(600).text_color(t.foreground).child(a ? agentTitle(a) : this.p.name))
      .child(div().text_size(TS.body()).text_color(t.dim).child(msg ?? `Ask ${this.p.name} anything in ${folderLabel(this.sess?.cwd ?? k?.cwd ?? "")}`));
  }

  // ------------------------------------------------------------------ the view

  render(cx) {
    if (this.launcher) return this.pickList(cx);
    this.fonts ??= new Set(fonts());
    const reading = resolveAppearance(settings(), layoutOptions()?.chat_appearance, this.fonts);
    setFont(reading);
    if (reading.key !== this.readingKey) {
      this.readingKey = reading.key;
      this.forget();
    }
    const t = chatTheme(theme());
    this.limitsOn = this.p.usage.on() === true;
    this.usageInLayout = this.p.usage.inLayout();
    if (!checking()) this.syncUsage();
    const onScreen = shownNow(this.where);
    if (onScreen && !this.loop && !checking()) this.start(cx);
    if (!onScreen && this.loop) this.stop();
    const W = this.W, H = this.H;
    const { inset, w } = readingColumn(W);
    if (w !== this.mw) { this.mw = w; this.forget(); }
    const { shown, pending } = this.layoutList(this.items(), cx);
    const TOP = 24;
    const listH = Math.max(0, H - this.footH - TOP);
    const hasRows = this.rows.length || this.pending_sends.length;
    const z = zoom();
    const root = v_flex().size_full().bg(t.canvas).rounded(8).overflow_hidden().relative().font_weight(font().weight)
      .on_size_change((size, cx) => { const W = size.width / z, H = size.height / z; if (W !== this.W || H !== this.H) { this.W = W; this.H = H; cx.notify(); } })
      .on_drop((e, cx) => this.dropped(e.paths, cx));
    if (!this.addr) return root.child(v_flex().flex_1().items_center().justify_center().text_size(TS.ui()).text_color(t.dim).child(this.where.terminal ? "This agent's terminal has closed" : `This tab has no agent to chat with`));
    if (this.drawerWant && this.drawerOn !== this.drawerWant) { const id = this.drawerWant; cx.timer.after(16, (cx) => { if (this.drawerWant === id) { this.drawerOn = id; cx.notify(); } }); }
    // Items waiting for their height, drawn where nothing shows at the real width. Each wrapper has
    // an id of its own (letters and digits: "|" or ":" in one and no size comes): without one a size
    // is matched by place, and an item taking the place of one as tall reports nothing, so never shows.
    const step = snapStep(z);
    const measure = div().absolute().top(0).left(0).w(w).opacity(0)
      .children(pending.map((it) => this.measure(it, t, w, z, step)));
    // The list spans the pane (its scrollbar at the pane's edge); each item centres the column.
    this.z = z; this.shownKeys = shown.map((x) => x.it.key); this.shownHeights = shown.map((x) => x.slot);
    const list = div().relative().w_full().h(listH).flex_none().mt(TOP)
      .on_scroll_wheel((_e, cx) => this.wheel(cx))
      .on_mouse_down("left", (e) => { const p = e.local_position ?? e.position; this.downAt = { x: p.x / z, y: p.y / z, at: Date.now() }; })
      .child(v_virtual_list("chat-rows", shown.length, shown.map((x) => x.slot), (i) => shown[i].it.key,
        (range, cx) => {
          const visible = shown.slice(range.start, range.end);
          if (onScreen) this.checkLinks(visible, cx);
          return visible.map((x) => {
            // A card's piece fills its slot (its height snapped past what it measured).
            const row = h_flex().w_full().justify_center().when(Boolean(x.it.edge), (h) => h.h(x.h).items_start())
              .child(x.it.kind === "skel" ? skeleton(t, w) : draw(this, x.it, t, w));
            // A row that opens or closes: its height eased, what is past it clipped (flow.js).
            return div().w_full().h(x.slot).overflow_hidden().when(Boolean(x.anim), (d) => d.opacity(x.o)).child(row);
          });
        })
        .size_full().track_scroll(this.list).on_item_click((key, cx) => this.clicked(key, cx)))
      .child(Scrollbar.vertical("chat-rows").absolute().inset_0())
      .when(!this.pinned, (v) => v.child(globalThis.window.paint_path(
        PathBuilder.fill().move_to("0%", "0%").line_to("100%", "0%").line_to("100%", "100%").line_to("0%", "100%").close().build(),
        Background.linear_gradient(180, `${t.canvas.slice(0, 7)}00`, t.canvas)).absolute().left(0).right(12).bottom(0).h(18)));
    const blocked = this.held() && this.dialog;
    const tail = blocked
      ? (this.askPending ? null : this.dialogKind === "plan" ? planCard(this, t, w) : this.dialogKind === "permission" ? approval(this, t, w) : otherDialog(this, t, w))
      : null;
    // A chip's menu is its card over the chip (composer.js); the / and @ menus are drawers.
    const drawer = this.menu?.kind === "slash" ? slashMenu(this, t) : this.menu?.kind === "at" ? atMenu(this, t)
      : blocked && this.askPending ? askDrawer(this, t) : null;
    if (blocked && this.askPending && !this.menu) this.showDrawer("ask");
    this.pickInput(cx);
    const foot = v_flex().w_full().items_center().px(inset).pt(6).pb(16).flex_none()
      .on_size_change((size, cx) => { const h = Math.ceil(size.height / z); if (h !== this.footH) { this.footH = h; cx.notify(); } })
      .when(Boolean(tail), (v) => v.child(div().id("dialog-scroll").w(w).max_h(Math.max(96, H * 0.55))
        .overflow_y_scrollbar().child(tail)))
      .when(Boolean(queued(this, t, w)), (v) => v.child(queued(this, t, w)))
      .when(Boolean(this.gone), (v) => v.child(h_flex().w(w).pb(8).gap(6).items_center().text_size(TS.meta()).text_color(t.muted).child(icon("circle-x", 12)).child(`${this.p.name} has exited in this terminal`)
        .child(div().id("gone-term").text_color(t.foreground).underline().cursor_pointer().on_click((_e, cx) => this.toTerminal(cx)).child("Show the terminal"))))
      .when(Boolean(this.readError) && hasRows, (v) => v.child(h_flex().w(w).pb(8).gap(6).items_center().text_size(TS.meta()).text_color(t.muted).child(icon("circle-alert", 12))
        .child(div().flex_1().min_w(0).truncate().child(`Can't read new messages: ${this.readError} · trying again`))))
      .when(Boolean(this.note), (v) => v.child(h_flex().w(w).pb(8).gap(6).items_center().text_size(TS.meta()).text_color(t.muted).child(icon("circle-alert", 12)).child(div().flex_1().min_w(0).child(this.note))
        .child(div().id("note-x").cursor_pointer().text_color(t.dim).on_click((_e, cx) => { this.note = null; cx.notify(); }).child(icon("x", 12)))))
      .child(KEYS.reduce((el, key) => el.on_action(`terminal-chat-${key}`, (_e, cx) => { this.keyDown({ keystroke: key }, cx); }),
        v_flex().id("composer-keys").key_context(keyContext(this.wantedKeys())).w(w).on_key_down((e, cx) => this.keyDown(e, cx)))
        .when(Boolean(drawer), (v) => v.child(drawer))
        .child(composer(this, t, w)));
    return root.child(measure)
      .child(hasRows ? list : this.empty(t).h(listH + TOP))
      .when(!this.pinned && hasRows, (r) => r.child(h_flex().w_full().absolute().bottom(this.footH + 12).justify_center()
        .child(h_flex().id("to-end").h(28).px(12).gap(6).items_center().rounded(LOOK.radius.full).bg(t.raised).border_1().border_color(t.input).shadow_lg()
          .text_size(TS.meta()).text_color(t.foreground).cursor_pointer().hover((s) => s.bg(t.popover))
          .on_click((_e, cx) => { this.pinned = true; this.fresh = 0; this.list.scroll_to_bottom(); cx.notify(); })
          .child(icon("chevron-down", 14)).child("Scroll to end").when(this.fresh > 0, (h) => h.child(div().text_color(t.muted).child(`· ${this.fresh} new`))))))
      .child(foot)
      .when(Boolean(this.preview), (r) => r.child(this.previewLayer(t)));
  }

  // ------------------------------------------------------------------ the launcher (an overlay)

  /** The shown tab's agents the chat can show (the focused one first). */
  candidates() {
    const tab = activeTab();
    return agents().filter((a) => a.tab === tab && providerOf(a)).sort((x, y) => Number(y.focused) - Number(x.focused));
  }

  /** From the palette: one agent in the tab opens at once; more show a list to pick from. */
  launch(cx) {
    const list = this.candidates();
    if (list.length === 1) { this.openPane(list[0]); return; }
    cx.notify();
  }

  /** The chat as a pane beside the agent's terminal (one already there takes the keyboard). */
  openPane(a) {
    const tab = activeTab();
    const there = panes().find((x) => x.mod === "terminal-chat" && x.tab === tab);
    const term = panes().find((x) => x.terminal === a.address);
    if (there && this.candidates().length === 1) run("pane.focus", { pane: there.pane });
    else run("pane.split", { direction: "right", ...(term ? { pane: term.pane } : {}), mod: "terminal-chat", props: { terminal: a.address } });
    closeOverlay(props()?.overlay);
  }

  pickList() {
    const t = theme();
    const list = this.candidates();
    const row = (a) => h_flex().id(`pick-${a.address}`).h(30).px(8).gap(8).items_center().rounded(LOOK.radius.sm).text_size(TS.ui())
      .text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click(() => this.openPane(a))
      .child(programIcon(a.program, 14, t.muted) ?? div()).child(div().min_w(0).flex_1().truncate().child(agentTitle(a)))
      .child(div().size(6).flex_none().rounded(LOOK.radius.full).bg(t[a.status] ?? t.idle));
    return v_flex().size_full().p(4).gap(2).bg(t.popover).rounded(8).border_1().border_color(t.border)
      .child(div().px(8).pt(4).pb(2).text_size(TS.meta()).text_color(t.dim).child(list.length ? "Chat with" : "No agent in this tab to chat with"))
      .children(list.map(row));
  }
}
