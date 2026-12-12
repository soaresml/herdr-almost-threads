# Working on herdr-threads

A Herdr App layout (`threads/`). Read `threads/RECIPE.md` for how it looks and behaves. Herdr's own
guide is `~/.config/herdr-app/AGENTS.md`; `gpui-kit.d.ts` and `herdr.d.ts` beside it are the truth
for the mod API. Many patterns come from the sibling `herdr-huntaway` repo.

## Where to edit

- `threads/shared/*.js` (`model.js` the thread model, `actions.js` window actions, `refs.js`
  reference finding) are the sources. Mods can't import across folders, so `install.ps1` (or
  `install.ps1 -Sync`) copies them into each `threads-*` mod listed in it. Never edit a mod's copy.
  `refs.js` has no imports: `node tests/refs.test.mjs` tests it; add a case there with any rule
  change.
- `threads-files/lib/` comes from herdr-huntaway; its README lists the only changes made there.
  Change the Files tab in `threads-files/main.js`, `tree.js`, `viewer.js`, `menu.js` instead.
  `threads-new/folders.js` likewise comes from huntaway-newspace (only its cache name differs).
- Threads uses no huntaway mod at run time. Anything taken from huntaway is restyled to this
  layout: flat panel tabs (44 px rows, `canvas`), no glass, and a file never opens in a tab (a
  tab is one line of work here).
- The name "threads" nods to T3 Code, whose design this follows, but what people see speaks
  Herdr: space (not project), tab (not thread), sub-agent (not delegate), main agent (not lead).
  Code and shared-state names (`threads()`, `th.lead`, `threads.*`) stay as they are.
- A click on an agent or terminal anywhere goes through `actions.js` `jumpTo` (its pane, else
  `peek`, this layout's own peek with the `threads-peek` bar; never `terminal.peek`); keeping
  it in view is `openInPanel` / `openAsPane` from buttons. New places follow RECIPE's "Looking at an agent" instead of picking their own.
- Icons live in `threads/mods/threads-sidebar/icons/`; other mods reference them by path
  (`mods/threads-sidebar/icons/<name>.svg`).
- Install with `install.ps1`, then `herdr-app check ~/.config/herdr-app/mods/<mod>` for each
  changed mod and `herdr-app status` for errors. Never copy the installed layout back: the panel's
  watch tab rewrites it at run time.
- `threads-pane` and `threads-changes` started from Herdr's shipped `pane` and `changes`
  (Apache 2.0; their first line says so).
- A change in look or behavior also updates `threads/RECIPE.md`, and `README.md` if users see it.

- `terminal-chat` (chat mode) also works alone and imports nothing from `threads/shared`; Threads
  shows the same mod in its `view` stack (props `follow`). Anything about one agent program goes in
  its provider (`providers/claude.js` and `providers/claude/`), names elsewhere stay neutral, and
  the UI says the provider's `name`. Its look (sizes, corners, the card colour, motion) is one set in
  `look.js`; `install.ps1` copies it into `threads-header` for the Chat | Terminal switch. Rules: `node tests/chat.test.mjs`.
- `herdr-claude-bot` imports nothing from `threads/shared` (it must work alone): its rules are in
  `core.js`, tested by `node tests/herdr-claude-bot.test.mjs`. It uses Claude Code's own files
  (CLAUDE.md, `.claude/rules`, `.claude/settings.json`, auto memory) instead of its own. Keep what agents are told short: what the mod
  can do itself isn't a rule.

## Gotchas

- `writeTextFile(path, text, expected)` overwrites only when `expected` is the current content.
- `window().visible` is false while the monitor sleeps; polling views pause then.
- `hc run --bg` starts a terminal 200 columns wide until it gets a pane: a TUI it starts draws at
  that width and comes out broken in a narrower pane. The API's `terminal.run` takes `size`
  (herdr-claude-bot `bots.js` `api()` calls it through `hc connect`, as `hc run` has no option).
- Closing an overlay from its own `init` timer cancels that copy's pending work.
- Shell heredocs mangle JS escapes (backslash-n, backslash-t, regex backslashes): use the Edit
  tool for those lines.
- Herdr's `fs` has no `stat`; list the folder instead.
- `h_flex` centers its children vertically: a column inside one needs `h_full()` (or the row
  `items_start()`), or it shrinks to its content.
- `herdr-app check` only loads a mod with no props and no thread context: also look at the real
  thing (`herdr-app shot`), and check the props-driven paths (menu, dialogs) by opening them.
- With the monitor asleep, `herdr-app shot` can show half-painted editors: judge layout, not scroll.

## Editing files here

- Files are UTF-8 without BOM, CRLF.
- Commit messages are one line, `type: 內容` (feat / fix / chore / refactor / test). Push only when
  the person says so.

## Testing

- Preview images: `preview/README.md` (demo data, scripts, and what to put back). Reshoot
  them only when the owner asks.
- Fake agents: a PowerShell script that writes `ESC ]7501;state=working:app=claude-code ESC \`
  and an OSC 0 title; sub-agents with `hc run --bg --keep --parent <terminal> --no-notify -- ...`.
- `herdr-app shot` to look; clean up demo spaces (`space.close` with `"confirmed": true`) and
  `zz-*` mods afterwards.
