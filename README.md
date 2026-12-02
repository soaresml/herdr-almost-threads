# Herdr Threads

![Windows](https://img.shields.io/badge/Windows-supported-0078D4?style=flat-square&logo=windows&logoColor=white) ![Herdr App](https://img.shields.io/badge/Herdr%20App-0.1.15-6E56CF?style=flat-square) ![License](https://img.shields.io/badge/license-Apache%202.0-D22128?style=flat-square)

A layout for [Herdr App](https://herdr.dev) modeled on [T3 Code](https://github.com/pingdotgg/t3code)'s
thread list and side panel: every Herdr tab is a card in one list, the way T3 Code lists its
threads, while every agent stays a real terminal you can type into, start with any flags, and
share with the agent. The name comes from there; on screen it speaks Herdr: spaces, tabs,
agents and sub-agents.

![Threads](threads/preview.png)

- **Tab list.** Each tab is a card: space badge, title (the agent's own task title), status
  (`Approval`, `Done`, `Working 4m`, or how long ago), branch, running sub-agents, the agent's icon.
  Pinned, Working and Settled sections; search; group by space; a folded rail.
- **Header.** The space and its tabs as Herdr's tab bar (switch, rename, drag to reorder,
  close, +), the shown tab's status and sub-agents as T3 Code shows them, panel toggles.
- **Details card.** Machine, folder, branch ↑↓, changed lines, the pull request, sub-agents, time.
- **Sub-agents side panel.** The tab's agents as a tree with each one's last line. Watch any
  sub-agent's **live terminal** in a panel tab, type into it, open it as a pane, peek, or stop it.
- **New tab / New sub-agent.** A plain **Terminal** by default (a shell to type into), or an
  agent (Shift+click several: one tab each) with a first message, flags, Claude's **Code Mode**,
  or a new worktree. New sub-agent starts either under the tab's main agent (`hc run --parent`)
  and shows it in the panel. Every field is optional.
- **Clickable agent output.** Ctrl+click a file path in a terminal and it opens beside the terminals
  at its line. The **Mentions** tab lists everything the tab's agents printed that points
  somewhere (files with their line, even `src\db\schema.sql:10`, sub-agents by name or address,
  links, PRs and issues); one click opens the file, jumps to the agent's pane or opens the link.
  **Mention** puts `path:12-20` back in the agent's prompt.
- **Files beside the terminals.** The tab's folder as a tree (search, Git marks, live refresh)
  and the file you pick, or the one you Ctrl+clicked, in a preview next to it: code with syntax
  colors at its line, Markdown rendered (or split with its source), images with zoom, and for
  zip, PDF and other binaries a card with Open with its app. Edit and save in place. Nothing
  opens in a tab of its own: each tab is one line of work. Need room? Expand (F11) lets Files take
  the whole work area while the tab's terminals keep running; F11 or Esc puts them back.
- **Add space.** Pick a folder in the New tab dialog (search, or paste a path): a new space
  starts there with its first tab.
- **Go to** (`Ctrl+Shift+G`): one box for every tab, agent, terminal and mentioned file.
- A Changes tab, a tab right-click menu, keys for everything.

## Install

```powershell
git clone <this repo> "$HOME\Desktop\Code\herdr-threads"
& "$HOME\Desktop\Code\herdr-threads\install.ps1"
herdr-app do layout.switch --name threads
```

`install.ps1` syncs `threads/shared/*.js` into each mod, copies the mods, layout and theme
into `~/.config/herdr-app`, and adds the `layout:threads` keys to `keys.json` (only the ones
missing, without touching the rest). It needs nothing else installed.
`Ctrl+Shift+L` switches back to your other layouts.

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

See [`threads/RECIPE.md`](threads/RECIPE.md) for exactly how it looks and behaves.

Two mods (`threads-pane`, `threads-changes`) start from mods shipped with Herdr App (Apache 2.0);
the Files tab and the folder search start from [herdr-huntaway](https://github.com/Hon-Lu/herdr-huntaway)'s
huntaway-files and huntaway-newspace (Apache 2.0; `threads/mods/threads-files/lib`,
`threads/mods/threads-new/folders.js`).
Icons are [Lucide](https://lucide.dev) (ISC).
