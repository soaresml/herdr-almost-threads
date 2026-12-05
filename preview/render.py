"""Turns a Herdr screenshot into a repository preview (1600 x 1000), with the template in poster/.

    python preview/render.py main  <shot.png> --paint x0,y0,x1,y1 [--paint ...]
                               [--card <shot with the card.png> --card-box x0,y0,x1,y1]
    python preview/render.py files <shot.png> --crop x0,y0,x1,y1
    python preview/render.py new   <newtab.png> --crop x0,y0,x1,y1 --shot2 <newspace.png> --crop2 x0,y0,x1,y1
    python preview/render.py bot   <tasks.png> --crop x0,y0,x1,y1 --shot2 <memory.png> --crop2 x0,y0,x1,y1
    python preview/render.py ... --out <file>   elsewhere than the preview it is for

--paint fills a box with the sidebar's colour (your own spaces); --crop keeps only the box (a
dialog). 'bot' lays two crops (the Bots panel's Tasks and Memory) side by side in a Claude-like
poster (poster/claude.html); 'new' lays two (New tab and New space) side by side, points under them. --card lifts the Details card (its box, border included, in a second shot taken with it
open) out of the window, onto the empty painted part of the sidebar. Boxes are in the shot's pixels. Needs Pillow, and Chrome or Edge to lay the poster out.
"""
import argparse
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from urllib.parse import quote, urlencode

from PIL import Image, ImageDraw

from common import HERE, REPO

SIDEBAR = (12, 12, 14)  # the threads theme's chrome
PRESETS = {
    "main": {"out": REPO / "threads" / "preview.png", "query": {},
             # The lifted card: left, top and width in the poster; under it its name and key.
             "card": {"cx": 34, "cy": 628, "cw": 262, "cname": "Details card", "ckey": "Ctrl+Shift+D"}},
    "files": {"out": REPO / "threads-files" / "preview.png", "query": {
        "w": 1300, "top": 236, "kind": "A mod for any Herdr layout", "t1": "Threads", "t2": "Files",
        "sub": "Your tab\u2019s folder and the file you pick, side by side."}},
    "bot": {"out": REPO / "herdr-claude-bot" / "preview.png", "poster": "claude.html", "query": {
        "theme": "light", "layout": "pair", "kind": "A mod for Herdr App, built on Claude Code",
        "title": "Herdr *Claude Bot*", "sub": "A Claude Code that keeps going: it hands work to any agent, checks it, and remembers.",
        "box1": "300,300,460", "cap1": "Tasks", "box2": "840,300,460", "cap2": "Memory"}},
    "new": {"out": REPO / "threads-new" / "preview.png", "query": {
        "layout": "pair", "kind": "A mod for any layout", "t1": "Threads", "t2": "New Tab & Space",
        "sub": "A terminal or any agent, in a space you pick or make.", "pw": 680, "ptop": 286, "ptsy": 692,
        "points": "**Shift+click several agents** for a tab each|"
                  "**Search or paste a path** for a new space|"
                  "**Claude stays fullscreen** even if a tab closes at once"}},
}


def browser():
    for c in ("chrome", "msedge", "google-chrome", "chromium",
              r"C:\Program Files\Google\Chrome\Application\chrome.exe",
              r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
              "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"):
        p = shutil.which(c) or (c if os.path.isfile(c) else None)
        if p:
            return p
    raise SystemExit("Chrome or Edge is needed to lay out the poster")


def box(s):
    return tuple(int(v) for v in s.split(","))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("preset", choices=PRESETS)
    ap.add_argument("shot")
    ap.add_argument("--paint", action="append", default=[], type=box)
    ap.add_argument("--crop", type=box)
    ap.add_argument("--shot2")
    ap.add_argument("--crop2", type=box)
    ap.add_argument("--card")
    ap.add_argument("--card-box", type=box)
    ap.add_argument("--out")
    a = ap.parse_args()
    p = PRESETS[a.preset]
    im = Image.open(a.shot).convert("RGB")
    for b in a.paint:
        ImageDraw.Draw(im).rectangle(b, fill=SIDEBAR)
    if a.crop:
        im = im.crop(a.crop)
    work = Path(tempfile.mkdtemp(prefix="threads-preview-"))
    shutil.copy(HERE / "poster" / p.get("poster", "index.html"), work / "index.html")
    im.save(work / "shot.png")
    q = {"img": "shot.png", **p["query"]}
    if a.preset in ("bot", "new"):  # two crops: img1 and img2
        q = {**p["query"], "img1": "shot.png"}
        if a.shot2:
            Image.open(a.shot2).convert("RGB").crop(a.crop2).save(work / "shot2.png")
            q["img2"] = "shot2.png"
    if a.card:
        c = Image.open(a.card).convert("RGBA").crop(a.card_box)
        mask = Image.new("L", c.size, 0)
        radius = round(12 * c.width / 300)  # the card is 300 px wide with 12 px corners, at any scale
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, c.width - 1, c.height - 1), radius, fill=255)
        c.putalpha(mask)
        c.save(work / "card.png")
        q.update({"card": "card.png", **p["card"]})
    if p.get("split"):
        q["w"] = 860
        q["h"] = round(860 * im.height / im.width)
    out = Path(a.out) if a.out else p["out"]
    url = (work / "index.html").as_uri() + "?" + urlencode(q, quote_via=quote)
    subprocess.run([browser(), "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1",
                    "--window-size=1600,1000", "--virtual-time-budget=8000", f"--screenshot={work / 'out.png'}", url],
                   capture_output=True)
    if not (work / "out.png").exists():
        raise SystemExit("The browser made no picture")
    Image.open(work / "out.png").convert("RGB").save(out, optimize=True)
    shutil.rmtree(work, ignore_errors=True)
    print("Saved", out)


if __name__ == "__main__":
    main()
