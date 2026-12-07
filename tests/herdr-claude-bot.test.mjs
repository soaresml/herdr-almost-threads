// node tests/herdr-claude-bot.test.mjs
import assert from "node:assert/strict";
import { slug, parseWork, stateOf, sortWork, untracked, RULES, projectsOf, memoryDir, memoryHead, memoryBody, removedOf, purgeTargets, deletable, ago, newest, starterClaude, lookOf, AVATARS, TILES, shortId, isHandle, handleError, termNameOf, archivable, worthReading, openWorkText, timeless, fileTimed, tickPlan, STUCK_READ, WATCH_LOST, keyOf, splitKey, machineOf, bareAddress, native, homeFrom, b64, scanCall, parseScan, listCall, parseList, headsCall, parseHeads, sameText, openWorkText as _owt } from "../threads/mods/herdr-claude-bot/core.js";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("ok  ", name); };

ok("slug", () => { assert.equal(slug("My Bot! 2"), "my-bot-2"); assert.equal(slug("小幫手"), ""); });

const file = "---\r\nid: 12\r\ntitle: \"Fix: the flash\"\r\nstatus: needs_you\r\nproject: C:/code/x\r\nworkers: [w12-fix, \"t41\"]\r\n---\r\n## Question\r\nShip it?\r\n- Yes\r\n- Later\r\n\r\n## Result\r\nTests pass\r\n## Log\r\n- 20:31: started\r\n";
ok("work item", () => {
  const w = parseWork(file, "C:/a/012-x.md");
  assert.equal(w.title, "Fix: the flash");
  assert.deepEqual(w.workers, ["w12-fix", "t41"]);
  assert.equal(w.question, "Ship it?");
  assert.deepEqual(w.options, ["Yes", "Later"]);
  assert.equal(w.result, "Tests pass");
});
ok("not a work item", () => { assert.equal(parseWork("hello", "a.md"), null); assert.equal(parseWork("---\nid: 1\n---\n", "a.md"), null); });

