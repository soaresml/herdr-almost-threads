// Chat mode: typing into Claude Code's terminal. A message is pasted and submitted (hc send); a
// key is pressed with hc keys. Pictures go first in the same paste, one path a line, which Claude
// Code turns into [Image #n]; a "!" first sends a shell command. Nothing is typed into a question
// that changed since it was read. `io`: { hc(args) -> Promise<{ code, stdout, stderr }>,
// pause(ms) -> Promise }. No imports but the screen's rules.
// Ideas from adamentwistle/herdr-claude-chat (MIT): Ctrl+S sets a half-typed line aside before a
// send, and a question's options are read again before a key is pressed.
// askKeys: rewritten from stablyai/orca src/shared/native-chat/input/questions/
// native-chat-ask-answer.ts buildAskAnswerKeys (MIT, Copyright 2026 Lovecast Inc.).
import { promptBody, stashHeld, parseDialog } from "./live.js";
import { isClaude } from "./parse.js";

export const NOTES = {
  empty: "Nothing to send",
  gone: "Claude isn't running",
  blocked: "Claude is waiting for an answer",
  working: "Claude is busy",
  draft: "The terminal's prompt has text typed in it: finish it there first",
  failed: "Didn't send",
  changed: "The question changed: look again",
  cancelled: "Not sent: it's back in the box",
};
const refuse = (reason) => ({ ok: false, reason, note: NOTES[reason] });
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g;
/** Text for hc send: newlines stay; other control characters could act on the terminal. */
export const cleanText = (text) => String(text ?? "").replace(/\r\n?/g, "\n").replace(CONTROL, "").trim();
const parseJson = (s) => { try { return JSON.parse(s); } catch { return null; } };
const dash = (text) => (text.startsWith("-") ? ["--"] : []);

/** What a message pastes as: each picture's path on its own line, then the text. */
export function messageText(text, images = []) {
  const t = cleanText(text);
  const paths = (images ?? []).map((p) => String(p).replace(CONTROL, "").trim()).filter(Boolean);
  return [...paths, t].filter(Boolean).join("\n");
}

// Pictures in the composer are tokens in its text, where they were pasted (the token's text is the
// picture's path, its label "Image k"). Everywhere else a message is { text, images }, its text
// marking each picture's place with "[Image k]" (no #: Claude Code's own "[Image #n]" counts
// over the whole session). Claude Code takes a picture only from a path on a line of its own and
// puts them all first, so they are sent first and the marks stay where they were.
const MARK = /\[Image (\d+)\]/g;

/** A composer's content ({ text, tokens }) as a message: each token becomes "[Image k]". */
export function contentToMessage(content) {
  const text = String(content?.text ?? "");
  const spans = [...(content?.tokens ?? [])].sort((a, b) => a.range.start - b.range.start);
  let out = "", at = 0;
  const images = [];
  for (const s of spans) {
    out += text.slice(at, s.range.start);
    images.push(s.token.text);
    out += `[Image ${images.length}]`;
    at = s.range.end;
  }
  return { text: out + text.slice(at), images };
}

/** A message as composer content: its marks become tokens; pictures it doesn't mark go first. */
export function messageToContent(text, images = [], idOf = (i) => `img-${i}`) {
  const list = images ?? [];
  const used = new Set();
  const src = String(text ?? "");
  let out = "", at = 0;
  const tokens = [];
  const put = (i) => {
    const path = String(list[i]);
    tokens.push({ range: { start: out.length, end: out.length + path.length }, token: { id: idOf(tokens.length), text: path, label: "" } });
    out += path;
  };
  const lead = list.map((_, i) => i).filter((i) => !src.match(new RegExp(`\\[Image ${i + 1}\\]`)));
  for (const i of lead) { put(i); used.add(i); out += " "; }
  for (const m of src.matchAll(MARK)) {
    const i = Number(m[1]) - 1;
    if (i < 0 || i >= list.length || used.has(i)) continue;
    out += src.slice(at, m.index);
    put(i); used.add(i);
    at = m.index + m[0].length;
  }
  out += src.slice(at);
  tokens.forEach((s, k) => { s.token.label = `Image ${k + 1}`; });
  return { text: out, tokens };
}

/** "[Image k]" marks in a message's text, for showing each picture in its place. */
export function imageParts(text, count) {
  const parts = [];
  let at = 0;
  for (const m of String(text ?? "").matchAll(MARK)) {
    const i = Number(m[1]) - 1;
    if (i < 0 || i >= count) continue;
    if (m.index > at) parts.push({ text: text.slice(at, m.index) });
    parts.push({ image: i });
    at = m.index + m[0].length;
  }
  if (at < String(text ?? "").length) parts.push({ text: text.slice(at) });
  return parts;
}

