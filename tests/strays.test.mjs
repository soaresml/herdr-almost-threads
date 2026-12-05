// Tests for threads/shared/strays.js (no Herdr needed): node tests/strays.test.mjs
import assert from "node:assert/strict";
import { placeAll, strayReason, commandLine, listRows, machineOfAddress, STRAYS } from "../threads/shared/strays.js";

let n = 0, failed = 0;
function ok(name, fn) {
  n++;
  try { fn(); console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}\n     ${e.message.split("\n").join("\n     ")}`); }
}

const L = STRAYS.label;
const t = (address, parent = null, more = {}) => ({ address, parent, labels: {}, agent: true, state: "live", ...more });
// The world: tab A holds lead t1 (a pane), tab B holds t9. `tabs` names them for "where".
const world = (terms, gone = {}, extra = {}) => placeAll({
  terms, gone,
  paneTab: new Map([["t1", "A"], ["t9", "B"], ...(extra.panes ?? [])]),
  tabs: new Map([["A", "proj / 1"], ["B", "Bots / Agent"], ...(extra.tabs ?? [])]),
  down: extra.down ?? new Set(),
});

ok("a sub-agent under a live chain is in its tab, and its home is written", () => {
  const r = world([t("t1"), t("t2", "t1"), t("t3", "t2")]);
  assert.deepEqual([...r.subs.keys()], ["t2", "t3"]);
  assert.equal(r.subs.get("t3").tab, "A");
  assert.deepEqual([...r.homes], [["t2", "A"], ["t3", "A"]]);
  assert.equal(r.strays.length, 0);
});
ok("a home already written isn't written again", () => {
  const r = world([t("t1"), t("t2", "t1", { labels: { [L]: "A" } })]);
  assert.equal(r.homes.size, 0);
});
ok("chain broken: nothing moves until the gap is confirmed gone", () => {
  const r = world([t("t2", "t0", { labels: { [L]: "A" } })]);
  assert.equal(r.subs.size, 0);
  assert.deepEqual([...r.missing], ["t0"]);
  assert.equal(r.strays.length, 0);
});
ok("confirmed gone: back in its home tab, marked parent ended", () => {
  const r = world([t("t2", "t0", { labels: { [L]: "A" } })], { t0: 500 });
  assert.deepEqual(r.subs.get("t2"), { tab: "A", orphan: true, missing: "t0", since: 500 });
  assert.equal(r.missing.size, 0);
});
ok("orphan of an orphan: both home, only the top one says parent ended", () => {
  const r = world([t("t2", "t0", { labels: { [L]: "A" } }), t("t3", "t2", { labels: { [L]: "A" } })], { t0: 1 });
  assert.equal(r.subs.get("t2").orphan, true);
  assert.equal(r.subs.get("t3").orphan, false);
  assert.equal(r.subs.get("t3").tab, "A");
});
ok("a child without its own label goes home with its ancestor's", () => {
  const r = world([t("t2", "t0", { labels: { [L]: "B" } }), t("t3", "t2")], { t0: 1 });
  assert.equal(r.subs.get("t3").tab, "B");
});
ok("whole chain gone, no home: a stray, with what hangs under it counted", () => {
  const r = world([t("t2", "t0"), t("t3", "t2"), t("t4", "t3", { agent: false })], { t0: 9 });
  assert.deepEqual(r.strays, [{ address: "t2", agent: true, missing: "t0", since: 9, reason: "parent", under: 2 }]);
  assert.equal(r.subs.size, 0);
});
ok("home tab closed: a stray that says its tab was closed", () => {
  const r = world([t("t2", "t0", { labels: { [L]: "Z" } })], { t0: 3 });
  assert.equal(r.strays[0].reason, "tab");
});
ok("Herdr's where label: used when exactly one tab has that name", () => {
  const one = world([t("t2", "t0", { labels: { where: "Bots / Agent" } })], { t0: 1 });
  assert.equal(one.subs.get("t2").tab, "B");
  const two = world([t("t2", "t0", { labels: { where: "proj / 1" } })], { t0: 1 }, { tabs: [["C", "proj / 1"]] });
  assert.equal(two.subs.size, 0);
  assert.equal(two.strays.length, 1);
});
ok("a loop in the parents: no tab, no stray, no hang", () => {
  const r = world([t("t2", "t3"), t("t3", "t2")]);
  assert.equal(r.subs.size, 0);
  assert.equal(r.strays.length, 0);
  assert.equal(r.missing.size, 0);
});
ok("not agents: a server, a command or a shell whose parent ended is listed too, marked", () => {
  const r = world([t("t2", "t0", { agent: false })], { t0: 1 });
  assert.deepEqual(r.strays, [{ address: "t2", agent: false, missing: "t0", since: 1, reason: "parent", under: 0 }]);
});
ok("not agents: waits for the gap like an agent does", () => {
  const r = world([t("t2", "t0", { agent: false })]);
  assert.equal(r.strays.length, 0);
  assert.deepEqual([...r.missing], ["t0"]);
});
ok("not agents with a pane, or never with a parent (--no-parent, outside Herdr): never listed", () => {
  const r = world([t("t2", "t0", { agent: false }), t("t3", null, { agent: false }), t("t4", null, { agent: false, labels: { [L]: "Z" } })], { t0: 1 }, { panes: [["t2", "A"]] });
  assert.equal(r.strays.length + r.subs.size + r.missing.size, 0);
});
ok("not agents with a home tab go home, not into the list", () => {
  const r = world([t("t2", "t0", { agent: false, labels: { [L]: "B" } })], { t0: 1 });
  assert.equal(r.subs.get("t2").tab, "B");
  assert.equal(r.strays.length, 0);
});
ok("an agent under a lost server is listed itself; the server counts it under it", () => {
  const r = world([t("t2", "t0", { agent: false }), t("t3", "t2")], { t0: 1 });
  assert.deepEqual(r.strays.map((s) => [s.address, s.agent, s.under]), [["t2", false, 1], ["t3", true, 0]]);
});
ok("a server under a lost agent counts under it, not listed", () => {
  const r = world([t("t2", "t0"), t("t3", "t2", { agent: false })], { t0: 1 });
  assert.deepEqual(r.strays.map((s) => [s.address, s.under]), [["t2", 1]]);
});
ok("started outside Herdr (no parent): never a stray", () => {
  const r = world([t("t2"), t("t3", null, { labels: { [L]: "Z" } })], {});
  assert.equal(r.strays.length + r.subs.size + r.missing.size, 0);
});
ok("under a live ancestor without a pane (a background root): left alone", () => {
  const r = world([t("t2"), t("t3", "t2")]);
  assert.equal(r.subs.size + r.strays.length + r.missing.size, 0);
});
ok("another machine that is down: its terminals are left as they are", () => {
  const r = world([t("box/t2", "box/t0")], { "box/t0": 1 }, { down: new Set(["box"]) });
  assert.equal(r.strays.length + r.subs.size + r.missing.size, 0);
  assert.equal(machineOfAddress("box/t2"), "box");
  assert.equal(machineOfAddress("t2"), null);
});
ok("ended terminals and duplicates count once", () => {
  const r = world([t("t2", "t0"), t("t2", "t0"), t("t5", "t0", { state: "finished" })], { t0: 1 });
  assert.deepEqual(r.strays.map((s) => s.address), ["t2"]);
});
ok("terminals Herdr itself shows (its labels) are left to it", () => {
  const r = world([t("t2", "t0", { labels: { "herdr.tab": "A" } })], { t0: 1 });
  assert.equal(r.strays.length + r.subs.size, 0);
});
ok("parent ended but still on record: in its tab through the chain, marked, no wait", () => {
  const r = world([t("t1"), t("t2", "t1", { state: "finished", finished_ms: 7 }), t("t3", "t2")]);
  assert.deepEqual(r.subs.get("t3"), { tab: "A", orphan: true, missing: "t2", since: 7 });
  assert.equal(r.missing.size, 0);
});
ok("ended on record and no pane above: home without waiting for confirmation", () => {
  const r = world([t("t2", null, { state: "finished", finished_ms: 4 }), t("t3", "t2", { labels: { [L]: "B" } })]);
  assert.deepEqual(r.subs.get("t3"), { tab: "B", orphan: true, missing: "t2", since: 4 });
  const s = world([t("t2", null, { state: "finished", finished_ms: 4 }), t("t3", "t2")]);
  assert.deepEqual(s.strays.map((x) => [x.address, x.since]), [["t3", 4]]);
});
ok("a live and an ended record of one address: the live one wins", () => {
  const r = world([t("t1"), t("t2", "t1", { state: "finished" }), t("t2", "t1"), t("t3", "t2")]);
  assert.equal(r.subs.get("t3").orphan, false);
});
ok("newest loss first", () => {
  const r = world([t("t2", "t0"), t("t3", "t8"), t("t4", "t7")], { t0: 1, t8: 30, t7: 20 });
  assert.deepEqual(r.strays.map((s) => s.address), ["t3", "t4", "t2"]);
});
ok("what each row says", () => {
  assert.equal(strayReason({ reason: "parent", missing: "box/t1mc" }, "4m"), "its parent t1mc ended 4m ago");
  assert.equal(strayReason({ reason: "tab", missing: "t1" }, "now"), "its tab was closed just now");
  assert.equal(strayReason({ reason: "parent", missing: "t1" }, ""), "its parent t1 ended");
});
ok("the list: one being ended keeps its place, even once a read no longer has it", () => {
  const a = { address: "t2" }, b = { address: "t3" }, c = { address: "t4" };
  const held = new Map([["t3", b]]);
  assert.deepEqual(listRows([a, b, c], { held }).map((s) => s.address), ["t2", "t3", "t4"]);
  assert.deepEqual(listRows([a, c], { held, order: ["t2", "t3", "t4"] }).map((s) => s.address), ["t2", "t3", "t4"]);
});
ok("the list: once folded it stays out, even if a later read still has it", () => {
  const rows = [{ address: "t2" }, { address: "t3" }];
  assert.deepEqual(listRows(rows, { done: new Set(["t3"]) }).map((s) => s.address), ["t2"]);
});
ok("the list: the others keep their order from the press; new ones come after them", () => {
  const rows = [{ address: "t9" }, { address: "t4" }, { address: "t2" }]; // t9 is new, t4 moved up
  assert.deepEqual(listRows(rows, { order: ["t2", "t3", "t4"], done: new Set(["t3"]) }).map((s) => s.address), ["t2", "t4", "t9"]);
});
ok("the list: with nothing pressed it is strays.js's own", () => {
  const rows = [{ address: "t3" }, { address: "t2" }];
  assert.deepEqual(listRows(rows), rows);
});
ok("what a terminal runs, as one line", () => {
  assert.equal(commandLine(["npm", "run", "dev"]), "npm run dev");
  assert.equal(commandLine(["node", "my server.js"]), 'node "my server.js"');
  assert.equal(commandLine(null), "");
  assert.equal(commandLine(["python", "-m", "http.server", "8000", "--directory", "C:/a/long/folder"], 24), "python -m http.server 8\u2026");
});

console.log(`\n${n - failed}/${n} passed`);
if (failed) process.exit(1);
