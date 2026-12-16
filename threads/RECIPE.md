# Threads

A Herdr layout for running one piece of work with many agents, modeled on T3 Code's thread list
and side panel (hence the name): every tab is a card in one list. On screen it uses Herdr's
words: space, tab, agent, sub-agent, and main agent (the tab's first agent). Each tab card shows its space, its
title, its state and its branch; the tab's sub-agents get a side panel where any of them can be
watched live, typed into, opened as a pane or stopped. What the agents print becomes clickable:
files open at their line in a preview beside the terminals, named sub-agents jump to their pane, and
links and pull requests open. The agents stay real terminals: you can work in the same terminal
as the agent, and start them with any flags (Claude's Code Mode too).

![Threads](preview.png)

## What you see

Near-black window in three steps, like Herdr's graphite (theme `threads`, `paper` in light mode):
the sidebar darkest (`chrome` #0c0c0e), the header, side panel and the space around the tab
one step up (`canvas` #111113), the terminals as cards one step more (`background` #18181b),
dialogs and raised controls above that (`popover` #232326, `raised` #2a2a2e). Hover, selected,
borders and input edges are translucent white (`#ffffff14`, `1c`, `17`, `26`; a chosen row stays
brighter than one under the pointer; hover and selected picked by the owner with a tuning panel), so they show on
every layer. No system title bar, 1 px `border` dividers, Geist for the interface.
State colors are Herdr's own (graphite's), so they read the same in every layout: `working`
yellow #e5c07b, `blocked` (needs you, errors, Stop) red #f0705f, `done` blue #76a8ff, `idle`
grey. They mean a state and nothing else: Git uses the ANSI greens and reds (`ansi2` added,
ahead, an open PR; `ansi1` deleted, behind; `ansi3` modified), line references (`L42`, `:42`)
and excerpt highlights use `accent`.

Left, the sidebar, 292 px (`chrome`; folds to a 52 px rail):
- **Brand row**, 52 px: sidebar toggle, "Herdr" bold and "Threads" muted. Drags the window.
- **Machines**: once another machine has spaces or is connected (`machines()`), the sidebar
  lists one machine at a time, switched in the footer (below). The list follows the shown tab:
  when it moves to another machine (a notification, Go to, the header), the sidebar shows that
  one. Everything listed (sections, both list modes, Settled, Pinned, dragging) is that
  machine's alone, exactly as with one machine. A machine with no tabs says so ("No tabs on
  devbox yet.") with New space there. A search with no match here lists the other machines'
  matches under "No tabs match." ("4 matches on this computer"; a click shows them). New tab
  and New space from the sidebar start on the listed machine. Folded to the rail: under New tab,
  a 34 px button per bot of the listed machine (its face at 22 px, the name as tooltip,
  `selected` while its tab is shown, its face's dot as in Bots; click and right click as in
  Bots), then a 20 px `border` line; nothing without
  bots, and no `+` or Recently removed. Then only the listed machine's badges; at the bottom, over a 1 px `border` line, a 34 px button per
  machine (its icon; the listed one `raised`; another with a `blocked` dot while it has tabs
  needing approval; a click shows it).
- **Search row**: a 32 px search field (filters by title, space, branch, agent, sub-agent
  names; Enter opens the first match), then three 28 px icon buttons: group by space
  (`list-filter`; on by default, as Herdr works by space, and `accent` only while off, like a filter: off lists the tabs
  by recency), new space (`folder-plus`: the New space dialog), new tab
  (`square-pen`).
- **Bots** (`herdr-claude-bot`), over the list: the listed machine's bots (an older engine names no
  machine: this computer's), a 28 px "Bots" line with a chevron and `+` (New bot, on the listed machine;
  a click folds this machine's bots, `threads.botsCollapsed`, folded it shows how many), and under
  them, while any, a 24 px "Other machines" line (same fold, `threads.botsElsewhereCollapsed`, its
  own count) with the other machines' bots (same rows, the machine's name beside the bot's; a click there selects its space
  (its screen shows in the middle) and its panel, while the list stays on the machine in view (render()'s
  pin); one with no tab there is not started, only its panel shows, quiet in herdr-claude-bot.open),
  14 px under the bots a 28 px "Tabs" (or "Spaces", grouped) line in the same `dim` 12 px names the list,
  then a 46 px row per bot: its face (28 px: its picture on a tile of its colour at 20%; at its
  bottom right a 9 px dot with a 2 px `chrome` edge, core.js `faceDot`: `blocked` while it needs
  you, `working` while it or a sub-agent works, `ansi2` while it runs free for more (not while its chats are listed: their dots say so),
  none while it starts or isn't running: its words say so), its name, and what matters most
  (Needs you in `blocked`, Working in `working`, else `dim`; "Starting…" in `working` after an 11 px
  spinner, from the click on one not running until it runs, 20 s at most, not waiting for the
  engine to say so; once it runs the click counts no more, so one closed soon after says Not
  running at once). A click shows the bot, starting it when it isn't running, and the panel's Bot tab: a running bot's space is shown by the click itself
  (`space.select`, at the tab it shows, on whichever machine), then herdr-claude-bot does the rest
  (or starts it). A bot is a Herdr space of its own (named after it, its folder the bot's), which
  isn't listed among the spaces; each of its chats is a tab there, one its main (its own conversation,
  the one bot.json names, whatever its tab's place). Under it, as
  Spaces lists a space's tabs (but not while its main is its only chat and none closed is listed:
  then its face's dot says how it is, and the bot's row is `selected` while the main's tab is
  shown), a row per chat on a guide line (1 px `border`
  21 px in), 44 px in: a 28 px row each with a 7 px dot of its state's colour (Idle and Replied
  `ansi2`), its name (core.js `chatLabel`, the same as its tab shows: the person's when someone
  named its tab, kept in chats.json `name` and given to its tab again when it is resumed or started
  again; else Claude's title for it, which Claude gives the conversation by what is done in it and
  its tab shows, never taken over by a tab name; else, while Claude has none, its number's: the bot's
  name, "<bot> 2", "<bot> 3"…, `num`, the first no other chat has when it is first seen, kept with it,
  so a Make main swaps the rows, not the names; 12.5 px `muted`, `foreground` when its tab is shown),
  the main's row first, with a 16 px "main" tag (10.5 px `dim`, 1 px `border`, 4 px corners; tooltip
  "The bot's main conversation: right-click another chat to make it the main") and the bot's words for its state on the right (11 px: Working, Needs you, Replied,
  Idle); a click shows its tab and the panel's Bot tab. A chat whose tab was closed (its space
  open) is a dim row after the open ones, the last closed first (the main's stays first, with its
  tag and no `x`: its `history` starts the main again): a 7 px ring in `dim` and its name in `dim` (while Claude
  ends, up to 5 s after its tab went, the same row without buttons, tooltip "Closing: <name>":
  core.js `syncChats` `closing`, so the rows don't fold and come back); under the
  pointer `hover` behind it and two 22 px buttons (`muted`, `raised` under the pointer): `history`
  resumes it (`herdr-claude-bot.chat`; its tab after the open ones, never before the main's; never a second
  terminal for one conversation: the main's row starts the bot, one already running is shown, told by
  what was written down as each started, not by the tabs, core.js `resumeOf`; meanwhile the row has a
  10 px `working` spinner for its ring and "Resuming…" in `working` on the right, no buttons, until
  it is open, 20 s at most), `x` takes it off the list
  (`herdr-claude-bot.forget`; Claude keeps the conversation), with no question: for 5 s an "Undo"
  row stands where it was ("Removed "<name>"", 12 px `dim`, Undo in `foreground`), and for 10 s
  after it the row stays away whatever the list says (a copy may still publish it). Right-click (and
  the rail's): Show, New chat, Edit…, Clear closed chats (while it lists any),
  Remove… (a dialog names the sub-agents that stop with it; the bot ends, its space closes and its
  folder moves to `~/.herdr-claude-bot/trash`; its name comes from the shared list at once and the
  removal needs only its key, so it never waits on the dialog's own read of the bots); a 220 px popup, 137 px tall (168 with the fifth
  row). An open chat's row has a menu of its own on right click (herdr-claude-bot `chatmenu`, the
  same popup, 220 by 112 px): Make main (`pin`; `dim` and not to be chosen on the main's row:
  `herdr-claude-bot.main`, bots.js `makeMain` writes its session in bot.json, its tab stays where it
  is), Rename… and, over a 1 px `border` line, Close: Herdr's own `tab.rename` (it asks the name)
  and `tab.close`, as the tab's. A dim row has no menu. Herdr's own tab and terminal menus, keys, +
  and renaming do what they always do. Not among search results.
  While the listed machine keeps any removed bots (`herdr-claude-bot.removedBy`, per machine), a last
  30 px row in `dim` (trash icon, "Recently removed", that machine's count) opens the Recently
  removed dialog for that machine only (520 px, a 48 px title bar): each removed bot with its face, when, and
  how many memories it has; Restore (refused when a bot with its handle is in the list); a red trash
  icon that turns into "Delete forever?" for 4 s, and deletes on a second click. Deleting sends its
  folder, and Claude's folder for it (memory and conversations) unless another bot kept or removed
  has its handle, to the system's Recycle Bin, never deleting outright; every path is checked first
  (core.js `deletable`). A new bot can't take a removed bot's handle. The dialog closes when none are left.
- **New bot** dialog (780 px, `popover`, 12 px corners, a 48 px title bar like the other dialogs).
  On the left, at the top, its 56 px face (a picture picked at random) and its name as the title (a
  19 px field with a line under it, `accent` while typing). Under them "Handle" (with a lock and
  "can’t change later" in `muted` 11.5 px at its right), a 32 px mono field on `surface` (`accent`
  while typing), then a line: the folder on the machine picked, `~/.herdr-claude-bot/bots/<handle>`
  here or `<machine>: <home>/.herdr-claude-bot/bots/<handle>` elsewhere (bots.js `botPathOf`), in mono
  `dim`. A handle that won't do turns the field `blocked` and the line says why (core.js
  `handleError`: lowercase letters, digits and -, a letter first, 2–24, no `--`, no - at the end,
  not another bot's, removed or not, nor a running terminal's name). Then "Agent" (28 px pills:
  Claude Code, Hermes; Hermes is kept in bot.json as `harness`, with `profile`), "Machine" (the
  same pills: This computer, then each other connected machine; changing it reloads the handle's
  taken list, the spaces and the profiles), and, while Agent is Hermes, "Hermes profile" (default,
  then each folder in `~/.hermes/profiles` of that machine, read by bots.js `profilesOn`).
  A click on the face opens the picker over the form (it doesn't push it down): 16 pictures as 38 px
  tiles, then 7 tile colours; picking a picture, a click outside or Escape closes it. Then "What it is
  for" (3 to 6 lines), "Projects of this machine" (the machine's Herdr spaces as 30 px chips with the
  sidebar's badge, ticked when chosen; "Other folder…" for any other on this computer; the bots' own
  space isn't offered), "Projects of other machines" (only when that machine's `hc machine ls`
  reaches other machines: their spaces as chips, prefixed `<machine>:` and written `<machine>:<path>`
  in Projects; a line under the label says so), and
  "Up to − n + sub-agents at once" (1 to 9). Labels are 12.5 px in `muted`, not capitals. On the
  right, 320 px on `surface`: the CLAUDE.md (AGENTS.md for a Hermes bot) the bot starts with, as it will be written, with the part
  being filled in lit (2 px `accent` line, `accent` at 12%). Footer: "Ctrl+Enter makes it", Cancel,
  Make and start (faint, and Ctrl+Enter does nothing, until it has a name and a handle that will do).
- **Tab rows**, grouped one 32 px line each (listed by recency, two: see below), 7 px corners, as agent harnesses list their work: the
  program's icon (14 px; `terminal` for a shell), the title (13.5 px, cut with …: the tab's name
  if someone named it, else the main agent's terminal title, which Claude Code sets to the task,
  else the folder for a shell; breathes, opacity 0.55–1 over 1.6 s, while working; medium weight
  on the shown tab), then on the right: its sub-agents when it has any (`bot` + count, `working`
  color while any work; a click opens them in the Agents tab), and its status, which only shows
  when there is one (`Approval` with a shield in `blocked`, `Done` with a check in `done`,
  `Working 4m` with a spinner in `working`), else how long ago it last changed (`12m`, `3h`,
  `dim`). On hover the time gives way to a `split` button (22 px, `raised` fill, 1 px `border`,
  `foreground` glyph; `accent` on hover), New sub-agent under the tab's main agent (a tab with
  one): the list's own way to start one. Listed by recency, where tabs of every space mix, a
  second line, 22 px in under the title, names the space: its two-letter badge (14 px;
  "harbor-api" HA; its color at 14% behind the letters), the name (12 px, `dim`), a pin when
  pinned. Grouped, the space is the header above. The branch lives in the details
  card. The shown tab has the `selected` fill (#1f1f24); the tooltip is the full title.
- **Sections**: Pinned (agents pinned with `terminal.pin`), the main list (Approval first, then
  newest change), Working (tabs whose agent is working, oldest start first), Settled (folded,
  with its count). Grouped mode lists the main list by space, in Herdr's order, 10 px apart: a 34 px header
  (chevron, a 20 px badge, the name 14.5 px semibold, the tab count while folded, `+` New tab in
  it) and its tabs nested under it, 14 px in on a 2 px line in the space's own color (its badge's,
  at 55%), 1 px apart, each a 30 px row with a 13 px title, so the header stands a clear step
  above its tabs. Drag a space's header to move the space, or a tab to move it within its space
  (`space.move`, `tab.move`), as the header's strip does: past 4 px the dragged one lifts
  (`raised` fill, `border`, shadow) and follows the pointer, and the ones it passes slide aside
  in 160 ms; release moves it in Herdr and the list holds the new order until Herdr's shows (or
  a second passes), with no slide that once; leaving the list puts it back. Every offset comes
  from the drag or the drop alone, so none can outlive them. Not while searching (the list is
  partial).
