// Files' modified times on macOS and Linux (lib/system.js SH_TIMES, run with sh): node tests/file-times.test.mjs
// Each line is "<ms>\t<name>" under its folder's "D\t<folder>" line. Skipped where there is no sh.
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";

const repo = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const src = readFileSync(`${repo}/threads/mods/threads-files/lib/system.js`, "utf8");
const script = new Function(`return \`${/const SH_TIMES = `([\s\S]*?)`;/.exec(src)[1]}\`;`)();
const sh = process.platform === "win32" ? ["C:/Program Files/Git/bin/sh.exe"].find(existsSync) : "sh";

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log(`ok   ${name}`); };

if (!sh) console.log("skip (no sh)");
else ok("each file's time comes with its name", () => {
  const r = spawnSync(sh, ["-c", script, "threads-files", `${repo}/tests`, `${repo}/no-such-folder`], { encoding: "utf8" });
  const lines = r.stdout.split("\n").filter(Boolean);
  assert.equal(lines[0], `D\t${repo}/tests`);
  const files = lines.slice(1, lines.indexOf(`D\t${repo}/no-such-folder`));
  assert.ok(files.length > 0);
  for (const l of files) assert.match(l, /^\d+\t\S+/);
  assert.ok(files.some((l) => l.endsWith("\tfile-times.test.mjs")));
});

console.log(`\n${n} passed`);
