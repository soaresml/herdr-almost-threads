// A thread's right-click menu (a popup with props { thread }): open, rename, pin, settle,
// delegate, a new thread in its project, copy its agent's address, open in VS Code, close.
// Up/Down move, Enter runs, Esc closes. Close asks twice: it ends the thread's terminals.
import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, theme, props, closeOverlay, openOverlay, exec, window, notify } from "herdr";
import { threads, icon, openThread } from "./model.js";

export default class Menu extends View {
  init(_props, cx) {
    this.at = -1;
    this.confirm = false;
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  items(th) {
    const lead = th.lead;
    const dialog = (p) => openOverlay({ mod: "threads-new", kind: "dialog", frame: "none", width: 560, height: 470, props: p });
    return [
      ["square-pen", "Open", () => openThread(th, run)],
      ["file-text", "Rename", () => run("tab.rename", { id: th.id })],
      lead ? [th.pinned ? "pin-off" : "pin", th.pinned ? "Unpin" : "Pin", () => run("terminal.pin", { terminal: lead.address, pinned: !th.pinned })] : null,
      [th.settled ? "archive" : "circle-check", th.settled ? "Un-settle" : "Settle", () => run(th.settled ? "tab.unsettle" : "tab.settle", { id: th.id })],
      "-",
      lead ? ["split", "Delegate a task…", () => { openThread(th, run); dialog({ delegate: true }); }] : null,
      ["plus", "New thread in this project…", () => dialog({ space: th.space.id })],
      lead ? ["terminal", `Copy address ${lead.address}`, (cx) => { cx.write_to_clipboard(lead.address); notify({ title: "Copied", body: lead.address, level: "success", timeout: 2000 }); }] : null,
      th.cwd ? ["code", "Open in VS Code", () => (window()?.platform === "windows" && !th.space.machine ? exec("cmd", ["/c", "code", th.cwd]) : exec("code", [th.cwd], { on: th.space.machine ?? null }))] : null,
      "-",
      ["x", this.confirm ? "Close: ends its terminals. Again to confirm" : "Close thread", null, true],
    ].filter(Boolean);
  }

  act(th, item, cx) {
    if (item[3]) {
      if (!this.confirm) { this.confirm = true; cx.notify(); return; }
      run("tab.close", { id: th.id, confirmed: true });
    } else item[2](cx);
    closeOverlay(props()?.overlay);
  }

  render() {
    const t = theme();
    const all = threads();
    const th = props()?.thread ? all.find((x) => x.id === props().thread) : all.find((x) => x.active);
    if (!th) return div();
    const list = this.items(th);
    const runnable = list.map((it, i) => (it === "-" ? -1 : i)).filter((i) => i >= 0);
    return v_flex().id("menu").w_full().p(5).gap(1).rounded(10).bg(t.popover).text_size(13)
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        const pos = runnable.indexOf(this.at);
        if (e.key === "escape") closeOverlay(props()?.overlay);
        else if (e.key === "down") { this.at = runnable[(pos + 1) % runnable.length]; cx.notify(); }
        else if (e.key === "up") { this.at = runnable[(pos - 1 + runnable.length) % runnable.length]; cx.notify(); }
        else if (e.key === "enter" && this.at >= 0) this.act(th, list[this.at], cx);
      })
      .children(list.map((it, i) => it === "-"
        ? div().h(1).mx(6).my(4).bg(t.border)
        : h_flex().id(`mi-${i}`).h(30).px(9).gap(10).items_center().rounded(6).cursor_pointer()
          .text_color(it[3] ? t.ansi1 : t.foreground)
          .when(i === this.at, (el) => el.bg(t.hover))
          .hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => this.act(th, it, cx))
          .child(icon(it[0], 14, it[3] ? t.ansi1 : t.muted))
          .child(div().flex_1().min_w(0).truncate().child(it[1]))));
  }
}
