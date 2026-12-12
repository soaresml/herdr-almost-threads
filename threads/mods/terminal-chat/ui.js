// What the chat needs from Herdr's world that isn't about one agent program: its icons, an
// agent's name and folder as people see them, the shown tab, and a layout node by id.
import { svg, image } from "gpui-kit";
import { spaces, home, window } from "herdr";

export const ICON = (name) => `mods/terminal-chat/icons/${name}.svg`;
export const icon = (name, size, color) => {
  const el = svg(ICON(name)).size(size).flex_none();
  return color ? el.text_color(color) : el;
};

/** A program's icon from Herdr's program table (claude, codex, shell...), or null. */
export function programIcon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

const cleanTitle = (s) => (s ?? "").replace(/^[^\p{L}\p{N}~/]+/u, "").trim();
const isPath = (s) => /^[~/]|^[A-Za-z]:[\\/]/.test(s);
/** What an agent is working on: its terminal title (the program sets it to the task), else its program. */
export function agentTitle(a) {
  const t = cleanTitle(a?.title);
  return t && !isPath(t) && t.toLowerCase() !== a?.program?.key ? t : a?.program?.name || "Agent";
}

/** A folder as people read it: under the home folder, from "~". */
export function folderLabel(cwd) {
  if (!cwd) return "";
  const h = home().replace(/\\/g, "/"), c = cwd.replace(/\\/g, "/");
  return c === h ? "~" : c.toLowerCase().startsWith(h.toLowerCase() + "/") ? "~" + c.slice(h.length) : c;
}

/** A file as an @ mention: from the folder when inside it, quoted when it has spaces. */
export function mentionText(path, cwd) {
  const norm = (p) => (p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
  const p = norm(path), c = norm(cwd);
  let shown = c && p.toLowerCase().startsWith(c.toLowerCase() + "/") ? p.slice(c.length + 1) : path;
  if (window()?.platform === "windows" && shown === path) shown = path.replace(/\//g, "\\");
  return /\s/.test(shown) ? `"${shown}"` : shown;
}

/** The shown tab's id, or null. */
export const activeTab = () => spaces().find((s) => s.active)?.tabs.find((t) => t.active)?.id ?? null;

/** A layout node by id (layout() is the tree), or null. */
export function findNode(node, id) {
  if (!node) return null;
  if (node.id === id) return node;
  for (const c of node.children ?? []) { const f = findNode(c, id); if (f) return f; }
  return null;
}
