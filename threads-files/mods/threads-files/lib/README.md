# From herdr-huntaway

`preview.js`, `system.js`, `paths.js`, `markdown.js` and `ui.js` come from
[herdr-huntaway](https://github.com/Hon-Lu/herdr-huntaway) `huntaway/mods/huntaway-files`
(commit `faa574c`, Apache 2.0). The Files tab uses its `Preview` class to draw a file (code with
syntax colors, Markdown as Preview / Split / Code, images with zoom, cards for binary and large
files, editing with Save), and its listing, Git and search helpers for the tree.

The tree (`../tree.js`) and the menu (`../menu.js`) started from huntaway-files' `panel.js` and
`menu.js` but are threads' own now: they follow the thread, open files in this tab, and look like
the other panel tabs. Change those freely.

Changed in this folder, and nothing else (keep it that way, so an update is a plain copy plus
these):

- `ui.js`: `MOD` and `REQUEST` name this mod (`threads-files`); no glass or rim (huntaway's
  wallpaper look); `icon()` reads this mod's own `icons/` (a copy of
  threads-sidebar's that `install.ps1 -Sync` keeps, so the mod also works without the layout); icon buttons round 5 px.
- `preview.js`: Markdown renders in a reading column (at most 760 px, centered, 14 px text);
  the Files tab draws its own Preview / Split / Code switch and image zoom bar (`../viewer.js`),
  so `modes()` and `zoomControls()` go unused.
- `system.js`: the image cache is `.cache/threads-files` (each mod sweeps its own cache of files
  older than an hour, which would take the other's shown images); `sh`'s `$0` is `threads-files`;
  `SH_TIMES` passes `stat` its format quoted (`stat $o "$f"`: unquoted, the tab in it split the
  format and the names were lost, so macOS and Linux showed no modified times).

To update: copy the five files again from herdr-huntaway, then redo the changes above.
