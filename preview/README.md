# Previews

How the five preview images are made: `threads/preview.png` (the layout),
`threads-files/preview.png`, `threads-new/preview.png`, `herdr-claude-bot/preview.png` and
`terminal-chat/preview.png` (the mods shared on their own). Each is a real Herdr screenshot of demo
data, laid into a 1600 x 1000 poster (`poster/index.html`; the bot's is `poster/claude.html`, warm
and Claude-like, with no logos; the chat's is `poster/chat.html`, partly drawn).

Reshoot one when what it shows has changed on screen, and only when the repository's owner asks.

## Rules

- Demo data only. Your own spaces, tabs, bots, files and terminals never appear: the sidebar's
  other spaces are painted over or cut out (`clean.py`), dialogs are cropped, Files' recent list is
  swapped for the demo's.
- Never move or click the real mouse. Everything here goes through `herdr-app do`, `hc` and a
  temporary mod (`herdr_do.py`).
- Put back what you change: the sidebar grouping, Files' recent list, the window's size, an
  installed mod that `herdr_do.py new` patched.

## Needs

Windows (`window.ps1`; the rest is plain Python), Herdr App with this layout installed, `hc`,
Python 3 with Pillow (and NumPy for the chat's poster), Chrome or Edge, and Claude Code and Codex installed and logged in (the main
preview runs them for real, Claude on Haiku).

## Setup and cleanup

```powershell
python preview/demo_projects.py              # ~/threads-demo: acme-store, docs-site, design-system
python preview/herdr_do.py get threads.grouped          # note it, to put it back
python preview/herdr_do.py get threads.details          # likewise
python preview/herdr_do.py get threads.file.recent > $env:TEMP\recent.json
powershell -File preview/window.ps1 get      # note it, to put it back ("max" after it: maximized)
powershell -File preview/window.ps1 set 300 100 1818 1134   # a 1800 x 1125 shot at 100 % scale
```

Afterwards, in this order:

```powershell
python preview/herdr_do.py close
python preview/herdr_do.py restore           # reinstalls the layout (undoes 'new' and a patch)
python preview/demo_bot.py down              # after ending both bots (their terminals) first
python preview/demo.py down
python preview/herdr_do.py grouped <noted>
python preview/herdr_do.py set threads.details <noted>
python preview/herdr_do.py set threads.file.recent (Get-Content $env:TEMP\recent.json -Raw)
herdr-app do layout.hide '{"id":"panel"}'      # or show it at the width you had: layout.resize {"id":"panel","px":...}
powershell -File preview/window.ps1 set <noted x y w h>   # or: window.ps1 max
# negative numbers need their names: -cmd set -x -9 -y -9 -w 2578 -h 1458
```

`demo.py up` resets nothing in the demo projects: for a fresh run, `git checkout . ; git clean -fd`
in `~/threads-demo/acme-store` first (Claude edits it).

## threads/preview.png

The layout with the sidebar listing tabs (not grouped), two bots on top, Claude's finished answer
in the middle and the Agents panel (420 px) on the right with its sub-agent tree: Claude, Codex,
Gemini and OpenCode ones. No Details card.

```powershell
python preview/demo.py up                    # a few minutes: waits for Claude to finish
python preview/demo_bot.py up                # then start both bots once (answer the folder trust)
python preview/herdr_do.py grouped false
herdr-app do layout.show '{"id":"panel"}'
herdr-app do layout.resize '{"id":"panel","px":420}'
herdr-app shot $env:TEMP\main.png
python preview/clean.py $env:TEMP\main.png $env:TEMP\main-clean.png --side 325 `
  --cut 648,790 --cut 205,323
python preview/render.py main $env:TEMP\main-clean.png
```

Listed by tab, your own tabs and bots sit among the demo's: `clean.py` cuts each of your rows out
(bottom first) and, when a section's count counted one of them, swaps the digit for one taken
from the same shot (the footer's version has a 1; `--digit 306,745,323,770 316,1085,322,1110` was
one such swap). The numbers above fit that shoot only: read your rows from the shot each time (a
bot row is 59 px, a tab row 71 px in a 1800 x 1125 shot), and `--side`, the sidebar's width up to
its border (it moves the band under a cut; wider, it smears the terminal's left edge).
Keep the mouse off the window (place it with `window.ps1`): a hover shows in the shot.
Check the result: the main agent's card should show what Claude said last.

## herdr-claude-bot/preview.png

Store Lead's Bots panel twice, side by side: Tasks with "Checkout form" open (its sub-agents, one
of them OpenCode), and Memory with none open, its "new" badges showing and the bot's and the
projects' rows under them.

```powershell
# demo.py up and demo_bot.py up as above; show Store Lead and its panel (Bot tab)
herdr-app shot $env:TEMP\tasks.png               # Tasks, work item 3 open
herdr-app shot $env:TEMP\memory.png              # Memory, nothing open
python preview/render.py bot $env:TEMP\tasks.png --crop 1278,62,1798,900 `
  --shot2 $env:TEMP\memory.png --crop2 1278,62,1798,900
```

Opening an item and the "new" marks need clicks: shoot with a temporary patch of the installed
mod (in `workPanel`, just before `syncMemory`, which reads the memory only once it sees the Memory
tab) that reads a shared value (`herdr_do.py set zz.preview ...`) and sets `this.tab`,
`this.taskOpen` (the file of the item with that id) and `this.seenAt` (2026-12-04 09:00 UTC: the
three newest demo memories count as new), then `herdr_do.py restore`. The crops are the panel's box; only the panel is shown, so nothing else is cleaned.

## threads-files/preview.png

Threads Files over another layout's window, showing `src/checkout.js` at line 19 (Claude writes
it in `demo.py up`; any demo file works).

