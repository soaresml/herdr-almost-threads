// The side panel's tab strip: Bot (only while a bot's tab is shown), Agents, Mentions, Files, Changes, then one tab per sub-agent you opened to
// watch. A watched sub-agent's live terminal fills the panel (a layout terminal block, swapped in
// with layout.set): you can read it and type into it while the thread keeps the main view.
// Shared state: "threads.watch" = [address...] (open tabs), the stack's active child says which shows.
import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run, theme, layout, shared, setShared, terminals, nextCommand, openOverlay, props, notify, checking, hc, spaces } from "herdr";
import { threads, currentThread, icon, programIcon, find, watch, unwatch, ICON } from "./model.js";
import { openAsPane } from "./actions.js";

/** hc rm; this computer's prefixed address (lenovo-m4/t1b) is not known to hc, retry bare. */
const hcRm = (a) => hc(["rm", a]).catch(() => { const b = String(a).slice(String(a).lastIndexOf("/") + 1); if (b !== a) hc(["rm", b]).catch(() => {}); });
const hcHide = (a) => hc(["label", a, "threads.hidden=1"]).catch(() => { const b = String(a).slice(String(a).lastIndexOf("/") + 1); if (b !== a) return hc(["label", b, "threads.hidden=1"]); });

const BASE = [
  { id: "agents", label: "Agents", icon: "bot" },
  { id: "mentions", label: "Mentions", icon: "at-sign" },
  { id: "files", label: "Files", icon: "files" },
  { id: "changes", label: "Changes", icon: "git-compare" },
];
// herdr-claude-bot's panel: shown only while the tab in view is one of its bots.
const BOT = { id: "bot-work", label: "Bots", icon: "bot-message-square" };
function botShown() {
  const tab = spaces().find((s) => s.active)?.tabs.find((t) => t.active)?.id;
  // Its own tab or one of its chats' (an older engine sends only its own).
  return (tab && (shared("herdr-claude-bot.bots") ?? []).find((b) => (b.tabs ?? [b.tab]).includes(tab))) || null;
}
const tabsNow = () => (botShown() ? [BOT, ...BASE] : BASE);

