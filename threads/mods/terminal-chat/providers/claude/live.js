// Chat mode: what only Claude Code's screen tells (hc read, plain text, one row per line): its
// prompt box (a half-typed line), a question's numbered options, the line under its spinner
// ("Orbiting… (5s · ↓ 592 tokens)"), and the status lines under the prompt (model, effort,
// context, permission mode). Everything else comes from the log (parse.js). No imports.

const RULE = /^(─{10,}|▔{10,})/;   // ▔: the top edge of the plan question
const DASHED = /^\s*╌{10,}\s*$/;
const OPTION = /^\s*(?:❯\s*)?(\d+)\.\s+(.*\S)\s*$/;
const FOOTER = /esc to (cancel|interrupt|go back)|enter to (confirm|select)|tab to amend|ctrl\+x r|↑\/↓ to navigate/i;
const lines = (screen) => String(screen ?? "").replace(/\r/g, "").split("\n").map((l) => l.replace(/\s+$/, ""));
const rulesOf = (ls) => ls.flatMap((l, i) => (RULE.test(l) ? [i] : []));

/** The prompt box: its text (empty while nothing is typed), or null when it isn't on screen
 *  (a question is). Claude Code draws it between the last two rules, starting with ❯. */
export function promptBody(screen) {
  const ls = lines(screen);
  const rules = rulesOf(ls);
  if (rules.length < 2) return null;
  const rows = ls.slice(rules.at(-2) + 1, rules.at(-1));
  if (!/^❯/.test(rows[0] ?? "")) return null;
  const clean = rows.map((r, i) => (i ? r.replace(/^ {1,2}/, "") : r.replace(/^❯[  ]?/, "")));
  let text = clean.join("\n").trim();
  // An empty prompt can show a hint on startup or while a command runs with queued work.
  if (clean.length === 1 && /^(?:Try ".*"|Press up to edit queued messages)$/.test(text)) text = "";
  return { text, lines: clean };
}

/** A line set aside with Ctrl+S is waiting (Claude Code puts it back after the next send). */
export const stashHeld = (screen) => /\bdraft stashed\b|›\s*stashed\s*$/m.test(String(screen ?? ""));

/**
 * The question Claude Code asks (a permission, a plan, a choice): { title, description, detail
 * (the boxed command or text), question, options: [{ n, label, selected }], sig, tabs }, or null
 * when none with numbered options is on screen. `sig` tells two questions apart: a key is
 * pressed only while the same one is still there. `tabs`: an AskUserQuestion's header row.
 */
