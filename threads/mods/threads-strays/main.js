// Threads Strays: the terminals whose parent ended and whose tab is gone (strays.js decides which:
// live ones without a pane, their chain broken, no home tab: agents, and servers, commands and
// shells, shown by a terminal icon and what they run; never one that had no parent, like what was
// started outside Herdr). A dialog opened by the sidebar's "N without a tab". One list,
// the newest loss first. A click peeks at one (actions.js jumpTo); the trash ends it and removes
// it at once (no question: the list holds only what nobody can reach any more). While the pointer
// is on the list it holds still: an ended one leaves a gap, so the next click can't land on the
// row that moved up. Closes when the last one is gone.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, props, closeOverlay, hc, notify } from "herdr";
import { strays, icon, programIcon, folderLabel, ago, unwatch, ICON } from "./model.js";
import { jumpTo } from "./actions.js";
import { STRAYS, strayReason, commandLine } from "./strays.js";

const ROW = 54, GAP = 2;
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
    this.ending = new Set(); // addresses being ended: gone from the list at once
    this.held = null; // the rows as they stood when the pointer came onto the list
  }

  close() { closeOverlay(props().overlay); }

  /** Ends one and removes its record (hc kill, then hc rm once it has finished). */
  end(address, cx) {
    this.ending.add(address);
    unwatch(address);
    cx.notify();
    cx.spawn(async (cx) => {
      const r = await hc(["kill", address]).catch((e) => ({ code: 1, stderr: String(e) }));
      if (r.code !== 0 && !/not_found|finished/i.test(r.stderr ?? "")) {
        this.ending.delete(address);
        notify({ title: "Couldn't end it", body: (r.stderr || r.stdout || "").trim().split("\n")[0], level: "error" });
        cx.notify();
        return;
      }
      for (let i = 0; i < 10; i++) {
        const rm = await hc(["rm", address]).catch(() => ({ code: 1 }));
        if (rm.code === 0 || /not_found/i.test(rm.stderr ?? "")) break;
        await cx.sleep(300);
      }
      if (!this.held && !this.rows().length) this.close();
      cx.notify();
    });
  }

  /** What to list now: strays.js's list, less the ones being ended. */
  rows() { return strays().filter((s) => !this.ending.has(s.address)); }

  row(t, s) {
    const k = s.k;
    // Not an agent: a terminal icon, what it runs first, and a status only if it reports one.
    const st = s.agent || k.status ? (STATUS[k.status] ?? STATUS.idle)(t) : null;
    const name = k.name || k.template || k.program?.name || shortAddress(k.address);
    // Why it is here before its folder: a long folder would cut it off.
    const sub = [s.agent ? "" : commandLine(k.argv), shortAddress(k.address), strayReason(s, ago(s.since)), s.under ? `+${s.under} under it` : "", folderLabel(k.cwd)].filter(Boolean).join(" · ");
    return h_flex().id(`st-${k.address}`).flex_none().h(ROW).px(8).gap(10).items_center().rounded(8).cursor_pointer()
      .hover((el) => el.bg(t.hover)).tooltip("Peek at it (Esc closes)")
      .on_click(() => { this.close(); jumpTo(k.address); })
      .child(h_flex().size(30).flex_none().rounded(8).items_center().justify_center().bg(t.raised)
        .child(s.agent ? programIcon(k.program, 15, t.muted) ?? icon("bot", 15, t.muted) : icon("terminal", 15, t.muted)))
      .child(v_flex().flex_1().min_w(0)
        .child(div().truncate().text_size(13).font_medium().text_color(t.foreground).child(name))
        .child(div().truncate().text_size(12).text_color(t.dim).child(sub)))
      .when(Boolean(st), (el) => el.child(h_flex().flex_none().gap(4).items_center().text_size(11.5).font_semibold().text_color(st.color)
        .when(Boolean(st.spin), (el) => el.child(svg(ICON("spinner")).size(11).spin(900)))
        .child(st.text)))
      .child(div().id(`st-end-${k.address}`).size(28).flex_none().flex().items_center().justify_center().rounded(7).cursor_pointer()
        .text_color(t.dim).hover((el) => el.bg(t.blocked + "1f").text_color(t.blocked)).tooltip("End it and remove it")
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { cx.stop_propagation(); this.end(k.address, cx); })
        .child(icon("trash", 14)));
  }

  render() {
    const t = theme();
    const now = this.rows();
    const live = new Map(now.map((s) => [s.address, s]));
    // Held while the pointer is on the list: the same rows in the same places, a gap for one that ended.
    const list = this.held ? this.held.map((a) => live.get(a) ?? { gap: a }) : now;
    const n = list.length;
    return v_flex().id("threads-strays").w_full().rounded(12).border_1().border_color(t.input).bg(t.popover).text_color(t.foreground).overflow_hidden()
      .track_focus(this.handle).on_key_down((e) => { if (e.key === "escape") this.close(); })
      .child(h_flex().h(48).px(16).gap(10).items_center().border_b(1).border_color(t.border).text_size(14).font_semibold()
        .child(icon("terminal", 15, t.muted)).child(div().flex_1().child(STRAYS.heading))
        .child(div().id("st-close").size(28).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.dim).cursor_pointer()
          .hover((el) => el.bg(t.hover).text_color(t.foreground)).tooltip("Close").on_click(() => this.close()).child(icon("x", 14))))
      // A set height scrolls (max_h alone doesn't): up to six and a half rows, so a cut one hints at more.
      .child(v_flex().id("st-list").h(Math.min(Math.max(n, 1) * (ROW + GAP) + 14, 6 * (ROW + GAP) + 42)).p(8).gap(GAP).overflow_y_scrollbar()
        .on_hover((h, cx) => {
          if (h && !this.held) this.held = this.rows().map((s) => s.address);
          if (!h && this.held) { this.held = null; if (!this.rows().length) { this.close(); return; } }
          cx.notify();
        })
        .children(n ? list.map((s) => (s.gap ? div().flex_none().h(ROW) : this.row(t, s)))
          : [div().px(8).py(10).text_size(13).text_color(t.dim).child("Nothing here: every terminal has its tab.")]));
  }
}
