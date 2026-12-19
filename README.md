# Herdr Threads

![Windows](https://img.shields.io/badge/Windows-supported-0078D4?style=flat-square&logo=windows&logoColor=white) ![Herdr App](https://img.shields.io/badge/Herdr%20App-0.1.15-6E56CF?style=flat-square) ![License](https://img.shields.io/badge/license-Apache%202.0-D22128?style=flat-square) ![Inspired by T3 Code](https://img.shields.io/badge/inspired%20by-T3%20Code-EC4899?style=flat-square)

A layout for [Herdr App](https://herdr.dev) in the style of [T3 Code](https://github.com/pingdotgg/t3code).
Every Herdr tab is a card in one list, the way T3 Code lists its threads, and every agent stays a
real terminal you can type into, start with any flags and share with the agent. On screen it uses
Herdr's words: spaces, tabs, agents and sub-agents.

| | What it is |
| --- | --- |
| [**threads**](threads) | The layout: a thread list on the left, a header with the tab's state and sub-agents, a side panel for sub-agents, Files and Mentions, and a New tab dialog. Includes all its mods. |
| [**Timeline - Terminal Chat**](timeline-terminal-chat) | A terminal-style conversation with folding turns, search and inline file links. Works with local and SSH Claude Code tabs. |
| [**Agent Chat**](terminal-chat) | A centred chat with expandable work cards, attachment previews and a compact composer for local Claude Code tabs. Keeps the existing `terminal-chat` ID. |
| [**herdr-claude-bot**](herdr-claude-bot) | The layout's bots, as a mod for any layout: long-running Claude Code or Hermes agents that hand work to sub-agents in your projects, check it and remember, with their Tasks and Memory. |
| [**threads-files**](threads-files) | The layout's Files, as a mod for any layout: the tab's folder as a tree and the file you pick beside it. Ctrl+click a path an agent printed and it opens at its line. |
| [**threads-new**](threads-new) | The layout's New tab and New space dialogs, as a mod for any layout: a Terminal or any agent (several at once), Code Mode or a worktree. |

Made for Windows. macOS and Linux should mostly work but are untested.

The bottom of the work column has a 24 px status row with the `automations` mod's status item (third
party, [dougcunha/herdr-mods](https://github.com/dougcunha/herdr-mods/tree/main/automations-app)); it
is the runner for scheduled automations, so install that mod too (the layout does not vendor it).

This fork adds Herdr's shipped **Agents** list (every agent, every machine, grouped by space) below
the thread list in the sidebar (`other-agents` block in `threads/layouts/threads.json`). Its
**Sort agents** menu has "Hide bots" and "Hide agents on viewed machine" (the machine picked in the
footer's machine switch), both on by default (the sidebar lists bots and this computer's tabs above),
in the fork's `other-agents` mod
(`threads/mods/other-agents`, a copy of Herdr's shipped `agents` mod); each row shows the terminal
address (`t7`, `micro-m4/t10`) and a click copies it, to point another agent at it (threads-pane's
header already had the same; the agent runs `hc read`/`hc send`/`hc wait` on that address — `hc --help`).

## threads

![Herdr Threads](threads/preview.png)

- **Tab list.** Each tab is a card: the agent's icon, its title (the agent's own task title) and
  its state (`Approval`, `Done`, `Working 4m`, or how long ago). Grouped by space by default (one line
  per tab, as Herdr works by space), or list tabs on their own (two lines: space and branch
  under the title). Pinned, Working and Settled sections, search, a folded rail. Drag spaces
  and tabs to reorder them; they slide into place. With more than one machine, the list shows
  one at a time: a switch at the bottom changes it in one click, it follows the tab you look
  at, and it shows when another machine has an agent waiting for approval.
- **Bots.** Long-running Claude Code or Hermes agents that use their harness's own memory: tell one what you want,
  it hands the work to Claude or Codex sub-agents in your projects, checks it, and lists in its Bot tab what
  needs you. Its Memory tab shows what Claude just learned about the bot and each project: click one to read it,
  or hand it to the bot to change, remove or move. On a Hermes bot, the Cron tab lists its profile's
  Hermes cron jobs (name, schedule, next and last run — `hermes cron`, not the Linux crontab) and
  says to ask the bot to add one. Each bot
  has a handle you pick, which names its folder in `~/.herdr-claude-bot` on its machine (`herdr-claude-bot`, for any layout).
  In the New bot dialog you pick its Agent (Claude Code or Hermes), the Machine it runs on, and a Hermes
  bot's profile (its persona: `hermes -p <profile>`, default when left as is; its memory is that profile's).
  Connected to another machine, you see and run that machine's bots there as you do here. A removed
  bot waits under Recently removed, below the bots, to be brought back or deleted for good (to the
  Recycle Bin).
- **Header.** The space and its tabs as Herdr's tab bar (switch, rename, drag to reorder, close,
  +), the shown tab's state and the panel toggles.
- **Conversation view** (`Ctrl+Shift+K`). Choose **Timeline** (default) or **Agent Chat** in
  **Settings > Look**. The header button and shortcut alternate between that view and the
  running terminal. Switching views keeps the same agent. A tab left in Terminal stays there.
  After `/resume`, both views follow the session open in the terminal, including a background
  session. If they cannot identify it or see its prompt, queued messages wait. Check the
  terminal before retrying. Unsupported agents stay in Terminal with the switch hidden.
  Both views can run as standalone mods.
- **Timeline** groups your prompt, the work and Claude's replies into a single foldable turn.
  Click the left rail to fold, press `Ctrl+F` in the view to find text and use the gear to
  adjust reading preferences. Use it for local Claude Code and remote Herdr spaces over SSH.
  Expand a tool to preview 80 lines. Show more reveals the retained output. Select a passage
  to copy or quote just that part. Hover over a draft thumbnail to check it before sending.
  In an SSH space, pasting a local picture path leaves it as text until you choose **Attach**.
  Click the context percentage for an estimate of the tokens left before auto-compact.
- **Agent Chat** keeps its centred layout for local Claude Code. You can expand the
  tool calls between messages. Each card shows ✓ or ✗, elapsed time, and any diffs,
  highlighted shell commands or output. Click an output to expand past 12 lines or click again to
  collapse it. The card distinguishes hidden lines from lines it could not keep. Code blocks have
  a Copy button. Local commands have their own cards, and messages from other agents start folded. Type in the box
  below: `/` lists Claude Code's commands and skills, `@` the folder's files, the paperclip attaches files
  or pictures. Click a thumbnail to check a picture before sending or use × to remove it.
  The chips show and pick the model and effort (one menu) and the permission mode (a menu),
  and how full the context is. Click for an estimate of the tokens left before auto-compact.
  The estimate uses available session and settings data. Launch flags and managed settings may differ.
  Turn on **Usage limits in Agent Chat** in Settings > Look to see the 5-hour and 7-day limits.
  In **Settings > Look > Agent Chat appearance**, **Default** gives messages their own 14 px type.
  **Follow terminal** matches the terminal font, size and weight. Both keep the reading column centred.
  Mermaid diagrams in a reply are drawn as pictures (a click shows one large, Show source its
  text). Drawing them needs Node.js. When launched from the Mac Dock, Chat can also find Node
  through your login shell. Math shows as its TeX source. Your own messages show as you typed them.
  Paste a screenshot on Windows or macOS, or drag in a picture. It appears at the cursor.
  Click to enlarge it (Ctrl+wheel or − + zoom, drag to move). Each agent keeps its own
  unsent text when you switch between them; Esc right after sending takes the message back into the box, as in
  the terminal. Messages sent while Claude works wait in a queue you can
  edit, steer in now or remove. Permission questions, Claude's multiple-choice questions and plans
  to approve show as buttons. For a multiple-choice question, select options and press Send or Enter.
  For a permission request, typing a reply declines with your own words. Commands that draw
  in the terminal (`/resume`) switch to it. Claude keeps running in its terminal the whole time, so
  switching back and forth costs nothing, and each tab remembers which it shows. It reads Claude
  Code's session log (with `node`, Python or PowerShell) and screen only while the chat shows.
- **Details card.** Machine, folder, branch ↑↓, changed lines, the pull request, sub-agents and
  time, with Open in VS Code and × at the top right.
- **Sub-agents side panel.** The tab's agents as a tree: each sub-agent a two-line card on a
  rail under the agent that started it, with its last line and buttons; what a sub-agent
  starts in turn, one line each (the main agent's folds). Watch any
  sub-agent's live terminal in a panel tab, type into it, open it as a pane, peek, or stop it.
- **Peek.** Click a sub-agent and its terminal opens over the window, ready to type into. Its bar
  moves it into the side panel or closes it.
- **Nothing lost in the background.** A sub-agent whose parent ended stays in its tab, marked
  "parent ended". One whose tab is gone too shows up at the bottom of the sidebar ("1 without a
  tab"), and so does a server, command or shell left that way: look at it or end it from there.
- **New tab / New sub-agent** (`Ctrl+Shift+T`). A plain Terminal, or an agent (Shift+click
  several: one tab each) with flags, Claude's Code Mode, or a new worktree. You tell the agent
  what to do in its own input once it opens.
  **New space** always makes a new space, on the machine you choose, even in a folder another
  space already uses. New sub-agent starts one under the tab's main agent
  (`hc run --parent`). Every field is optional.
- **Clickable agent output.** Ctrl+click a file path in a terminal and it opens beside the
  terminals at its line. The **Mentions** tab lists everything the tab's agents printed that
  points somewhere (files with their line, even `src\db\schema.sql:10`, sub-agents by name or
  address, links, PRs and issues).
- **Files beside the terminals.** The tab's folder as a tree (search, Git marks, live refresh) and
  a preview next to it: code with syntax colors at its line, Markdown rendered, images with zoom.
  Edit and save in place. `F11` lets Files take the whole work area while the terminals keep running.
- **Go to** (`Ctrl+Shift+G`): one box for every tab, agent, terminal and mentioned file.
- **Updates.** The version sits at the bottom of the sidebar. When a new release is out it
  turns into "Update to x": its notes, and a message to paste to your agent, which installs it.
  Check by hand from the same button or the palette ("Threads: Check for updates").
- **Claude stays fullscreen.** Claude Code started from this layout keeps its fullscreen screen even
  when a tab is closed right after it starts (see [Good to know](#good-to-know)).

## Install

The easiest way: ask the agent in your Herdr terminal, for example
"Add this layout: https://github.com/Hon-Lu/herdr-threads/tree/main/threads".

To do it by hand on Windows, clone the repository and run its installer:

```powershell
git clone https://github.com/Hon-Lu/herdr-threads "$HOME\herdr-threads"
& "$HOME\herdr-threads\install.ps1"
herdr-app do layout.switch --name threads
```

`install.ps1` copies the mods, the layout and the `threads` theme into `~/.config/herdr-app`, and
adds the `layout:threads` keys to your `keys.json` (only the ones missing, leaving your own
bindings alone). It needs nothing else installed.

Copying by hand works too: `threads/mods/*` into `mods/`, `threads/layouts/*` into `layouts/`,
`threads/themes/*` into `themes/`, and the lines of `threads/keys.json` into your `keys.json`.

`Ctrl+Shift+L` switches back to your other layouts. To update, ask your agent with the message
the update dialog gives you, or `git pull` and install again. Each release is tagged (`v0.1.0`)
and listed under [Releases](https://github.com/Hon-Lu/herdr-threads/releases).

### Usage limits and upgrades

Each view has a separate usage switch in **Settings > Look**. Both start off on a fresh install.
Enabling either uses a single local relay in Claude Code’s `statusLine` setting. It saves session
usage and passes the input on to your existing command. The other view can stay off.
**Turn both switches off before removing either mod** so Claude Code can run your original
command without the relay. Remote Timeline reads existing reports on the agent host over SSH.
It never installs a relay on that host.

Existing Agent Chat installs keep the `terminal-chat` folder, appearance and usage switch.
The installer archives an older `agent-console` preview under `data/threads-install`.
It leaves previous pictures and data in place. Pending preview messages are never replayed.

## Timeline - Terminal Chat

![Timeline - Terminal Chat](timeline-terminal-chat/preview.png)

Follow a running Claude Code session one turn at a time, locally or in a Herdr SSH space.
Threads uses Timeline by default. Press `Ctrl+Shift+K` to switch between Timeline and the
terminal without starting another session.

- **Find a turn.** Click the numbered rail to fold a prompt and its replies. Press `Ctrl+F` to
  search the conversation, including folded turns. Press `Esc` to return to where you were.
- **Inspect the work.** Open a file from a reply or expand a tool to read its output.
  In a code block, **Select** lets you copy a few lines. **Done** restores syntax colours.
- **Follow up.** While the agent works, press `Enter` to queue a message or `Ctrl+Enter`
  to steer the current turn. Hover over a numbered attachment to check the image before sending.
- **Work over SSH.** The agent host needs Node.js or Python 3. A pasted local image path
  stays in the draft as text until you choose **Attach**. Picking or dropping a file uploads it.
- **Adjust the view.** Use the gear beside the composer for fonts and spacing. The eye hides
  tool activity. Turn on **Usage limits in Timeline** in **Settings > Look** to see the five-hour
  limit when the session reports it.

For another layout, copy `timeline-terminal-chat/mods/timeline-terminal-chat` into
`~/.config/herdr-app/mods/`. Choose **Open Timeline - Terminal Chat** from the command
palette, then pick the agent if the tab has more than one. See the
[Timeline guide](timeline-terminal-chat/RECIPE.md) for remote access and reading controls.

## Agent Chat

![Agent Chat](terminal-chat/preview.png)

Agent Chat is the centred conversation view previously called Terminal Chat. It keeps the
`terminal-chat` ID and your existing settings. For local Claude Code tabs in Threads,
choose **Agent Chat** under **Settings > Look > Conversation view**. The agent stays in
its terminal when you switch views.

- **Open it** from the command palette: **Open Agent Chat**. With one Claude Code agent in the
  tab, its chat opens right of its terminal; with several, you pick one. Close it like any pane.
- **Appearance**. Layouts that offer **Agent Chat appearance** in Settings > Look can switch between
  **Default** and **Follow terminal**. Other layouts use Default.
- **Reading**. Messages use a centred column, code wraps without changing what Copy takes, and
  sub-agent reports open from compact cards. Chat shows a file row when it can identify one
  local file. It uses paths from the same turn's file operations to resolve short names.
  Check the folder beside the name or hover for the full path. Click to open it in Threads'
  Files panel or, in a standalone chat, to open or locate it on this machine.
- **Delivery**. Esc and Stop can interrupt a send. Commands such as `/compact` can show Running…
  before a receipt arrives. If a message says Not confirmed, check the terminal or dismiss the
  bubble. Neither action resends it.
- **Usage limits**: in a layout without the Settings switch, the context card has **Turn on usage
  limits** (and Turn off once on). It changes Claude Code's status line setting the same way.
- **Agents**: it works with Claude Code today. I plan to add Codex, Gemini and others, and pull
  requests are welcome. Another agent is a provider in `providers/`, shaped like
  `providers/claude.js` and `providers/claude/`: find its session log and read it as a timeline,
  read its screen (a question, the spinner, the status line, the prompt), type into it, and list
  its commands; then add it to `providers/index.js`.

Install: copy `terminal-chat/mods/terminal-chat` into `~/.config/herdr-app/mods/`, or ask your agent to
"add this mod: https://github.com/Hon-Lu/herdr-threads/tree/main/terminal-chat". Inside the Threads
layout it is already included.

## herdr-claude-bot

![Herdr Claude Bot](herdr-claude-bot/preview.png)

Bots for whatever layout you use: each one is a Claude Code that keeps running in its own folder.
Tell it what you want; it hands the work to sub-agents in your projects, checks it, and remembers.

- **Tasks.** What needs you comes first: a decision the bot waits for (answer it in the bot's
  conversation; it greys out once you have) or a sub-agent waiting for your approval, with what it
  asks. Each task follows what really runs and says when it last changed. Then the work in
  progress. Work the bot calls done waits under To check until you click its ✓ (Undo for a few
  seconds); ask about it with its @ instead and it goes back to the bot. Click any task: when it is one sub-agent at work or asking, that agent comes into
  view; otherwise it opens to show its result, where files, links, commits and PRs open, and its
  sub-agents. Tasks and Memory
  get a dot when something changed that you haven't seen yet. Work that
  is stuck says why, with a button to ask the bot about it. The bot keeps each task in a plain
  file in its `work/`, written through a small command the mod gives it, so a task's number,
  status, question and result are always ones the panel can read. Work finished over 30 days ago moves
  to the bot's `work/archive/`. The @
  on any task, sub-agent or memory puts it in the bot's input, to say what to do with it.
- **More than one conversation.** Each bot is a Herdr space of its own, and each chat with it a
  tab there: start one with + (or New chat in its menu) to keep unrelated things apart. Its tabs
  are listed under the bot, its work is marked with the chat's name, and its main conversation is
  listed first wherever its tab is: right-click another chat for Make main, Rename… or Close. A
  chat is called what its tab shows: the name you give it, else the title Claude gives it by what is
  done in it, else, until Claude gives one, "<bot>", "<bot> 2"…; it stays with the chat through Make
  main, Close and Resume. A closed tab stays as a dim row after
  the open ones, to resume or take off the list (with an Undo; Claude keeps the conversation); a
  closed main stays first, dimmed, to start again. Closing the space stops the bot; when it starts
  again, its chats come back in their order.
- **Any agent as a sub-agent.** Claude, Codex, Gemini, OpenCode or any other agent Herdr knows.
- **Memory.** What Claude just learned, for the bot and for each of its projects, with what is
  new or edited since you last looked and when each last changed. Click a memory to read it, or
  hand it to the bot to change, remove or move.
- **Recently removed.** A removed bot can come back, or be deleted for good (to the Recycle Bin).
- **Other machines.** Bots running on a machine Herdr is connected to show up too, with their
  tasks and memory, and New bot can make one there.

Install: copy `herdr-claude-bot/mods/herdr-claude-bot` into `~/.config/herdr-app/mods/`, or ask
your agent to "add this mod: https://github.com/Hon-Lu/herdr-threads/tree/main/herdr-claude-bot".
"Bots: work and memory" in the palette opens it. Inside the Threads layout it is already included,
with the bots in the sidebar and their Tasks and Memory in the side panel. Tested with Herdr 0.1.20
and herdr-core 0.1.23; giving each bot from 0.1.5 or before a space of its own needs those (an
older Herdr leaves them in the shared Bots space and says so).

## threads-files

![Threads Files](threads-files/preview.png)

The Files of the layout, for whatever layout you use. Nothing else of Threads is needed.

- **Tree and preview side by side.** The tab's folder with search, Git marks and live refresh;
  code with syntax colors, opened at its line with the lines around it lit; Markdown rendered;
  images with zoom; a strip of recent files.
- **Ctrl+click a path in any terminal** (even `src\db\schema.sql:10`) and it opens at that line.
  Edit and save in place, keeping line endings and BOM.
- **A dialog or a block.** With no block for it, it opens over the window as a dialog ("Files" in
  the palette, or a Ctrl+click). To keep it in a layout, give a block
  `"content": { "mod": "threads-files" }` in a copy of your layout
  (`herdr-app do layout.clone --name main --as my-layout`).

Install: copy `threads-files/mods/threads-files` into `~/.config/herdr-app/mods/`, or ask your
agent to "add this mod: https://github.com/Hon-Lu/herdr-threads/tree/main/threads-files".

## Threads New Tab & Space

![Threads New Tab & Space](threads-new/preview.png)

The layout's New tab and New space dialogs, for whatever layout you use (`threads-new`).

- **Terminal first, then any agent Herdr knows.** Shift+click several agents to start one tab
  each. No message box: you type into the agent itself, with its own commands and `@` files.
- **New tab or New space.** New tab picks a space (grouped by machine when you use several).
  New space always makes a new one, on the machine you choose, in any folder, also one another
  space already works in.
- **Extras.** Extra arguments, Claude's Code Mode, a new Git worktree (through Herdr's own worktree
  dialog). The last choices are remembered.
- **Claude stays fullscreen**, the same fix as the layout (see [Good to know](#good-to-know)).

Install: copy `threads-new/mods/threads-new` into `~/.config/herdr-app/mods/` and add the line of
`threads-new/keys.json` to your `keys.json` (`Ctrl+Shift+T` opens it), or ask your agent to "add
this mod: https://github.com/Hon-Lu/herdr-threads/tree/main/threads-new". Inside the Threads
layout these two mods are already included.

## Keys (while this layout shows)

| Key | Does |
| --- | --- |
| `Ctrl+Shift+T` | New tab / New sub-agent dialog |
| `Ctrl+Shift+G` | Go to a tab, agent or file |
| `Ctrl+Shift+M` | Mentions (files, agents, links the agents printed) |
| `Ctrl+click` a path | Open it in the Files tab at its line |
| `F11` | Expand the Files tab over the terminals, or back |
| `Ctrl+Shift+Up` / `Down` | Previous / next tab in the list |
| `Ctrl+Shift+D` | Tab details card |
| `Ctrl+Shift+J` | Side panel |
| `Ctrl+Shift+K` | Switch between Terminal and the selected conversation view |
| `Ctrl+Shift+[` / `]` | Side panel tabs |
| `Ctrl+Enter` in the dialog | Start (`Shift` too: stay where you are) |

## Good to know

- **Claude Code's fullscreen.** Claude Code writes a boot record when it starts fullscreen and
  clears it once it has run for 10 seconds or exits. Herdr ends a closed tab's program by killing
  it, so a Claude closed within its first 10 seconds leaves the record behind: the next Claude
  starts in the classic screen ("didn't finish starting last time"), and a second time turns
  fullscreen off for that Claude version. The same bug was found and fixed in Orca
  ([stablyai/orca#22039](https://github.com/stablyai/orca/issues/22039)). When your Claude
  settings say `"tui": "fullscreen"`, Claude started from this layout (bots too) gets
  `CLAUDE_CODE_NO_FLICKER=1`, which keeps it fullscreen without the record. If fullscreen was
  already turned off, run `/tui fullscreen` in Claude once.
- The theme is `threads` in dark mode and Herdr's `paper` in light mode.
- Git is optional. Without it, Files still browses and searches, just without Git marks.
- `threads/shared/` holds the model the mods share. Herdr mods can't import across folders, so
  `install.ps1 -Sync` copies it into each mod; edit it there, not in the mods. It also copies
  `timeline-terminal-chat`, `terminal-chat`, `herdr-claude-bot`, `threads-files` and `threads-new` into their own folders at the top of the repository.
- The update check asks GitHub's API for the latest release, with `curl`, at most every 6 hours:
  one anonymous request, nothing about you or your machine is sent.
- `threads/RECIPE.md` describes exactly how the layout looks and behaves: an agent can rebuild it from it.

## Credits

The design follows [T3 Code](https://github.com/pingdotgg/t3code) by ping.gg (MIT): its thread
list, side panel and overall look are what this layout brings to Herdr. Herdr Threads is not
affiliated with T3 Code or ping.gg.

## License

[Apache License 2.0](LICENSE). Two mods (`threads-pane`, `threads-changes`) started from mods
shipped with Herdr App, under the same license. Icons are [Lucide](https://lucide.dev) (ISC).
