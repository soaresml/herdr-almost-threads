// node tests/herdr-claude-bot.test.mjs
import assert from "node:assert/strict";
import { owners, approver, askText, clickOf, approvalOf, parseSessions, parseChats, syncChats, freeTermName, chatLabel, freeNum, mainName, chatTitle, oneEach, tidyChats, settleChats, startedChat, mainTermOf, resumeOf, runningSessions, ownWorkers, chatOfItem, sameNumbers, sessionHook, openWorkHook, openWorkOwners, mainStart, chatsBack, forgetChat, isAccepted, setAccepted, acceptStamp, overlayMarks, botNote, faceDot, timesCall, parseTimes, parseMade, chatOfMade, workHook, base, linkCandidates, pathPlaces, linkedHtml, gitCall, parseGit, webOf, typedCall, lastTyped, tasksSeen, unread, newRows, seenNow } from "../threads/mods/herdr-claude-bot/core.js";
import { parseHcMachines, botPath, harnessOf, programOf, hermesHomeOf, hermesMemDir, parseCronJobs, until, hermesArgv, withRules, personaOf, RULES_HERMES, slug, parseWork, stateOf, sortWork, untracked, RULES, projectsOf, memoryDir, memoryHead, memoryBody, removedOf, purgeTargets, deletable, ago, newest, starterClaude, lookOf, AVATARS, TILES, shortId, isHandle, handleError, termNameOf, archivable, worthReading, openWorkText, memoryEntry, memorySig, memNews, memSeen, newsText, toRead, fullTime, tickPlan, STUCK_READ, WATCH_LOST, STALE_HOLD, takesRead, inFlight, cleanCache, keyOf, splitKey, machineOf, bareAddress, native, homeFrom, b64, scanCall, parseScan, listCall, parseList, headsCall, parseHeads, sameText, openWorkText as _owt } from "../threads/mods/herdr-claude-bot/core.js";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync, readdirSync, statSync, utimesSync } from "node:fs";
import { WORK_SH } from "../threads/mods/herdr-claude-bot/work.js";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";

let n = 0;
const failed = [];
// Every test runs; the failures are listed at the end.
const ok = (name, fn) => { try { fn(); n++; console.log("ok  ", name); } catch (e) { failed.push(name); console.log("FAIL", name, "\n", e?.stack ?? e); } };

ok("slug", () => { assert.equal(slug("My Bot! 2"), "my-bot-2"); assert.equal(slug("小幫手"), ""); });

