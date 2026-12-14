// Tests for the chat's rules (threads/mods/terminal-chat: text.js, menus.js, meter.js, content.js, and
// Claude Code's provider in providers/claude: parse.js, live.js, send.js, catalog.js, usage.js; no
// Herdr needed): node tests/chat.test.mjs
// Fixtures in tests/fixtures/chat: real (trimmed) Claude Code session logs, screens read with hc
// read, and an `initialize` answer, with paths and names replaced.
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  projectSlug, modelLabel, parseLines, userEntry, toolLine, toolKind, buildTimeline, textLines, hcSender,
  editDiff, groupLabel, askQuestions, askAnswers, isClaude,
} from "../threads/mods/terminal-chat/providers/claude/parse.js";
import { splitMarkdown, duration, colorLine, plainCode, shortPath, toolState, toolTime } from "../threads/mods/terminal-chat/text.js";
import { promptBody, stashHeld, parseDialog, rawDialog, dialogOn, background, livePreview, statusLine, spinner, dialogKind, optionLabel } from "../threads/mods/terminal-chat/providers/claude/live.js";
import { sendText, sendCommand, answer, interrupt, cancelDialog, stateOf, messageText, askKeys, answerAsk, declineWith, pressKey } from "../threads/mods/terminal-chat/providers/claude/send.js";
import { contentToMessage, messageToContent, imageParts, isFileToken } from "../threads/mods/terminal-chat/content.js";
import { contextWindow, contextInfo, limitOf, readSaved, relayCommand, ownCommand, isRelay, wrapSettings, unwrapSettings, members } from "../threads/mods/terminal-chat/providers/claude/usage.js";
import { level, tokens, clock, countdown } from "../threads/mods/terminal-chat/meter.js";
import { plainMd, mathCode, fontFrom, scaled, mdChunks, chunkGap } from "../threads/mods/terminal-chat/rich.js";
import { stemOf, runStart, measureOrder, centerFor, ease, frameOf, atEnd, edges, snapStep, snap } from "../threads/mods/terminal-chat/flow.js";
import { picAt, rowTop, imageSize, fitScale, stepFrom, clampPan, zoomAt, frameBox, pageTo } from "../threads/mods/terminal-chat/pics.js";
import { wantedKeys, keyContext, bindings as keyBindings } from "../threads/mods/terminal-chat/keys.js";
import { isMermaid, mmdHash, mix, mmdColors, fitDiagram, entryOf, Diagrams } from "../threads/mods/terminal-chat/mermaid.js";
import { parseCatalog, opensInTerminal, frontmatter, fallbackCatalog, withFound } from "../threads/mods/terminal-chat/providers/claude/catalog.js";
import { claimRows, takenBack, backInBox } from "../threads/mods/terminal-chat/sent.js";
import { menuItems, menuOf, fileItems, effortsOf, effortAt, stepX, stepAt, EFFORTS, modelName } from "../threads/mods/terminal-chat/menus.js";

let failed = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`}`);
}
const fixture = (name) => readFileSync(new URL(`./fixtures/chat/${name}`, import.meta.url), "utf8");

// Small helpers
check("slug", projectSlug("C:\\Users\\me\\Desktop\\Code\\herdr-threads"), "C--Users-me-Desktop-Code-herdr-threads");
check("slug keeps letters and digits only", projectSlug("/home/me/a_b.c"), "-home-me-a-b-c");
check("model label", modelLabel("claude-opus-5-5"), "Opus 5.5");
check("model label, one number", modelLabel("claude-haiku-5"), "Haiku 5");
check("hc sender", hcSender("t1y2 project-agent.2"), { address: "t1y2", name: "project-agent.2" });
check("bad lines skipped", parseLines('{"a":1}\nnot json\n{"b":\n{"c":3}').length, 2);
check("duration", [duration(4000), duration(72000), duration(60000), duration(3725000)], ["4s", "1m 12s", "1m", "1h 2m"]);
check("clock", [duration(42000, true), duration(72000, true), duration(3725000, true)], ["0:42", "1:12", "1:02:05"]);
check("short path inside", shortPath("C:\\work\\demo\\src\\a.ts", "C:\\work\\demo"), "src/a.ts");
check("short path outside", shortPath("D:/x/y/z.md", "C:\\work\\demo"), "y/z.md");
check("output lines", textLines("a\r\nb\n\n").lines, ["a", "b"]);

// What a person's line is
const u = (content, extra = {}) => userEntry({ type: "user", message: { role: "user", content }, ...extra });
check("typed prompt", u("fix the login bug"), { kind: "user", text: "fix the login bug", images: 0 });
check("hc message", u('<hc from="t3 lead">Review x.rs</hc>'), { kind: "hc", from: { address: "t3", name: "lead" }, text: "Review x.rs", raw: '<hc from="t3 lead">Review x.rs</hc>' });
check("pasted wrapper dropped", u('<pasted_content id="1a">\nhello\n</pasted_content>'), { kind: "user", text: "hello", images: 0 });
check("image counted, token dropped", u([{ type: "text", text: "[Image #2]\n\nwhat is this?" }, { type: "image", source: { type: "base64", data: "" } }]), { kind: "user", text: "what is this?", images: 1 });
check("slash command", u("<command-name>/compact</command-name>\n<command-message>compact</command-message>\n<command-args></command-args>"), { kind: "command", name: "/compact", args: "" });
check("skill with args", u("<command-message>x</command-message>\n<command-name>/find-skills</command-name>\n<command-args>list</command-args>"), { kind: "command", name: "/find-skills", args: "list" });
check("command output", u("<local-command-stdout>\u001b[2mCompacted\u001b[22m</local-command-stdout>"), { kind: "output", text: "Compacted" });
check("a system line too", userEntry({ type: "system", subtype: "local_command", content: "<command-name>/context</command-name>\n<command-args></command-args>" }), { kind: "command", name: "/context", args: "" });
check("interrupted", u([{ type: "text", text: "[Request interrupted by user for tool use]" }]), { kind: "interrupted" });
check("skill text skipped", u("Base directory for this skill: x", { isMeta: true }), null);
check("picture paths", u([{ type: "text", text: "[Image: source: C:\\a\\pic.png]" }], { isMeta: true }), { kind: "images", paths: ["C:\\a\\pic.png"] });
check("a command's report", u("## Context Usage\n\n| a | b |", { isMeta: true }), { kind: "meta", text: "## Context Usage\n\n| a | b |" });
check("caveat skipped", u("<local-command-caveat>The command below…</local-command-caveat>", { isMeta: true }), null);
check("task notification skipped", u("<task-notification>\n<task-id>a1</task-id>"), null);
check("tool results are not prompts", u([{ type: "tool_result", tool_use_id: "x", content: "ok" }]), null);
check("compact summary", u("This session is being continued…", { isCompactSummary: true, isVisibleInTranscriptOnly: true }), { kind: "compacted" });
check("shell escape", u("<bash-input>git status</bash-input>"), { kind: "bash", command: "git status" });
check("shell output", u("<bash-stdout>hi</bash-stdout><bash-stderr></bash-stderr>"), { kind: "bash-out", text: "hi", error: false });

// Tool lines
const cwd = "C:\\work\\demo";
check("bash with a description", toolLine("Bash", { command: "npm test", description: "Run tests" }), { verb: "Ran", target: "Run tests" });
check("bash without one", toolLine("Bash", { command: "npm test\nnext" }), { verb: "Ran", target: "npm test", mono: true });
check("read inside the folder", toolLine("Read", { file_path: "C:\\work\\demo\\src\\a.ts" }, cwd), { verb: "Read", target: "src/a.ts" });
check("read with lines", toolLine("Read", { file_path: "C:\\work\\demo\\a.ts", offset: 10, limit: 20 }, cwd).target, "a.ts · lines 10–29");
check("edit", toolLine("Edit", { file_path: "C:/work/demo/a.ts" }, cwd), { verb: "Edited", target: "a.ts" });
check("mcp tool", toolLine("mcp__claude-in-chrome__navigate", { url: "x" }), { verb: "claude in chrome", target: "navigate" });
check("grep", toolLine("Grep", { pattern: "verifySession" }), { verb: "Searched for", target: '"verifySession"' });
check("web fetch", toolLine("WebFetch", { url: "https://example.com/a/b" }), { verb: "Fetched", target: "example.com" });
check("todos", toolLine("TodoWrite", { todos: [{ status: "completed" }, { status: "pending" }] }).target, "1/2 done");
check("kinds", ["Read", "Edit", "Bash", "Grep", "WebSearch", "Agent", "TodoWrite", "AskUserQuestion", "mcp__x__y", "Zap"].map(toolKind),
  ["read", "edit", "command", "search", "web", "agent", "todo", "ask", "mcp", "other"]);
check("edit diff", editDiff("Edit", { old_string: "a\nb", new_string: "a\nB\nc" }), { lines: ["-a", "-b", "+a", "+B", "+c"], total: 5, add: 3, del: 2 });
check("diff from the patch", editDiff("Edit", {}, { structuredPatch: [{ lines: [" x", "-y", "+z"] }] }), { lines: [" x", "-y", "+z"], total: 3, add: 1, del: 1 });
check("write diff", editDiff("Write", { content: "a\nb\n" }).add, 2);
check("group label", groupLabel([{ kind: "read" }, { kind: "read" }, { kind: "command" }]), "Read 2 files, ran 1 command");

// Markdown and code
check("code blocks split", splitMarkdown("Done:\n\n```ts\nconst a = 1;\n```\nThat's it."), [{ md: "Done:" }, { code: "const a = 1;", lang: "ts" }, { md: "That's it." }]);
check("unclosed fence", splitMarkdown("x\n```\nopen"), [{ md: "x" }, { code: "open", lang: "", open: true }]);
check("colour a line", colorLine('const x = read("a"); // why', "js").map((r) => [r.text, r.kind]),
  [["const", "keyword"], [" x = ", null], ["read", "function"], ["(", null], ['"a"', "string"], ["); ", null], ["// why", "comment"]]);
