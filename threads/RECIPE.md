# Threads

A Herdr layout for running one piece of work with many agents: every tab is a thread, listed
the way a control plane for coding agents lists its work. Each thread card shows its project, its
title, its state and its branch; the thread's sub-agents get a side panel where any of them can be
watched live, typed into, opened as a pane or stopped. The agents stay real terminals: you can
work in the same terminal as the agent, and start them with any flags (Claude's Code Mode too).

![Threads](preview.png)

## What you see

Flat, near-black window (theme `threads`, `paper` in light mode), no system title bar, 1 px
`border` (#222227) dividers, Geist for the interface.

Left, the sidebar, 292 px (`chrome` #0f0f11; folds to a 52 px rail):
- **Brand row**, 52 px: sidebar toggle, "Herdr" bold and "Threads" muted. Drags the window.
- **Search row**: a 32 px search field (filters by title, project, branch, agent, sub-agent
  names; Enter opens the first match), then three 28 px icon buttons: group by project
  (`list-filter`, accent while on), new project space (`folder-plus`: huntaway-newspace when
  installed, else Herdr's New space), new thread (`square-pen`).
- **Thread cards**, 8 px corners, 10×8 px padding, three lines:
  1. a two-letter project badge (15 px tall; "harbor-api" HA, "harbor" HR; the space's color at
     14% behind the letters in that color), the project name (12.5 px, `muted`), and on the right
     the status: `Approval` with a shield (`blocked`, #f0bf5a), `Done` with a check (`done`,
     #5fd08a), `Working 4m` with a spinner (`working`, #6ea0f5), else how long ago it last
     changed (`12m`, `3h`, `dim`).
  2. the title, 14 px medium: the tab's name if someone named it, else the lead agent's terminal
     title (Claude Code sets it to the task), else the folder for a shell. Breathes (opacity
     0.55–1, 1.6 s) while working.
  3. branch with `folder-git-2`, a pin when pinned, running sub-agents (`bot` + count, `working`
     color when any work) and the agent's program icon.
  The shown thread has the `selected` fill (#1f1f24).
- **Sections**: Pinned (agents pinned with `terminal.pin`), the main list (Approval first, then
  newest change), Working (threads whose agent is working, oldest start first), Settled (folded,
  with its count). Grouped mode lists the main list under collapsible project headers with a `+`.
- **Footer**, 44 px: Settings, Changes, Add machine, and Switch layout on the right.

Right of that:
- **Header**, 52 px: breadcrumb `badge project / title` (click the project to rename the space,
  the title to rename the tab), the status chip (Working 2m / Needs approval / Done), a sub-agent
  chip (`2/3 working`, opens the Agents panel). On the right three 30 px toggles (details card,
  shell below, side panel) and, on Windows and Linux, the window buttons (close turns #e81123).
- **Thread**: the tab's panes, 6×8 px in. A lone pane is unframed; split panes are 8 px-corner
  cards with a 30 px header (program, folder, address, status), unfocused ones veiled by 0.3.
- **Details card**, floating at the top right of the thread, 300 px: machine with an Open in VS
  Code button, folder (opens Files), branch with ↑↓, Changes `+71 −2` (opens Changes), the pull
  request when `gh` knows one, sub-agents (`3 sub-agents · 2 working`, opens Agents), how long it
  has worked or when it last changed, and Hide.
- **Side panel**, 420 px (300–960), hidden until opened: a 44 px tab strip (Agents n, Changes,
  Files, then one tab per watched sub-agent with its status dot and ×; with any open, the fixed
  tabs shrink to icons), Delegate and Close on the right. Under it:
  - **Agents**: the thread's agents as a tree (each level 18 px in, a rounded `input`-colored
    elbow): program icon, name, address, status, the last line it printed, and actions: watch,
    open as a pane, peek, focus, stop (asks "Stop?" first). A Delegate a task button at the bottom.
  - **Changes**: the git changes panel (a clone of Herdr's `changes`).
  - **Files**: `huntaway-files`.
  - **Watch**: a 38 px bar (program, name, `t5s · under t5r`, status; open as pane, peek, stop,
    close tab) over the sub-agent's live terminal.

The **New thread** dialog (560×470, Ctrl+Shift+T, or the pen button): tabs New thread / Delegate;
project chips; agent chips from `knownAgents()` (Shift+click several: one thread each, same first
message); the first message; extra arguments; a Code Mode switch for Claude; New worktree (with a
branch field) or, when delegating, "Tell the lead when done"; Start (Ctrl+Enter; Shift+Ctrl+Enter
keeps you where you are).

The **thread menu** (right-click a card, or "Thread actions" in the palette): Open, Rename,
Pin/Unpin, Settle/Un-settle, Delegate a task…, New thread in this project…, Copy address, Open in
VS Code, Close thread (asks again).

## How it behaves

- working: spinner and duration on the card and header, the card moves to Working; blocked:
  `Approval` / `Needs approval`, listed first; done: `Done` until you look (then idle); idle: the
  time since it last changed.
- Clicking a card selects its space and tab. Ctrl+Shift+Up/Down walk the cards as listed;
  `agent.next`/`prev` follow the same order (`setAgentOrder`).
- Watching a sub-agent swaps a `watch` column (bar + terminal block) into the panel's stack with
  `layout.set`; open tabs live in shared `threads.watch`, the shown one in `threads.watching`.
- Delegate runs `hc run --bg --keep --json --parent <lead> --name <slug> --cwd <thread folder>
  [--no-notify] -- <agent argv> <task>` and then watches the new terminal.
- Code Mode adds `--settings {"env":{"CLAUDE_CODE_EXPERIMENTAL_CODE_MODE":"1"}}` to `claude`.
- The window title follows the thread: `<title> · <project>`.
- Polling (git in the details card every 20 s, terminal last lines every 3.5 s for working
  agents) only runs while the window is visible and that view is shown.

## Built from

- `layouts/threads.json`: root `row` (`titlebar: "none"`, theme `{dark: threads, light: paper}`,
  `ui_font: Geist`, `terminal_padding: [10, 14]`, `background: canvas`, 1 px `border` divider).
  - `sidebar` column 292 px: `sidebar-brand` (`threads-sidebar` `{part: "brand"}`, 52 px,
    `window_drag`) and `threads` (`threads-sidebar`).
  - `work` column: `header` (`threads-header`, 52 px, `window_drag`) and `work-body` row with
    `main` (`tab: "active"`, padding [6, 8], pane frame radius 8, gap 8, `veil: 0.3`, header
    `threads-pane` 30 px, `lone: false`; floating `details` = `threads-details` on the right
    edge, align start) and `panel` (hidden column: `panel-tabs` = `threads-panel` 44 px, stack
    `panel-body` of `agents` = `threads-agents`, `changes` = `threads-changes`,
    `files` = `huntaway-files`, and the run-time `watch` column).
- `themes/threads.json`: the dark theme and its panel colors.
- `keys.json` (`layout:threads`): Ctrl+Shift+T New thread, Ctrl+Shift+D details card,
  Ctrl+Shift+J side panel, Ctrl+Shift+Up/Down threads, Ctrl+Shift+[ / ] panel tabs.
- Mods: `threads-sidebar` (list, rail, brand; owns the icons in `icons/`, lucide, ISC),
  `threads-header`, `threads-details`, `threads-panel` (strip and watch bar),
  `threads-agents`, `threads-new`, `threads-menu`, `threads-pane` (clone of `pane`),
  `threads-changes` (clone of `changes`). `shared/model.js` is the thread model; `install.ps1`
  copies it into every mod (mods can't import across folders).
- Herdr calls: `spaces`, `panes`, `agents`, `terminals` (sub-agents by `parent`), `layout`,
  `layout.set/select/show/hide/toggle/resize`, `space.select`, `tab.select/new/rename/settle/
  unsettle/close`, `terminal.pin/keep/peek/kill`, `pane.focus/split`, `knownAgents`, `hc`,
  `exec` (`git`, `gh`, `code`), `setAgentOrder`, `setWindowTitle`.

## Watch out

- Mods can't import from another mod's folder: keep `shared/model.js` the source and sync it.
- `writeTextFile(path, text, expected)` only overwrites when `expected` is the current text.
- `window().visible` is false while the screen sleeps: views that poll pause then.
- A layout node's floating block can sit over a split pane's header buttons; hide it with
  Ctrl+Shift+D.
- Re-running `install.ps1` replaces the installed layout file (and the panel's watch tab).
- The Files tab needs `huntaway-files` (install.ps1 takes it from a sibling herdr-huntaway).

## Done when

- `herdr-app check` passes on every `threads-*` mod and `herdr-app status` shows no errors after
  `herdr-app do layout.switch --name threads`.
- A blocked agent's thread shows `Approval` at the top of the list; a working one moves under
  Working with a duration; a pinned agent's thread sits under Pinned; a settled tab under Settled.
- Sub-agents started with `hc run --parent` show as a tree in Agents, with their last line; the
  eye button shows the live terminal in a panel tab, and the bar's × closes it.
- The New thread dialog lists the installed agents and starts a tab with the first message.