const file = "---\r\nid: 12\r\ntitle: \"Fix: the flash\"\r\nstatus: needs_you\r\nproject: C:/code/x\r\nworkers: [w12-fix, \"t41\"]\r\n---\r\n## Question\r\nShip it?\r\n- Yes\r\n- Later\r\n\r\n## Result\r\nTests pass\r\n## Log\r\n- 20:31: started\r\n";
ok("work item", () => {
  const w = parseWork(file, "C:/a/012-x.md");
  assert.equal(w.title, "Fix: the flash");
  assert.deepEqual(w.workers, ["w12-fix", "t41"]);
  // The whole Question, lines as written: the card shows it (no answer buttons).
  assert.equal(w.question, "Ship it?\n- Yes\n- Later");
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
  assert.equal(stateOf(item({ status: "done", result: "x", checked: true }), none, false), "done");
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
ok("ago: relative within 7 days, then the date (its year only in another year)", () => {
  const now = new Date(2026, 11, 8, 14, 32).getTime(), h = 3600000;
  assert.deepEqual([0, now - 60000, now - 5 * 60000, now - 3 * h, now - 30 * h, now - 6 * 24 * h, now - 7 * 24 * h, new Date(2026, 0, 3).getTime(), new Date(2025, 11, 1).getTime()].map((t) => ago(t, now)),
    ["", "just now", "5m ago", "3h ago", "1d ago", "6d ago", "12/1", "1/3", "2025/12/1"]);
  assert.equal(fullTime(now), "2026-12-08 14:32");
  assert.equal(fullTime(new Date(2026, 0, 3, 9, 5).getTime()), "2026-01-03 09:05");
  assert.equal(fullTime(0), "");
});
ok("newest across sources", () => {
  const got = newest([{ label: "This bot", items: [{ title: "a", at: 5 }, { title: "x", at: 0 }] }, { label: "P", items: [{ title: "b", at: 9 }, { title: "c", at: 1 }] }], 2);
  assert.deepEqual(got.map((i) => `${i.from}:${i.title}`), ["P:b", "This bot:a"]);
});
ok("rules stay short and name the work folder", () => {
  const r = RULES("C:/h/.herdr-claude-bot/bots/b1", [{ project: "C:/code/x", index: "C:/h/.claude/projects/C--code-x/memory/MEMORY.md" }]);
  assert.ok(r.includes("C:/h/.herdr-claude-bot/bots/b1/work/"));
  assert.ok(r.includes("Each piece of work you hand out has a file") && !r.includes("## Log") && !r.includes("done_means"));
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
ok("pictures are plain numbers", () => { assert.equal(AVATARS.length, 17); assert.equal(AVATARS[0], "01"); assert.equal(AVATARS[16], "17"); });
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
const w = (file, status) => ({ file: `C:/b/work/${file}`, status, checked: true });
ok("long-finished items go to the archive, the newest number stays", () => {
  const items = [w("001-a.md", "done"), w("002-b.md", "canceled"), w("003-c.md", "working"), w("004-d.md", "done"), w("005-e.md", "done")];
  const times = new Map([["001-a.md", now - 31 * DAY], ["002-b.md", now - 40 * DAY], ["003-c.md", now - 90 * DAY], ["004-d.md", now - 29 * DAY], ["005-e.md", now - 60 * DAY]]);
  assert.deepEqual(archivable(items, times, now), ["C:/b/work/001-a.md", "C:/b/work/002-b.md"]);
  // No time known: it stays.
  assert.deepEqual(archivable([w("001-a.md", "done"), w("002-b.md", "done")], new Map(), now), []);
});
ok("a memory's time: the newer of its file's and its header's modified", () => {
  const at = Date.parse("2026-12-01T10:00:00Z");
  const a = memoryEntry("---\nname: a\nmodified: 2026-12-01T10:00:00Z\n---\nx", at - 5000);
  assert.deepEqual([a.title, a.at, a.mtime], ["a", at, at - 5000]);
  assert.equal(memoryEntry("---\nname: a\nmodified: 2026-12-01T10:00:00Z\n---\nx", at + 5000).at, at + 5000);
  assert.equal(memoryEntry("---\nname: b\n---\nx", 5000).at, 5000);
  assert.equal(memoryEntry("---\nname: c\n---\nx", 0).at, 0);
  // Its content's sum: the same for the same text (line ends aside), another for another.
  assert.equal(memorySig("a\r\nb"), memorySig("a\nb"));
  assert.notEqual(memorySig("a\nb"), memorySig("a\nc"));
  assert.equal(memoryEntry("x", 1).sig, memorySig("x"));
  assert.equal(memoryEntry("x", 1, "abc").sig, "abc");
  assert.deepEqual(newest([{ label: "B", items: [a, memoryEntry("---\nname: b\n---\n", at + 1)] }], 5).map((i) => i.title), ["b", "a"]);
});
ok("memory: an edited file is read again, so its title follows (the bug: a title left as it was)", () => {
  const known = { "a.md": memoryEntry("---\ndescription: Old title\n---\n", 100), "b.md": memoryEntry("---\ndescription: B\n---\n", 200) };
  // Nothing changed: nothing read.
  assert.deepEqual(toRead(known, ["a.md", "b.md"], new Map([["a.md", 100], ["b.md", 200]])), []);
  // a.md edited while nothing watched it (the tab closed): its time moved, it is read again.
  assert.deepEqual(toRead(known, ["a.md", "b.md"], new Map([["a.md", 900], ["b.md", 200]])), ["a.md"]);
  known["a.md"] = memoryEntry("---\ndescription: New title\n---\n", 900);
  assert.equal(known["a.md"].title, "New title");
  // A new file; one a watch reported; everything (the folder reported); times not known: only new ones.
  assert.deepEqual(toRead(known, ["a.md", "b.md", "c.md"], new Map([["a.md", 900], ["b.md", 200]])), ["c.md"]);
  assert.deepEqual(toRead(known, ["a.md", "b.md"], new Map([["a.md", 900], ["b.md", 200]]), new Set(["b.md"])), ["b.md"]);
  assert.deepEqual(toRead(known, ["a.md", "b.md"], null, new Set(), true), ["a.md", "b.md"]);
  assert.deepEqual(toRead(known, ["a.md", "b.md", "c.md"], null), ["c.md"]);
  // From before sums were kept: read once more.
  assert.deepEqual(toRead({ "a.md": { title: "x", at: 1 } }, ["a.md"], new Map([["a.md", 1]])), ["a.md"]);
});
ok("memory news: new, edited, unchanged; a file only written again or touched is not news", () => {
  const now = (o) => new Map(Object.entries(o).map(([f, [sig, at]]) => [f, { sig, at }]));
  const seen = memSeen(now({ "m/a.md": ["s1", 100], "m/b.md": ["s2", 200] }));
  assert.deepEqual(seen, { "m/a.md": "s1", "m/b.md": "s2" });
  const later = now({ "m/a.md": ["s1", 900], "m/b.md": ["s3", 950], "m/c.md": ["s4", 990] }); // a touched, b edited, c new
  assert.deepEqual([...memNews(seen, later)], [["m/b.md", "edited"], ["m/c.md", "new"]]);
  assert.equal(unread("mem", seen, later), true);
  assert.equal(unread("mem", seen, now({ "m/a.md": ["s1", 900], "m/b.md": ["s2", 200] })), false);
  assert.deepEqual(newRows("mem", seen, later), ["m/b.md", "m/c.md"]);
  // Never seen: nothing is news. Seen before edits counted (the newest time seen): what is newer is new.
  assert.equal(memNews(undefined, later).size, 0);
  assert.deepEqual([...memNews(920, later)], [["m/b.md", "new"], ["m/c.md", "new"]]);
  assert.equal(newsText(["new", "edited", "edited", "new", "edited"]), "2 new, 3 edited");
  assert.equal(newsText(["edited"]), "1 edited");
  assert.equal(newsText(new Map([["x", "new"]]).values()), "1 new");
  assert.equal(newsText([]), "");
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
  // As a folder watch gives them on Windows: \\?\ before the path (before, every change read all again).
  assert.equal(worthReading("\\\\?\\C:\\Users\\me\\.herdr-claude-bot\\bots\\x\\.claude\\open-work-owners.txt", "C:/Users/me/.herdr-claude-bot"), false);
  assert.equal(worthReading("\\\\?\\C:\\Users\\me\\.herdr-claude-bot\\bots\\x\\work\\012-a.md", "C:/Users/me/.herdr-claude-bot"), true);
  // The session hook's file: a /clear in the bot's own conversation changes what a start resumes.
  assert.equal(worthReading(`${r}/bots/x/.claude/sessions.txt`, r), true);
  assert.equal(worthReading(`${r}/bots/x/.claude/chats.json`, r), false);
});
// A bot's sub-agent ended, or the bot started again, while a read failed or was left running by a
// copy that closed: the list other mods show (the sidebar's "Working · 1 sub-agent") still follows.
ok("the bots' list follows what runs whatever a read does", () => {
  const now = 1_000_000, read = { now, loadedAt: now - 5000, watcher: Infinity, bots: 1 };
  assert.deepEqual(tickPlan({ ...read }), { publish: true, load: false, watch: false });
  // Reading now (or failing again and again: another copy asked, and it is retried): published all the same.
  assert.deepEqual(tickPlan({ ...read, readingSince: now - 1000 }), { publish: true, load: false, watch: false });
  // Another copy changed the files (a chat taken off the list): what this one holds is older than what
  // that one published, so it waits for its own read, at most STALE_HOLD.
  assert.deepEqual(tickPlan({ ...read, stale: now - 100 }), { publish: false, load: true, watch: false });
  assert.deepEqual(tickPlan({ ...read, readingSince: now - 1000, stale: now - 100 }), { publish: false, load: false, watch: false });
  assert.equal(tickPlan({ ...read, loadedAt: now - 50, stale: now - 100 }).publish, true);
  assert.deepEqual(tickPlan({ ...read, loadedAt: now - 30000, readingSince: now - 20000, stale: now - STALE_HOLD - 1 }), { publish: true, load: false, watch: false });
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
ok("a read goes over the list unless one begun later did, not only the latest read", () => {
  assert.equal(takesRead(undefined, 100), true);
  assert.equal(takesRead(100, 200), true);
  assert.equal(takesRead(200, 100), false);
  // Read 1 begins, then read 2 (by a menu that closed: it never ends): read 1 still goes over the
  // list, so a dialog waiting for its bot gets it.
  const took = new Map(), take = (began) => { if (!takesRead(took.get(""), began)) return false; took.set("", began); return true; };
  assert.equal(take(100), true);
  // Read 2 ending after it (it did end): its bots are newer, taken; read 1 coming last is not.
  assert.equal(take(200), true);
  assert.equal(take(100), false);
});
ok("the folder watch moves to a copy that ticks when its own stops", () => {
  const now = 1_000_000, read = { now, loadedAt: now - 5000, bots: 2 };
  assert.equal(tickPlan({ ...read, watcher: null }).watch, true);
  assert.equal(tickPlan({ ...read, watcher: Infinity }).watch, false);
  assert.equal(tickPlan({ ...read, watcher: now - 2000 }).watch, false);
  assert.equal(tickPlan({ ...read, watcher: now - WATCH_LOST - 1 }).watch, true);
  assert.equal(tickPlan({ ...read, bots: 0, watcher: null }).watch, false);
});
ok("state files cut short or edited by hand keep only what has the right kind", () => {
  // memory.json: anything at all, the panel gets plain objects.
  for (const j of [null, 5, "x", [], {}, { dirs: "x", dots: 3 }, { dirs: { a: "x", b: [] }, dots: { bot: "x", b2: [] } }]) assert.deepEqual(cleanCache(j), { dirs: {}, dots: {} });
  assert.deepEqual(cleanCache({ dirs: { "C:/m": { "a.md": { title: "A", at: 5, mtime: 4, sig: "z" }, "b.md": { title: 7, at: "x" }, "c.md": "junk" } }, seen: 99,
    dots: { bot: { tasks: { "001.md": "done", "002.md": 5 }, mem: 1700 }, b2: { tasks: "x", mem: { f: "s", g: null } } } }),
    { dirs: { "C:/m": { "a.md": { title: "A", at: 5, mtime: 4, sig: "z" }, "b.md": { title: "", at: 0, mtime: 0 } } },
      dots: { bot: { tasks: { "001.md": "done" }, mem: 1700 }, b2: { mem: { f: "s" } } } });
  // chats.json: a chat without an id goes; what is drawn is text.
  const c = parseChats('{"chats":[null,1,{"id":{}},{"id":"c1","title":5,"session":7,"term":["t"],"open":"yes","at":"z","num":"2"},{"id":"c2","title":"T","session":"s2","term":"t3","open":true,"at":4,"num":3}],"workers":{"w":"main","x":5,"y":null}}');
  assert.deepEqual(c.chats, [{ id: "c1", title: "5", session: "7", term: "", name: "", num: 0, open: false, at: 0 }, { id: "c2", title: "T", session: "s2", term: "t3", name: "", num: 3, open: true, at: 4 }]);
  assert.deepEqual(c.workers, { w: "main" });
  for (const t of [null, "", "{", "[]", "42", '{"chats":"x","workers":[1]}']) assert.deepEqual(parseChats(t), { chats: [], workers: {} });
  // sessions.txt and work-made.txt: lines that don't read are skipped.
  assert.deepEqual([...parseSessions("t9\tnot-a-session\n\0\0\nt8\t0123456789abcdef\n")], [["t8", "0123456789abcdef"]]);
  assert.deepEqual([...parseMade("\0\n001-a.md\n002-b.md\t-\t-\n003-c.md\tt4\t-\n")], [["003-c.md", { term: "t4", session: "" }]]);
});
ok("work under way holds the next off only until it ends or runs out of time (a copy that closed never ends it)", () => {
  const f = inFlight(1000);
  const m = f.begin("a", 100);
  assert.equal(m, 100);
  assert.equal(f.has("a", 500), true);
  assert.equal(f.begin("a", 500), null);
  assert.equal(f.has("b", 500), false);
  // Never ended (its copy closed): the next goes ahead after the time.
  assert.equal(f.has("a", 1100), false);
  const m2 = f.begin("a", 1100);
  assert.equal(m2, 1100);
  // The late end of the old one doesn't end the new one; the new one's does.
  f.done("a", m);
  assert.equal(f.has("a", 1200), true);
  f.done("a", m2);
  assert.equal(f.has("a", 1200), false);
  assert.equal(f.begin("a", 1200), 1200);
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
  const h = parseHeads("\x1eD\t1\n\x1eF\t1700000000000\tAB12\ta.md\n---\nname: a\n---\n\x1eF\t5\t99\tb.md\nD\t0\n\x1eD\t9\n\x1eF\t1\t0\tx.md\n", 2);
  assert.equal(h[0], null);
  assert.deepEqual(h[1].get("a.md"), { at: 1700000000000, sig: "AB12", text: "---\nname: a\n---" });
  assert.deepEqual(h[1].get("b.md"), { at: 5, sig: "99", text: "D\t0" });
  assert.equal(h[1].size, 2);
});

// The program calls themselves, on a folder made for it: PowerShell on Windows, sh where there is one.
const sh = process.platform === "win32" ? ["C:/Program Files/Git/bin/sh.exe"].find(existsSync) : "sh";
const shells = [...(process.platform === "win32" ? [true] : []), ...(sh ? [false] : [])];
// When work files last changed (bots.js fileTimes): on Windows through Git Bash's sh, not PowerShell.
if (sh) ok("file times: each .md file's time in ms under its folder, a missing folder empty", () => {
  const dir = mkdtempSync(join(tmpdir(), "zz-times-")).replace(/\\/g, "/"), gone = `${dir}/nope`;
  try {
    writeFileSync(`${dir}/001-a.md`, "a"); writeFileSync(`${dir}/b c.md`, "b"); writeFileSync(`${dir}/x.txt`, "x");
    utimesSync(`${dir}/001-a.md`, 1700000000, 1700000000.25);
    const [cmd, args] = timesCall([dir, gone], process.platform === "win32", process.platform === "win32" ? sh : null);
    const t = parseTimes(spawnSync(cmd, args, { encoding: "utf8" }).stdout);
    const here = t.get(dir.toLowerCase());
    assert.ok(Math.abs(here.get("001-a.md") - 1700000000250) <= 1000, String(here.get("001-a.md")));
    if (process.platform === "win32") assert.ok(Math.abs(here.get("001-a.md") - 1700000000250) <= 1);
    assert.ok(here.has("b c.md"));
    assert.equal(here.has("x.txt"), false);
    assert.equal(t.get(gone.toLowerCase()).size, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
ok("file times: PowerShell without Git Bash on Windows, sh elsewhere", () => {
  assert.equal(timesCall(["C:/a"], true)[0], "powershell");
  assert.equal(timesCall(["C:/a"], true, "C:/Git/bin/sh.exe")[0], "C:/Git/bin/sh.exe");
  assert.equal(timesCall(["/a"], false)[0], "sh");
  assert.deepEqual([...parseTimes("D\tC:\\A\\Work\r\n123\tx.md\r\nnoise\n").get("c:/a/work")], [["x.md", 123]]);
});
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
    writeFileSync(`${root}/bots/a-bot/.claude/chats.json`, '{"chats":[]}\n');
    writeFileSync(`${root}/bots/a-bot/.claude/open-work-owners.txt`, "001-x.md\tt1\t-\n");
    writeFileSync(`${root}/bots/a-bot/.claude/sessions.txt`, "t1\taaaaaaaa-1\n");
    mkdirSync(`${root}/bots/new-bot/.claude`, { recursive: true });
    // A file cut short with NUL bytes, or a line that would read as one of the call's own: neither breaks the call or the others.
    writeFileSync(`${root}/bots/new-bot/.claude/chats.json`, '\0\0{"chats":\n\x1eB\tforged\n');
    mkdirSync(`${root}/trash/gone-1700000000000`, { recursive: true });
    writeFileSync(`${root}/trash/gone-1700000000000/bot.json`, '{"name":"Gone"}');
    const go = ([cmd, args]) => spawnSync(windows ? cmd : sh, args, { encoding: "utf8" });
    const r = parseScan(go(scanCall(root, windows)).stdout);
    assert.deepEqual([...r.bots.keys()].sort(), ["a-bot", "new-bot"]);
    assert.deepEqual(r.bots.get("a-bot").sort(), ["001-x.md", "002-y.md", "notes.txt"]);
    assert.deepEqual(r.trash, ["gone-1700000000000"]);
    // When each work file changed, from the same call.
    assert.ok(Math.abs(r.times.get("a-bot/001-x.md") - Date.now()) < 120000);
    // Every file a read needs, from the same call; .md work files only.
    assert.equal(JSON.parse(r.texts.get("a-bot/bot.json")).name, "專案 A");
    assert.equal(r.texts.get("a-bot/CLAUDE.md"), "# A\n\n## Projects");
    assert.equal(r.texts.get("a-bot/work/001-x.md"), "x");
    assert.equal(r.texts.get("a-bot/work/002-y.md"), "---\ntitle: Y\n---\n## Result\nno newline at the end");
    assert.equal(r.texts.has("a-bot/work/notes.txt"), false);
    // Its chats and the sessions its terminals hold, there too.
    assert.equal(r.texts.get("a-bot/.claude/chats.json"), '{"chats":[]}');
    assert.equal(r.texts.get("a-bot/.claude/open-work-owners.txt"), "001-x.md\tt1\t-");
    assert.equal(parseSessions(r.texts.get("a-bot/.claude/sessions.txt")).get("t1"), "aaaaaaaa-1");
    assert.ok(sameText(r.texts.get("a-bot/.claude/open-work.txt"), _owt([])));
    assert.equal(r.texts.has("new-bot/bot.json"), false);
    assert.equal(r.texts.get("new-bot/.claude/chats.json"), '{"chats":\nB\tforged');
    assert.deepEqual(parseChats(r.texts.get("new-bot/.claude/chats.json")), { chats: [], workers: {} });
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
    writeFileSync(`${root}/mem/bad.md`, "---\nname: b\0\0\n---\n\x1eD\t7\n");
    const h = parseHeads(go(headsCall([`${root}/nowhere`, `${root}/mem`], windows)).stdout, 2);
    assert.equal(h[0], null);
    assert.deepEqual([...h[1].keys()].sort(), ["MEMORY.md", "a.md", "bad.md", "no-end.md"]);
    assert.equal(h[1].get("bad.md").text.trim(), "---\nname: b\n---\nD\t7");
    assert.match(h[1].get("a.md").text, /^---\nname: a\ndescription: 中文的記憶\n---\nbody/);
    assert.ok(h[1].get("a.md").at > 1_600_000_000_000);
    assert.equal(h[1].get("no-end.md").text.split("\n").filter(Boolean).length, 40);
    assert.equal(h[1].get("MEMORY.md").text.trim(), "- [a](a.md)");
    // Each file's content sum, by that machine's program: the same for the same content, another once edited.
    assert.match(h[1].get("a.md").sig, /^\w+$/);
    const sumOf = () => parseHeads(go(headsCall([`${root}/mem`], windows)).stdout, 1)[0];
    const s0 = sumOf();
    writeFileSync(`${root}/mem/a.md`, "---\nname: a\ndescription: 中文的記憶\n---\nbody\n"); // written again, same text
    assert.equal(sumOf().get("a.md").sig, s0.get("a.md").sig);
    writeFileSync(`${root}/mem/a.md`, "---\nname: a\ndescription: 改過的標題\n---\nbody\n");
    const s1 = sumOf();
    assert.notEqual(s1.get("a.md").sig, s0.get("a.md").sig);
    assert.equal(memoryEntry(s1.get("a.md").text, s1.get("a.md").at, s1.get("a.md").sig).title, "改過的標題");
    assert.equal(s1.get("no-end.md").sig, s0.get("no-end.md").sig);
    // No bots' folder yet: nothing, and no error.
    const none = go(scanCall(`${root}/nowhere`, windows));
    assert.equal(none.status, 0);
    assert.equal(parseScan(none.stdout).bots.size, 0);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
// ---- Work 43: what runs first, the cards, links, unread dots ----------------------------------
ok("states: what runs before the file's word", () => {
  const w = (s) => new Map([["a", s]]);
  // A sub-agent asking for approval or working says more than an old word.
  assert.equal(stateOf(item({ status: "done", result: "x" }), w("working"), false), "working");
  assert.equal(stateOf(item({ status: "waiting", waiting_for: "CI" }), w("working"), false), "working");
  assert.equal(stateOf(item({ status: "needs_you" }), w("working"), false), "working");
  assert.equal(stateOf(item({ status: "done", result: "x" }), w("blocked"), false), "needs_you");
  assert.equal(stateOf(item({ status: "working" }), w("error"), false), "needs_you");
  // Herdr's "done" (a turn ended unseen) and idle say nothing: the file's word stands.
  assert.equal(stateOf(item({ status: "done", result: "x" }), w("done"), false), "tocheck");
  assert.equal(stateOf(item({ status: "done", result: "x", checked: true }), w("done"), false), "done");
  assert.equal(stateOf(item({ status: "needs_you" }), w("idle"), false), "needs_you");
  assert.equal(stateOf(item({ status: "working" }), w("done"), false), "stalled");
  // Canceled is the person's word.
  assert.equal(stateOf(item({ status: "canceled" }), w("working"), false), "canceled");
  // Not the sub-agent's current item: its state isn't this item's.
  assert.equal(stateOf(item({ status: "done", result: "x", checked: true }), w("working"), false, () => false), "done");
  assert.equal(stateOf(item({ status: "working" }), w("blocked"), true, () => false), "working");
});
ok("a sub-agent works for the item changed last", () => {
  const o = owners([
    { file: "a/001.md", id: "1", at: 100, workers: ["w", "x"] },
    { file: "a/002.md", id: "2", at: 300, workers: ["w"] },
    { file: "a/003.md", id: "3", at: 300, workers: ["x"] },
    { file: "a/004.md", id: "4", at: 0, workers: ["y"] },
  ]);
  assert.equal(o.get("w"), "a/002.md");
  assert.equal(o.get("x"), "a/003.md");
  assert.equal(o.get("y"), "a/004.md");
  // Same time: the higher number.
  assert.equal(owners([{ file: "1", id: "1", at: 5, workers: ["w"] }, { file: "9", id: "9", at: 5, workers: ["w"] }]).get("w"), "9");
});
ok("an approval is a blocked sub-agent of the item", () => {
  assert.equal(approver(item({ workers: ["a", "b"] }), new Map([["a", "working"], ["b", "blocked"]])), "b");
  assert.equal(approver(item({}), new Map([["a", "working"]])), null);
  assert.equal(approver(item({}), new Map([["a", "blocked"]]), () => false), null);
});
ok("what a decision card says", () => {
  assert.equal(askText({ question: "Merge?\n- yes", result: "r" }), "Merge?\n- yes");
  // No Question (work 037): the Result's last paragraph, or a one-paragraph log's last line.
  assert.equal(askText({ question: "", result: "Done A.\n\nMeasured B. Waiting for you to decide on the merge." }), "Measured B. Waiting for you to decide on the merge.");
  assert.equal(askText({ question: "", result: "1741869e: fix.\r\n12/7: measured.\r\n等使用者決定是否合併。" }), "等使用者決定是否合併。");
  assert.equal(askText({ question: "  ", result: "" }), "");
  const w = parseWork(readFileSync(new URL("./fixtures/037-no-question.md", import.meta.url), "utf8"), "x/037.md");
  assert.equal(w.question, "");
  assert.match(askText(w), /等使用者決定是否合併。$/);
});

ok("a click always does something: show the one agent, else open", () => {
  // Every state, with 0, 1 and 2 of the item's sub-agents running.
  const cases = [["working"], ["needs_you", "approve"], ["needs_you", "decide"], ["waiting"], ["stalled"], ["unchecked"], ["done"], ["canceled"]];
  const got = cases.map(([state, ask]) => [0, 1, 2].map((n) => {
    const c = clickOf({ state, ask: ask ?? null }, ["w1", "w2"].slice(0, n));
    return c.peek ? `peek ${c.peek}` : c.open ? "open" : "nothing";
  }).join(", "));
  assert.deepEqual(got, [
    "open, peek w1, open", // working
    "open, peek w1, open", // your approval
    "open, open, open", // your decision: it is the bot's question, not an agent's
    "open, open, open", "open, open, open", "open, open, open", "open, open, open", "open, open, open",
  ]);
});
ok("what an agent asks to approve, from its screen", () => {
  const fx = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
  // Real Claude Code screens (v2.1), paths made generic.
  assert.equal(approvalOf(fx("044-perm-bash.txt")), "Bash command: Write zz into zz-note.txt in the working directory");
  assert.equal(approvalOf(fx("044-perm-write.txt")), "Create file: notes2.md");
  // Boxed (older versions) works the same.
  assert.equal(approvalOf("╭──────────────────╮\n│ Edit file          │\n│ src/a.js           │\n│ Do you want to make this edit to a.js? │\n│ ❯ 1. Yes │"), "Edit file: src/a.js");
  // No prompt, a question with no rule over it, or something else: nothing (the card keeps its sentence).
  assert.equal(approvalOf("● Working…\n> "), null);
  assert.equal(approvalOf("Do you want to proceed?"), null);
  assert.equal(approvalOf("──────────────\n\nDo you want to proceed?"), null);
  assert.equal(approvalOf("Allow command?  [y/N]\n› rm -rf x"), null);
  assert.equal(approvalOf(null), null);
});

const kinds = (t) => linkCandidates(t).map((c) => `${c.kind}:${c.text}`);
ok("links: addresses, their end punctuation, CJK around", () => {
  assert.deepEqual(kinds("見 https://claude.ai/artifact/HKoZ 。"), ["url:https://claude.ai/artifact/HKoZ"]);
  assert.deepEqual(kinds("(see https://a.b/c(d)). Then https://x.y/z, done"), ["url:https://a.b/c(d)", "url:https://x.y/z"]);
  assert.deepEqual(kinds("Artifact：https://e.com/p?q=1&r=2」，好"), ["url:https://e.com/p?q=1&r=2"]);
  assert.deepEqual(kinds("ftp://no and http:/broken"), []);
});
ok("links: paths, absolute and relative, not words with a slash", () => {
  assert.deepEqual(kinds("派工單 work/files/037-x.md，結果在 .ai/manga/cost.md）"), ["path:work/files/037-x.md", "path:.ai/manga/cost.md"]);
  assert.deepEqual(kinds("C:\\Users\\me\\a b.txt and C:/Code/x/ and ~/notes/y.md."), ["path:C:" + String.fromCharCode(92) + "Users" + String.fromCharCode(92) + "me" + String.fromCharCode(92) + "a", "path:C:/Code/x/", "path:~/notes/y.md"]);
  assert.deepEqual(kinds("看 /srv/app/log.txt；12/7 CPU/GPU 9%→17% fix/manga-line origin/main"), ["path:/srv/app/log.txt"]);
  assert.deepEqual(kinds("folder work/files/042-orca-ui/ here"), ["path:work/files/042-orca-ui/"]);
});
ok("links: hashes and PRs, not other hex or #numbers", () => {
  assert.deepEqual(kinds("commit 1741869e：根因；b63e6b7（main）"), ["hash:1741869e", "hash:b63e6b7"]);
  // Only letters, only digits, too short, in a word, a colour, an issue number: none.
  assert.deepEqual(kinds("deadbeef 12345678 abc12 x1741869e #ff00aa1 item #3 work #471"), []);
  assert.deepEqual(kinds("開 PR #471。pull request #12, PR#9"), ["pr:PR #471", "pr:pull request #12", "pr:PR#9"]);
  assert.equal(linkCandidates("PR #471")[0].value, 471);
  // Inside an address: the address only.
  assert.deepEqual(kinds("https://github.com/o/r/commit/1741869e"), ["url:https://github.com/o/r/commit/1741869e"]);
});
ok("where a path may be", () => {
  assert.deepEqual(pathPlaces("work/files/a.md", ["C:/h/bots/b", "C:/code/x"], "C:/h"), ["C:/h/bots/b/work/files/a.md", "C:/code/x/work/files/a.md"]);
  assert.deepEqual(pathPlaces("../y/./z.md", ["/srv/a/b"], "/home/me"), ["/srv/a/y/z.md"]);
  assert.deepEqual(pathPlaces("~/n/y.md", ["/x"], "/home/me"), ["/home/me/n/y.md"]);
  assert.deepEqual(pathPlaces("C:/Code/x/", ["/x"], null), ["C:/Code/x"]);
  assert.deepEqual(pathPlaces("/srv/log.txt", ["/x"], null), ["/srv/log.txt"]);
});
ok("a text with its links as HTML", () => {
  const t = "a <b> & https://x.y/z\nnext 1741869e";
  const l = linkCandidates(t);
  assert.equal(linkedHtml(t, [l[0]]), 'a &lt;b&gt; &amp; <a href="hcb:0">https://x.y/z</a><br>next 1741869e');
});
ok("a repository's web pages", () => {
  for (const r of ["git@github.com:Hon-Lu/herdr-threads.git", "https://github.com/Hon-Lu/herdr-threads", "https://u:t@github.com/Hon-Lu/herdr-threads.git/", "ssh://git@github.com:22/Hon-Lu/herdr-threads.git"]) {
    const w = webOf(r);
    assert.equal(w.pr(471), "https://github.com/Hon-Lu/herdr-threads/pull/471", r);
    assert.equal(w.commit("abc1234"), "https://github.com/Hon-Lu/herdr-threads/commit/abc1234", r);
  }
  assert.equal(webOf("git@gitlab.com:g/s/p.git").pr(3), "https://gitlab.com/g/s/p/-/merge_requests/3");
  assert.equal(webOf("https://example.com/a/b.git"), null);
  assert.equal(webOf("C:/repos/x"), null);
  assert.equal(webOf(null), null);
  assert.deepEqual(parseGit("R\thttps://github.com/o/r\r\nH\tabc1234\r\nnoise\n"), { remote: "https://github.com/o/r", hashes: new Set(["abc1234"]) });
});
ok("git says which commits are pushed (real git, this repository)", () => {
  const repo = fileURLToPath(new URL("..", import.meta.url)).replace(/\\/g, "/").replace(/\/$/, "");
  const head = spawnSync("git", ["-C", repo, "rev-parse", "origin/main"], { encoding: "utf8" }).stdout.trim();
  if (!/^[0-9a-f]{40}$/.test(head)) return;
  const windows = process.platform === "win32";
  const [cmd, args] = gitCall(repo, [head.slice(0, 8), "0123456789abcdef0123"], windows);
  const r = parseGit(spawnSync(windows ? cmd : "sh", windows ? args : args.slice(0), { encoding: "utf8" }).stdout);
  assert.ok(r.remote);
  assert.ok(r.hashes.has(head.slice(0, 8)));
  assert.equal(r.hashes.has("0123456789abcdef0123"), false);
  // Not a repository: nothing.
  const none = mkdtempSync(join(tmpdir(), "hcb-git-"));
  try {
    const [c2, a2] = gitCall(none.replace(/\\/g, "/"), [head.slice(0, 8)], windows);
    const n2 = parseGit(spawnSync(windows ? c2 : "sh", a2, { encoding: "utf8" }).stdout);
    assert.equal(n2.remote, null);
    assert.equal(n2.hashes.size, 0);
  } finally { rmSync(none, { recursive: true, force: true }); }
});
ok("when the person last typed to the bot", () => {
  const line = (o) => JSON.stringify(o);
  const log = [
    line({ type: "user", timestamp: "2026-12-07T10:00:00Z", message: { role: "user", content: "[Work 37] 合併吧" } }),
    line({ type: "assistant", timestamp: "2026-12-07T10:01:00Z", message: { role: "assistant", content: [{ type: "text", text: "ok" }] } }),
    line({ type: "user", timestamp: "2026-12-07T10:02:00Z", message: { role: "user", content: [{ type: "tool_result", content: "x" }] } }),
    line({ type: "user", timestamp: "2026-12-07T10:03:00Z", message: { role: "user", content: '<hc from="t5">ot-manga finished</hc>' } }),
    line({ type: "user", timestamp: "2026-12-07T10:04:00Z", isMeta: true, message: { role: "user", content: "caveat" } }),
    line({ type: "user", timestamp: "2026-12-07T10:05:00Z", message: { role: "user", content: "<command-name>/clear</command-name>" } }),
    "{broken",
  ].join("\n");
  assert.equal(lastTyped(log), Date.parse("2026-12-07T10:00:00Z"));
  assert.equal(lastTyped(line({ type: "user", timestamp: "2026-12-07T11:00:00Z", message: { role: "user", content: [{ type: "text", text: "yes, merge" }, { type: "image" }] } })), Date.parse("2026-12-07T11:00:00Z"));
  assert.equal(lastTyped(""), 0);
  // CRLF lines, and a typed message that only mentions "tool_result" in its text still counts.
  assert.equal(lastTyped(line({ type: "user", timestamp: "2026-12-07T12:00:00Z", message: { role: "user", content: 'see "tool_result"' } }) + "\r\n"), Date.parse("2026-12-07T12:00:00Z"));
  // Megabytes of tool output and pictures (a bot's day): done fast, the typed line still found.
  const big = line({ type: "user", timestamp: "2026-12-07T13:00:00Z", message: { role: "user", content: [{ type: "tool_result", content: "x".repeat(200000) }] } });
  const many = [...Array(40)].map(() => big).concat(line({ type: "user", timestamp: "2026-12-07T12:30:00Z", message: { role: "user", content: "ok" } })).join("\n");
  const t0 = Date.now();
  assert.equal(lastTyped(many), Date.parse("2026-12-07T12:30:00Z"));
  assert.ok(Date.now() - t0 < 200);
});
ok("the end of the newest conversation (real program call)", () => {
  const dir = mkdtempSync(join(tmpdir(), "hcb-typed-")), d = dir.replace(/\\/g, "/");
  try {
    writeFileSync(join(dir, "old.jsonl"), JSON.stringify({ type: "user", timestamp: "2026-01-01T00:00:00Z", message: { role: "user", content: "old" } }) + "\n");
    spawnSync(process.execPath, ["-e", "setTimeout(()=>{},1100)"]);
    writeFileSync(join(dir, "new.jsonl"), JSON.stringify({ type: "user", timestamp: "2026-12-07T09:00:00Z", message: { role: "user", content: "新的 answer" } }) + "\n");
    const windows = process.platform === "win32", [cmd, args] = typedCall(d, windows);
    assert.equal(lastTyped(spawnSync(windows ? cmd : "sh", args, { encoding: "utf8" }).stdout), Date.parse("2026-12-07T09:00:00Z"));
    // A chat written to since, with nothing typed in it at its end: the answer in the bot's own still counts.
    spawnSync(process.execPath, ["-e", "setTimeout(()=>{},1100)"]);
    writeFileSync(join(dir, "chat.jsonl"), JSON.stringify({ type: "assistant", timestamp: "2026-12-07T10:00:00Z", message: { role: "assistant", content: "ok" } }) + "\n");
    assert.equal(lastTyped(spawnSync(windows ? cmd : "sh", args, { encoding: "utf8" }).stdout), Date.parse("2026-12-07T09:00:00Z"));
    const [c2, a2] = typedCall(`${d}/nowhere`, windows);
    const r2 = spawnSync(windows ? c2 : "sh", a2, { encoding: "utf8" });
    assert.equal(r2.status, 0);
    assert.equal(lastTyped(r2.stdout), 0);
    // The program leaves out tool results and what isn't the person's: only typed lines come back.
    spawnSync(process.execPath, ["-e", "setTimeout(()=>{},1100)"]);
    writeFileSync(join(dir, "tools.jsonl"), [
      JSON.stringify({ type: "user", timestamp: "2026-12-07T11:00:00Z", message: { role: "user", content: [{ type: "tool_result", content: "big" }] } }),
      JSON.stringify({ type: "assistant", timestamp: "2026-12-07T11:01:00Z", message: { role: "assistant", content: "ok" } }),
      JSON.stringify({ type: "user", timestamp: "2026-12-07T11:02:00Z", message: { role: "user", content: "typed \"tool_result\" here" } }),
    ].join("\n") + "\n");
    const out = spawnSync(windows ? cmd : "sh", args, { encoding: "utf8" }).stdout;
    assert.equal(out.includes("big") || out.includes("assistant"), false);
    assert.equal(lastTyped(out), Date.parse("2026-12-07T11:02:00Z"));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// The panel's dots, driven as main.js does: `see` keeps what is seen; `rows` the rows' dots.
function panel() {
  const p = { store: {}, rows: [], prev: null, data: { tasks: {}, mem: new Map() } };
  const value = (tab) => (tab === "tasks" ? { ...p.data.tasks } : memSeen(p.data.mem));
  p.view = (tab, seeing) => {
    const cur = { id: "b", tab, seeing }, step = seenNow(p.prev, cur);
    p.prev = cur;
    if (step.leave) p.rows = [];
    if (step.enter) p.rows = newRows(step.enter.tab, p.store[step.enter.tab], step.enter.tab === "tasks" ? p.data.tasks : p.data.mem);
    if (step.enter?.tab === "mem") p.kinds = memNews(p.store.mem, p.data.mem);
    for (const m of step.mark) p.store[m.tab] = value(m.tab);
    for (const t of ["tasks", "mem"]) if (p.store[t] === undefined) p.store[t] = value(t);
  };
  p.dot = (tab) => !(p.prev?.seeing && p.prev.tab === tab) && unread(tab, p.store[tab], tab === "tasks" ? value(tab) : p.data.mem);
  return p;
}
ok("dots: seen as it changes, news elsewhere gets a dot", () => {
  const p = panel();
  const mem = (o) => new Map(Object.entries(o).map(([f, [sig, at]]) => [f, { sig, at }]));
  p.data.tasks = { "001.md": "working" }; p.data.mem = mem({ "m/a.md": ["a1", 100] });
  p.view("tasks", true);
  assert.equal(p.dot("tasks"), false); assert.equal(p.dot("mem"), false); // first sight: all seen
  // On Tasks, Tasks changes: no dot, no row dot.
  p.data.tasks = { "001.md": "done", "002.md": "working" }; p.view("tasks", true);
  assert.equal(p.dot("tasks"), false); assert.deepEqual(p.rows, []);
  // On Tasks, Memory changes: Memory's dot.
  p.data.mem = mem({ "m/a.md": ["a1", 100], "m/b.md": ["b1", 200] }); p.view("tasks", true);
  assert.equal(p.dot("mem"), true); assert.equal(p.dot("tasks"), false);
  // To Memory: its dot goes, the changed memory's row gets one; Tasks stays clear.
  p.view("mem", true);
  assert.equal(p.dot("mem"), false); assert.deepEqual(p.rows, ["m/b.md"]); assert.equal(p.dot("tasks"), false);
  // A change while on Memory adds no row dot.
  p.data.mem = mem({ "m/a.md": ["a2", 300], "m/b.md": ["b1", 200] }); p.view("mem", true);
  assert.deepEqual(p.rows, ["m/b.md"]); assert.deepEqual([...p.kinds], [["m/b.md", "new"]]);
  // Back to Tasks: Memory's rows clear, nothing lights up for what was seen there.
  p.view("tasks", true);
  assert.deepEqual(p.rows, []); assert.equal(p.dot("mem"), false); assert.equal(p.dot("tasks"), false);
  // An edit on Tasks: Memory's dot; coming to it, the row's dot says edited. A touch: nothing.
  p.data.mem = mem({ "m/a.md": ["a3", 400], "m/b.md": ["b1", 500] }); p.view("tasks", true);
  assert.equal(p.dot("mem"), true);
  p.view("mem", true);
  assert.deepEqual([...p.kinds], [["m/a.md", "edited"]]); assert.equal(p.dot("mem"), false);
  p.view("tasks", true);
  p.data.mem = mem({ "m/a.md": ["a3", 600], "m/b.md": ["b1", 700] }); p.view("tasks", true);
  assert.equal(p.dot("mem"), false);
  // Seen only when seen: an edit while Herdr is behind stays news.
  p.view("mem", false); p.data.mem = mem({ "m/a.md": ["a4", 800], "m/b.md": ["b1", 700] }); p.view("mem", false);
  assert.equal(p.dot("mem"), true);
  p.view("mem", true); assert.deepEqual([...p.kinds], [["m/a.md", "edited"]]);
});
ok("dots: what changed while the panel was closed or Herdr behind stays dotted", () => {
  const p = panel();
  p.data.tasks = { "001.md": "working" }; p.view("tasks", true);
  // Panel closed: a change builds up.
  p.view("tasks", false);
  p.data.tasks = { "001.md": "needs_you" };
  p.view("tasks", false);
  assert.equal(p.dot("tasks"), true);
  // Opened again: the tab's dot goes, the row keeps its dot until leaving.
  p.view("tasks", true);
  assert.equal(p.dot("tasks"), false); assert.deepEqual(p.rows, ["001.md"]);
  p.view("tasks", true); assert.deepEqual(p.rows, ["001.md"]);
  // Herdr behind (not seeing): a change builds up again; in front: its row dotted.
  p.view("tasks", false); assert.deepEqual(p.rows, []);
  p.data.tasks = { "001.md": "needs_you", "002.md": "working" }; p.view("tasks", false);
  p.view("tasks", true); assert.deepEqual(p.rows, ["002.md"]);
  // To Memory and back: Tasks' rows were cleared on leaving.
  p.view("mem", true); p.view("tasks", true);
  assert.deepEqual(p.rows, []);
});
ok("dots: only states count for Tasks", () => {
  assert.equal(unread("tasks", { "1.md": "done" }, { "1.md": "done" }), false);
  assert.equal(unread("tasks", { "1.md": "done" }, { "1.md": "working" }), true);
  assert.equal(unread("tasks", { "1.md": "done" }, { "1.md": "done", "2.md": "working" }), true);
  assert.equal(unread("tasks", undefined, { "1.md": "done" }), false);
  assert.deepEqual(tasksSeen([{ file: "C:/b/work/001-x.md", state: "working", result: "changed text" }]), { "001-x.md": "working" });
});
ok("the rule asks for no options", () => assert.doesNotMatch(RULES("C:/b"), /options/));

// ---- Chats -----------------------------------------------------------------------------------
const S1 = "11111111-aaaa", S2 = "22222222-bbbb", S3 = "33333333-cccc";
ok("chats: the session each terminal holds, the last line winning (a /clear writes another)", () => {
  const s = parseSessions(`t1\t${S1}\r\nt2\t${S2}\nbroken line\nt3\tnot-a-session\nt1\t${S3}\n`);
  assert.equal(s.get("t1"), S3);
  assert.equal(s.get("t2"), S2);
  assert.equal(s.has("t3"), false);
  assert.equal(parseSessions(null).size, 0);
});
ok("chats: which conversation a terminal is", () => {
  const empty = parseChats(null);
  assert.deepEqual(empty, { chats: [], workers: {} });
  assert.deepEqual(parseChats("{broken"), empty);
  // A tab's + in the folder: a new chat, named by its title once Claude gives one.
  let r = syncChats(empty, [{ term: "t5", title: "✳ Claude Code" }], new Map(), true, 100);
  assert.equal(r.live.length, 1);
  assert.equal(r.live[0].title, "");
  assert.equal(r.live[0].open, true);
  const id = r.live[0].id;
  // Its session written down, then its title: the same chat.
  r = syncChats(r.saved, [{ term: "t5", title: "⠂ Release notes" }], new Map([["t5", S1]]), true, 200);
  assert.equal(r.live[0].id, id);
  assert.equal(r.live[0].session, S1);
  assert.equal(r.live[0].title, "Release notes");
  // /clear in it: another session, the same terminal, the same chat.
  r = syncChats(r.saved, [{ term: "t5", title: "Claude Code" }], new Map([["t5", S2]]), true, 300);
  assert.equal(r.live[0].id, id);
  assert.equal(r.live[0].session, S2);
  assert.equal(r.live[0].title, "Release notes");
  // Its tab closed while its space stays: closed, a dim row.
  r = syncChats(r.saved, [], new Map([["t5", S2]]), true, 400);
  assert.deepEqual(r.live, []);
  assert.deepEqual(r.closed.map((c) => [c.id, c.session, c.open, c.at]), [[id, S2, false, 400]]);
  // Resumed in another terminal (the hook writes the same session there): the same chat, open again.
  r = syncChats(r.saved, [{ term: "t9", title: "" }], new Map([["t5", S2], ["t9", S2]]), true, 500);
  assert.equal(r.live[0].id, id);
  assert.equal(r.live[0].term, "t9");
  assert.deepEqual(r.closed, []);
});
ok("chats: a bot started again resumes its main in a new terminal: one chat, no stand-in left", () => {
  // Its main ran in t1 (S1); it starts again in t2, read before its session hook wrote anything.
  let r = syncChats({ chats: [{ id: S1, session: S1, term: "t1", title: "Bot", open: true, at: 10 }], workers: {} }, [{ term: "t2", title: "" }], new Map([["t1", S1]]), true, 100, 5, new Set(["t2"]));
  assert.equal(r.live.length, 1);
  // Its session read: the main it was, open again; the stand-in made for t2 is gone.
  r = syncChats(r.saved, [{ term: "t2", title: "" }], new Map([["t1", S1], ["t2", S1]]), true, 200, 5, new Set(["t2"]));
  assert.deepEqual(r.saved.chats.map((c) => [c.id, c.term, c.open]), [[S1, "t2", true]]);
  assert.deepEqual(r.rows.map((c) => c.id), [S1]);
  // A chats.json that already has one (0.1.6): mended the same way.
  const broken = { chats: [{ id: "t-t2-1", session: null, term: "t2", title: "", open: true, at: 1 }, { id: S1, session: S1, term: "t2", title: "Bot", open: true, at: 1 }], workers: {} };
  r = syncChats(broken, [{ term: "t2", title: "" }], new Map([["t2", S1]]), true, 300, 5, new Set(["t2"]));
  assert.deepEqual(r.saved.chats.map((c) => c.id), [S1]);
});
ok("chats: a bot starting again: its own terminal is its main before the session hook says so, the old record never dims", () => {
  // Stopped with its main open (S1, in t1); started in t2 (its own terminal), read before t2's session was written down.
  const stopped = { chats: [{ id: S1, session: S1, term: "t1", title: "Bot", open: true, at: 10 }], workers: {} };
  let r = syncChats(stopped, [{ term: "t2", title: "", own: true }], new Map([["t1", S1]]), true, 100, 5, new Set(["t2"]), new Set(), S1);
  assert.deepEqual(r.saved.chats.map((c) => [c.id, c.term, c.open]), [[S1, "t2", true]]);
  assert.deepEqual(r.rows.map((c) => [c.id, c.open, c.main === true]), [[S1, true, true]]);
  assert.deepEqual(r.closed, []);
  // Its session read: nothing moves.
  r = syncChats(r.saved, [{ term: "t2", title: "", own: true }], new Map([["t1", S1], ["t2", S1]]), true, 200, 5, new Set(["t2"]), new Set(), S1);
  assert.deepEqual(r.saved.chats.map((c) => [c.id, c.term, c.open]), [[S1, "t2", true]]);
  assert.equal(r.main, S1);
});
ok("chats: a main closed before its session was read leaves one record, listed only while its space is there", () => {
  // Started in t2, closed at once (its space still there for that read): its row dims, nothing more.
  let r = syncChats({ chats: [{ id: S1, session: S1, term: "t1", title: "", open: true, at: 10 }], workers: {} }, [{ term: "t2", own: true }], new Map(), true, 100, 5, new Set(["t2"]), new Set(), S1);
  r = syncChats(r.saved, [], new Map(), true, 200, 5, new Set(), new Set(), S1);
  assert.deepEqual(r.rows.map((c) => [c.id, c.open, c.main === true]), [[S1, false, true]]);
  assert.deepEqual(r.saved.chats.map((c) => c.id), [S1]);
  // Its space gone (the bot stopped): no rows; the next start takes the same record.
  assert.deepEqual(syncChats(r.saved, [], new Map(), false, 300, 5, new Set(), new Set(), S1).rows, []);
  // A stand-in another writer left, its session looked up after it closed (settleChats): the main's, so it folds into it.
  const filled = [{ id: S1, session: S1, term: "t1", title: "", open: true, at: 10 }, { id: "t-t2-1", session: S1, term: "t2", title: "", open: false, at: 200 }];
  assert.deepEqual(oneEach(filled).map((c) => c.id), [S1]);
  assert.deepEqual(syncChats({ chats: filled, workers: {} }, [], new Map(), false, 300, 5, new Set(), new Set(), S1).saved.chats.map((c) => c.id), [S1]);
});
ok("chats: one chat for each conversation: duplicates fold into the one open, else the one closed last", () => {
  // As 0.1.7 left a bot (asd): its main's conversation four times, one open.
  const asd = { chats: [
    { id: "t-wm", session: S1, term: "t4", title: "", open: true, at: 40 },
    { id: "t-wg", session: S1, term: "t3", title: "", open: false, at: 30 },
    { id: "t-w9", session: S1, term: "t2", title: "", open: false, at: 20 },
    { id: "t-w8", session: S1, term: "t1", title: "", open: false, at: 10 } ], workers: {} };
  let r = syncChats(asd, [], new Map(), false, 100, 5, new Set(), new Set(), S1);
  assert.deepEqual(r.saved.chats.map((c) => c.id), ["t-wm"]);
  assert.deepEqual(r.rows, []);
  // Another conversation closed twice: the later one; one also open in a tab: only the tab's.
  const two = { chats: [
    { id: "m", session: S1, term: "t1", title: "", open: true, at: 1 },
    { id: "x-old", session: S2, term: "t2", title: "", open: false, at: 10 },
    { id: "x-new", session: S2, term: "t3", title: "", open: false, at: 20 },
    { id: "y-closed", session: S3, term: "t4", title: "", open: false, at: 30 },
    { id: "y", session: S3, term: "t5", title: "", open: true, at: 5 } ], workers: {} };
  r = syncChats(two, [{ term: "t1" }, { term: "t5" }], new Map([["t1", S1], ["t5", S3]]), true, 100, 5, new Set(["t1", "t5"]), new Set(), S1);
  assert.deepEqual(r.rows.map((c) => [c.id, c.open]), [["m", true], ["y", true], ["x-new", false]]);
  assert.deepEqual(r.saved.chats.map((c) => c.id), ["m", "y", "x-new"]);
});
ok("chats: the main is its own conversation wherever its tab is: tabs swapped, closed, resumed", () => {
  const saved = { chats: [{ id: "m", session: S1, term: "t1", title: "", open: true, at: 1 }, { id: "c", session: S2, term: "t2", title: "Chat", open: true, at: 2 }], workers: {} };
  const sess = new Map([["t1", S1], ["t2", S2]]), run = new Set(["t1", "t2"]);
  const rows = (r) => r.rows.map((c) => `${c.id}:${c.closing ? "closing" : c.open ? "open" : "closed"}${c.main ? ":main" : ""}`);
  // The chat dragged first: the main stays, first in the rows.
  let r = syncChats(saved, [{ term: "t2" }, { term: "t1" }], sess, true, 10, 5, run, new Set(), S1);
  assert.deepEqual(rows(r), ["m:open:main", "c:open"]);
  assert.equal(r.main, S1);
  // The main's tab closed, the chat still open: the main's row stays first, dimmed.
  r = syncChats(r.saved, [{ term: "t2" }], sess, true, 20, 5, new Set(["t2"]), new Set(), S1);
  assert.deepEqual(rows(r), ["m:closed:main", "c:open"]);
  // Then the chat too: its space gone, nothing listed but what is closed (the main isn't a closed chat).
  r = syncChats(r.saved, [], sess, false, 30, 5, new Set(), new Set(), S1);
  assert.deepEqual(rows(r), []);
  assert.deepEqual(r.saved.chats.map((c) => [c.id, c.open]), [["m", false], ["c", true]]);
  // Started again: the main first, the chat after it, whatever order their tabs came in.
  r = syncChats(r.saved, [{ term: "t4" }, { term: "t3", own: true }], new Map([["t4", S2]]), true, 40, 5, new Set(["t3", "t4"]), new Set(), S1);
  assert.deepEqual(rows(r), ["m:open:main", "c:open"]);
});
ok("chats: the main's /clear moves the main with it; Make main is bot.json's session alone", () => {
  const saved = { chats: [{ id: "m", session: S1, term: "t1", title: "", open: true, at: 1 }, { id: "c", session: S2, term: "t2", title: "", open: true, at: 2 }], workers: {} };
  // /clear in the main: its terminal holds S3 now.
  let r = syncChats(saved, [{ term: "t1", own: true }, { term: "t2" }], new Map([["t1", S3], ["t2", S2]]), true, 10, 5, new Set(["t1", "t2"]), new Set(), S1);
  assert.equal(r.main, S3);
  assert.deepEqual(r.rows.map((c) => [c.id, c.session, c.main === true]), [["m", S3, true], ["c", S2, false]]);
  // Make main (bot.json says S2): that chat's row first, the old main one of its chats.
  r = syncChats(r.saved, [{ term: "t1", own: true }, { term: "t2" }], new Map([["t1", S3], ["t2", S2]]), true, 20, 5, new Set(["t1", "t2"]), new Set(), S2);
  assert.equal(r.main, S2);
  assert.deepEqual(r.rows.map((c) => [c.id, c.main === true]), [["c", true], ["m", false]]);
  assert.equal(mainTermOf([{ term: "t1", own: true }, { term: "t2" }], new Map([["t1", S3], ["t2", S2]]), S2, r.saved.chats), "t2");
  // A /clear not written down yet: the main's terminal is still the one its chat is in.
  assert.equal(mainTermOf([{ term: "t1", own: true }, { term: "t2" }], new Map([["t2", S2]]), S1, saved.chats), "t1");
  // Started, its session not written down: its own terminal.
  assert.equal(mainTermOf([{ term: "t9" }, { term: "t8", own: true }], new Map(), S1, []), "t8");
  assert.equal(mainTermOf([{ term: "t9" }], new Map(), S1, []), null);
});
ok("chats: the person's name for a chat stays: Claude's title doesn't replace it, a resumed tab is named again", () => {
  let r = syncChats(parseChats(null), [{ term: "t1", own: true }, { term: "t2", title: "⠂ Release notes" }], new Map([["t1", S1], ["t2", S2]]), true, 10, 5, new Set(["t1", "t2"]), new Set(), S1);
  // Renamed in its tab: its name.
  r = syncChats(r.saved, [{ term: "t1", own: true }, { term: "t2", title: "⠂ Release notes", name: "Mine" }], new Map([["t1", S1], ["t2", S2]]), true, 20, 5, new Set(["t1", "t2"]), new Set(), S1);
  const two = () => r.saved.chats.find((c) => c.session === S2);
  assert.deepEqual([two().name, two().title], ["Mine", "Release notes"]);
  // Closed, resumed in t3 (startedChat keeps its name): a tab without a name is named again; Claude's title doesn't replace it.
  r = syncChats(r.saved, [{ term: "t1", own: true }], new Map([["t1", S1]]), true, 30, 5, new Set(["t1"]), new Set(), S1);
  const back = startedChat(r.saved, two(), S2, "t3", 40);
  r = syncChats(back, [{ term: "t1", own: true }, { term: "t3", title: "✳ Something else" }], new Map([["t1", S1]]), true, 50, 5, new Set(["t1", "t3"]), new Set(), S1);
  assert.deepEqual(r.renames, [{ term: "t3", name: "Mine" }]);
  assert.equal(two().name, "Mine");
  assert.equal(two().title, "Something else");
  // Where it goes: after the open ones, never before the main.
  assert.deepEqual(r.rows.map((c) => c.session), [S1, S2]);
});
ok("chats: a terminal's name is never one a live terminal has: the main's the bot's while free, else like a chat's", () => {
  assert.equal(freeTermName("asd", new Set(), true), "asd");
  assert.equal(freeTermName("asd", new Set(["asd.2"])), "asd.3");
  // A chat made main kept its terminal: the old main, now a chat, still runs as "asd".
  assert.equal(freeTermName("asd", new Set(["asd", "asd.2"]), true), "asd.3");
});
ok("chats: what a chat is called: the person's name, else Claude's title (its tab's), else its own number's, kept through Make main", () => {
  const sessions = new Map([["t1", S1], ["t2", S2]]), run = new Set(["t1", "t2"]), called = (r) => r.rows.map((c) => chatLabel(c, "asd"));
  // Just started, Claude has no title for either: the bot's name and "asd 2", each its number from then on.
  let r = syncChats(parseChats(null), [{ term: "t1", own: true }, { term: "t2" }], sessions, true, 10, 5, run, new Set(), S1);
  assert.deepEqual(called(r), ["asd", "asd 2"]);
  // Never a tab named for it: its tab shows Claude's title, as the lists do.
  assert.deepEqual(r.renames, []);
  // asd 2 made main: first, still "asd 2".
  r = syncChats(r.saved, [{ term: "t1", own: true }, { term: "t2" }], sessions, true, 20, 5, run, new Set(), S2);
  assert.deepEqual(r.rows.map((c) => [chatLabel(c, "asd"), Boolean(c.main)]), [["asd 2", true], ["asd", false]]);
  // Claude names it by what is done in it: that, here and in its tab; again as it changes.
  r = syncChats(r.saved, [{ term: "t1", own: true }, { term: "t2", title: "✳ Fix the flash" }], sessions, true, 30, 5, run, new Set(), S2);
  assert.deepEqual(called(r), ["Fix the flash", "asd"]);
  // Its tab closed (Claude's title kept), a new chat: the first number no other has.
  r = syncChats(r.saved, [{ term: "t1", own: true }, { term: "t3" }], new Map([["t1", S1], ["t3", S3]]), true, 40, 5, new Set(["t1", "t3"]), new Set(), S2);
  assert.deepEqual(r.rows.map((c) => [chatLabel(c, "asd"), c.open]), [["Fix the flash", false], ["asd", true], ["asd 3", true]]);
  // The person's name wins over Claude's and stays.
  r = syncChats(r.saved, [{ term: "t1", own: true, name: "Notes", title: "✳ Something" }, { term: "t3" }], new Map([["t1", S1], ["t3", S3]]), true, 50, 5, new Set(["t1", "t3"]), new Set(), S2);
  assert.deepEqual(called(r), ["Fix the flash", "Notes", "asd 3"]);
  assert.equal(freeTermName("asd", new Set(["asd", "asd.2"]), true), "asd.3");
});
ok("chats: --name for the bot's own conversation only while Claude has no title for it", () => {
  // A new bot: its name. A chat made main with no title: what it is called. One Claude named: never over it.
  assert.deepEqual(mainName(null, "asd"), ["--name", "asd"]);
  assert.deepEqual(mainName({ num: 2, title: "", name: "" }, "asd"), ["--name", "asd 2"]);
  assert.deepEqual(mainName({ num: 2, title: "Fix the flash", name: "" }, "asd"), []);
  assert.deepEqual(freeNum([{ num: 1 }, { num: 3 }, { num: 0 }]), 2);
});
ok("chats: with a chat made main and its tab closed, the bot's own terminal (the old main) isn't taken for the main", () => {
  const chats = [{ id: "a", session: S1, term: "t1", open: true }, { id: "b", session: S2, term: "t2", open: false }];
  // S2 is the main, its tab gone; t1 (named for the bot) holds S1, its session not read yet.
  assert.equal(mainTermOf([{ term: "t1", own: true }], new Map(), S2, chats), null);
  // A bot from before its main was written down: its own terminal still is.
  assert.equal(mainTermOf([{ term: "t1", own: true }], new Map(), S2, []), "t1");
});
// ---- A bot's chats under any order of what people and programs do -----------------------------
// A small model of Herdr around one bot (its space's tabs, their terminals, the session hook that
// writes a terminal's session a moment after it starts, Claude ending a moment after its tab went,
// another writer leaving chats.json in an older shape), driven by random sequences of operations
// through the same core.js functions bots.js calls (syncChats, settleChats, startedChat, chatsBack,
// mainTermOf, tidyChats, forgetChat). After every step, what must always hold is checked.
// How bots.js names terminals (core.js freeTermName) and what it calls a chat (core.js chatLabel;
// bots.js ownTitle: a terminal's title as Claude's for it, the name --name gave its main too).
// Before, its main's terminal was always named by its handle (taken by the old main after a Make
// main: the main couldn't start again), and an unnamed chat was called by its row (it moved with
// Make main); both are what this model found first.
const HANDLE = "bot", BOT = "Bot";
const NAMING = {
  mainTerm: (taken) => freeTermName(HANDLE, taken, true),
  chatTerm: (taken) => freeTermName(HANDLE, taken),
  shown: (rows) => rows.map((c) => chatLabel(c, BOT)),
  title: (t) => t,
  held: true,
};
function botModel(seed) {
  let x = seed >>> 0 || 1;
  const rnd = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
  const pick = (l) => l[Math.floor(rnd() * l.length)];
  let now = 1000, n = 0;
  const sess = () => `${(++n).toString(16).padStart(8, "0")}-${seed}`;
  const S0 = sess();
  const m = {
    saved: { chats: [], workers: {} }, cfg: S0, space: false, tabs: [], // tabs: [{ id, term, name }]
    terms: new Map(), // term -> { session (what it holds), name, own, alive, ending, hook (session written down), title }
    kept: new Set(), names: new Map(), // session -> the name the person gave it
    exp: S0, mainTerm: null, log: [], rows: [], away: [], given: new Map(), failed: null, held: new Set(),
    titles: new Map(), named: new Set(), // Claude's title for each session; those started with --name (Claude names them no more)
  };
  const hooked = () => new Map([...m.terms].filter(([, k]) => k.hook).map(([t, k]) => [t, k.hook]));
  const running = () => new Set([...m.terms].filter(([, k]) => k.alive).map(([t]) => t));
  // bots.js terminalOf: its tabs' terminals and its open chats' still running in another space.
  const liveMainTerm = () => mainTermOf([...m.tabs, ...m.away.filter((t) => m.terms.get(t.term).alive && m.saved.chats.some((c) => c.open && c.term === t.term))].map((t) => ({ term: t.term, own: m.terms.get(t.term).own })), hooked(), m.cfg, m.saved.chats);
  let tn = 0;
  // Herdr: a live terminal's name is taken (terminal.run fails).
  const liveNames = () => new Set([...m.terms.values()].filter((k) => k.alive).map((k) => k.name));
  // What bots.js sees as it picks a name: not the terminals it started a moment ago (terminals() has
  // them only later), but the names it holds as it takes them (bots.js termNameNow).
  const pickName = (main) => { const seen = new Set([...m.terms.values()].filter((k) => k.alive && !k.fresh).map((k) => k.name)); const name = (main ? NAMING.mainTerm : NAMING.chatTerm)(new Set([...seen, ...(NAMING.held ? m.held : [])])); m.held.add(name); return name; };
  const startTerm = (session, name, title = "") => {
    if (liveNames().has(name)) { m.failed ??= `a live terminal is already named "${name}"`; return null; }
    const term = `t${++tn}`; m.terms.set(term, { session, name, own: name === HANDLE, alive: true, ending: false, hook: null, title, fresh: true }); return term;
  };
  const startChat = (chat) => {
    // Resumed: Claude shows the conversation's title again.
    const session = chat?.session ?? sess(), term = startTerm(session, pickName(false), m.titles.get(session) ?? "");
    if (!term) return null;
    m.tabs.push({ id: `tab-${term}`, term, name: "" });
    m.saved = startedChat(m.saved, chat, session, term, now);
    m.space = true;
    return term;
  };
  // bots.js open(): its own terminal by bot.json's session, its tab first, then the chats open when it stopped.
  const start = () => {
    const back = chatsBack(m.saved.chats, m.kept, running(), m.cfg);
    // --name while Claude has no title for it (core.js mainName): its title from then on.
    const rec = m.saved.chats.find((c) => c.session === m.cfg) ?? { id: m.cfg, num: freeNum(m.saved.chats) };
    const argv = mainName(rec, BOT);
    // Never over Claude's own title: Claude would name it no more.
    if (argv.length && m.titles.has(m.cfg) && !m.named.has(m.cfg)) m.failed ??= `--name over Claude's title "${m.titles.get(m.cfg)}"`;
    if (argv.length) { m.titles.set(m.cfg, argv[1]); m.named.add(m.cfg); }
    const term = startTerm(m.cfg, pickName(true), m.titles.get(m.cfg) ?? "");
    if (!term) return;
    m.tabs.unshift({ id: `tab-${term}`, term, name: "" });
    m.saved = startedChat(m.saved, m.saved.chats.find((c) => c.session === m.cfg) ?? rec, m.cfg, term, now);
    m.space = true; m.mainTerm = term;
    for (const c of back) startChat(c);
  };
  // A main that ends before its /clear was written down: bot.json never hears of it (the next start resumes what it named).
  const end = (term) => { const k = m.terms.get(term); if (m.mainTerm === term && k.hook !== k.session) m.exp = m.cfg; k.alive = false; k.ending = false; if (m.mainTerm === term) m.mainTerm = null; };
  const ops = {
    start() { if (!liveMainTerm()) start(); },
    newChat() { if (!liveMainTerm()) start(); startChat(null); },
    turn() { const t = m.tabs.length && pick(m.tabs); if (t) m.kept.add(m.terms.get(t.term).session); },
    hook() { for (const k of m.terms.values()) if (k.alive && !k.hook && rnd() < 0.7) k.hook = k.session; },
    closeTab() { const i = Math.floor(rnd() * m.tabs.length); if (!m.tabs.length) return; const [t] = m.tabs.splice(i, 1); m.terms.get(t.term).ending = true; if (!m.tabs.length) m.space = false; },
    moveTab() { if (m.tabs.length < 2) return; const [t] = m.tabs.splice(Math.floor(rnd() * m.tabs.length), 1); m.tabs.splice(Math.floor(rnd() * (m.tabs.length + 1)), 0, t); },
    moveAway() { if (!m.tabs.length) return; const [t] = m.tabs.splice(Math.floor(rnd() * m.tabs.length), 1); m.away.push(t); if (!m.tabs.length) m.space = false; },
    // Claude names a conversation by what is done in it (not one started with --name), and may again.
    title() { const t = m.tabs.length && pick(m.tabs); if (!t) return; const k = m.terms.get(t.term); if (!k.alive || m.named.has(k.session)) return; k.title = `T${++n}`; for (const s of [k.session, ...(k.past ?? [])]) { m.titles.set(s, k.title); if (!m.names.has(s)) m.given.set(s, k.title); } },
    rename() { const t = m.tabs.length && pick(m.tabs); if (!t) return; t.name = pick(["A", "B", "Mine", "Notes"]) + n; const k = m.terms.get(t.term); for (const s of [k.session, ...(k.past ?? [])]) { m.names.set(s, t.name); m.given.set(s, t.name); } },
    resume() {
      // bots.js chat(): the main's own row starts the bot; one running is shown; else a tab resuming it (core.js resumeOf).
      const r = pick(m.rows.filter((c) => !c.open && !c.closing && c.session && m.kept.has(c.session)) || []);
      const c = r && m.saved.chats.find((y) => y.id === r.id);
      if (!c) return;
      if (resumeOf(c, m.cfg, new Set()) === "main") { if (!liveMainTerm()) start(); return; }
      if (!liveMainTerm()) start();
      const runs = runningSessions(m.saved.chats, running());
      if (resumeOf(c, m.cfg, runs) === "show") return;
      startChat(m.saved.chats.find((y) => y.id === r.id) ?? c);
    },
    clearClosed() { m.saved = forgetChat(m.saved, "*", now); },
    forgetOne() { const r = pick(m.rows.filter((c) => !c.open && !c.closing && !c.main)); if (r) m.saved = forgetChat(m.saved, r.id, now); },
    makeMain() {
      // bots.js makeMain: an open chat's session in bot.json.
      const r = pick(m.rows.filter((c) => c.open && !c.main)); if (!r) return;
      const c = m.saved.chats.find((y) => y.id === r.id); if (!c?.session || !c.open) return;
      // A /clear in it not written down yet: bot.json follows it once it is (its terminal's session).
      m.cfg = c.session; m.exp = m.terms.get(c.term)?.session ?? c.session; m.mainTerm = c.term;
    },
    clearMain() { const k = m.mainTerm && m.terms.get(m.mainTerm); if (!k?.alive || k.ending) return; const s = sess(); if (m.names.has(k.session)) m.names.set(s, m.names.get(k.session)); if (m.given.has(k.session)) m.given.set(s, m.given.get(k.session)); if (m.titles.has(k.session)) m.titles.set(s, m.titles.get(k.session)); if (m.named.has(k.session)) m.named.add(s); k.past = [...(k.past ?? []), k.session]; k.session = s; k.hook = null; m.exp = s; },
    stop() { for (const t of m.tabs) end(t.term); m.tabs = []; m.space = false; },
    restart() { for (const t of m.tabs) t.name = ""; m.saved = tidyChats(m.saved, m.cfg, now); },
    stale() {
      // Another writer (an older version): a stand-in for a tab, a closed copy, its main closed, its order shuffled.
      const c = [...m.saved.chats];
      const t = m.tabs.length && pick(m.tabs);
      if (t && rnd() < 0.5) c.unshift({ id: `t-${t.term}-x`, session: null, term: t.term, title: "", name: "", open: true, at: now });
      const d = c.length && pick(c);
      if (d?.session && rnd() < 0.5) c.push({ ...d, id: `${d.id}-copy`, open: false, title: "", name: "", at: now });
      m.saved = { chats: c.sort(() => rnd() - 0.5), workers: {} };
      m.staleNow = true;
    },
  };
  // One tick of bots.js: chatsOf (syncChats), chatsSync (settleChats, bot.json, tabs named again).
  const sync = (saved) => {
    const live = m.tabs.map((t) => ({ term: t.term, title: NAMING.title(m.terms.get(t.term).title), name: t.name, own: m.terms.get(t.term).own }));
    const closing = new Set([...m.terms].filter(([, k]) => k.ending).map(([t]) => t));
    const r = syncChats(saved, live, hooked(), m.space, now, 5, running(), closing, m.cfg);
    const out = { chats: settleChats(r.saved.chats, hooked(), m.kept, new Set(r.live.map((c) => c.id)), r.main), workers: {} };
    return { r, out, cfg: r.main ?? m.cfg };
  };
  const view = (rows) => JSON.stringify(rows.map((c) => [c.session, c.open, Boolean(c.closing), Boolean(c.main), c.name]));
  const check = (r) => {
    const why = [];
    const s = m.saved.chats.filter((c) => c.session).map((c) => c.session);
    if (new Set(s).size !== s.length) why.push("a conversation has two chats");
    const held = [...m.terms.values()].filter((k) => k.alive && !k.ending).map((k) => k.session);
    if (new Set(held).size !== held.length) why.push("a conversation runs in two terminals");
    const mains = r.rows.filter((c) => c.main);
    if (mains.length > 1 || (mains.length && !r.rows[0].main)) why.push("the main isn't the first row");
    if (mains.length && mains[0].session !== m.cfg) why.push("the main row isn't bot.json's session");
    const pending = m.mainTerm && m.terms.get(m.mainTerm)?.alive && m.terms.get(m.mainTerm).hook !== m.terms.get(m.mainTerm).session;
    if (!pending && m.cfg !== m.exp) why.push(`bot.json's session moved (${m.cfg} for ${m.exp})`);
    for (const c of m.saved.chats) if (c.session && m.names.has(c.session) && c.name !== m.names.get(c.session)) why.push(`a name was lost (${c.name || "none"} for ${m.names.get(c.session)})`);
    for (const t of m.tabs) { const k = m.terms.get(t.term); if (k.hook && m.names.has(k.hook) && m.saved.chats.some((c) => c.session === k.hook) && t.name !== m.names.get(k.hook)) why.push("a tab isn't named again"); }
    // The main can always be started (Start the bot, Resume on its row).
    if (m.failed) why.push(`a start went wrong: ${m.failed}`);
    else if (!liveMainTerm() && liveNames().has(NAMING.mainTerm(liveNames()))) why.push(`the main can't start: a live terminal is named "${NAMING.mainTerm(liveNames())}"`);
    // A conversation's name goes with it (Make main, a drag, Close, Resume), and its tab shows the same.
    const shown = NAMING.shown(r.rows);
    r.rows.forEach((c, i) => {
      if (!c.session) return;
      if (m.given.has(c.session) && m.given.get(c.session) !== shown[i]) why.push(`a conversation's name changed (${shown[i]} for ${m.given.get(c.session)})`);
      m.given.set(c.session, shown[i]);
      const t = c.open && m.tabs.find((y) => y.term === c.term);
      if (t && (t.name || m.terms.get(t.term).title) && (t.name || m.terms.get(t.term).title) !== shown[i]) why.push(`a tab shows "${t.name || m.terms.get(t.term).title}" where the list shows "${shown[i]}"`);
    });
    // A tab is named only by the person's name for it: Claude's naming is never taken over.
    for (const x of r.renames) { const k = m.terms.get(x.term); if (![k.session, ...(k.past ?? [])].some((s) => m.names.get(s) === x.name)) why.push(`a tab named "${x.name}", not the person's name for it`); }
    const firstClosed = r.rows.findIndex((c) => !c.open && !c.main);
    if (firstClosed >= 0 && r.rows.slice(firstClosed).some((c) => c.open)) why.push("a closed row above an open one");
    return why;
  };
  for (let step = 0, len = 20 + Math.floor(rnd() * 21); step < len; step++) {
    const op = pick(Object.keys(ops));
    m.staleNow = false; m.held.clear();
    for (const k of m.terms.values()) k.fresh = false;
    const before = m.saved;
    ops[op]();
    m.log.push(op);
    if (process.env.BOT_MODEL_TRACE == seed) console.log(op, JSON.stringify({ tabs: m.tabs.map((t) => `${t.term}${t.name ? `[${t.name}]` : ""}`), terms: [...m.terms].filter(([, k]) => k.alive).map(([t, k]) => `${t}:${k.session.slice(6, 8)}:${k.hook ? "h" : "-"}${k.own ? ":own" : ""}`), cfg: m.cfg.slice(6, 8), exp: m.exp.slice(6, 8), mainTerm: m.mainTerm, saved: m.saved.chats.map((c) => `${c.id.slice(0, 10)}:${c.term}:${(c.session ?? "-").slice(6, 8)}:${c.open ? "o" : "c"}:${c.name}`) }));
    now += 100;
    // What a tick makes of it; after another writer, the same as without it.
    const { r, out, cfg } = sync(m.saved);
    if (m.staleNow) {
      const clean = sync(before);
      if (view(clean.r.rows) !== view(r.rows) || clean.cfg !== cfg) return { seed, log: m.log, why: [`another writer's chats.json shows differently: ${view(r.rows)} for ${view(clean.r.rows)}`] };
    }
    m.saved = out; m.cfg = cfg; m.rows = r.rows;
    for (const x of r.renames) { const t = m.tabs.find((y) => y.term === x.term); if (t) t.name = x.name; }
    for (const [term, k] of m.terms) if (k.ending) end(term);
    if (m.mainTerm && !m.terms.get(m.mainTerm).alive) m.mainTerm = null;
    const why = check(r);
    if (why.length) return { seed, log: m.log, why };
  }
  return null;
}
ok("chats: any order of what is done to a bot keeps one chat a conversation, its main first and bot.json's, names, closed ones last", () => {
  const bad = [];
  // More with BOT_MODEL_SEEDS=20000 (BOT_MODEL_TRACE=<seed> prints one sequence step by step).
  const seeds = Number(process.env.BOT_MODEL_SEEDS) || 3000;
  // The sequences that found a fault while this was written, kept: a name lost when another writer's copy
  // folded (3291, 3780, 4790), a main /clear in another space (16, 697), Make main over an unwritten /clear (2938)…
  const found = [7, 11, 16, 65, 196, 678, 684, 697, 2157, 2171, 2938, 3291, 3780, 4790];
  for (const seed of [...found, ...Array.from({ length: seeds }, (_, i) => i + 1)]) { if (bad.length >= 3) break; const f = botModel(seed); if (f) bad.push(f); }
  assert.deepEqual(bad.map((f) => `seed ${f.seed}: ${f.why.join("; ")}\n  ${f.log.join(" ")}`), []);
});
ok("chats: Resume never starts a conversation twice: the main's row starts the bot, one running (its tab not there yet) is shown", () => {
  // Just started: the main (S1) and a chat back (S2) written down in t1 and t2; their tabs not shown yet; S3 closed.
  let saved = startedChat(parseChats(null), null, S1, "t1", 10);
  saved = startedChat(saved, { id: "c2", session: S2 }, S2, "t2", 10);
  saved = { ...saved, chats: [...saved.chats, { id: "c3", session: S3, term: "t3", title: "", name: "", open: false, at: 5 }] };
  const runs = runningSessions(saved.chats, new Set(["t1", "t2"]));
  assert.deepEqual([...runs].sort(), [S1, S2].sort());
  assert.equal(resumeOf(saved.chats.find((c) => c.session === S1), S1, runs), "main");
  assert.equal(resumeOf(saved.chats.find((c) => c.id === "c2"), S1, runs), "show");
  assert.equal(resumeOf(saved.chats.find((c) => c.id === "c3"), S1, runs), "start");
  // The main's row is "main" even with nothing running (the bot starts; its main comes back with it).
  assert.equal(resumeOf(saved.chats.find((c) => c.session === S1), S1, new Set()), "main");
});
ok("chats: one closed before its session was read is kept a minute, unlisted, for chatsSync to look it up", () => {
  let r = syncChats({ chats: [{ id: S1, session: S1, term: "t1", title: "", open: true, at: 10 }], workers: {} }, [{ term: "t1", title: "" }, { term: "t3", title: "" }], new Map([["t1", S1]]), true, 100);
  const id = r.live[1].id;
  // Its tab closed; its session still not read.
  r = syncChats(r.saved, [{ term: "t1", title: "" }], new Map([["t1", S1]]), true, 200);
  assert.deepEqual(r.saved.chats.map((c) => [c.id, c.session, c.open]), [[S1, S1, true], [id, null, false]]);
  assert.deepEqual(r.rows.map((c) => c.id), [S1]);
  // Its session found (chatsSync reads sessions.txt): a dim row where it was.
  const found = { ...r.saved, chats: r.saved.chats.map((c) => (c.id === id ? { ...c, session: S2 } : c)) };
  r = syncChats(found, [{ term: "t1", title: "" }], new Map([["t1", S1]]), true, 300);
  assert.deepEqual(r.rows.map((c) => [c.id, c.open]), [[S1, true], [id, false]]);
  // Never found: gone after a minute.
  r = syncChats({ chats: [{ id: S1, session: S1, term: "t1", title: "", open: true, at: 10 }, { id, session: null, term: "t3", title: "", open: false, at: 200 }], workers: {} }, [{ term: "t1", title: "" }], new Map([["t1", S1]]), true, 60300);
  assert.deepEqual(r.saved.chats.map((c) => c.id), [S1]);
});
ok("chats: its space closed (the bot stopped), they stay open to come back in their order", () => {
  const saved = { chats: [{ id: "a", session: S1, term: "t5", title: "A", open: true, at: 1 }, { id: "b", session: S2, term: "t6", title: "B", open: true, at: 1 }], workers: {} };
  const r = syncChats(saved, [], new Map(), false, 50);
  assert.deepEqual(r.saved.chats.map((c) => [c.id, c.open]), [["a", true], ["b", true]]);
  assert.deepEqual(r.closed, []);
  assert.deepEqual(chatsBack(r.saved.chats, new Set([S1, S2]), new Set(), S1).map((c) => c.id), ["b"]);
});
ok("chats: rows: the main first, the open ones in their tabs' order, then the closed ones, the last closed first", () => {
  const sessions = new Map([["t1", S1], ["t2", S2], ["t3", S3]]);
  let r = syncChats(parseChats(null), [{ term: "t1", own: true }, { term: "t2" }, { term: "t3" }], sessions, true, 10, 5, new Set(["t1", "t2", "t3"]), new Set(), S1);
  assert.deepEqual(r.rows.map((c) => c.session), [S1, S2, S3]);
  // The middle tab closed: after the open ones, dimmed.
  r = syncChats(r.saved, [{ term: "t1", own: true }, { term: "t3" }], sessions, true, 20, 5, new Set(["t1", "t3"]), new Set(), S1);
  assert.deepEqual(r.rows.map((c) => [c.session, c.open]), [[S1, true], [S3, true], [S2, false]]);
  // The last tab dragged first: the open ones in their tabs' order, the main still first.
  r = syncChats(r.saved, [{ term: "t3" }, { term: "t1", own: true }], sessions, true, 30, 5, new Set(["t1", "t3"]), new Set(), S1);
  assert.deepEqual(r.rows.map((c) => c.session), [S1, S3, S2]);
  // Another closed later: the last closed first.
  r = syncChats(r.saved, [{ term: "t1", own: true }], sessions, true, 40, 5, new Set(["t1"]), new Set(), S1);
  assert.deepEqual(r.rows.map((c) => [c.session, c.open]), [[S1, true], [S3, false], [S2, false]]);
});
ok("chats: one closed before the bot had its space (an earlier chat) goes after the open tabs, not above the main", () => {
  const old = { chats: [{ id: "old", session: S2, term: "t5", title: "Old", open: false, at: 100 }], workers: {} };
  let r = syncChats(old, [{ term: "t1", own: true }, { term: "t3" }], new Map([["t1", S1], ["t3", S3]]), true, 500, 5, new Set(["t1", "t3"]), new Set(), S1);
  assert.deepEqual(r.rows.map((c) => [c.session, c.open]), [[S1, true], [S3, true], [S2, false]]);
  const written = { chats: [old.chats[0], { id: S1, session: S1, term: "t1", title: "", open: true, at: 500 }], workers: {} };
  r = syncChats(written, [{ term: "t1", own: true }], new Map([["t1", S1]]), true, 600, 5, new Set(["t1"]), new Set(), S1);
  assert.deepEqual(r.rows.map((c) => [c.session, c.open]), [[S1, true], [S2, false]]);
  assert.deepEqual(r.saved.chats.map((c) => c.id), [S1, "old"]);
});
ok("chats: closed ones listed: the last few, only those with a session, not taken off", () => {
  const chats = [
    { id: "old", session: S1, title: "Old", open: false, at: 10 },
    { id: "new", session: S2, title: "New", open: false, at: 30 },
    { id: "none", session: null, title: "", open: false, at: 40 },
    { id: "mid", session: S3, title: "Mid", open: false, at: 20 },
  ];
  // Closed under a minute ago without a session: kept (for its session to be looked up), not listed.
  assert.deepEqual(syncChats({ chats, workers: {} }, [], new Map(), true, 99, 2).saved.chats.map((c) => c.id), ["new", "mid", "none"]);
  const r = syncChats({ chats, workers: { w: "old" } }, [], new Map(), true, 60099, 2);
  assert.deepEqual(r.closed.map((c) => c.id), ["new", "mid"]);
  assert.deepEqual(r.saved.chats.map((c) => c.id), ["new", "mid"]);
  assert.deepEqual(r.saved.workers, { w: "old" });
  // Taken off the list: not shown, kept a minute for its Undo, then dropped.
  const off = forgetChat(r.saved, "new", 100);
  let s = syncChats(off, [], new Map(), true, 120, 2);
  assert.deepEqual(s.closed.map((c) => c.id), ["mid"]);
  assert.deepEqual(s.saved.chats.map((c) => c.id), ["mid", "new"]);
  const back = syncChats(forgetChat(s.saved, "new", 130, true), [], new Map(), true, 140, 2);
  assert.deepEqual(back.closed.map((c) => c.id), ["new", "mid"]);
  s = syncChats(s.saved, [], new Map(), true, 100 + 61000, 2);
  assert.deepEqual(s.saved.chats.map((c) => c.id), ["mid"]);
  // All of them at once.
  assert.deepEqual(syncChats(forgetChat(r.saved, "*", 100), [], new Map(), true, 110, 2).closed, []);
  assert.equal(parseChats(JSON.stringify(off)).chats[0].gone, 100);
  assert.equal("gone" in parseChats('{"chats":[{"id":"x","gone":"no"}]}').chats[0], false);
});
ok("chats: how the bot's own conversation starts, and which chats come back with it", () => {
  const kept = new Set([S1, S2]);
  // Its own session, never the folder's latest (which may be a chat's).
  assert.deepEqual(mainStart({ session: S1, tracked: true, kept }), ["--resume", S1]);
  // A bot from before the hook: as before, the folder's latest.
  assert.deepEqual(mainStart({ session: S1, tracked: undefined, kept }), ["--continue"]);
  // Its session not in Claude's folder (it never said anything): a new one by its id, never the
  // folder's latest (one of its chats' may be).
  assert.deepEqual(mainStart({ session: S3, tracked: true, kept }), ["--session-id", S3]);
  // Nothing kept: a new one by its id.
  assert.deepEqual(mainStart({ session: S3, tracked: true, kept: new Set() }), ["--session-id", S3]);
  const chats = [
    { id: "a", session: S1, term: "t5", open: true },
    { id: "b", session: S2, term: "t6", open: true }, // running already
    { id: "c", session: S3, term: "t7", open: true }, // Claude no longer has it
    { id: "d", session: S1, term: "t8", open: false }, // closed: an earlier one
    { id: "e", session: null, term: "t9", open: true }, // never got a session
  ];
  assert.deepEqual(chatsBack(chats, kept, new Set(["t6"])).map((c) => c.id), ["a"]);
});
ok("chats: a terminal's title as a chat's name", () => {
  assert.equal(chatTitle("✳ Fix the flash"), "Fix the flash");
  assert.equal(chatTitle("⠐ 修 bot 面板"), "修 bot 面板");
  assert.equal(chatTitle("Claude Code"), "");
  assert.equal(chatTitle(""), "");
  assert.equal(chatTitle(null), "");
});
ok("chats: whose work an item is, by who started its sub-agents", () => {
  const named = new Set(["w-a", "w-b", "t44", "w-old"]);
  const chatOf = (term) => ({ t1: "main", t5: "c1" })[term] ?? null;
  const workers = ownWorkers({ "w-old": "c9", gone: "c1" }, [
    { name: "w-a", term: "t40", parent: "t1" }, // the bot's own conversation started it
    { name: null, term: "t44", parent: "t5" }, // a chat did, and the item names it by address
    { name: "w-x", term: "t45", parent: "t5" }, // no item names it
    { name: "w-b", term: "t46", parent: "t40" }, // a sub-agent's own helper: not a conversation's
  ], chatOf, named);
  assert.deepEqual(workers, { "w-old": "c9", "w-a": "main", t44: "c1" });
  assert.equal(chatOfItem({ workers: ["w-b", "t44"] }, workers), "c1");
  assert.equal(chatOfItem({ workers: ["w-a"] }, workers), "main");
  assert.equal(chatOfItem({ workers: ["w-b"] }, workers), null);
  assert.equal(chatOfItem({ workers: [] }, workers), null);
});
ok("chats: two files with one number", () => {
  const f = (file, id) => ({ file: `C:/b/work/${file}`, id });
  assert.deepEqual(sameNumbers([f("045-a.md", "45"), f("044-x.md", "44"), f("045-b.md", "045"), f("046-c.md", "46")]), [["045-a.md", "045-b.md"]]);
  assert.deepEqual(sameNumbers([f("1-a.md", "1"), f("2-b.md", "2")]), []);
});
ok("chats: what a conversation is told of the open work, another chat's marked", () => {
  const w = (file, status, title) => ({ file: `C:/b/work/${file}`, status, title, workers: [] });
  const items = [w("044-a.md", "working", "Mine"), w("045-b.md", "working", "Theirs"), w("046-c.md", "waiting", "Nobody's"), w("047-d.md", "done", "Old")];
  const owner = (i) => ({ "044-a.md": { term: "t1", session: S1 }, "045-b.md": { term: "", session: S2 } })[base(i.file)] ?? null;
  // The list stays text for people (a hook from before chats prints it as it is); whose each is goes beside it.
  assert.equal(openWorkText(items), "Open work items in work/ (read an item's file before you go on with it):\n- 044-a.md: Mine (working)\n- 045-b.md: Theirs (working)\n- 046-c.md: Nobody's (waiting)\n");
  assert.equal(openWorkOwners(items, owner), `044-a.md\tt1\t${S1}\n045-b.md\t-\t${S2}\n`);
  assert.equal(openWorkOwners(items, () => null), "");
});
if (sh) ok("chats: the session hooks, run (sh)", () => {
  const dir = mkdtempSync(`${tmpdir()}/hcb-hook-`).replace(/\\/g, "/");
  try {
    mkdirSync(`${dir}/.claude`, { recursive: true });
    const w = (file, status, title) => ({ file: `C:/b/work/${file}`, status, title, workers: [] });
    const owner = (i) => ({ "044-a.md": { term: "t1", session: S1 }, "045-b.md": { term: "t7", session: S2 } })[base(i.file)] ?? null;
    const items = [w("044-a.md", "working", "Mine: a title with a colon"), w("045-b.md", "needs_you", "Theirs"), w("046-c.md", "waiting", "Nobody's")];
    const list = openWorkText(items);
    writeFileSync(`${dir}/.claude/open-work.txt`, list);
    // A hook from before chats (cat), before the owners' file is there too: the list for people, as it is.
    assert.equal(spawnSync(sh, ["-c", `cat "${dir}/.claude/open-work.txt"`], { encoding: "utf8" }).stdout, list);
    assert.equal(spawnSync(sh, ["-c", openWorkHook(dir)], { input: "{}", encoding: "utf8" }).stdout.replace(/\r/g, ""), list);
    writeFileSync(`${dir}/.claude/open-work-owners.txt`, openWorkOwners(items, owner));
    const hook = (cmd, term, session) => spawnSync(sh, ["-c", cmd], { input: JSON.stringify({ session_id: session, hook_event_name: "SessionStart", source: "startup", cwd: dir }), encoding: "utf8", env: { ...process.env, HC_TERMINAL_ID: term } });
    // The session one: nothing printed, a line written; a /clear writes the new one after it.
    let r = hook(sessionHook(dir), "t1", S1);
    assert.equal(r.stdout, "");
    hook(sessionHook(dir), "t1", S3);
    hook(sessionHook(dir), "", S2); // not in Herdr: nothing to write
    const lines = readFileSync(`${dir}/.claude/sessions.txt`, "utf8").trim().split("\n");
    assert.deepEqual(lines, [`t1\t${S1}`, `t1\t${S3}`]);
    assert.equal(parseSessions(lines.join("\n")).get("t1"), S3);
    // The open work: in the bot's own conversation (t1, after a /clear: another session) the other chat's is marked.
    r = hook(openWorkHook(dir), "t1", S3);
    assert.equal(r.stdout.replace(/\r/g, ""), "Open work items in work/ (read an item's file before you go on with it):\n- 044-a.md: Mine: a title with a colon (working)\n- 045-b.md: Theirs (needs_you) — another chat's\n- 046-c.md: Nobody's (waiting)\n");
    // In that chat, resumed in another terminal (the same session): the bot's own is marked.
    r = hook(openWorkHook(dir), "t9", S2);
    assert.equal(r.stdout.replace(/\r/g, ""), "Open work items in work/ (read an item's file before you go on with it):\n- 044-a.md: Mine: a title with a colon (working) — another chat's\n- 045-b.md: Theirs (needs_you)\n- 046-c.md: Nobody's (waiting)\n");
    // The owners' file cut short, edited by hand or garbage: a line that doesn't read marks nothing.
    const plain = list.replace(/\r/g, "");
    for (const bad of ["046-c.md\n", "046-c.md\tt7\n", "\0\0\n\t\t\n", ""]) {
      writeFileSync(`${dir}/.claude/open-work-owners.txt`, bad);
      assert.equal(hook(openWorkHook(dir), "t1", S3).stdout.replace(/\r/g, ""), plain);
    }
    // Both gone: nothing printed, nothing failed.
    rmSync(`${dir}/.claude/open-work-owners.txt`); rmSync(`${dir}/.claude/open-work.txt`);
    assert.equal(hook(openWorkHook(dir), "t1", S3).stdout, "");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---- The work command (work.js), run in sh as a bot runs it -------------------------------------
const workBot = () => {
  const root = mkdtempSync(`${tmpdir()}/hcb-work-`).replace(/\\/g, "/"), dir = `${root}/bots/zz-w`;
  mkdirSync(`${dir}/.claude`, { recursive: true });
  writeFileSync(`${dir}/.claude/work`, WORK_SH);
  // term: HC_TERMINAL_ID; input: stdin (closed after it).
  const run = (args, { input = "", term = "t1", session = "" } = {}) => {
    const r = spawnSync(sh, [`${dir}/.claude/work`, ...args], { input, encoding: "utf8", env: { ...process.env, HC_TERMINAL_ID: term, CLAUDE_CODE_SESSION_ID: session } });
    return { code: r.status, out: r.stdout.replace(/\r/g, ""), err: r.stderr.replace(/\r/g, "") };
  };
  const file = (name) => readFileSync(`${dir}/work/${name}`, "utf8");
  const item = (name) => parseWork(file(name), `${dir}/work/${name}`);
  return { root, dir, run, file, item, done: () => rmSync(root, { recursive: true, force: true }) };
};
ok("work command: its text is a plain sh script", () => {
  assert.ok(!WORK_SH.includes("\r"));
  assert.ok(WORK_SH.startsWith("# work: "));
});
if (sh) ok("work command: new, set, list; texts as they are", () => {
  const w = workBot();
  try {
    writeFileSync(`${w.dir}/.claude/sessions.txt`, `t1\t${S1}\nt2\t${S2}\nt1\t${S3}\n`);
    const task = "Fix it: line 1\n第二行 with 'quotes', \"double\", $HOME, `ticks` and C:\\path\\n\n\n- a list";
    let r = w.run(["new", "Fix: the \"flash\" \\ 中文", "--project", "C:/code/x", "--worker", "w1", "--task", "-"], { input: task + "\n" });
    assert.equal(r.code, 0, r.err);
    assert.equal(r.out, "001-fix-the-flash.md\n");
    assert.equal(w.file("001-fix-the-flash.md"), `---\nid: 1\ntitle: Fix: the "flash" \\ 中文\nstatus: working\nproject: C:/code/x\nworkers: [w1]\nwaiting_for:\n---\n## Task\n${task}\n`);
    let i = w.item("001-fix-the-flash.md");
    assert.deepEqual([i.id, i.title, i.status, i.project, i.workers], ["1", "Fix: the \"flash\" \\ 中文", "working", "C:/code/x", ["w1"]]);
    // A title with no letters a file name can take; the next number.
    assert.equal(w.run(["new", "只有中文", "--project", "P"]).out, "002-work.md\n");
    // Needs you: its Question, multi-line from stdin.
    r = w.run(["set", "1", "needs_you", "--ask", "-", "--worker", "w2", "--worker", "w1"], { input: "Ship it?\n- Yes, 'now'\n- Later \\o/" });
    assert.equal(r.code, 0, r.err);
    assert.equal(r.out, "001-fix-the-flash.md: needs_you\n");
    i = w.item("001-fix-the-flash.md");
    assert.deepEqual([i.status, i.question, i.workers], ["needs_you", "Ship it?\n- Yes, 'now'\n- Later \\o/", ["w1", "w2"]]);
    // Waiting: what for; the Question goes with needs_you; a Result added as given.
    r = w.run(["set", "001-fix-the-flash.md", "waiting", "--for", "the person's OK", "--result", "Tried A; it failed."]);
    assert.equal(r.code, 0, r.err);
    i = w.item("001-fix-the-flash.md");
    assert.deepEqual([i.status, i.waiting_for, i.question, i.result], ["waiting", "the person's OK", "", "Tried A; it failed."]);
    // Done: the Result grows; what it waits for goes; the task stays.
    r = w.run(["set", "1", "done", "--result", "-"], { input: "Changed X.\nTests: 12 passed.\n" });
    assert.equal(r.code, 0, r.err);
    i = w.item("001-fix-the-flash.md");
    assert.deepEqual([i.status, i.waiting_for, i.result], ["done", "", "Tried A; it failed.\n\nChanged X.\nTests: 12 passed."]);
    assert.ok(w.file("001-fix-the-flash.md").includes(`## Task\n${task}\n## Result\n`));
    // The open ones, for the bot itself.
    assert.equal(w.run(["list"]).out, "002-work.md  working  只有中文\n");
    w.run(["set", "2", "canceled"]);
    assert.equal(w.run(["list"]).out, "No open work items.\n");
    // Who made each (the terminal and the session it holds now, the session hook's), and every change.
    assert.deepEqual(parseMade(readFileSync(`${w.dir}/.claude/work-made.txt`, "utf8")).get("001-fix-the-flash.md"), { term: "t1", session: S3 });
    const log = readFileSync(`${w.dir}/.claude/work-log.tsv`, "utf8").trim().split("\n").map((l) => l.split("\t"));
    assert.deepEqual(log.map((l) => [l[1], l[3], l[4].split(" ")[0]]), [["t1", "001-fix-the-flash.md", "new"], ["t1", "002-work.md", "new"], ["t1", "001-fix-the-flash.md", "set"], ["t1", "001-fix-the-flash.md", "set"], ["t1", "001-fix-the-flash.md", "set"], ["t1", "002-work.md", "set"]]);
    assert.ok(log.every((l) => l.length === 5 && /^\d{4}-\d\d-\d\dT/.test(l[0])));
    // Nothing of it in work/ for the mod to take as an item.
    assert.deepEqual(readdirSync(`${w.dir}/work`).sort(), ["001-fix-the-flash.md", "002-work.md"]);
  } finally { w.done(); }
});
if (sh) ok("work command: refusals say how to fix the call", () => {
  const w = workBot();
  try {
    w.run(["new", "A", "--project", "P"]);
    const no = (args, has, input = "") => { const r = w.run(args, { input }); assert.equal(r.code, 2, args.join(" ")); assert.ok(r.err.startsWith("work: ") && r.err.includes(has), r.err); assert.equal(r.out, ""); };
    const cmd = "sh ~/.herdr-claude-bot/bots/zz-w/.claude/work";
    no(["new", "A"], "--project <its folder");
    no(["new", "--project", "P"], `${cmd} new "<title>" --project <folder>`);
    no(["new", "A", "B", "--project", "P"], "one quoted argument");
    no(["new", "A", "--project", "P", "--status", "x"], "new doesn't take --status");
    no(["set", "1", "finished"], "\"finished\" isn't a status: use working, waiting, needs_you, done or canceled");
    no(["set", "1", "needs_you"], `${cmd} set 1 needs_you --ask "<question>"`);
    no(["set", "1", "needs_you", "--ask", "-"], "needs_you needs", "  \n");
    no(["set", "1", "waiting"], `${cmd} set 1 waiting --for "<what>"`);
    no(["set", "1", "working", "--for", "x"], "--for goes with waiting only");
    no(["set", "1", "working", "--ask", "x"], "--ask goes with needs_you only");
    no(["set", "1", "done"], `done needs a Result: what changed and how you checked it. ${cmd} set 1 done --result - <<'EOF'`);
    no(["set", "1", "needs_you", "--ask", "-", "--result", "-"], "only one text can be -");
    no(["set", "1"], "say what changes");
    no(["set", "9", "done"], `there is no work item 9 in work/. The open ones: ${cmd} list`);
    no(["set", "x1", "done"], "\"x1\" isn't a work item's number or file name");
    // Its file name without .md, as a bot may give it (seen with a real bot).
    assert.equal(w.run(["set", "001-a", "waiting", "--for", "x"]).code, 0);
    assert.equal(w.run(["set", "001-a", "working"]).code, 0);
    assert.ok(w.file("001-a.md").includes("\nwaiting_for:\n"));
    no(["frob"], "Usage:");
    // A number two items share (two conversations before the command): by its file name then.
    writeFileSync(`${w.dir}/work/001-other.md`, "---\nid: 1\ntitle: Other\nstatus: working\n---\n");
    no(["set", "1", "canceled"], "more than one work item is 1 (001-a.md 001-other.md): give its file name instead");
    assert.equal(w.run(["set", "001-other.md", "canceled"]).code, 0);
    // Nothing was changed by a refused call.
    assert.equal(w.item("001-a.md").status, "working");
    assert.equal(w.file("001-a.md").includes("Question"), false);
  } finally { w.done(); }
});
if (sh) ok("work command: reads stdin only for a text given as -", () => {
  const w = workBot();
  try {
    w.run(["new", "A", "--project", "P"]);
    // A Bash call with a heredoc in it leaves its other commands a stdin that stays open: never read it.
    // (The pipe waits for sleep: when the command ended is when it touched its stamp.)
    const t = Date.now(), r = spawnSync(sh, ["-c", `sleep 4 | { sh "${w.dir}/.claude/work" set 1 working --worker w9 && : > "${w.root}/stamp"; }`], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    const took = statSync(`${w.root}/stamp`).mtimeMs - t;
    assert.ok(took < 3000, `${took} ms`);
    assert.deepEqual(w.item("001-a.md").workers, ["w9"]);
  } finally { w.done(); }
});
if (sh) ok("work command: two conversations at once never take one number", () => {
  const w = workBot();
  try {
    const r = spawnSync(sh, ["-c", `for i in 1 2 3 4 5 6 7 8; do HC_TERMINAL_ID=t$i sh "${w.dir}/.claude/work" new "Item $i" --project P </dev/null & done; wait`], { encoding: "utf8" });
    assert.equal(r.stderr, "");
    const names = readdirSync(`${w.dir}/work`).sort();
    assert.equal(names.length, 8);
    assert.deepEqual(names.map((n) => n.slice(0, 3)), ["001", "002", "003", "004", "005", "006", "007", "008"]);
    // Each made by its own conversation.
    const made = parseMade(readFileSync(`${w.dir}/.claude/work-made.txt`, "utf8"));
    for (const n of names) assert.equal(made.get(n).term, `t${w.item(n).title.slice(5)}`);
    // The next one goes past the archive's numbers too.
    mkdirSync(`${w.dir}/work/archive`);
    writeFileSync(`${w.dir}/work/archive/031-old.md`, "---\ntitle: Old\nstatus: done\n---\n");
    assert.equal(w.run(["new", "After", "--project", "P"]).out, "032-after.md\n");
  } finally { w.done(); }
});
if (sh) ok("work command: a file from before it (any format a bot wrote) is changed in place", () => {
  const w = workBot();
  try {
    mkdirSync(`${w.dir}/work`);
    const old = "---\r\nid: 12\r\ntitle: \"Fix: the flash\"\r\nstatus: needs_you\r\nproject: C:/code/x\r\nworkers: [w12-fix, \"t41\"]\r\n---\r\n## Question\r\nShip it?\r\n\r\n## Result\r\nTests pass\r\n## Log\r\n- 20:31: started\r\n";
    writeFileSync(`${w.dir}/work/012-fix.md`, old);
    const r = w.run(["set", "12", "done", "--worker", "t41", "--worker", "t50"]);
    assert.equal(r.code, 0, r.err);
    assert.equal(w.file("012-fix.md"), "---\nid: 12\ntitle: \"Fix: the flash\"\nstatus: done\nproject: C:/code/x\nworkers: [w12-fix, t41, t50]\n---\n## Result\nTests pass\n## Log\n- 20:31: started\n");
    // No workers or waiting_for lines: added when needed. Needs you's Question goes before the Result.
    writeFileSync(`${w.dir}/work/013-bare.md`, "---\ntitle: Bare\nstatus: working\n---\nNotes before any section.\n## Result\nSo far\n");
    w.run(["set", "13", "needs_you", "--ask", "Which one?", "--worker", "w"]);
    assert.equal(w.file("013-bare.md"), "---\ntitle: Bare\nstatus: needs_you\nworkers: [w]\n---\nNotes before any section.\n## Question\nWhich one?\n## Result\nSo far\n");
    w.run(["set", "13", "waiting", "--for", "CI"]);
    assert.equal(w.item("013-bare.md").waiting_for, "CI");
    // Not a work item: left as it is.
    writeFileSync(`${w.dir}/work/014-notes.md`, "just notes\n");
    const n = w.run(["set", "14", "working"]);
    assert.equal(n.code, 2);
    assert.ok(n.err.includes("no --- header"));
    assert.equal(w.file("014-notes.md"), "just notes\n");
  } finally { w.done(); }
});
if (sh) ok("work command: the write hook writes down who made an item written by hand", () => {
  const w = workBot();
  try {
    mkdirSync(`${w.dir}/work`);
    writeFileSync(`${w.dir}/work/005-hand.md`, "---\ntitle: Hand\nstatus: working\n---\n");
    const hook = (path, term, session, tool = "Write") => spawnSync(sh, ["-c", workHook(w.dir)], { input: JSON.stringify({ session_id: session, hook_event_name: "PostToolUse", tool_name: tool, tool_input: { file_path: path, content: '"file_path": "C:\\\\elsewhere\\\\work\\\\x.md"' } }), encoding: "utf8", env: { ...process.env, HC_TERMINAL_ID: term } });
    // Claude on Windows names it with backslashes.
    let r = hook(w.dir.replace(/\//g, "\\") + "\\work\\005-hand.md", "t3", S2);
    assert.equal(r.status, 0);
    assert.equal(r.stdout, "");
    // A later write by another conversation doesn't take it over; other files aren't work items.
    hook(`${w.dir}/work/005-hand.md`, "t4", S3, "Edit");
    hook(`${w.dir}/CLAUDE.md`, "t4", S3);
    hook(`${w.dir}/work/reports/005.md`, "t4", S3);
    hook(`${w.root}/bots/zz-other/work/005-hand.md`, "t4", S3);
    const made = readFileSync(`${w.dir}/.claude/work-made.txt`, "utf8").trim().split("\n");
    assert.equal(made.length, 1);
    assert.deepEqual(parseMade(made.join("\n")).get("005-hand.md"), { term: "t3", session: S2 });
    assert.equal(readFileSync(`${w.dir}/.claude/work-log.tsv`, "utf8").trim().split("\n").length, 2);
    // Without the command there (a bot from before it): nothing printed, nothing failed.
    rmSync(`${w.dir}/.claude/work`);
    r = hook(`${w.dir}/work/005-hand.md`, "t3", S2);
    assert.equal(r.status, 0);
    assert.equal(r.stdout + r.stderr, "");
  } finally { w.done(); }
});
ok("work command: which conversation made an item", () => {
  const made = parseMade(`001-a.md\tt1\t${S1}\t2026\n001-a.md\tt9\t${S2}\t2026\n002-b.md\tt7\t-\t2026\n003-c.md\t\t${S3}\n\nbad\n`);
  assert.deepEqual([...made.keys()], ["001-a.md", "002-b.md", "003-c.md"]);
  assert.deepEqual(made.get("001-a.md"), { term: "t1", session: S1 });
  assert.deepEqual(made.get("002-b.md"), { term: "t7", session: "" });
  const chats = [{ id: "c1", session: S2, term: "t5", open: true }, { id: "c2", session: null, term: "t7", open: true }];
  const ctx = { mainSession: S1, mainTerm: "t1", chats, sessions: new Map([["t1", S1], ["t5", S2], ["t6", S2]]) };
  const of = (term, session) => chatOfMade({ term, session }, ctx);
  assert.equal(of("t1", S1), "main");
  assert.equal(of("t9", S2), "c1"); // that chat resumed in another terminal
  assert.equal(of("t1", "0ld-session-0"), "main"); // the bot's own, before a /clear
  assert.equal(of("t6", "0ld-session-0"), "c1"); // a chat's terminal, before its /clear
  assert.equal(of("t7", ""), "c2"); // a chat with no session yet
  assert.equal(of("t8", S3), null); // a conversation gone: everyone's
  assert.equal(chatOfMade(undefined, ctx), null);
});
ok("rules: work items in the work command's words, shorter than the file format they replace", () => {
  const r = RULES("C:/Users/me/.herdr-claude-bot/bots/zz-w");
  const section = r.split("## Work items\n")[1].split("\n## ")[0].trim().split("\n");
  assert.equal(section.length, 5);
  assert.ok(section.slice(1, 4).every((l) => l.startsWith("  sh ~/.herdr-claude-bot/bots/zz-w/.claude/work ")));
  assert.ok(!/^---$|^status: /m.test(r));
});
if (sh) ok("work command: the rules' calls run as written", () => {
  const w = workBot();
  try {
    const lines = RULES(w.dir).split("## Work items\n")[1].split("\n").filter((l) => l.startsWith("  sh "));
    const call = (l, fill) => spawnSync(sh, ["-c", fill(l.trim()).replace("sh ~/.herdr-claude-bot/bots/zz-w/.claude/work", `sh "${w.dir}/.claude/work"`)], { input: "The task.", encoding: "utf8" });
    let r = call(lines[0], (l) => l.replace("<title>", "From the rules").replace("<folder>", "P").replace("<sub-agent>", "w1"));
    assert.equal(r.stdout.trim(), "001-from-the-rules.md", r.stderr);
    r = call(lines[1], (l) => l.replace(/\[--for[^\]]*\] \[--ask[^\]]*\] /, "").replace("<id>", "1").replace("<status>", "done").replace("[--result <text>]", "--result -").replace("[--worker <sub-agent>]", ""));
    assert.equal(r.status, 0, r.stderr);
    assert.equal(w.item("001-from-the-rules.md").result, "The task.");
    assert.equal(call(lines[2], (l) => l).stdout.trim(), "No open work items.");
  } finally { w.done(); }
});
// ---- To check (Work 49) ------------------------------------------------------------------------
ok("to check: done waits for the person; accepted goes to Finished; without a Result, No result", () => {
  const w = parseWork("---\ntitle: T\nstatus: done\naccepted: 2026-12-08T10:31\n---\n## Result\nDone.\n", "C:/b/work/001-t.md");
  assert.equal(w.accepted, "2026-12-08T10:31");
  assert.equal(parseWork("---\ntitle: T\nstatus: done\n---\n", "x/002.md").accepted, "");
  const it = (o) => item({ status: "done", result: "Done.", workers: [], ...o });
  assert.equal(stateOf(it({ checked: false }), new Map(), false), "tocheck");
  assert.equal(stateOf(it({ checked: true }), new Map(), false), "done");
  assert.equal(stateOf(it({ checked: false, result: "" }), new Map(), false), "unchecked");
  assert.equal(stateOf(it({ checked: true, result: "" }), new Map(), false), "done");
  // After Needs you, before what runs.
  assert.deepEqual(sortWork([{ id: "1", state: "working" }, { id: "2", state: "done" }, { id: "3", state: "tocheck" }, { id: "4", state: "needs_you" }]).map((i) => i.state), ["needs_you", "tocheck", "working", "done"]);
  // A click opens it (its Result and sub-agents), whatever runs.
  assert.deepEqual(clickOf({ state: "tocheck" }, ["w1"]), { open: true });
});
ok("to check: accepted, and done before To check began counts as accepted (an update fills nothing)", () => {
  const since = 1000;
  assert.equal(isAccepted({ accepted: "2026-12-08T10:31", at: 5000 }, since), true);
  assert.equal(isAccepted({ accepted: "", at: 999 }, since), true); // done before
  assert.equal(isAccepted({ accepted: "", at: 1001 }, since), false); // done since: to check
  assert.equal(isAccepted({ accepted: "", at: 0 }, since), false);
  assert.equal(isAccepted({ accepted: "", at: 5 }, 0), false);
});
ok("to check: the ✓ writes accepted in the header, Undo takes it out, the rest as it was", () => {
  const lf = "---\nid: 3\ntitle: \"T: x\"\nstatus: done\nworkers: [a]\n---\n## Result\naccepted: not a header line\n";
  const on = setAccepted(lf, "2026-12-08T10:31");
  assert.equal(on, "---\nid: 3\ntitle: \"T: x\"\nstatus: done\nworkers: [a]\naccepted: 2026-12-08T10:31\n---\n## Result\naccepted: not a header line\n");
  assert.equal(setAccepted(setAccepted(on, "2026-12-09T08:00"), "2026-12-09T08:00").match(/accepted: 2026/g).length, 1);
  assert.equal(setAccepted(on, ""), lf);
  const crlf = lf.replace(/\n/g, "\r\n");
  assert.equal(setAccepted(crlf, "2026-12-08T10:31"), on.replace(/\n/g, "\r\n"));
  assert.equal(setAccepted("no header\n", "x"), "no header\n");
  assert.equal(acceptStamp(new Date(2026, 11, 8, 9, 5).getTime()), "2026-12-08T09:05");
  assert.equal(parseWork(on, "x/003.md").title, "T: x");
});
ok("to check: a ✓ shows at once, a read begun before it doesn't take it back, a later one that differs wins", () => {
  const it = { file: "w/002.md", status: "done", result: "x", accepted: "", checked: false, at: 500 };
  const marks = () => new Map([["w/002.md", { accepted: "2026-12-08T10:31", at: 1000 }]]);
  // Read began before the write and brought the old file: the mark stands in.
  let r = overlayMarks([it], marks(), 900, 1100);
  assert.equal(r.items[0].checked, true);
  assert.equal(r.items[0].accepted, "2026-12-08T10:31");
  assert.deepEqual(r.settled, []);
  // A read that shows it settles the mark.
  r = overlayMarks([{ ...it, accepted: "2026-12-08T10:31", checked: true }], marks(), 900, 1100);
  assert.equal(r.items[0].checked, true);
  assert.deepEqual(r.settled, ["w/002.md"]);
  // Begun after the write and still without it: the file changed since (the bot set it working); the file wins.
  r = overlayMarks([{ ...it, status: "working" }], marks(), 1001, 1100);
  assert.equal(r.items[0].checked, false);
  assert.deepEqual(r.settled, ["w/002.md"]);
  // Still being written (another machine's write takes seconds): it stands in for any read meanwhile.
  r = overlayMarks([it], new Map([["w/002.md", { accepted: "2026-12-08T10:31", at: 1000, writing: true }]]), 5000, 5100);
  assert.equal(r.items[0].checked, true);
  assert.deepEqual(r.settled, []);
  // Undo: the mark is "", an old read that still has the stamp shows it back in To check.
  r = overlayMarks([{ ...it, accepted: "2026-12-08T10:31", checked: true }], new Map([["w/002.md", { accepted: "", at: 1000 }]]), 900, 1100);
  assert.equal(r.items[0].checked, false);
  // Old marks go, the item's or not.
  r = overlayMarks([it], new Map([["w/002.md", { accepted: "x", at: 0 }], ["w/009.md", { accepted: "x", at: 0 }]]), 0, 200000);
  assert.equal(r.items[0].checked, false);
  assert.deepEqual(r.settled.sort(), ["w/002.md", "w/009.md"]);
});
ok("to check: only accepted done work (or canceled) is archived", () => {
  const now = 100 * DAY, old = new Map([["001-a.md", 0], ["002-b.md", 0], ["003-c.md", 0], ["009-top.md", 0]]);
  const w = (file, status, checked) => ({ file: `C:/b/work/${file}`, status, checked });
  assert.deepEqual(archivable([w("001-a.md", "done", true), w("002-b.md", "done", false), w("003-c.md", "canceled", false), w("009-top.md", "done", true)], old, now),
    ["C:/b/work/001-a.md", "C:/b/work/003-c.md"]);
});
ok("to check: the lists say it after Needs you and before what runs", () => {
  assert.equal(botNote({ needs: 1, check: 2, working: 1 }), "Needs you");
  assert.equal(botNote({ needs: 2 }), "Needs you · 2");
  // Being started (another machine's start takes many slow calls): said, whatever it last showed.
  assert.equal(botNote({ starting: true, off: true, check: 1 }), "Starting…");
  assert.equal(botNote({ check: 2, working: 1, busy: true }), "2 to check");
  assert.equal(botNote({ check: 1 }), "1 to check");
  assert.equal(botNote({ working: 2 }), "Working · 2 sub-agents");
  assert.equal(botNote({ busy: true }), "Working");
  assert.equal(botNote({ off: true, stalled: 1 }), "Not running");
  assert.equal(botNote({ stalled: 1 }), "1 stalled");
  assert.equal(botNote({}), "Idle");
});
ok("a bot's face: its dot says needs you, then working, then free for more; none being started or off", () => {
  assert.equal(faceDot({ needs: 1, working: 2, status: "working" }), "blocked");
  assert.equal(faceDot({ working: 1, status: "idle" }), "working");
  assert.equal(faceDot({ status: "working" }), "working");
  assert.equal(faceDot({ status: "idle" }), "online");
  assert.equal(faceDot({ status: "done" }), "online");
  assert.equal(faceDot({ status: "off" }), null);
  // Off, with work that needs the person: still said.
  assert.equal(faceDot({ status: "off", needs: 1 }), "blocked");
  assert.equal(faceDot({ starting: true, status: "off", needs: 1 }), null);
});
ok("a chat whose tab just closed stays listed as closing while Claude ends, then closed", () => {
  const saved = { chats: [
    { id: "m", session: "aaaaaaaa-1", term: "t1", title: "Main", open: true, at: 1 },
    { id: "two", session: "bbbbbbbb-2", term: "t2", title: "Two", open: true, at: 2 } ], workers: {} };
  const sess = new Map([["t1", "aaaaaaaa-1"], ["t2", "bbbbbbbb-2"]]), tabs = [{ term: "t1", title: "Main", at: 1 }];
  const rows = (r) => r.rows.map((c) => `${c.id}:${c.closing ? "closing" : c.open ? "open" : "closed"}`);
  // Its tab gone, its terminal still running (Claude ending): listed as closing, still open in chats.json.
  let r = syncChats(saved, tabs, sess, true, 1000, 5, new Set(["t1", "t2"]), new Set(["t2"]));
  assert.deepEqual(rows(r), ["m:open", "two:closing"]);
  assert.equal(r.saved.chats.find((c) => c.id === "two").open, true);
  // Not just closed (its tab went long ago: moved elsewhere, still running): not listed, as before.
  r = syncChats(saved, tabs, sess, true, 1000, 5, new Set(["t1", "t2"]));
  assert.deepEqual(rows(r), ["m:open"]);
  // Ended: closed, with its Resume.
  r = syncChats(saved, tabs, sess, true, 1500, 5, new Set(["t1"]), new Set());
  assert.deepEqual(rows(r), ["m:open", "two:closed"]);
});
ok("to check: the rules say done waits for the person and more on it goes back to working, in as many lines", () => {
  const section = RULES("C:/Users/me/.herdr-claude-bot/bots/zz-w").split("## Work items\n")[1].split("\n## ")[0].trim().split("\n");
  assert.equal(section.length, 5);
  assert.match(section[4], /done \(finished, for the person to check: .*sets it back to working\)/);
});
if (sh) ok("to check: the work command takes accepted out when the bot opens it again; list shows what waits for a check", () => {
  const w = workBot();
  try {
    mkdirSync(`${w.dir}/work`);
    // Before To check began: an old done item, never listed.
    writeFileSync(`${w.dir}/work/001-old.md`, "---\ntitle: Old\nstatus: done\n---\n## Result\nx\n");
    const past = new Date(Date.now() - 3600000);
    utimesSync(`${w.dir}/work/001-old.md`, past, past);
    writeFileSync(`${w.dir}/.claude/accepted-before`, `${Date.now() - 60000}\n`);
    utimesSync(`${w.dir}/.claude/accepted-before`, new Date(Date.now() - 60000), new Date(Date.now() - 60000));
    w.run(["new", "Fresh", "--project", "P"]);
    assert.equal(w.run(["set", "2", "done", "--result", "Did it."]).code, 0);
    w.run(["new", "Accepted", "--project", "P"]);
    w.run(["set", "3", "done", "--result", "Did it too."]);
    writeFileSync(`${w.dir}/work/003-accepted.md`, setAccepted(w.file("003-accepted.md"), "2026-12-08T10:31"));
    assert.equal(w.run(["list"]).out, "002-fresh.md  done, for the person to check  Fresh\n");
    // A Result added keeps it accepted; the bot opening it again (@ asked more) takes accepted out.
    w.run(["set", "3", "--result", "A note."]);
    assert.equal(w.item("003-accepted.md").accepted, "2026-12-08T10:31");
    assert.equal(w.run(["set", "3", "working"]).code, 0);
    assert.equal(w.item("003-accepted.md").accepted, "");
    assert.equal(w.item("003-accepted.md").status, "working");
    assert.equal(w.run(["list"]).out, "002-fresh.md  done, for the person to check  Fresh\n003-accepted.md  working  Accepted\n");
    // No marker yet (the mod writes it when it first reads the bot): no done item listed.
    rmSync(`${w.dir}/.claude/accepted-before`);
    assert.equal(w.run(["list"]).out, "003-accepted.md  working  Accepted\n");
  } finally { w.done(); }
});
ok("a hermes bot: its harness, program, argv by profile, its profile memory folder and its AGENTS.md rules", () => {
  assert.equal(harnessOf(undefined), "claude");
  assert.equal(harnessOf({ harness: "claude" }), "claude");
  assert.equal(harnessOf({ harness: "hermes" }), "hermes");
  assert.equal(programOf({ harness: "hermes" }), "hermes");
  assert.equal(programOf({}), "claude");
  assert.deepEqual(hermesArgv({ harness: "hermes", profile: "default" }), ["hermes"]);
  assert.deepEqual(hermesArgv({ harness: "hermes", profile: "work" }), ["hermes", "-p", "work"]);
  assert.equal(hermesHomeOf("/home/u/", "default"), "/home/u/.hermes");
  assert.equal(hermesHomeOf("/home/u", "work"), "/home/u/.hermes/profiles/work");
  assert.equal(hermesMemDir("/home/u", "default"), "/home/u/.hermes/memories");
  assert.equal(hermesMemDir("/home/u", "work"), "/home/u/.hermes/profiles/work/memories");
  const doc = "# Keeper\n\nPlans work.\n\n## Projects\n- /p\n\n## Limits\n- At most 3 sub-agents at once.\n";
  const once = withRules(doc, RULES_HERMES("/b"));
  assert.equal(personaOf(once), doc.trimEnd());
  assert.ok(once.includes("## Projects"));
  assert.ok(once.includes("sh /b/.claude/work new"));
  assert.ok(once.includes("Hermes memory (MEMORY.md and USER.md"));
  // Rewritten at each start: the persona stays and the rules appear once.
  assert.equal(withRules(once, RULES_HERMES("/b")), once);
  assert.equal((once.match(/herdr-claude-bot:rules/g) ?? []).length, 1);
  // Claude keeps its own rules.
  assert.ok(RULES("/b").includes("## Memory"));
  // Both rule sets say how to reach other machines the hc can see.
  assert.ok(RULES("/b").includes("hc run --on <machine>"));
  assert.ok(RULES_HERMES("/b").includes("hc run --on <machine>") && RULES_HERMES("/b").includes("hc exec --on <machine>"));
  // Hermes takes its prompt with -z (no positional prompt); a named profile goes with -p.
  assert.ok(RULES_HERMES("/b").includes("-- hermes -z \"<task>\""));
  assert.ok(RULES_HERMES("/b", "work").includes("-- hermes -p work -z \"<task>\""));
  // Hermes sub-agents get --parent (their terminal in .claude/self), so hc wakes the bot when they end.
  assert.ok(RULES_HERMES("/b").includes('--parent "$(cat /b/.claude/self)"'));
  assert.ok(RULES("/b").includes("hermes -z"));
  // A project on another machine is written <machine>:<path> in Projects, and reads as such.
  const doc2 = starterClaude({ name: "K", purpose: "", projects: ["/local/p", { path: "/home/marcio/x", machine: "macro-c4" }], limit: 3 });
  assert.ok(doc2.includes("- /local/p\n- macro-c4:/home/marcio/x\n"));
  assert.deepEqual(projectsOf(doc2), ["/local/p"]);
  // The machines a machine's hc reaches: connected ones from `hc machine ls`.
  assert.deepEqual(parseHcMachines(JSON.stringify({ machines: [{ name: "macro-c4", state: "connected" }, { name: "nitro-m4", state: "offline" }] })), ["macro-c4"]);
  assert.deepEqual(parseHcMachines(""), []);
  // The New bot dialog shows the folder on the machine picked (its home when known).
  assert.equal(botPath(null, null, ""), "~/.herdr-claude-bot/bots/…");
  assert.equal(botPath(null, null, "dev"), "~/.herdr-claude-bot/bots/dev");
  assert.equal(botPath("macro-c4", { home: "/home/marcio", windows: false }, "dev"), "macro-c4: /home/marcio/.herdr-claude-bot/bots/dev");
  assert.equal(botPath("nitro-m4", { home: "C:/Users/mluiz", windows: true }, "dev"), "nitro-m4: C:\\Users\\mluiz\\.herdr-claude-bot\\bots\\dev");
  assert.equal(botPath("micro-m4", null, "dev"), "micro-m4: ~/.herdr-claude-bot/bots/dev");
});
// Hermes cron jobs (cron/jobs.json) as the Cron tab lists them, and how soon the next run is.
ok("cron jobs of a Hermes profile", () => {
  const doc = { jobs: [
    { id: "a1", name: "Morning brief", schedule: { kind: "cron", expr: "0 9 * * *", display: "every day at 9am" }, schedule_display: "every day at 9am", enabled: true, state: "scheduled", next_run_at: "2026-12-16T09:00:00-03:00", last_run_at: "2026-12-15T09:00:00-03:00", last_status: "ok", deliver: "telegram" },
    { id: "b2", prompt: "check", schedule: { kind: "interval", display: "every 2h" }, enabled: false, state: "paused", paused_at: "2026-12-10T10:00:00-03:00", next_run_at: null },
  ] };
  const got = parseCronJobs(JSON.stringify(doc));
  assert.equal(got.jobs.length, 2);
  assert.equal(got.jobs[0].name, "Morning brief");
  assert.equal(got.jobs[0].sched, "every day at 9am");
  assert.equal(got.jobs[0].next, Date.parse("2026-12-16T09:00:00-03:00"));
  assert.equal(got.jobs[0].last, Date.parse("2026-12-15T09:00:00-03:00"));
  assert.equal(got.jobs[0].status, "ok");
  assert.equal(got.jobs[0].enabled, true);
  assert.equal(got.jobs[0].deliver, "telegram");
  assert.equal(got.jobs[1].name, "every 2h");
  assert.equal(got.jobs[1].enabled, false);
  assert.deepEqual(parseCronJobs("not json").jobs, []);
  assert.equal(parseCronJobs("not json").bad, true);
  assert.deepEqual(parseCronJobs(null).jobs, []);
  const now = Date.parse("2026-12-16T08:00:00-03:00");
  assert.equal(until(now + 35 * 60000, now), "in 35m");
  assert.equal(until(now + 130 * 60000, now), "in 2h 10m");
  assert.equal(until(now + (3 * 24 + 4) * 3600000, now), "in 3d 4h");
  assert.equal(until(now - 60000, now), "due now");
  assert.equal(until(null, now), "");
  assert.equal(until(Date.parse("2026-12-30T09:00:00-03:00"), now), "12/30");
});
console.log(`\n${n} passed`);
if (failed.length) { console.log(`${failed.length} failed:\n- ${failed.join("\n- ")}`); process.exitCode = 1; }
