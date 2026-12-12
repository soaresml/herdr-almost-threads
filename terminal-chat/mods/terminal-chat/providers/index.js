// The agents the chat can show. A provider is one agent program's adapter (claude.js says what
// each has); the chat finds the one that owns an agent's terminal. Add another program by adding
// its provider here: the chat's views, menus and composer use only what a provider gives.
import { claude } from "./claude.js";

export const PROVIDERS = [claude];

/** The provider for a terminal or agent (the first that owns any given), or null. */
export const providerOf = (...xs) => PROVIDERS.find((p) => xs.some((x) => x && p.owns(x))) ?? null;

/** Used while nothing is shown yet, for words like the box's placeholder. */
export const FIRST = PROVIDERS[0];
