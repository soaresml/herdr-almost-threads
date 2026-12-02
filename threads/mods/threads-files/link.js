// Ctrl+click on a path in a terminal, while the threads layout shows: a file opens in the Files
// tab's preview at its line, whatever kind it is (code, Markdown, an image, or a card with Open
// with its app for a zip or a PDF); a folder inside the thread's project opens in the tree.
// Other folders, and every other layout, go on to the next handler (Herdr's own opener).
import { shared, setShared, terminals } from "herdr";
import * as fs from "fs/promises";
import { openFile, showPanel } from "./actions.js";
import { currentThread, threads } from "./model.js";

const norm = (p) => (p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");

async function isFolder(path) {
  if (/[\\/]$/.test(path)) return true;
  try { await fs.readdir(path); return true; } catch { return false; }
}

export async function handleLink(click) {
  const { link, source } = click;
  if (shared("layout") !== "threads" || link.kind !== "file" || !link.path) return "pass";
  if (!source.machine && (await isFolder(link.path))) {
    const th = currentThread(threads());
    const lead = th?.lead ? terminals().find((k) => k.address === th.lead.address)?.cwd : null;
    const root = norm(lead || th?.cwd || th?.space.folder), p = norm(link.path);
    if (!root || th.space.machine || !(p.toLowerCase() + "/").startsWith(root.toLowerCase() + "/")) return "pass";
    setShared("threads.folder", { path: p, at: Date.now() });
    showPanel("files");
    return "handled";
  }
  openFile(link.path, link.line ?? null, source.machine ?? null, source.terminal ?? null);
  return "handled";
}