check("hash comment in python", colorLine("x = 1  # note", "py").at(-1), { text: "# note", kind: "comment" });
check("numbers", colorLine("return 42", "rs").map((r) => r.kind), ["keyword", null, "number"]);

// The v1 fixture: hc messages, a turn with one tool, a permission still open
const v1 = buildTimeline(parseLines(fixture("session.jsonl")), { cwd });
check("v1 rows", v1.rows.map((r) => r.kind), ["hc", "turn", "reply", "hc", "turn", "reply"]);
check("hc from", v1.rows[0].from, { address: "t9", name: "lead" });
check("turn tool", v1.rows[1].items.map((i) => [i.kind, i.tool?.name, i.tool?.status]), [["tool", "Bash", "ok"]]);
check("tool output", v1.rows[1].items[0].tool.output.lines, ["hi"]);
check("model", modelLabel(v1.model), "Haiku 5.5");
check("title", v1.title, "Shell echo command");
check("mode", v1.mode, "default");

// The v2 fixture: shell, pictures, a file read, local commands, questions, a skill
const v2 = buildTimeline(parseLines(fixture("session-v2.jsonl")), { cwd });
check("v2 rows", v2.rows.map((r) => r.kind), ["user", "reply", "bash", "reply", "user", "reply", "user", "reply", "user", "turn", "reply",
  "command", "command", "user", "turn", "reply", "user", "turn", "reply", "user", "reply", "command", "command", "reply"]);
const rowsOf = (k) => v2.rows.filter((r) => r.kind === k);
check("shell row", [rowsOf("bash")[0].command, rowsOf("bash")[0].output.lines], ["echo hi-from-bash", ["hi-from-bash"]]);
check("picture paths kept", v2.rows[4].images, ["C:\\work\\demo\\pic.png"]);
check("two pictures", v2.rows[8].images.length, 2);
check("text after the picture", v2.rows[6].text, "Reply with one word only: ok");
check("local commands", rowsOf("command").map((c) => [c.name, c.args, c.skill, c.output?.text ? "text" : c.output?.md ? "md" : null]),
  [["/effort", "low", false, "text"], ["/model", "haiku", false, "text"], ["/context", "", false, "md"], ["/find-skills", "list nothing, just reply ok", true, null]]);
check("command output text", rowsOf("command")[0].output.text.startsWith("Set effort level to low"), true);
check("/context table", rowsOf("command")[2].output.md.startsWith("## Context Usage"), true);
check("fold time from turn_duration", v2.rows[9].ms > 0, true);
const ask = v2.rows[14].items[0].tool;
check("question tool", [ask.kind, ask.verb, ask.target], ["ask", "Asked", "Pick a color"]);
check("questions", askQuestions(ask).map((q) => [q.header, q.multiSelect, q.options.length]), [["Color", false, 3], ["Fruits", true, 3]]);
check("answers", askAnswers(ask), { "Pick a color": "Green", "Pick fruits": "Apple, Plum" });
check("own words answer", askAnswers(v2.rows[17].items[0].tool), { "Pick a pet": "A small turtle" });
check("prompts for ↑", v2.history.slice(0, 3), ["Reply with the single word: ready", "!echo hi-from-bash", "Reply with one word only: ok"]);
check("context used", v2.usage > 1000, true);
check("v2 model", modelLabel(v2.model), "Haiku 5.5");

// Turns: what folds, what stays out, what runs, what waits
const A = (content, at, uuid) => ({ type: "assistant", uuid, timestamp: at, message: { model: "claude-opus-5-5", content } });
const R = (id, at, err = false, content = "out") => ({ type: "user", timestamp: at, message: { content: [{ type: "tool_result", tool_use_id: id, content, is_error: err }] } });
const turn = [
  { type: "user", uuid: "u1", timestamp: "2026-12-11T00:00:00Z", message: { content: "do it" } },
  A([{ type: "text", text: "Looking." }], "2026-12-11T00:00:01Z", "a1"),
  A([{ type: "tool_use", id: "t1", name: "Read", input: { file_path: "a.ts" } }], "2026-12-11T00:00:02Z", "a2"),
  R("t1", "2026-12-11T00:00:03Z"),
  A([{ type: "tool_use", id: "t2", name: "Grep", input: { pattern: "x" } }], "2026-12-11T00:00:03Z", "a2b"),
  R("t2", "2026-12-11T00:00:04Z"),
  A([{ type: "tool_use", id: "t3", name: "Bash", input: { command: "npm test" } }], "2026-12-11T00:00:04Z", "a3"),
  R("t3", "2026-12-11T00:00:50Z", true),
  A([{ type: "text", text: "Tests fail." }], "2026-12-11T00:00:51Z", "a4"),
];
const t1 = buildTimeline(turn);
check("text stays outside, tools fold", t1.rows.map((r) => r.kind), ["user", "reply", "turn", "reply"]);
check("text before the tools", [t1.rows[1].text, t1.rows[1].mid, t1.rows[3].mid], ["Looking.", true, false]);
check("fold items", t1.rows[2].items.map((i) => [i.kind, i.label ?? i.tool?.name]), [["group", "Read 1 file, searched 1 time"], ["tool", "Bash"]]);
check("fold time", [t1.rows[2].ms, t1.rows[2].sub], [51000, false]);
check("failed tool", t1.rows[2].items[1].tool.status, "error");
check("final answer outside", t1.rows[3].text, "Tests fail.");
const between = buildTimeline([...turn, A([{ type: "tool_use", id: "t4", name: "Edit", input: { file_path: "m.md", old_string: "a", new_string: "b" } }], "2026-12-11T00:00:52Z", "a5"), R("t4", "2026-12-11T00:00:53Z"), A([{ type: "text", text: "Noted." }], "2026-12-11T00:00:54Z", "a6")]);
check("a long answer, a tool, a short line: the answer stays out", between.rows.map((r) => r.kind + (r.sub ? "+" : "")), ["user", "reply", "turn", "reply", "turn+", "reply"]);
check("a later fold says what it did", [between.rows[3].text, between.rows[4].label, between.rows[5].text], ["Tests fail.", "Edited 1 file", "Noted."]);
const running = buildTimeline(turn.slice(0, 7), { live: true });
check("running turn", [running.rows.at(-1).kind, running.rows.at(-1).running], ["turn", true]);
check("running: last step alone", running.rows.at(-1).items.map((i) => i.kind), ["group", "tool"]);
check("pending tool", running.pending?.id, "t3");
check("nothing pending once answered", buildTimeline(turn, { live: true }).pending, null);
check("live: the turn runs on after its text", buildTimeline(turn, { live: true }).rows.map((r) => r.kind + (r.running ? "*" : "")), ["user", "reply", "turn", "reply", "turn*"]);
check("sidechain ignored", buildTimeline([...turn, { ...A([{ type: "text", text: "sub" }], null, "s1"), isSidechain: true }]).rows.length, 4);
const steered = buildTimeline([...turn.slice(0, 4), { type: "attachment", uuid: "q1", timestamp: "2026-12-11T00:00:03Z", attachment: { type: "queued_command", prompt: "also say kiwi", commandMode: "prompt" } }, ...turn.slice(4)]);
check("steer shows where it landed", steered.rows.map((r) => r.kind), ["user", "reply", "turn", "user", "turn", "reply"]);
check("steer text", [steered.rows[3].text, steered.history.at(-1)], ["also say kiwi", "also say kiwi"]);
check("other attachments ignored", buildTimeline([...turn.slice(0, 4), { type: "attachment", attachment: { type: "queued_command", prompt: "x", commandMode: "task-notification" } }, ...turn.slice(4)]).rows.length, 4);
const stopped = buildTimeline([...turn.slice(0, 7), R("t3", "2026-12-11T00:00:09Z", true, "[Request interrupted by user for tool use]"), { type: "user", timestamp: "2026-12-11T00:00:09Z", message: { content: [{ type: "text", text: "[Request interrupted by user for tool use]" }] } }]);
check("stopped turn", [stopped.rows[2].interrupted, stopped.rows[2].items.at(-1).tool.status, stopped.rows[2].items.at(-1).tool.declined], [true, "denied", false]);
const declined = buildTimeline([...turn.slice(0, 7), R("t3", "2026-12-11T00:00:09Z", true, "The user doesn't want to proceed with this tool use. The tool use was rejected."), { type: "user", timestamp: "2026-12-11T00:00:09Z", message: { content: [{ type: "text", text: "[Request interrupted by user for tool use]" }] } }]);
check("declined at the question", [declined.rows[2].interrupted, declined.rows[2].items.at(-1).tool.declined], [true, true]);
const plain = buildTimeline([turn[0], A([{ type: "thinking", thinking: "" }], "2026-12-11T00:00:01Z", "k"), A([{ type: "text", text: "Hi." }], "2026-12-11T00:00:02Z", "a")]);
check("thinking only: no fold", plain.rows.map((r) => r.kind), ["user", "reply"]);

