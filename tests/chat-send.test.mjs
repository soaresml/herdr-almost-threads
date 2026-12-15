// node tests/chat-send.test.mjs
// Exercise the real Chat delivery loop and Claude adapter without a terminal or a GPUI window.
// Each read of the screen, arrival of a record and completion of hc send can happen independently.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deliveryButtons } from "../threads/mods/terminal-chat/flow.js";
import * as sent from "../threads/mods/terminal-chat/sent.js";
import * as send from "../threads/mods/terminal-chat/providers/claude/send.js";
import * as screen from "../threads/mods/terminal-chat/providers/claude/live.js";
import { buildTimeline } from "../threads/mods/terminal-chat/providers/claude/parse.js";
import { opensInTerminal } from "../threads/mods/terminal-chat/providers/claude/catalog.js";
import { wantedKeys } from "../threads/mods/terminal-chat/keys.js";

const source = readFileSync(new URL("../threads/mods/terminal-chat/main.js", import.meta.url), "utf8")
  .replace(/^import .*$/gm, "").replace("export default class", "class");
const prompt = (text) => "─".repeat(40) + "\n❯ " + text + "\n" + "─".repeat(40);
const user = (uuid, content) => ({ type: "user", uuid, message: { content } });
const skill = user("c", "<command-name>/plugin:run</command-name>");
const reply = { type: "assistant", uuid: "r", message: { content: [{ type: "text", text: "OK" }] } };
const interrupted = user("i", "[Request interrupted by user]");
const turn = () => new Promise((resolve) => setImmediate(resolve));
function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { resolve, promise };
}

function fixture() {
  const tasks = [], events = [], store = new Map();
  const f = { events, status: "idle", screen: prompt(""), arrived: [], text: "" };
  const cx = {
    stop_propagation() {}, notify() {}, timer: { after() {} },
    spawn(fn) { tasks.push(fn(cx)); },
    sleep(ms) { return ms === 900 ? f.probe?.promise : Promise.resolve(); },
  };
  const host = {
    ...sent, wantedKeys, deliveryButtons, font: () => ({ size: 14 }), View: class {}, Diagrams: class {}, appHome: () => "", exec() {},
    home: () => "C:/Users/a", window: () => ({ platform: "windows" }),
    terminals: () => [{ address: "t1", status: { state: f.status } }], agents: () => [], panes: () => [],
    shared: (k) => store.get(k), setShared: (k, v) => store.set(k, v), providerOf: () => null,
    hc: async (args) => {
      events.push(args.join(" "));
      if (args[0] === "get") {
        await f.get?.promise;
        return { code: 0, stdout: JSON.stringify({ state: "live", status: { state: f.status, app: "claude-code" } }) };
      }
      if (args[0] === "read") return { code: 0, stdout: f.screens?.shift() ?? f.screen };
      if (args[0] === "send") { await f.paste?.promise; return { code: f.fail ? 1 : 0 }; }
      return { code: 0 };
    },
  };
  const Chat = new Function(...Object.keys(host), source + "\nreturn Chat;")(...Object.values(host));
  const view = new Chat();
  view.reset("t1");
  Object.assign(view, {
    where: { terminal: "t1" }, inputsFor: "Claude", sess: { id: "one" }, sessAt: Date.now(), status: "idle",
    p: { name: "Claude", send, screen, commands: { opensInTerminal }, buildTimeline, owns: () => true, usage: { on: () => false, result: () => null } },
    log: {
      records: [], prepended: 0, end: 0, size: 0,
      async more() {
        if (f.failRead) throw new Error("log temporarily unavailable");
        if (!f.arrived.length) return false;
        this.records.push(...f.arrived.splice(0)); this.end = this.size = this.records.length;
        return true;
      },
    },
    items: () => [], text: () => f.text, focusInput() {}, setText(text, _cx, images) { f.text = text; this.images = images; },
  });
  view.rebuild(cx);
  f.step = async (status, text = "", ...records) => {
    f.status = status; f.screen = prompt(text); f.arrived.push(...records);
    view.screenAt = 0;
    await view.step(cx);
    await turn();
  };
  f.finish = async () => { while (tasks.length) await tasks.shift(); };
  f.esc = () => view.keyDown({ key: "escape" }, cx);
  return Object.assign(f, { view, cx });
}

