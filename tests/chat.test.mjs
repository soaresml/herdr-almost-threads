// Tests for threads/shared/chat.js (no Herdr needed): node tests/chat.test.mjs
// Fixtures in tests/fixtures/chat: a real (trimmed) Claude Code session log and screens read with
// hc read, with paths and names replaced.
import { readFileSync } from "node:fs";
import {
  projectSlug, modelLabel, parseLines, userEntry, toolSummary, splitMarkdown, buildChat, resultText,
  promptBody, stashHeld, parseDialog, livePreview, statusLine, sendText, answer, interrupt, chatTarget, hcSender,
} from "../threads/shared/chat.js";

let failed = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`}`);
}
const fixture = (name) => readFileSync(new URL(`./fixtures/chat/${name}`, import.meta.url), "utf8");

// Where the log is
check("slug", projectSlug("C:\\Users\\me\\Desktop\\Code\\herdr-threads"), "C--Users-me-Desktop-Code-herdr-threads");
check("slug keeps letters and digits only", projectSlug("/home/me/a_b.c"), "-home-me-a-b-c");
check("model label", modelLabel("claude-opus-5-5"), "Opus 5.5");
check("model label, one number", modelLabel("claude-haiku-5"), "Haiku 5");
check("hc sender", hcSender("t1y2 project-agent.2"), { address: "t1y2", name: "project-agent.2" });

// Lines
check("bad lines skipped", parseLines('{"a":1}\nnot json\n{"b":\n{"c":3}').length, 2);

// What a person's line is
const u = (content, extra = {}) => userEntry({ type: "user", message: { role: "user", content }, ...extra });
check("typed prompt", u("fix the login bug"), { kind: "user", text: "fix the login bug", images: 0 });
check("hc message", u('<hc from="t3 lead">Review x.rs</hc>'), { kind: "hc", from: { address: "t3", name: "lead" }, text: "Review x.rs" });
check("pasted wrapper dropped", u('<pasted_content id="1a">\nhello\n</pasted_content>'), { kind: "user", text: "hello", images: 0 });
check("image counted, token dropped", u([{ type: "text", text: "[Image #2]\n\nwhat is this?" }, { type: "image", source: { type: "base64", data: "" } }]), { kind: "user", text: "what is this?", images: 1 });
check("slash command", u("<command-name>/compact</command-name>\n<command-message>compact</command-message>\n<command-args></command-args>"), { kind: "user", text: "/compact", images: 0 });
check("slash command with args", u("<command-message>x</command-message>\n<command-name>/model</command-name>\n<command-args>haiku</command-args>"), { kind: "user", text: "/model haiku", images: 0 });
check("command output is a note", u("<local-command-stdout>\u001b[2mCompacted\u001b[22m</local-command-stdout>"), { kind: "note", text: "Compacted" });
check("interrupted", u([{ type: "text", text: "[Request interrupted by user for tool use]" }]), { kind: "note", text: "已中斷" });
check("meta skipped", u("Base directory for this skill", { isMeta: true }), null);
check("task notification skipped", u("<task-notification>\n<task-id>a1</task-id>"), null);
check("tool results are not prompts", u([{ type: "tool_result", tool_use_id: "x", content: "ok" }]), null);
check("compact summary", u("This session is being continued…", { isCompactSummary: true, isVisibleInTranscriptOnly: true }), { kind: "note", text: "對話已壓縮" });
check("shell escape", u("<bash-input> git status</bash-input>"), { kind: "user", text: "! git status", images: 0 });

// Tool lines
const cwd = "C:\\work\\demo";
check("bash", toolSummary("Bash", { command: "npm test", description: "Run tests" }), { name: "Bash", target: "Run tests" });
check("read inside the folder", toolSummary("Read", { file_path: "C:\\work\\demo\\src\\a.ts" }, cwd), { name: "Read", target: "src/a.ts" });
check("edit counts lines", toolSummary("Edit", { file_path: "C:/work/demo/a.ts", old_string: "a\nb", new_string: "a\nb\nc" }, cwd), { name: "Edit", target: "a.ts", diff: "+3 −2" });
check("read outside the folder", toolSummary("Read", { file_path: "D:/x/y/z.md" }, cwd), { name: "Read", target: "y/z.md" });
check("mcp tool", toolSummary("mcp__claude-in-chrome__navigate", { url: "x" }), { name: "navigate", target: "claude-in-chrome" });
check("grep", toolSummary("Grep", { pattern: "verifySession" }), { name: "Grep", target: '"verifySession"' });
check("result first lines", resultText(Array.from({ length: 20 }, (_, i) => `l${i}`).join("\n")).lines.length, 12);
check("result total", resultText("a\nb\n").total, 2);

// Markdown and code
check("code blocks split", splitMarkdown("Done:\n\n```ts\nconst a = 1;\n```\nThat's it."), [{ md: "Done:" }, { code: "const a = 1;", lang: "ts" }, { md: "That's it." }]);
check("unclosed fence", splitMarkdown("x\n```\nopen"), [{ md: "x" }, { code: "open", lang: "" }]);

// A real session: an hc message, a turn with one tool and a reply, another with a permission
const recs = parseLines(fixture("session.jsonl"));
const chat = buildChat(recs, { cwd });
check("rows", chat.rows.map((r) => r.kind), ["hc", "work", "reply", "hc", "work", "reply"]);
check("hc from", chat.rows[0].from, { address: "t9", name: "lead" });
check("work tools", chat.rows[1].tools.map((t) => [t.name, t.status]), [["Bash", "ok"]]);
check("work output", chat.rows[1].tools[0].output.lines, ["hi"]);
check("model", modelLabel(chat.model), "Haiku 5.5");
check("title", chat.title, "Shell echo command");
check("mode", chat.mode, "default");