export function parseDialog(screen) {
  const ls = lines(screen);
  const rules = rulesOf(ls);
  if (!rules.length) return null;
  // A named session draws a rule under the question too ("─── zz test ─"): the question is then
  // between the last two rules.
  const under = rules.length > 1 && !ls.slice(rules.at(-1) + 1).some((l) => l.trim());
  const body = under ? ls.slice(rules.at(-2) + 1, rules.at(-1)) : ls.slice(rules.at(-1) + 1);
  // The prompt box has a second rule under it; a question replaces the box.
  if (/^❯/.test(body.find((l) => l.trim()) ?? "")) return null;
  const options = [];
  let question = null, title = null, tabs = null;
  const detail = [], description = [];
  let inDetail = false, seenDash = false, footer = false;
  for (let i = 0; i < body.length; i++) {
    const l = body[i];
    if (FOOTER.test(l)) { footer = true; break; }
    // The boxed text (a plan, a file) is never options, though a plan has numbered steps.
    if (!options.length && DASHED.test(l)) { inDetail = !inDetail; seenDash = true; continue; }
    if (inDetail) { if (l.trim()) detail.push(l.trim()); continue; }
    const o = OPTION.exec(l);
    if (o) { options.push({ n: Number(o[1]), label: o[2].trim(), selected: /^\s*❯/.test(l) }); continue; }
    if (options.length && /^\s{4,}\S/.test(l)) { if (!options.at(-1).more) options.at(-1).more = l.trim(); continue; }
    if (options.length) continue;
    const s = l.trim();
    if (!s) continue;
    if (!title) { title = s; if (/(^|\s)(Submit|☐|☒|✔)(\s|$)/.test(s) || /^←?\s*(☐|☒)/.test(s)) tabs = s; continue; }
    if (/[?？]$/.test(s)) { question = s; continue; }
    if (!seenDash) description.push(s);
  }
  if (!options.length) return null;
  // A wrapped label's second line is its rest (permission options), not a description:
  // join it when the option's line looks cut (Claude Code wraps long labels).
  for (const o of options) { if (o.more && /[\w,(]$/.test(o.label) && !/^[A-Z]/.test(o.more) && !/\b(shift|ctrl|alt)\+|\b(enter|esc|tab) to\b/i.test(o.more)) o.label += " " + o.more; delete o.more; }
  const text = (seenDash ? detail : description).join("\n");
  const desc = seenDash ? description.join("\n") : "";
  const sig = [title, desc, text, question, options.map((o) => `${o.n}.${o.label}`).join("|")].join("\n");
  return { title, description: desc, detail: text, question, options, sig, tabs, footer };
}

/**
 * A dialog Claude Code draws in place of its prompt box whose options aren't numbered (a picker,
 * a list): { raw: its lines as drawn, up to and with its "Enter to confirm · Esc to cancel" line,
 * sig, options: [], footer: true }, or null. The chat shows those lines as they are.
 */
export function rawDialog(screen) {
  const ls = lines(screen);
  if (promptBody(screen)) return null;
  let end = -1;
  for (let i = ls.length - 1; i >= Math.max(0, ls.length - 30); i--) if (FOOTER.test(ls[i])) { end = i; break; }
  if (end < 0) return null;
  const rules = rulesOf(ls).filter((i) => i < end);
  let start = rules.length ? rules.at(-1) + 1 : Math.max(0, end - 16);
  if (end - start > 24) start = end - 24;
  const raw = ls.slice(start, end + 1);
  while (raw.length && !raw[0].trim()) raw.shift();
  if (!raw.length) return null;
  const pad = Math.min(...raw.filter((l) => l.trim()).map((l) => /^ */.exec(l)[0].length));
  const shown = raw.map((l) => l.slice(pad));
  return { title: null, description: "", detail: "", question: null, options: [], raw: shown, sig: `raw\n${shown.join("\n")}`, tabs: null, footer: true };
}

/**
 * What the chat treats as a question on screen: one with numbered options, else one drawn as a
 * picker (rawDialog). While Herdr doesn't report the agent blocked, only one with Claude Code's
 * key line (Enter to confirm · Esc to cancel…) counts: a confirm like "Switch model?" says nothing.
 */
export function dialogOn(screen, blocked) {
  const d = parseDialog(screen) ?? rawDialog(screen);
  if (!d) return null;
  return blocked || d.footer ? d : null;
}

/** The spinner line while Claude works: { verb, seconds, tokens } ("Orbiting…", 5, "592"), or null. */
export function spinner(screen) {
  const ls = lines(screen);
  const rules = rulesOf(ls);
  const end = rules.length >= 2 ? rules.at(-2) : ls.length;
  for (let i = end - 1; i >= Math.max(0, end - 8); i--) {
    const m = /^\S\s+(\S.*?…)\s*\(([^)]*)\)/.exec(ls[i].trim());
    if (!m) continue;
    const s = /(?:(\d+)m\s*)?(\d+)s\b/.exec(m[2]);
    const tk = /([↓↑])\s*([\d.,]+k?)\s*tokens/.exec(m[2]);
    return { verb: m[1], seconds: s ? Number(s[1] ?? 0) * 60 + Number(s[2]) : null, tokens: tk ? tk[2] : null };
  }
  return null;
}

/**
 * Only background work left after the turn ended (a monitor, a shell, an agent run in the
 * background): Claude Code says "… · done 5:48 PM · 1 monitor still running" and its prompt is
 * free, while Herdr may still call it working. { count, label: "1 monitor running" }, or null
 * while it works (its spinner shows), a question is up, or nothing runs.
 */
