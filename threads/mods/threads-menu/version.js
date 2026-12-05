// The layout's version and its releases on GitHub, for the update check (the sidebar footer's
// version button, the threads-update dialog). VERSION is the release tag without its "v": the
// github-release skill (.claude/skills/github-release) changes it before tagging.
import { exec, shared, setShared } from "herdr";

export const VERSION = "0.4.0";
export const REPO = "Hon-Lu/herdr-threads";
export const releaseUrl = (v) => `https://github.com/${REPO}/releases/tag/v${v}`;
const EVERY = 6 * 3600 * 1000; // the automatic check, at most this often
const RETRY = 3600 * 1000; // after a failed one

/** True when version a is above b ("0.10.0" > "0.9.1"). Anything unparsable is not newer. */
export function newer(a, b) {
  const p = (v) => String(v ?? "").replace(/^v/, "").split(/[.-]/).slice(0, 3).map(Number);
  const x = p(a), y = p(b);
  if (x.length < 3 || y.length < 3 || [...x, ...y].some(Number.isNaN)) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

/** The latest release { version, notes, date, url }, or null while the repo has none. Throws
 *  when GitHub can't be reached or won't say (offline, rate limit). One anonymous request. */
export async function latestRelease() {
  const r = await exec("curl", ["-sSL", "--max-time", "12", "-H", "Accept: application/vnd.github+json",
    `https://api.github.com/repos/${REPO}/releases/latest`], { timeout: 15000 });
  if (r.code !== 0) throw new Error(r.stderr.trim() || `curl exited with ${r.code}`);
  let j;
  try { j = JSON.parse(r.stdout); } catch { throw new Error("GitHub sent something unreadable"); }
  if (j.message === "Not Found") return null;
  const version = String(j.tag_name ?? "").replace(/^v/, "");
  if (!version) throw new Error(j.message || "GitHub didn't name a version");
  return { version, notes: j.body ?? "", date: j.published_at ?? "", url: j.html_url || releaseUrl(version) };
}

/** The last check { latest, at, ok }, shared so the footer and the dialog see the same one. */
export const lastCheck = () => shared("threads.update") ?? null;

/** Checks now and remembers it; returns the latest release (or null). Throws as latestRelease. */
export async function checkNow() {
  try {
    const latest = await latestRelease();
    setShared("threads.update", { latest, at: Date.now(), ok: true });
    return latest;
  } catch (e) {
    const l = lastCheck();
    setShared("threads.update", { latest: l?.latest ?? null, at: Date.now() - EVERY + RETRY, ok: false });
    throw e;
  }
}

/** The automatic check: when the last one is old enough. Quiet when it fails. */
export async function checkIfDue() {
  const l = lastCheck();
  if (l && Date.now() - l.at < EVERY) return;
  try { await checkNow(); } catch { /* the footer just shows no update */ }
}

/** A newer release than this one that wasn't skipped, else null (what the footer offers). */
export function available() {
  const l = lastCheck()?.latest;
  return l && newer(l.version, VERSION) && shared("threads.update.skip") !== l.version ? l : null;
}

/** What to paste to an agent to update to version v. */
export const agentMessage = (v) => `Update my Herdr layout "threads" to v${v}:\nhttps://github.com/${REPO}/tree/v${v}/threads\nInstall it the way its README says, keep my own keys, then reload it.`;

/** A release's notes as a few short lines: its list items, else its first paragraph. */
export function noteLines(md, max = 6) {
  const lines = String(md ?? "").split(/\r?\n/);
  const items = lines.filter((l) => /^\s*[-*]\s+/.test(l)).map((l) => l.replace(/^\s*[-*]\s+/, ""));
  const pick = items.length ? items : [lines.filter((l) => l.trim() && !/^\s*#/.test(l))[0] ?? ""].filter(Boolean);
  return pick.slice(0, max).map((l) => l.replace(/\*\*|__|`/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1"));
}
