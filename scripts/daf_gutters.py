# Column gutters of a daf scan, per horizontal band: where the white vertical gaps between columns are.
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert("L")
W, H = im.size
ink = im.point(lambda v: 255 if v < 140 else 0)          # white = ink
band = int(sys.argv[2]) if len(sys.argv) > 2 else 120
for y0 in range(0, H, band):
    row = list(ink.crop((0, y0, W, min(H, y0 + band))).resize((W, 1), Image.BOX).getdata())
    gaps, start = [], None
    for x, v in enumerate(row):
        if v < 2:                                         # essentially no ink in this pixel column
            if start is None: start = x
        else:
            if start is not None and x - start >= 18: gaps.append((start, x))
            start = None
    inner = [g for g in gaps if g[0] > 200 and g[1] < W - 200]
    if any(v > 4 for v in row): print(y0, " ".join(f"{a}-{b}" for a, b in inner))
