import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { chatTheme, messageFont, readingColumn, resolveAppearance } from "../threads/mods/terminal-chat/appearance.js";

const installed = new Set(["Segoe UI", "Noto Sans TC", "Microsoft JhengHei UI", "JetBrains Mono", "Consolas"]);
const terminal = { font_family: "Other", font_size: 21, font_weight: 650 };
const resolve = (mode, s = terminal) => resolveAppearance(s, mode, installed);

test("Threads offers two reading modes and leaves usage limits alone", () => {
  const layout = JSON.parse(readFileSync(new URL("../threads/layouts/threads.json", import.meta.url), "utf8"));
  const option = layout.options.chat_appearance;
  assert.equal(option.kind, "choice");
  assert.equal(option.default, "default");
  assert.deepEqual(option.choices, [{ value: "default", label: "Default" }, { value: "terminal", label: "Follow terminal" }]);
  assert.equal(layout.options.usage_limits.default, false);
});

test("Message typography is independent of terminal preferences in Default", () => {
  const first = resolve("default");
  assert.equal(first.size, 14);
  assert.equal(first.line, 22.4);
  assert.equal(first.gap, 14);
  assert.equal(first.code, "Consolas");
  assert.equal(first.codeSize, 12);
  assert.equal(first.tool, "JetBrains Mono");
  assert.deepEqual(first, resolve("default", {}));
});

test("Old Custom settings and layouts with no native option use the same default", () => {
  for (const mode of [undefined, "custom", "unknown", null, false, ["terminal"]]) {
    assert.deepEqual(resolve(mode), resolve("default"));
  }
});

test("Follow terminal inherits the family, size and weight for both scripts", () => {
  const style = resolve("terminal");
  for (const text of ["README", "讀取 README"]) {
    assert.deepEqual(messageFont(text, style), { family: "Other", weight: 650 });
  }
  assert.equal(style.size, 21);
  assert.equal(style.code, "Other");
  assert.equal(style.width, resolve("default").width);
});

test("Changing only the terminal family invalidates row measurements when following", () => {
  assert.notEqual(resolve("terminal").key, resolve("terminal", { ...terminal, font_family: "Example" }).key);
  assert.notEqual(resolve("terminal").key, resolve("default").key);
});

test("Default uses regular body weight for English, Chinese and mixed Markdown so bold stands out", () => {
  const style = resolve("default");
  assert.deepEqual(messageFont("Read [README](./README.md)", style), { family: "Segoe UI", weight: 400 });
  for (const text of ["請查看 README", "ＡＢＣ", "ㄅ", "𠀀", "Git、CI", "請先**確認**內容", "- **狀態**　已完成"]) {
    assert.deepEqual(messageFont(text, style), { family: "Noto Sans TC", weight: 400 });
  }
});

test("Missing fonts fall back to available system faces and regular weight", () => {
  const style = resolveAppearance({}, "default", new Set(["Microsoft JhengHei UI", "Segoe UI", "JetBrains Mono"]));
  assert.equal(style.code, "JetBrains Mono");
  assert.deepEqual(messageFont("中文字", style), { family: "Microsoft JhengHei UI", weight: 400 });
  assert.equal(resolveAppearance({}, null, new Set(["PingFang TC"])).cjk, "PingFang TC");
});

test("The reading column subtracts its two gutters once in wide and narrow panes", () => {
  for (const w of [768, 900, 1600]) assert.deepEqual(readingColumn(w), { w: 736, inset: 16 });
  assert.deepEqual(readingColumn(600), { w: 568, inset: 16 });
  assert.deepEqual(readingColumn(340), { w: 316, inset: 12 });
});

test("Chat owns the dark message colors and leaves the original and light themes untouched", () => {
  const dark = Object.freeze({ canvas: "#111113", foreground: "#e7e7ea", popover: "#232326" });
  const chat = chatTheme(dark);
  assert.equal(chat.canvas, "#181818");
  assert.equal(chat.messageBubble, "#2f2f2f");
  assert.equal(chat.messageText, "#f3f3f3");
  assert.equal(chat.foreground, dark.foreground);
  const light = chatTheme({ canvas: "#ffffff", foreground: "#121212", popover: "#eee" });
  assert.equal(light.messageText, "#121212");
  assert.equal(light.messageBubble, "#eee");
});