{
  const f = fixture();
  f.paste = deferred(); f.probe = deferred();
  f.view.sendCommand("/run", f.cx);
  await turn();
  assert.ok(f.events.includes("send t1 /run"));
  f.status = "working";
  assert.equal(f.esc(), true);
  await turn();
  assert.ok(f.events.includes("interrupt --json --timeout 2 t1"), "Esc reached the terminal before hc send resolved");
  f.paste.resolve();
  await turn();
  assert.equal(f.view.sending, false, "unknown-command probe does not block the lane");
  f.text = "still editing";
  await f.step("idle", "/plugin:run", skill);
  assert.equal(f.text, "/run\nstill editing");
  assert.deepEqual(f.view.rows, []);
  assert.deepEqual(f.events.filter((e) => e.startsWith("keys")), ["keys t1 ctrl+c"]);
  assert.equal(f.esc(), false, "a second Esc must not open terminal rewind");
  f.probe.resolve();
  await f.finish();
  console.log("ok   immediate interrupt, original skill text restored, no duplicate Esc");
}
{
  const f = fixture();
  f.view.sendCommand("/run", f.cx);
  f.esc();
  await f.finish();
  assert.equal(f.text, "/run");
  assert.deepEqual(f.events, []);
  console.log("ok   Esc before typing cancels without sending keys");
}
for (const ending of [reply, interrupted]) {
  const f = fixture();
  f.view.sendCommand("/run", f.cx);
  await f.finish();
  await f.step("working", "", skill);
  // The watch has not fired. The response appears only in the read after the prompt was seen.
  f.view.dirty = false;
  f.view.status = "idle";
  await f.step("idle", "Try another step", ending);
  assert.equal(f.view.rows[0].kind, "command");
  assert.equal(f.events.includes("keys t1 ctrl+c"), false);
  assert.equal(f.text, "");
  assert.equal(f.view.activeSend(), null);
  console.log("ok   fresh transcript prevents withdrawing a command after " + ending.uuid);
}
{
  const f = fixture();
  f.view.sendCommand("/compact", f.cx);
  await f.finish();
  await f.step("idle"); // A stale status sample may arrive ahead of the spinner.
  await f.step("working", "Press up to edit queued messages");
  assert.equal(f.view.pending_sends[0].state, "running");
  await f.step("idle", "", user("cmd", "<command-name>/compact</command-name>"), { type: "system", subtype: "compact_boundary" });
  assert.equal(f.view.pending_sends.length, 0);
  assert.equal(f.view.rows.at(-1).kind, "divider");
  console.log("ok   long-running local command before its transcript and eventual receipt");
}
{
  const f = fixture();
  f.view.sendNow({ text: "in doubt", images: [] }, f.cx, false);
  await f.finish();
  const pending = f.view.pending_sends[0];
  pending.at = 1;
  await f.step("idle");
  assert.equal(pending.state, "unconfirmed");
  assert.equal(f.esc(), false);
  f.view.sendNow({ text: "next", images: [] }, f.cx, false);
  await f.finish();
  await f.step("working", "", user("two", "next"));
  assert.deepEqual(f.view.pending_sends, [pending], "a later send has its own receipt");
  let shown = false;
  f.view.toTerminal = () => { shown = true; };
  f.view.W = 1000; f.view.mw = 800;
  const click = (x) => {
    f.view.downAt = { x, at: Date.now() };
    f.view.clicked("resolve|" + pending.at, f.cx);
  };
  click(450); click(821); click(905);
  assert.equal(shown, false);
  assert.deepEqual(f.view.pending_sends, [pending]);
  click(745);
  assert.ok(shown);
  click(855);
  assert.deepEqual(f.view.pending_sends, []);
  console.log("ok   inconclusive delivery persists until dismissed and never consumes a new send");
}
{
  const f = fixture();
  f.view.sendCommand("/run", f.cx);
  await f.finish();
  await f.step("working", "", skill);
  f.failRead = true;
  await f.step("idle", "suggestion");
  assert.equal(f.text, "");
  assert.ok(f.view.readError);
  f.failRead = false;
  await f.step("done", "suggestion", reply);
  assert.equal(f.view.readError, null);
  assert.ok(!f.events.includes("keys t1 ctrl+c"));
  console.log("ok   a failed log read cannot trigger a destructive key");
}
{
  const f = fixture();
  f.fail = true;
  f.view.sendCommand("/compact", f.cx);
  await f.finish();
  assert.equal(f.text, "/compact");
  assert.equal(f.view.pending_sends.length, 0);
  console.log("ok   failed slash command restores the draft without an orphaned spinner");
}
{
  const f = fixture();
  f.view.sendCommand("/run", f.cx);
  await f.finish();
  await f.step("working", "", skill);
  f.screens = [prompt("/plugin:run"), prompt("fresh draft")];
  await f.step("idle", "fresh draft");
  await f.step("idle", "fresh draft");
  assert.equal(f.text, "");
  assert.ok(!f.events.includes("keys t1 ctrl+c"));
  console.log("ok   a prompt edited during a take-back is never cleared on retry");
}
{
  const f = fixture();
  f.view.sendCommand("/run", f.cx);
  await f.finish();
  f.esc();
  await f.finish();
  f.esc();
  await f.finish();
  assert.deepEqual(f.events.filter((e) => e.startsWith("keys")), ["keys t1 esc"]);
  console.log("ok   repeated Esc before the next screen never opens rewind");
}
{
  const f = fixture();
  await f.step("working");
  f.view.sendCommand("/compact", f.cx);
  assert.deepEqual(f.view.queue(), [{ text: "/compact", images: [] }]);
  await f.step("blocked");
  assert.ok(!f.events.some((c) => c.startsWith("send")));
  await f.step("idle");
  await f.finish();
  assert.deepEqual(f.events.filter((c) => c.startsWith("send")), ["send t1 /compact"]);
  assert.equal(f.view.pending_sends[0].submitted, true);
  console.log("ok   queued command waits for the question and takes the normal delivery path");
}
{
  const f = fixture();
  f.view.stop();
  f.view.loop = true;  // Reopened the same session after leaving chat mode.
  f.view.dirty = false;
  f.view.watch = () => { f.view.watching = "dir"; };
  f.view.sess.dir = "dir";
  await f.step("idle", "", user("outside", "sent while chat was hidden"));
  assert.equal(f.view.watching, "dir");
  assert.equal(f.view.rows.at(-1)?.text, "sent while chat was hidden");
  console.log("ok   reopening chat reads missed messages and reattaches the watch");
}
{
  const f = fixture();
  f.paste = deferred();
  f.view.setQueue([{ text: "one" }, { text: "two" }]);
  f.view.handOver();
  f.view.reset("t2");
  f.paste.resolve();
  await turn();
  assert.deepEqual(f.events, ["send t1 one", "send t1 two"]);
  console.log("ok   handing off a queue never sends its second message into a different tab");
}
{
  const f = fixture();
  f.get = deferred();
  f.view.status = f.status = "working";
  f.esc();
  await turn();
  f.view.where.terminal = "t2";
  f.view.reset("t2");
  f.get.resolve();
  await f.finish();
  assert.ok(!f.events.some((e) => /^(interrupt|keys)/.test(e)));
  console.log("ok   terminal switch during stop preflight discards the key");
}
{
  const f = fixture();
  f.view.sendCommand("/run", f.cx);
  await f.finish();
  f.screen = readFileSync(new URL("./fixtures/chat/screen-switch-model.txt", import.meta.url), "utf8");
  f.esc();
  await f.finish();
  assert.ok(!f.events.some((e) => /^(interrupt|keys)/.test(e)));
  console.log("ok   no pending Esc pressed into an unseen model confirmation");
}
{
  const f = fixture();
  f.view.loading = true;
  f.view.sendCommand("/compact", f.cx);
  await f.finish();
  assert.deepEqual(f.events, [], "must not match the new message with a prompt from old history");
  f.view.loading = false;
  await f.step("idle", "", user("previous", "an older prompt"));
  await f.finish();
  assert.equal(f.view.pending_sends[0].position, 1);
  console.log("ok   sending during initial history load waits for the cursor");
}
{
  const f = fixture();
  f.get = deferred();
  f.view.sendCommand("/run", f.cx);
  await turn();
  f.view.keepDraft();
  f.view.reset("t2");
  f.get.resolve();
  await f.finish();
  f.view.reset("t1");
  f.view.takeDraft(f.cx);
  assert.equal(f.text, "/run");
  assert.ok(!f.events.some((e) => e.startsWith("send")));
  console.log("ok   switching tabs during preflight keeps the unsent draft on its own tab");
}
{
  const f = fixture();
  f.view.p.send = { ...send, sendCommand: async () => { throw new Error("adapter failed"); } };
  f.view.sendCommand("/run", f.cx);
  await f.finish();
  assert.equal(f.text, "/run");
  assert.equal(f.view.sendJob, null);
  assert.equal(f.view.pending_sends.length, 0);
  console.log("ok   a rejected adapter promise leaves no stranded job");
}
{
  const f = fixture();
  f.view.status = f.status = "working";
  f.view.setQueue([{ text: "/run", images: [] }]);
  f.view.steerQueued(0, f.cx);
  await f.finish();
  assert.ok(f.events.includes("send t1 /run"));
  console.log("ok   explicitly steering a queued command does not silently requeue it");
}
{
  const f = fixture();
  f.view.sendCommand("/run", f.cx);
  await f.finish();
  await f.step("idle");
  f.view.dirty = true;
  await f.step("idle", "", skill);
  assert.equal(f.view.pending_sends.length, 0);
  assert.equal(f.esc(), false, "late receipts do not keep Esc bound on an idle terminal");
  console.log("ok   a late command receipt retires its unconfirmed bubble");
}
{
  const f = fixture();
  f.view.status = "blocked"; f.view.dialog = { sig: "x" }; f.view.dialogKind = "permission";
  f.view.images = ["picture.png"]; f.text = "[Image 1]";
  f.view.switchInput = () => {};
  f.view.submit(f.cx);
  assert.deepEqual(f.view.images, ["picture.png"]);
  assert.equal(f.view.pending_sends.length, 0);
  console.log("ok   pictures survive an attempted text-only permission reply");
}
{
  const f = fixture();
  f.view.sendCommand("/clear", f.cx);
  await f.finish();
  f.view.p.findSession = async () => ({ id: "two" });
  f.view.sessAt = 0;
  f.view.forget = () => {};
  await f.step("idle");
  assert.equal(f.view.pending_sends.length, 0);
  assert.equal(f.view.sess.id, "two");
  assert.equal(f.esc(), false);
  console.log("ok   /clear starts a new conversation without retaining an old delivery");
}
{
  const f = fixture();
  f.get = deferred(); f.paste = deferred();
  let shown = false;
  f.view.toTerminal = () => { shown = true; };
  f.view.sendCommand("/resume", f.cx);
  await turn();
  assert.equal(shown, false, "a slow preflight cannot switch the tab");
  f.get.resolve();
  await turn();
  assert.ok(f.events.includes("send t1 /resume"));
  assert.ok(shown, "switch as soon as the terminal-only command is dispatched");
  f.paste.resolve();
  await f.finish();
  console.log("ok   terminal-only command switches on dispatch, never on a timer");
}

{
  const f = fixture();
  f.view.sendCommand("/run", f.cx);
  await f.finish();
  f.esc();
  await f.finish();
  await f.step("idle", "/plugin:run", skill);
  assert.equal(f.text, "/run", "Esc can finish before the first working poll");
  assert.equal(f.view.rows.length, 0);
  console.log("ok   a recorded, returned skill after immediate Esc is restored before status arrives");
}

{
  const f = fixture();
  f.view.sendCommand("/run", f.cx);
  await f.finish();
  await f.step("working", "", skill);
  await f.step("idle", "a different draft");
  assert.ok(!f.events.includes("keys t1 ctrl+c"), "don't discard an unrelated terminal draft");
  assert.equal(f.view.rows.length, 1);
  console.log("ok   a different draft is preserved even if it predates both screen reads");
}
