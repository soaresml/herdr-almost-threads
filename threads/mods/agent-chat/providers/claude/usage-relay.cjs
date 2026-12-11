// Chat mode's status line relay (usage.js): Claude Code runs it as its status line command, with
// the person's own command piped after it. It passes what it reads on unchanged, then keeps the
// limits and the context window in <folder>/<session>.json for the chat to show.
// node usage-relay.cjs <folder> [--quiet]     --quiet: nothing to pass on (no status line of theirs)
// node usage-relay.cjs --config-dir           prints CLAUDE_CONFIG_DIR (where Claude's settings are)
"use strict";
const fs = require("fs");
const path = require("path");

const [dir, flag] = process.argv.slice(2);
if (dir === "--config-dir") { process.stdout.write(process.env.CLAUDE_CONFIG_DIR || ""); process.exit(0); }
const parts = [];
process.stdin.on("data", (c) => parts.push(c));
process.stdin.on("end", () => {
  const buf = Buffer.concat(parts);
  // First what the next command waits for, so the status line isn't held up by the saving.
  if (flag !== "--quiet") process.stdout.write(buf);
  try {
    const j = JSON.parse(buf.toString("utf8"));
    const id = String(j.session_id || "").replace(/[^A-Za-z0-9_-]/g, "");
    if (!id || !dir) return;
    const keep = { at: Date.now(), session_id: id, rate_limits: j.rate_limits || null, context_window: j.context_window ? { context_window_size: j.context_window.context_window_size, used_percentage: j.context_window.used_percentage } : null, model: j.model ? { id: j.model.id } : null };
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${id}.json`), tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(keep));
    fs.renameSync(tmp, file);
  } catch { /* not JSON, or the folder can't be written: the status line still shows */ }
});
