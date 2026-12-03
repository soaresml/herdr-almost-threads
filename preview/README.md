# Previews

How the three preview images are made: `threads/preview.png` (the layout),
`threads-files/preview.png` and `threads-new/preview.png` (the mods shared on their own). Each is
a real Herdr screenshot of demo data, laid into a 1600 x 1000 poster (`poster/index.html`).

Reshoot one when what it shows has changed on screen, and only when the repository's owner asks.

## Rules

- Demo data only. Your own spaces, tabs, files and terminals never appear: the sidebar's other
  spaces are painted over, dialogs are cropped, Files' recent list is swapped for the demo's.
- Never move or click the real mouse. Everything here goes through `herdr-app do`, `hc` and a
  temporary mod (`herdr_do.py`).
- Put back what you change: the sidebar grouping, Files' recent list, the window's size, an
  installed mod that `herdr_do.py new` patched.

## Needs

Windows (`window.ps1`; the rest is plain Python), Herdr App with this layout installed, `hc`,
Python 3 with Pillow, Chrome or Edge, and Claude Code and Codex installed and logged in (the main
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
python preview/herdr_do.py restore           # reinstalls the layout (undoes 'new')
python preview/demo.py down
python preview/herdr_do.py grouped <noted>
python preview/herdr_do.py set threads.details <noted>
python preview/herdr_do.py set threads.file.recent (Get-Content $env:TEMP\recent.json -Raw)
herdr-app do layout.hide '{"id":"panel"}'
powershell -File preview/window.ps1 set <noted x y w h>   # or: window.ps1 max
# negative numbers need their names: -cmd set -x -9 -y -9 -w 2578 -h 1458
```

`demo.py up` resets nothing in the demo projects: for a fresh run, `git checkout . ; git clean -fd`
in `~/threads-demo/acme-store` first (Claude edits it).

## threads/preview.png

The layout with the sidebar grouped, Claude's finished answer in the middle and the Agents panel
on the right with its sub-agent tree. The Details card is shot too, but lifted out of the window
onto the painted part of the sidebar, named under it: both open in one window crowd it.

```powershell
python preview/demo.py up                    # a few minutes: waits for Claude to finish
python preview/herdr_do.py grouped true
herdr-app do layout.show '{"id":"panel"}'
python preview/herdr_do.py set threads.details true
herdr-app shot $env:TEMP\card.png              # the card's shot
python preview/herdr_do.py set threads.details false
herdr-app shot $env:TEMP\main.png              # the window's
python preview/render.py main $env:TEMP\main.png --paint 0,478,364,1068 `
  --card $env:TEMP\card.png --card-box 882,80,1259,508
```

`--card-box` is the card's box in its shot, its 1 px border included (where it opens depends on
the panel's width: find it again in the shot).

`--paint` covers your own spaces: from the top of the first space after design-system down to the
footer's border, across the sidebar (364 px wide at this size). Read both from the shot; the
numbers above fit a 1800 x 1125 shot with no space of yours above the demo's (`demo.py` moves
them to the top). Check the result: the main agent's card should show what Claude said last.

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

New tab in acme-store with Claude Code and Codex both picked ("2 tabs, one each").

```powershell
python preview/herdr_do.py new <acme-store's space id>   # in ~/threads-demo/.preview.json: lead.space
herdr-app shot $env:TEMP\new.png
python preview/render.py new $env:TEMP\new.png --crop 550,383,1250,742
python preview/herdr_do.py restore
```

The dialog's height follows its content: find its box in the shot again when it changes.

## Files

| File | What it does |
| --- | --- |
| `demo_projects.py` | Creates the demo projects (`--reset` starts over). |
| `demo.py` | `up` starts the demo spaces, Claude, Codex and the fake sub-agent tree; `down` ends them and their records. |
| `fake-agent.ps1` | A fake agent: reports a state and a title, as agents do. |
| `herdr_do.py` | What only a mod can do (shared values, overlays), through a temporary `zz-preview` mod. |
| `render.py` | Paints or crops a shot and lays it into the poster, saved over the preview it is for. |
| `window.ps1` | Gets or sets Herdr's window position and size. |
| `poster/index.html` | The poster template; `render.py` fills it through its URL. |