// Screens
const idle = fixture("screen-idle.txt"), perm = fixture("screen-permission.txt"), working = fixture("screen-working.txt");
const askScreen = fixture("screen-ask.txt"), thinking = fixture("screen-thinking.txt");
check("empty prompt", promptBody(idle)?.text, "");
check("typed prompt", promptBody("x\n" + "─".repeat(40) + "\n❯ half typed\n  second row\n" + "─".repeat(40) + "\n status")?.text, "half typed\nsecond row");
check("hint is not typed text", promptBody("─".repeat(40) + '\n❯ Try "how does <filepath> work?"\n' + "─".repeat(40))?.text, "");
check("no prompt under a question", promptBody(perm), null);
check("stash held", stashHeld("You've used 94% … · draft stashed\n"), true);
check("no stash", stashHeld(idle), false);
const d = parseDialog(perm);
check("question title", d?.title, "Bash command");
check("question detail", [d?.description, d?.detail], ["Create directory newdir", "mkdir newdir"]);
check("question", d?.question, "Do you want to proceed?");
check("options", d?.options.map((o) => [o.n, o.selected]), [[1, true], [2, false], [3, false], [4, false]]);
check("wrapped option joined", d?.options[1].label, "Yes, and always allow access to C:\\work\\demo from this project");
check("option words", d?.options.map(optionLabel), ["Allow once", "Always allow", "Yes, and switch to auto mode", "Decline"]);
const underName = parseDialog(fixture("screen-write-named.txt"));
check("question under a named session's rule", [underName?.title, underName?.detail, underName?.question, underName?.options.length], ["Create file", "1 one", "Do you want to create perm-test.txt?", 3]);
check("named: option words", underName?.options.map(optionLabel), ["Allow once", "Allow all edits", "Decline"]);
const planQ = parseDialog(fixture("screen-plan-named.txt"));
check("plan question", [planQ?.title, planQ?.question, planQ?.options.map((o) => `${o.n}.${o.label}`)], ["Ready to code?", "Would you like to proceed?", ["1.Yes, and use auto mode", "2.Yes, manually approve edits", "3.Tell Claude what to change"]]);
check("plan steps stay in the plan", planQ?.detail.includes("1. Use the Write tool"), true);
check("plan kind", dialogKind(planQ, { name: "ExitPlanMode" }), "plan");
check("named: no prompt box", promptBody(fixture("screen-write-named.txt")), null);
check("no question on an idle screen", parseDialog(idle), null);
check("no question while working", parseDialog(working), null);
const q = parseDialog(askScreen);
check("ask screen", [q?.tabs != null, q?.options.map((o) => o.label)], [true, ["Red", "Green", "Blue", "Type something else"]]);
check("kinds of question", [dialogKind(d, { name: "Bash" }), dialogKind(q, { name: "AskUserQuestion" }), dialogKind(q, null), dialogKind(d, null)], ["permission", "ask", "ask", "other"]);
check("preview", livePreview(working).at(-1), "✽ Undulating… (4m 32s · ↓ 21.4k tokens)");
check("spinner", spinner(thinking), { verb: "Orbiting…", seconds: 5, tokens: "592" });
check("spinner, minutes", spinner(working), { verb: "Undulating…", seconds: 272, tokens: "21.4k" });
check("no spinner when idle", spinner(idle), null);
check("status line", statusLine(working), { model: "Opus 5.5", effort: "medium", context: 26, mode: "auto" });
check("status line, manual mode", statusLine(idle).mode, "default");

// A question Herdr doesn't call blocked ("Switch model?"): seen by its key line.
const switchModel = fixture("screen-switch-model.txt");
const sm = dialogOn(switchModel, false);
check("switch model: seen while not blocked", [sm?.title, sm?.options.map((o) => `${o.n}.${o.label}`), sm?.options.map((o) => o.selected), sm?.footer], ["Switch model?", ["1.Yes, switch to Sonnet 5.5", "2.No, go back"], [true, false], true]);
check("switch model: its own kind", dialogKind(sm, null), "other");
check("no question on an idle or working screen, blocked or not", [dialogOn(idle, false), dialogOn(working, false), dialogOn(idle, true)], [null, null, null]);
check("a question without its key line counts only while blocked", [dialogOn(perm.replace(/^.*(Esc to cancel|esc to cancel).*$/gim, ""), false), dialogOn(perm.replace(/^.*(Esc to cancel|esc to cancel).*$/gim, ""), true)?.title], [null, "Bash command"]);
const picker = ["old output", "─".repeat(40), "  Resume a conversation", "", "  ❯ fix the build      2m ago", "    write tests        1h ago", "", "  Enter to select · Esc to cancel"].join("\n");
const raw = rawDialog(picker);
check("picker: its lines as drawn", raw?.raw, ["Resume a conversation", "", "❯ fix the build      2m ago", "  write tests        1h ago", "", "Enter to select · Esc to cancel"]);
check("picker: shown raw while not blocked", [dialogOn(picker, false)?.options.length, dialogOn(picker, false)?.raw?.length], [0, 6]);
check("no picker under the prompt box", rawDialog(idle), null);

// Background work left after the turn (a monitor): Herdr may still say working.
const doneBg = idle.replace("────", "✻ Crunched for 13s · done 5:48 PM · 1 monitor still running\n\n────");
check("background: the done line says what runs", background(doneBg), { count: 1, label: "1 monitor running" });
check("background: the status line's count", background(idle.replace("⏸ manual mode on", "⏸ manual mode on · 2 shells · ↓ to manage")), { count: 2, label: "2 shells running" });
check("background: none while working or idle", [background(working), background(idle), background(perm)], [null, null, null]);
check("background: a spinner means it works", background(doneBg.replace("✻ Crunched", "✻ Orbiting… (5s · esc to interrupt)\n✻ Crunched")), null);

// Sending, with a fake terminal
function fake({ status = "idle", screens = [idle], sendCode = 0 } = {}) {
  const calls = [];
  let shown = 0;
  return {
    calls,
    io: {
      pause: async () => {},
      hc: async (args) => {
        calls.push(args.join(" "));
        if (args[0] === "get") return { code: 0, stdout: JSON.stringify({ state: "live", status: { state: status, app: "claude-code" }, foreground: { name: "claude.EXE" } }) };
        if (args[0] === "read") return { code: 0, stdout: screens[Math.min(shown++, screens.length - 1)] };
        if (args[0] === "send") return { code: sendCode, stdout: "", stderr: sendCode ? '{"error":{"kind":"blocked"}}' : "" };
        return { code: 0, stdout: "", stderr: "" };
      },
    },
  };
}
const typed = (s) => "─".repeat(40) + `\n❯ ${s}\n` + "─".repeat(40) + "\n status";
const keysAndSends = (f) => f.calls.filter((c) => c.startsWith("keys") || c.startsWith("send"));
{
  const f = fake({ status: "working", screens: [doneBg] });
  check("working with only background left: free", (await stateOf(f.io, "t5")).status, "idle");
  check("…and a message goes straight in", (await sendText(f.io, "t5", "hello")).ok, true);
  const g = fake({ status: "working", screens: [working] });
  check("working for real: queued", (await sendText(g.io, "t5", "hello")).reason, "working");
}
{
  const f = fake({ screens: [switchModel] });
  check("cancel: Esc while it's the same question", [(await cancelDialog(f.io, "t5", sm.sig)).ok, keysAndSends(f)], [true, ["keys t5 esc"]]);
  const g = fake({ screens: [idle] });
  check("cancel: nothing once it's gone", [(await cancelDialog(g.io, "t5", sm.sig)).reason, keysAndSends(g)], ["changed", []]);
}
{
  const f = fake();
  f.io.cancelled = () => true;
  check("Esc before it's typed: not sent", [(await sendText(f.io, "t5", "hello")).reason, keysAndSends(f)], ["cancelled", []]);
}
{
  const f = fake();
  check("plain send", await sendText(f.io, "t5", "hello"), { ok: true, aside: false });
  check("plain send calls", keysAndSends(f), ["send t5 hello"]);
}
{
  const f = fake();
  await sendText(f.io, "t5", "what is this?", { images: ["C:\\a\\pic.png", "C:\\a\\b.png"] });
  check("pictures first, a line each", keysAndSends(f), ["send t5 C:\\a\\pic.png\nC:\\a\\b.png\nwhat is this?"]);
}
{
  const unknown = typed("") + "\n∷ Unknown command: /say-hello";
  const f = fake({ screens: [typed(""), typed(""), unknown] });
  check("unknown command said on screen", (await sendCommand(f.io, "t5", "/say-hello World")).reason, "unknown");
  const g = fake({ screens: [unknown, unknown, unknown + "\n❯ /say-hello-two"] });
  check("an old unknown line doesn't count", await sendCommand(g.io, "t5", "/say-hello"), { ok: true, aside: false });
  const h = fake({ screens: [typed(""), typed(""), typed("") + "\n∷ Unknown command: /say-hello-two"] });
  check("another command's line doesn't count", (await sendCommand(h.io, "t5", "/say-hello")).ok, true);
}
{
  const f = fake({ screens: [typed(""), typed(""), typed("") + "\n∷ Unknown command: /missing"] });
  let watch;
  f.io.followUp = (checkLater) => { watch = checkLater; };
  check("a slash command frees the lane before the unknown command check", (await sendCommand(f.io, "t5", "/missing")).ok, true);
  check("the detached slash command check still reports unknown", (await watch?.(f.io))?.reason, "unknown");
  const g = fake();
  g.io.cancelled = () => true;
  check("a cancelled command types nothing", [(await sendCommand(g.io, "t5", "/compact")).reason, keysAndSends(g)], ["cancelled", []]);
  check("compact: the queued-message hint leaves the input empty", promptBody(typed("Press up to edit queued messages"))?.text, "");
}
check("message text", messageText("  hi\r\n there ", []), "hi\n there");
{
  const f = fake({ screens: [typed("half"), typed("")] });
  check("half-typed line set aside", await sendText(f.io, "t5", "hello"), { ok: true, aside: true });
  check("ctrl+s before send", keysAndSends(f), ["keys t5 ctrl+s", "send t5 hello"]);
}
{
  const f = fake({ screens: [typed("half") + "\n draft stashed"] });
  check("a second line can't be set aside", (await sendText(f.io, "t5", "hello")).reason, "draft");
  check("nothing pressed", keysAndSends(f), []);
}
{
  const f = fake({ screens: [typed("half"), typed("")], sendCode: 1 });
  await sendText(f.io, "t5", "hello");
  check("failed send brings the line back", f.calls.filter((c) => c.startsWith("keys")), ["keys t5 ctrl+s", "keys t5 ctrl+s"]);
}
{
  const f = fake({ status: "blocked" });
  check("blocked: refused", (await sendText(f.io, "t5", "hello")).reason, "blocked");
  check("blocked: nothing sent", keysAndSends(f).length, 0);
}
{
  const f = fake({ screens: [typed("run the tests"), typed("run the tests")] });
  check("a suggestion is typed over", await sendText(f.io, "t5", "hello"), { ok: true, aside: false });
}
{
  const f = fake({ screens: [typed("half"), typed("half x")] });
  check("a line that changed is left alone", (await sendText(f.io, "t5", "hello")).reason, "draft");
}
check("working: queue instead", (await sendText(fake({ status: "working" }).io, "t5", "x")).reason, "working");
{
  const f = fake({ status: "working" });
  check("working: steer goes in", await sendText(f.io, "t5", "also check b.ts", { steer: true }), { ok: true, aside: false });
}
check("empty: refused", (await sendText(fake().io, "t5", "  \n ")).reason, "empty");
{
  const f = fake(); await sendText(f.io, "t5", "-v");
  check("dash-led message", f.calls.find((c) => c.startsWith("send")), "send t5 -- -v");
}
{
  const f = fake({ status: "blocked", screens: [perm] });
  check("answer the same question", await answer(f.io, "t5", d.sig, 1), { ok: true });
  check("answer presses the number", f.calls.at(-1), "keys t5 1");
}
{
  const other = perm.replaceAll("mkdir newdir", "rm -rf build");
  const f = fake({ status: "blocked", screens: [other] });
  check("a changed question is not answered", (await answer(f.io, "t5", d.sig, 1)).reason, "changed");
  check("no key pressed", f.calls.some((c) => c.startsWith("keys")), false);
}
{
  const f = fake({ status: "blocked", screens: [perm] });
  await declineWith(f.io, "t5", d.sig, "");
  check("decline presses No", keysAndSends(f), ["keys t5 4"]);
}
{
  const plan = fixture("screen-plan-named.txt");
  const f = fake({ status: "blocked", screens: [plan] });
  check("plan feedback", await declineWith(f.io, "t5", parseDialog(plan).sig, "Also print the file"), { ok: true });
  check("plan feedback goes with its row", keysAndSends(f), ["keys t5 3", "send --force t5 Also print the file"]);
}
{
  const f = fake({ status: "blocked" });
  check("no stop key into a question", (await interrupt(f.io, "t5")).reason, "blocked");
  check("no mode key into a question", (await pressKey(f.io, "t5", "shift+tab")).reason, "blocked");
}
{
  const f = fake({ status: "working" });
  await interrupt(f.io, "t5");
  check("stop", f.calls.at(-1), "interrupt --json --timeout 2 t5");
}

