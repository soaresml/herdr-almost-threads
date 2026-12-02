# Herdr Threads

![Windows](https://img.shields.io/badge/Windows-supported-0078D4?style=flat-square&logo=windows&logoColor=white) ![Herdr App](https://img.shields.io/badge/Herdr%20App-0.1.15-6E56CF?style=flat-square) ![License](https://img.shields.io/badge/license-Apache%202.0-D22128?style=flat-square)

A layout for [Herdr App](https://herdr.dev) that treats every tab as a **thread**, the way a
control plane for coding agents lists its work, while every agent stays a real terminal you can
type into, start with any flags, and share with the agent.

![Threads](threads/preview.png)

- **Thread list.** Each tab is a card: project badge, title (the agent's own task title), status
  (`Approval`, `Done`, `Working 4m`, or how long ago), branch, running sub-agents, the agent's icon.
  Pinned, Working and Settled sections; search; group by project; a folded rail.
- **Header.** `project / thread` breadcrumb, status, sub-agent chip, panel toggles.
- **Details card.** Machine, folder, branch ↑↓, changed lines, the pull request, sub-agents, time.
- **Sub-agents side panel.** The thread's agents as a tree with each one's last line. Watch any
  sub-agent's **live terminal** in a panel tab, type into it, open it as a pane, peek, or stop it.
- **New thread / Delegate.** Pick project and agent (Shift+click several: one thread each), write
  the first message, add flags, switch on Claude's **Code Mode**, or a new worktree. Delegate starts
  a sub-agent of the thread's lead (`hc run --parent`) and shows it in the panel.
- Changes and Files tabs, a thread right-click menu, keys for everything.

## Install

```powershell
git clone <this repo> "$HOME\Desktop\Code\herdr-threads"
& "$HOME\Desktop\Code\herdr-threads\install.ps1"
herdr-app do layout.switch --name threads
```

`install.ps1` syncs `threads/shared/model.js` into each mod, copies the mods, layout and theme
into `~/.config/herdr-app`, adds the `layout:threads` keys to `keys.json` (once, without touching
the rest), and takes `huntaway-files` from a sibling `herdr-huntaway` checkout for the Files tab.
`Ctrl+Shift+L` switches back to your other layouts.

## Keys (while this layout shows)

| Key | Does |
| --- | --- |
| `Ctrl+Shift+T` | New thread / Delegate dialog |
| `Ctrl+Shift+Up` / `Down` | Previous / next thread in the list |
| `Ctrl+Shift+D` | Thread details card |
| `Ctrl+Shift+J` | Side panel |
| `Ctrl+Shift+[` / `]` | Side panel tabs |
| `Ctrl+Enter` in the dialog | Start (`Shift` too: stay where you are) |

See [`threads/RECIPE.md`](threads/RECIPE.md) for exactly how it looks and behaves.

Two mods (`threads-pane`, `threads-changes`) start from mods shipped with Herdr App (Apache 2.0).
Icons are [Lucide](https://lucide.dev) (ISC).
