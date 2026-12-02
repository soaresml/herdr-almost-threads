# Threads New Tab

A New tab dialog for any Herdr layout, from the Threads layout. Pick a space (or a folder for a
new one), then a plain Terminal or an agent: Claude Code, Codex, any agent Herdr knows. Give it a
first message, flags, Claude's Code Mode or a new Git worktree; Shift+click several agents to
start the same message in one tab each. Every field is optional.

![Threads New Tab](preview.png)

## What you see

A 560 × 470 dialog, no frame of Herdr's: `popover` fill, 12 px corners, a 1 px `input` edge.

- A 48 px title row: a pen icon, "New tab", × on the right.
- **SPACE**: one chip per space (its colored two-letter badge and name), the shown one selected
  (`accent` edge, `accent` at 11%), then Add space (`folder-plus`, dimmer). Add space turns the
  dialog into a folder picker: "Search folders, or paste a path" over 34 px rows (folder icon,
  name, `~\Code\app`). With nothing typed, "Suggested": the folders beside your spaces, then
  those in the usual code folders under home (`~\Code`, `~\Desktop\Code`, `~\source\repos`...).
  The chosen folder comes back as a chip marked `new`.
- **RUN**: Terminal first, a divider, then a chip per installed agent (its icon and name); a dim
  "Shift+click: several at once". While agents are looked up, grey chips breathe where they will
  be (as many and as wide as last time).
- **FIRST MESSAGE** (optional): a 5-line text area, "What should it do? Leave empty to start it
  idle. (Ctrl+Enter to start)". Then "Extra arguments, e.g. --model opus". Terminal has neither:
  a one-line hint says where to type.
- A bottom row: Code Mode (Claude only) and New worktree switches (worktree opens a branch
  field), and Start ↑ on the right.

## How it behaves

- Start (Ctrl+Enter) makes the tab in the chosen space, at the space's folder, with the agent and
  its first message, and shows it; Shift+Ctrl+Enter starts it and keeps you where you are.
- A `new` folder chip makes a new space there (`space.new`) with the tab; worktree is off then.
- New worktree hands the branch, folder and agent to Herdr's own worktree dialog (mod `worktree`),
  which makes the checkout and a space there running the agent.
- Shift+click on more agents: one tab each, the same first message ("3 tabs, same message").
- The last agent, Code Mode and extra arguments are remembered.
- Folder picker: typed words search folders under home and near your spaces; a typed or pasted
  path (`C:\`, `~/`, `/`) browses its subfolders, narrowed by the name being typed ("Use this
  folder" first). Up/Down, Enter; Tab goes into the highlighted folder, Shift+Tab up a folder,
  each row's › looks inside; Esc or ‹ goes back.
- On an ssh machine's space, agents and folders are that machine's.
- Claude Code started here stays fullscreen even when its tab is closed in its first 10 seconds:
  when `~/.claude/settings.json` says `"tui": "fullscreen"`, it starts with
  `CLAUDE_CODE_NO_FLICKER=1` (see Watch out).
- In the Threads layout the same dialog also starts sub-agents (New sub-agent); that mode needs
  the layout.

## Built from

- `mods/threads-new/`: `main.js` (the dialog), `folders.js` (folder search and browsing),
  `model.js` / `actions.js` (shared with the Threads layout), `icons/` (Lucide, ISC), and three
  Claude settings files: `code-mode.json` (`CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1`),
  `fullscreen.json` (`CLAUDE_CODE_NO_FLICKER=1`), `code-mode-fullscreen.json` (both).
- `mod.json`: `overlay` (dialog 560 × 470, `frame: "none"`), a palette entry "New tab".
- `keys.json`: `Ctrl+Shift+T` opens it (`mod.open:threads-new`), in place of Herdr's own New tab.
- Herdr: `spaces`, `knownAgents`, `run` (`tab.new`, `space.new`), `openOverlay` (the shipped
  `worktree` dialog), `readTextFile` (Claude's settings), `hc` (sub-agents in Threads), shared
  `threads.new.last`.

## Watch out

- It runs programs only through Herdr: `tab.new`/`space.new` with the agent's command, and
  Herdr's worktree dialog for a worktree. It reads `~/.claude/settings.json` (only for the `tui` setting) and folder
  names under home for the search.
- Claude gets `--settings <path>` to one of the files above: a file, not inline JSON, because a
  tab runs its program in the shell and Windows PowerShell drops quotes inside arguments. The
  path is `~/.config/herdr-app/mods/threads-new/`: if you rename the mod, the files move with it,
  so rename the path in `main.js` too.
- Why fullscreen needs help: Claude Code writes a boot record when it starts fullscreen and
  clears it after 10 seconds up or on exit; Herdr ends a closed tab's program by killing it, so a
  Claude closed in its first 10 seconds leaves the record, the next one starts in the classic
  screen, and a second time turns fullscreen off for that Claude version (`/tui fullscreen` turns
  it back on).

## Done when

- `herdr-app check` passes for `mods/threads-new`.
- Ctrl+Shift+T opens the dialog with your spaces as chips and the agents found.
- Terminal + Start opens a shell tab in the chosen space.
- Claude Code with a first message starts working on it in a new tab; with Shift+click on Codex
  too, two tabs start with the same message.
- Add space, typing `~/`, lists your home's folders; picking one and Start makes a new space.
