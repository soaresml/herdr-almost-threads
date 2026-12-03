// Threads' update dialog: checks GitHub for the latest release and shows the result.
// props: { check?: true } (Check for updates..., or the palette, which passes none: both check
// now, and a skipped version still shows). From the footer's "Update to x" it shows the release
// the automatic check found, at once. A newer one: its notes, and a message to copy for an agent
// (Herdr installs layouts through agents). Esc closes.
import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, props, closeOverlay, settings, shared, setShared } from "herdr";
import { icon } from "./model.js";
import { openUrl } from "./actions.js";
import { VERSION, REPO, newer, checkNow, lastCheck, available, agentMessage, noteLines, releaseUrl } from "./version.js";

const tint = (c, a) => (/^#[0-9a-f]{6}$/i.test(c ?? "") ? c + a : c);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? "" : `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`; };

export default class Update extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.copied = false;
    const found = props()?.check ? null : available();
    if (found) { this.state = "new"; this.latest = found; } else this.check(cx);
  }

  check(cx) {
    this.state = "checking";
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const latest = await checkNow();
        this.latest = latest;
        this.state = latest && newer(latest.version, VERSION) ? "new" : "current";
      } catch (e) {
        this.state = "failed";
        this.error = String(e?.message ?? e);
      }
      cx.notify();
    });
  }

  close() { closeOverlay(props()?.overlay); }

  button(t, id, label, kind, action, ic = null) {
    const solid = kind === "primary";
    return h_flex().id(id).flex_none().h(32).px(13).gap(7).items_center().rounded(8).cursor_pointer().text_size(12.5)
      .when(solid, (el) => el.bg(t.solid ?? t.foreground).text_color(t.solid_foreground ?? t.background).font_semibold().hover((s) => s.opacity(0.9)))
      .when(kind === "plain", (el) => el.bg(t.surface).border_1().border_color(t.border).text_color(t.foreground).font_medium().hover((s) => s.bg(t.raised)))
      .when(kind === "ghost", (el) => el.text_color(t.muted).font_medium().hover((s) => s.bg(t.hover).text_color(t.foreground)))
      .on_click((_e, cx) => action(cx))
      .when(Boolean(ic), (el) => el.child(icon(ic, 14)))
      .child(label);
  }

  head(t, ic, color, title, sub, spin = false) {
    const mark = icon(ic, 18, color);
    return h_flex().gap(12).items_start()
      .child(div().size(34).flex_none().flex().items_center().justify_center().rounded(9).bg(tint(color, "22"))
        .child(spin ? mark.spin(900) : mark))
      .child(v_flex().min_w(0).gap(2)
        .child(div().text_size(15.5).font_semibold().text_color(t.foreground).child(title))
        .child(div().text_size(12.5).text_color(t.muted).child(sub)));
  }

  label(t, text) { return div().mt(12).mb(6).text_size(11).font_semibold().text_color(t.dim).child(text.toUpperCase()); }

  render() {
    const t = theme();
    const l = this.latest;
    const v = l?.version;
    const body = [], foot = [];
    if (this.state === "checking") {
      body.push(this.head(t, "spinner", t.accent, "Checking for updates…", `Threads ${VERSION}`, true));
    } else if (this.state === "current") {
      body.push(this.head(t, "check", t.ansi2, "You're up to date",
        l ? `Threads ${VERSION} is the latest · checked just now` : `Threads ${VERSION} · no release to compare with yet`));
      foot.push(this.button(t, "gh", "View on GitHub", "ghost", () => openUrl(`https://github.com/${REPO}/releases`)), div().flex_1(),
        this.button(t, "close", "Close", "plain", () => this.close()));
    } else if (this.state === "failed") {
      body.push(this.head(t, "circle-alert", t.blocked, "Couldn't check for updates", "GitHub didn't answer. Check your connection and try again."));
      foot.push(div().flex_1(), this.button(t, "close", "Close", "ghost", () => this.close()),
        this.button(t, "retry", "Try again", "primary", (cx) => this.check(cx)));
    } else if (this.state === "new") {
      const when = day(l.date);
      body.push(this.head(t, "download", t.accent, `Threads ${v} is available`, `You have ${VERSION}${when ? ` · released ${when}` : ""}`));
      const notes = noteLines(l.notes);
      if (notes.length) body.push(this.label(t, "What's new"), v_flex().gap(3).children(notes.map((n) => h_flex().gap(8).items_start()
        .child(div().mt(7).size(4).flex_none().rounded(2).bg(t.muted))
        .child(div().flex_1().min_w(0).text_size(12.5).text_color(t.foreground).child(n)))));
      body.push(this.label(t, "Ask your agent"),
        div().rounded(9).bg(t.canvas).border_1().border_color(t.border).px(12).py(10)
          .font_family(settings().font_family).text_size(12).text_color(t.foreground).child(agentMessage(v)));
      foot.push(this.button(t, "skip", "Skip this version", "ghost", () => { setShared("threads.update.skip", v); this.close(); }), div().flex_1(),
        this.button(t, "gh", "View on GitHub", "plain", () => openUrl(l.url || releaseUrl(v)), "external"),
        this.button(t, "copy", this.copied ? "Copied" : "Copy message", "primary", (cx) => {
          cx.write_to_clipboard(agentMessage(v));
          this.copied = true;
          cx.notify();
          cx.timer.after(2000, (cx) => { this.copied = false; cx.notify(); });
        }, this.copied ? "check" : "copy"));
    }
    return v_flex().id("update").w_full().rounded(14).bg(t.popover).border_1().border_color(t.border)
      .track_focus(this.handle)
      .on_key_down((e) => { if (e.key === "escape") this.close(); })
      .child(v_flex().px(20).pt(18).pb(foot.length ? 4 : 18).children(body))
      .when(foot.length > 0, (el) => el.child(h_flex().px(20).pt(14).pb(18).gap(8).items_center().children(foot)));
  }
}
