# Huntaway

![Windows](https://img.shields.io/badge/Windows-supported-0078D4?style=flat-square&logo=windows&logoColor=white) ![macOS](https://img.shields.io/badge/macOS-supported-111111?style=flat-square&logo=apple&logoColor=white) ![Herdr App](https://img.shields.io/badge/Herdr%20App-0.1.15-6E56CF?style=flat-square) ![License](https://img.shields.io/badge/license-Apache%202.0-D22128?style=flat-square)

A layout and three mods for [Herdr App](https://herdr.dev). Take the whole layout, or just the mods you want.

| | What it is |
| --- | --- |
| [**huntaway**](huntaway) | The layout. Every panel is a frosted card on a soft wallpaper, agents are listed under their space, and a bell tells you when one needs you. Includes all three mods below. |
| [**huntaway-files**](huntaway-files) | A fast Files panel. Click a file to open it in its own tab: code, Markdown, images, and simple editing. |
| [**huntaway-newspace**](huntaway-newspace) | A New space dialog. Browse from any path folder by folder, or search folders by name, then start a space there. |
| [**huntaway-inbox**](huntaway-inbox) | A bell on the edge of any layout. It lights up when agents are waiting on you; click it to see them all and jump to one. |

Made for Windows and macOS. Linux should work but is untested.

## huntaway

![huntaway](huntaway/preview.png)

- Frosted cards over a soft wallpaper, in a dark and a light version that follow your theme.
- Tabs and spaces have a selection that slides as you switch. Drag tabs to reorder them.
- Each space lists its agents underneath, with what they're doing. Agents another agent started
  sit under it as a tree, listed once.
- Each pane's header shows its terminal's address (`t38`). Click it to copy the address and
  paste it to an agent, which can read that terminal with `hc read t38`.
- The bell lights up when an agent is waiting on you; click it to jump there.
- `+` in Spaces (or `Ctrl+Shift+N`) opens the New space dialog.

## huntaway-files

![huntaway-files](huntaway-files/preview.png)

- A file tree that follows your terminal's folder, with search, Git status and a refresh button.
  The ⋯ button beside search (or `Ctrl+Shift+.`) hides hidden items such as `.vscode` or `.env`.
- Icons tell files and folders apart at a glance: code, JSON, settings, scripts, images, `src`,
  `tests`, `docs`, README, LICENSE, `package.json` and more, colored by language.
- Changed files show the lines added and removed (`+42 −8`). Under the folder name, the branch
  shows how far it is ahead of or behind its upstream (`↑3 ↓1`), and a strip counts what changed
  (modified, new, deleted) with a small colored bar.
- Each file shows when it last changed; the ⋯ menu also collapses every folder.
- Put a file's path into the terminal or the agent's prompt: `Alt` + click it, or Insert into
  terminal in its right-click menu.
- Rename, delete to the Recycle Bin or Trash, show in File Explorer or Finder.
- Chinese and other non-English names show correctly.
- Click a file to open it in its own tab. Edit text files and save with `Ctrl+S`.
- Markdown has three views: Preview, Split (source beside the live result) and Code, with images shown, including HTML `<img>`, centered blocks, badges and images in tables.
- Images open with zoom: fit, 100%, or step in and out (`Ctrl` + wheel, `Ctrl` `+` / `-`). Drag with the left button to look around; double-click switches between fit and 100%.
- In a space on an ssh machine, it shows that machine's files. They open read-only; images up to
  2 MB show at once and bigger ones (up to 4.4 MB) on a click. Right-click a file or folder and
  choose Download to this computer to copy it into your Downloads folder (needs ssh keys, as `scp` uses).

## huntaway-newspace

![huntaway-newspace](huntaway-newspace/preview.png)

- Opened empty, it lists the folders your terminals are in, your home and your drives.
- Type a path like `C:\` or `~\Desktop\` to see the folders inside. `Up`/`Down` put the highlighted
  folder in the field, `Tab` goes into it, `Shift+Tab` goes up.
- Type a few letters to find a folder under your home or near the spaces you have open.
- `Enter` or Create starts a new space with a terminal in the folder shown at the bottom. A click
  highlights a folder; a double click goes into it.
- It works on the machine of the space you are in, or the one whose `+` you clicked in Spaces
  (its name shows beside the title): an ssh machine's folders are listed and searched there.

## huntaway-inbox

![huntaway-inbox](huntaway-inbox/preview.png)

- A small bell floats on the edge of your layout. When an agent needs you or has finished, it breathes in the most urgent color and shows how many.
- Click it: the list slides out beside it, blocked agents first. Click one to go there; click the bell again, outside the list, or `Esc` to close it.
- Drag the bell to any edge or corner. Herdr remembers where you left it.
- `Ctrl+Shift+I` jumps to the agent at the top of the list.
- Rather have the bell in the tab bar, as on the right? That's the [huntaway](#huntaway) layout: it comes with this mod.

## Install

The easiest way: ask the agent in your Herdr terminal, for example
"Add this layout: https://github.com/Hon-Lu/herdr-threads/tree/main/herdr-huntaway/huntaway".
Use the folder of the mod you want instead to add just that mod.

To do it by hand, clone the repository (huntaway is its `herdr-huntaway` folder), then copy what
you want into `~/.config/herdr-app` (on Windows, that folder's `install.ps1` does the whole layout).

**Windows (PowerShell)**

```powershell
git clone https://github.com/Hon-Lu/herdr-threads "$HOME\herdr-threads"
$r = "$HOME\herdr-threads\herdr-huntaway"; $h = "$HOME\.config\herdr-app"

# The whole layout
Copy-Item -Recurse -Force "$r\huntaway\mods\*" "$h\mods\"
Copy-Item -Force "$r\huntaway\layouts\*" "$h\layouts\"
herdr-app do layout.switch --name huntaway

# Or only one mod
Copy-Item -Recurse -Force "$r\huntaway-files\mods\*" "$h\mods\"
Copy-Item -Recurse -Force "$r\huntaway-newspace\mods\*" "$h\mods\"
Copy-Item -Recurse -Force "$r\huntaway-inbox\mods\*" "$h\mods\"
```

**macOS / Linux**

```sh
git clone https://github.com/Hon-Lu/herdr-threads ~/herdr-threads
r=~/herdr-threads/herdr-huntaway; h=~/.config/herdr-app

# The whole layout
cp -R "$r"/huntaway/mods/* "$h"/mods/
cp "$r"/huntaway/layouts/* "$h"/layouts/
herdr-app do layout.switch --name huntaway

# Or only one mod
cp -R "$r"/huntaway-files/mods/* "$h"/mods/
cp -R "$r"/huntaway-newspace/mods/* "$h"/mods/
cp -R "$r"/huntaway-inbox/mods/* "$h"/mods/
```

Then:

- **Shortcut for New space**: add the lines from the folder's `keys.json` to your `~/.config/herdr-app/keys.json`.
  The layout's binds `Ctrl+Shift+N` only while huntaway shows; the mod's binds it everywhere, in place of Herdr's own new space.
- **huntaway-files in another layout**: in your layout file, point the Files block at it: `"content": { "mod": "huntaway-files" }`.
- **huntaway-inbox in another layout**: the bell is a floating block, so your layout needs one line for it. Herdr's own layouts can't be edited: duplicate one first (`herdr-app do layout.clone --name main --as my-layout`). Then, on the block with `"content": { "tab": "active" }`, add
  `"floating": [{ "id": "inbox", "content": { "mod": "huntaway-inbox" }, "edge": "right", "align": "start" }]`.
  For `Ctrl+Shift+I`, add the folder's `keys.json` lines too. The huntaway layout doesn't need any of this: its tab bar has the bell.

`Ctrl+Shift+L` switches back to Herdr's own layouts. To update, `git pull` and copy again.

## Good to know

- The wallpaper and card edges follow your theme. To use your own picture or a plain color, change `background` at the bottom of `layouts/huntaway.json`.
- Git is optional. Without it, Files still browses and searches, just without Git status.
- Some mods in the layout are restyled copies of Herdr's own (spaces, tabs, status bar, pane header, Changes). They don't update with Herdr; if something looks off after a Herdr update, update this repository too.
- Each folder has a `RECIPE.md`: a description an agent can rebuild it from.

## License

[Apache License 2.0](LICENSE). Some mods in the layout (spaces, tabs, status bar, pane header, Changes and the sidebar's brand and footer) started from the mods shipped with Herdr App, which are under the same license; each says so at the top of its `main.js`.
