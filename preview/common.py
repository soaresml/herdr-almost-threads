"""Shared helpers for the preview scripts: where things are, and how to talk to Herdr."""
import json
import os
import shutil
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent
HOME = Path.home()
HERDR = Path(os.environ.get("HERDR_APP_HOME") or HOME / ".config" / "herdr-app")
DEMO = HOME / "threads-demo"  # the demo projects; nothing of yours is shown
STATE = DEMO / ".preview.json"  # what demo.py made, for demo.py down


def exe(name):
    path = shutil.which(name)
    if not path:
        raise SystemExit(f"{name} is not on PATH")
    return path


def sh(*args, check=False):
    r = subprocess.run([exe(args[0]), *args[1:]], capture_output=True, text=True, encoding="utf-8")
    if check and r.returncode != 0:
        raise SystemExit(f"{' '.join(args)} failed: {r.stderr.strip()}")
    return r


def do(cmd, args=None):
    """herdr-app do <cmd> <json>, its answer as JSON."""
    r = sh("herdr-app", "do", cmd, json.dumps(args or {}))
    try:
        return json.loads(r.stdout or "{}")
    except json.JSONDecodeError:
        return {}


def shot(path):
    sh("herdr-app", "shot", str(path), check=True)
    return Path(path)


def errors():
    return json.loads(sh("herdr-app", "status").stdout or "{}").get("errors", [])


def shared_value(key):
    """A shared value as Herdr saved it (shared.json)."""
    try:
        return json.loads((HERDR / "shared.json").read_text(encoding="utf-8")).get(key)
    except FileNotFoundError:
        return None


def write(path, text):
    """UTF-8 without BOM, CRLF, as the repository's files are."""
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    Path(path).write_text(text.replace("\r\n", "\n"), encoding="utf-8", newline="\r\n")