// Answering questions (the keys found to work with this Claude Code, after Orca)
const qs = askQuestions(ask);
check("one choice, several choices", askKeys(qs, [{ picks: [1] }, { picks: [0, 2] }]), [{ key: "2" }, { key: "1" }, { key: "3" }, { key: "right" }, { key: "enter" }]);
const pet = [{ question: "Pick a pet", header: "Pet", multiSelect: false, options: [{ label: "Cat" }, { label: "Dog" }] }];
check("own words", askKeys(pet, [{ other: "A small turtle" }]), [{ key: "3" }, { text: "A small turtle" }]);
check("one choice alone needs no Enter", askKeys(pet, [{ picks: [0] }]), [{ key: "1" }]);
check("a question skipped", askKeys(qs, [{}, { picks: [1] }]), [{ key: "right" }, { key: "2" }, { key: "right" }, { key: "enter" }]);
{
  const f = fake({ status: "blocked", screens: [askScreen] });
  await answerAsk(f.io, "t5", q.sig, pet, [{ other: "A turtle" }]);
  check("own words typed with send --force", keysAndSends(f), ["keys t5 3", "send --force t5 A turtle"]);
}

// The / menu
const cat = parseCatalog(JSON.parse(fixture("initialize.json")));
const named = (n) => cat.commands.find((c) => c.name === n);
check("catalog drops removed and internal", ["__remote-workflow", "extra-usage", "agents"].map((n) => Boolean(named(n))), [false, false, false]);
check("built-in", [named("compact").source, named("compact").skill, named("compact").hint], ["Built-in", false, "<optional custom summarization instructions>"]);
check("personal skill", [named("find-skills").source, named("find-skills").skill, named("find-skills").description.endsWith("(user)")], ["Personal", true, false]);
check("plugin skill", [named("mattpocock-skills:tdd").source, named("mattpocock-skills:tdd").description.startsWith("(")], ["mattpocock-skills", false]);
check("terminal-only added", [named("resume")?.terminal, named("rewind")?.terminal], [true, true]);
check("models", cat.models.map((m) => m.value).slice(0, 2), ["default", "opus"]);
check("opens in the terminal", [opensInTerminal("/resume"), opensInTerminal("model"), opensInTerminal("model", "sonnet"), opensInTerminal("compact")], [true, true, false, false]);
check("menu: prefix first", menuItems(cat, "co").map((c) => c.name).slice(0, 4), ["compact", "config", "context", "copy"]);
check("bundled skills are skills, with the terminal's short line", [named("code-review").skill, named("code-review").source, named("compact").skill], [true, "Built-in", false]);
check("interactive-only built-ins added", [named("copy")?.source, named("copy")?.terminal, named("branch")?.skill, named("skills")?.terminal, opensInTerminal("tui"), opensInTerminal("tui", "classic")], ["Built-in", false, false, true, true, false]);
{
  const mcp = parseCatalog({ commands: [{ name: "gitnexus:detect_impact (MCP)", description: "Analyze the impact", argumentHint: "" }, { name: "claude-in-chrome", description: "Automates your Chrome browser…", builtin: true, menuDescription: "Let Claude browse and interact with pages in your Chrome" }] });
  const n2 = (n) => mcp.commands.find((c) => c.name === n);
  check("an MCP prompt: its name as typed, source MCP, not a skill", [n2("gitnexus:detect_impact")?.source, n2("gitnexus:detect_impact")?.skill], ["MCP", false]);
  check("claude-in-chrome: a skill with its menu line", [n2("claude-in-chrome")?.skill, n2("claude-in-chrome")?.description], [true, "Let Claude browse and interact with pages in your Chrome"]);
  check("mid-sentence: skills only", menuItems(mcp, "", 50, { inline: true }).map((c) => c.name), ["claude-in-chrome"]);
}
check("menu: alias", menuItems(cat, "tdd")[0].name, "mattpocock-skills:tdd");
check("menu: name matches before description matches", menuItems(cat, "con").findIndex((c) => c.loose) > menuItems(cat, "con").findLastIndex((c) => !c.loose), true);
check("menu: description matches marked", menuItems(cat, "con").some((c) => c.loose && !c.name.includes("con")), true);
check("found: new skill added", withFound(cat, [{ name: "say-hello", description: "Greets", hint: "<name>", source: "Project", skill: true }, { name: "compact", source: "Project" }]).commands.filter((c) => c.name === "say-hello" || c.name === "compact").map((c) => `${c.name}:${c.source}`), ["compact:Built-in", "say-hello:Project"]);
check("found: nothing new keeps the catalog", withFound(cat, []) === cat, true);
check("menu: commands before skills", menuItems(cat, "", 500).findIndex((c) => c.skill) > menuItems(cat, "", 500).findIndex((c) => !c.skill), true);
check("menu of text", [menuOf("/mo"), menuOf("/model x"), menuOf("look at @src/a"), menuOf("hi")], [{ kind: "slash", query: "mo" }, null, { kind: "at", query: "src/a", start: 8 }, null]);
check("mid-sentence /: after a space or line break", [menuOf("use /her"), menuOf("line\n/sk"), menuOf("use /")], [{ kind: "slash", query: "her", start: 4, inline: true }, { kind: "slash", query: "sk", start: 5, inline: true }, { kind: "slash", query: "", start: 4, inline: true }]);
check("no / menu inside a word", [menuOf("see https://ex"), menuOf("at C:/Us"), menuOf("a/b"), menuOf("use /usr/lo")], [null, null, null, null]);
check("files", fileItems(["src/app.ts", "lib/x/app.test.ts", "README.md", "docs/apple.md"], "app"), ["src/app.ts", "docs/apple.md", "lib/x/app.test.ts"]);
check("frontmatter", frontmatter("---\nname: tidy\ndescription: \"Tidy up\"\n---\nbody"), { name: "tidy", description: "Tidy up" });
check("fallback catalog", fallbackCatalog([{ name: "tidy", description: "Tidy up", source: "Project" }]).commands.find((c) => c.name === "tidy").source, "Project");


