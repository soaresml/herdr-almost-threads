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
- **Clickable agent output.** Ctrl+click a file path in a terminal and it opens beside the thread
  at its line. The **Mentions** tab lists everything the thread's agents printed that points
  somewhere (files with their line, even `src\db\schema.sql:10`, sub-agents by name or address,
  links, PRs and issues); one click opens the file, jumps to the agent's pane or opens the link.
  **Mention** puts `path:12-20` back in the agent's prompt.
- **Files beside the thread.** The thread's folder as a tree (search, Git marks, live refresh)
  and the file you pick, or the one you Ctrl+clicked, in a preview next to it: code with syntax
  colors at its line, Markdown rendered (or split with its source), images with zoom, and for
  zip, PDF and other binaries a card with Open with its app. Edit and save in place. Nothing
  opens in a tab of its own: a tab is a thread. Need room? Expand (F11) lets Files take the whole
  work area while the thread's terminals keep running; F11 or Esc puts them back.
- **Add project.** Pick a folder in the New thread dialog (search, or paste a path) and its first
  thread starts there.
- **Go to** (`Ctrl+Shift+G`): one box for every thread, agent, terminal and mentioned file.
- A Changes tab, a thread right-click menu, keys for everything.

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
| `Ctrl+Shift+T` | New thread / Delegate dialog |
| `Ctrl+Shift+G` | Go to a thread, agent or file |
| `Ctrl+Shift+M` | Mentions (files, agents, links the agents printed) |
| `Ctrl+click` a path | Open it in the Files tab at its line |
| `F11` | Expand the Files tab over the thread, or back |
| `Ctrl+Shift+Up` / `Down` | Previous / next thread in the list |
| `Ctrl+Shift+D` | Thread details card |
| `Ctrl+Shift+J` | Side panel |
| `Ctrl+Shift+[` / `]` | Side panel tabs |
| `Ctrl+Enter` in the dialog | Start (`Shift` too: stay where you are) |

See [`threads/RECIPE.md`](threads/RECIPE.md) for exactly how it looks and behaves.

Two mods (`threads-pane`, `threads-changes`) start from mods shipped with Herdr App (Apache 2.0);
the Files tab and the folder search start from [herdr-huntaway](https://github.com/Hon-Lu/herdr-huntaway)'s
huntaway-files and huntaway-newspace (Apache 2.0; `threads/mods/threads-files/lib`,
`threads/mods/threads-new/folders.js`).
Icons are [Lucide](https://lucide.dev) (ISC).