```powershell
herdr-app do layout.switch '{"name":"main"}'   # any layout without Threads
python preview/herdr_do.py files $HOME/threads-demo/acme-store/src/checkout.js 19
herdr-app shot $env:TEMP\files.png
python preview/render.py files $env:TEMP\files.png --crop 127,91,1673,1034
herdr-app do layout.switch '{"name":"threads"}'
```

`--crop` is the dialog's box (its 1 px border included).

## threads-new/preview.png

Two dialogs side by side (`demo.py up` first, for the acme-store space): New tab in acme-store
with Claude Code and Codex both picked ("2 tabs, one each"), and New space with "acme" typed in its
folder search, acme-store's row marked "1 space".

```powershell
python preview/herdr_do.py new <acme-store's space id>   # in ~/threads-demo/.preview.json: lead.space
herdr-app shot $env:TEMP\new.png
python preview/herdr_do.py close
python preview/herdr_do.py space acme                # New space, "acme" typed
herdr-app shot $env:TEMP\space.png
python preview/render.py new $env:TEMP\new.png --crop 550,383,1250,742 `
  --shot2 $env:TEMP\space.png --crop2 550,268,1250,857
python preview/herdr_do.py restore
```

A dialog's height follows its content: find each box in its shot again when it changes. The
poster lays them out with `layout=pair` (`poster/index.html`): the New tab above the points on
the left, New space on the right.

## terminal-chat/preview.png

Half drawn, so it never needs Herdr again: a warm dark poster (grain, a top light) with the label,
"Terminal Chat" and its line on top; a real screenshot of the chat's upper part
(`poster/chat-window.png`: the `/verify` skill and its green ✓ commands); over its bottom a drawn
box (a picture attached, its Image 1 chip inline, model, Auto, context and the 5-hour limit); top
right "Chat ⇄ Terminal" over a drawn switch. Everything but the screenshot is in `poster/chat.html`.
The soft light and the wide shadows are not CSS: `chat_poster.py` works them out as
`poster/chat-bg.png` (Gaussian lights over the window's top, blurred boxes for the shadows, in
floating point and dithered), because a wide, faint CSS gradient on this dark background has only
a dozen 8-bit steps and shows them as rings.

```powershell
python preview/chat_poster.py                 # saves terminal-chat/preview.png
```

To shoot the screenshot again (only when the chat's look has changed), in a Herdr whose
`window.json` makes a 1800 x 1125 shot, in `~/threads-demo/acme-store` with Claude on Haiku:

1. `herdr-app do space.new` with `"argv":["claude","--model","haiku"]`, open its chat
   (`herdr-app do threads-header.chat`) and hide the side panel (`layout.hide {"id":"panel"}`).
2. Send `/verify tax by region, in 3 short lines, no file changes` from the chat and let it finish
   (it reads and runs, and changes no file: check `git status` in acme-store before and after).
3. Open the turn's "Worked for" line and its "Ran 2 commands" group (clicks: a temporary patch of
   the installed mod, as for the bot), scroll the list to its top, and keep the mouse off the window.
4. `herdr-app shot`, crop `380,0,1800,758` (the window right of the sidebar, down to the reply's
   first lines; the sidebar shows your own spaces) and paint out anything not from this turn (a
   `/clear` bubble above it) with the chat's background. Save it over `poster/chat-window.png`.

The poster shows the window 1100 px wide; the crop's height decides how much of the reply shows
above the drawn box.

## Files

| File | What it does |
| --- | --- |
| `demo_projects.py` | Creates the demo projects (`--reset` starts over). |
| `demo.py` | `up` starts the demo spaces, Claude, Codex and the fake sub-agent tree; `down` ends them and their records. |
| `demo_bot.py` | `up` makes the demo bots (Store Lead's work and memories); `down` removes them and only what it wrote. |
| `clean.py` | Cuts your own rows (and a tab) out of a shot, and swaps a count's digit. |
| `fake-agent.ps1` | A fake agent: reports a state and a title, as agents do. |
| `herdr_do.py` | What only a mod can do (shared values, overlays), through a temporary `zz-preview` mod. |
| `render.py` | Paints or crops a shot and lays it into the poster, saved over the preview it is for. |
| `chat_poster.py` | Works out `poster/chat-bg.png`, then lays out `terminal-chat/preview.png` from `poster/chat.html` (no Herdr needed). |
| `window.ps1` | Gets or sets Herdr's window position and size. |
| `poster/index.html` | The poster template; `render.py` fills it through its URL. |
| `poster/claude.html` | The bot's poster: cream, terracotta, a serif headline; two crops side by side. |
| `poster/chat.html`, `poster/chat-window.png`, `poster/chat-bg.png` | The chat's poster (the box and the switch drawn), its one screenshot, and its background (made by `chat_poster.py`). |