// What became of a message sent from here: record positions, not words or clocks.
{
  const user = (uuid, content) => ({ type: "user", uuid, message: { content } });
  const recs = [
    { ...user("u0", "old"), timestamp: "2099-06-20T12:01:03Z" },
    user("x", '<hc from="t3 lead">Review x.rs</hc>'),
    user("c1", "<command-name>/anthropic-skills:chrome-browser</command-name>"),
    { ...user("skill", "Base directory for this skill: C:/demo"), isMeta: true },
    { type: "attachment", uuid: "u2", attachment: { type: "queued_command", commandMode: "prompt", prompt: "[Pasted text #1 +40 lines]" } },
    user("b3", "<bash-input>echo ok</bash-input>"),
  ];
  const { rows } = buildTimeline(recs);
  const b1 = { id: 1, text: "/chrome-browser", position: 1 }, b2 = { id: 2, text: "a long paste…", position: 3, steer: true };
  const got = claimRows(rows, [b1, b2, { id: 3, position: 4 }], new Set());
  check("sent: rows take bubbles by position and order, ignoring hc and timestamps", got.map((x) => [x.row.key, x.row.recordIndex, x.bubble.id]), [["c:c1", 2, 1], ["u:u2", 4, 2], ["b:b3", 5, 3]]);
  check("sent: a row already given cannot take another", claimRows(rows, [b2], new Set(["u:u2", "b:b3"])).length, 0);
  check("sent: typing in the terminal with nothing waiting", claimRows(rows, [], new Set()).length, 0);
  check("sent: a bubble not yet typed cannot take a row", claimRows(rows, [{ id: 4 }], new Set()).length, 0);
  check("sent: older history loaded above the cursor", claimRows(rows, [{ position: 2 }], new Set(), 2)[0]?.row.key, "u:u2");
  check("sent: two sent quickly, two rows, in order", claimRows(rows, [b1, { ...b2, position: 1 }], new Set()).map((x) => x.row.key), ["c:c1", "u:u2"]);
  const skill = recs.slice(0, 4);
  const boundary = { type: "system", subtype: "compact_boundary", uuid: "cut" };
  const summary = { ...user("summary", "Earlier work"), isCompactSummary: true };
  const local = user("cmd", "<command-name>/compact</command-name>");
  const compact = buildTimeline([boundary, summary, user("hidden", "<local-command-caveat>local</local-command-caveat>"), local]);
  check("one boundary and summary give one divider before the late command", compact.rows.map((x) => x.kind), ["divider", "command"]);
  check("an isolated summary still marks a compaction", buildTimeline([summary]).rows.map((x) => x.kind), ["divider"]);
  check("late compact receipt keeps its physical position", compact.rows.at(-1).recordIndex, 3);
  const answer = (type) => buildTimeline([...skill, type]).lastResponse;
  check("a skill expanding isn't a reply", buildTimeline(skill).lastResponse, -1);
  check("all forms of reply rule out a take-back", [
    answer({ type: "assistant", message: { content: [{ type: "text", text: "OK" }] } }),
    answer(user("i", "[Request interrupted by user]")), answer(user("out", "<local-command-stdout>Done.</local-command-stdout>")),
    answer(user("bo", "<bash-stdout>ok</bash-stdout>")), answer({ type: "system", subtype: "compact_boundary" }),
  ], [4, 4, 4, 4, 4]);
  const sent = { ...b1, submitted: true, sawWork: true };
  const tb = (overrides = {}) => takenBack({ prompt: "/anthropic-skills:chrome-browser", working: false, candidate: sent, lastResponse: -1, ...overrides });
  check("taken back: expanded skill text and no reply", tb(), true);
  check("taken back: not while working, nor with an empty prompt, nor before seeing work", [tb({ working: true }), tb({ prompt: "" }), tb({ candidate: b1 })], [false, false, false]);
  check("taken back: a recovered terminal draft isn't one", tb({ candidate: { ...sent, aside: true } }), false);
  check("taken back: a reported interruption or grey suggestion after a reply is ignored", [tb({ lastResponse: 4 }), tb({ prompt: "Tell me more", lastResponse: 4 })], [false, false]);
  check("taken back: a previous turn's output before a logged steer is unrelated", tb({ candidate: { ...sent, steer: true, recordIndex: 5 }, lastResponse: 4 }), true);
  check("back in the box: above what was typed since", [backInBox("/chrome-browser", ""), backInBox("hello", "new words")], ["/chrome-browser", "hello\nnew words"]);
}
// A long log: how long the timeline takes (4 MB of turns)
{
  const many = [];
  for (let i = 0; many.length < 12000; i++) {
    const at = new Date(Date.UTC(2026, 11, 11, 0, 0, i)).toISOString();
    many.push({ type: "user", uuid: `u${i}`, timestamp: at, message: { content: `question ${i} `.repeat(20) } });
    many.push(A([{ type: "tool_use", id: `x${i}`, name: "Read", input: { file_path: `C:/work/demo/f${i}.ts` } }], at, `a${i}`));
    many.push(R(`x${i}`, at, false, "line\n".repeat(60)));
    many.push(A([{ type: "text", text: `Answer ${i}. `.repeat(40) }], at, `b${i}`));
  }
  const text = many.map((r) => JSON.stringify(r)).join("\n");
  const t0 = performance.now();
  const big = buildTimeline(parseLines(text));
  const ms = Math.round(performance.now() - t0);
  console.log(`     (${(text.length / 1048576).toFixed(1)} MB, ${many.length} records: ${ms} ms)`);
  check("long log parses", big.rows.length, 9000);
}

// Claude exited and a shell is left (Herdr still names the program "claude" by how it started)
{
  const shell = { state: "live", app: null, status: null, program: { key: "claude" }, foreground: { name: "powershell.exe" } };
  check("a shell in front is not Claude", isClaude(shell), false);
  check("Claude in front is", isClaude({ ...shell, foreground: { name: "claude.exe" } }), true);
  check("reported by its status", isClaude({ status: { app: "claude-code" } }), true);
  const sent = [];
  const io = { pause: async () => {}, hc: async (args) => { sent.push(args[0]); return args[0] === "get" ? { code: 0, stdout: JSON.stringify(shell) } : { code: 0, stdout: "", stderr: "" }; } };
  check("nothing typed into the shell", [(await sendText(io, "t5", "hello")).reason, sent.filter((c) => c !== "get")], ["gone", []]);
}

// Pictures where they were pasted: composer tokens <-> "[Image k]" marks
{
  const c = { text: "see C:\\a.png then D:\\b.png end", tokens: [
    { range: { start: 18, end: 26 }, token: { id: "y", text: "D:\\b.png", label: "Image 2" } },
    { range: { start: 4, end: 12 }, token: { id: "x", text: "C:\\a.png", label: "Image 1" } },
  ] };
  const m = contentToMessage(c);
  check("tokens become marks, in order", m, { text: "see [Image 1] then [Image 2] end", images: ["C:\\a.png", "D:\\b.png"] });
  const back = messageToContent(m.text, m.images);
  check("marks become tokens again", [back.text, back.tokens.map((s) => [back.text.slice(s.range.start, s.range.end), s.token.label])], [c.text, [["C:\\a.png", "Image 1"], ["D:\\b.png", "Image 2"]]]);
  check("a deleted token renumbers the rest", contentToMessage({ text: c.text, tokens: [c.tokens[0]] }), { text: "see C:\\a.png then [Image 1] end", images: ["D:\\b.png"] });
  const lead = messageToContent("hi", ["C:\\a.png"]);
  check("a picture without a mark goes first", [lead.text, lead.tokens[0].range], ["C:\\a.png hi", { start: 0, end: 8 }]);
  check("sent: pictures first, marks stay", messageText(m.text, m.images), "C:\\a.png\nD:\\b.png\nsee [Image 1] then [Image 2] end");
  check("parts for the timeline", imageParts("a [Image 2] b [Image 1]", 2), [{ text: "a " }, { image: 1 }, { text: " b " }, { image: 0 }]);
  check("marks past the pictures stay text", imageParts("x [Image 3]", 2), [{ text: "x [Image 3]" }]);
}

// Esc right after sending: the message is taken back (a branch nothing grows on)
{
  const recs = [
    { type: "user", uuid: "u0", parentUuid: null, timestamp: "2026-12-11T00:00:00Z", message: { content: "first" } },
    A([{ type: "text", text: "One." }], "2026-12-11T00:00:01Z", "a0"),
    { type: "user", uuid: "u1", parentUuid: "a0", timestamp: "2026-12-11T00:00:02Z", message: { content: "taken back" } },
    { type: "attachment", uuid: "x1", parentUuid: "u1", attachment: { type: "total_tokens_reminder" } },
    { type: "user", uuid: "u2", parentUuid: "a0", timestamp: "2026-12-11T00:00:05Z", message: { content: "sent again" } },
  ];
  recs[1].parentUuid = "u0";
  const tl = buildTimeline(recs);
  check("a taken-back message is left out", tl.rows.filter((r) => r.kind === "user").map((r) => r.text), ["first", "sent again"]);
  check("and not in the history", tl.history, ["first", "sent again"]);
  check("a reply in between keeps both", buildTimeline([recs[0], recs[1], recs[2], { ...A([{ type: "text", text: "Two." }], "2026-12-11T00:00:03Z", "a1"), parentUuid: "u1" }, recs[4]]).rows.filter((r) => r.kind === "user").length, 3);
}

