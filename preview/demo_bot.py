"""The demo bots the previews show (herdr-claude-bot), and their demo memories.

    python preview/demo_bot.py up     make them (after demo.py up: their work names its sub-agents)
    python preview/demo_bot.py down   remove them, their Claude folders and the demo memories

"Store Lead" has six work items in acme-store and docs-site, and memories of its own and of two
projects; "Docs Keeper" is only there so the sidebar lists two bots. Start them from the sidebar
(or herdr_do.py set herdr-claude-bot.open) and answer Claude's folder trust once each.
Nothing of yours is touched: memory files go only where it records them, and only those go.
"""
import json
import re
import shutil
import sys
from pathlib import Path

from common import DEMO, HOME

BOTS = HOME / ".herdr-claude-bot" / "bots"
LEAD, DOCS = "shp7ld", "dcs4kp"
P = {n: (DEMO / n).as_posix() for n in ("acme-store", "docs-site", "design-system")}
RECORD = DEMO / ".preview-bot.json"  # what 'up' wrote, for 'down'


def claude_dir(folder):
    return HOME / ".claude" / "projects" / re.sub(r"[^A-Za-z0-9]", "-", str(folder).replace("\\", "/"))


def w(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8", newline="\r\n")


def work(bot, n, title, status, project, workers, waiting="", question="", options=(), result=""):
    s = f"---\nid: {n}\ntitle: {title}\nstatus: {status}\nproject: {project}\nworkers: [{', '.join(workers)}]\nwaiting_for: {waiting}\n---\n"
    if question:
        s += "## Question\n" + question + "\n" + "".join(f"- {o}\n" for o in options)
    if result:
        s += "## Result\n" + result + "\n"
    w(bot / "work" / f"{n:03d}-{re.sub(r'[^a-z0-9]+', '-', title.lower()).strip('-')[:30]}.md", s)


MEMORIES = [  # whose (None: the bot), name, description, type, modified, text
    (None, "plan-before-code", "Talk the plan through before handing out code changes", "feedback", "2026-12-04T11:20:00.000Z",
     "Agree on the plan with the person before any sub-agent changes code.\n\n**Why:** they want to steer the approach first."),
    (None, "one-repo-one-agent", "Never two sub-agents in one repo without separate worktrees", "feedback", "2026-12-03T16:00:00.000Z",
     "Two sub-agents in one repository each get a git worktree."),
    (None, "ask-before-push", "Ask before any push or pull request", "feedback", "2026-12-02T09:00:00.000Z", "Push and PRs wait for a yes."),
    ("acme-store", "money-in-cents", "Money is stored as integer cents, never floats", "project", "2026-12-04T11:40:00.000Z",
     "All prices and totals are integer cents.\n\n**Why:** 0.1 + 0.2 bugs in totals.\n**How to apply:** convert at the edges only."),
    ("acme-store", "tests-with-node", "Run tests with node --test, not jest", "project", "2026-12-04T10:10:00.000Z",
     "The repo uses the built-in test runner."),
    ("acme-store", "eu-vat-open", "EU VAT handling is still open", "project", "2026-12-03T15:00:00.000Z",
     "Waiting on the person's choice of tax table."),
    ("docs-site", "docs-tone", "Docs use short sentences and second person", "project", "2026-12-04T08:30:00.000Z",
     "Write to the reader as you."),
]


def up():
    lead, docs = BOTS / LEAD, BOTS / DOCS
    if lead.exists() or docs.exists():
        raise SystemExit("The demo bots are there already: run 'demo_bot.py down' first.")
    w(lead / "CLAUDE.md", "# Store Lead\n\nRuns the acme shop's work: plans it, hands it to sub-agents and checks it.\n\n## Projects\n\n"
      + "".join(f"- {p}\n" for p in P.values()) + "\n## Limits\n\n- At most 4 sub-agents at once.\n")
    w(lead / "bot.json", json.dumps({"name": "Store Lead", "avatar": "09", "color": "#b391f2"}, indent=2) + "\n")
    a = P["acme-store"]
    work(lead, 1, "Pick the tax table for EU shipping", "needs_you", a, ["tax-rules"],
         question="EU orders need VAT. Which table should checkout use?",
         options=["Per country (OSS rates)", "One flat 20%", "Ask me per order"])
    work(lead, 2, "Stock check in the cart API", "working", a, ["stock-api"])
    work(lead, 3, "Checkout form with address autocomplete", "working", a, ["checkout-ui", "a11y-pass"])
    work(lead, 4, "Release notes for 1.4", "waiting", P["docs-site"], [], waiting="the stock check (2) first")
    work(lead, 5, "Bundle size before and after", "done", a, ["perf-check"],
         result="Bundle went from 212 kB to 188 kB (gzip 61 to 54).\nChecked with npm run build on main and on the branch.")
    work(lead, 6, "Fix fractional cart totals", "done", a, ["cart-fix"],
         result="total() now adds integer cents; a test covers 0.1 + 0.2.\nnpm test passes.")
    w(docs / "CLAUDE.md", f"# Docs Keeper\n\nKeeps the docs in step with the code.\n\n## Projects\n\n- {P['docs-site']}\n\n## Limits\n\n- At most 2 sub-agents at once.\n")
    w(docs / "bot.json", json.dumps({"name": "Docs Keeper", "avatar": "04", "color": "#5fd08a"}, indent=2) + "\n")
    (docs / "work").mkdir(exist_ok=True)
    files, folders = [], []
    for whose, name, desc, kind, at, text in MEMORIES:
        mem = claude_dir(lead if whose is None else DEMO / whose) / "memory"
        if not mem.exists():
            folders.append(str(mem))
        index = mem / "MEMORY.md"
        if not index.exists():
            files.append(str(index))
            w(index, "")
        w(mem / f"{name}.md", f"---\nname: {name}\ndescription: {desc}\nmetadata:\n  type: {kind}\n  modified: {at}\n---\n\n{text}\n")
        files.append(str(mem / f"{name}.md"))
        with index.open("a", encoding="utf-8", newline="\r\n") as f:
            f.write(f"- [{name}]({name}.md) — {desc}\n")
    RECORD.write_text(json.dumps({"files": files, "folders": folders}), encoding="utf-8")
    print("Demo bots made: Store Lead and Docs Keeper.")


def down():
    for b in (LEAD, DOCS):
        shutil.rmtree(BOTS / b, ignore_errors=True)
        shutil.rmtree(claude_dir(BOTS / b), ignore_errors=True)  # their memory and conversations
    rec = json.loads(RECORD.read_text(encoding="utf-8")) if RECORD.exists() else {"files": [], "folders": []}
    for f in rec["files"]:
        if "/.claude/projects/" in f.replace("\\", "/") and "/memory/" in f.replace("\\", "/"):
            Path(f).unlink(missing_ok=True)
    for d in rec["folders"]:
        if Path(d).exists() and not any(Path(d).iterdir()):
            Path(d).rmdir()
    RECORD.unlink(missing_ok=True)
    print("Demo bots removed.")


if __name__ == "__main__":
    {"up": up, "down": down}.get(sys.argv[1] if len(sys.argv) > 1 else "", lambda: print(__doc__))()
