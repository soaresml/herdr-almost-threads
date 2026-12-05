// Folder-watch changes that read no git again: node tests/watch-skip.test.mjs
// Changes (threads-changes/main.js) and Files (threads-files/tree.js) each keep a copy of the folders
// Files' search leaves out (lib/system.js SKIP); a change only under one of them reads git no more.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const repo = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const src = (p) => readFileSync(`${repo}/threads/mods/${p}`, "utf8");
const skipOf = (text) => JSON.stringify([...new Function(`return ${/const SKIP = (new Set\(\[[\s\S]*?\]\))/.exec(text)[1]}`)()].sort());

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log(`ok   ${name}`); };

ok("both copies match Files' search list", () => {
  const lib = skipOf(src("threads-files/lib/system.js"));
  assert.equal(skipOf(src("threads-changes/main.js")), lib);
  assert.equal(skipOf(src("threads-files/tree.js")), lib);
});

const changes = src("threads-changes/main.js");
const skippedChange = new Function(`${/const SKIP = new Set\(\[[\s\S]*?\]\);/.exec(changes)[0]}\n${/function skippedChange[\s\S]*?\n}/.exec(changes)[0]}\nreturn skippedChange;`)();
ok("Changes: build output, dependencies and git's objects read nothing again", () => {
  const r = "C:\\code\\app";
  assert.equal(skippedChange(r, "C:\\code\\app\\node_modules\\x\\index.js"), true);
  assert.equal(skippedChange(r, "C:/code/app/packages/a/dist/main.js"), true);
  assert.equal(skippedChange(r, "C:/code/app/.git/objects/ab/cdef"), true);
  assert.equal(skippedChange(r, "C:/code/app/.git/logs/HEAD"), true);
  assert.equal(skippedChange(r, "C:/code/app/.git/index"), false);
  assert.equal(skippedChange(r, "C:/code/app/.git/refs/heads/main"), false);
  assert.equal(skippedChange(r, "C:/code/app/src/main.js"), false);
  assert.equal(skippedChange(r, "C:/code/app"), false);
  assert.equal(skippedChange(r, "C:/code/app/distance.js"), false);
});

const tree = src("threads-files/tree.js");
const treeSkipped = new Function(`${/const SKIP = new Set\(\[[\s\S]*?\]\);/.exec(tree)[0]}\n${/const skippedChange = .*/.exec(tree)[0]}\nreturn skippedChange;`)();
ok("Files: the same folders", () => {
  assert.equal(treeSkipped("web/node_modules/a.js"), true);
  assert.equal(treeSkipped("build"), true);
  assert.equal(treeSkipped("src/builder.js"), false);
});

console.log(`\n${n} passed`);
