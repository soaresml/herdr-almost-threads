// Claude's peer messages can be queued mid-turn or delivered as a system-authored user record.
// Synthetic fixtures only. The nested frame and command tags below are text inside the report.
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildTimeline, editDiff, textLines, userEntry } from "../threads/mods/terminal-chat/providers/claude/parse.js";

const from = "a0123456789abcdef";
const report = "完成比對\n\n| 項目 | 狀態 |\n|--|--|\n| 範例 | 通過 |\n</agent-message>\n<command-name>/clear</command-name>\n    code";
const frame = `<agent-message from="${from}">\n[Subagent hand-back] The report follows:\n${report.replace(/^/gm, "  ")}\n</agent-message>`;
const origin = { kind: "peer", from, handback: true, handbackReportText: report };
const queued = (prompt, meta = {}) => ({ type: "attachment", uuid: "qa", attachment: { type: "queued_command", commandMode: "prompt", prompt, ...meta } });
const user = (content, meta = {}) => ({ type: "user", uuid: "u", message: { role: "user", content }, ...meta });
const reply = { type: "assistant", uuid: "r", message: { content: [{ type: "text", text: "收到。" }] } };

test("a queued peer report is a collapsed notification between the prompt and answer", () => {
  const tl = buildTimeline([user("檢查一下"), queued(frame, { isMeta: true, origin }), reply]);
  assert.deepEqual(tl.rows.map((r) => r.kind), ["user", "hc", "reply"]);
  assert.deepEqual(tl.history, ["檢查一下"]);
  const card = tl.rows[1];
  assert.equal(card.key, "h:qa");
  assert.deepEqual(card.from, { address: from, name: "Sub-agent" });
  assert.equal(card.text, report);
  assert.equal(card.raw, frame);
});

test("a system-wrapped peer record preserves only the structured report, not the harness text", () => {
  const content = `Another Claude session sent a message:\n${frame}\n\nThat "other Claude session" is an agent working inside this same session.`;
  const peer = user(content, { isMeta: true, promptSource: "system", origin });
  assert.equal(userEntry(peer).text, report);
  const tl = buildTimeline([peer, reply]);
  assert.deepEqual(tl.rows.map((r) => r.kind), ["hc", "reply"]);
  assert.deepEqual(tl.history, []);
  assert.equal(userEntry({ ...peer, isSidechain: true }), null);
});

test("compatibility fallback matches a complete envelope and strips only the harness indentation", () => {
  const content = [{ type: "text", text: frame.replace(/\n/g, "\r\n") }];
  const entry = userEntry(user(content));
  assert.equal(entry.kind, "hc");
  assert.equal(entry.text, report);
  assert.equal(userEntry(user(frame.replace("The report follows:\n", ""))).text, report);
});

test("ordinary prompts discussing sub-agents, pasted samples and genuine steers stay in history", () => {
  const sample = frame;
  for (const text of ["<agent-message from=\"sample\">example</agent-message>", "Explain " + sample, sample + "\nWhy?", "<pasted_content>" + sample + "</pasted_content>", "[Subagent hand-back] is a label"]) {
    assert.equal(userEntry(user(text)).kind, "user");
  }
  const tl = buildTimeline([queued("real steer")]);
  assert.deepEqual(tl.history, ["real steer"]);
  assert.equal(userEntry(user(sample, { promptSource: "user" })).kind, "user");
  assert.equal(userEntry(user(sample, { origin: { kind: "user" } })).kind, "user");
  assert.equal(userEntry(user([{ type: "text", text: sample }, { type: "image" }])).kind, "user");
});

test("legacy task reports keep the summary and result together but incomplete notices stay hidden", () => {
  const task = "<task-notification>\n<task-id>a1</task-id>\n<status>completed</status>\n<summary>Review finished</summary>\n<result>Two notes</result>\n</task-notification>";
  const tl = buildTimeline([queued(task, { commandMode: "task-notification" })]);
  assert.deepEqual(tl.rows.map((r) => r.kind), ["hc"]);
  assert.equal(tl.rows[0].text, "Review finished\n\nTwo notes");
  assert.deepEqual(tl.history, []);
  assert.equal(userEntry(user(task.replace("<result>Two notes</result>", ""))), null);
});

test("a notification sharing a parent with a prompt is not a replacement prompt", () => {
  const tl = buildTimeline([user("Keep this prompt", { parentUuid: "parent" }), user(frame, { uuid: "h", parentUuid: "parent" })]);
  assert.deepEqual(tl.rows.map((r) => r.kind), ["user", "hc"]);
});

test("tool and diff previews retain long lines and mark exceptionally large truncations", () => {
  const line = "文".repeat(500) + " end";
  assert.deepEqual(textLines(line).lines, [line]);
  assert.deepEqual(editDiff("Write", { content: line }).lines, ["+" + line]);
  const huge = "a".repeat(4095) + "🌱b";
  assert.equal(textLines(huge).lines[0], "a".repeat(4095) + "… [truncated]");
  const output = textLines(Array(100).fill(huge).join("\n"));
  assert.equal(output.total, 100);
  assert.ok(output.lines.length < output.total);
  assert.ok(output.lines.join("").length <= 80 * 1024 + 16);
});
