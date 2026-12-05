# Threads New Tab & Space

A New tab and New space dialog for any Herdr layout, from the Threads layout. New tab: pick a
space, then a plain Terminal or an agent: Claude Code, Codex, any agent Herdr knows, with
flags, Claude's Code Mode or a new Git worktree; Shift+click several agents to start one tab
each. You tell the agent what to do in its own input, once it opens. New space: always a new space, on the machine you pick,
in any folder (also one another space already works in). Every field is optional.

![Threads New Tab & Space](preview.png)

## What you see

A 560 px wide dialog, as tall as what it shows (the space and folder lists keep 366 px and scroll), no frame of Herdr's: `popover` fill, 12 px corners, a 1 px `input` edge.

- A 48 px title row: a pen icon, "New tab" (or `folder-plus` "New space"), × on the right.
  New space with more than one machine: a segmented switch before ×, one segment per machine
  (`monitor` This computer, `server` and the machine's name).
- **SPACE** (New tab): a 34 px field with the chosen space (badge, name, where it works, its
  machine when there are several). A click turns the dialog into the space list: "Search
  spaces" over 34 px rows (badge, name, folder, `2 tabs`), under a header per machine when there
  are several; each machine's group ends in "New space on <machine>…", which turns the dialog
  into New space there.
- **FOLDER** (New space): a 34 px field with the chosen folder; it opens on the folder picker:
  "Search folders, or paste a path" over 34 px rows (folder icon, name, a "1 space" tag where
  spaces already work, `~\Code\app`). With nothing typed, "Suggested": the folders your spaces
  work in, the folders beside them, then those in the usual code folders under home (`~\Code`,
  `~\Desktop\Code`, `~\source\repos`...). All of it is the chosen machine's.
- **RUN**: Terminal first, a divider, then a chip per installed agent (its icon and name); a dim
  "Shift+click: several at once". While agents are looked up, grey chips breathe where they will
  be (as many and as wide as last time).
- No first message: a one-line hint, "Tell it what to do in the agent itself, once it opens."
  (its own input has its commands, `@` files and pasted images). Then **ARGUMENTS** (optional):
  "Extra arguments, e.g. --model opus". Terminal has neither: a one-line hint says where to type.
- A bottom row: Code Mode (Claude only) and New worktree switches (worktree opens a branch
  field), and Start ↑ on the right.

## How it behaves

- Start (Ctrl+Enter) makes the tab in the chosen space, at the space's folder, running the agent,
  and shows it; Shift+Ctrl+Enter starts it and keeps you where you are.
- New space makes a new space (`space.new` with the machine and folder), never picks an existing
  one: two spaces may share a folder. More agents start as tabs in it once Herdr lists it. No
  worktree there.
- New tab never makes a space; the agents offered are those of the chosen space's machine.
- New worktree hands the branch, folder and agent to Herdr's own worktree dialog (mod `worktree`),
  which makes the checkout and a space there running the agent.
- Shift+click on more agents: one tab each ("3 tabs, one each").
- The last agent, Code Mode and extra arguments are remembered.
- Folder picker: typed words search folders under home and near your spaces; a typed or pasted
  path (`C:\`, `~/`, `/`) browses its subfolders, narrowed by the name being typed ("Use this
  folder" first). Up/Down, Enter; Tab goes into the highlighted folder, Shift+Tab up a folder,
  each row's › looks inside; Esc or ‹ goes back.
- On an ssh machine's space, agents and folders are that machine's; no other machine's folder is
  offered, even when its paths look alike.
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
- `mod.json`: `overlay` (dialog 560 wide with no height, so it fits its content; `frame: "none"`), a palette entry "New tab".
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
- Claude Code + Start opens it in a new tab, idle, ready to type into; with Shift+click on Codex
  too, two tabs start.
- New space, typing `~/`, lists your home's folders; picking one and Start makes a new space,
  also when a space already works in that folder.
