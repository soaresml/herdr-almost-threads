"""The demo the previews show: three spaces on top of the sidebar, a real Claude Code (Haiku)
working in acme-store with a Codex tab beside it, and a tree of fake sub-agents under Claude
(Claude, Codex, Gemini and OpenCode ones).

    python preview/demo.py up     start it (needs demo_projects.py first; Claude and Codex logged in)
    python preview/demo.py down   end and remove everything it started

Claude and Codex are real so the terminal shows real work; the rest are fake agents
(fake-agent.ps1) that only report a state and a title. First-run prompts are answered:
Claude's folder trust with yes, Codex's hook review with "Continue without trusting".
"""
import json
import sys
import time

from common import DEMO, HERE, HERDR, STATE, do, sh

FAKE = str(HERE / "fake-agent.ps1")
CLAUDE_SETTINGS = str(HERDR / "mods" / "threads-new" / "fullscreen.json")


def claude():
    return ["claude", "--settings", CLAUDE_SETTINGS, "--model", "haiku"]


def codex():
    return ["codex", "--no-daemon", "-s", "workspace-write", "-a", "never"]


def fake(state, title, app):
    return ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", FAKE,
            "-state", state, "-title", title, "-app", app]


def screen(t):
    return sh("hc", "read", t).stdout


def settle(t):
    """Answers a first-run prompt if one shows, until the agent works."""
    for _ in range(40):
        time.sleep(1)
        s, low = screen(t), screen(t).lower()
        if "trust this folder" in low:
            sh("hc", "keys", t, "enter")
        elif "hooks need review" in low:
            sh("hc", "keys", t, "down"); sh("hc", "keys", t, "down"); sh("hc", "keys", t, "enter")
        elif "esc to interrupt" in low or "working" in low:
            return "working"
    return "no answer"


def status(t):
    for k in json.loads(sh("hc", "ls", "--json").stdout or "{}").get("terminals", []):
        if k.get("address") == t:
            return k.get("status")
    return None


SUBS = [  # parent (None: Claude), name, state, title, app
    (None, "stock-api", "working", "Wire the stock check into the cart API", "claude-code"),
    ("stock-api", "stock-api-review", "idle", "Review: stock check covers back-orders", "codex"),
    (None, "tax-rules", "blocked", "Pick the tax table for EU shipping", "claude-code"),
    (None, "checkout-ui", "done", "Checkout form with address autocomplete", "claude-code"),
    ("checkout-ui", "checkout-ui-review", "working", "Review: form errors read well on mobile", "codex"),
    ("checkout-ui", "checkout-ui-tests", "idle", "Playwright tests for the checkout form", "claude-code"),
    (None, "perf-check", "idle", "Bundle size before and after", "codex"),
    # Not only Claude and Codex: any agent Herdr knows can be a sub-agent.
    (None, "docs-check", "working", "Check the API docs match the new route", "gemini"),
    ("checkout-ui", "a11y-pass", "working", "Accessibility pass on the checkout form", "opencode"),
]


def up():
    if STATE.exists():
        raise SystemExit(f"A demo is already up ({STATE}): run 'demo.py down' first.")
    acme, docs, design = (str(DEMO / n) for n in ("acme-store", "docs-site", "design-system"))
    st = {"spaces": [], "subs": {}}
    lead = do("space.new", {"folder": acme, "argv": claude(), "focus": False, "task":
        "Add a checkout step to this shop: a checkout(cart) function in src/checkout.js that validates "
        "stock and returns an order with tax, a POST /checkout route in src/server.js, and tests. Keep it small. "
        "Don't start the server (the tests are enough) and don't offer to commit."})
    st["spaces"].append(lead["space"]); st["lead"] = lead
    STATE.write_text(json.dumps(st), encoding="utf-8")
    print("claude", lead["terminal"], settle(lead["terminal"]))
    cx = do("tab.new", {"space": lead["space"], "folder": acme, "argv": codex(), "focus": False, "task":
        "Find why total() in src/cart.js can return a wrong value for fractional prices, fix it with integer cents, and add a test."})
    print("codex", cx["terminal"], settle(cx["terminal"]))
    d = do("space.new", {"folder": docs, "argv": claude(), "focus": False, "task":
        "Read README.md and pages/start.md and reply in two short sentences what this docs site covers. Do not edit files."})
    st["spaces"].append(d["space"])
    print("docs", d["terminal"], settle(d["terminal"]))
    g = do("space.new", {"folder": design, "argv": fake("blocked", "Migrate buttons to design tokens", "claude-code"), "focus": False})
    do("tab.new", {"space": g["space"], "folder": design, "argv": fake("working", "Audit color contrast in dark mode", "codex"), "focus": False})
    st["spaces"].append(g["space"])
    for i, sp in enumerate(st["spaces"]):
        do("space.move", {"id": sp, "index": i + 1})
    STATE.write_text(json.dumps(st), encoding="utf-8")
    for parent, name, state, title, app in SUBS:
        under = st["subs"][parent] if parent else lead["terminal"]
        r = sh("hc", "run", "--bg", "--keep", "--json", "--no-notify", "--parent", under, "--name", name,
               "--cwd", acme, "--", *fake(state, title, app))
        k = json.loads(r.stdout or "{}")
        st["subs"][name] = k.get("address") or k.get("terminal")
    STATE.write_text(json.dumps(st), encoding="utf-8")
    print("Waiting for Claude to finish (up to 5 minutes)...")
    for _ in range(100):
        if status(lead["terminal"]) in ("idle", "done"):
            break
        time.sleep(3)
    do("tab.select", {"id": lead["tab"]})
    print("Demo up. Claude:", status(lead["terminal"]))


def down():
    st = json.loads(STATE.read_text(encoding="utf-8")) if STATE.exists() else {"spaces": [], "subs": {}}
    for t in st["subs"].values():
        if t:
            do("terminal.kill", {"terminal": t})
    for sp in st["spaces"]:
        do("space.close", {"id": sp, "confirmed": True})
    time.sleep(2)
    # Their records (hc ls --all) too: anything that ran in the demo folder and has ended.
    for k in json.loads(sh("hc", "ls", "--all", "--json").stdout or "{}").get("terminals", []):
        if "threads-demo" in str(k.get("cwd")) and k.get("state") != "live":
            sh("hc", "rm", k["address"])
    STATE.unlink(missing_ok=True)
    print("Demo down.")


if __name__ == "__main__":
    {"up": up, "down": down}.get(sys.argv[1] if len(sys.argv) > 1 else "", lambda: print(__doc__))()