// Usage: the context, the limits, and the status line relay (usage.js, usage-relay.*)
{
  check("usage colours", [0, 69, 70, 89, 90, 100, NaN].map(level), ["", "", "warn", "warn", "bad", "bad", ""]);
  check("token counts", [840, 1000, 197000, 199600, 999999, 1000000, 1250000, 12000000].map(tokens), ["840", "1K", "197K", "200K", "1M", "1M", "1.3M", "12M"]);
  check("window from the status line", contextWindow({ saved: { context_window: { context_window_size: 1000000 } }, used: 5000 }), 1000000);
  check("window from [1m]", contextWindow({ model: "claude-opus-5-5[1m]", used: 5000 }), 1000000);
  check("window from what's used", contextWindow({ used: 250000 }), 1000000);
  check("window from the screen's share", [contextWindow({ used: 197000, screenPct: 20 }), contextWindow({ used: 40000, screenPct: 20 })], [1000000, 200000]);
  check("window by default", contextWindow({ used: 50000 }), 200000);
  check("window by model", [contextWindow({ model: "claude-haiku-5-5", used: 5000 }), contextWindow({ model: "claude-sonnet-4-5-20250929", used: 5000 })], [1000000, 200000]);
  check("context numbers", contextInfo(197000, 1000000), { used: 197000, window: 1000000, pct: 20, compactAt: 967000, left: 770000 });
  check("context past auto-compact", contextInfo(180000, 200000), { used: 180000, window: 200000, pct: 90, compactAt: 167000, left: 0 });
  const now = Date.UTC(2026, 11, 11, 15, 28, 0);
  check("countdown", [countdown(now + (4 * 60 + 2) * 60000, now), countdown(now + 3 * 3600000, now), countdown(now + 18 * 60000 - 5000, now),
    countdown(now + 30000, now), countdown(now - 1000, now), countdown(now + (26 * 60) * 60000, now)],
  ["in 4 h 2 min", "in 3 h", "in 18 min", "in under a minute", null, "in 1 d 2 h"]);
  const at = new Date(2026, 11, 10, 9, 5).getTime();
  check("reset clock", [clock(at), clock(at, true)], ["09:05", "Thu 09:05"]);
  check("limit from the status line", limitOf({ used_percentage: 23.6, resets_at: 1797000000 }, 1797000000 * 1000 - 1), { pct: 24, level: "", resetsAt: 1797000000000, passed: false });
  check("a limit past its reset", limitOf({ used_percentage: 93, resets_at: 100 }, 200000).passed, true);
  check("no limit", [limitOf(null), limitOf({ resets_at: 5 })], [null, null]);
  const saved = readSaved(JSON.stringify({ at: 5, session_id: "s1", rate_limits: { five_hour: { used_percentage: 72, resets_at: 2e9 }, seven_day: { used_percentage: 91, resets_at: 2e9 } }, context_window: { context_window_size: 200000 } }), 0);
  check("saved file", [saved.session, saved.five.level, saved.seven.level, saved.context_window.context_window_size], ["s1", "warn", "bad", 200000]);
  check("saved file, broken", [readSaved("{"), readSaved(""), readSaved(null)], [null, null, null]);

  const relay = 'node "C:/h/mods/terminal-chat/providers/claude/usage-relay.cjs" "C:/h/data/terminal-chat/usage"';
  check("relay command", [relayCommand(relay, 'node "C:/x/hud.js"'), relayCommand(relay, "a && b"), relayCommand(relay, "")],
    [`${relay} | node "C:/x/hud.js"`, `${relay} | (a && b)`, `${relay} --quiet`]);
  check("own command back", [ownCommand(relayCommand(relay, 'node "C:/x/hud.js"')), ownCommand(relayCommand(relay, "a && b")), ownCommand(`${relay} --quiet`), ownCommand("node hud.js")],
    ['node "C:/x/hud.js"', "a && b", null, null]);
  check("relay known", [isRelay(relay), isRelay("python3 \"/home/me/.config/herdr-app/mods/terminal-chat/providers/claude/usage-relay.py\" x"), isRelay("node hud.js")], [true, true, false]);
  // The relay from before the chat was terminal-chat (threads-chat) still counts: off still finds it.
  check("relay known: the old folder", isRelay('node "C:/h/mods/threads-chat/usage-relay.cjs" "C:/h/data/threads-chat/usage" | node hud.js'), true);
  check("relay: own command from the old folder", ownCommand('node "C:/h/mods/threads-chat/usage-relay.cjs" "C:/h/data/threads-chat/usage" | node hud.js'), "node hud.js");

  // Claude's settings.json: only statusLine changes, and off gives the text back as it was.
  const lf = '{\n  "model": "opus",\n  "statusLine": {\n    "type": "command",\n    "command": "node \\"C:/x/hud.js\\"",\n    "padding": 0\n  },\n  "env": { "A": "1" }\n}\n';
  const w1 = wrapSettings(lf, relay);
  check("wrap: the command goes behind the relay", JSON.parse(w1.text).statusLine, { type: "command", command: `${relay} | node "C:/x/hud.js"`, padding: 0 });
  check("wrap: the rest stays", [w1.text.startsWith('{\n  "model": "opus",\n  "statusLine": {\n    "type"'), w1.text.endsWith('\n  },\n  "env": { "A": "1" }\n}\n'), w1.text.includes("\r")], [true, true, false]);
  check("wrap: the old value kept as written", w1.original, '{\n    "type": "command",\n    "command": "node \\"C:/x/hud.js\\"",\n    "padding": 0\n  }');
  check("wrap twice: nothing to do", wrapSettings(w1.text, relay), { same: true });
  check("unwrap: byte for byte", unwrapSettings(w1.text, w1.original).text, lf);
  const later = w1.text.replace('"opus"', '"sonnet"');
  check("unwrap after other changes: only statusLine", unwrapSettings(later, w1.original).text, lf.replace('"opus"', '"sonnet"'));
  check("unwrap without the saved value", unwrapSettings(w1.text, undefined).text, lf);
  const theirs = w1.text.replace(/"command": "[^\n]*"/, '"command": "my-new-line"');
  check("unwrap leaves a status line they changed since", unwrapSettings(theirs, w1.original), { same: true });
  const crlf = '\ufeff{\r\n    "theme": "dark",\r\n    "hooks": { "Stop": [] }\r\n}';
  const w2 = wrapSettings(crlf, relay);
  check("wrap without a status line: added in the file's way", [w2.original, w2.text.startsWith('\ufeff{\r\n    "theme": "dark",\r\n    "hooks": { "Stop": [] },\r\n    "statusLine": {\r\n        "type": "command",'), w2.text.replace(/\r\n/g, "").includes("\n")], [null, true, false]);
  check("wrap without a status line: the relay alone", JSON.parse(w2.text.slice(1)).statusLine.command, `${relay} --quiet`);
  check("unwrap: the added member goes", unwrapSettings(w2.text, null).text, crlf);
  check("nested statusLine isn't the setting", JSON.parse(wrapSettings('{"x":{"statusLine":1}}', relay).text).x, { statusLine: 1 });
  check("only statusLine, then none", unwrapSettings(wrapSettings('{}', relay).text, null).text, "{}");
  check("not JSON: left alone", [Boolean(wrapSettings('{ // c\n}', relay).error), Boolean(unwrapSettings("[1]", null).error)], [true, true]);
  check("no file: made", JSON.parse(wrapSettings(null, relay).text).statusLine.command, `${relay} --quiet`);
  check("members", members('{ "a": "x\\"}", "b": [1, {"c": 2}], "d": true }').list.map((m) => m.key), ["a", "b", "d"]);

  // The relay itself: passes the text on unchanged (the next command reads it), keeps one file.
  const tmp = mkdtempSync(join(tmpdir(), "relay-"));
  const input = JSON.stringify({ session_id: "abc-123", model: { id: "claude-opus-5-5" }, cwd: "C:/secret", rate_limits: { five_hour: { used_percentage: 24, resets_at: 1797000000 } }, context_window: { context_window_size: 1000000, used_percentage: 20 } });
  const cjs = fileURLToPath(new URL("../threads/mods/terminal-chat/providers/claude/usage-relay.cjs", import.meta.url));
  const out = spawnSync("node", [cjs, tmp], { input });
  const kept = JSON.parse(readFileSync(join(tmp, "abc-123.json"), "utf8"));
  check("relay passes it on", out.stdout.toString(), input);
  check("relay keeps the limits and the window, not the rest", [kept.session_id, kept.rate_limits.five_hour.used_percentage, kept.context_window.context_window_size, "cwd" in kept], ["abc-123", 24, 1000000, false]);
  check("relay --quiet prints nothing", spawnSync("node", [cjs, tmp, "--quiet"], { input }).stdout.toString(), "");
  check("relay with no JSON still passes it on", spawnSync("node", [cjs, tmp], { input: "hello" }).stdout.toString(), "hello");
  // Piped to their command in a shell, as Claude Code runs it: their output is the output.
  writeFileSync(join(tmp, "hud.cjs"), 'let s="";process.stdin.on("data",(c)=>s+=c).on("end",()=>process.stdout.write("HUD "+JSON.parse(s).model.id));');
  const piped = spawnSync(relayCommand(`node "${cjs}" "${tmp}"`, `node "${join(tmp, "hud.cjs")}"`), { input, shell: true });
  check("relay, then their status line", piped.stdout.toString(), "HUD claude-opus-5-5");
  const py = ["python3", "python"].find((p) => spawnSync(p, ["-c", "print('ok')"]).stdout?.toString().trim() === "ok");
  if (py) {
    rmSync(join(tmp, "abc-123.json"));
    const r = spawnSync(py, [fileURLToPath(new URL("../threads/mods/terminal-chat/providers/claude/usage-relay.py", import.meta.url)), tmp], { input });
    check("python relay", [r.stdout.toString(), JSON.parse(readFileSync(join(tmp, "abc-123.json"), "utf8")).rate_limits.five_hour.used_percentage], [input, 24]);
  }
  if (process.platform === "win32") {
    rmSync(join(tmp, "abc-123.json"), { force: true });
    const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", fileURLToPath(new URL("../threads/mods/terminal-chat/providers/claude/usage-relay.ps1", import.meta.url)), tmp], { input });
    check("powershell relay", [r.stdout.toString(), JSON.parse(readFileSync(join(tmp, "abc-123.json"), "utf8")).rate_limits.five_hour.used_percentage], [input, 24]);
  }
  rmSync(tmp, { recursive: true, force: true });
}

// Text: the text settings (rich.js)
check("font: unset is 14 / 400", fontFrom({}), { size: 14, weight: 400, k: 1, lh: 22.75, key: "14/400//" });
check("font: the terminal's 15 / 500", (({ size, weight, lh }) => [size, weight, lh])(fontFrom({ font_size: 15, font_weight: 500 })), [15, 500, 24.5]);
check("font: out of range is clamped", (({ size, weight }) => [size, weight])(fontFrom({ font_size: 99, font_weight: 2000 })), [28, 900]);
check("font: rubbish falls back", (({ size, weight }) => [size, weight])(fontFrom({ font_size: "x", font_weight: null })), [14, 400]);
check("font: the key changes with the font", fontFrom({ font_family: "A" }).key !== fontFrom({ font_family: "B" }).key, true);
check("chunks: heading alone, paragraphs apart", mdChunks("## A\npara\nline\n\nnext").map((c) => [c.text, c.heading]), [["## A", true], ["para\nline", false], ["next", false]]);
check("chunks: a loose list stays one piece", mdChunks("- a\n- b\n\n- c\n\n  more\n\nafter").map((c) => c.text), ["- a\n- b\n\n- c\n\n  more", "after"]);
check("chunks: a fence keeps its blank lines", mdChunks("x\n```\na\n\nb\n```").length, 1);
check("chunks: reference links need the whole text", mdChunks("see [a]\n\n[a]: http://x").length, 1);
check("chunks: nothing still draws", mdChunks(""), [{ text: " ", heading: false }]);
check("chunk gaps", [chunkGap(false, null), chunkGap(true, { heading: false }), chunkGap(false, { heading: true }), chunkGap(false, { heading: false })], [0, 20, 6, 12]);
check("scaled sizes, to half pixels", [scaled(12, 1), scaled(12, 15 / 14), scaled(13, 17 / 14), scaled(24, 13 / 14)], [12, 13, 16, 22.5]);

