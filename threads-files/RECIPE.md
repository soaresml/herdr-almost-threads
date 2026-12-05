# Threads Files

A Files panel for any Herdr layout, from the Threads layout: the folder your tab works in as a
tree, and the file you pick in a preview right beside it, the way T3 Code's file panel does.
Code opens with syntax colors at its line, Markdown rendered (or split with its source), images
with zoom, and anything else as a card with Open with its app. Ctrl+click a path an agent printed
and it opens there, at that line. Nothing opens in a tab of its own.

![Threads Files](preview.png)

## What you see

Put in a layout (in place of Herdr's Files panel), it fills its block; with no block for it,
it opens over the window as a dialog, 86% × 84% of the window, from a Ctrl+click on a path or
"Files" in the palette. Colors are the theme's: `canvas` behind, `border` dividers, Git marks in
the ANSI colors, `accent` for the open file.

- **Tree** (the whole block when it is narrow; 250 px on the left from 680 px wide; 290 px in
  the dialog, which always shows both):
  - A 44 px row: a search field ("Search files": fuzzy over every file, Git's list in a
    repository), refresh (spins while reading), ⋯ (show hidden items, collapse all).
  - A 28 px line: the folder's name, its machine, the branch with ↑↓ (click opens the folder).
  - 26 px rows, 14 px per level: chevron, a file-type icon in an ANSI color (Lucide), the name in
    its Git mark's color, the modified time or `+12 −3`, the mark (M A D R U !; a dot on folders).
    The open file has a 2 px `accent` bar on its left and its folders open.
- **Preview** (beside the tree, or alone with ‹ back to the tree when narrow):
  - A 44 px header: kind icon, name, `L42`, folder (or Saving… / Editing); then Mention, Copy path
    (with the line), Open in VS Code at the line, Edit, Open with its app, ×.
  - Markdown gets a 36 px row with Preview / Split / Code (remembered); an image, − / Fit · 42% / +.
  - A text file opened at a line shows an excerpt first: the lines around it, the target lit in
    `working` at 13%, × hides it.
  - Then the file: code read-only with syntax colors; Markdown in a reading column (760 px at
    most, 14 px text; its links open here too); an image fitted; zip, PDF, Office files and other
    binaries (and files over 1 MB) a card with Open with its app and Show in folder.
  - A 34 px strip of recent files at the bottom.
  - With no file: a file icon, "No file open", "Pick one in the tree, or Ctrl+click a path an
    agent printed."

## How it behaves

- The tree follows the tab you look at: its main agent's folder, else its first pane's, else its
  space's. It follows changes on disk; a file shown reloads when it changes.
- Click or Enter opens a file in the preview. Alt+click or Alt+Enter mentions it: its path goes
  into the tab's agent's prompt (not sent). F2 renames, Delete deletes (to the Recycle Bin or
  Trash), Ctrl+C copies the path. Right-click: Open, Open with its app, New file/folder, Mention,
  Show in File Explorer / Finder, Copy (relative) path, Rename, Delete.
- Mention in the preview puts `path:12-20` (the selected lines, else the opened line) in the
  prompt of the agent whose output was clicked, else the tab's main agent.
- Edit makes a text file writable: Ctrl+S saves, keeping its line endings and BOM; a file changed
  on disk meanwhile isn't overwritten.
- Ctrl+click on a file path in any terminal (even `src\db\schema.sql:10`) opens it at its line:
  in the layout's Files block when it shows, else in the dialog (one at a time: a second click
  shows the new file in the open one). A folder inside the tab's folder opens in the tree; other
  folders go to Herdr's own opener.
- × in the preview, or Esc, closes the file; in the dialog, closes the dialog. A click beside the
  dialog closes it too.
- On an ssh machine's space it shows that machine's files, read-only.
- In the Threads layout the same mod is the side panel's Files tab, with Expand (F11) and a link
  to Mentions; those don't show elsewhere.

## Built from

- `mods/threads-files/`: `main.js` (the view: tree and preview columns, the dialog mode when
  `props().overlay` is set and no `role`), `tree.js`, `viewer.js`, `menu.js` (right-click menu and
  its dialogs: the same mod with `props().role`), `link.js` (link handler, `kind: "file"`),
  `lib/` (listing, Git, search, the file display), `model.js` / `actions.js` (shared with the
  Threads layout: the tab model, opening a file), `icons/` (Lucide, ISC; VS Code's mark, Simple
  Icons, CC0).
- `mod.json`: `place: "none"`, `focusable`, `overlay` (dialog 0.86 × 0.84), a palette entry
  "Files" (`mod.open`), the link handler.
- Shared state: `threads.file` (`{ path, line, on, from, at }`: what to show), `threads.file.recent`,
  `threads.folder` (a folder to reveal), `threads.files.floating` (the dialog stamps it every
  250 ms while open).
- Herdr: `spaces`, `panes`, `agents`, `terminals`, `layout`, `watchFolder`, `exec` (git, the
  system opener, VS Code), `fs`, `openOverlay`, `terminal.paste` for mentions.

## Watch out

- It runs programs: `git` for status and search, the system's opener for Open with its app,
  `code` for VS Code. It reads files anywhere you browse, and writes only when you save, rename,
  create or delete.
- A change the folder watch sees only under build output or dependencies (`node_modules`, `dist`,
  `build`, ...: the folders search leaves out) runs no git. Modified times (PowerShell or `stat`)
  are read for a shown folder when its files changed, at most every 10 s.
- Mods can't import from another folder: `model.js`, `actions.js` and `icons/` are copies.
- To use it as a block, a layout needs `"content": { "mod": "threads-files" }`; Herdr's own layouts
  can't be edited, so clone one first (`herdr-app do layout.clone --name main --as my-layout`).
- Without a block it still works, as the dialog.

## Done when

- `herdr-app check` passes for `mods/threads-files`.
- "Files" in the palette opens the dialog with the tab's folder as a tree and "No file open".
- Clicking a Markdown file renders it; Split shows source and result; an image zooms.
- Ctrl+click on `README.md:3` printed in a terminal opens it at line 3 with the excerpt.
- Esc closes the dialog; Ctrl+click again opens it once, not twice.
