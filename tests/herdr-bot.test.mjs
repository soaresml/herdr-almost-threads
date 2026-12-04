// node tests/herdr-bot.test.mjs
import assert from "node:assert/strict";
import { slug, parseWork, stateOf, sortWork, untracked, applyTidy, instructions, RULES, looksSecret, projectsOf } from "../threads/mods/threads-herdr-bot/core.js";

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

const mem = "# Memory\n- 2026-12-01 Rule: use Chinese\n- 2026-12-01 Fact: one\n- 2026-12-01 Fact: one again\n- 2026-12-02 Lesson: two\n";
ok("tidy applies", () => {
  const r = applyTidy(mem, { remove: ["- 2026-12-01 Fact: one again"], add: [] });
  assert.equal(r.text, "# Memory\n- 2026-12-01 Rule: use Chinese\n- 2026-12-01 Fact: one\n- 2026-12-02 Lesson: two\n");
});
ok("tidy keeps CRLF", () => assert.ok(applyTidy(mem.replace(/\n/g, "\r\n"), { remove: ["- 2026-12-01 Fact: one"], add: [] }).text.includes("Chinese\r\n- ")));
ok("tidy refuses", () => {
  assert.ok(applyTidy(mem, { remove: ["- 2026-12-01 Rule: use Chinese"], add: [] }).error);
  assert.ok(applyTidy(mem, { remove: ["- nope"], add: [] }).error);
  assert.ok(applyTidy(mem, { remove: ["# Memory"], add: [] }).error);
  assert.ok(applyTidy(mem, { remove: ["- 2026-12-01 Fact: one", "- 2026-12-01 Fact: one again", "- 2026-12-02 Lesson: two"], add: [] }).error);
  assert.ok(applyTidy(mem, { remove: [], add: ["- 2026-12-02 Rule: new rule"] }).error);
  assert.ok(applyTidy(mem, { remove: [], add: ["- 2026-12-02 Fact: password: hunter22"] }).error);
  assert.ok(applyTidy(mem, { remove: [], add: [] }).same);
});
ok("projects", () => assert.deepEqual(projectsOf("# A\r\n## Projects\r\n\r\n- C:\\code\\x\r\n- (none yet)\r\n- /srv/y\r\n\r\n## Limits\r\n- z"), ["C:\\code\\x", "/srv/y"]));
ok("secrets", () => { assert.ok(looksSecret("token = abcdef123")); assert.ok(!looksSecret("The token page is slow")); });
ok("instructions carry everything once", () => {
  const t = instructions({ root: "C:/h/.herdr-bot", id: "b1", name: "B1", soul: "SOULTEXT", you: "YOUTEXT", memory: "- MEMTEXT" });
  for (const w of ["SOULTEXT", "YOUTEXT", "MEMTEXT"]) assert.equal(t.split(w).length, 2);
  assert.ok(t.includes("C:/h/.herdr-bot/bots/b1/work/"));
  assert.ok(RULES("r", "i").split("\n").length <= 42);
});
console.log(`\n${n} passed`);
