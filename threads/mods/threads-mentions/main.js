// The side panel's Mentions tab: everything the thread's agents printed that points somewhere —
// files (with their line), other agents and terminals, web links, pull requests and issues — as
// rows you click instead of copying a path and hunting for it. Newest first, per kind.
//   file   → the Files tab's preview at the line (Mention puts `path:line` in the agent's prompt; VS Code too)
//   agent  → its pane (space, tab, pane), or its live terminal in a panel tab when it has none
//   link   → the browser;  PR/issue → `gh … view --web` in the thread's folder
// Reads each agent's screen and history (`hc read --lines`) while this tab shows.
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { theme, hc, exec, run, home, readTextFile, layout, terminals, shared, setShared, checking, window } from "herdr";
import * as fs from "fs/promises";
import { threads, currentThread, icon, programIcon, ICON, find } from "./model.js";
import { jumpTo, openInPanel, openFile, openInEditor, openUrl, insertText, mentionText } from "./actions.js";
import { extractRefs, resolvePath, rootsIn } from "./refs.js";
import { transcriptText } from "./transcript.js";

const HISTORY = 500;
const base = (p) => (p ?? "").replace(/[\\/]+$/, "").split(/[\\/]/).pop();
const rel = (p, cwd) => {
  const n = (s) => (s ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
  const a = n(p), c = n(cwd);
  return c && a.toLowerCase().startsWith(c.toLowerCase() + "/") ? a.slice(c.length + 1) : a;
};
const SECTIONS = [
  { kind: "address", label: "Agents & terminals", icon: "bot" },
  { kind: "file", label: "Files", icon: "file-text" },
  { kind: "pr", label: "Pull requests & issues", icon: "git-pull-request" },
  { kind: "url", label: "Links", icon: "link" },
];

export default class Mentions extends View {
  init(_props, cx) {
    this.refs = []; this.scanned = null; this.busy = false; this.query = ""; this.closed = new Set();
    this.exists = new Map(); this.dirs = new Map(); this.tx = new Map(); this.src = new Map();
    this.search = InputState.new({ value: "", placeholder: "Filter mentions" });
    this.search.on("change", (_e, cx) => { this.query = this.search.value().trim().toLowerCase(); cx.notify(); });
    if (checking()) return;
    cx.spawn(async (cx) => {
      for (;;) {
        // Hidden window (screen asleep): read once per thread, then wait.
        if (this.shown() && (window()?.visible !== false || currentThread(threads())?.id !== this.thread)) { try { await this.scan(cx); this.err = null; } catch (e) { this.err = String(e?.stack ?? e); cx.notify(); } }
        await cx.sleep(this.shown() ? 4000 : 1000);
      }
    });
  }

  shown() {
    const panel = find(layout(), "panel"), body = find(layout(), "panel-body");
    return Boolean(panel && !panel.hidden && body?.active === "mentions");
  }

  async isFile(path) {
    const k = path.toLowerCase();
    const hit = this.exists.get(k);
    if (hit && Date.now() - hit.at < 30000) return hit.ok;
    // Herdr's fs has no stat: list the folder (cached) and look for a file of that name.
    let ok = false;
    const at = path.lastIndexOf("/"), folder = path.slice(0, at) || "/", name = path.slice(at + 1).toLowerCase();
    try {
      const d = folder.toLowerCase();
      let names = this.dirs.get(d);
      if (!names || Date.now() - names.at > 30000) {
        const list = await fs.readdir(folder, { withFileTypes: true });
        names = { at: Date.now(), files: new Set(list.filter((e) => !e.isDirectory()).map((e) => e.name.toLowerCase())) };
        this.dirs.set(d, names);
      }
      ok = names.files.has(name);
    } catch {
      // Outside what fs may read: ask for the text instead.
      try { ok = (await readTextFile(path)) !== null; } catch { ok = false; }
    }
    this.exists.set(k, { ok, at: Date.now() });
    return ok;
  }

  async scan(cx) {
    if (this.busy) return;
    const th = currentThread(threads());
    if (!th) { this.refs = []; cx.notify(); return; }
    this.busy = true;
    try {
      const live = terminals().filter((k) => k.state === "live");
      const byAddr = new Map(live.map((k) => [k.address, k]));
      const sources = [...th.agents.map((a) => a.address), ...th.subs.map((s) => s.address)];
      // Shells in the thread too: a build or test run prints paths worth opening.
      for (const p of th.panes) if (p.terminal && !sources.includes(p.terminal)) sources.push(p.terminal);
      const names = live.filter((k) => k.name && k.name.length >= 3).map((k) => ({ name: k.name, address: k.address }));
      const out = [];
      const seen = new Set();
      for (const addr of sources) {
        const term = byAddr.get(addr);
        if (!term) continue;
        const r = await hc(["read", addr, "--lines", String(HISTORY)]);
        // Claude Code keeps almost no scrollback: add what its transcript says (read again only
        // when its turn or state changes; the screen covers the turn in progress). Screen last,
        // so it counts as newest.
        let said = "";
        if (term.program?.key === "claude" || /claude/i.test(term.program?.name ?? "") || /claude/i.test(term.agent ?? "")) {
          const key = `${term.status}|${term.turn ?? ""}`;
          const old = this.tx.get(addr);
          if (old && old.key === key) said = old.text;
          else { said = await transcriptText(addr); this.tx.set(addr, { key, text: said }); }
        }
        const text = said + "\n" + (r?.stdout ?? "");
        const cwd = term.cwd ?? th.cwd;
        const remote = term.machine && term.machine !== "local" ? term.machine : null;
        // The same text as last time: keep what was found in it instead of scanning it again.
        let src = this.src.get(addr);
        if (src?.text !== text) { src = { text, refs: extractRefs(text), roots: null, names: null, named: [] }; this.src.set(addr, src); }
        let roots = src.roots;
        for (const ref of src.refs) {
          if (ref.kind === "file") {
            let path = resolvePath(ref.path, cwd, home());
            // Relative and not in the terminal's folder: try the folders the output works in.
            if (!remote && !/^([A-Za-z]:)?[\\/]|^~/.test(ref.path) && !(await this.isFile(path))) {
              roots ??= src.roots = [...new Set([...rootsIn(text, home()), ...(th.space?.folder ? [th.space.folder.replace(/\\/g, "/")] : [])])].slice(0, 12);
              for (const root of roots) {
                const p = resolvePath(ref.path, root, home());
                if (await this.isFile(p)) { path = p; break; }
              }
            }
            const key = "f:" + path.toLowerCase() + ":" + (ref.line ?? "");
            if (seen.has(key)) continue;
            if (!remote && !(await this.isFile(path))) continue;
            seen.add(key);
            out.push({ ...ref, path, cwd, on: remote, from: addr, key });
          } else if (ref.kind === "address") {
            const a = ref.address;
            if (!byAddr.has(a) || a === addr || seen.has("a:" + a)) continue;
            seen.add("a:" + a);
            out.push({ kind: "address", address: a, from: addr, key: "a:" + a });
          } else if (ref.kind === "url") {
            if (seen.has("u:" + ref.url)) continue;
            seen.add("u:" + ref.url);
            out.push({ ...ref, from: addr, key: "u:" + ref.url });
          } else if (ref.kind === "pr") {
            const key = (ref.issue ? "i:" : "p:") + ref.number;
            if (seen.has(key)) continue;
            seen.add(key);
            out.push({ ...ref, cwd, from: addr, key });
          }
        }
        // Terminals named with `hc run --name` count when the name shows up.
        const nameKey = names.map((n) => n.address + "=" + n.name).join("|");
        if (src.names !== nameKey) {
          src.names = nameKey;
          src.named = names.filter((n) => n.address !== addr && new RegExp(`(^|[^\\w-])${n.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\w-])`).test(text)).map((n) => n.address);
        }
        for (const a of src.named) {
          if (seen.has("a:" + a)) continue;
          seen.add("a:" + a);
          out.push({ kind: "address", address: a, from: addr, key: "a:" + a });
        }
        await cx.sleep(0);
      }
      // A file named both with and without a line: keep the rows with a line.
      const withLine = new Set(out.filter((r) => r.kind === "file" && r.line).map((r) => r.path.toLowerCase()));
      this.refs = out.filter((r) => !(r.kind === "file" && !r.line && withLine.has(r.path.toLowerCase())));
      this.scanned = Date.now();
      this.thread = th.id;
      for (const a of [...this.src.keys()]) if (!sources.includes(a)) this.src.delete(a);
      // Go to (threads-goto) lists these files too. Written only when they changed: every write
      // redraws every mod and rewrites shared.json.
      const files = out.filter((r) => r.kind === "file").slice(0, 40).map((r) => ({ path: r.path, line: r.line ?? null, on: r.on ?? null, from: r.from }));
      if (JSON.stringify(files) !== JSON.stringify(shared("threads.mentions") ?? null)) setShared("threads.mentions", files);
    } finally {
      this.busy = false;
      cx.notify();
    }
  }

  btn(t, id, name, tip, action, color) {
    return div().id(id).size(24).flex_none().flex().items_center().justify_center().rounded(5).text_color(color ?? t.dim)
      .hover((s) => s.bg(t.raised).text_color(t.foreground)).tooltip(tip)
      .on_click((e, cx) => { cx.stop_propagation(); action(e, cx); }).child(icon(name, 12));
  }

  row(t, id, pic, title, sub, tip, action, buttons = []) {
    return h_flex().id(id).w_full().min_h(40).px(10).py(5).gap(9).items_center().rounded(7).cursor_pointer()
      .hover((s) => s.bg(t.hover)).tooltip(tip).on_click(action)
      .child(pic)
      .child(v_flex().flex_1().min_w(0)
        .child(div().truncate().text_size(13).text_color(t.foreground).child(title))
        .when(Boolean(sub), (el) => el.child(div().truncate().text_size(11.5).text_color(t.dim).child(sub))))
      .children(buttons);
  }

  render() {
    const t = theme();
    const th = currentThread(threads());
    const term = new Map(terminals().map((k) => [k.address, k]));
    const lead = th?.lead?.address ?? null;
    const q = this.query;
    const refs = (this.thread === th?.id ? this.refs : []).filter((r) => {
      if (!q) return true;
      const hay = r.kind === "file" ? r.path : r.kind === "url" ? r.url : r.kind === "pr" ? `#${r.number}` : `${r.address} ${term.get(r.address)?.name ?? ""}`;
      return hay.toLowerCase().includes(q);
    });
    const fromLabel = (r) => r.from === lead ? "" : ` · from ${term.get(r.from)?.name || r.from}`;
    const tell = (text, cx) => lead && insertText(text + " ", lead, cx);

    const draw = (r, i) => {
      const id = `m-${i}`;
      if (r.kind === "file") {
        const where = r.line ? `:${r.line}${r.endLine ? "-" + r.endLine : ""}` : "";
        return this.row(t, id, icon("file-text", 14, t.muted),
          h_flex().gap(6).min_w(0).child(div().truncate().child(base(r.path))).when(Boolean(where), (el) => el.child(div().flex_none().text_color(t.accent).child(where))),
          rel(r.path, th?.cwd) + fromLabel(r), r.path,
          () => openFile(r.path, r.line, r.on, r.from),
          [
            this.btn(t, id + "-m", "corner-down-left", "Put it in the agent's prompt", (_e, cx) => tell(mentionText(r.path, term.get(lead)?.cwd ?? r.cwd, r.line, r.endLine), cx)),
            this.btn(t, id + "-c", "vscode", "Open in VS Code", () => openInEditor(r.path, r.line, r.on)),
          ]);
      }
      if (r.kind === "address") {
        const k = term.get(r.address);
        const st = k?.status === "error" ? "blocked" : k?.status;
        const color = st === "working" ? t.working : st === "blocked" ? t.blocked : st === "done" ? t.done : t.dim;
        return this.row(t, id, programIcon(k?.program, 14, t.muted) ?? icon("terminal", 14, t.muted),
          h_flex().gap(6).min_w(0).child(div().truncate().child(k?.name || k?.template || k?.program?.name || r.address))
            .child(div().flex_none().text_size(11.5).text_color(t.dim).child(r.address))
            .when(st === "working", (el) => el.child(svg(ICON("spinner")).size(10).flex_none().text_color(color).spin(900)))
            .when(st && st !== "working" && st !== "idle", (el) => el.child(div().size(6).rounded(3).flex_none().bg(color))),
          (k?.cwd ? base(k.cwd) : "") + fromLabel(r), "Look at it (a pane, or a peek)",
          () => jumpTo(r.address),
          [this.btn(t, id + "-p", "external", "Open in the side panel", () => openInPanel(r.address))]);
      }
      if (r.kind === "pr") {
        const what = r.issue ? "issue" : "pr";
        return this.row(t, id, icon(r.issue ? "circle-dot" : "git-pull-request", 14, t.muted),
          `${r.issue ? "Issue" : "PR"} #${r.number}`, (th?.space?.name ?? "") + fromLabel(r), "Open on GitHub",
          () => exec("gh", [what, "view", String(r.number), "--web"], { cwd: r.cwd ?? th?.cwd ?? undefined }),
          [this.btn(t, id + "-m", "corner-down-left", "Put it in the agent's prompt", (_e, cx) => tell(`#${r.number}`, cx))]);
      }
      let host = r.url;
      try { host = new URL(r.url).host; } catch {}
      return this.row(t, id, icon("link", 14, t.muted), host, r.url.replace(/^https?:\/\//, "") + fromLabel(r), r.url,
        () => openUrl(r.url),
        [this.btn(t, id + "-cp", "copy", "Copy", (_e, cx) => cx.write_to_clipboard(r.url))]);
    };

    let n = 0;
    const sections = SECTIONS.map((s) => ({ ...s, items: refs.filter((r) => r.kind === s.kind) })).filter((s) => s.items.length);
    const list = v_flex().id("m-list").flex_1().min_h(0).overflow_y_scroll().px(6).pb(10)
      .children(sections.map((s) => {
        const folded = this.closed.has(s.kind);
        return v_flex()
          .child(h_flex().id(`ms-${s.kind}`).h(30).px(6).mt(6).gap(6).items_center().cursor_pointer().text_size(11.5).font_medium().text_color(t.dim)
            .hover((x) => x.text_color(t.muted))
            .on_click((_e, cx) => { folded ? this.closed.delete(s.kind) : this.closed.add(s.kind); cx.notify(); })
            .child(icon(folded ? "chevron-right" : "chevron-down", 12))
            .child(s.label).child(div().text_color(t.dim).child(String(s.items.length))))
          .when(!folded, (el) => el.children(s.items.slice(0, 60).map((r) => draw(r, n++))));
      }));

    const empty = v_flex().flex_1().gap(8).items_center().justify_center().px(28).text_color(t.dim)
      .child(icon("at-sign", 22, t.dim))
      .child(div().text_size(13).font_medium().text_color(t.muted).child(this.err ? "Couldn't read the agents" : this.scanned ? "Nothing mentioned yet" : "Reading the agents…"))
      .when(Boolean(this.err), (el) => el.child(div().text_size(11).text_color(t.blocked).child(this.err ?? "")))
      .child(div().text_size(12).text_center().child("Files, agents, links and PRs the tab's agents print show up here."));

    return v_flex().size_full().bg(t.canvas)
      .child(h_flex().flex_none().h(44).px(10).gap(6).items_center().border_b(1).border_color(t.border)
        .child(h_flex().flex_1().min_w(0).h(30).px(9).gap(7).items_center().rounded(7).bg(t.surface).border(1).border_color(t.border)
          .child(icon("search", 13, t.dim))
          .child(Input.new(this.search).flex_1().min_w(0).h(28).text_size(13).text_color(t.foreground)))
        .child(this.busy
          ? div().size(24).flex().items_center().justify_center().child(svg(ICON("spinner")).size(12).text_color(t.dim).spin(900))
          : this.btn(t, "m-refresh", "refresh-cw", "Read again", (_e, cx) => { this.tx.clear(); this.src.clear(); cx.spawn(async (cx) => this.scan(cx)); })))
      .child(sections.length ? list : empty);
  }
}