- **N without a tab** (`threads-strays`), only while there are any: over the footer, 8 px in, a
  30 px row like Recently removed (7 px corners, 12.5 px `dim`, `terminal` 13 px, "2 without a
  tab"); a click opens the Strays list (see "Strays"). Both count and list only the listed
  machine's. With none, the sidebar is as before.
- **Footer**, 44 px: Settings and Add machine, and at its right end the version button.
  - **Version button**, 26 px, 8 px in, 7 px corners, 12 px medium `dim`: "Threads 0.1.0";
    a 12 px `chevron-up` after it, always (at 70 % at rest: it reads as a menu, not a label);
    on hover `hover` behind, `foreground`, the chevron at full strength. A click opens a
    210 px popup menu (`threads-menu`, props `{ version }`): a `dim` 11.5 px title row
    "Threads 0.1.0", then Check for updates… (`refresh-cw`), Release notes (`book-open`: this
    version's GitHub release page) and View on GitHub (`external`).
  - While a newer release waits (and wasn't skipped) it is "Update to 0.2.0" instead: `accent`
    at 12% (20% on hover), `accent` semibold text, a 6 px `accent` dot; a click opens the
    update dialog on that release.
  - The version is `VERSION` in `shared/version.js`, the release tag without its "v". The
    sidebar asks GitHub (`curl` to the API's latest release: one anonymous request) when it
    starts and hourly, at most once every 6 hours (an hour after a failure), and keeps the
    answer in `shared("threads.update")`. A failed automatic check shows nothing.
- **Update dialog** (`threads-update`, 480 px, `popover`, 14 px corners, `border`; also in the
  palette as "Threads: Check for updates", Esc closes). 20 px in; a 34 px icon square (its
  colour at 13%, 9 px corners) beside a 15.5 px semibold title and a 12.5 px `muted` line.
  Opened to check (the menu, the palette) it checks at once and ignores a skipped version;
  from "Update to" it shows the found release at once.
  - Checking: `spinner` (`accent`, spinning), "Checking for updates…".
  - Up to date: `check` (`ansi2`), "You're up to date", "Threads 0.1.0 is the latest · checked
    just now" (or "no release to compare with yet"); View on GitHub (plain text), Close.
  - Failed: `circle-alert` (`blocked`), "Couldn't check for updates"; Close, Try again (solid).
  - Newer: `download` (`accent`), "Threads 0.2.0 is available", "You have 0.1.0 · released Dec
    10, 2026". WHAT'S NEW (11 px semibold `dim` caps): the release notes' list items, at most
    6, 12.5 px, each after a 4 px `muted` dot. ASK YOUR AGENT: the message to paste to an agent
    (update the layout to that tag's `threads` folder the README's way, keep the keys, reload),
    in the terminal font, 12 px, on `canvas` with a `border`, 9 px corners. Buttons: Skip this
    version (plain text, left: no "Update to" until a newer one), View on GitHub (`surface`,
    `border`, `external`), Copy message (solid, `copy`; "Copied" with `check` for 2 s).
- With other machines, a row above it (8 px in
  from the top border): the machine switch, a 30 px segmented control the sidebar's width
  (`surface`, 1 px `border`, 8 px corners, 2 px inside), one equal segment per machine, this
  computer first: its icon (`monitor`, or `server` with a 7 px dot, `ansi2` while it answers,
  `dim` otherwise) and name, 12.5 px, truncated. The listed one is `raised` in `foreground`,
  medium; the others `muted`, `hover` on hover, one click shows them (no menu to open).
  Another machine with tabs needing approval carries a 16 px pill (`blocked` at 15%, a shield
  and the count in `blocked`). The tooltip: the name, "connecting" or "offline", how many need
  approval and work. Changes live in the side panel; layouts switch with Ctrl+Shift+L.
- **Other agents** (this fork): below the thread list, the `other-agents` block shows the fork's
  `other-agents` mod (a copy of Herdr's `agents` in `threads/mods/other-agents`) — every agent on every machine, grouped by
  space (or by priority with its sort button), the agent's machine beside it, a click focusing its
  pane. Its **Sort agents** popup (250 px) also has **Show**: "Hide bots" (a bot's space is
  `herdr-claude-bot-*`) and "Hide agents on viewed machine" (the address's machine matches the one
  in view — the footer's machine, shared `threads.machine` set by the sidebar in render(); this
  computer is ""), both on by default (shared `agents.hideBots` / `agents.hideLocal`; a pinned agent
  stays listed); when all
  are hidden the empty list says so. It shares the sidebar height with the thread list (weights 2
  and 1, 90 px min).

The work column ends in a 24 px status row (`status-row`) with one block: the third-party
`automations` mod (`dougcunha/herdr-mods`, `props: { part: "status" }`). That block is the
automations runner — without it in the shown layout nothing runs, and without the mod installed
Herdr logs a missing-mod warning. The layout does not vendor the mod; install it separately
(`~/.config/herdr-app/mods/automations`).

Right of that:
- **Header**, 52 px, T3 Code's header with Herdr's tab bar in it: `badge space /` (click the
  space to rename it; a space on another machine has `server` and its name first, `devbox /`), then the space's tabs as Herdr's bar (28 px pills, 7 px corners: program
  icon, title up to 200 px; the shown one `raised` with a `border`, medium weight and × to
  close, a pinned one a pin instead of ×; the others `muted`, a spinner or a 6 px `blocked` / `done` dot for their state). Click
  shows a tab, double-click renames it, dragging moves it (it follows the pointer, the tabs it
  passes slide aside in 160 ms, and on release it settles into its new place), right-click is the
  sidebar's tab menu, the wheel steps through them; settled tabs stay in the sidebar. `+` after
  the last opens New tab in this space. The strip scrolls when full, keeping the shown tab in
  view. The sidebar still lists every space's tabs with their details; the strip is the quick
  way between the tabs at hand, and the only one with the sidebar hidden. On the right, the
  shown tab's state spelled out (Working 2m / Needs approval / Done; sub-agents are the
  details card's and the sidebar's to show), then, for a tab with a Claude Code agent, the Chat｜Terminal
  switch (see "Chat mode"), then two 30 px toggles, as in T3 Code: details card
  (`square-menu`) and side panel (`panel-right`), lit while open (a split stays Herdr's own,
  Ctrl+Shift+E). Then, on Windows and Linux, a divider and the window buttons (close
  turns #e81123). The rest of the bar drags the window; a double-click maximizes it.
- **Tab**: the tab's panes, 6×8 px in. A lone pane is unframed; split panes are 8 px-corner
  cards with a 30 px header (program, folder, address, status), unfocused ones veiled by 0.3.
- **Details card**, floating at the top right of the tab, 300 px: machine with two 24 px
  buttons at the top right, Open in VS Code (`vscode`) and × that closes the card (the header's
  button brings it back), folder (`folder` icon, opens Files), branch with ↑↓, Changes `+71 −2` (opens
  Changes), the pull request when `gh` knows one (GitHub remotes only; asked when the tab or its
  branch changes, else at most every 5 minutes), sub-agents (`4 sub-agents · +3 · 1 terminal`:
  the ones the tab's agents started, plus the ones those started; `1 working`, opens Agents), how long it has worked or when it last changed. The
  folder, Changes and sub-agents rows toggle: a second click closes the panel, and the row is
  `raised` while its tab shows. Under the sub-agents row, each live sub-agent and terminal the tab's agents started
  (28 px, 34 px in: program or terminal icon, name or command, Needs you / Working with a spinner /
  Idle / Running); what it started in turn is not listed but counted in an 18 px `raised` chip
  (`bot` 11 px and the number), and its state is the most urgent of it and those (the tooltip
  says whose). Needing you first, then working; up to 5, then "n more in the Agents tab". A click
  peeks at it over the tab (`terminal.peek`), so a glance needs no side panel.
- **Side panel**, 420 px (300–960), hidden until opened: a 44 px tab strip (Bot, only while a tab of a
  bot's space is shown, or for 15 s after a click on a bot while its tab is on the way, then back to
  Agents, looked at again when those 15 s end: first, `bot-message-square` in `accent` and, while shown, "Bots"; then a divider; Agents n, Mentions,
  Files, Changes: only the shown one keeps its label, the rest are icons; then one tab
  per watched sub-agent with its status dot and ×), New sub-agent and Close on the right. Under it:
  - **Agents**: the tab's agents as a tree (sub-agents can start their own, so it may run
    several levels deep). Colour is only for status. The main agent and what it started are
    cards of two lines (`surface`, 1 px `border`, `input` on hover or when its pane is focused,
    8 px corners, 10 px across and 8 px down inside): program icon (a terminal's: `terminal`),
    name, on the tab's main agent only "started 4" when it started others (a 20 px `raised`
    chip with a chevron; a click folds them; a sub-agent's few stay plain on its rail), the address (a remote one without its machine), status; then the last
    line it printed when there is one worth reading (an agent's own hints and status lines,
    such as "? for shortcuts", "/clear to save", Claude's "Using … · /model", Codex's
    "gpt-… high · ~\path" or "[default]", Claude's timer "✻ Brewed for 58s · done" or
    "✻ Processing… (56s", are skipped; a line equal to the name is not
    repeated; a terminal shows its folder) and the buttons of a paneless one: Open in the side
    panel (`external`), Stop ("Stop this agent" /
    "Stop this terminal"; the first click turns it into "Stop?" for 3 s, the second ends it
    and removes its record). What those started, a level further down, are one 26 px line
    each (12.5 px name, status, the buttons; the last line is in the tooltip). What one
    started hangs on a rail: their own column, 17 px in (under the parent's icon), the cards
    14 px past it, 8 px apart, lines 4 px. The rail is a 2 px `input` line down its left; a
    12 px branch reaches each one's first row (19 px down a card, 17 px down a line), and the
    last one's is the rail turning into it with an 8 px rounded corner, where the rail ends.
    No dots. The main agent's card is a step up (`popover`, `input` border); every one it
    started, at any depth, is on `surface`. The rail and the last turn are one box (its left and bottom borders), as tall as
    the column less what hangs below the last one's first row, both measured, so it never
    breaks, never runs past the last one, and has no seam; a see-through theme would show a
    border merely covered below. Each other branch is the card's own, fixed in size.
    A click on one looks at it (see "Looking at an agent").
    One whose parent ended is back in its home tab (see "Strays"): a card on the main agent's
    rail like any other (counted in "started n", Agents n, the sidebar and the details card),
    whose address reads "t1mf · parent ended" (tooltip: "Its parent, t1mc, has ended").
    A live pane-less sub-agent whose terminal reports `done` (its turn ended; pi, Claude… stay
    alive) shows Done (`t.done`), not Idle: the card uses the terminal's raw status for it
    (`raw` in the model; the tab status still counts it idle). Its buttons are the ended ones (×
    "Hide from the list (it keeps running)": label `threads.hidden=1` in the terminal's own core
    (so every machine looking at it hides it too; `threads.hiddenAgents` is the local map for the
    instant before the label lands), no kill and no note to the parent — it only hides the card),
    not Open/Stop: Stop stays only while it is working. The hidden filter lives in the model
    (`isHidden`), the Agents tab and the sidebar's other-agents list. In
    the watch bar a live `done` one gets the Done chip, Keep as a pane and trash "Hide from the
    list (it keeps running)" instead of Stop. `Clear ended` and × on an ended one still hc rm
    (a finished terminal's record; silent).
    One that ended by itself (from `hc ls --all`: `terminals()` lists only live ones) stays
    dimmed with Exited N (`blocked`) or Done: a click shows its last 14 lines in the card, × removes it (`hc rm`),
    and "Clear ended (n)" at the top removes them all. Stopped ones (killed: Stop, `exit`,
    closed elsewhere) were ended on purpose: they never show and their records are removed. A
    New sub-agent button at the bottom. A live one's watch bar: Keep as a pane in this tab
    (`square-terminal`), Stop (kills it and removes its record, hc rm), and × "Back to Agents (it
    keeps running)". A watched one that ended by itself (`state` not `live`) shows Done / Exited N
    / Stopped and a trash "Remove from the list (hc rm)" instead of Stop/Keep (× is "Back to
    Agents"): its record and screen stay, as in the Agents list. Closing the shown one goes to the
    next watched one still running, else back to Agents (`unwatch` reads the slot itself); one
    removed does the same.
  - **Mentions** (`at-sign`): a filter field and a refresh button over four folding sections,
    newest first, each row 40 px with an icon, a name and a dim second line:
    Agents & terminals (live addresses like `t5s` and `hc run --name` names the agents printed:
    program icon, name, address, status; click goes to its pane, or watches it in the panel when
    it has none; peek button), Files (name, `:42` in `working` blue, path relative to the tab,
    `· from review-orders` when a sub-agent said it; click opens it in Files at the line; buttons put
    `path:42` in the main agent's prompt and open VS Code), Pull requests & issues (`PR #131`,
    `Issue #88`; `gh pr|issue view --web`), Links (host, then the URL; browser; copy).
  - **Files** (`files`, mod `threads-files`): the tab's folder as a tree, and the file you
    pick in a preview — one view for both, as in T3 Code's file panel; nothing opens in a tab of
    its own (each tab is one line of work). From 680 px wide the tree (250 px, `border` on its
    right) and the preview sit side by side; narrower, one shows at a time and the preview's
    header has ‹ back to the tree (the file stays open). × at the header's end (or Esc in the
    preview) closes the file: the tree takes the whole tab, its accent bar goes, and the tab
    doesn't show the file again when it next loads; the recent files stay. No × while editing.
    Open in VS Code is VS Code's own mark (`icons/vscode.svg`, Simple Icons, CC0), here and in
    Mentions and the details card. Under the header a 36 px view bar: for Markdown, Preview /
    Split / Code with an icon each; for an image, − / Fit · 42% / +. Segments look like the
    panel's tabs (24 px, `raised` when on, no box around them). Rendered Markdown reads in a
    column at most 760 px wide, centered, 14 px text, 28 px sides.
    Expand (the four-corner button left of ×, after a divider; F11 anywhere in threads) gives the
    Files tab the whole work area: `main` hidden (its terminals keep running), the panel at weight
    1 with its max lifted, tree 290 px beside the file — room for Markdown's Split. The header and
    the tab list stay. The button turns inward and `raised`; F11, the button, or Esc (anywhere
    in the tab, not while editing or searching) puts the panel back at its width. × also
    collapses. threads-header collapses it when the tab, the panel or its tab changes, and
    after a restart that left `main` hidden (shared `threads.files.expanded`, actions.js).
    The tree's folder is where the tab works: its main agent's folder, else its first pane's,
    else its space's. A 44 px row: search field (fuzzy over every file, Git's list when it's a
    repository), refresh (spins while reading), ⋯ (show hidden items, collapse all). A 28 px line:
    folder name, machine, branch with ↑↓ (click opens the folder). Rows 26 px, 14 px per level:
    chevron, file-type icon in an ANSI color, name (in its Git mark's color), modified time or
    `+12 −3`, the mark (M A D R U !; a dot on folders). The file the preview shows has a 2 px
    `accent` bar and its folders open. Enter or click opens, Alt+click or Alt+Enter mentions it in
    the tab agent's prompt, F2 renames, Delete deletes (to the Recycle Bin), Ctrl+C copies
    the path; right-click: Open, Open with its app, New file/folder, Mention, Show in File
    Explorer, Copy (relative) path, Rename, Delete. It follows changes on disk. Switching back to
    one of the last 8 folders shows it as it was left while it reads again (no blank "Loading…").
    The preview: every kind of file opens here, not in another app. A 44 px header: (‹,) kind
    icon, name, `L42`, folder (or Saving… / Editing); then
    Mention (text files), Copy path (with the line), Open in VS Code at the line (not for binary
    files), Edit, Open with its app. Markdown gets a 36 px row with Preview / Split / Code (the
    choice is remembered), an image a row with zoom (−, Fit/100%, +). Then, for a text file
    opened at a line, an excerpt of the lines around it with the target lit (`working` at 13%,
    its number in `working`; × hides it; a line past the end says so), then the file: code
    read-only with syntax colors and the cursor on the line; Markdown rendered (its links open
    here too); an image fitted, wheel or Ctrl+wheel to zoom, drag to move, double-click for 100%;
    zip, PDF, Office files and other binaries a note with Open with its app and Show in folder;
    files over 1 MB a note with the same buttons; non-UTF-8 text with replacement characters and
    a line saying so. Edit makes it writable (Ctrl+S saves, keeping line endings and BOM; a file
    changed on disk meanwhile isn't overwritten). A local file reloads when it changes on disk.
    A 34 px strip of recent files at the bottom. Mention puts `path:12-20` (the selected lines,
    else the opened line) in the agent's prompt: the agent whose output was clicked, else the
    tab's main agent. The file display, and the tree's listing, Git and search, come from
    huntaway-files (`threads-files/lib/`, see its README for what changed there).
  - **Changes**: the git changes panel (a clone of Herdr's `changes`).
  - **Watch**: a 38 px bar (program, name, `t5s · under t5r`, status; open as pane, peek, stop,
    close tab) over the sub-agent's live terminal.

The **New tab** dialog (560 wide, as tall as its content, the space and folder lists 366 px; Ctrl+Shift+T, the pen button, a tab strip's or space's `+`),
the **New space** dialog (the `folder-plus` button, a machine header's `+`) and the **New
sub-agent** dialog (the Agents tab's and the tab menu's New sub-agent): the same dialog, its
title saying which (no switch: where it was opened already chose).

New tab only starts tabs in spaces that exist. Opened from a space (its `+`, its menu) the
title says "New tab in" with the space's badge and name. Otherwise a 34 px SPACE field shows
the chosen space (from the sidebar: the shown one when it is on the listed machine, else that
machine's space whose tab changed last) (badge, name, where it works, and with several machines its machine with
`monitor` / `server`); a click turns the dialog into the space list: "Search spaces" over 34 px
rows (badge, name, folder, `2 tabs`), under a 26 px header per machine when there are several,
each machine's group ending in "New space on <machine>…", which turns the dialog into New space
there, keeping what was filled in. Esc or ‹ goes back. The agents offered are the chosen
space's machine's. A tab starts in its space's folder.

New space always makes a new space, also in a folder another space already works in (two spaces
may share a folder). It is on one machine: the one it was opened for, else the shown space's;
with several machines, a dropdown in the title row (current machine with `monitor` / `server` and
a chevron) lists every machine (`monitor` This computer, `server` and each machine's name) in a
MACHINE panel, never clipped; choosing one changes it, and the folder and agents follow. It opens on the folder
picker — a search field ("Search folders, or paste a path") over 34 px rows (folder icon, name,
a `raised` "1 space" tag when spaces already work there, `~\Code\app`); with nothing typed,
"Suggested": the folders your spaces on that machine work in, the folders beside them (never
beside or above home, so not `C:\Users\*`), then those in the usual code folders under home
(`~\Code`, `~\Desktop\Code`, `~\source\repos`...); typed words search a background index of
folders under home and near the spaces (Up/Down, Enter; Esc or ‹ goes back); a typed or pasted
path (`C:\`, `C:\Users\as`, `~/`, `/`) browses folders as huntaway's New space does: its folder's
subfolders, narrowed by the name being typed ("Use this folder" first when the path is one);
Tab goes into the highlighted one (or the first), Shift+Tab up a folder, and each row's › looks
inside. On another machine all of this is asked of that machine (its home and whether it runs
Windows first: "Connecting to devbox…", "Can't reach devbox"); no folder of another machine is
offered. The chosen folder shows in a FOLDER field (a click picks again). Start makes the space
(`space.new` with the machine, the folder and the agent); more agents
(Shift+click) start as tabs in it once Herdr lists it. No worktree switch here. Under RUN, Terminal (`terminal`)
comes first and is the default (a Herdr tab is a terminal before it is an agent; the last choice
is remembered after that), a divider, then agent chips from `knownAgents()` (Shift+click
several: one tab each). While they are looked up, grey placeholder chips
stand where they will be (one per agent found last time, about as wide, else two; icon and
name as `input` blocks, breathing 0.35–0.9 over 1.2 s), so the row reads as loading. Terminal has nothing to fill in (extra arguments
go, a one-line hint says where to type): it opens a shell, as a new tab or
under the main agent (`hc run` with no argv, named `shell-xxxx` unless named, shown in the panel
at once); you type commands into it, where you see them work. Nothing in the dialog is
required: labels say "optional" in a dimmer tone. There is no first message: the agent starts
idle and you tell it what to do in its own input (its commands, `@` files, pasted images), a
one-line hint under RUN says so. Then ARGUMENTS (extra arguments); a Code Mode switch for Claude; New worktree (with a
branch field; neither switch shows while picking a folder) or, for a sub-agent, "Tell the main agent when done"; Start (Ctrl+Enter; Shift+Ctrl+Enter
keeps you where you are).

**Go to** (600×460, Ctrl+Shift+G, or "Go to tab, agent or file" in the palette): a 50 px
field, then 44 px rows: every tab (badge, title, its machine when another · space · branch, status), every live agent and
terminal (program icon, name, address · tab · folder), and the files mentioned or opened
(name:line, folder); a kind label on the right. Empty field: other tabs by newest change, then
agents, then files. Typing ranks by substring, then by letters in order. Up/Down, Enter, Esc.

The **tab menu** (right-click a card, or "Tab actions" in the palette): Open, Rename,
Pin/Unpin, Settle/Un-settle, New sub-agent…, New tab in this space…, Copy address, Open in
VS Code, Close tab (asks again). The **space menu** (right-click a space's header in the grouped
list), the same popup: Rename… (`space.rename`: Herdr asks for the name), Use the automatic name
(when someone named it: `space.rename` with ""), New tab in this space…, Close space (asks again;
`space.close` ends its terminals).

## How it behaves

- Native subagents (a harness's own children, not `hc run` terminals) arrive as
  `herdr.subagent.<id>` labels on the owner terminal (adapters in `~/teste/herdr-subagents`,
  protocol in `docs/labels.md`). `agentTree` turns each label into a read-only node hung under
  that terminal (nested by `parent_id`); the Agents tab draws them like the others, with Failed /
  Interrupted statuses, no buttons, and a click showing task + summary (`toggleNative`). Hidden by
  the same `isHidden`.

- Closing the side panel by hand (its ×, the header's panel toggle, the details' toggles) sets
  `threads.panel.hiddenByUser`: a click on a bot still switches to its tab, but does not reopen
  the panel (`panelClosedByUser()` in the sidebar's showBot / chat rows). Any explicit open
  (header toggle, details, files, watch, openFile) clears the flag. The header's 300 ms tick
  (`guardPanel`) also catches a hide made outside the mods (the app's `layout.toggle`, Ctrl+Shift+J):
  open → hidden sets the flag, hidden → open clears it.

- New sub-agent passes the parent as a bare terminal id (`--parent t14`): the terminal runs on the
  same machine as that parent, and a prefixed address (`--on lenovo-m4 --parent lenovo-m4/t14`)
  fails there with `unknown machine "lenovo-m4"` (the target core only knows local ids).

- A live sub-agent's turn ending wakes its parent: threads-sidebar checks the terminals every 3 s
  (`watchChildDone`): a live terminal with a parent whose `program.agent` is set, whose `turn`
  changed and whose status is `done`, gets one `hc send <parent> -- "<hc>t1b name finished its turn.
  Read: hc read t1b</hc>"` (bare id when the parent is on this computer: hc here does not resolve
  this machine's own name; `hc rm` retries bare after a prefixed local address fails) (hc only types a note on exit; an interactive agent stays alive after its
  turn). One note per address per turn; what was already `done` on the first tick is not noted.

### Looking at an agent

One rule in every mod (`actions.js` `jumpTo`, `openInPanel`, `openAsPane`), so a click means the
same thing on an Agents card, a details-card row, a Mentions row and a Go to result:

- An agent or terminal with a pane in a tab: the click goes there and focuses the pane.
- One without (a sub-agent, a background terminal): the click peeks at it over its tab: a
  dialog (72% of the window) holding a 36 px bar (`threads-peek`) over the live terminal (an
  overlay layout with a terminal block), so the terminal can be read and typed into. The bar:
  program icon, name, status, "under <parent>", then Keep as a pane in this tab (`square-terminal`,
  `terminal.keep`: it goes back to being a terminal on screen; the peek closes), Open in the
  side panel (`external`, for a longer look) and ×; a click beside it closes it too (Esc goes to the terminal). This is
  `actions.js` `peek`, in place of Herdr's `terminal.peek` (this bar in place of its own); only Ctrl+click on an address in terminal text still opens Herdr's own. A
  glance should cost nothing, so it never moves the layout.
- One that ended by itself: the click shows its last lines in place.
- Keeping one in view is a deliberate second step. Open in the side panel (`external`, a watch
  tab) is on every card and row; Keep as a pane in this tab (`square-terminal`, `terminal.keep`)
  is where you are already looking at it: the peek bar and the side panel's watch bar.
- Started from New sub-agent: a terminal or an agent, it is peeked at, ready to type into.

- working: spinner and duration on the card and header, the card moves to Working; blocked:
  `Approval` / `Needs approval`, listed first; done: `Done` until you look (then idle); idle: the
  time since it last changed.
- Clicking a card selects its space and tab. Ctrl+Shift+Up/Down walk the cards as listed;
  `agent.next`/`prev` follow the same order (`setAgentOrder`).
- Watching a sub-agent swaps a `watch` column (bar + terminal block) into the panel's stack with
  `layout.set`; open tabs live in shared `threads.watch`, the shown one in `threads.watching`.
- New sub-agent runs `hc run --bg --keep --json --parent <lead> --name <slug> --cwd <tab folder>
  [--no-notify] -- <agent argv>` and then peeks at the new terminal.
- Claude gets one `--settings <path>`, a file beside `threads-new` (not inline JSON: a new tab runs
  the program inside the shell, and Windows PowerShell drops quotes inside arguments):
  `code-mode.json` (`CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1`) for Code Mode, `fullscreen.json`
  (`CLAUDE_CODE_NO_FLICKER=1`) to keep Claude fullscreen, `code-mode-fullscreen.json` for both.
  Keeping fullscreen: Claude Code writes a boot record when it starts fullscreen and clears it
  after 10 s up or on exit; Herdr ends a closed tab's terminal by killing it, so a Claude closed in
  its first 10 s leaves the record, the next one starts in the classic screen ("didn't finish
  starting last time"), and a second time turns fullscreen off for that Claude version (Orca had the
  same bug, stablyai/orca#22039). With `CLAUDE_CODE_NO_FLICKER=1` Claude renders fullscreen and
  keeps no record. Added only when `~/.claude/settings.json` says `"tui": "fullscreen"` and the
  space is on this computer (a remote machine can't read the file).
- The window title follows the thread: `<title> · <space>`.
- Ctrl+click on a file path in any terminal (link handler `threads-files`, any file) opens it
  in the Files tab's preview at its line, and lights it in the tree; a folder inside the tab's
  folder opens in the tree; other folders, paths Herdr couldn't resolve and other layouts go on
  to Herdr's opener.
  Ctrl+click on a live address peeks at it (Herdr's own).
- Mentions reads `hc read <terminal> --lines 500` for the tab's agents, sub-agents and shells
  every 4 s while it shows (once per tab while the window is hidden). Claude Code redraws in
  place and keeps almost no scrollback, so for a Claude agent it also reads the last 400 KB of
  its session transcript (`hc get` pid -> `~/.claude/sessions/<pid>.json` -> the `.jsonl` under
  `~/.claude/projects`): its replies, and the exact paths its Read/Edit/Write calls used. That is
  read again only when the agent's turn or state changes (the screen shows the turn under way).
  A source whose text is the same as last time isn't searched again.
- A relative path that isn't in the terminal's folder is tried against the folders the output
  itself names (absolute paths, `cd` targets, `/c/...` Git Bash paths, and their parents), then
  the space's folder: agents often print paths relative to the space, not where they started. Paths may be relative,
  `~/`, absolute, with `\` or `/`, Chinese names, `:line`, `:line:col`, `:a-b` or `#L12`; a path
  counts only if that file exists (folder listings, cached 30 s). The files go to shared
  `threads.mentions` for Go to, written only when they change (every write redraws every mod).
- Putting text in a prompt goes through the clipboard and `terminal.paste` (mods can't type);
  the clipboard comes back after 0.6 s. Nothing is sent: Enter stays the person's.
- Ctrl+Shift+M shows Mentions (again: hides the panel). The command lives in `threads-header`:
  the panel's own strip isn't loaded while the panel is hidden, so it can't answer keys then.
- Polling (git in the details card every 20 s while Herdr is the window in front, and on a
  status change at most every 5 s; terminal last lines every 3.5 s for working
  agents; any other once, and again when its status changes) only runs while the window is visible and that view is shown.
  Files and Changes likewise read, run git and watch their folder only while their panel tab
  shows and the window is awake; hidden, they note what they missed and read it on showing.
  Changes reads once for the watch's changes of the next 300 ms, and every minute besides while
  the watch works (every 10 s when it can't). A change only under build output or dependencies
  (Files' search list: `node_modules`, `dist`, `build`, ...; in `.git`, its objects and logs) runs
  no git in either. Files reads modified times for a shown folder when its files changed, at most
  every 10 s.

### Chat mode

A tab whose agent runs Claude Code can show as a conversation in place of its terminals. Claude
keeps running in its terminal; the chat reads its session log and its screen and types into it, so
switching back and forth never restarts or interrupts it. Peek and the side panel stay terminals.
The chat keeps T3 Code's folding work cards and a centred reading column. Its labels are English.

- **Chat appearance** in Settings > Look offers Default and Follow terminal (`chat_appearance`).
  Default uses independent typography. Follow terminal uses Herdr's `font_family`, `font_size`
  and `font_weight` for messages. Layouts without this option use Default.
- **Text** starts at 14 px with a 1.6 line height and 14 px between paragraphs. Each native
  TextView uses one family. English uses Segoe UI at weight 400. Chinese and mixed blocks
  use Noto Sans TC at 400, leaving bold emphasis to the native Markdown renderer.
  Missing fonts fall back to available local families. Code blocks
  use 12 px Consolas. Tool output keeps JetBrains Mono. In Threads dark the chat uses `#f3f3f3`
  message text on `#181818` and `#2f2f2f` bubbles. Other themes retain their own colours.
  Controls scale up to a 16 px base. A change in reading style invalidates row measurements.
  Inline code is TextView's own (design spec v1, option 1): its rounded background
  and room, nothing painted over it or put inside. That background is the theme's `hover`, which
  is why `hover` is 8% white (the owner's pick: a soft grey pill on canvas, cards and menus alike; every hover and the
  few rows marked with it are that bright too). Its size is always 0.8 of the text, its colour
  the text's (TextView's, not settable).
  Design spec v1 (`look.js`): corners xs 4 (a small tag), sm 8 (a chip, button, menu or list
  row), md 12 (a card, menu, code block, the permission / question / plan card), lg 16 (the box,
  a message bubble), full (a round button, a pill, the switch); text body (the setting), ui ×0.93
  (chips, menus, card rows, buttons), meta ×0.86 (times, notes, hints), tiny ×0.8 (small tags,
  a menu's group titles), `timeline.js` `TS`; borders 9% white (`line`) or 16% (`lineStrong`, a
  menu, a popped card, a permission or plan card); colours the theme's first (`working` for
  "needs you" and 70%, `blocked` for 90%, `accent`). Pictures shown large keep their own dark
  toolbar colours (they sit on a picture, not the theme). A reply is drawn one TextView per
  paragraph, list, table or heading (`mdChunks`, from ChmaraX/herdr-chat), 14 px apart by default, 20 above a
  heading and 6 under it (TextView's own gap is under half a line). TeX math (`$…$`, `$$…$$` on
  one line) shows as inline code, its source (`mathCode`: TextView draws no math, and `_` inside
  would turn italic); a `$$` block on lines of its own is TextView's code block; "$5 and $10"
  stays text. Task lists, strikethrough, footnotes, nested lists and lists or code in a quote are
  TextView's own (a footnote mark as an italic [1], a nested numbered list as A. B.).

- **The switch**, in the header before the two toggles: an icon pill (`surface`, 1 px `input`,
  radius full, 2 px padding and gap) of two 32 x 24 cells, `chat` and `terminal` (15 px; tooltips
  Chat / Terminal with Ctrl+Shift+K), the shown one bright (`foreground`), the other `dim`; a
  `raised` block (radius full) under the shown one springs across (native `.spring("left")`,
  response 240, damping 0.86). Sizes, corners and springs of the switch, tool cards and the
  composer's menus are one set in `terminal-chat/look.js` (install.ps1 copies it into
  threads-header). Only for a tab with a Claude agent. With more than one Claude agent
  in the tab and the chat shown, a 22 px `chevron-down` after it lists them (a 240 px popup,
  `threads-header` `{part: "pick"}`); the chat first shows the focused one. Ctrl+Shift+K
  (`threads-header.chat`) switches too. Each tab keeps its choice (shared `threads.chat`, `{tab:
  address}`), across restarts; a chat whose terminal ended goes back to the terminals. A click that
  looks at an agent in such a tab (`jumpTo`) moves the chat to it if it runs Claude, else shows the
  terminals.
- **How**: the layout's `view` stack holds `main` (the tab's panes) and `chat` (`terminal-chat` with
  props `{follow: "threads.chat", stack: "view", child: "chat", back: "main"}`, padding [6, 8]); threads-header's 300 ms timer (`actions.js` `guardChat`) selects the one the
  shown tab chose. Files expanded (F11) hides the stack whichever shows. The details card floats
  over the stack (not `main`), so it shows over the chat too. The rows' drawing is `timeline.js`,
  the foot `composer.js`; everything about Claude Code goes through its provider
  (`providers/claude.js`, below).
- **The mod, on its own** (`terminal-chat`, in any layout; Threads uses the same folder): a copy's
  props say where it is. `{terminal}`: a pane beside that terminal, shown while its tab shows.
  `{follow, stack, child, back}`: a layout block showing the terminal a shared map (`{tab:
  address}`) names for the shown tab, shown while the stack's active child is `child`; its
  terminal button drops the tab's entry and selects `back`. Neither (the palette's **Chat with
  agent**, `mod.open`, a 280 x 220 overlay): the shown tab's agents a provider owns, the focused
  first; one opens at once as a pane split right of its terminal (`pane.split {pane, mod, props:
  {terminal}}`; an unnamed chat pane is renamed Chat), more list as 30 px rows (program icon, title, status dot) to pick, none says
  "No agent in this tab to chat with". The UI says the provider's name ("Message Claude",
  "Claude has exited in this terminal"); its own names are neutral: data in `data/terminal-chat`,
  shared `terminal-chat.queue`, key actions `terminal-chat-up`…, flags `TerminalChatUp`.
- **Providers** (`providers/index.js` lists them; `providerOf(agent, terminal)` picks the one
  that `owns` it): a provider is everything the chat knows of one program. Claude Code's
  (`providers/claude.js`, its files in `providers/claude/`): `findSession` and `Log`
  (`reader.js`, `read.*`), `buildTimeline`, `askQuestions`, `modelLabel` (`parse.js`), `screen`
  (`live.js`: question, spinner, status lines, prompt), `send` (`send.js`), `commands` (`ask`:
  Claude Code's `initialize` via `probe.cjs`, with `--chrome` when Claude in Chrome is on by default,
  asked again 8 s in for the MCP servers' prompts; `catalog.js` adds the built-ins only the
  interactive app has and hides those its menu hides, so the list is the terminal's; `scan`: the
  skill and command folders), `usage` (`relay.js`, `usage.js`, `usage-relay.*`). What any agent's chat uses
  is outside: `text.js` (paths, durations, Markdown parts, code colours), `menus.js` (the / and
  @ rows), `meter.js` (shares, token counts, times), `content.js` (pictures as `[Image k]`),
  `sent.js` (what became of a message sent from here: by order and the terminal).
- **The list** has an 8 px radius. The centred column is capped at 768 px including
  16 px on each side, leaving up to 736 px for messages. Side insets shrink to 12 px in panes
  under 520 px. The scrollbar runs along the pane edge. When reading older messages the bottom
  fades into the composer.
  - Your messages: right, a bubble at most 80% wide, radius 16, 12 px in, body text
    as typed (no Markdown: `rich.js` `plainMd` escapes it, keeps leading spaces and blank lines;
    a web address stays unescaped, a link as typed); a long path, address or word wraps inside the
    bubble (a command's and a `!command`'s too), nothing cut off;
    pictures as 168×112 thumbnails (radius 10), each where its "[Image k]" mark
    is (sent from here), else over the text. A click on a picture (only on one: the list gives a
    click no place, so the press's place, the scroll and each part's measured size tell which,
    `pics.js` `picAt`) shows it large over the chat (`#000000d9`). At the top a 64 px bar fading
    down from `#000000b3`: the name (15 px, 500, `#ededf0`) and "1 / 3" in `muted` 28 px in; on
    the right Open in the default app (`external-link`, Windows) and ✕, 38 px round buttons
    (`#232327e6`, 18 px icons). With more than one picture, ‹ › as 48 px round buttons 24 px in
    from the sides, halfway down; the first's ‹ and the last's › stay, at 40%, and do nothing. At
    the bottom, centred 20 px up, a 48 px pill (`#202024f0`, 1 px `#ffffff17`): − 100% + | Fit
    (`fullscreen-off`). The picture fits in what the bars leave (84 px from the top, 96 from the
    bottom, 96 from the sides with ‹ ›, else 40: `frameBox`), never enlarged; Ctrl+wheel zooms at
    the pointer (10% to 800%, in steps), the percentage goes back to 100%; zoomed past that, it
    moves under the bars with a drag or the wheel. The layer takes the keyboard: Esc closes, ← →
    step (no wrapping), 0 is 100%, F fits. Esc or a click on the dark closes it (that click opens
    nothing under it for 0.5 s), and the composer has the keyboard again. A message sent from
    here appears with Sending… and can show Running… as soon as the prompt clears and the agent
    works, even before a local command like `/compact` makes the log. Each new user record after
    typing starts replaces one waiting bubble in order, including steers and expanded skills.
    Loading earlier history leaves this position unchanged. Idle without a receipt shows
    Not confirmed with Show the terminal and Dismiss. No timer discards the bubble.
  - A slash command: a bubble with the command in 13 px mono (`sparkles` before a skill, 8 px
    apart, centred on the first line when it wraps); a local
    command's output (/context, /cost…) under it as a card (`surface`, 1 px `border`, radius 12,
    12×10 px): `terminal`, its name, · Local command, then the output (Markdown at 13 px), cut to 8
    lines (never inside a table) with "Show all n lines". A `!command`: its bubble, then its output
    in a `#0c0c0e` box (20 lines at most).
  - Another agent's message (`hc send`): right, 420 px, `popover`, radius 16: `message-circle`, its
    name, its first line in `muted`, a chevron; a click opens the whole text. Herdr's own notes (an
    `<hc>` with no from: "t42 gl-228 hit an error…", "… exited") are the same card, named by the
    address and name they start with (the text goes on after them), else "Herdr".
    A sub-agent's report uses the same fold. The delivery envelope stays out of the text,
    input history and send receipts. A compaction boundary and summary share one divider.
  - **Local files** appear below a message or reply once Chat can locate a single file.
    A 30 px row shows its name and line, its folder in muted text, and the full path on hover.
    Web links stay inline. Missing, ambiguous and remote references remain in the message.
    `file-links.js` takes absolute paths directly. For relative ones it matches whole trailing
    path components against successful reads and edits from that turn. An ordinary project
    folder can supply a fallback. Bot folders, delegated work, failed or pending file calls
    and work outside that folder disable the fallback. Chat checks visible rows in batches,
    without searching the project tree. `open-link.js` checks the same path again on click,
    then opens it in Threads' Files panel. Standalone Chat opens supported documents or
    reveals other files locally.
  - Claude's reply: Markdown in `#e3e3e6`, 4 px in, each paragraph block an item; under the final
    one, at 75% until hovered, Interrupted (when stopped), copy (`check` for 1.5 s) and its time. A
    code block: a 28 px band (the language, 12 px `dim`; Copy on the right, Copied for 1.5 s) over
    the code on `#0c0c0e` (13 px mono on 20.8 px lines, 14×12 px in, keywords, strings, comments,
    functions and numbers coloured; 80 lines drawn, Copy takes all), 1 px `border`, radius 8.
    Long code lines wrap with indented continuations, including unbroken identifiers.
    Large previews also have row, character and syntax run limits. A note flags shortened
    previews and Copy always uses the original block.
  - A mermaid block (closed; `mermaid.js`): the same card, its band saying mermaid (· drawing…, ·
    shown as text) with Show source / Show diagram on the right (a click flips it), over the
    diagram, 14 px in, at its own size or smaller (the column's width, 560 px tall at most); a
    click shows it large over the chat ("Mermaid diagram"). Show source puts a Source band with
    Copy and the text under the band. It is drawn only once on screen: `tick` (only while the chat
    shows) runs `mermaid/render.cjs` with node, by its path, once for all waiting; the SVG and its
    size stay in `data/terminal-chat/mermaid/<hash>.svg` / `.json` (the hash covers the colours:
    the card's `#0c0c0e`, the code's `#d6d6dc`, the theme's accent, muted and border). render.cjs is
    beautiful-mermaid (flowcharts, sequence, class, state, ER, XY charts) built into one file from
    `threads/build/mermaid-entry.mjs` (licenses in `mermaid/LICENSES.txt`); its SVG is flattened
    for Herdr (no CSS variables, color-mix or web fonts). One it can't draw (a pie, no Node.js) shows
    "Not drawn: …" and its text (beautiful-mermaid's ASCII drawing when it has one).
  - A turn's text always stays out (as the terminal shows it); its tool calls fold, each run
    between texts into one 14 px `muted` line over a 1 px `#ffffff0d` rule: `chevron-right` and,
    for the turn's first, Worked for 1m 12s (You stopped after…, Declined after… when a
    permission was declined) with its start time on the right; a later one says what its tools did
    ("Ran 1 command, edited 1 file"). Thinking alone gets no line. Copy and the time sit under the
    turn's last text only. The running turn's is open (closed on a click): a spinner and Working
    for 0:42 pulsing (1.2 s), ↓ n tokens, or Waiting for approval / Waiting for your answer while
    Claude asks. A turn that ended with background work still running (a monitor, a shell; Herdr
    may still say working) is over: its line says • 1 shell running (12 px `dim`) before its time,
    and the box sends at once. Claude woken by that work is a new running turn. Open, calls in a row sit in one tool card drawn across their rows (2% white over the
    background, 1 px #ffffff17 made opaque, radius 12, 4 px padding): each row stays a list item
    of its own, drawing its piece (`flow.js` `edges`: first, mid, last), and every row's height is
    rounded up to a step that lands on whole screen pixels (4 at zoom 1, `snapStep`), so the
    pieces meet with no seam at 100–175 % scaling; each call a
    32 px row (radius 8, `hover`): a 16 px mark (`circle-check` green when it worked, `circle-x`
    red with "exit n" or its error's first line when it failed, a spinner while it runs, a 6 px
    `dim` dot when the turn ended with no result, the same dot and "declined" when turned down),
    the tool's name in mono 600 `foreground`, its target in mono `dim` truncated, +n −n for an
    edit, how long it took on the right (0.3s), a chevron. A click on a row is the list's
    `on_item_click` with that row's key: nothing is worked out from where the pointer was. Calls of one kind in a row group into one line ("Read 4 files"), its
    calls under it 24 px in. Thinking pulses; while it works, its todo list (○ ◌ ✓). A click on a call opens it
    in the card, 32 px in: an edit's diff (1 px `border`, radius 8, a `surface` band with the path and +n −n,
    lines on green or red at 10%, 60 at most), a command and its first 12 output lines, a
    question's answers, a plan, a sub-agent's task and result. Long lines there wrap inside the
    column. Tool and diff previews mark shortened lines.
  - Quiet 12 px `dim` lines: dividers between rules (Conversation compacted…), notes with
    `circle-x`.
  - What arrived since the last read fades in and rises 6 px (native transitions, 600 ms, a
    reply's blocks 140 ms apart); not what the first read finds.
  - Opening the chat shows the newest at once (Reading the conversation… until then). Items are
    measured newest first, out of sight, and the list shows only a measured run down to the end
    (`flow.js`); what is above it, or not read yet, stands as a still 168 px skeleton (a bubble and
    four bars, 70%). Held at the end, the rows above join in unseen; scrolled up, they join when
    the top is reached, and the list is put back so the row read stays where it was (within half a
    row: the list can only centre a row), the new rows fading in. Near the top the log's older
    part is read. The list stays at the newest unless scrolled up; then a 28 px pill at the bottom
    centre, Scroll to end (· n new), goes back.
  - Opening or closing a row (a fold, a tool, a group, a card, a mermaid source) leaves the
    clicked row where it is (the list lets go of the end): rows from it down to the first
    unchanged one ease from the currently displayed frame even when reversed mid-motion. New rows grow
    from nothing and fade in, gone ones shrink and fade out. Nothing scrolls, during or after
    (ChatGPT's rule): what opens grows below, off the bottom if it must, and the person scrolls to
    see it. Once it's done the list follows what comes next only if its view's bottom is the
    content's bottom (`flow.js` `atEnd`): opened at the end it doesn't; closed again it does.
    Frames are drawn only while it runs, each asking for the next at once (the window's pace:
    a 16 ms timer is two of Windows' 15.6 ms ticks, 30 frames a second).
    Measuring wrappers carry a generation in their id (`forget`): when every height is measured
    again (a new width or reading style), a wrapper keeping its id and size would report
    nothing.
- **Under the list**, the column's width, 16 px from the bottom:
  - While Claude asks for a permission: the tool's line as in the list (its icon in `working`),
    what it will run in a `#0c0c0e` box or the edit's first 14 diff lines, why, then
    `shield-alert` Waiting for approval and one 28 px button per option Claude Code offers (radius
    7, 1 px `input`, the first `accent` with white text; each with its number: Allow once, Allow
    all edits, Decline, others as Claude says them) and a 28 px `terminal` button (Answer in the
    terminal). The options are read off the screen; no key or click counts for 400 ms after a card
    shows (a question's picks and answers, a plan's options and a declining message too), and a
    press reads the screen again first and sends nothing when it asks something else (the card
    then follows the screen, with The question changed: look again); Alt+digit presses one. Sending a message declines
    and tells Claude what to do instead.
  - A plan to approve (ExitPlanMode): a card (`surface`, 1 px 16% white, radius 12, 20×18 px),
    `list-todo` Plan, the plan's Markdown (folded past 14 lines, Expand plan), then the options.
    Sending a message picks "Tell Claude what to change" and types it there.
  - Any other question on screen, reported blocked or not (Switch model?, a trust prompt; seen by
    Claude Code's key line, enter to confirm · esc to cancel): the same card (md 12, 1 px strong
    border), its title and words, one numbered button per option (the one under ❯ in `accent`) and
    Cancel `Esc` (Esc in the box does it too). Options without numbers show the question's terminal
    lines as drawn (mono, on `#0c0c0e`) with Answer in the terminal and Cancel. While any question
    is up nothing is typed into the terminal: messages and commands (the model card's too) wait in
    the queue and go once it closes. Long terminal questions scroll above their action buttons.
  - Messages queued while Claude works: right-aligned bubbles, 1 px dashed 16% white, radius 12, no fill,
    radius 16; under each a clock and "Queued · next" (#n), Steer now (the first), Edit (back into
    the box) and Remove; past two, "Show all n queued". The first goes once Claude is free. Leaving
    the chat with a queue hands it to Claude Code's own queue.
  - Above the box, 12 px `muted`: Claude has exited in this terminal (Show the terminal), Can't
    read new messages… (trying again), and a note (why a send was refused, `circle-alert`, ✕).
  - The box (composer): `surface`, 1 px 9% white, radius 16. Pictures waiting to go as 24 px
    chips (Image k, the file's name, ✕; a click shows it large); Editing a queued message · Cancel;
    the text (14 px, 1 to 8 rows, 8 px over the chips; the textarea's own placeholder, which gives way to text being
    composed with an input method, says what a message does now: Message Claude, Queue a message
    for Claude · Ctrl+Enter to steer now while it works, or declining / keeping planning /
    answering while it asks (`menus.js` `placeholders`). A placeholder can't change once made and
    an editor state can't be made during render, so init makes one textarea per placeholder
    (again in the timer's step when the agent's name changes) and the chat switches between them
    while the box is empty: in render only while the box doesn't have the keyboard (an input
    method may be composing, which a mod can't see), else when it takes the keyboard, when a
    message is sent and when a key empties it. Nothing is said under the box, whose bottom never
    moves),
    each picture a token in it where it was pasted or dropped ("Image k" on `raised`, radius 5;
    ✕ on a chip takes its token out, deleting a token takes its chip), each other file a token
    too (`file` icon, its name, ✕; a click takes it out; sent as its @path); a 44 px row of 28 px
    chips 6 px apart (13 px `muted`, radius 6): `paperclip` (Attach files or pictures), the model
    and effort as one chip (Opus 5.5 · high ⌄, its menu below), the permission mode (Ask first,
    Accept edits, Auto in `working`, Plan in #9fb4ff, Full access; a click opens its menu,
    Shift+Tab in the box is the next one), the usage chips on the right; then Stop
    (32 px round `blocked`, a white square) while it works, and Send (32 px round, 4 px further, `accent` when
    there is something to send: `arrow-up`, `list-plus` while it works). Enter sends, Shift+Enter
    is a new line; while Claude works Enter queues and Ctrl+Enter steers (the placeholder and Send's
    tooltip say so). Esc or Stop interrupts immediately, independently of typing and command
    checks. Esc before typing cancels the pending send. A return from working or a stop with a
    receipt can restore the draft only after a fresh log read rules out a response or interruption.
    The returned prompt must still match when checked again before Ctrl+C clears it. Pictures and
    the original command spelling return above any newer draft. ↑ ↓ in an empty box bring
    back the messages sent before. Pasting a picture (Windows) or dropping one puts it at the
    cursor; sent, the pictures go first, each path on a line of its own (Claude Code takes a
    picture only so, and puts them first anyway), and the text keeps "[Image k]" where each was.
    Another dropped or picked file goes in as its chip. The textarea takes ↑ ↓ Tab Esc as its own actions, so
    the chat binds them only while it wants them (`keys.js`: a menu open, the history in an empty
    box, something for Esc to close or take back): the composer's key context gets a flag
    (`TerminalChat TerminalChatUp`) and the binding's context is `TerminalChatUp > Input`. Otherwise
    the textarea moves its cursor; an action handed back would go on to Herdr's commands
    ("unknown command terminal-chat-up"). Each agent keeps its own draft (text, pictures and their
    tokens, the selection) while the chat switches between them, until Herdr restarts.
  - Usage (usage.js): on the right of the chip row, the context (an 18 px ring, 2.4 px stroke on
    #34343a, filled clockwise from the top in `accent`, then the tokens used: 197K) and, with
    "Usage limits in chat" on, the 5-hour limit (5h 24%). 70% turns a chip, number or bar amber
    (`working`), 90% red (`blocked`). Either chip opens its chip card (below)
    over that chip, its right edge on the chip's, 300 px, padding 10 / 12 inside: Context (197K / 1M · 20%, a
    6 px bar on #2c2c31 in `accent`, a 2 px tick where auto-compact starts, Until auto-compact), then
    5-hour limit (%, bar, Resets 19:30 (in 4 h 2 min)) and 7-day limit (%, bar, Resets Thu 09:00);
    sections 12 px apart with a `border` line, titles 13 px `dim`, numbers 20 px semibold. The
    tokens are the last reply's; the window is the status line's when saved, else 1M for Claude 5
    models, [1m] or more than 200K used, else 200K; auto-compact starts 33K before the end (20K
    for the summary, a 13K buffer, as /context's Autocompact buffer). With the switch off the card
    says Turn on usage limits (opens Settings > Look where the layout has the
    switch; else it turns the chat's own on, and Turn off usage limits shows under the limits) and
    guesses no limits.
  - "Usage limits in chat" (the layout's `usage_limits` switch, off by default; where a layout
    has none, the chat's own in `data/terminal-chat/options.json`, set by the card's Turn on / Turn
    off usage limits; a layout's value is kept as the chat's own so another layout doesn't turn
    it off; relay.js): Claude Code hands the limits only to its status line command, so on puts
    the chat's relay in front of that command in Claude's settings.json (CLAUDE_CONFIG_DIR's,
    else ~/.claude's): `node ".../terminal-chat/providers/claude/usage-relay.cjs"
    "<data>/terminal-chat/usage" | <their command>` (`--quiet` alone
    when they had none; Python or PowerShell when there is no node). The relay passes the text on
    unchanged, so their status line prints as before, and keeps rate_limits and the window in
    `<session>.json`. Only statusLine changes; the file is backed up first; off writes the old
    value back as it was (the whole file byte for byte when nothing else changed since) and leaves
    a status line they changed since alone. Claude Code reloads its settings, so running sessions
    follow. The chat reads the session's file with the screen (2 s while Claude works, 20 s
    otherwise) and when the card opens.
    TRANSITION(0.2): a relay turned on while the chat was `threads-chat` still runs
    `mods/threads-chat/usage-relay.*` into `data/threads-chat/usage`; install.ps1 keeps those
    files (terminal-chat's) while Claude's settings name them, the chat reads both folders (the
    newer file) and that state, and turning the switch off and on moves the command over.
  - Chip cards (ChatGPT's): what a chip opens pops up right over it, lined up with it (left edges
    for the model and mode chips, right edges for context and 5h), 6 px above it, as wide as it
    needs (300 px; the mode menu 320): `popover`, 1 px 16% white (`look.js` `lineStrong`), radius
    12, 4 px padding, `shadow_lg`, the same fade and rise as drawers. It is gpui's `Popup`
    anchored to the chip (`bottom_left` / `bottom_right`): drawn above everything, moved inside
    the window when it would run out. A press outside or Esc closes it (a press on its own chip
    then doesn't open it again); ↑ ↓ and Enter pick in a menu. Only one is open at a time.
  - Drawers grow from the box's top edge, for what typing opens (22 px in, top corners 16,
    `popover`, 1 px `input`, 17 px behind the box; 220 ms fade (a mock-up's 150 ms times 1.5:
    Herdr's ease-out arrives sooner) and a sprung 6 px rise): the / menu (Commands, Skills, then those only
    mentioned in the description, with a compact match count on narrow panes. Each 32 px row shows name with the match in `accent`, argument hint
    in mono, what it does, its source, or Opens in terminal in `working`; ↑ ↓ choose and scroll
    the list to the choice, Tab completes, Enter runs, Esc closes; a / after a space or line break
    mid-sentence opens it with skills only, as Claude Code runs only those there, and Tab or a
    click puts the name in; a / inside a word, https:// or C:/, opens nothing), the @ menu (the folder's
    files, the same keys), and Claude's question (AskUserQuestion: its
    header, 1/2 with arrows, fold, skip; radios or boxes in `accent`, each with Alt+n; the box is
    the own-words field). Chip cards: the model card (270 px, 14 px inside; the mock-up's direction B): a
    centred button (radius 8, `hover`) with the effort in `accent` 600 over "Opus 5.5 ›", which
    turns the card to the model list (‹ Back, the models as 32 px rows, the current one ticked,
    "it also becomes the default for new sessions"; a pick is typed as /model and the card goes
    back, the effort kept or the nearest the model has, `menus.js` `effortAt`); then the effort
    slider, drawn by the chat (not Herdr's Slider): a 30 px pill track in `raised`, the `accent`
    fill up to a 24 px #ececef knob (`shadow_sm`), a 4 px dot per level the model has (from 12% to
    88%, `stepX`), each level's name (tiny) centred under its dot, the current one lit (opacity,
    faded). The fill's width and the knob's left spring natively (`look.js` thumb); a press on the
    track, a drag (window-wide moves), a click on a name or ← → (Enter closes) moves it; nothing is
    typed while it moves, /effort once when let go or 400 ms after the last arrow. The chip says
    "Opus 5.5 · Medium". The pages fade and slide 6 px between them. Limits: a hover's fill comes
    at once (Herdr animates no colour); during IME composition ← → move no caret on screen
    (Herdr's Textarea draws none in the composing text and a mod can't see composition; we don't
    take ← → then: they are ours only while the slider shows), asked of Herdr. The
    permission mode menu (Ask first, Accept edits, Plan, Auto, Full access, each with what it
    does, the current one ticked; a pick presses Shift+Tab and reads the screen after each press
    until it shows that mode; once round without it, it stops back where it was and says This
    session doesn't have that mode; Full access first asks "Skips every permission prompt.
    Switch?" in the menu).
- **Commands**: the / menu lists what Claude Code offers in that folder (one short `claude -p`,
  kept 6 hours in `data/terminal-chat`), with the skill folders looked at again (20 s at most) so a
  new skill shows at once. One that draws a screen in the terminal (/resume, /model with nothing
  after it…) switches the tab there 0.7 s after it is sent; one Claude Code doesn't know (a skill
  added after it started) says so.
- **Sending** (`send.js` `sendText`): only while Claude is free, or steered; refused while it asks
  (but an answer or a decline goes). A half-typed line in the terminal is set aside with Ctrl+S
  first (Claude Code puts it back after the send), but not a second one. Claude Code's grey
  suggestion in an empty prompt is typed over. A /clear or /resume that starts another session
  shows it, with a note.
- **Cost**: nothing until the chat shows: no reads, timers or watches, only the switch. While it
  shows (and the window does): a 500 ms tick; the log is read when its folder's watch says it
  changed (and every 3 s while Claude works or asks), only what was added, by a small helper (node,
  Python, else PowerShell: `read.cjs`, `read.py`, `read.ps1`) that returns whole lines with pasted
  images emptied; the newest 1 MiB first, 1 MiB more each time you scroll to the top. The screen is
  read every second during delivery, every 2 s while Claude works, 1.5 s while it asks, 20 s otherwise. Hidden or the window
  asleep, it stops. The list is virtual: each item is measured once at the column's width, 40 a
  frame, where nothing shows (each measured under an id of letters and digits only: gpui sends
  no size to one with `|` or `:`, and one without an id is matched by place). Large Markdown rows
  wait for the native text to lay out before caching their height. Path discovery works backwards
  from the newest messages in batches, with results kept for the current conversation.
- **Empty**: the agent's icon, its name (26 px) and "Ask Claude anything in <folder>" in the
  middle (Reading the conversation… while reading; This Claude's conversation log wasn't found when
  Claude Code saves none; Can't read the conversation… when reading failed).

### Strays

`threads/shared/strays.js` (no imports; `node tests/strays.test.mjs`) places every live terminal
without a pane, for every mod (model.js `placement`, `threads`, `strays`):

- In the tab of its nearest ancestor with a pane, as before. While it is, threads-sidebar writes
  that tab's id on it as the label `threads-strays.tab` (once per terminal and tab).
- Its chain broken: an ancestor that ended is on record (`terminals()` keeps it until `hc rm`)
  and counts at once; one with no record counts only once confirmed gone. threads-sidebar checks
  every 3.5 s (window awake): missing twice in a row, then not live in `hc ls --all`; not in the
  app's first 10 s, and only for this computer (`hc ls` doesn't list other machines'). The
  confirmed ones are shared `threads-strays.gone` ({ address: when }), forgotten once nothing
  points at them. A machine that isn't ready is left as it was.
- Then it goes to its home: its label's tab (or its nearest ancestor's) if that tab is still
  there, else the tab its Herdr `where` label names when exactly one tab has that name. In it,
  it hangs on the main agent's rail and says "parent ended" (above).
- With no home it is a stray, agent or not: a server, a command or a shell is listed too, on
  the same terms (it had a parent, that parent is certainly gone, no pane, no home). What never
  had a parent (`--no-parent`, started outside Herdr) is never one. Anything under a listed agent
  is counted as its "+n under it" instead of listed; an agent under a listed server is still
  listed itself, and counted under the server too (it ends with it).
  Terminals Herdr shows itself (`herdr.tab` label) and loops in the parents are left alone.

The list (`threads-strays`, a 520 px dialog like Recently removed; also "Threads: Without a tab" in
the palette): a 48 px title bar ("Without a tab", `terminal`, ×), then one 54 px row per
stray, newest loss first: a 30 px `raised` tile with its program icon (not an agent: `terminal`),
its name (13 px medium) and in `dim` (not an agent: first what it runs, its argv on one line,
cut at 40 characters with "…") its address, "its parent t1mc ended 4m ago" or "its tab was closed 2h ago", "+n under
it", then its folder (last: a long one would cut off the rest); its status (Working with the spinner, Needs you in `blocked`, Idle in `dim`; none for one that isn't an agent and reports nothing); a
28 px trash (`dim`, `blocked` on a 12% tint on hover). A click peeks at it (`jumpTo`, which shows
its home tab first when it has one); the trash ends it at once (`hc kill`, then `hc rm` once it
has finished; no question: the list holds only what nobody can reach any more). Meanwhile its
row stays where it is, at 45% opacity, not clickable, the spinner (14 px, `dim`) in its trash's
place, and no other row moves; once done it folds away (height and opacity to 0, 180 ms
ease-out, the list's height with it) and stays out even if a later read still has it. Failing,
it comes back as it was and a notification says why. It closes when the last one is gone. Go to marks a stray
"· without a tab".

## Bots

`herdr-claude-bot` also works alone, in any layout (parts `work`, `list`, `engine`, `new`); threads
only draws its list and gives the bot a panel tab (Bot, with Tasks and Memory inside). A bot is a real Claude Code terminal (`hc run
--keep`, named after its handle (`bot-<code>` for a bot made before handles) while no live terminal
has that name, else `<handle>.2`… like a chat's (a chat made main keeps its terminal, and the old main
may still run by that name: a name never says which is the main; a name just taken is held 15 s,
bots.js `termNameNow`, as Herdr lists a terminal a moment after it starts and starts none by a live
one's name), going on with its
own conversation by its session (`--resume <bot.json session>`, kept up to date as a /clear
changes it or Make main names another; `--name` with what it is called only while Claude has no title
for it, core.js `mainName`, never over the one Claude gave a chat made main; one Claude doesn't have, by that `--session-id`, never
the folder's latest, which may be a chat's; a bot whose session was never written down goes on
with the folder's latest, `--continue`; the first one, and a cleared one while it isn't running,
by a new `--session-id`),
and started with `--name` and its name, which the phone's Remote Control list and `/resume` show) working in its folder, with sub-agents in the
projects. It leans on what Claude Code does itself instead of doing it again.

- A bot is a Herdr space (id `herdr-claude-bot-<handle>`, on its machine; its folder the bot's,
  named after it), and each of its chats a tab there: any Claude in a tab of its space (a live
  `claude` terminal) is one of its conversations, and its main is its own conversation, the one
  `bot.json` names, wherever its tab is (core.js `mainTermOf`: the terminal holding that session,
  else the one its record is in, else its own terminal, named for it, while its session isn't
  written down and no other chat's record is in it; one moved to another space still counts). Herdr's own ways do the rest: + (or New
  chat in its menus: `<handle>.2`, `.3`…, a new tab at the end) starts one, dragging tabs only
  changes their order, a closed main stays first, dimmed, and closing the space stops the bot. Make
  main (an open chat's menu) writes that chat's session in `bot.json`, which the next start resumes,
  with `--name`; the main it was is one of its chats from then on. A bot from 0.1.5 or before, still in the shared Bots space, is moved as it runs
  (TRANSITION(0.2), bots.js `migrate`, the engine's copy only): the bot in view first, then each
  bot's terminals one at a time, main first (`terminal.park`, then `hc label` with its space and a
  new tab; Herdr shows it there), and the view follows to the tab that was shown. Another
  terminal in the Bots space is left there. One that can't be moved (a Herdr without
  `terminal.park`, a herdr-core without `hc label`: tested with Herdr 0.1.20 and herdr-core 0.1.23)
  stays as it was, with a warning to update, and isn't tried again until Herdr reloads the mod;
  syncing its chats waits only while one moves. Its SessionStart hook writes which session each terminal holds
  (`HC_TERMINAL_ID`, at every start, clear, compaction and resume) to `.claude/sessions.txt`; the mod
  keeps the chats in `.claude/chats.json` in the rows' order (core.js `syncChats`): a terminal is
  the chat whose session it holds, else the open one it was (a /clear: the main's moves `bot.json`
  with it), else a new one. Every terminal the mod starts is written down with its session at once
  (core.js `startedChat`, the main's too), and the bot's own terminal, before its session is written
  down, holds the bot's own. chats.json is read through `tidyChats`, whatever wrote it: one chat for
  each conversation (core.js `oneEach`, again after chatsSync looks up a session, `settleChats`): the
  one in a tab, else the open one, else the one closed last, the names going with it; the main's
  record is never dropped. The order: the main, the open ones in their tabs' order, then the closed
  ones, the last closed first. A chat's `name` is the person's, never replaced by Claude's `title`;
  `num` is its number from when it was first seen; one read in another shape (an older writer's, a
  number not written yet) is written back as it is kept.
  `tests/herdr-claude-bot.test.mjs` drives all of it with thousands of random sequences of what is
  done to a bot (a model of its tabs, terminals, session hook, another writer) and checks the rules
  after every step: among them that the main can always be started (Herdr starts no second
  terminal by a live one's name), that what a chat is called stays with it (Make main, Close, Resume,
  a restart) and is what its tab shows, Claude's title as it changes, and that no tab is named but
  by the person. Closed or
  stopped is told by what is there when it looks, not by watching it go (it may go while no
  window looks, or from another computer's): a chat whose tab is gone while its space is there,
  and whose terminal ended, was closed: a dim row (the last 5 Claude still keeps; one
  taken off the list is marked `gone` and kept a minute for its Undo); its space gone (closed, or
  its machine not shown), its chats stay as they were, and those open come back when it starts,
  after its main, in their order (`chatsBack`). A work item belongs to
  the conversation that made it (`.claude/work-made.txt`: its terminal and session, from the work
  command or the write hook; `chatOfMade`, by the session, the session its terminal holds now, then
  the terminal), else the one that started its sub-agents (their parent terminal, kept in
  `chats.json` `workers`, `ownWorkers`); not known: everyone's. The bot's state in the lists counts every
  conversation (needs you, working, sub-agents).

- Each machine Herdr is connected to has its own `~/.herdr-claude-bot`, and its bots run there. A
  mod runs where Herdr's window is, so another machine's bots are read, written and started
  through herdr-core (`readTextFile` and `exec` with `on`, `file.write`, `terminal.run` with `on`):
  its home and system are asked once (`cmd /c echo %USERPROFILE%`, else `$HOME`), one PowerShell
  or sh call lists its `bots/`, `work/` and `trash/` and brings every bot's `bot.json`, `CLAUDE.md`,
  `.claude/open-work.txt`, `.claude/open-work-owners.txt`, `.claude/chats.json`, `.claude/sessions.txt`, `.claude/work-made.txt` and `work/*.md` (and each removed one's `bot.json`), and it is read every
  30 s (nothing there can be watched). Its `open-work.txt` is written only when it differs;
  Recently removed, restoring and deleting there list what they need in one call each. Such a bot is `<machine>/<handle>`, its terminal `<machine>/t7`; only that
  machine's terminals count for it. A machine that can't be reached keeps its bots as last read.
  There, the Memory tab reads all the bot's memory folders in one program call (each file's name,
  time, content sum and first 40 lines) and again every 15 s. A folder not read yet shows "Reading…", one
  that couldn't be read "Couldn't read" in `blocked` and keeps what it had; neither is listed
  under "No memories yet". Files open
  in Files with `on`; "Open its folder" and the New bot dialog's "Other folder…" (this computer's
  pickers) are left out, and the 6-hourly archive is that machine's own Herdr's to do.
- Cron tab (Hermes bots only; a Claude bot gets no Cron segment): the cron jobs of the bot's Hermes
  profile — `~/.hermes/cron/jobs.json` for the default profile, `~/.hermes/profiles/<profile>/cron/jobs.json`
  for a named one, on the bot's machine — read through `readTextFile` (`on` on another machine) when
  the tab opens and every 10 s while it shows (the 2 s tick redraws). Never written: `hermes cron`
  owns the file. `parseCronJobs` (core.js) normalizes `jobs[]`: active first under "Active (n)" (13 px
  medium name, schedule_display, `until` next run in `accent` — "in 2h 10m", "due now" — "ran 5m ago"
  with fullTime in the tooltip, last_status at the right in `done`/`blocked`; deliver in the row's
  tooltip), paused under "Paused (n)" dim related (`enabled` false, state paused or paused_at). No
  file or no jobs: "No active cron jobs for this profile."; bad JSON: "Couldn't read this profile's
  cron jobs." A dim hint box at the bottom: ask the Hermes bot for a Hermes cron job (`hermes cron`,
  not the Linux crontab). No unread dot on this tab (seenNow's "cron" enters nothing).
- `~/.herdr-claude-bot/bots/<id>/`: `CLAUDE.md` (who it is, Projects, Limits: the person's and the
  bot's), `work/*.md`, and the mod's own `bot.json`, `.claude/rules/herdr-claude-bot.md` (how it
  works), `.claude/work` (the work command) and `.claude/settings.json`, rewritten at each start.
  Claude reads them all by itself.
- Its memory is Claude's auto memory for that folder (`~/.claude/projects/<folder>/memory/`); the
  person's habits are their own `~/.claude/CLAUDE.md`. A Claude sub-agent works in its project, so
  it reads and writes that project's memory itself. The rules list each project's `MEMORY.md`, for
  the bot to read before it hands out work there; the bot never writes a project's memory.
- Claude only: a Codex sub-agent can be started and checked, but its report is never written into
  any memory, and the Memory tab shows only Claude's memory. Codex keeps its own.
- `--system-prompt-snapshot off`, so a resumed conversation gets the new files too. `settings.json`
  lets it read its projects and their memory and run its work command and the hc and read-only
  git commands it works with; what it asks before is Claude Code's own call (no ask list or rule from the mod). Hooks:
  `SessionStart` writes down the session the terminal holds (any source; prints nothing), and
  (startup, compact, clear; a resumed conversation has it already) prints its open
  work items (file, title, status; working, needs_you, waiting), which the mod keeps in
  `.claude/open-work.txt` whenever it reads `work/` (sh: Git Bash on Windows): a line whose item
  another conversation's sub-agents work on (`open-work-owners.txt` beside it holds each item's
  terminal and session, which `awk` compares; the list itself stays text for people, so a hook from
  before chats, which `cat`s it, prints it right) ends " — another chat's"; `PostToolUse` (Write, Edit) writes down which conversation made a work
  item written by hand (the work command's `_wrote`; the first to write one keeps it); `PreCompact` asks the summary to keep each open item's id, title, status and sub-agents.
  The person's own "always allow" goes to `settings.local.json`, which the mod leaves alone.
- The mod reads `bots/` again when its folder watch sees a change that matters there (not
  pictures, not a bot's `.claude/` but its `sessions.txt` and `work-made.txt`, not what is in `work/`'s own folders), else every 5 minutes
  (another machine's every 30 s, that machine alone: nothing there can be watched). On Windows a
  watch gives each path with `\\?\` before it, taken off before it is judged (core.js `slashes`);
  the other copies redraw (`herdr-claude-bot.rev`) only when what it read changed. The list other
  mods show (`herdr-claude-bot.bots`) is written at every tick and each time a part draws, whatever a
  read does, but not by a copy behind another's change (`herdr-claude-bot.stale` newer than its last
  read, for 15 s at most: core.js `tickPlan`): its list is older than what that copy wrote. A read belongs to the copy that started it: a call awaited by a copy that closed (an
  install saves file after file, and each save reloads the layout's copies) never ends, so such a
  read is dropped once that copy stops ticking for 5 s (a minute at most), and the folder watch
  moves the same way. Each machine's bots are shown as soon as that machine is read: one slow or
  never answering holds back neither this computer's nor the panel. What is marked under way (a
  machine's home being asked, a bot being started, a chat sync, a link check: core.js `inFlight`)
  counts as over after its time, so a call that never ends doesn't stop the next for good. The
  first read comes before the 6-hourly archive; until it ends the Bot tab is blank for 3 s (not
  "No bots yet"), then says "Reading your bots…", and after 20 s "Your bots are taking long to
  read." with Try again (reads again whatever read is under way). Showing or clearing a bot reads
  the folder first. Only `work/`'s
  own `.md` files are work items. Every 6 hours, an accepted done or a canceled item nobody changed for 30
  days moves to `work/archive/` (never read, never deleted), so Finished holds the recent ones;
  the item with the highest number stays, so the bot's numbering goes on from it.
- A request to show a bot (`herdr-claude-bot.open`, `{ id, at }`, good for 5 s) is taken by the
  engine part when the layout shows one (the panel's copy is put away while the bot's tab isn't
  shown, and a copy put away drops its pending work), else by any copy; asked as a copy draws and
  every 2 s (a shared value redraws every mod: taken at once). A running bot's tab is shown at once,
  with no read first; one that isn't running is started from its own bot.json and CLAUDE.md read
  then, and the read of every bot comes after (run together, its program call slowed the start's
  own calls: 3.9 s from the click to its tab before, 1.4 s after). A chat asked for
  (`herdr-claude-bot.chat`, a new one or a closed one back) goes the same way (3.7 s to 1.0 s). Showing a bot writes the list other mods read at once, so a panel finds its tab.
- The bot writes work items with its work command (`work.js`, sh and awk, put in each bot's
  `.claude/work`): `new "<title>" --project <folder> [--worker <name>] [--task <text>]` takes the
  next number under a lock (`.claude/work.lock`, so two conversations never take one), `set <id>
  [status] [--for] [--ask] [--result] [--worker]` takes only the five statuses, needs_you only with
  its Question, waiting with what for, done with a Result (and any new status takes the item's
  `accepted` out), and `list` prints the open ones and the done ones waiting for a check. A text
  given as `-` comes from stdin, read only then (a Bash call with a heredoc in it leaves its other
  commands an open stdin). Each change is a line in `.claude/work-log.tsv` (time, terminal,
  session, file, what), and the item's maker goes to `work-made.txt`. The files stay as they were:
  one a bot edits by hand, or a bot from before the command writes, reads the same.
- The mod only reads work items and checks them against what runs, what
  runs first (core.js `stateOf`): a sub-agent of the item asking for an approval is Needs you, one
  working is Working, whatever the file says (a bot may not have changed it yet); else the file's
  word: Needs you, Ready to check (done, until the person accepts it), Done (accepted), No result
  (done without one), Waiting, Stalled (nothing runs, and the bot has been still for a minute: the
  files may be read later than what runs is known, every 30 s on another machine, so an item read
  before the bot's last write would look stalled). Canceled stays. A bot hands one sub-agent the next work in the same project, so a sub-agent counts only
  for the item changed last that names it (`owners`). Herdr's "done" (a turn that ended unseen) is
  "Replied", like idle (both an `ansi2` dot and word: free
  for more): it says nothing of the work. A sub-agent no item names is Untracked. An
  answer is typed into the bot with `hc send`. Each work file's time comes with the read (here one
  program call for every bot, there in the same call as the files). Here on Windows that call is
  Git Bash's sh with GNU `stat` (about 0.3 s; core.js `timesCall`), found once by running it where
  Git puts it or beside `where git` (a mod's `fs.exists` never answers for a path outside its
  folders); PowerShell (2.5 s and more to start, at every read) only without Git Bash.
- A bot's look is in its `bot.json`: `avatar` (a number, `01` to `16`: `avatars/<n>.png`, so new art can
  replace the files and keep everyone's pick) and `color`. Without them, or with a number the set no
  longer has, it gets one picked from its id, the same every time.
- Its folder is its handle, picked in the New bot dialog, never its name: Claude keeps a bot's
  memory and conversations by its folder's path, so the handle never changes. `bot.json` has the
  name (any language, changeable) and `handle`. A bot made before handles keeps its 6-character
  code as its folder and `bot-<code>` as its terminal (core.js `termNameOf`); nothing is moved.
- **Edit** (600 px; the menu's Edit…, or a click on the face and name in the Bot tab's header): on the
  left a 200 px preview on `surface` (its 96 px face, its name, and its row as the sidebar shows it);
  on the right Name, then the picker (44 px tiles, then the tile colours). Nothing changes until Save;
  Escape or Cancel leaves it as it was. The footer shows its folder (a click opens it). Renaming also
  renames its tab.
- The Bot tab's header (56 px): its 30 px face (face and name share one 9 px-cornered hover area with room around them) with the sidebar's status dot (9 px, a 2 px `canvas` edge; none while it starts or isn't running), its name, and under it its state in
  the sidebar's colours ("Needs you" in `blocked`, "Working" and "Working · 2 sub-agents" in `working`,
  else `dim`: "Idle", "Not running"; on Memory also
  "· 2 new, 3 edited", what was news when the person came to it: core.js `newsText`). Then Tasks and Memory — and Cron on a Hermes bot — (the only Start is in Tasks), and "…": New chat
  (`message-square-plus`; asked of the engine through shared "herdr-claude-bot.chat"), Open CLAUDE.md,
  Open its folder (a popup 101 px tall, 70 on another machine, where there is no folder to open).
- Its sub-agents are started without `--outlive-parent`: they end with the bot (Remove names
  them first). One the person starts to outlive it, and that loses its tab, is a stray.
- Tasks are its work items, under 12 px `dim` labels like Memory's. Work items and memories are
  drawn by the same code: a row (12/11 px padding, radius 10; `row`) that opens in place into a
  `raised` card (no divider, its parts 10 px apart under section names, 10.5 px semibold capitals
  in `dim`; `section`), its first line (work items) a 16 px column at the left, the title (13 px medium) and a
  second line, then the @ (`rowTop`). A chat's work item (not the bot's own conversation's) has
  that chat's name after its title: 18 px, 6 px in, 5 px corners, 11 px `ansi5` on `ansi5` at 15%
  (`chatTag`). Two item files with one number put a warning over Tasks (`ansi3` at 12%, its text
  `ansi3`, `circle-alert`): "Work 45 has two files: a.md, b.md. Ask the bot to renumber one."
  Long text shows 12 lines, then "Read the rest ↗" (`bodyText`), a file link like a memory's
  name (`fileLink`: 11 px mono `dim`, `muted` and underlined under the pointer). Empty lists show
  a 20 px icon and a line, centred (`empty`).
  - The column (work items only; memories have none, so their title, text and file name share one
    start): the 12 px spinner while working, else an 8 px dot in the state's colour (`blocked`
    for needs you, stalled and no result; `done`; `dim` canceled), a ring of `muted` while
    waiting. A work item's second line: the state's word in its colour, then " · project · Work 3
    · 5m ago · what is going on" in `dim` (when it last changed: its file, or a sub-agent of it
    changing state; waiting or stalled over 30 minutes: "no change for 2h"; done and canceled: no
    what; canceled titles in `muted`).
  - Unread dots: Tasks or Memory gets a 6 px `done` dot beside its label when it has news the
    person hasn't seen: on Tasks a new item or an item in another state (a changed Result alone
    isn't), on Memory a memory new or edited (the bot's and its projects', brought up to date every
    30 s while the panel shows the bot, memory.js `refresh`; core.js `memNews`): what was seen is
    each file's content sum, so a file only written again or touched isn't news. Seen means
    seeable: the panel open on this bot's tab and Herdr in front (`seeingNow`); then what changes
    is seen as it changes, and leaving counts it seen up to then. Coming to a tab gives the rows
    that were news a 6 px `done` dot after the title (on Memory before it); they stay until the
    person leaves the tab, closes the panel or Herdr goes behind (core.js `seenNow`, `newRows`).
    What was seen is kept per bot in memory.json (`dots`), so a reload or restart keeps it; a bot
    met for the first time has all it holds seen (one kept from before edits counted, the newest
    time seen, counts what is newer as new).
  - Needs you: red-edged cards (`surface`, 11 px inside so the 1 px edge keeps the column and the
    @ in the rows' places). They only remind: the answer goes in the bot's conversation, beside
    the panel, so they have no answer buttons. Two kinds: "Your decision · project · Work 3 · 5m
    ago", then, 24 px in, what the bot waits for (its Question, else its Result's last paragraph,
    or a one-paragraph log's last line: core.js `askText`). "Your approval": a sub-agent of the
    item is blocked: "<agent> is waiting for you to approve:" and, on the next line, what its
    screen asks (a Claude Code prompt's title and the line under it, "Bash command: <what it
    does>", read once when it turned blocked: core.js `approvalOf`, bots.js `asked`), else "<agent>
    is waiting for you to approve an action.". No buttons: a click does what a row's does (below),
    the card turning `raised` when open, `hover` under the pointer. A decision the person
    answered in the bot's conversation after the bot asked (the end of its three newest Claude
    conversations, its own and its chats', read again when the bot's terminal changes state, bots.js `heard`: typed text
    only, not sub-agents' notes) greys out as "Answered in chat · waiting for the bot" and goes
    below the others until the bot updates the item.
  - A work item's text (a card's, a Result, Waiting for) shows what it points to as links
    (links.js): addresses at once; a path once seen there, absolute or under the bot's folder or
    the item's project (files open as memories' do, folders in the system's file manager);
    commit hashes once git says the project has them on a remote branch, and "PR #12", when the
    project's origin is on GitHub or GitLab (their web pages). Each check is one program call (on
    the bot's machine for another machine's), done again a minute later at most; until it answers,
    and when it can't, the text stays plain. The text is drawn by TextView with links "hcb:<n>".
  - In progress: the rows (Stalled adds Ask the bot to look while closed), then the bot's own
    sub-agents no item names, open or finished (one kept for later work stays its item's): their
    state's mark and word, then "Running, but in no work item"; a click shows it. Finished N folds
    the accepted done and canceled.
  - To check (between Needs you and In progress): what the bot set done, for the person to accept.
    Rows like the others, "Ready to check" in `ansi2` (green) with a 12 px `circle-check` for its
    mark instead of a dot; a click opens the Result and its
    sub-agents. A ✓ beside the @, drawn like it (`ansi2` under the pointer, tooltip "Looks good:
    to Finished"), writes `accepted: <local time>` in the item's header (bots.js `accept`, core.js
    `setAccepted`) and the row goes to Finished; a bar at the panel's bottom says "<title> →
    Finished" with Undo, which takes the line out, for 6 s. Both show at once, before the file is
    read or written (another machine's write takes seconds); a write that fails puts the row back
    and says so. Writes to one file go one at a time (an Undo waits for its ✓), and what they wrote
    stands in for the file in any read begun before they ended (core.js `overlayMarks`); a read
    begun after that still differs means the file changed since, and the file wins. The bot isn't told. More on it later
    (the @, then the bot's `work set <id> working`) brings it back to In progress. The lists say
    "2 to check" in `ansi2` under the bot, after an 11 px `circle-check` in the sidebar, when
    nothing needs the person (core.js `botNote`), and
    "Starting…" in `dim` while it is being started (another machine's start is many slow calls;
    the ones that don't wait on each other go at once). A
    done item from before To check counts as accepted: older than `.claude/accepted-before`, which
    the mod writes once when it first reads the bot (TRANSITION(0.2)).
  - Every card and row does something on a click (core.js `clickOf`, the same for both): working,
    or a sub-agent's approval, with one of the item's own agents running shows that agent (tooltip
    "Look at <name>"), as it is what the card is about; any other opens it in place, and a second
    click closes it: Why (stalled: "No agent is working on this,
    and the bot hasn't said what it waits for."; no result: "The bot marked it done without
    writing what was done or how it was checked.") with its button under it (Ask the bot to look
    / Ask the bot for the result, which tell the bot so), Waiting for, the Result (a card's without
    what the card shows above it, so the question isn't said twice), or with none of these a `muted` line on where it
    stands ("No result yet · changed 5m ago · no sub-agent on it"), then
    Sub-agents: 24 px pills, radius 12, `hover` behind, no border (a 6 px dot of its state, "name
    · Working"; Idle and Replied `ansi2`; an ended one a 6 px ring and its words in `dim`, "+2" for the agents under it; a click shows it: its pane, else threads' peek
    through shared "threads.peek.soon", else Herdr's; ended: a note).
  - The bot not running: with nothing else to show, a power icon, "The bot isn’t running." and a
    solid "Start the bot" in the middle; with work, a banner over it (like the approval one, a
    `border` edge) with the same button.
  - Every kind of row and card (Needs you cards, work items, those sub-agents, memories) has an @
    at its right, always there, in a 24 px column: a 24 px square, radius 7, the 14 px at-sign
    icon, tooltip "Mention in chat", 3 px above the row's top so it centres on the title's first
    line. Grey (`selected` behind, `muted`) until the pointer is on its row, then `accent` on
    `accent` at 12% (20% under the pointer on it, 30% pressed). A click puts `[Work 3] ` (a work
    item), `[<name>] ` (a sub-agent) or `@<file> ` (a memory) in the bot's input; nothing opens or
    closes the row. Memory: "Just learned" (the newest 5 memories of the bot and its projects, each with where it is
  from), then the bot's row (its 22 px face) and one row per project (the
  sidebar's badge), newest first: "168 memories · 19h ago",
  and a badge for the news there ("2 new, 1 edited", "1 new"). A memory line shows up to two
  lines of its text (cut with … past that), with the dot before it while it is news. Under it,
  `dim` and "·" between: "new" or "edited" while it is news, when it last changed (core.js `ago`,
  as Tasks': "just now", "5m ago", "2h ago", "3d ago" within 7 days, then "12/1", "2025/12/1" in
  another year; the full "2026-12-08 14:32" under the pointer; its file's name when it has no
  time), where it is kept (Just learned) and, open, its type. Its time is the newer of its file's
  and its header's `modified`, and redraws with the panel. Projects with none share one line. A row
  opens its list (the last changed first, with a search, `MEMORY.md` at the top). A click opens a memory in
  place as a card like a work item's (one at a time): its text without the file's header, `**` and
  `[[ ]]` dropped, up to 12 lines (then Read the rest ↗),
  and under it the file's name, a link (" ↗" under the pointer) that opens it. A description in
  quotes comes with its escapes undone (`\"` shows as `"`). A second click on the row closes it. The @ puts `@<file> ` in the bot's input without Enter (clipboard and
  `terminal.paste`, the clipboard put back), at once while Claude runs (working too: it queues
  typing); it waits, with a notice, only while the bot asks for approval or until a bot that isn't
  running has started. You say what to do with it. The bot keeps what is only about one project in that project's memory (its
  settings let it write its projects' memory folders), its own way of working in its own.
- The Memory tab reads nothing while the panel is closed. Each file's description, time, file time
  and content sum stay in `~/.config/herdr-app/data/herdr-claude-bot/memory.json`. Reading a
  bot's folders (the tab opening, the 30 s refresh) asks their files' times in one `stat` call
  (Git Bash's on Windows, else PowerShell) and reads a file again only when it is new or its time is not the one read (core.js
  `toRead`): an edit made while nothing watched it gets its new title too. While the tab shows, a
  folder watch rereads the files that changed (a memory folder Claude hasn't made yet: the folder
  above it is watched until it appears). Another machine's: one call brings every file's time,
  content sum (MD5 in PowerShell, `cksum` in sh) and first 40 lines.
- No schedules and nothing that runs by itself but a sub-agent's note when it ends. Codex is a
  sub-agent only: its Windows sandbox can't run `hc`.

## Built from

- `layouts/threads.json`: root `row` (`titlebar: "none"`, theme `{dark: threads, light: paper}`,
  no `ui_font` (Herdr's Geist, or the person's), `terminal_padding: [10, 14]`, `background: canvas`, 1 px `border` divider).
  - `sidebar` column 292 px: `sidebar-brand` (`threads-sidebar` `{part: "brand"}`, 52 px,
    `window_drag`) and `threads` (`threads-sidebar`).
  - `work` column: `header` (`threads-header`, 52 px, `window_drag`) and `work-body` row with
    the `view` stack of `main` (`tab: "active"`, padding [6, 8], pane frame radius 8, gap 8,
    `veil: 0.3`, header `threads-pane` 30 px, `lone: false`; floating `details` =
    `threads-details` on the right edge, align start) and `chat` (`terminal-chat`, props `follow`, padding [6, 8]),
    and `panel` (hidden column: `panel-tabs` = `threads-panel` 44 px, stack
    `panel-body` of `agents` = `threads-agents`, `mentions` = `threads-mentions`,
    `files` = `threads-files`, `changes` = `threads-changes`, and the run-time `watch` column).
    Root `link_handlers: ["threads-files"]`.
- `themes/threads.json`: the dark theme and its panel colors.
- `keys.json` (`layout:threads`): Ctrl+Shift+T New tab, Ctrl+Shift+G Go to, Ctrl+Shift+M
  Mentions (`threads-header.mentions`), Ctrl+Shift+D details card, Ctrl+Shift+J side panel, Ctrl+Shift+Up/Down tabs,
  Ctrl+Shift+[ / ] panel tabs, F11 expand Files (`threads-header.expand`), Ctrl+Shift+K chat or
  terminals (`threads-header.chat`).
- Mods: `threads-sidebar` (list, rail, brand; owns the icons in `icons/`, lucide, ISC),
  `threads-header`, `threads-details`, `threads-panel` (strip and watch bar: a live watched
  sub-agent whose terminal reports `done` gets a `circle-check` Done chip, like the peek bar),
  `threads-agents`, `threads-new`, `threads-menu`, `threads-pane` (clone of `pane`),
  `threads-changes` (clone of `changes`), `threads-mentions`, `threads-files` (tree, preview,
  menu and dialogs, `link.js`; `lib/` from huntaway-files), `threads-goto`. `threads-new` has
  `folders.js` (folder search, from huntaway-newspace). `terminal-chat` (chat mode, also a mod
  on its own; no `shared/` files; its rules are tested by `node tests/chat.test.mjs`). `shared/model.js` is the thread model, `shared/actions.js` what
  the mods do to the window (watch, jump, open a file, put text in a prompt), `shared/refs.js`
  finds references in text; `install.ps1` copies them into every mod (mods can't import across
  folders).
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
- Re-running `install.ps1` replaces the installed layout file (and the panel's watch tab). It
  writes only the files that differ, each through a temporary file in `data/threads-install` and a
  rename, and each mod's `main.js` last: Herdr reloads a mod at each save and may read a file half
  written (that mod then stays broken until one of its files changes again).
- The theme is a file of its own: copy `themes/threads.json` into the home's `themes/` along with
  the layout and mods: the layout names it (`"theme": { "dark": "threads" }`).
- Herdr's own link detection skips backslash paths and bare file names, so on Windows many paths
  an agent prints aren't Ctrl+clickable: Mentions finds them.
- Herdr's `fs` has no `stat`: check a file by listing its folder.
- A mod inside a hidden layout node isn't loaded: its `<mod>.<command>` doesn't exist then. Put
  keys that open hidden parts on an always-shown mod.
- Claude transcripts are not a public format: any surprise falls back to the screen.
- The editor scrolls only as far as the cursor needs; the excerpt is what keeps the line in view.
- Nothing here needs a huntaway mod installed. The one tie left is on purpose: space badge
  colors read huntaway's `space.colors` when set, so a space keeps its color in both layouts.
- A space's `folder` is only where new terminals start and can be stale: where a tab works
  comes from its main agent's folder first.

## Done when

- `herdr-app check` passes on every `threads-*` mod and `herdr-app status` shows no errors after
  `herdr-app do layout.switch --name threads`.
- A blocked agent's tab shows `Approval` at the top of the list; a working one moves under
  Working with a duration; a pinned agent's tab sits under Pinned; a settled tab under Settled.
- Sub-agents started with `hc run --parent` show as a tree in Agents, with their last line; the
  eye button shows the live terminal in a panel tab, and the bar's × closes it.
- A sub-agent started with `--outlive-parent` whose parent is killed stays on its tab's main agent
  with "parent ended"; with its tab closed too, the sidebar shows "1 without a tab", whose list
  peeks at it and ends it from the trash.
- The New tab dialog lists the installed agents and starts a tab running the one picked.
- An agent printing `src\db\schema.sql:10`, `review-orders` (a sub-agent's name), a GitHub URL and
  `PR #131` gives four Mentions rows; clicking the file opens it in Files with line 10 lit.
- Ctrl+Shift+G lists tabs, agents and those files; Enter on one goes there.