const item = (o) => ({ id: "1", status: "working", workers: ["a"], waiting_for: "", result: "", ...o });
ok("states follow what runs", () => {
  const none = new Map();
  assert.equal(stateOf(item({}), new Map([["a", "working"]]), false), "working");
  assert.equal(stateOf(item({}), none, false), "stalled");
  assert.equal(stateOf(item({}), none, true), "working");
  assert.equal(stateOf(item({}), new Map([["a", "idle"]]), false), "stalled");
  assert.equal(stateOf(item({}), new Map([["a", "blocked"]]), false), "needs_you");
  assert.equal(stateOf(item({ status: "waiting" }), none, false), "stalled");
  assert.equal(stateOf(item({ status: "waiting", waiting_for: "CI" }), none, false), "waiting");
  assert.equal(stateOf(item({ status: "done" }), none, false), "unchecked");
  assert.equal(stateOf(item({ status: "done", result: "x" }), none, false), "done");
});
ok("order", () => assert.deepEqual(sortWork([{ id: 1, state: "done" }, { id: 2, state: "working" }, { id: 3, state: "needs_you" }]).map((x) => x.id), [3, 2, 1]));
ok("untracked", () => assert.deepEqual(untracked([{ name: "a", address: "t1" }, { name: "b", address: "t2" }, { name: null, address: "t3" }], [{ state: "working", workers: ["a", "t3"] }]).map((x) => x.address), ["t2"]));
ok("a finished item's worker is not untracked", () => assert.deepEqual(untracked([{ name: "a", address: "t1" }, { name: "b", address: "t2" }], [{ state: "done", workers: ["a"] }, { state: "canceled", workers: ["t2"] }]), []));
ok("projects", () => assert.deepEqual(projectsOf("# A\r\n## Projects\r\n\r\n- C:\\code\\x\r\n- (none yet)\r\n- /srv/y\r\n\r\n## Limits\r\n- z"), ["C:\\code\\x", "/srv/y"]));
ok("starter CLAUDE.md lists its projects", () => assert.deepEqual(projectsOf(starterClaude({ name: "B", purpose: "", projects: ["C:/a", "/b"], limit: 3 })), ["C:/a", "/b"]));
// As seen on disk: C:\Users\asd88\.zz-cbtest\bots\t1 -> C--Users-asd88--zz-cbtest-bots-t1
ok("auto memory folder", () => {
  assert.equal(memoryDir("C:\\Users\\me", "C:/Users/me/.herdr-claude-bot/bots/b1"), "C:/Users/me/.claude/projects/C--Users-me--herdr-claude-bot-bots-b1/memory");
  assert.equal(memoryDir("/home/me", "/home/me/.herdr-claude-bot/bots/b1"), "/home/me/.claude/projects/-home-me--herdr-claude-bot-bots-b1/memory");
});
ok("memory head", () => {
  const h = memoryHead("---\r\nname: fruit\r\ndescription: \"likes kiwi\"\r\nmetadata:\r\n  type: user\r\n  modified: 2026-12-02T17:19:40.244Z\r\n---\r\nbody\r\n");
  assert.deepEqual(h, { title: "likes kiwi", at: Date.parse("2026-12-02T17:19:40.244Z") });
  assert.deepEqual(memoryHead("---\nname: fruit\n---\n"), { title: "fruit", at: 0 });
  assert.deepEqual(memoryHead("no header"), { title: "", at: 0 });
  // Quotes inside quotes come escaped: the title shows them plain.
  assert.equal(memoryHead('---\ndescription: "what \\"bot 規則\\" means"\n---\n').title, 'what "bot 規則" means');
  assert.equal(memoryHead("---\ndescription: 'it''s fine'\n---\n").title, "it's fine");
});
ok("ago", () => {
  const now = Date.parse("2026-12-04T12:00:00Z"), h = 3600000;
  assert.deepEqual([0, now - 60000, now - 5 * 60000, now - 3 * h, now - 30 * h, now - 4 * 24 * h, now - 20 * 24 * h].map((t) => ago(t, now)),
    ["", "just now", "5m ago", "3h ago", "yesterday", "4d ago", "2w ago"]);
});
ok("newest across sources", () => {
  const got = newest([{ label: "This bot", items: [{ title: "a", at: 5 }, { title: "x", at: 0 }] }, { label: "P", items: [{ title: "b", at: 9 }, { title: "c", at: 1 }] }], 2);
  assert.deepEqual(got.map((i) => `${i.from}:${i.title}`), ["P:b", "This bot:a"]);
});
ok("rules stay short and name the work folder", () => {
  const r = RULES("C:/h/.herdr-claude-bot/bots/b1", [{ project: "C:/code/x", index: "C:/h/.claude/projects/C--code-x/memory/MEMORY.md" }]);
  assert.ok(r.includes("C:/h/.herdr-claude-bot/bots/b1/work/"));
  assert.ok(r.includes("for each piece of work you hand out") && !r.includes("## Log") && !r.includes("done_means"));
  assert.ok(r.includes('hc send <name> "<task>"') && !r.includes("limit of sub-agents"));
  assert.ok(r.includes("-- claude ") && r.includes("-- codex "));
  assert.ok(r.includes("  C:/code/x: C:/h/.claude/projects/C--code-x/memory/MEMORY.md"));
  assert.ok(r.includes("A sub-agent's report is only for checking its work, never for any memory"));
  assert.ok(r.includes("in that project's memory instead") && !r.includes("Never write a project's memory"));
  assert.ok(r.includes("live only in work/") && r.includes("each time one of its sub-agents finishes"));
  assert.ok(r.split("\n").length <= 50);
});
ok("memory body", () => {
  assert.deepEqual(memoryBody("---\r\nname: a\r\nmetadata:\r\n  type: feedback\r\n---\r\n\r\nDo **this**.\r\n\r\n\r\n**Why:** see [[other-one]]\r\n"), { type: "feedback", text: "Do this.\n\nWhy: see other-one" });
  assert.deepEqual(memoryBody("plain"), { type: "", text: "plain" });
  assert.deepEqual(memoryBody(null), { type: "", text: "" });
});
ok("removed bots: names", () => {
  assert.deepEqual(removedOf("rpu83h-1796387469018"), { id: "rpu83h", at: 1796387469018 });
  for (const bad of ["", "README.txt", "rpu83h", "rpu83h-", "RPU83H-1796387469018", "rpu83h-12", "../x-1796387469018", "rpu83h-1796387469018/x", null]) assert.equal(removedOf(bad), null, String(bad));
  // A handle, hyphens and all; and one ending in digits.
  assert.deepEqual(removedOf("ot-lead-1796387469018"), { id: "ot-lead", at: 1796387469018 });
  assert.deepEqual(removedOf("ab-1234567890-1796387469018"), { id: "ab-1234567890", at: 1796387469018 });
  for (const bad of ["ot--lead-1796387469018", "ot-lead--1796387469018", "Ot-lead-1796387469018", "-ot-1796387469018"]) assert.equal(removedOf(bad), null, bad);
});
ok("removed bots: what a delete may touch", () => {
  const h = "C:\\Users\\me", rt = "C:/Users/me/.herdr-claude-bot";
  assert.deepEqual(purgeTargets(h, rt, "ab12cd-1796387469018"), {
    folder: "C:/Users/me/.herdr-claude-bot/trash/ab12cd-1796387469018",
    claude: "C:/Users/me/.claude/projects/C--Users-me--herdr-claude-bot-bots-ab12cd" });
  // Another bot, kept or removed, with the same code: Claude's folder is theirs too.
  assert.equal(purgeTargets(h, rt, "ab12cd-1796387469018", ["xx", "ab12cd"]).claude, null);
  assert.equal(purgeTargets(h, rt, "README.txt"), null);
  assert.equal(purgeTargets(h, "D:/elsewhere", "ab12cd-1796387469018"), null);
  assert.equal(purgeTargets("", rt, "ab12cd-1796387469018"), null);
  const ok2 = (p) => deletable(p, h, rt);
  assert.ok(ok2("C:/Users/me/.herdr-claude-bot/trash/ab12cd-1796387469018"));
  assert.ok(ok2("C:/Users/me/.herdr-claude-bot/trash/ot-lead-1796387469018"));
  assert.ok(ok2("C:/Users/me/.claude/projects/C--Users-me--herdr-claude-bot-bots-ot-lead"));
  assert.equal(purgeTargets(h, rt, "ot-lead-1796387469018").claude, "C:/Users/me/.claude/projects/C--Users-me--herdr-claude-bot-bots-ot-lead");
  assert.ok(ok2("C:\\Users\\me\\.claude\\projects\\C--Users-me--herdr-claude-bot-bots-ab12cd"));
  for (const bad of ["", "C:/Users/me", "C:/Users/me/.herdr-claude-bot", "C:/Users/me/.herdr-claude-bot/trash", "C:/Users/me/.herdr-claude-bot/trash/",
    "C:/Users/me/.herdr-claude-bot/bots/ab12cd", "C:/Users/me/.herdr-claude-bot/trash/ab12cd-1796387469018/..", "C:/Users/me/.herdr-claude-bot/trash/../bots",
    "C:/Users/me/.claude", "C:/Users/me/.claude/projects", "C:/Users/me/.claude/projects/C--Users-me-Desktop-Code-x",
    "C:/Users/me/.claude/projects/C--Users-me--herdr-claude-bot-bots-ab12cd/memory", "D:/x/.herdr-claude-bot/trash/ab12cd-1796387469018"]) assert.ok(!ok2(bad), bad);
});
ok("pictures are plain numbers", () => { assert.equal(AVATARS.length, 16); assert.equal(AVATARS[0], "01"); assert.equal(AVATARS[15], "16"); });
ok("a bot's look", () => {
  assert.deepEqual(lookOf({ avatar: "07", color: "#4fc6c0" }, "x"), { avatar: "07", color: "#4fc6c0" });
  // Nothing set, or a picture the set no longer has: one picked from the id, the same every time.
  const a = lookOf(null, "dev-agent"), b = lookOf({ avatar: "99", color: "red" }, "dev-agent");
  assert.deepEqual(a, b);
  assert.ok(AVATARS.includes(a.avatar) && TILES.includes(a.color));
});
ok("folder codes", () => {
  for (let k = 0; k < 200; k++) assert.match(shortId(), /^[a-hjkmnp-z2-9]{6}$/);
  let x = 0; const seq = () => (x = (x + 0.37) % 1);
  assert.equal(shortId(seq).length, 6);
});
ok("handles", () => {
  for (const good of ["ot-lead", "ab", "a1", "docs-bot-2", "x".repeat(24)]) { assert.equal(handleError(good), null, good); assert.ok(isHandle(good), good); }
  const err = (h, ...a) => handleError(h, ...a);
  assert.equal(err(""), "Give it a handle.");
  assert.equal(err("OT_Lead"), "Use lowercase letters, numbers and - only.");
  assert.equal(err("ot lead"), "Use lowercase letters, numbers and - only.");
  assert.equal(err("專案"), "Use lowercase letters, numbers and - only.");
  assert.equal(err("1bot"), "Start with a letter.");
  assert.equal(err("-bot"), "Start with a letter.");
  assert.equal(err("a"), "2–24 characters.");
  assert.equal(err("x".repeat(25)), "2–24 characters.");
  assert.equal(err("ot--lead"), "No two - in a row.");
  assert.equal(err("ot-"), "Don’t end with -.");
  // Not another bot's folder, removed or not, nor an older bot's terminal name, nor a live terminal's.
  assert.equal(err("rpu83h", ["rpu83h", "bot-rpu83h"]), "Already used by another bot.");
  assert.equal(err("bot-rpu83h", ["rpu83h", "bot-rpu83h"]), "Already used by another bot.");
  assert.equal(err("t1mc", [], ["t1mc", "dev"]), "A running terminal has this name.");
  for (const bad of ["", "a", "ot--lead", "ot-", "1bot", "OT"]) assert.ok(!isHandle(bad), bad);
});
ok("terminal names, old and new", () => {
  // Made before handles: no handle in bot.json, so bot-<code>.
  assert.equal(termNameOf("rpu83h", { name: "專案 Agent" }), "bot-rpu83h");
  assert.equal(termNameOf("rpu83h", null), "bot-rpu83h");
  // Made with one: the handle itself.
  assert.equal(termNameOf("ot-lead", { name: "專案 Agent", handle: "ot-lead" }), "ot-lead");
  // A folder renamed by hand no longer matches its handle: the old form, never another bot's name.
  assert.equal(termNameOf("ot-lead2", { handle: "ot-lead" }), "bot-ot-lead2");
});

