// Chat mode's command list: asks Claude Code itself, the way its SDK does, with an `initialize`
// request over stream-json. It answers with its commands, skills, models and agents, spends no
// tokens and writes no session. Once the answer is in, its input is closed and it exits by itself.
// Run by terminal-chat (providers/claude.js): node probe.cjs <folder> <answer file> [wait ms]
// `wait`: ask only after that long, once the MCP servers are connected (their prompts are commands
// too). Claude in Chrome is on in the terminal when its setting says so, which -p ignores: then
// --chrome, so /claude-in-chrome is listed as the terminal lists it.
"use strict";
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const os = require("os");

const [cwd, out, wait] = process.argv.slice(2);
let chrome = false;
try {
  const dir = process.env.CLAUDE_CONFIG_DIR || os.homedir();
  chrome = JSON.parse(fs.readFileSync(path.join(dir, ".claude.json"), "utf8")).claudeInChromeDefaultEnabled === true;
} catch { chrome = false; }
const claude = spawn("claude", ["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", ...(chrome ? ["--chrome"] : [])],
  { cwd, stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
let buf = "";
let answered = false;
const giveUp = setTimeout(() => { claude.kill(); process.exit(2); }, 30000 + (Number(wait) || 0));

claude.on("error", () => process.exit(3));
claude.on("exit", () => { clearTimeout(giveUp); process.exit(answered ? 0 : 3); });
claude.stdout.on("data", (chunk) => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i);
    buf = buf.slice(i + 1);
    let r;
    try { r = JSON.parse(line); } catch { continue; }
    if (r.type === "control_response" && r.response && r.response.request_id === "r1" && !answered) {
      answered = true;
      fs.writeFileSync(out, JSON.stringify(r.response.response || {}));
      claude.stdin.end();
    }
  }
});
setTimeout(() => claude.stdin.write(JSON.stringify({ type: "control_request", request_id: "r1", request: { subtype: "initialize" } }) + "\n"), Number(wait) || 0);