export default class PanelTabs extends View {
  init(_props, cx) {
    this.stopping = false;
    // The watch bar is a second copy: only the strip answers keys.
    if (checking() || props()?.part) return;
    // Keys (keys.json "layout:threads"): threads-panel.next / prev walk the panel's tabs.
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        const body = find(layout(), "panel-body");
        if (c === "next" || c === "prev") {
          const order = [...tabsNow().map((b) => b.id), ...((shared("threads.watch") ?? []).length ? ["watch"] : [])];
          const at = order.indexOf(body?.active);
          const to = order[(at + (c === "next" ? 1 : order.length - 1)) % order.length];
          if (to === "watch") watch(shared("threads.watching") ?? shared("threads.watch")[0]);
          else run("layout.select", { stack: "panel-body", child: to });
        }
        cx.notify();
      }
    });
  }

  button(t, id, name, tip, action, color) {
    return div().id(id).size(28).flex_none().flex().items_center().justify_center().rounded(6).text_color(color ?? t.dim)
      .hover((s) => s.bg(t.hover).text_color(color ?? t.foreground)).tooltip(tip).on_click(action).child(icon(name, 14));
  }

  // Over a watched sub-agent's terminal: what it is, and where it can go.
  watchBar(t) {
    const address = props().terminal;
    const k = terminals().find((x) => x.address === address);
    // Ended or removed while shown: back to Agents (it stays listed there, with how it ended).
    if (!k) {
      if (this.leaving !== address) { this.leaving = address; Promise.resolve().then(() => unwatch(address)); }
      return h_flex().size_full().px(12).items_center().text_size(12.5).text_color(t.dim).bg(t.surface).child("It has ended.");
    }
    const st = k.status === "error" ? "blocked" : k.status;
    const live = k.state === "live";
    // Ended by itself (exit 0 / N): its record and screen are kept, as in the Agents list. Only a
    // live one gets Stop, which kills it and removes its record (hc rm); an ended one gets a trash
    // button instead, and stays until someone removes it.
    const ended = k.reason === "killed" ? ["square", "Stopped", t.dim] : k.exit_code === 0 ? ["circle-check", "Done", t.done]
      : k.exit_code != null ? ["circle-x", `Exited ${k.exit_code}`, t.blocked] : ["circle-alert", "Ended", t.blocked];
    const parent = k.parent;
    return h_flex().size_full().pl(12).pr(6).gap(8).items_center().bg(t.surface).border_b(1).border_color(t.border).text_size(12.5)
      .child(programIcon(k.program, 14, t.muted) ?? icon("bot", 14, t.muted))
      .child(div().min_w(0).truncate().font_medium().text_color(t.foreground).child(k.name || k.template || address))
      .child(div().flex_none().text_size(11.5).text_color(t.dim).child(parent ? `${address} · under ${parent}` : address))
      .when(live && st === "working", (el) => el.child(svg(ICON("spinner")).size(11).flex_none().text_color(t.working).spin(900)))
      .when(live && st === "done", (el) => el.child(h_flex().flex_none().gap(4).items_center().text_size(11.5).font_semibold().text_color(t.done)
        .child(icon("circle-check", 12, t.done)).child("Done")))
      .when(live && st === "blocked", (el) => el.child(div().flex_none().text_size(11.5).font_semibold().text_color(t.blocked).child("Needs you")))
      .when(!live, (el) => el.child(h_flex().flex_none().px(6).h(18).gap(4).items_center().rounded(5).text_size(11.5).font_semibold().text_color(ended[2])
        .child(icon(ended[0], 12, ended[2])).child(ended[1])))
      .child(div().flex_1())
      .when(live, (el) => el
        .child(this.button(t, "wb-keep", "square-terminal", "Keep as a pane in this tab", () => openAsPane(address)))
        .when(st === "done", (el) => el.child(this.button(t, "wb-rm", "trash", "Hide from the list (it keeps running)", (_e, cx) => {
          const h = { ...(shared("threads.hiddenAgents") ?? {}) }; h[address] = 1; setShared("threads.hiddenAgents", h);
          hcHide(address);
          unwatch(address);
          notify({ title: "Hidden", body: k.name || address, level: "info", timeout: 2000 }); cx.notify();
        }))))
      .when(live && st !== "done", (el) => el
        .child(this.stopping
          ? div().id("wb-stop2").h(24).px(8).flex().items_center().rounded(5).bg(t.blocked + "26").text_size(11.5).font_semibold().text_color(t.blocked)
            .tooltip("Click again to stop it")
            .on_click((_e, cx) => {
              this.stopping = false; run("terminal.kill", { terminal: address }); unwatch(address);
              // Stopped on purpose: no need to keep its record (one that ends by itself is kept).
              cx.timer.after(1200, () => { hc(["rm", address]).catch(() => {}); });
              notify({ title: "Stopped", body: k.name || address, level: "info", timeout: 2500 }); cx.notify();
            })
            .child("Stop?")
          // The first click only asks; the question goes away after 3 s.
          : this.button(t, "wb-stop", "square", `Stop this ${k.program?.agent ? "agent" : "terminal"}`, (_e, cx) => {
            this.stopping = true; cx.notify();
            cx.timer.after(3000, (cx) => { if (this.stopping) { this.stopping = false; cx.notify(); } });
          }, t.blocked)))
      .when(!live, (el) => el.child(this.button(t, "wb-rm", "trash", "Remove from the list (hc rm)", (_e, cx) => {
        unwatch(address); hc(["rm", address]).catch(() => {});
        notify({ title: "Removed", body: k.name || address, level: "info", timeout: 2000 }); cx.notify();
      })))
      .child(this.button(t, "wb-close", "x", live ? "Back to Agents (it keeps running)" : "Back to Agents", () => unwatch(address)));
  }

  tab(t, id, label, pic, on, action, close) {
    return h_flex().id(`pt-${id}`).flex_none().h(28).pl(9).pr(close ? 4 : 10).gap(6).items_center().rounded(6).cursor_pointer()
      .text_size(12.5).text_color(on ? t.foreground : t.muted)
      .when(on, (el) => el.bg(t.raised))
      .when(!on, (el) => el.hover((s) => s.bg(t.hover).text_color(t.foreground)))
      .on_click(action)
      .when(Boolean(pic), (el) => el.child(pic))
      .when(Boolean(label), (el) => el.child(div().max_w(130).truncate().child(label)))
      .when(Boolean(close), (el) => el.child(div().id(`pt-x-${id}`).size(18).flex().items_center().justify_center().rounded(4).text_color(t.dim)
        .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => { cx.stop_propagation(); close(); }).child(icon("x", 11))));
  }

  render(cx) {
    const t = theme();
    if (props()?.part === "watch") return this.watchBar(t);
    const body = find(layout(), "panel-body");
    const active = body?.active ?? "agents";
    const th = currentThread(threads());
    const term = new Map(terminals().map((k) => [k.address, k]));
    // Watched terminals that ended drop out.
    const open = (shared("threads.watch") ?? []).filter((a) => term.has(a));
    const watching = shared("threads.watching");
    const subs = th?.subs.filter((k) => k.agent) ?? [];
    const bot = botShown();
    // The bot's tab went away (another tab is in view): its panel goes with it. Not while a bot was
    // just asked for (a click on it): its tab is on the way, a started one's a moment later. Left
    // meanwhile, nothing may draw this again: it looks once more when that wait ends.
    const asked = shared("herdr-claude-bot.open");
    // Only a bot still starting (no tab yet) may bring its tab in a moment: one already on its tab (or
    // a click that only shows its panel from another machine) needs no wait; leaving it shows Agents at once.
    const askedBot = asked ? (shared("herdr-claude-bot.bots") ?? []).find((b) => b.id === asked.id) : null;
    const coming = Boolean(asked && Date.now() - asked.at < 15000 && (!askedBot || askedBot.starting || (!askedBot.space && !askedBot.tab)));
    if (active === "bot-work" && !bot && !coming) { if (!this.leftBot) { this.leftBot = true; run("layout.select", { stack: "panel-body", child: "agents" }); } }
    else this.leftBot = false;
    if (active === "bot-work" && !bot && coming && this.recheck !== asked.at) {
      this.recheck = asked.at;
      cx.timer.after(15100 - (Date.now() - asked.at), (cx) => cx.notify());
    }
    return h_flex().size_full().px(8).gap(2).items_center().bg(t.canvas).border_b(1).border_color(t.border)
      .child(h_flex().id("pt-scroll").flex_1().min_w(0).gap(2).items_center().overflow_x_scroll()
        // Only the shown tab keeps its label; the others are icons (Agents keeps its count).
        // The bot in view: its icon in accent, and "Bots" while its tab is the one shown.
        .when(Boolean(bot), (el) => el.child(this.tab(t, BOT.id, active === BOT.id ? BOT.label : "", icon(BOT.icon, 13, t.accent), active === BOT.id,
          () => run("layout.select", { stack: "panel-body", child: BOT.id })).tooltip(BOT.label)).child(div().w(1).h(16).mx(4).flex_none().bg(t.border)))
        .children(BASE.map((b) => this.tab(t, b.id, active !== b.id ? (b.id === "agents" && subs.length ? String(subs.length) : "") : b.id === "agents" && subs.length ? `${b.label} ${subs.length}` : b.label,
          icon(b.icon, 13), active === b.id, () => run("layout.select", { stack: "panel-body", child: b.id }))
          .tooltip(b.label)))
        .when(open.length > 0, (el) => el.child(div().w(1).h(16).mx(4).flex_none().bg(t.border)))
        .children(open.map((a) => {
          const k = term.get(a);
          const st = k?.status;
          const dot = div().size(6).rounded(3).flex_none().bg(st === "working" ? t.working : st === "blocked" || st === "error" ? t.blocked : t.dim);
          return this.tab(t, a, k?.name || k?.template || a, h_flex().gap(5).items_center().child(dot).child(programIcon(k?.program, 13, t.muted) ?? div()),
            active === "watch" && watching === a, () => watch(a), () => unwatch(a));
        })))
      .child(this.button(t, "pt-delegate", "split", "New sub-agent of the main agent",
        () => openOverlay({ mod: "threads-new", kind: "dialog", frame: "none", width: 560, props: { delegate: true } })))
      .child(this.button(t, "pt-close", "x", "Close panel", () => run("layout.hide", { id: "panel" })));
  }
}