const DAY = 24 * 3600 * 1000, now = 100 * DAY;
const w = (file, status) => ({ file: `C:/b/work/${file}`, status });
ok("long-finished items go to the archive, the newest number stays", () => {
  const items = [w("001-a.md", "done"), w("002-b.md", "canceled"), w("003-c.md", "working"), w("004-d.md", "done"), w("005-e.md", "done")];
  const times = new Map([["001-a.md", now - 31 * DAY], ["002-b.md", now - 40 * DAY], ["003-c.md", now - 90 * DAY], ["004-d.md", now - 29 * DAY], ["005-e.md", now - 60 * DAY]]);
  assert.deepEqual(archivable(items, times, now), ["C:/b/work/001-a.md", "C:/b/work/002-b.md"]);
  // No time known: it stays.
  assert.deepEqual(archivable([w("001-a.md", "done"), w("002-b.md", "done")], new Map(), now), []);
});
ok("a memory without modified gets its file's time, asked once", () => {
  const known = { "a.md": memoryHead("---\nname: a\nmodified: 2026-12-01T10:00:00Z\n---\nx"), "b.md": memoryHead("---\nname: b\n---\nx"), "c.md": memoryHead("---\nname: c\n---\nx") };
  assert.deepEqual(timeless(known), ["b.md", "c.md"]);
  fileTimed(known, timeless(known), new Map([["a.md", 1], ["b.md", 5000]]));
  assert.equal(known["a.md"].at, Date.parse("2026-12-01T10:00:00Z"));
  assert.equal(known["b.md"].at, 5000);
  assert.equal(known["c.md"].at, 0);
  // Not asked again until the file is read again (its entry is new then).
  assert.deepEqual(timeless(known), []);
  // Then it counts among the newest memories.
  assert.deepEqual(newest([{ label: "B", items: Object.values(known) }], 5).map((i) => i.title), ["a", "b"]);
});
ok("a new conversation is told its open work items", () => {
  const items = [{ ...w("013-b.md", "waiting"), title: "B" }, { ...w("012-a.md", "working"), title: "A" }, { ...w("011-x.md", "done"), title: "X" }, { ...w("014-c.md", "needs_you"), title: "C" }, { ...w("015-d.md", "canceled"), title: "D" }];
  assert.equal(openWorkText(items), "Open work items in work/ (read an item's file before you go on with it):\n- 012-a.md: A (working)\n- 013-b.md: B (waiting)\n- 014-c.md: C (needs_you)\n");
  assert.equal(openWorkText([{ ...w("011-x.md", "done"), title: "X" }]), "No open work items in work/.\n");
});
ok("the bots' watch reads again only on changes that matter", () => {
  const r = "C:/Users/me/.herdr-claude-bot";
  assert.equal(worthReading(`${r}/bots/x/work/012-a.md`, r), true);
  assert.equal(worthReading(`${r}\\bots\\x\\work\\012-a.md`, r), true);
  assert.equal(worthReading(`${r}/bots/x/bot.json`, r), true);
  assert.equal(worthReading(`${r}/bots/x/CLAUDE.md`, r), true);
  assert.equal(worthReading(`${r}/bots/new-bot`, r), true);
  assert.equal(worthReading(`${r}/bots`, r), true);
  assert.equal(worthReading(`${r}/bots/x/work/shot.png`, r), false);
  assert.equal(worthReading(`${r}/bots/x/work/files/017-report.md`, r), false);
  assert.equal(worthReading(`${r}/bots/x/work/archive/001-a.md`, r), false);
  assert.equal(worthReading(`${r}/bots/x/.claude/settings.local.json`, r), false);
});
// A bot's sub-agent ended, or the bot started again, while a read failed or was left running by a
// copy that closed: the list other mods show (the sidebar's "Working · 1 sub-agent") still follows.
ok("the bots' list follows what runs whatever a read does", () => {
  const now = 1_000_000, read = { now, loadedAt: now - 5000, watcher: Infinity, bots: 1 };
  assert.deepEqual(tickPlan({ ...read }), { publish: true, load: false, watch: false });
  // Reading now (or failing again and again: another copy asked, and it is retried): published all the same.
  assert.deepEqual(tickPlan({ ...read, readingSince: now - 1000, stale: now - 100 }), { publish: true, load: false, watch: false });
  assert.deepEqual(tickPlan({ ...read, stale: now - 100 }), { publish: true, load: true, watch: false });
  // A read whose copy closed never ends: after STUCK_READ it no longer holds the next.
  assert.equal(tickPlan({ ...read, readingSince: now - STUCK_READ - 1, stale: now - 100 }).load, true);
  // Sooner when that copy stopped ticking (a layout reloaded by an install closes the copies while the
  // module stays): read again once it has been quiet for WATCH_LOST, not before.
  assert.equal(tickPlan({ ...read, readingSince: now - 3000, reader: now - 2000, stale: now - 100 }).load, false);
  assert.equal(tickPlan({ ...read, readingSince: now - 15000, reader: now - WATCH_LOST - 1, stale: now - 100 }).load, true);
  assert.equal(tickPlan({ ...read, readingSince: now - 15000, reader: Infinity, stale: now - 100 }).load, false);
  // Nothing read yet: nothing to publish.
  assert.deepEqual(tickPlan({ now, bots: 0 }), { publish: false, load: true, watch: false });
});
ok("the folder watch moves to a copy that ticks when its own stops", () => {
  const now = 1_000_000, read = { now, loadedAt: now - 5000, bots: 2 };
  assert.equal(tickPlan({ ...read, watcher: null }).watch, true);
  assert.equal(tickPlan({ ...read, watcher: Infinity }).watch, false);
  assert.equal(tickPlan({ ...read, watcher: now - 2000 }).watch, false);
  assert.equal(tickPlan({ ...read, watcher: now - WATCH_LOST - 1 }).watch, true);
  assert.equal(tickPlan({ ...read, bots: 0, watcher: null }).watch, false);
});
ok("another machine's bots are read every 30 s, whatever watches here", () => {
  const now = 1_000_000, read = { now, loadedAt: now - 60000, bots: 1, watcher: Infinity };
  assert.equal(tickPlan(read).load, false);
  assert.equal(tickPlan({ ...read, remote: true }).load, true);
  assert.equal(tickPlan({ ...read, remote: true, loadedAt: now - 10000 }).load, false);
});