check("math: inline becomes code", mathCode("so $E = mc^2$ holds"), "so `E = mc^2` holds");
check("math: underscores kept out of italics", mathCode("$a_1 + b_1$"), "`a_1 + b_1`");
check("math: money stays", mathCode("costs $5 and $10 now"), "costs $5 and $10 now");
check("math: $$ on one line", mathCode("is $$x^2$$ here"), "is `x^2` here");
check("math: a $$ block stays", mathCode("$$\n\\int_0^1 x\\,dx\n$$\nafter $y$"), "$$\n\\int_0^1 x\\,dx\n$$\nafter `y`");
check("math: escaped dollars stay", mathCode("\\$5 and \\$6"), "\\$5 and \\$6");
check("math: code spans and fences untouched", mathCode("`$x$` and\n```\n$y$\n```"), "`$x$` and\n```\n$y$\n```");
check("math: money then $$", mathCode("價格 $5 和 $10 不受影響，$$x^2$$ 也可以"), "價格 $5 和 $10 不受影響，`x^2` 也可以");
check("math: money in a sentence", mathCode("from $5 to more, $3 off"), "from $5 to more, $3 off");
check("math: a number alone is math", mathCode("$2x$"), "`2x`");
check("math: no closing dollar", mathCode("just $x alone"), "just $x alone");
check("math: a backtick inside", mathCode("$a`b$"), "``a`b``");
check("math: in a quote", mathCode("> $x_i$"), "> `x_i`");

// Mermaid (mermaid.js): which blocks, their file names and sizes, and making them
check("mermaid: a closed block is a diagram", [isMermaid({ code: "graph TD", lang: "mermaid" }), isMermaid({ code: "x", lang: "Mermaid" }), isMermaid({ code: "graph", lang: "mermaid", open: true }), isMermaid({ code: "x", lang: "js" }), isMermaid({ md: "x" })], [true, true, false, false, false]);
check("mermaid: block still being written stays code", splitMarkdown("```mermaid\ngraph TD\n  A-->B").map(isMermaid), [false]);
check("mermaid: hash is stable, 14 characters", [mmdHash("graph TD"), mmdHash("graph TD").length], [mmdHash("graph TD"), 14]);
check("mermaid: different text, different name", mmdHash("graph TD\nA-->B") !== mmdHash("graph TD\nA-->C"), true);
check("mermaid: colour mix", [mix("#ffffff", 0.5, "#000000"), mix("#ff0000", 1, "#000000"), mix("red", 0.5, "#000000")], ["#808080", "#ff0000", "red"]);
check("mermaid: colours from the card", mmdColors("#000000", "#ffffff", "#7aa2f7", "#888888", "#333333"), { bg: "#000000", fg: "#ffffff", line: "#808080", accent: "#7aa2f7", muted: "#888888", surface: "#121212", border: "#333333" });
check("mermaid: fits the column, never enlarged", [fitDiagram(300, 200, 600, 560), fitDiagram(1200, 400, 600, 560), fitDiagram(300, 1120, 600, 560), fitDiagram(0, 10, 600, 560)], [{ w: 300, h: 200 }, { w: 600, h: 200 }, { w: 150, h: 560 }, { w: 0, h: 0 }]);
check("mermaid: a kind it can't draw", entryOf('{"error":"Invalid mermaid header: \\"pie title Pets\\". Expected \\"graph TD\\"","ascii":""}').error, "pie diagrams aren't supported");
check("mermaid: answers read", [entryOf('{"w":10,"h":5}', "d/a.svg"), entryOf('{"error":"bad","ascii":"+-+"}'), entryOf("rubbish").state], [{ state: "ok", w: 10, h: 5, path: "d/a.svg" }, { state: "text", error: "bad", ascii: "+-+" }, "text"]);
{
  // A fake disk and node: one diagram made before (its .json there), two new in one run.
  const files = new Map(), runs = [];
  const colors = mmdColors("#000000", "#ffffff", "#7aa2f7", "#888888", "#333333");
  const io = {
    dir: "D", script: "S/render.cjs",
    readText: async (p) => { if (!files.has(p)) throw new Error("missing"); return files.get(p); },
    writeText: async (p, s) => { files.set(p, s); }, mkdir: async () => {}, unlink: async (p) => { files.delete(p); },
    exec: async (cmd, args) => {
      runs.push([cmd, args[0]]);
      const job = JSON.parse(files.get(args[1]));
      for (const it of job.items) files.set(`${it.out}.json`, files.get(it.src).includes("bad") ? '{"error":"Parse error","ascii":""}' : '{"w":40,"h":20}');
      return { code: 0 };
    },
  };
  const d = new Diagrams(io);
  const old = mmdHash(`${JSON.stringify(colors)}\ngraph TD\nOLD`);
  files.set(`D/${old}.json`, '{"w":7,"h":3}');
  check("mermaid: unknown before asked", d.peek("graph TD\nA", colors), undefined);
  check("mermaid: asked, it waits", [d.want("graph TD\nA", colors).state, d.want("graph TD\nbad", colors).state, d.want("graph TD\nOLD", colors).state, d.waiting], ["wait", "wait", "wait", true]);
  await d.run();
  check("mermaid: one node run for the new ones", runs, [["node", "S/render.cjs"]]);
  check("mermaid: made, failed, from before", [d.peek("graph TD\nA", colors).state, d.peek("graph TD\nbad", colors), d.peek("graph TD\nOLD", colors).w], ["ok", { state: "text", error: "Parse error", ascii: "" }, 7]);
  check("mermaid: its sources and job removed", [...files.keys()].filter((k) => /\.mmd$|job-/.test(k)), []);
  d.want("graph TD\nA", colors); await d.run();
  check("mermaid: made once", runs.length, 1);
  const none = new Diagrams({ ...io, exec: async () => { throw new Error("not found"); } });
  none.want("graph LR\nX", colors); await none.run();
  check("mermaid: no node, shown as text", none.peek("graph LR\nX", colors), { state: "text", error: "drawing it needs Node.js", ascii: "" });
}

{
  check("herdr note: an error", u("<hc>t42 gl-228 hit an error: You've hit your limit. See: hc read t42</hc>"),
    { kind: "hc", from: { address: "t42", name: "gl-228" }, text: "hit an error: You've hit your limit. See: hc read t42", raw: "<hc>t42 gl-228 hit an error: You've hit your limit. See: hc read t42</hc>" });
  check("herdr note: unknown source keeps its text", u("<hc>Something happened.</hc>").text, "Something happened.");
  check("herdr note: exited, on a machine", u("<hc>mini/t1zs threads-chat-research exited (exit 0). Read: hc read mini/t1zs</hc>").from, { address: "mini/t1zs", name: "threads-chat-research" });
  check("herdr note: unknown source", u("<hc>Something happened.</hc>").from, { address: null, name: "Herdr" });
  check("hc with from unchanged", u('<hc from="t1y2 project-agent.2">hi</hc>').from, { address: "t1y2", name: "project-agent.2" });
  const nb = " ";
  check("plain: a rule stays text", plainMd("上面\n---\n下面"), "上面  \n\\-\\-\\-  \n下面");
  check("plain: marks escaped", plainMd("# h *b* `c` [l](u) $x$ a_b 1. x"), "\\# h \\*b\\* \\`c\\` \\[l\\]\\(u\\) \\$x\\$ a\\_b 1. x");
  check("plain: a numbered line isn't a list", plainMd("1. one\n2) two"), "1\\. one  \n2\\) two");
  check("plain: indent kept, blank lines kept", plainMd("a\n\n    b"), `a  \n${nb}  \n${nb.repeat(4)}b`);
  check("plain: a web address stays as typed (it shows as a link)", plainMd("see https://ex.com/a-b?q=1&r=2 and a=b"), "see https://ex.com/a-b?q=1&r=2 and a\\=b");
  check("plain: entities and html shown", plainMd("&amp; <b>"), "\\&amp; \\<b\\>");
}

{
  const set = (...xs) => (i) => xs.includes(i);
  check("flow: stem", stemOf("tool|t1|0|done"), "tool|t1");
  check("flow: nothing measured, nothing shown", runStart(5, 5, set(), true), 5);
  check("flow: the measured end shows", runStart(5, 5, set(3, 4), true), 3);
  check("flow: a gap stops the run", runStart(5, 5, set(0, 1, 3, 4), true), 3);
  check("flow: not growing while scrolled", runStart(5, 3, set(0, 1, 2, 3, 4), false), 3);
  check("flow: measured newest first", measureOrder(6, 6, set(), 3), [5, 4, 3]);
  check("flow: new ones under the run first", measureOrder(6, 3, set(3, 4), 3), [5, 2, 1]);
  // Rows 0-9 100 high, view 400: row 5 back at y 100 wants offset 400; rows 5 and 6 centred give 350 and 450.
  check("flow: the row to centre", centerFor(Array(10).fill(100), 5, 100, 400), 5);
  check("flow: centring the nearest", centerFor([100, 100, 300, 100], 3, 50, 200), 3);
  check("flow: ease ends", [ease(0), ease(1), ease(2)], [0, 1, 1]);
  check("flow: a frame", frameOf([{ from: 0, to: 100, fade: "in" }, { from: 80, to: 0, fade: "out" }, { from: 24, to: 120, fade: null }], 1),
    [{ h: 100, o: 1 }, { h: 0, o: 0 }, { h: 120, o: 1 }]);
  check("flow: halfway is past half (ease-out)", frameOf([{ from: 0, to: 100, fade: "in" }], 0.5)[0].h > 50, true);
  // Opened at the end: the content grew under a view that didn't move, so it no longer follows;
  // closed again, the view's bottom is the content's (the offset held at its end): it follows.
  check("flow: at the end only when the bottoms meet", [atEnd(700, 300, 1000), atEnd(700, 300, 1200), atEnd(500, 300, 800)], [true, false, true]);
}

