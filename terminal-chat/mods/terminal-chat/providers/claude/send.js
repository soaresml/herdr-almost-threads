// Chat mode: typing into Claude Code's terminal. A message is pasted and submitted (hc send); a
// key is pressed with hc keys. Pictures go first in the same paste, one path a line, which Claude
// Code turns into [Image #n]; a "!" first sends a shell command. Nothing is typed into a question
// that changed since it was read. `io`: { hc(args) -> Promise<{ code, stdout, stderr }>,
// pause(ms) -> Promise }. No imports but the screen's rules.
// Ideas from adamentwistle/herdr-claude-chat (MIT): Ctrl+S sets a half-typed line aside before a
// send, and a question's options are read again before a key is pressed.
// askKeys: rewritten from stablyai/orca src/shared/native-chat/input/questions/
// native-chat-ask-answer.ts buildAskAnswerKeys (MIT, Copyright 2026 Lovecast Inc.).
import { promptBody, stashHeld, parseDialog, rawDialog, statusLine, background } from "./live.js";
import { isClaude } from "./parse.js";
export { contentToMessage, messageToContent, imageParts } from "../../content.js";

export const NOTES = {
  empty: "Nothing to send",
  gone: "Claude isn't running",
  blocked: "Claude is waiting for an answer",
  working: "Claude is busy",
  draft: "The terminal's prompt has text typed in it: finish it there first",
  failed: "Didn't send",
  changed: "The question changed: look again",
  nomode: "This session doesn't have that mode",
  cancelled: "Not sent: it's back in the box",
};
const refuse = (reason) => ({ ok: false, reason, note: NOTES[reason] });
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g;
/** Text for hc send: newlines stay; other control characters could act on the terminal. */
export const cleanText = (text) => String(text ?? "").replace(/\r\n?/g, "\n").replace(CONTROL, "").trim();
const parseJson = (s) => { try { return JSON.parse(s); } catch { return null; } };
const dash = (text) => (text.startsWith("-") ? ["--"] : []);

/** /clear starts a different transcript instead of leaving a receipt in the old one. */
export const startsNewSession = (text) => /^\/clear(?:\s|$)/.test(text);

/** A terminal draft is not necessarily a take-back. Match the user's own words before
 *  clearing it. A short skill name can come back qualified, e.g. /plugin:run for /run.
 *  Opaque paste placeholders and images can only be identified by an observed work cycle. */
