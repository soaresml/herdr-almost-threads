// Chat mode: what became of a message sent from here, told by order and by the terminal, never by
// its words (Claude Code logs /chrome-browser as /anthropic-skills:chrome-browser, a paste as a
// placeholder, a file as its path…). No imports, so `node tests/chat.test.mjs` can load it.

/** Rows a sent bubble can become: a message, a slash command or skill, a !command. */
const SENT = new Set(["user", "command", "bash"]);

/**
 * Which logged rows take which waiting bubbles: each row of those kinds, logged at or after a
 * bubble was sent (2 s of leeway) and not given to one before (`claimed`, row keys), takes the
 * oldest such bubble. Returns [{ row, bubble }] in order; a row nothing waits for (typed in the
 * terminal) takes none.
 */
export function claimRows(rows, bubbles, claimed) {
  const out = [];
  const left = [...bubbles];
  for (const r of rows ?? []) {
    if (!SENT.has(r.kind) || claimed.has(r.key) || r.at == null) continue;
    const i = left.findIndex((b) => r.at >= b.at - 2000);
    if (i < 0) continue;
    out.push({ row: r, bubble: left[i] });
    left.splice(i, 1);
  }
  return out;
}

/**
 * Whether what was sent came back to the terminal's prompt (Esc right after, or anything else that
 * refused it): the prompt holds text and Claude isn't working, and either a bubble sent over
 * 1.5 s ago still has no row (`bubble`), or the row the last one became is still the last row,
 * unanswered, within 30 s (`row`: logged just before the Esc). A send that set the terminal's own
 * half-typed line aside (`aside`) gets that line back after it: not a take-back. A steer waits
 * in Claude Code's own queue. Returns { bubble } | { row: true } | null.
 */
export function takenBack({ prompt, working, bubbles, lastSent, lastRowKey, now }) {
  if (working || !String(prompt ?? "").trim()) return null;
  const bubble = (bubbles ?? []).find((b) => b.sentAt && !b.steer && !b.aside && now - b.sentAt > 1500);
  if (bubble) return { bubble };
  if (lastSent && now - lastSent.at < 30000 && lastRowKey === lastSent.key) return { row: true };
  return null;
}

/** What the box holds after a take-back: what was sent, above anything typed since. */
export function backInBox(sent, typed) {
  return String(typed ?? "").trim() ? `${sent}\n${typed}` : sent;
}
