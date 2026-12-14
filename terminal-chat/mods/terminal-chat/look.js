// Chat mode's look for the parts drawn in batch 5 and after (tool cards, the model and mode menus,
// the Chat | Terminal switch): one set of sizes, corners, colours and motion, so each part doesn't
// pick its own. Theme colours (t.raised, t.selected…) stay the theme's; these are what it lacks.
// No imports. install.ps1 copies this file into threads-header (the switch); edit it here only.
//
// Motion is native (.transition / .spring run in Herdr, none of it in JS). The times follow
// herdr-claude-chat's motion.js (MIT License, Copyright (c) 2026 Adam Entwistle): Herdr's ease-out
// is a cubic that arrives sooner than a browser's, so a mock-up's time is taken 1.5 times; a spring
// starts from the value it last had, so an element is drawn once at its start before its target moves.
const CUBIC = 1.5;

export const LOOK = {
  color: {
    card: 0.02,               // a tool card's fill: this much white in the chat's background (opaque)
    line: "#ffffff17",        // a border: 9% white (a card, the box, a code block)
    lineStrong: "#ffffff29",  // a card popped over the chat (a chip's menu): 16% white
    // Inline code's fill is the theme's `hover` (Herdr's TextView takes it; no field of its own):
    // themes/threads.json sets it to 8% white (the person picked it with a tuning panel, 2026-12-12),
    // so code reads as a soft grey pill on any background.
    codeInline: "#ffffff14",
    // The chosen row (the theme's `selected`) stays brighter than one under the pointer (`hover`):
    // 11% white over 8% (picked with the same panel). The border stays 9% (`line`); nothing relies on
    // the two being the same.
    selected: "#ffffff1c",
  },
  // Design spec v1: five corners (xs 4 a small tag, sm 8 a chip / button / row, md 12 a card / menu /
  // code block, lg 16 the box / a message bubble, full a round button / pill), four text sizes as
  // shares of the chat control size, space in 4 px steps, two border whites.
  radius: { xs: 4, sm: 8, md: 12, lg: 16, full: 9999, card: 12, row: 8, menuRow: 8, seg: 8, segCell: 8, pill: 9999, cell: 9999 },
  type: { body: 1, ui: 0.93, meta: 0.86, tiny: 0.8 },
  reading: {
    latin: "Segoe UI", cjk: "Noto Sans TC", code: "Consolas", codeSize: 12, tool: "JetBrains Mono",
    size: 14, weight: 400, cjkWeight: 400, leading: 1.6, gap: 14, width: 768, inset: 16,
    // Match the middle of the stroke brightness distribution with Windows subpixel text.
    text: "#f3f3f3", canvas: "#181818", bubble: "#2f2f2f",
  },
  width: { pop: 300, popWide: 320, effort: 270 },   // a chip's card: as wide as its content needs
  size: {
    row: 32,                  // a card's row, a menu's row (at 14 px text)
    mark: 16,                 // a row's leading icon
    segCell: 26,              // a segmented row's cell
    cellW: 32, cellH: 24,     // the switch's cells
  },
  space: { row: 8, rowX: 8, menuX: 12, cardPad: 4, cellGap: 2 },
  motion: {
    fade: { duration: Math.round(150 * CUBIC), easing: "ease-out" },   // a menu, a card: in
    rise: 6,                                                           // px a new row or panel rises
    pop: { response: 280, damping: 0.9 },                              // that rise, sprung
    thumb: { response: 240, damping: 0.86 },                           // the switch's block
  },
};
