// Chat mode's command list: asks Claude Code itself, the way its SDK does, with an `initialize`
// request over stream-json. It answers with its commands, skills, models and agents, spends no
// tokens and writes no session. Once the answer is in, its input is closed and it exits by itself.
// Run by terminal-chat (providers/claude.js): node probe.cjs <folder> <answer file>
"use strict";
const { spawn } = require("child_process");
const fs = require("fs");

const [cwd, out] = process.argv.slice(2);
const claude = spawn("claude", ["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose"],
  { cwd, stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
let buf = "";
let answered = false;
const giveUp = setTimeout(() => { claude.kill(); process.exit(2); }, 30000);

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
claude.stdin.write(JSON.stringify({ type: "control_request", request_id: "r1", request: { subtype: "initialize" } }) + "\n");
