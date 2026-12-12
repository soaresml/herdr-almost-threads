"""Lays out terminal-chat/preview.png (1600 x 1000) from poster/chat.html. No Herdr needed: the
window in it is poster/chat-window.png (how to shoot it again: preview/README.md); the box and the
Chat | Terminal switch are drawn in the page.

    python preview/chat_poster.py [--out <file>]

The soft light behind the window and the window's big shadow are worked out here as a picture
(poster/chat-bg.png) rather than as CSS gradients and box-shadows: on a dark background a wide,
faint CSS gradient has only a dozen 8-bit steps and the browser doesn't dither, so it shows as
rings. Here each light is a Gaussian, the shadow a blurred rectangle, all in floating point, with
triangular dither before rounding.

Needs Pillow, NumPy, and Chrome or Edge (headless). The page's fonts come from Google Fonts: the
browser is given time to load them before the picture is taken.
"""
import argparse
import shutil
import subprocess
import tempfile
from math import sqrt
from pathlib import Path

import numpy as np
from PIL import Image

from common import HERE, REPO
from render import browser


W, H = 1600, 1000
BASE = (31, 30, 29)                                  # #1f1e1d
# Lights, in order: centre, radii, colour, strength (each falls off as exp(-2.6 r^2)).
LIGHTS = [((800, 760), (900, 520), (217, 119, 87), 0.16),     # warm, low
          ((800, 40), (560, 330), (240, 226, 210), 0.10),     # the top light on the title
          ((800, 360), (720, 230), (217, 119, 87), 0.26)]     # warm, over the window's top edge
# Shadows: a box in the page, blurred by sigma (a CSS blur of b px is sigma b/2), moved down,
# strength. The window (chat.html .win): its wide shadow and its close one; the switch (.sw): its
# wide one (its close one stays in the page: the switch is see-through, the shadow mustn't show in it).
SHADOWS = [((250, 300, 1350, 1020), 70, 50, 0.55),
           ((250, 300, 1350, 1020), 15, 12, 0.35),
           ((1380, 298, 1502, 350), 22, 18, 0.35)]


def background(path, seed=7):
    """The page's background as a picture: lights and the window's shadow, dithered."""
    from math import erf
    y, x = np.mgrid[0:H, 0:W].astype(np.float64) + 0.5
    img = np.empty((H, W, 3)); img[:] = BASE
    for (cx, cy), (rx, ry), color, a in LIGHTS:
        k = a * np.exp(-2.6 * (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2))
        img = img * (1 - k[..., None]) + np.array(color, float) * k[..., None]
    verf = np.vectorize(erf)
    for (l, t, r, b), sigma, drop, shade in SHADOWS:
        s = sigma * sqrt(2)
        cover = 0.25 * (verf((x[0] - l) / s) - verf((x[0] - r) / s))[None, :] \
            * (verf((y[:, 0] - t - drop) / s) - verf((y[:, 0] - b - drop) / s))[:, None]
        img = img * (1 - shade * cover[..., None])
    rng = np.random.default_rng(seed)
    noise = rng.random(img.shape) + rng.random(img.shape) - 1    # triangular, one step either way
    Image.fromarray(np.clip(np.round(img + noise), 0, 255).astype(np.uint8)).save(path, optimize=True)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", default=str(REPO / "terminal-chat" / "preview.png"))
    a = ap.parse_args()
    work = Path(tempfile.mkdtemp(prefix="chat-preview-"))
    background(HERE / "poster" / "chat-bg.png")
    for f in ("chat.html", "chat-window.png", "chat-bg.png"):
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
