# Terminal Chat

Your terminal agent, as a chat — switch back any time. A Claude Code agent as a conversation, for any Herdr layout, laid out like T3 Code's chat: your
messages and its replies, the tool calls between them folded into lines you can open, a box with
`/` commands, `@` files, pasted pictures, model, effort and permission chips, and how full the
context is. The agent keeps running in its terminal: the chat reads its session log and its
screen, and types into it. It is the Threads layout's chat mode; `threads/RECIPE.md` ("Chat mode")
describes every part of the look and behaviour, which is the same here.

## Where it shows

- **A pane** beside the agent's terminal, from the command palette's **Chat with agent**
  (`mod.open terminal-chat`): with one agent in the shown tab its chat opens at once, split right of
  its terminal; with several, a 280 x 220 list picks one (program icon, title, status dot). The
  pane's props are `{ "terminal": "<address>" }`; it closes like any pane.
- **A layout block** that follows a shared map of tab to terminal: props `{ "follow": "<shared
  key>", "stack": "<stack id>", "child": "<this block's id>", "back": "<the other child>" }`. It
  shows the terminal the map names for the shown tab while the stack shows it. Threads uses this
  (`threads.chat`, its `view` stack).
- It does nothing until shown: no reads, no timers, no watches.

## Reading and delivery

In Threads, Settings > Look > Chat appearance offers Default and Follow terminal. Default uses
14 px messages with separate English and Chinese fonts. Each Markdown block uses one family.
Follow terminal uses the terminal's font, size and weight. Layouts without that choice use
Default. Both modes centre the composer and messages in a column up to 736 px wide.

Long code lines wrap, and Copy keeps the source. A sub-agent report opens from its own collapsed
card. File rows below a message open the local document or reveal its location. In Threads the
Files panel handles these clicks. The model and permission chips shrink when space is tight.

Esc and Stop can interrupt a pending send. A local command can show Running… before it appears
in the log. If delivery remains uncertain, use Show the terminal to check or Dismiss to remove the
pending bubble. Dismiss never sends the message again.

## Providers

`providers/index.js` lists the agent programs it knows; each one's provider has everything about
that program (its session log, screen, keys, command list, usage limits) and its `name`, which the
UI says ("Message Claude"). Claude Code's is `providers/claude.js`, its files in
`providers/claude/`. The rest of the mod only calls a provider.

## Usage limits

The context card's 5-hour and 7-day limits need Claude Code's status line: **Turn on usage
limits** puts a small relay (`providers/claude/usage-relay.cjs`, or `.py` / `.ps1` without Node) in
front of the status line command in Claude Code's settings.json, which then looks the same; the
old value is backed up and **Turn off usage limits** puts it back. A layout with a
`usage_limits` option (Threads: Settings > Look) decides instead. Turn it off before removing the
mod, or Claude Code's status line runs a file that is gone.

## Files

`main.js` (the view), `timeline.js` and `composer.js` (drawing), `rich.js`, `mermaid.js` (diagrams,
with `mermaid/render.cjs`, needs Node.js), `flow.js`, `pics.js`, `keys.js`, and the helpers any
agent's chat uses: `text.js`, `menus.js`, `meter.js`, `content.js`, `sent.js`, `file-links.js`, `open-link.js`, `ui.js`. Data goes in
`~/.config/herdr-app/data/terminal-chat`.