// Turns: tools and the text between them fold; the text after the last tool is the reply
const A = (content, at, uuid) => ({ type: "assistant", uuid, timestamp: at, message: { model: "claude-opus-5-5", content } });
const R = (id, at, err = false) => ({ type: "user", timestamp: at, message: { content: [{ type: "tool_result", tool_use_id: id, content: "out", is_error: err }] } });
const turn = [
  { type: "user", uuid: "u1", timestamp: "2026-12-11T00:00:00Z", message: { content: "do it" } },
  A([{ type: "text", text: "Looking." }], "2026-12-11T00:00:01Z", "a1"),
  A([{ type: "tool_use", id: "t1", name: "Read", input: { file_path: "a.ts" } }], "2026-12-11T00:00:02Z", "a2"),
  R("t1", "2026-12-11T00:00:03Z"),
  A([{ type: "tool_use", id: "t2", name: "Bash", input: { command: "npm test" } }], "2026-12-11T00:00:04Z", "a3"),
  R("t2", "2026-12-11T00:00:50Z", true),
  A([{ type: "text", text: "Tests fail." }], "2026-12-11T00:00:51Z", "a4"),
];
const t1 = buildChat(turn);
check("folded turn", t1.rows.map((r) => r.kind), ["user", "work", "reply"]);
check("work counts", [t1.rows[1].count, t1.rows[1].names, t1.rows[1].notes, t1.rows[1].ms], [2, ["Read", "Bash"], ["Looking."], 49000]);
check("failed tool", t1.rows[1].tools[1].status, "error");
const running = buildChat(turn.slice(0, 5), { live: true });
check("running turn stays open", [running.rows.at(-1).kind, running.rows.at(-1).running, running.rows.at(-1).tools[1].status], ["work", true, "running"]);
check("a finished turn is not running", buildChat(turn, { live: true }).rows[1].running, false);
check("sidechain ignored", buildChat([...turn, { ...A([{ type: "text", text: "sub" }], null, "s1"), isSidechain: true }]).rows.length, 3);

// Screens
const idle = fixture("screen-idle.txt"), perm = fixture("screen-permission.txt"), working = fixture("screen-working.txt");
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
check("no question on an idle screen", parseDialog(idle), null);
check("no question while working", parseDialog(working), null);
check("preview", livePreview(working).at(-1), "✽ Undulating… (4m 32s · ↓ 21.4k tokens)");
check("status line", statusLine(working), { model: "Opus 5.5", effort: "medium" });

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
{
  const f = fake();
  check("plain send", await sendText(f.io, "t5", "hello"), { ok: true, aside: false });
  check("plain send calls", f.calls.filter((c) => !c.startsWith("get") && !c.startsWith("read")), ["send t5 hello"]);
}
{
  const f = fake({ screens: [typed("half"), typed("")] });
  check("half-typed line set aside", await sendText(f.io, "t5", "hello"), { ok: true, aside: true });
  check("ctrl+s before send", f.calls.filter((c) => c.startsWith("keys") || c.startsWith("send")), ["keys t5 ctrl+s", "send t5 hello"]);
}
{
  const f = fake({ screens: [typed("half") + "\n draft stashed"] });
  check("a second line can't be set aside", (await sendText(f.io, "t5", "hello")).reason, "draft");
  check("nothing pressed", f.calls.filter((c) => c.startsWith("keys") || c.startsWith("send")), []);
}
{
  const f = fake({ screens: [typed("half"), typed("")], sendCode: 1 });
  await sendText(f.io, "t5", "hello");
  check("failed send brings the line back", f.calls.filter((c) => c.startsWith("keys")), ["keys t5 ctrl+s", "keys t5 ctrl+s"]);
}
{
  const f = fake({ status: "blocked" });
  check("blocked: refused", (await sendText(f.io, "t5", "hello")).reason, "blocked");
  check("blocked: nothing sent", f.calls.some((c) => c.startsWith("send") || c.startsWith("keys")), false);
}
{
  const f = fake({ screens: [typed("run the tests"), typed("run the tests")] });
  check("a suggestion is typed over", await sendText(f.io, "t5", "hello"), { ok: true, aside: false });
  check("suggestion: ctrl+s once, then send", f.calls.filter((c) => c.startsWith("keys") || c.startsWith("send")), ["keys t5 ctrl+s", "send t5 hello"]);
}
{
  const f = fake({ screens: [typed("half"), typed("half x")] });
  check("a line that changed is left alone", (await sendText(f.io, "t5", "hello")).reason, "draft");
}
check("working: queue instead", (await sendText(fake({ status: "working" }).io, "t5", "x")).reason, "working");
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
  const f = fake({ status: "blocked" });
  check("no stop key into a question", (await interrupt(f.io, "t5")).reason, "blocked");
}
{
  const f = fake({ status: "working" });
  await interrupt(f.io, "t5");
  check("stop", f.calls.at(-1), "interrupt --json --timeout 2 t5");
}

// Which agent the chat shows
check("focused Claude first", chatTarget([{ address: "t1", app: "claude-code" }, { address: "t2", app: "claude-code", focused: true }]), "t2");
check("not a shell", chatTarget([{ address: "t1", app: null, program: { key: "shell" }, focused: true }, { address: "t2", app: "claude-code" }]), "t2");
check("none", chatTarget([{ address: "t1", app: "codex" }]), null);

console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