export function returnedPrompt(job, prompt) {
  const typed = cleanText(job.text), received = cleanText(prompt);
  if (!received) return false;
  if (received === typed) return true;
  if (typed.startsWith("/") && received.replace(/^\/[\w.-]+:/, "/") === typed) return true;
  return job.sawWork && (/^\[Pasted text #\d+/.test(received) ||
    (job.images?.length && /^\[Image #\d+\]/.test(received)) ||
    (received.includes("\n") && received.replace(/\s+/g, "") === typed.replace(/\s+/g, "")));
}

/** What a message pastes as: each picture's path on its own line, then the text. */
export function messageText(text, images = []) {
  const t = cleanText(text);
  const paths = (images ?? []).map((p) => String(p).replace(CONTROL, "").trim()).filter(Boolean);
  return [...paths, t].filter(Boolean).join("\n");
}


/** The terminal now: live, Claude still its program, and its status (working / blocked / done / idle). */
export async function stateOf(io, terminal) {
  if (!/^[\w][\w:./-]*$/.test(terminal ?? "")) return { live: false };
  const r = await io.hc(["get", "--json", terminal]).catch(() => null);
  const k = r?.code === 0 ? parseJson(r.stdout) : null;
  if (k?.state !== "live" || !isClaude(k)) return { live: false };
  // Only background work left (live.js background): Claude's turn is over, its prompt is free.
  let status = k.status?.state ?? null;
  if (status === "working" && background(await readScreen(io, terminal))) status = "idle";
  return { live: true, status };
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
  if (io.cancelled?.()) return refuse("cancelled");
  if (!now.live) return refuse("gone");
  if (now.status === "blocked") return refuse("blocked");
  if (now.status === "working" && !steer) return refuse("working");
  const screen = await readScreen(io, terminal);
  const body = promptBody(screen);
  if (io.cancelled?.()) return refuse("cancelled");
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
  const submitted = io.hc(["send", terminal, ...dash(text), text]).catch(() => null);
  io.dispatched?.();
  const sent = await submitted;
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
  const check = async (next) => {
    await next.pause(900);
    if (count(await readScreen(next, terminal)) > before) return { ok: false, reason: "unknown", note: `Claude Code doesn't know /${name}. A skill added after Claude started shows once it restarts.` };
    return r;
  };
  // The optional screen check must never hold the typing lane or block Esc.
  if (!io.followUp) return check(io);
  io.followUp(check);
  return r;
}

/** Stops the running turn (the stop key, as Esc in the terminal). Never into a question. */
export async function interrupt(io, terminal, { pending = false } = {}) {
  const now = await stateOf(io, terminal);
  if (!now.live) return refuse("gone");
  if (now.status === "blocked") return refuse("blocked");
  if (now.status !== "working" && !pending) return { ok: true };
  // Some dialogs (for example Switch model?) do not report blocked. Only an actual
  // prompt can receive a pending Esc before Herdr has noticed a running turn.
  if (now.status !== "working" && !promptBody(await readScreen(io, terminal))) return refuse("blocked");
  if (io.cancelled?.()) return refuse("cancelled");
  if (now.status === "working") io.working?.();
  const args = now.status === "working" ? ["interrupt", "--json", "--timeout", "2", terminal] : ["keys", terminal, "esc"];
  const r = await io.hc(args).catch(() => null);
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

/** Shift+Tab until Claude Code's status line shows permission mode `target`, reading the screen
 *  after each press. Once round with no such mode (this session doesn't offer it): back where it
 *  was, and "nomode". */
export async function switchMode(io, terminal, target) {
  const modeOf = async () => statusLine(await readScreen(io, terminal)).mode ?? null;
  const start = await modeOf();
  if (start === target) return { ok: true };
  let was = start;
  for (let i = 0; i < 6; i++) {
    const r = await io.hc(["keys", terminal, "shift+tab"]).catch(() => null);
    if (r?.code !== 0) return refuse("failed");
    // The screen redraws a moment later: read until it shows another mode (a few tries).
    let now = was;
    for (let w = 0; w < 5 && now === was; w++) { await io.pause(200); now = await modeOf(); }
    if (now === target) return { ok: true };
    if (now === start) return refuse("nomode");
    was = now;
  }
  return refuse("nomode");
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

/** Closes the question on screen with Esc, only if it is still the question `sig`. */
export async function cancelDialog(io, terminal, sig) {
  if (!(await stateOf(io, terminal)).live) return refuse("gone");
  const screen = await readScreen(io, terminal);
  const d = parseDialog(screen) ?? rawDialog(screen);
  if (!d || d.sig !== sig || io.cancelled?.()) return refuse("changed");
  const r = await io.hc(["keys", terminal, "esc"]).catch(() => null);
  return r?.code === 0 ? { ok: true } : refuse("failed");
}

/** Declines the permission `sig` and says what to do instead: its "No" option (Esc when it has
 *  none), then the text as the next message. */
export async function declineWith(io, terminal, sig, text) {
  const d = parseDialog(await readScreen(io, terminal));
  if (!d || d.sig !== sig) return refuse("changed");
  if (io.cancelled?.()) return refuse("cancelled");
  // A plan takes the words with its "Tell Claude what to change" row: they go with the no.
  const change = cleanText(text) && d.options.find((o) => /tell Claude what to change|keep planning/i.test(o.label));
  if (change) {
    const k = await io.hc(["keys", terminal, String(change.n)]).catch(() => null);
    if (k?.code !== 0) return refuse("failed");
    await io.pause(350);
    if (io.cancelled?.()) return refuse("cancelled");
    io.typing?.();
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