ok("a bot's key says its machine", () => {
  assert.equal(keyOf(null, "docs-bot"), "docs-bot");
  assert.equal(keyOf("100.105.185.52", "docs-bot"), "100.105.185.52/docs-bot");
  assert.deepEqual(splitKey("100.105.185.52/docs-bot"), { on: "100.105.185.52", name: "docs-bot" });
  assert.deepEqual(splitKey("docs-bot"), { on: null, name: "docs-bot" });
  assert.equal(machineOf("vps/t7"), "vps");
  assert.equal(machineOf("t7"), null);
  assert.equal(bareAddress("vps/t7"), "t7");
  assert.equal(native("C:/a/b", true), "C:\\a\\b");
  assert.equal(native("/a/b", false), "/a/b");
});

ok("a machine's home from what its shell printed", () => {
  assert.equal(homeFrom("C:\\Users\\asd88\r\n"), "C:/Users/asd88");
  assert.equal(homeFrom("/home/can"), "/home/can");
  assert.equal(homeFrom(""), "");
});

ok("base64 of UTF-8 text, as file.write takes it", () => {
  for (const t of ["", "a", "ab", "abc", "One .md file\n", "專案 Agent 🤖", "---\r\nid: 1\r\n"]) assert.equal(b64(t), Buffer.from(t, "utf8").toString("base64"));
});

