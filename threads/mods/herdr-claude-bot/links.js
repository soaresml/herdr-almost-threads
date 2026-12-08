// What a work item's text points to, made into links only once seen to exist: addresses at once;
// paths once listed there (absolute ones, or under the bot's folder or the item's project); commit
// hashes and PR numbers once the project is a git repository with a known web host (a commit also
// has to be on a remote branch). Checks are one program call per machine or project, at most every
// minute for the same thing, and never more than a few candidates a text; until they answer, and
// when they can't, the text stays plain. When an answer changes what shows, shared
// "herdr-claude-bot.links" moves on so the panels draw again.
import { setShared } from "herdr";
import { linkCandidates, pathPlaces, linkedHtml, gitCall, parseGit, webOf, inFlight } from "./core.js";
import { lists, run, reach, where } from "./place.js";

const AGAIN = 60000, MAX_PATHS = 24, MAX_HASHES = 12;
const paths = new Map(); // "<on>|<path>" -> { file: bool, dir: bool, at }
const repos = new Map(); // "<on>|<project>" -> { web, hashes: Set, asked: Set, at }
// What is being asked now (asked by a copy that closed, it never answers: asked again after a minute).
const busy = inFlight(60000);
const bump = () => setShared("herdr-claude-bot.links", Date.now());
const low = (p, on) => ((on ? where(on)?.windows : where(null)?.windows) ? p.toLowerCase() : p);

/** Lists the folders the places are in (and the places, for folders) in one call, then keeps which are there. */
function checkPaths(places, on) {
  const key = `${on ?? ""}|${places.join("|")}`;
  const mark = busy.begin(key);
  if (!mark) return;
  const parents = [...new Set(places.map((p) => p.replace(/\/[^/]*$/, "") || "/"))];
  lists([...parents, ...places], on).then((got) => {
    const inDir = new Map(parents.map((d, i) => [d, got[i] ? new Set(got[i].map((n) => low(n, on))) : null]));
    places.forEach((p, i) => {
      const parent = p.replace(/\/[^/]*$/, "") || "/", name = p.slice(parent.length + (parent === "/" ? 0 : 1));
      const isDir = got[parents.length + i] !== null;
      paths.set(`${on ?? ""}|${p}`, { file: !isDir && Boolean(inDir.get(parent)?.has(low(name, on))), dir: isDir, at: Date.now() });
    });
    bump();
  }).catch(() => places.forEach((p) => paths.set(`${on ?? ""}|${p}`, { file: false, dir: false, at: Date.now() })))
    .finally(() => busy.done(key, mark));
}

/** Asks a project which hashes are pushed commits and where its web pages are. */
function checkRepo(project, hashes, on) {
  const key = `${on ?? ""}|${project}`;
  const mark = busy.begin(key);
  if (!mark) return;
  (async () => {
    const w = on ? await reach(on) : where(null);
    if (!w) throw new Error("unreachable");
    const r = await run(...gitCall(project, hashes, w.windows), on, { timeout: 20000 });
    const g = parseGit(r?.stdout);
    repos.set(key, { web: webOf(g.remote), hashes: g.hashes, asked: new Set(hashes), at: Date.now() });
    bump();
  })().catch(() => repos.set(key, { web: null, hashes: new Set(), asked: new Set(hashes), at: Date.now() })).finally(() => busy.done(key, mark));
}

/** A text with what it points to: { html, open: [{ url } | { path, dir }] } once at least one link
 *  is known, else null (show it plain). `ctx`: { on, home, bases: [the bot's folder, the project],
 *  project }. Starts the checks it still needs. */
export function linked(text, ctx) {
  const found = linkCandidates(text);
  if (!found.length) return null;
  const on = ctx.on ?? null, now = Date.now(), links = [], wantPaths = [], wantHashes = [];
  const repoKey = ctx.project ? `${on ?? ""}|${ctx.project.replace(/\\/g, "/")}` : null, repo = repoKey ? repos.get(repoKey) : null;
  let places = 0;
  for (const f of found) {
    if (f.kind === "url") { links.push({ ...f, open: { url: f.value } }); continue; }
    if (f.kind === "path") {
      const tries = pathPlaces(f.value, ctx.bases, ctx.home).slice(0, 2);
      const hit = tries.map((p) => [p, paths.get(`${on ?? ""}|${p}`)]).find(([, s]) => s && (s.file || s.dir));
      if (hit) links.push({ ...f, open: { path: hit[0], dir: hit[1].dir } });
      for (const p of tries) { const s = paths.get(`${on ?? ""}|${p}`); if ((!s || now - s.at > AGAIN) && places < MAX_PATHS) { wantPaths.push(p); places++; } }
      continue;
    }
    if (!repoKey) continue;
    if (f.kind === "hash") {
      if (repo?.web && repo.hashes.has(f.value)) links.push({ ...f, open: { url: repo.web.commit(f.value) } });
      if ((!repo || !repo.asked.has(f.value) || now - repo.at > AGAIN * 2) && wantHashes.length < MAX_HASHES) wantHashes.push(f.value);
    }
    if (f.kind === "pr" && repo?.web) links.push({ ...f, open: { url: repo.web.pr(f.value) } });
  }
  if (wantPaths.length) checkPaths([...new Set(wantPaths)], on);
  const needRepo = repoKey && (wantHashes.length || !repo || now - repo.at > AGAIN * 2) && found.some((f) => f.kind === "hash" || f.kind === "pr");
  if (needRepo) checkRepo(ctx.project.replace(/\\/g, "/"), [...new Set([...(repo ? [...repo.asked] : []), ...wantHashes])].slice(0, MAX_HASHES), on);
  if (!links.length) return null;
  links.sort((a, b) => a.start - b.start);
  return { html: linkedHtml(text, links), open: links.map((l) => l.open) };
}
