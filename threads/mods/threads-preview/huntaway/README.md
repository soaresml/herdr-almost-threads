# Vendored from herdr-huntaway

`preview.js`, `system.js`, `paths.js`, `markdown.js` and `ui.js` are copied from
[herdr-huntaway](https://github.com/Hon-Lu/herdr-huntaway) `huntaway/mods/huntaway-files`
(commit `faa574c`, Apache 2.0). Preview uses its `Preview` class for everything but its own
header: code with syntax colors, Markdown as Preview / Split / Code, images with zoom, notes for
binary and large files, and editing with Save.

Changed here, and nothing else (keep it that way, so an update is a plain copy plus these):

- `ui.js`: `icon()` reads `mods/threads-sidebar/icons/` (pencil, pencil-off, save, spinner,
  external are there), so Preview doesn't need huntaway-files installed.
- `system.js`: the image cache is `.cache/threads-preview`, not huntaway-files' folder: each mod
  sweeps its cache of files older than an hour, which would take the other's shown images.

To update: copy the five files again from herdr-huntaway, then redo the two changes above.