export function background(screen) {
  if (spinner(screen) || !promptBody(screen)) return null;
  const ls = lines(screen);
  const rules = rulesOf(ls);
  const above = ls.slice(Math.max(0, rules.at(-2) - 8), rules.at(-2)).join("\n");
  const under = ls.slice(rules.at(-1) + 1).join("\n");
  const m = /(\d+)\s+([a-z]+(?: [a-z]+)?)\s+still running/i.exec(above)
    ?? /(?:^|·)\s*(\d+)\s+(monitors?|shells?|background tasks?|agents?|tasks?)\b/im.exec(under);
  return m ? { count: Number(m[1]), label: `${m[1]} ${m[2]} running` } : null;
}

/** The last lines above the prompt (what a tool prints while it runs), without tips. */
export function livePreview(screen, count = 4) {
  const ls = lines(screen);
  const rules = rulesOf(ls);
  const end = rules.length >= 2 ? rules.at(-2) : rules.length ? rules.at(-1) : ls.length;
  const out = [];
  for (let i = end - 1; i >= 0 && out.length < count; i--) {
    const s = ls[i].trim();
    if (!s || /^⎿?\s*Tip:/.test(s.replace(/^⎿\s*/, "")) || /^\(ctrl\+b /.test(s)) continue;
    if (/^❯ /.test(s)) break;
    out.unshift(s.length > 200 ? s.slice(0, 199) + "…" : s);
  }
  return out;
}

/** The status lines under the prompt: model, effort, context ("8%"), and permission mode
 *  (auto | acceptEdits | plan | bypassPermissions | default), whichever are shown. */
export function statusLine(screen) {
  const ls = lines(screen);
  const rules = rulesOf(ls);
  const under = ls.slice(rules.length ? rules.at(-1) + 1 : 0).join("\n");
  const above = rules.length >= 2 ? ls.slice(Math.max(0, rules.at(-2) - 2), rules.at(-2)).join("\n") : "";
  const m = /\b(Opus|Sonnet|Haiku|Fable)\s+(\d+(?:\.\d+)?)/.exec(under);
  const e = /│\s*\S*\s*\b(low|medium|high|xhigh|max)\b/.exec(under) ?? /[○◐●◑◒◓]\s*(low|medium|high|xhigh|max)\s*·\s*\/effort/.exec(above);
  const c = /context\b[^%\n]*?(\d+)%/.exec(under);
  let mode = null;
  if (rules.length >= 2) {
    if (/auto mode on/i.test(under)) mode = "auto";
    else if (/accept edits on/i.test(under)) mode = "acceptEdits";
    else if (/plan mode on/i.test(under)) mode = "plan";
    else if (/bypass permissions on/i.test(under)) mode = "bypassPermissions";
    else if (/manual mode on|\? for shortcuts/i.test(under) || !/mode on/i.test(under)) mode = "default";
  }
  return { model: m ? `${m[1]} ${m[2]}` : null, effort: e ? e[1] : null, context: c ? Number(c[1]) : null, mode };
}

/** What kind of question is up: "permission" (a tool), "plan" (ExitPlanMode), "ask"
 *  (AskUserQuestion), or "other" (trust, an update, anything not known). */
export function dialogKind(d, pending) {
  if (!d) return null;
  if (pending?.name === "AskUserQuestion" || d.tabs) return "ask";
  if (pending?.name === "ExitPlanMode" || /plan/i.test(d.question ?? "") && /proceed|keep planning/i.test(d.options.map((o) => o.label).join(" "))) return "plan";
  if (pending && /proceed|allow|make this edit|create|run/i.test(`${d.question ?? ""} ${d.title ?? ""}`)) return "permission";
  return "other";
}

/** A permission's options in the chat's words: Yes, always, No (the rest stay as they read). */
export function optionLabel(o) {
  const l = o.label;
  if (/^Yes$/i.test(l)) return "Allow once";
  if (/^Yes, (and )?(don't ask again|always allow)/i.test(l)) return "Always allow";
  if (/^Yes, (allow all edits|and switch to accept edits)/i.test(l)) return "Allow all edits";
  if (/^No\b/i.test(l)) return /tell Claude/i.test(l) ? "No, explain" : "Decline";
  const short = l.split(" · ")[0];
  return short.length > 60 ? short.slice(0, 59) + "…" : short;
}
