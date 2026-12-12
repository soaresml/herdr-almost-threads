// The Claude Code provider: everything the chat knows only about Claude Code, behind the shape
// every provider has (providers/index.js lists them). Its session log (claude/reader.js,
// claude/parse.js), its screen (claude/live.js), typing into it (claude/send.js), its command list
// (claude/catalog.js and probe.cjs: Claude Code's own `initialize`), and the usage limits its
// status line relay saves (claude/relay.js, claude/usage.js).
import { exec, readTextFile, writeTextFile, home } from "herdr";
import { readdir, mkdir, unlink } from "fs/promises";
import { isClaude, buildTimeline, askQuestions, askAnswers, modelLabel } from "./claude/parse.js";
import { parseDialog, dialogOn, background, spinner, statusLine, dialogKind, promptBody, optionLabel } from "./claude/live.js";
import * as send from "./claude/send.js";
import { parseCatalog, fallbackCatalog, withFound, frontmatter, opensInTerminal } from "./claude/catalog.js";
import { Log, findSession } from "./claude/reader.js";
import { syncRelay, relayResult, limitsOn, layoutSwitch, ownSwitch, setOwnSwitch, readUsage, loadOwnSwitch } from "./claude/relay.js";
import { contextWindow, contextInfo, readSaved } from "./claude/usage.js";

const slash = (p) => String(p).replace(/\\/g, "/");

/** Claude Code's commands for a folder, asked of Claude Code itself (`initialize` in a short
 *  `claude -p`, about 2 s): a catalog ({ commands }), or null when it can't be asked. */
async function askCommands(cwd, { dataDir, modDir, late = false }) {
  const out = `${dataDir}/catalog-${Date.now()}${late ? "-late" : ""}.json`;
  await mkdir(dataDir, { recursive: true }).catch(() => null);
  // A file run by its path (probe.cjs), not a program passed inline: virus scanners flag those.
  // `late`: asked again 8 s in, when the MCP servers have connected (their prompts are commands).
  const r = await exec("node", [`${modDir}/providers/claude/probe.cjs`, cwd, out, ...(late ? ["8000"] : [])], { timeout: late ? 50000 : 40000 }).catch(() => null);
  const text = r?.code === 0 ? await readTextFile(out).catch(() => null) : null;
  unlink(out).catch(() => null);
  let answer = null;
  try { answer = text ? JSON.parse(text) : null; } catch { answer = null; }
  if (!answer?.commands?.length) return null;
  const catalog = parseCatalog(answer);
  for (const c of catalog.commands) c.description = c.description.slice(0, 220);
  return catalog;
}

/** Skills and commands on disk (when Claude Code can't be asked, and fresh ones when the / menu
 *  opens): ~/.claude and the folder's .claude. */
async function scanCommands(cwd) {
  const found = [];
  for (const [root, source] of [[`${slash(home())}/.claude`, "Personal"], [`${slash(cwd)}/.claude`, "Project"]]) {
    for (const name of (await readdir(`${root}/skills`).catch(() => null)) ?? []) {
      const fm = frontmatter(await readTextFile(`${root}/skills/${name}/SKILL.md`).catch(() => null));
      if (fm.name || fm.description) found.push({ name: fm.name || name, description: fm.description ?? "", hint: fm["argument-hint"] ?? "", source, skill: true });
    }
    for (const name of (await readdir(`${root}/commands`).catch(() => null)) ?? []) {
      if (!/\.md$/i.test(name)) continue;
      const fm = frontmatter(await readTextFile(`${root}/commands/${name}`).catch(() => null));
      found.push({ name: name.replace(/\.md$/i, ""), description: fm.description ?? "", hint: fm["argument-hint"] ?? "", source });
    }
  }
  return found;
}

export const claude = {
  id: "claude",
  /** What the chat calls the agent ("Message Claude", "Claude has exited…"). */
  name: "Claude",
  /** Whether a terminal or agent runs this provider's program (Herdr's app or program, else what
   *  runs in front). */
  owns: isClaude,

  // The conversation: where its log is, the log read a piece at a time, the log as a timeline.
  findSession,
  Log,
  buildTimeline,
  askQuestions,
  askAnswers,
  modelLabel,

  // The screen: a question it asks, its spinner, its status lines, what is typed at its prompt.
  screen: { parseDialog, dialogOn, background, spinner, statusLine, dialogKind, promptBody, optionLabel },

  // Typing into it: messages, commands, answers, keys (each takes io: { hc, pause }).
  send,

  // The / menu: its commands and skills.
  commands: { ask: askCommands, scan: scanCommands, fallback: fallbackCatalog, withFound, opensInTerminal },

  // Context and limits: the context window from what it said, and the limits its status line
  // relay saved (the switch: the layout's "usage_limits" option, else the chat's own). read gives
  // a session's saved text, parse what the card shows from it.
  usage: { contextWindow, contextInfo, sync: syncRelay, result: relayResult, on: limitsOn, inLayout: layoutSwitch, own: ownSwitch, setOwn: setOwnSwitch, loadOwn: loadOwnSwitch, read: readUsage, parse: readSaved },
};