{
  // A bubble 400 wide: a row of three pictures (12 padding, 168 + 6 each), then text 40 high, then one placed picture.
  const geo = { w: 400, kids: [{ h: 230, pics: [0, 1, 2] }, { h: 40 }, { h: 112, pic: 3 }] };
  check("pics: on the first picture", picAt(geo, 20, 20), 0);
  check("pics: in the gap between two", picAt(geo, 12 + 170, 20), null);
  check("pics: the second", picAt(geo, 12 + 174 + 10, 100), 1);
  check("pics: wrapped to the next line", picAt(geo, 20, 12 + 118 + 10), 2);
  check("pics: beside the wrapped one", picAt(geo, 12 + 174 + 10, 12 + 118 + 10), null);
  check("pics: on the text", picAt(geo, 20, 12 + 230 + 8 + 10), null);
  check("pics: the placed picture", picAt(geo, 30, 12 + 230 + 8 + 40 + 8 + 50), 3);
  check("pics: right of the placed picture", picAt(geo, 300, 12 + 230 + 8 + 40 + 8 + 50), null);
  check("pics: in the padding", picAt(geo, 5, 20), null);
  check("pics: not measured", picAt(null, 20, 20), null);
  check("pics: a row's top", rowTop(["a", "b", "c"], [10, 20, 30], "c"), 30);
  check("pics: a row not shown", rowTop(["a"], [10], "z"), null);
  const png = new Uint8Array(32); png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0x07, 0x80, 0, 0, 0x04, 0x38]);
  check("pics: png size", imageSize(png), { w: 1920, h: 1080 });
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 0x02, 0x58, 0x03, 0x20, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  check("pics: jpeg size", imageSize(jpg), { w: 800, h: 600 });
  check("pics: not a picture", imageSize(new Uint8Array(40)), null);
  check("pics: fit never enlarges", fitScale({ w: 100, h: 50 }, 800, 600), 1);
  check("pics: fit shrinks", fitScale({ w: 1600, h: 600 }, 800, 600), 0.5);
  check("pics: steps", [stepFrom(0.5, 1), stepFrom(0.6, 1), stepFrom(0.6, -1), stepFrom(8, 1), stepFrom(0.1, -1)], [0.67, 0.67, 0.5, 8, 0.1]);
  check("pics: pan held to the edges", clampPan(500, -500, 1000, 400, 800, 600), { dx: 100, dy: 0 });
  check("pics: the frame keeps clear of the bars and page buttons", frameBox(1000, 700, true), { x: 96, y: 84, w: 808, h: 520 });
  check("pics: one picture, no page buttons", frameBox(1000, 700, false), { x: 40, y: 84, w: 920, h: 520 });
  check("pics: a tiny layer keeps some room", frameBox(100, 100, true).w, 60);
  check("pics: paging stops at the ends", [pageTo(0, 3, -1), pageTo(2, 3, 1), pageTo(1, 3, 1), pageTo(0, 1, 1)], [0, 2, 2, 0]);
  check("pics: zoom keeps the point under the pointer", zoomAt({ dx: 0, dy: 0 }, 1, 2, 100, 50), { dx: -100, dy: -50 });
}

{
  // Shift+Tab (the next permission mode) is wanted whenever the box isn't the / line: checked on its own.
  const w = (s) => [...wantedKeys(s)].filter((k) => k !== "shift-tab").sort().join(",");
  check("keys: the effort slider takes ← → (not ↑ ↓)", w({ menu: { items: [1, 2], slider: true } }), "escape,left,right,tab");
  check("keys: shift-tab but on the / line", [wantedKeys({}).has("shift-tab"), wantedKeys({ slash: true }).has("shift-tab")], [true, false]);
  check("keys: empty box with history takes up/down", w({ text: "", history: 2 }), "down,up");
  check("keys: text in the box leaves up/down to the textarea", w({ text: "hello\nworld", history: 2 }), "");
  check("keys: no history leaves up/down to the textarea", w({ text: "", history: 0 }), "");
  check("keys: browsing history keeps up/down", w({ text: "an old message", histAt: 0, history: 2 }), "down,up");
  check("keys: an open menu takes up/down/tab/escape", w({ text: "/c", menu: { items: [1] } }), "down,escape,tab,up");
  check("keys: an empty menu leaves up/down", w({ text: "/zzz", menu: { items: [] }, history: 3 }), "escape,tab");
  check("keys: escape while working", w({ text: "x", working: true }), "escape");
  check("keys: escape cancels a question on screen", w({ text: "x", asking: true }), "escape");
  check("keys: nothing to take", w({ text: "x" }), "");
  check("keys: context flags", keyContext(new Set(["up", "escape"])), "TerminalChat TerminalChatUp TerminalChatEscape");
  check("keys: bindings only under the flags", keyBindings().map((b) => b.context), ["TerminalChatUp > Input", "TerminalChatDown > Input", "TerminalChatLeft > Input", "TerminalChatRight > Input", "TerminalChatTab > Input", "TerminalChatEscape > Input", "TerminalChatShiftTab > Input"]);
}

{
  // Batch 5: the model menu's effort row, tool cards, file chips.
  const cat = { models: [{ value: "opus", description: "Opus 5.5 · best", efforts: ["low", "high", "max"] }, { value: "haiku", description: "Haiku 5.5 · fast" }] };
  check("efforts: the model's own", effortsOf(cat, "Opus 5.5"), ["low", "high", "max"]);
  check("efforts: all when the model doesn't say", effortsOf(cat, "Haiku 5.5"), EFFORTS);
  check("efforts: first model when none matches", effortsOf(cat, "Nope"), ["low", "high", "max"]);
  check("slider steps: 12% to 88%, one in the middle", [stepX(0, 5, 240), stepX(4, 5, 240), stepX(2, 5, 240), stepX(0, 1, 240)], [29, 211, 120, 120]);
  check("slider: the step nearest the pointer", [stepAt(0, 5, 240), stepAt(100, 5, 240), stepAt(239, 5, 240), stepAt(150, 3, 240)], [0, 2, 4, 1]);
  check("model name, not its description", [modelName({ label: "sonnet", description: "Sonnet 5.5 · Best for everyday tasks" }), modelName({ label: "Default (recommended)", description: "For complex work and everyday tasks" })], ["Sonnet 5.5", "Default (recommended)"]);
  check("code blocks: only language fences use syntax colouring", ["", null, "text", "Plain", "markdown", "md", "js", "python", "mermaid"].map(plainCode), [true, true, true, true, true, true, false, false, false]);
  check("effort kept, else the nearest", [effortAt(["low", "high", "max"], "high"), effortAt(["low", "high", "max"], "medium"), effortAt(["low", "high", "max"], "xhigh"), effortAt(["low", "medium", "high"], null)], [1, 0, 1, 1]);
  const out = (s) => ({ lines: s.split("\n"), total: 1 });
  check("tool state", [
    toolState({ status: "running" }, true).state, toolState({ status: "running" }, false).state, toolState({ status: "ok" }).state,
    toolState({ status: "error", output: out("Exit code 1\nboom") }).note, toolState({ status: "error", output: out("File not found") }).note,
    toolState({ status: "denied" }).state,
  ], ["run", "stop", "ok", "exit 1", "File not found", "declined"]);
  check("tool time", [toolTime({ at: 1000, end: 1300 }), toolTime({ at: 0, end: 90000 }), toolTime({ at: 1000, end: null })], ["0.3s", "", ""]);
  check("tool time long", toolTime({ at: 1, end: 90001 }), "1m 30s");
  const it = (kind, id, above = 0, below = 0) => ({ kind, key: `${kind}|${id}|0`, above, below });
  const made = edges([it("fold", "f"), it("tool", "a", 0), it("detail", "a", 2), it("tool", "b", 0, 8), it("md", "m", 8), it("tool", "c", 4, 0), it("step", "s")]);
  check("card rows stay items, told their place", made.map((x) => x.edge ?? null), [null, "first", "mid", "last", null, "only", null]);
  check("snap step: whole screen pixels", [snapStep(1), snapStep(1.25), snapStep(1.5), snapStep(2), snapStep(1.1)], [4, 4, 2, 2, 1]);
  check("snap", [snap(32, 4), snap(33, 4), snap(35.0000001, 1), snap(0, 4)], [32, 36, 35, 0]);
  const content = { text: "see @a.md and IMG", tokens: [{ range: { start: 4, end: 9 }, token: { id: "file-1", text: "@a.md", label: "a.md" } }, { range: { start: 14, end: 17 }, token: { id: "img-2", text: "C:/p.png", label: "Image 1" } }] };
  check("file chips send as @path", contentToMessage(content), { text: "see @a.md and [Image 1]", images: ["C:/p.png"] });
  check("file token", [isFileToken({ id: "file-3" }), isFileToken({ id: "img-3" })], [true, false]);
}

{
  // Herdr refuses to make an editor state, scroll handle or focus handle while rendering ("cannot
  // run during render"): the chat makes each once, in init. Any made elsewhere fails here.
  const MAKE = /\b\w+(?:State|Handle)\.new\(|\bfocus_handle\(/g;
  const src = (f) => readFileSync(new URL(`../threads/mods/terminal-chat/${f}`, import.meta.url), "utf8");
  const main = src("main.js");
  const start = main.indexOf("\n  init(");
  const end = main.slice(start + 1).search(/\n  [A-Za-z_]\w*\([^)]*\) \{/) + start + 1;
  // makeInputs too (a textarea per placeholder): init calls it, and the timer's step when the
  // agent's name changes; render may only switch between them (pickInput), never call it.
  const span = (name) => { const a = main.indexOf(`\n  ${name}(`); const b = main.slice(a + 1).search(/\n  [A-Za-z_]\w*\([^)]*\) \{/) + a + 1; return [a, b]; };
  const allowed = [[start, end], span("makeInputs")];
  const outside = [...main.matchAll(MAKE)].filter((m) => !allowed.some(([a, b]) => m.index > a && m.index < b)).map((m) => m[0]);
  check("states made in init and makeInputs only (main.js)", outside, []);
  const [r0, r1] = span("render"), [p0, p1] = span("pickInput");
  check("render and pickInput don't make textareas", [main.slice(r0, r1).includes("makeInputs("), main.slice(p0, p1).includes("makeInputs(")], [false, false]);
  check("no states made while drawing", ["composer.js", "timeline.js", "ui.js"].flatMap((f) => [...src(f).matchAll(MAKE)].map((m) => `${f}: ${m[0]}`)), []);
}

console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
