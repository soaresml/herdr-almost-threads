// Chat mode: which of ↑ ↓ Tab Esc the composer takes for itself right now. The textarea binds
// them as its own actions before any key handler hears them, so ours are bound under key-context
// flags (`TerminalChatUp > Input`…) that render sets only while we want the key. A key we don't
// want is then never ours: the textarea moves its cursor as usual. Handing a bound action back
// (cx.propagate) doesn't reach the textarea in Herdr: it ends at Herdr's command fallback,
// "terminal-chat-up failed: unknown command".

export const KEYS = ["up", "down", "left", "right", "tab", "escape", "shift-tab"];
export const flagOf = (key) => `TerminalChat${key.split("-").map((p) => p[0].toUpperCase() + p.slice(1)).join("")}`;

/** s: { menu (with items), text, histAt, history (count), preview, usageOpen, sending (a send
 *  in progress), working, justSent }. Answers the keys the composer wants. */
export function wantedKeys(s) {
  const out = new Set();
  const menu = s.menu ?? null;
  const items = menu?.items?.length ?? 0;
  if (menu && items && !menu.slider) { out.add("up"); out.add("down"); }
  if (menu?.slider) { out.add("left"); out.add("right"); }   // the effort slider's steps
  if (!menu && (s.history ?? 0) > 0 && (!String(s.text ?? "").trim() || (s.histAt ?? -1) >= 0)) { out.add("up"); out.add("down"); }
  if (menu) out.add("tab");
  if (!s.slash) out.add("shift-tab");          // the next permission mode, as in the terminal
  if (s.preview || s.usageOpen || menu || s.sending || s.working || s.justSent || s.asking) out.add("escape");
  return out;
}

/** The composer's key_context: "TerminalChat" and a flag for each wanted key. */
export const keyContext = (wanted) => ["TerminalChat", ...KEYS.filter((k) => wanted.has(k)).map(flagOf)].join(" ");

/** What cx.bind_keys gets, once. */
export const bindings = () => KEYS.map((key) => ({ keystroke: key, action: `terminal-chat-${key}`, context: `${flagOf(key)} > Input` }));
