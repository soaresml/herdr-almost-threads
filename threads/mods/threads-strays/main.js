// Threads Strays: the terminals whose parent ended and whose tab is gone (strays.js decides which:
// live ones without a pane, their chain broken, no home tab: agents, and servers, commands and
// shells, shown by a terminal icon and what they run; never one that had no parent, like what was
// started outside Herdr). A dialog opened by the sidebar's "N without a tab". One list,
// the newest loss first. A click peeks at one (actions.js jumpTo); the trash ends it and removes
// it (no question: the list holds only what nobody can reach any more). Meanwhile its row stays
// in place, faded, a spinner for its trash, not clickable; once done it folds away (height and
// opacity, 180 ms) and only then do the rows below move up. Failing, it comes back as it was.
// Closes when the last one is gone.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, props, closeOverlay, hc, notify } from "herdr";
import { strays, icon, programIcon, folderLabel, ago, unwatch, ICON } from "./model.js";
import { jumpTo } from "./actions.js";
import { STRAYS, strayReason, commandLine, listRows, machineOfAddress } from "./strays.js";

const ROW = 54, GAP = 2;
const FOLD = { duration: 180, easing: "ease-out" };
const shortAddress = (a) => (a ?? "").slice((a ?? "").lastIndexOf("/") + 1);

const STATUS = {
  working: (t) => ({ text: "Working", color: t.working, spin: true }),
  blocked: (t) => ({ text: "Needs you", color: t.blocked }),
  error: (t) => ({ text: "Needs you", color: t.blocked }),
  done: (t) => ({ text: "Idle", color: t.dim }),
  idle: (t) => ({ text: "Idle", color: t.dim }),
};

export default class Strays extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.held = new Map(); // address -> its row at the trash press, while being ended and folding
    this.folding = new Set(); // ended: folding away now
    this.done = new Set(); // ended and folded: kept out of the list
    this.order = null; // the rows' order at the last trash press: they keep their places
  }

  close() { closeOverlay(props().overlay); }

  /** Ends one and removes its record (hc kill, then hc rm once it has finished); then folds its row. */
  end(s, cx) {
    const address = s.address;
    if (this.held.has(address)) return;
    this.order = this.rows().map((r) => r.address);
    this.held.set(address, s);
    unwatch(address);
    cx.notify();
    cx.spawn(async (cx) => {
      const r = await hc(["kill", address]).catch((e) => ({ code: 1, stderr: String(e) }));
      if (r.code !== 0 && !/not_found|finished/i.test(r.stderr ?? "")) {
        this.held.delete(address);
        notify({ title: "Couldn't end it", body: (r.stderr || r.stdout || "").trim().split("\n")[0], level: "error" });
        cx.notify();
        return;
      }
      for (let i = 0; i < 10; i++) {
        const rm = await hc(["rm", address]).catch(() => ({ code: 1 }));
        if (rm.code === 0 || /not_found/i.test(rm.stderr ?? "")) break;
        await cx.sleep(300);
      }
      this.folding.add(address);
      cx.notify();
      await cx.sleep(FOLD.duration + 20);
      this.folding.delete(address);
      this.held.delete(address);
      this.done.add(address);
      if (!this.rows().length) { this.close(); return; }
      cx.notify();
    });
  }

  /** What to list now (strays.js's list; one being ended stays in its place until it has folded). */
  /** props.machine: only that machine's ("" for this computer), as the sidebar counts them; left out: every machine's. */
  rows() {
    const m = props()?.machine, mine = m === undefined || m === null ? strays() : strays().filter((s) => machineOfAddress(s.address) === (m || null));
    return listRows(mine, { held: this.held, done: this.done, order: this.order });
  }

  row(t, s) {
    const k = s.k;
    const ending = this.held.has(s.address), folding = this.folding.has(s.address);
    // Not an agent: a terminal icon, what it runs first, and a status only if it reports one.
    const st = s.agent || k.status ? (STATUS[k.status] ?? STATUS.idle)(t) : null;
    const name = k.name || k.template || k.program?.name || shortAddress(k.address);
    // Why it is here before its folder: a long folder would cut it off.
    const sub = [s.agent ? "" : commandLine(k.argv), shortAddress(k.address), strayReason(s, ago(s.since)), s.under ? `+${s.under} under it` : "", folderLabel(k.cwd)].filter(Boolean).join(" · ");
    return h_flex().id(`st-${k.address}`).flex_none().h(folding ? 0 : ROW).px(8).gap(10).items_center().rounded(8).overflow_hidden()
      .opacity(folding ? 0 : ending ? 0.45 : 1).transition("height", FOLD).transition("opacity", FOLD)
      .when(!ending, (el) => el.cursor_pointer().hover((el) => el.bg(t.hover)).tooltip("Peek at it (Esc closes)")
        .on_click(() => { this.close(); jumpTo(k.address); }))
      .child(h_flex().size(30).flex_none().rounded(8).items_center().justify_center().bg(t.raised)
        .child(s.agent ? programIcon(k.program, 15, t.muted) ?? icon("bot", 15, t.muted) : icon("terminal", 15, t.muted)))
      .child(v_flex().flex_1().min_w(0)
        .child(div().truncate().text_size(13).font_medium().text_color(t.foreground).child(name))
        .child(div().truncate().text_size(12).text_color(t.dim).child(sub)))
      .when(Boolean(st), (el) => el.child(h_flex().flex_none().gap(4).items_center().text_size(11.5).font_semibold().text_color(st.color)
        .when(Boolean(st.spin), (el) => el.child(svg(ICON("spinner")).size(11).spin(900)))
        .child(st.text)))
      .child(ending
        ? div().size(28).flex_none().flex().items_center().justify_center().text_color(t.dim).child(svg(ICON("spinner")).size(14).spin(900))
        : div().id(`st-end-${k.address}`).size(28).flex_none().flex().items_center().justify_center().rounded(7).cursor_pointer()
          .text_color(t.dim).hover((el) => el.bg(t.blocked + "1f").text_color(t.blocked)).tooltip("End it and remove it")
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => { cx.stop_propagation(); this.end(s, cx); })
          .child(icon("trash", 14)));
  }

  render() {
    const t = theme();
    const list = this.rows();
    const n = list.length, shown = list.filter((s) => !this.folding.has(s.address)).length;
    return v_flex().id("threads-strays").w_full().rounded(12).border_1().border_color(t.input).bg(t.popover).text_color(t.foreground).overflow_hidden()
      .track_focus(this.handle).on_key_down((e) => { if (e.key === "escape") this.close(); })
      .child(h_flex().h(48).px(16).gap(10).items_center().border_b(1).border_color(t.border).text_size(14).font_semibold()
        .child(icon("terminal", 15, t.muted)).child(div().flex_1().child(STRAYS.heading))
        .child(div().id("st-close").size(28).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.dim).cursor_pointer()
          .hover((el) => el.bg(t.hover).text_color(t.foreground)).tooltip("Close").on_click(() => this.close()).child(icon("x", 14))))
      // A set height scrolls (max_h alone doesn't): up to six and a half rows, so a cut one hints at more.
      .child(v_flex().id("st-list").h(Math.min(Math.max(shown, 1) * (ROW + GAP) + 14, 6 * (ROW + GAP) + 42)).transition("height", FOLD).p(8).gap(GAP).overflow_y_scrollbar()
        .children(n ? list.map((s) => this.row(t, s))
          : [div().px(8).py(10).text_size(13).text_color(t.dim).child("Nothing here: every terminal has its tab.")]));
  }
}
