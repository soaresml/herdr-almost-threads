// Ctrl+click on a file path in a terminal: while the threads layout shows, the file opens in the
// side panel's Preview tab at its line. Folders, and every other layout, go to the next handler.
import { shared } from "herdr";
import { openFile } from "./actions.js";

const FOLDER = /[\\/]$/;

export async function handleLink(click) {
  const { link, source } = click;
  if (shared("layout") !== "threads" || link.kind !== "file" || !link.path || FOLDER.test(link.path)) return "pass";
  openFile(link.path, link.line ?? null, source.machine ?? null, source.terminal ?? null);
  return "handled";
}
