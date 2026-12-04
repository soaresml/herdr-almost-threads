"""Takes your own things out of a shot whose sidebar lists them among the demo's (the Tabs view and
the Bots list mix them; the Spaces view needs only render.py --paint).

    python preview/clean.py <in.png> <out.png> [--cut y0,y1 ...] [--tab x0,x1] [--digit dst src]

--cut removes a band of the sidebar (a row of yours: a bot, a tab) and moves what is under it up,
down to the footer's border (--footer, 1069 in an 1800 x 1125 shot). Give rows bottom first.
--tab removes a tab of yours from the tab strip (its x range) and moves the ones after it left.
--digit "x0,y0,x1,y1 x0,y0,x1,y1" swaps a digit (a section's count that counted your row) for
another glyph from the same shot (the footer's version has a 1), drawn in the first one's colour.
Boxes are in the shot's pixels; read them from the shot.
"""
import argparse

from PIL import Image

SIDEBAR = (12, 12, 14)  # the threads theme's chrome
TABS_H, TABS_END = 66, 1200  # the tab strip's height and how far right to move tabs


def box(s):
    return tuple(int(v) for v in s.split(","))


def cut(im, y0, y1, side, foot):
    im.paste(im.crop((0, y1, side, foot)), (0, y0))
    im.paste(Image.new("RGB", (side, y1 - y0), SIDEBAR), (0, foot - (y1 - y0)))


def cut_tab(im, x0, x1):
    bg = im.getpixel((1100, 30))
    im.paste(im.crop((x1, 0, TABS_END, TABS_H)), (x0, 0))
    im.paste(Image.new("RGB", (x1 - x0, TABS_H), bg), (TABS_END - (x1 - x0), 0))


def ink(px, b):
    """A glyph's box inside b, its background, and its strongest colour."""
    bg = px[b[0], b[1]]
    pts = [(x, y) for x in range(b[0], b[2]) for y in range(b[1], b[3]) if sum(abs(px[x, y][i] - bg[i]) for i in range(3)) > 24]
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    top = max(pts, key=lambda p: sum(abs(px[p][i] - bg[i]) for i in range(3)))
    return (min(xs), min(ys), max(xs) + 1, max(ys) + 1), bg, px[top]


def swap_digit(im, dst, src):
    px = im.load()
    (dx0, dy0, dx1, dy1), dbg, dcol = ink(px, dst)
    (sx0, sy0, sx1, sy1), sbg, scol = ink(px, src)
    for x in range(dx0 - 1, dx1 + 1):
        for y in range(dy0 - 1, dy1 + 1):
            px[x, y] = dbg
    w, h = sx1 - sx0, sy1 - sy0
    span = max(1, max(abs(scol[i] - sbg[i]) for i in range(3)))
    for x in range(w):
        for y in range(h):
            p = px[sx0 + x, sy0 + y]
            t = min(1.0, max(abs(p[i] - sbg[i]) for i in range(3)) / span)
            px[dx1 - w + x, dy1 - h + y] = tuple(round(dbg[i] + (dcol[i] - dbg[i]) * t) for i in range(3))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("src"); ap.add_argument("out")
    ap.add_argument("--cut", action="append", default=[], type=box)
    ap.add_argument("--tab", type=box)
    ap.add_argument("--digit", nargs=2, type=box)
    ap.add_argument("--side", type=int, default=364)
    ap.add_argument("--footer", type=int, default=1069)
    a = ap.parse_args()
    im = Image.open(a.src).convert("RGB")
    if a.digit:  # before the cuts move it
        swap_digit(im, *a.digit)
    if a.tab:
        cut_tab(im, *a.tab)
    for y0, y1 in a.cut:
        cut(im, y0, y1, a.side, a.footer)
    im.save(a.out)
    print("Saved", a.out)


if __name__ == "__main__":
    main()
