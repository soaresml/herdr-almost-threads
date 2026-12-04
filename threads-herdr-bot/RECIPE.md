# Threads Bots

Long-running Claude Code bots for any Herdr layout: each has a personality, a memory and work items in
`~/.herdr-bot`, and hands code work to Claude or Codex sub-agents in your projects.

## Use it

- Copy `mods/threads-herdr-bot` into `~/.config/herdr-app/mods/`.
- Put a block `{ "mod": "threads-herdr-bot", "props": { "part": "list" } }` in a sidebar and
  `{ "mod": "threads-herdr-bot", "props": { "part": "work" } }` in a side panel. A layout that draws its
  own list keeps `{ "part": "engine" }` in a 1 px block that is always shown, reads
  `shared("herdr-bot.bots")` and sets `shared("herdr-bot.open")` to `{ id, at }` to show a bot.
- Remove a bot: right-click it. Its folder moves to `~/.herdr-bot/trash`; nothing is deleted.
- New bot: the + in the list. Claude asks once whether to trust the bot's folder.

Needs Claude Code; Codex is optional, as a sub-agent.
