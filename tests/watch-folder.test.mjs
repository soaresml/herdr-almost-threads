// Every watchFolder call can be cancelled: node tests/watch-folder.test.mjs
// A pending watchFolder(dir) keeps dir open (Windows then won't move or delete it) until the folder
// changes or the call is cancelled, so a mod keeps the promise and cancels it when it stops showing
// the folder. `await watchFolder(...)` throws the promise away: nothing can cancel it.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const repo = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

/** The lines of `text` that await a watchFolder call directly: [{ line, text }]. */
export function uncancellable(text) {
  return text.split(/\r?\n/).flatMap((l, i) => (/\bawait\s+watchFolder\s*\(/.test(l) ? [{ line: i + 1, text: l.trim() }] : []));
}

function jsFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...jsFiles(p));
    else if (name.endsWith(".js")) out.push(p);
  }
  return out;
}

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log(`ok   ${name}`); };

ok("the rule catches an awaited call, not a kept one", () => {
  assert.deepEqual(uncancellable("while (on) {\n  await watchFolder(root);\n}"), [{ line: 2, text: "await watchFolder(root);" }]);
  assert.deepEqual(uncancellable("try { paths = await  watchFolder (dir); } catch {}").length, 1);
  assert.deepEqual(uncancellable("const w = watchFolder(dir);\nthis.watchCall = w;\npaths = await w;"), []);
  assert.deepEqual(uncancellable("import { watchFolder } from \"herdr\";"), []);
});

ok("every watchFolder call in the mods keeps its promise", () => {
  const roots = ["threads/mods", "threads-files/mods", "threads-new/mods", "herdr-claude-bot/mods"].map((d) => join(repo, d));
  const bad = roots.flatMap((r) => jsFiles(r)).flatMap((f) => uncancellable(readFileSync(f, "utf8")).map((h) => `${relative(repo, f)}:${h.line}: ${h.text}`));
  assert.deepEqual(bad, [], `watchFolder awaited directly, so it can never be cancelled:\n  ${bad.join("\n  ")}\n` +
    "Keep the promise (const w = watchFolder(dir); ... await w) and call w.cancel() when the folder changes, hides or the view closes.");
});

console.log(`\n${n} passed`);