/** The terminal now: live, Claude still its program, and its status (working / blocked / done / idle). */
export async function stateOf(io, terminal) {
  if (!/^[\w][\w:./-]*$/.test(terminal ?? "")) return { live: false };
  const r = await io.hc(["get", "--json", terminal]).catch(() => null);
  const k = r?.code === 0 ? parseJson(r.stdout) : null;
  if (k?.state !== "live" || !isClaude(k)) return { live: false };
  return { live: true, status: k.status?.state ?? null };
}

export const readScreen = async (io, terminal) => (await io.hc(["read", terminal, "--lines", "0"]).catch(() => null))?.stdout ?? "";

/**
 * Sends a message as if typed in the terminal's prompt, then Enter. `steer`: also while Claude
 * works (Claude Code takes it in at its next step); otherwise that is refused, for the chat to
 * queue it. Refused while a question is up (a key could answer it) or Claude is gone. A
 * half-typed line in the prompt is set aside first with Ctrl+S; Claude Code puts it back after
 * the send. One already set aside can't be: then it refuses and leaves the line be.
 */
export async function sendText(io, terminal, raw, { images = [], steer = false } = {}) {
  const text = messageText(raw, images);
  if (!text) return refuse("empty");
  const now = await stateOf(io, terminal);
  if (!now.live) return refuse("gone");
  if (now.status === "blocked") return refuse("blocked");
  if (now.status === "working" && !steer) return refuse("working");
  const screen = await readScreen(io, terminal);
  const body = promptBody(screen);
  if (!body) return refuse("blocked");
  let aside = false;
  if (body.text) {
    if (stashHeld(screen)) return refuse("draft");
    await io.hc(["keys", terminal, "ctrl+s"]).catch(() => null);
    await io.pause(150);
    const again = await readScreen(io, terminal);
    const after = promptBody(again);
    if (!after) return refuse("draft");
    if (!after.text) aside = true;
    // The same text still there and nothing set aside: Claude Code's suggested next prompt (grey
    // text, which a plain read can't tell from typing). Typing replaces it.
    else if (after.text !== body.text || stashHeld(again)) return refuse("draft");
  }
  // Esc before this point (io.cancelled) keeps it from being typed at all.
  if (io.cancelled?.()) {
    if (aside) await io.hc(["keys", terminal, "ctrl+s"]).catch(() => null);
    return refuse("cancelled");
  }
  io.typing?.();
  const sent = await io.hc(["send", terminal, ...dash(text), text]).catch(() => null);
  if (sent?.code !== 0) {
    if (aside) await io.hc(["keys", terminal, "ctrl+s"]).catch(() => null);
    return refuse(/blocked/i.test(sent?.stderr ?? "") ? "blocked" : "failed");
  }
  return { ok: true, aside };
}

/** A slash command, sent like a message; then a look at the screen, since a command Claude Code
 *  doesn't know is only said there (never in the log): a skill added after it started, a typo. */
export async function sendCommand(io, terminal, command) {
  const name = String(command).slice(1).split(/\s/)[0];
  const said = new RegExp(`Unknown (?:command|skill): /${name.replace(/[^\w:-]/g, "")}(?![\\w:-])`, "g");
  const count = (screen) => (screen.match(said) ?? []).length;
  const before = count(await readScreen(io, terminal));
  const r = await sendText(io, terminal, command);
  if (!r.ok) return r;
  await io.pause(900);
  if (count(await readScreen(io, terminal)) > before) return { ok: false, reason: "unknown", note: `Claude Code doesn't know /${name}. A skill added after Claude started shows once it restarts.` };
  return r;
}

/** Stops the running turn (the stop key, as Esc in the terminal). Never into a question. */
export async function interrupt(io, terminal) {
  const now = await stateOf(io, terminal);
  if (!now.live) return refuse("gone");
  if (now.status === "blocked") return refuse("blocked");
  if (now.status !== "working") return { ok: true };
  const r = await io.hc(["interrupt", "--json", "--timeout", "2", terminal]).catch(() => null);
  return r?.code === 0 ? { ok: true } : refuse("failed");
}

/** Waits (up to `ms`) until Claude stops working; true once it has. */
export async function settled(io, terminal, ms = 6000) {
  for (let waited = 0; waited <= ms; waited += 300) {
    const s = await stateOf(io, terminal);
    if (!s.live) return false;
    if (s.status !== "working") return true;
    await io.pause(300);
  }
  return false;
}

