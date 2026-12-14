// A click is the only time a link can touch the file system. Use the same Files request as
// Threads' terminal path handler, but keep this mod usable when installed on its own.
import { exec, home, layout, notify, run, setShared, window } from "herdr";
import { exists } from "fs/promises";
import { findNode } from "./ui.js";
import { resolveFile, standaloneOpen } from "./file-links.js";

export function openChatFile(file, view, cx) {
  if (!file || view.preview || Date.now() - (view.previewShutAt ?? 0) < 500) return;
  const warn = (body) => notify({ title: "Could not open file", body, level: "warning" });
  if (view.addr?.includes("/")) { warn("This file is on another machine."); return; }
  const path = resolveFile(file.path, view.sess?.cwd, home());
  const platform = window()?.platform;
  if (!path || (platform === "windows") !== /^[a-z]:\//i.test(path)) { warn(file.path); return; }
  const panel = findNode(layout(), "panel-body");
  if (findNode(panel, "files")?.content?.mod === "threads-files") {
    setShared("threads.file", { ...file, path, on: null, from: view.addr, at: Date.now() });
    run("layout.select", { stack: "panel-body", child: "files" });
    run("layout.show", { id: "panel" });
    return;
  }
  cx.spawn(async () => {
    if (!await exists(path).catch(() => false)) { warn(path); return; }
    const r = await exec(...standaloneOpen(path, platform)).catch(() => null);
    // Explorer can return non-zero after delegating to another instance.
    if (!r || (r.code && platform !== "windows")) warn(path);
  });
}
