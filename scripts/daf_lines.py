# Text lines inside a region of a daf scan: rows of ink separated by white gaps.
# usage: daf_lines.py scan.png x0 x1 y0 y1
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert("L")
x0, x1, y0, y1 = map(int, sys.argv[2:6])
ink = im.crop((x0, y0, x1, y1)).point(lambda v: 255 if v < 140 else 0)
prof = list(ink.resize((1, y1 - y0), Image.BOX).getdata())   # 0..255 ink share per row
TH = int(sys.argv[6]) if len(sys.argv) > 6 else 3
on = [v > TH for v in prof]
bands, s = [], None
for i, b in enumerate(on + [False]):
    if b and s is None: s = i
    if not b and s is not None:
        if i - s >= 4: bands.append([s, i])
        s = None
# merge bands split by tiny gaps (diacritics, descenders)
m = []
for b in bands:
    if m and b[0] - m[-1][1] < 6: m[-1][1] = b[1]
    else: m.append(b)
hs = sorted(b[1] - b[0] for b in m)
med = hs[len(hs) // 2] if hs else 0
print(f"{len(m)} lines, median height {med}px")
print(" ".join(f"{y0 + a}-{y0 + b}" for a, b in m))