/** Waits (up to `ms`) until no question is up; true once none is. */
async function unblocked(io, terminal, ms = 4000) {
  for (let waited = 0; waited <= ms; waited += 250) {
    const s = await stateOf(io, terminal);
    if (!s.live) return false;
    if (s.status !== "blocked") return true;
    await io.pause(250);
  }
  return false;
}

/** Answers the question on screen with option `n`, only if it is still the question `sig`. */
export async function answer(io, terminal, sig, n) {
  const now = await stateOf(io, terminal);
  if (!now.live) return refuse("gone");
  const d = parseDialog(await readScreen(io, terminal));
  if (!d || d.sig !== sig || !d.options.some((o) => o.n === n)) return refuse("changed");
  const r = await io.hc(["keys", terminal, String(n)]).catch(() => null);
  return r?.code === 0 ? { ok: true } : refuse("failed");
}

/** Declines the permission `sig` and says what to do instead: its "No" option (Esc when it has
 *  none), then the text as the next message. */
export async function declineWith(io, terminal, sig, text) {
  const d = parseDialog(await readScreen(io, terminal));
  if (!d || d.sig !== sig) return refuse("changed");
  // A plan takes the words with its "Tell Claude what to change" row: they go with the no.
  const change = cleanText(text) && d.options.find((o) => /tell Claude what to change|keep planning/i.test(o.label));
  if (change) {
    const k = await io.hc(["keys", terminal, String(change.n)]).catch(() => null);
    if (k?.code !== 0) return refuse("failed");
    await io.pause(350);
    const s = await io.hc(["send", "--force", terminal, ...dash(cleanText(text)), cleanText(text)]).catch(() => null);
    return s?.code === 0 ? { ok: true } : refuse("failed");
  }
  const no = d.options.find((o) => /^No\b/i.test(o.label));
  const r = await io.hc(["keys", terminal, no ? String(no.n) : "esc"]).catch(() => null);
  if (r?.code !== 0) return refuse("failed");
  if (!cleanText(text)) return { ok: true };
  await unblocked(io, terminal);
  await settled(io, terminal, 4000);
  return sendText(io, terminal, text);
}

/**
 * The keys that answer an AskUserQuestion, as Claude Code's picker wants them (from Orca, see
 * the top): groups of { key } (hc keys) or { text } (pasted and submitted). `questions`: from
 * askQuestions; `answers[i]`: { picks: [option index], other: free text }.
 * - One choice: its number, which also moves on to the next question.
 * - Several: each number toggles, then → to the next tab (or Submit).
 * - Own words: the last row's number ("Type something"), then the text and Enter.
 * - More than one question, or one with several choices: it ends on Submit, so a last Enter.
 */
export function askKeys(questions, answers) {
  const groups = [];
  const many = questions.length > 1;
  questions.forEach((q, qi) => {
    const a = answers[qi] ?? {};
    const picks = a.picks ?? [];
    const other = String(a.other ?? "").trim();
    const typeOwn = String(q.options.length + 1);
    if (q.multiSelect) {
      for (const i of picks) groups.push({ key: String(i + 1) });
      if (other) groups.push({ key: typeOwn }, { text: other });
      groups.push({ key: "right" });
    } else if (other) {
      const labels = [...picks.map((i) => q.options[i]?.label).filter(Boolean), other];
      groups.push({ key: typeOwn }, { text: labels.join(", ") });
    } else if (picks.length) groups.push({ key: String(picks[0] + 1) });
    else if (many) groups.push({ key: "right" });
  });
  if ((many || questions[0]?.multiSelect) && groups.length) groups.push({ key: "enter" });
  return groups;
}

/** Answers the AskUserQuestion on screen, a step at a time (each drawn before the next). */
export async function answerAsk(io, terminal, sig, questions, answers) {
  const d = parseDialog(await readScreen(io, terminal));
  if (!d || d.sig !== sig) return refuse("changed");
  for (const g of askKeys(questions, answers)) {
    const r = g.key != null
      ? await io.hc(["keys", terminal, g.key]).catch(() => null)
      : await io.hc(["send", "--force", terminal, ...dash(g.text), cleanText(g.text)]).catch(() => null);
    if (r?.code !== 0) return refuse("failed");
    await io.pause(350);
  }
  return { ok: true };
}

/** One key into the prompt (shift+tab: the next permission mode). Not into a question. */
export async function pressKey(io, terminal, key) {
  const now = await stateOf(io, terminal);
  if (!now.live) return refuse("gone");
  if (now.status === "blocked") return refuse("blocked");
  const r = await io.hc(["keys", terminal, key]).catch(() => null);
  return r?.code === 0 ? { ok: true } : refuse("failed");
}
