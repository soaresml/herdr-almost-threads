// node tests/herdr-claude-bot.test.mjs
import assert from "node:assert/strict";
import { slug, parseWork, stateOf, sortWork, untracked, RULES, projectsOf, memoryDir, memoryLines, starterClaude } from "../threads/mods/herdr-claude-bot/core.js";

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
ok("projects", () => assert.deepEqual(projectsOf("# A\r\n## Projects\r\n\r\n- C:\\code\\x\r\n- (none yet)\r\n- /srv/y\r\n\r\n## Limits\r\n- z"), ["C:\\code\\x", "/srv/y"]));
ok("starter CLAUDE.md lists its projects", () => assert.deepEqual(projectsOf(starterClaude({ name: "B", purpose: "", projects: ["C:/a", "/b"], limit: 3 })), ["C:/a", "/b"]));
// As seen on disk: C:\Users\asd88\.zz-cbtest\bots\t1 -> C--Users-asd88--zz-cbtest-bots-t1
ok("auto memory folder", () => {
  assert.equal(memoryDir("C:\\Users\\me", "C:/Users/me/.herdr-claude-bot/bots/b1"), "C:/Users/me/.claude/projects/C--Users-me--herdr-claude-bot-bots-b1/memory");
  assert.equal(memoryDir("/home/me", "/home/me/.herdr-claude-bot/bots/b1"), "/home/me/.claude/projects/-home-me--herdr-claude-bot-bots-b1/memory");
});
ok("memory lines", () => assert.deepEqual(memoryLines("# Memory\r\n- [Fruit](fruit.md) — likes kiwi\r\n\r\ntext\r\n"), ["Fruit — likes kiwi"]));
ok("rules stay short and name the work folder", () => {
  const r = RULES("C:/h/.herdr-claude-bot/bots/b1");
  assert.ok(r.includes("C:/h/.herdr-claude-bot/bots/b1/work/"));
  assert.ok(r.includes("-- claude ") && r.includes("-- codex "));
  assert.ok(r.split("\n").length <= 45);
});
console.log(`\n${n} passed`);
