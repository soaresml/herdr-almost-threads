"""Lays out terminal-chat/preview.png (1600 x 1000) from poster/chat.html. No Herdr needed: the
window in it is poster/chat-window.png (how to shoot it again: preview/README.md); the box and the
Chat | Terminal switch are drawn in the page.

    python preview/chat_poster.py [--out <file>]

Needs Pillow, and Chrome or Edge (headless). The page's fonts come from Google Fonts: the browser
is given time to load them before the picture is taken.
"""
import argparse
import shutil
import subprocess
import tempfile
from pathlib import Path

from PIL import Image

from common import HERE, REPO
from render import browser


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", default=str(REPO / "terminal-chat" / "preview.png"))
    a = ap.parse_args()
    work = Path(tempfile.mkdtemp(prefix="chat-preview-"))
    for f in ("chat.html", "chat-window.png"):
        shutil.copy(HERE / "poster" / f, work / f)
    subprocess.run([browser(), "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1",
                    "--window-size=1600,1000", "--virtual-time-budget=10000", f"--screenshot={work / 'out.png'}",
                    (work / "chat.html").as_uri()], capture_output=True)
    if not (work / "out.png").exists():
        raise SystemExit("The browser made no picture")
    Image.open(work / "out.png").convert("RGB").save(a.out, optimize=True)
    shutil.rmtree(work, ignore_errors=True)
    print("Saved", a.out)


if __name__ == "__main__":
    main()
