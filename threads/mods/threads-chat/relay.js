// "Usage limits in chat" (Settings > Look, the layout's usage_limits switch): puts Threads' status
// line relay in front of Claude Code's own status line command when on, and puts the person's
// setting back when off (the text rules are in usage.js). Each change reads the file, backs it up
// and writes only if it still reads the same; the state kept in data/threads-chat/usage/relay.json
// says what was there before. Every copy of the mod may try; each module does one change at a time.
import { exec, appHome, home, readTextFile, writeTextFile, window, layoutOptions } from "herdr";
import { mkdir, unlink, writeFile } from "fs/promises";
import { wrapSettings, unwrapSettings } from "./usage.js";

const slash = (p) => String(p).replace(/\\/g, "/");
const HERE = () => `${slash(appHome())}/mods/threads-chat`;
/** Where the relay keeps one file per session (<session id>.json). */
export const usageDir = () => `${slash(appHome())}/data/threads-chat/usage`;
const STATE = () => `${usageDir()}/relay.json`;

/** Whether the switch is on. */
export const limitsOn = () => { try { return layoutOptions().usage_limits === true; } catch { return false; } };

// The program the relay runs with, found once: node, python3, python, then PowerShell on Windows
// (the same order as reader.js). `command` is what Claude Code runs; `ask` runs it here.
let runner = null;
async function works(cmd, args, want) {
  try { const r = await exec(cmd, args, { timeout: 8000 }); return r.code === 0 && (want == null || r.stdout.trim() === want); } catch { return false; }
}
async function findRunner() {
  if (runner) return runner;
  const dir = HERE();
  if (await works("node", ["--version"])) {
    return (runner = { command: (d) => `node "${dir}/usage-relay.cjs" "${d}"`, ask: (a) => exec("node", [`${dir}/usage-relay.cjs`, ...a], { timeout: 8000 }) });
  }
  for (const py of ["python3", "python"]) {
    if (await works(py, ["-c", "print('ok')"], "ok")) {
      return (runner = { command: (d) => `${py} "${dir}/usage-relay.py" "${d}"`, ask: (a) => exec(py, [`${dir}/usage-relay.py`, ...a], { timeout: 8000 }) });
    }
  }
  if (window()?.platform === "windows") {
    const ps = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File"];
    return (runner = { command: (d) => `powershell ${ps.join(" ")} "${dir}/usage-relay.ps1" "${d}"`, ask: (a) => exec("powershell", [...ps, `${dir}/usage-relay.ps1`, ...a], { timeout: 8000 }) });
  }
  return null;
}

/** Claude's user settings: CLAUDE_CONFIG_DIR's when set where Herdr runs, else ~/.claude's. */
async function settingsPath(r) {
  const out = await r.ask(["--config-dir"]).catch(() => null);
  const dir = out?.code === 0 ? out.stdout.trim() : "";
  return `${slash(dir || `${home()}/.claude`)}/settings.json`;
}

async function readState() {
  try { const j = JSON.parse(await readTextFile(STATE()) ?? "null"); return j && typeof j === "object" ? j : null; } catch { return null; }
}
const stamp = (d = new Date()) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}-${[d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, "0")).join("")}`;

async function turnOn() {
  const r = await findRunner();
  if (!r) return { error: "Saving the limits needs node, Python or PowerShell" };
  const path = await settingsPath(r);
  const before = await readTextFile(path).catch(() => null);
  const w = wrapSettings(before, r.command(usageDir()));
  if (w.error) return w;
  await mkdir(usageDir(), { recursive: true }).catch(() => null);
  // In already (another window did it, or the state was lost): off still finds it.
  if (w.same) { if (!(await readState())) await writeFile(STATE(), JSON.stringify({ settings: path }, null, 2)); return { ok: true, path }; }
  let backup = null;
  if (before != null) { backup = `${usageDir()}/settings-${stamp()}.json`; await writeFile(backup, before); }
  await writeTextFile(path, w.text, before);
  await writeFile(STATE(), JSON.stringify({ settings: path, original: w.original, before, wrote: w.text, backup }, null, 2));
  return { ok: true, path, backup };
}

async function turnOff() {
  const s = await readState();
  if (!s?.settings) return { ok: true };
  const now = await readTextFile(s.settings).catch(() => null);
  let text = null;
  // Untouched since: the file as it was, byte for byte. Changed since: only statusLine goes back.
  if (now != null && now === s.wrote && s.before != null) text = s.before;
  else if (now != null) {
    const u = unwrapSettings(now, "original" in s ? s.original : undefined);
    if (u.error) return u;
    text = u.text ?? null;
  }
  if (text != null) await writeTextFile(s.settings, text, now);
  await unlink(STATE()).catch(() => null);
  return { ok: true, path: s.settings, restored: text != null };
}

let applied = null, running = null, last = null;
/** Brings Claude's settings in line with the switch, once per change; `done(result)` after. */
export function syncRelay(done) {
  const want = limitsOn();
  if (want === applied || running) return;
  applied = want;
  running = (want ? turnOn() : turnOff()).catch((e) => ({ error: `Couldn't change Claude's status line: ${e?.message ?? e}` }))
    .then((r) => { last = { ...r, on: want }; running = null; done?.(last); if (limitsOn() !== applied) syncRelay(done); });
}
/** The last change's result: { ok | error, on, path, backup }. */
export const relayResult = () => last;