ok("the scan of a bots' folder, as printed", () => {
  const r = parseScan("\x1eB\ta-bot\n\x1eC\ta-bot\tbot.json\n{\"name\": \"A\"}\n\n\x1eW\ta-bot\t001-x.md\n\x1eC\ta-bot\twork/001-x.md\n---\r\nB\tnot a mark\r\n\x1eW\ta-bot\tREADME.txt\r\n\x1eB\tempty\n\x1eT\told-1700000000000\n\x1eC\ttrash/old-1700000000000\tbot.json\n{}\n");
  assert.deepEqual([...r.bots.keys()], ["a-bot", "empty"]);
  assert.deepEqual(r.bots.get("a-bot"), ["001-x.md", "README.txt"]);
  assert.deepEqual(r.bots.get("empty"), []);
  assert.deepEqual(r.trash, ["old-1700000000000"]);
  assert.equal(r.texts.get("a-bot/bot.json"), '{"name": "A"}');
  assert.equal(r.texts.get("a-bot/work/001-x.md"), "---\nB\tnot a mark");
  assert.equal(r.texts.get("trash/old-1700000000000/bot.json"), "{}");
  assert.equal(r.texts.has("a-bot/CLAUDE.md"), false);
  assert.ok(sameText("a\r\nb\r\n", "a\nb\n\n"));
  assert.ok(!sameText(null, "x"));
  assert.ok(!sameText("a\n", "b\n"));
  assert.deepEqual(parseList("D\t0\na.md\nb.md\nD\t2\n", 3), [["a.md", "b.md"], null, []]);
  const h = parseHeads("\x1eD\t1\n\x1eF\t1700000000000\ta.md\n---\nname: a\n---\n\x1eF\t5\tb.md\nD\t0\n\x1eD\t9\n\x1eF\t1\tx.md\n", 2);
  assert.equal(h[0], null);
  assert.deepEqual(h[1].get("a.md"), { at: 1700000000000, text: "---\nname: a\n---" });
  assert.deepEqual(h[1].get("b.md"), { at: 5, text: "D\t0" });
  assert.equal(h[1].size, 2);
});

