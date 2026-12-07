# Claude Bot

Long-running Claude Code bots for any Herdr layout. Each bot is a Claude Code session in its own
folder in `~/.herdr-claude-bot`: its `CLAUDE.md` says who it is, Claude's own auto memory is its
memory, and it hands code work to Claude or Codex sub-agents in your projects. The Memory tab shows
what Claude remembers about the bot and each project. Codex sub-agents keep their own memory.
Each machine Herdr is connected to keeps its own `~/.herdr-claude-bot`: its bots are listed as
`<machine>/<handle>` and read, started and told there through herdr-core.

## Use it

- Copy `mods/herdr-claude-bot` into `~/.config/herdr-app/mods/`.
- Put a block `{ "mod": "herdr-claude-bot", "props": { "part": "list" } }` in a sidebar and
  `{ "mod": "herdr-claude-bot", "props": { "part": "work" } }` in a side panel. A layout that draws its
  own list keeps `{ "part": "engine" }` in a 1 px block that is always shown, reads
  `shared("herdr-claude-bot.bots")` and sets `shared("herdr-claude-bot.open")` to `{ id, at }` to show a bot.
  Each bot there also lists its other conversations (`chats`: `{ id, title, tab, address, note, tone }`),
  the closed ones (`earlier`: `{ id, title, at }`) and all its tabs (`tabs`); setting
  `shared("herdr-claude-bot.chat")` to `{ id, chat, at }` resumes one (`chat` null: a new one).
- More than one conversation: New chat in a bot's menu, or any Claude started in its folder. A
  start resumes the bot's own conversation by its session, never the folder's latest, and the
  chats that were open come back with it.
- Remove a bot: right-click it. Its folder moves to `~/.herdr-claude-bot/trash`; nothing is deleted.
  Its sub-agents end with it (the dialog names them). Clear conversation clears it in place: its
  sub-agents keep running.
- New bot: the + in the list. Its handle (lowercase, fixed for good) names its folder and terminal;
  its name, in any language, can change. Claude asks once whether to trust the bot's folder.

Needs Claude Code; Codex is optional, as a sub-agent.
