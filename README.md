# Herdr Threads

![Windows](https://img.shields.io/badge/Windows-supported-0078D4?style=flat-square&logo=windows&logoColor=white) ![Herdr App](https://img.shields.io/badge/Herdr%20App-0.1.15-6E56CF?style=flat-square) ![License](https://img.shields.io/badge/license-Apache%202.0-D22128?style=flat-square) ![Inspired by T3 Code](https://img.shields.io/badge/inspired%20by-T3%20Code-EC4899?style=flat-square)

A layout for [Herdr App](https://herdr.dev) in the style of [T3 Code](https://github.com/pingdotgg/t3code).
Every Herdr tab is a card in one list, the way T3 Code lists its threads, and every agent stays a
real terminal you can type into, start with any flags and share with the agent. On screen it uses
Herdr's words: spaces, tabs, agents and sub-agents.

| | What it is |
| --- | --- |
| [**threads**](threads) | The layout: a thread list on the left, a header with the tab's state and sub-agents, a side panel for sub-agents, Files and Mentions, and a New tab dialog. Includes all its mods. |

Made for Windows. macOS and Linux should mostly work but are untested.

## threads

![Herdr Threads](threads/preview.png)

- **Tab list.** Each tab is a card: the agent's icon, its title (the agent's own task title) and
  its state (`Approval`, `Done`, `Working 4m`, or how long ago). Group by space (one line per tab,
  as T3 Code groups threads by project) or list tabs on their own (two lines: space and branch
  under the title). Pinned, Working and Settled sections, search, a folded rail. Drag spaces
  and tabs to reorder them; they slide into place.
- **Header.** The space and its tabs as Herdr's tab bar (switch, rename, drag to reorder, close,
  +), the shown tab's state, its sub-agents chip and the panel toggles.
- **Details card.** Machine, folder, branch ↑↓, changed lines, the pull request, sub-agents and
  time, with Open in VS Code and × at the top right.
- **Sub-agents side panel.** The tab's agents as a tree with each one's last line. Watch any
  sub-agent's live terminal in a panel tab, type into it, open it as a pane, peek, or stop it.
- **Peek.** Click a sub-agent and its terminal opens over the window, ready to type into. Its bar
  moves it into the side panel or closes it.
- **New tab / New sub-agent** (`Ctrl+Shift+T`). A plain Terminal, or an agent (Shift+click
  several: one tab each) with a first message, flags, Claude's Code Mode, or a new worktree. Pick
  a folder to start a new space there. New sub-agent starts one under the tab's main agent
  (`hc run --parent`). Every field is optional.
- **Clickable agent output.** Ctrl+click a file path in a terminal and it opens beside the
  terminals at its line. The **Mentions** tab lists everything the tab's agents printed that
  points somewhere (files with their line, even `src\db\schema.sql:10`, sub-agents by name or
  address, links, PRs and issues).
- **Files beside the terminals.** The tab's folder as a tree (search, Git marks, live refresh) and
  a preview next to it: code with syntax colors at its line, Markdown rendered, images with zoom.
  Edit and save in place. `F11` lets Files take the whole work area while the terminals keep running.
- **Go to** (`Ctrl+Shift+G`): one box for every tab, agent, terminal and mentioned file.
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

`Ctrl+Shift+L` switches back to your other layouts. To update, `git pull` and install again.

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
| `Ctrl+Shift+[` / `]` | Side panel tabs |
| `Ctrl+Enter` in the dialog | Start (`Shift` too: stay where you are) |

## Good to know

- **Claude Code's fullscreen.** Claude Code writes a boot record when it starts fullscreen and
  clears it once it has run for 10 seconds or exits. Herdr ends a closed tab's program by killing
  it, so a Claude closed within its first 10 seconds leaves the record behind: the next Claude
  starts in the classic screen ("didn't finish starting last time"), and a second time turns
  fullscreen off for that Claude version. The same bug was found and fixed in Orca
  ([stablyai/orca#22039](https://github.com/stablyai/orca/issues/22039)). When your Claude
  settings say `"tui": "fullscreen"`, Claude started from this layout gets
  `CLAUDE_CODE_NO_FLICKER=1`, which keeps it fullscreen without the record. If fullscreen was
  already turned off, run `/tui fullscreen` in Claude once.
- The theme is `threads` in dark mode and Herdr's `paper` in light mode.
- Git is optional. Without it, Files still browses and searches, just without Git marks.
- `threads/shared/` holds the model the mods share. Herdr mods can't import across folders, so
  `install.ps1 -Sync` copies it into each mod; edit it there, not in the mods.
- `threads/RECIPE.md` describes exactly how the layout looks and behaves: an agent can rebuild it from it.

## Credits

The design follows [T3 Code](https://github.com/pingdotgg/t3code) by ping.gg (MIT): its thread
list, side panel and overall look are what this layout brings to Herdr. Herdr Threads is not
affiliated with T3 Code or ping.gg.

## License

[Apache License 2.0](LICENSE). Two mods (`threads-pane`, `threads-changes`) started from mods
shipped with Herdr App, under the same license. The Files tab and the folder search started from
[herdr-huntaway](https://github.com/Hon-Lu/herdr-huntaway)'s huntaway-files and huntaway-newspace
(Apache 2.0; `threads/mods/threads-files/lib`, `threads/mods/threads-new/folders.js`).
Icons are [Lucide](https://lucide.dev) (ISC).
