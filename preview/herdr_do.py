"""Things only a mod can do, done by a temporary mod (zz-preview) that runs once and closes:

    python preview/herdr_do.py grouped true|false   the sidebar grouped by space, or by recency
    python preview/herdr_do.py files <path> [line]  Threads Files over the window, showing a file;
                                                    its recent files become the demo's (yours show
                                                    there: save them with 'get threads.file.recent'
                                                    first and put them back with 'set')
    python preview/herdr_do.py new <space-id>       New tab in a space, Claude Code and Codex picked
    python preview/herdr_do.py space <query>        New space on this computer, <query> typed in its
                                                    folder search
    python preview/herdr_do.py restore              put back what 'new' patched (runs install.ps1)
    python preview/herdr_do.py close                close every overlay
    python preview/herdr_do.py get <key>            a shared value (JSON), to put it back afterwards
    python preview/herdr_do.py set <key> <json>     put one back

'new' and 'space' patch the installed threads-new so it opens with two agents picked (Shift+click
is not kept anywhere) or a search typed; 'restore' reinstalls the layout, which undoes it. The repository is not changed.
"""
import json
import shutil
import subprocess
import sys
import time

from common import DEMO, HERDR, REPO, do, sh, shared_value, write

MOD = HERDR / "mods" / "zz-preview"


def run_js(body):
    """Runs body (JS, with setShared/openOverlay at hand) once in a mod of its own."""
    write(MOD / "mod.json", '{ "place": "none", "title": "zz preview", "overlay": { "kind": "popup", "width": 8, "height": 8 } }\n')
    write(MOD / "main.js", f"""// Temporary (preview/herdr_do.py): runs once, then closes and is removed.
import {{ View, div }} from "gpui-kit";
import {{ setShared, openOverlay, closeOverlay, props, checking }} from "herdr";
export default class ZzPreview extends View {{
  init(_p, cx) {{
    if (checking()) return;
    {body}
    cx.timer.after(50, () => closeOverlay(props()?.overlay));
  }}
  render() {{ return div(); }}
}}
""")
    sh("herdr-app", "check", str(MOD))
    do("mod.open", {"name": "zz-preview"})
    time.sleep(2)
    shutil.rmtree(MOD, ignore_errors=True)


def close():
    for _ in range(5):
        do("overlay.close", {})


def patch_new():
    p = HERDR / "mods" / "threads-new" / "main.js"
    b = p.read_text(encoding="utf-8")
    for old, new in [("this.agent = last.agent ?? TERMINAL;", "this.agent = props()?.demoAgent ?? last.agent ?? TERMINAL;"),
                     ("this.extra = new Set();", "this.extra = new Set(props()?.demoExtra ?? []);"),
                     ('if (this.mode === "space") this.addProject(cx);',
                      'if (this.mode === "space") this.addProject(cx);\n    if (p.demoQuery) cx.timer.after(800, (cx) => { this.folder.set_value(p.demoQuery); this.folderChanged(cx); cx.notify(); });')]:
        if new not in b:
            if b.count(old) != 1:
                raise SystemExit(f"threads-new changed: can't find {old!r}; update herdr_do.py")
            b = b.replace(old, new)
    p.write_bytes(b.encode("utf-8"))


def main(a):
    cmd = a[0] if a else ""
    if cmd == "grouped":
        run_js(f'setShared("threads.grouped", {json.dumps(a[1] == "true")});')
    elif cmd == "files":
        line = int(a[2]) if len(a) > 2 else 1
        path = a[1].replace("\\", "/")
        f = json.dumps({"path": path, "line": line, "on": None, "from": None})
        folder = path.rsplit("/", 1)[0]
        recent = json.dumps([{"path": f"{folder}/{n}", "on": None, "line": None} for n in ("cart.js", "tax.js", "server.js", "products.js")]
                            + [{"path": str(DEMO / "acme-store" / "README.md").replace("\\", "/"), "on": None, "line": None}])
        run_js(f'setShared("threads.file.recent", {recent}); setShared("threads.file", {{ ...{f}, at: Date.now() }}); '
               'openOverlay({ mod: "threads-files", kind: "dialog", width: 0.86, height: 0.84 });')
    elif cmd == "new":
        patch_new()
        sh("herdr-app", "check", str(HERDR / "mods" / "threads-new"))
        props = json.dumps({"space": a[1], "demoAgent": "claude", "demoExtra": ["codex"]})
        run_js(f'openOverlay({{ mod: "threads-new", kind: "dialog", frame: "none", width: 560, props: {props} }});')
    elif cmd == "space":
        patch_new()
        sh("herdr-app", "check", str(HERDR / "mods" / "threads-new"))
        props = json.dumps({"add": True, "machine": "", "demoQuery": a[1]})
        run_js(f'openOverlay({{ mod: "threads-new", kind: "dialog", frame: "none", width: 560, props: {props} }});')
    elif cmd == "restore":
        subprocess.run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(REPO / "install.ps1")], check=True)
    elif cmd == "close":
        close()
    elif cmd == "set":
        run_js(f"setShared({json.dumps(a[1])}, {a[2]});")
    elif cmd == "get":
        print(json.dumps(shared_value(a[1])))
    else:
        print(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
