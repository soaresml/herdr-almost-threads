// What a Claude Code agent said, from its session transcript rather than its screen: Claude Code
// redraws in place and keeps almost no scrollback, so `hc read` sees only the last screenful.
// terminal -> `hc get` foreground pid -> ~/.claude/sessions/<pid>.json -> sessionId ->
// ~/.claude/projects/<folder>/<sessionId>.jsonl. Only the file's tail is read (transcripts grow
// to tens of MB): assistant text, and the paths of the files its tools read or changed.
// None of this is a public format: on any surprise it returns "" and Mentions uses the screen.
import { hc, exec, home, readTextFile, window } from "herdr";
import * as fs from "fs/promises";

const TAIL = 400_000;
const sessions = new Map(); // address -> { pid, file }

async function sessionFile(address) {
  const r = await hc(["get", address, "--json"]);
  const info = JSON.parse(r?.stdout || "null");
  const pid = info?.foreground?.pid;
  if (!pid || !/claude/i.test(info.foreground.name ?? "")) return null;
  const known = sessions.get(address);
  if (known?.pid === pid) return known.file;
  const root = home().replace(/\\/g, "/") + "/.claude";
  const meta = JSON.parse((await readTextFile(`${root}/sessions/${pid}.json`)) ?? "null");
  if (!meta?.sessionId) return null;
  let file = null;
  for (const dir of await fs.readdir(`${root}/projects`)) {
    const p = `${root}/projects/${dir}/${meta.sessionId}.jsonl`;
    if (await fs.exists(p)) { file = p; break; }
  }
  sessions.set(address, { pid, file });
  return file;
}

/** The last TAIL bytes of a file, read while the agent keeps writing to it. */
async function tail(file) {
  if (window()?.platform === "windows") {
    const quoted = "'" + file.replace(/\//g, "\\").replace(/'/g, "''") + "'";
    const ps = `$f=[IO.File]::Open(${quoted},'Open','Read','ReadWrite,Delete');$n=[Math]::Min($f.Length,${TAIL});[void]$f.Seek(-$n,'End');$b=New-Object byte[] $n;$r=0;while($r -lt $n){$k=$f.Read($b,$r,$n-$r);if($k -le 0){break};$r+=$k};$f.Close();[Console]::OutputEncoding=[Text.Encoding]::UTF8;[Console]::Out.Write([Text.Encoding]::UTF8.GetString($b,0,$r))`;
    const r = await exec("powershell", ["-NoProfile", "-NonInteractive", "-Command", ps], { timeout: 15000 });
    return r?.stdout ?? "";
  }
  const r = await exec("tail", ["-c", String(TAIL), file], { timeout: 15000 });
  return r?.stdout ?? "";
}

const PATH_KEYS = ["file_path", "notebook_path", "path"];

/** Text for the reference finder: what the agent wrote, oldest first, then the files it touched. */
export async function transcriptText(address) {
  try {
    const file = await sessionFile(address);
    if (!file) return "";
    const raw = await tail(file);
    const out = [];
    // The first line is usually cut in half by the tail: JSON.parse skips it.
    for (const line of raw.split("\n")) {
      if (!line.startsWith("{")) continue;
      let e;
      try { e = JSON.parse(line); } catch { continue; }
      if (e.type !== "assistant" || !Array.isArray(e.message?.content)) continue;
      for (const c of e.message.content) {
        if (c.type === "text" && c.text) out.push(c.text);
        else if (c.type === "tool_use" && c.input) {
          for (const k of PATH_KEYS) if (typeof c.input[k] === "string") out.push(`${c.name} ${c.input[k]}`);
          if (typeof c.input.command === "string") out.push(c.input.command.slice(0, 2000));
        }
      }
    }
    return out.join("\n");
  } catch {
    return "";
  }
}
