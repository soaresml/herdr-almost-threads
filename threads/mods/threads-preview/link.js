// Ctrl+click on a file path in a terminal: while the threads layout shows, the file opens in the
// side panel's Preview at its line, whatever kind it is (code, Markdown, an image, or a note with
// Open with its app for a zip or a PDF). Folders, paths Herdr couldn't resolve, and every other
// layout go on to the next handler (Herdr's own opener).
import { shared } from "herdr";
import * as fs from "fs/promises";
import { openFile } from "./actions.js";

async function isFolder(path) {
  if (/[\\/]$/.test(path)) return true;
  try { await fs.readdir(path); return true; } catch { return false; }
}

export async function handleLink(click) {
  const { link, source } = click;
  if (shared("layout") !== "threads" || link.kind !== "file" || !link.path) return "pass";
  if (!source.machine && (await isFolder(link.path))) return "pass";
  openFile(link.path, link.line ?? null, source.machine ?? null, source.terminal ?? null);
  return "handled";
}