// The program calls themselves, on a folder made for it: PowerShell on Windows, sh where there is one.
const sh = process.platform === "win32" ? ["C:/Program Files/Git/bin/sh.exe"].find(existsSync) : "sh";
const shells = [...(process.platform === "win32" ? [true] : []), ...(sh ? [false] : [])];
for (const windows of shells) ok(`the scan and list calls run (${windows ? "PowerShell" : "sh"})`, () => {
  const root = mkdtempSync(`${tmpdir()}/hcb-`).replace(/\\/g, "/");
  try {
    mkdirSync(`${root}/bots/a-bot/work/archive`, { recursive: true });
    writeFileSync(`${root}/bots/a-bot/work/001-x.md`, "x");
    writeFileSync(`${root}/bots/a-bot/bot.json`, '{ "name": "專案 A" }\n');
    writeFileSync(`${root}/bots/a-bot/CLAUDE.md`, "# A\r\n\r\n## Projects\r\n");
    writeFileSync(`${root}/bots/a-bot/work/002-y.md`, "---\ntitle: Y\n---\n## Result\nno newline at the end");
    writeFileSync(`${root}/bots/a-bot/work/notes.txt`, "not read");
    mkdirSync(`${root}/bots/a-bot/.claude`, { recursive: true });
    writeFileSync(`${root}/bots/a-bot/.claude/open-work.txt`, "No open work items in work/.\n");
    mkdirSync(`${root}/bots/new-bot`, { recursive: true });
    mkdirSync(`${root}/trash/gone-1700000000000`, { recursive: true });
    writeFileSync(`${root}/trash/gone-1700000000000/bot.json`, '{"name":"Gone"}');
    const go = ([cmd, args]) => spawnSync(windows ? cmd : sh, args, { encoding: "utf8" });
    const r = parseScan(go(scanCall(root, windows)).stdout);
    assert.deepEqual([...r.bots.keys()].sort(), ["a-bot", "new-bot"]);
    assert.deepEqual(r.bots.get("a-bot").sort(), ["001-x.md", "002-y.md", "notes.txt"]);
    assert.deepEqual(r.trash, ["gone-1700000000000"]);
    // Every file a read needs, from the same call; .md work files only.
    assert.equal(JSON.parse(r.texts.get("a-bot/bot.json")).name, "專案 A");
    assert.equal(r.texts.get("a-bot/CLAUDE.md"), "# A\n\n## Projects");
    assert.equal(r.texts.get("a-bot/work/001-x.md"), "x");
    assert.equal(r.texts.get("a-bot/work/002-y.md"), "---\ntitle: Y\n---\n## Result\nno newline at the end");
    assert.equal(r.texts.has("a-bot/work/notes.txt"), false);
    assert.ok(sameText(r.texts.get("a-bot/.claude/open-work.txt"), _owt([])));
    assert.equal(r.texts.has("new-bot/bot.json"), false);
    assert.equal(r.texts.get("trash/gone-1700000000000/bot.json"), '{"name":"Gone"}');
    const l = parseList(go(listCall([`${root}/bots/a-bot/work`, `${root}/nowhere`, `${root}/trash`], windows)).stdout, 3);
    assert.deepEqual(l[0].sort(), ["001-x.md", "002-y.md", "archive", "notes.txt"]);
    assert.equal(l[1], null);
    assert.deepEqual(l[2], ["gone-1700000000000"]);
    // Memory folders in one call: each .md file's time and first 40 lines; nothing for a missing folder.
    mkdirSync(`${root}/mem`, { recursive: true });
    writeFileSync(`${root}/mem/a.md`, "---\nname: a\ndescription: 中文的記憶\n---\nbody\n");
    writeFileSync(`${root}/mem/MEMORY.md`, "- [a](a.md)");
    writeFileSync(`${root}/mem/no-end.md`, Array.from({ length: 60 }, (_, i) => `line ${i}`).join("\n"));
    writeFileSync(`${root}/mem/skip.txt`, "x");
    const h = parseHeads(go(headsCall([`${root}/nowhere`, `${root}/mem`], windows)).stdout, 2);
    assert.equal(h[0], null);
    assert.deepEqual([...h[1].keys()].sort(), ["MEMORY.md", "a.md", "no-end.md"]);
    assert.match(h[1].get("a.md").text, /^---\nname: a\ndescription: 中文的記憶\n---\nbody/);
    assert.ok(h[1].get("a.md").at > 1_600_000_000_000);
    assert.equal(h[1].get("no-end.md").text.split("\n").filter(Boolean).length, 40);
    assert.equal(h[1].get("MEMORY.md").text.trim(), "- [a](a.md)");
    // No bots' folder yet: nothing, and no error.
    const none = go(scanCall(`${root}/nowhere`, windows));
    assert.equal(none.status, 0);
    assert.equal(parseScan(none.stdout).bots.size, 0);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
console.log(`\n${n} passed`);
