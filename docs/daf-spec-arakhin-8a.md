# Daf spec — Arakhin 8a (and 8b), measured on the scan

Source: HebrewBooks scans of the Moznaim Vilna-layout Shas (`HebrewBooksOrg_36086_page_13.pdf` = 8a, `page_14.pdf` = 8b),
rendered at 4× (3656 × 5052 px) with `scripts/render-scan.swift`. All counts below were measured on the image, not estimated:
`scripts/daf_gutters.py` finds the white gutters between columns at each height, `scripts/daf_lines.py` finds each printed
line's ink core. Every line was then checked against the row grid (below). Pixel values refer to the 3656-wide render.

## The two line grids (important for rendering)

The page does **not** share one baseline grid across all columns:

| Text | Line pitch | First line (y) | Notes |
|---|---|---|---|
| Rashi, Tosafot (Rashi script) | **40.66 px** | 368 | one grid for both commentaries; "row r" below = y 368 + 40.66·r |
| Gemara (square script, larger) | **46.25 px** | 571 | its own grid; 7 Gemara lines ≈ 8 commentary rows |
| Margin works (small type) | **28.94 px** | 371 | Rabbeinu Gershom, Ein Mishpat, שינויי נוסחאות, שיטה מקובצת |

So a Gemara line and a Rashi line at "the same height" do **not** sit on the same baseline in print. Rashi and Tosafot
do share one grid with each other. The renderer must use two (three, with margins) row heights, not one.

## Column positions (x, px)

| Column | x range |
|---|---|
| Left margin (8a: Ein Mishpat / שינויי נוסחאות / שיטה מקובצת) | ~220 – 494 |
| Inner-left commentary, narrow | 529 – 970 |
| Gemara, normal width | 1028 – 1706 |
| Inner-right commentary, narrow | 1764 – 2206 |
| Right margin (8a: Rabbeinu Gershom) | 2241 – ~2520 |
| Half width (commentary above / just below the Gemara) | left 529 – 1344, right 1392 – 2206 |
| Full width (one commentary under everything) | 529 – 2206 |

## Header (y 266–328, one line)

- Centre: **אין נערכין פרק שני ערכין** (perek title + masechta).
- Daf number at the **outer** edge: 8a → **ח.** at the far left; 8b → **ח:** at the far right.
- Margin captions in the header line: 8a → "רבינו גרשום" (right), "עין משפט / נר מצוה" (left, 2 lines);
  8b → "עין משפט / נר מצוה" (right), "מסורת הש״ס" (left).

## Arakhin 8a (amud a) — Rashi on the right, Tosafot on the left

Commentary rows 0–66 (67 rows; row 0 at y 368, row 66 at y 3051).

| Rows | Tosafot (left) | Gemara (centre) | Rashi (right) |
|---|---|---|---|
| 0–3 | **half width** 529–1344 (4 lines) | — (not started) | **half width** 1392–2206 (4 lines) |
| 4 | narrow 529–970 | blank (space above Gemara line 1) | narrow 1764–2206 |
| 5–31 | narrow | **Gemara lines 1–24** (own grid, y 571 → 1635) | narrow |
| 32 | narrow | catchword **שנים** (under the Gemara) | narrow |
| 33 | narrow | blank | narrow |
| 34 | **half width** 529–1344 (its last line, ends "…תמלא פתח נדותה:") | — | **half width** 1392–2206 ("משבעה. טועה שראתה…") |
| 35 | catchword **ולא** at the far left only | — | half width ("אם באותן אחד עשר יום…") |
| 36–66 | — (Tosafot has ended) | — | **full width** 529–2206 ("נקיים: ולא יותר על י״ז…" to the end) |

Totals:
- **Gemara: 24 lines** + catchword "שנים". Block x 1028–1706, a plain rectangle on this amud (no steps).
- **Rashi: 67 lines** = 4 half-width + 30 narrow (rows 4–33) + 2 half-width (34–35) + 31 full-width (36–66).
- **Tosafot: 35 lines** = 4 half-width + 30 narrow + 1 half-width (row 34), then catchword "ולא" (row 35).
- Gemara **ends** at commentary row 31–32 (last line y 1635–1661). Rashi and Tosafot **widen at row 34**; Rashi takes the
  **full page width from row 36**.
- Inner edges: commentary is half-width above the Gemara (rows 0–3), steps in to narrow at row 4, steps out to half at
  row 34, Rashi steps out to full at row 36.

Margin notes (8a), on the 28.94 px grid, y 371 → 3130:
- Right: **Rabbeinu Gershom**, 96 lines, top to bottom (no other right-margin work on this amud).
- Left, top to bottom: **עין משפט נר מצוה** — 7 lines (entries ג, ד, ה, ו, ז; y 370–559); ornament;
  **שינויי נוסחאות** — heading + 40 lines (y 688–1829); ornament; **שיטה מקובצת** — heading + 40 lines (y 1989–3130).
- Footer: 2 full-width lines of notes (y 3146, 3175).

## Arakhin 8b (amud b) — confirmed from the scan: Rashi on the LEFT, Tosafot on the RIGHT

| Rows | Rashi (left) | Gemara (centre) | Tosafot (right) |
|---|---|---|---|
| 0–3 | **full width** 529–2206 (above everything) | — | — |
| 4 | narrow 529–970 | blank | blank |
| 5–19 | narrow | Gemara lines 1–13, normal width 1028–1706 | narrow 1764–2206; **15 lines**, ends "…לידי איסור של שלש שבועות: מאי" (row 19, short) |
| 20–33 | narrow | Gemara lines 14–25, **widened to 1028–2206** (Tosafot has ended) | — |
| 34 | narrow | catchword **קדים** | — |
| 35–65 | **full width** 529–2206 | — | — |
| 66 | catchword at the far left | — | — |

Totals:
- **Gemara: 25 lines** + catchword. **Stepped**: lines 1–13 normal width, lines 14–25 extend right to 2206 (the edge
  steps out where Tosafot ends).
- **Rashi: 66 lines** = 4 full + 31 narrow (rows 4–34) + 31 full (35–65), then catchword (row 66).
- **Tosafot: 15 lines**, narrow only (rows 5–19).
- Margins: right = עין משפט נר מצוה, then תורה אור השלם, then שינויי נוסחאות, then שיטה מקובצת;
  left = מסורת הש״ס, הגהות הב״ח, מוסף רש״י, רבינו גרשום. (Line counts per margin block: to be measured with Step 2.)

## Notes for Steps 2–3

- The Gemara grid (46.25) and the commentary grid (40.66) differ, so "one fixed row height for all three columns"
  (as the brief proposes) would not match the print; each region needs its own row height, positioned on the page.
- Catchwords (שנים, ולא, קדים…) are printed lines; the map should hold them as their own row.
- These scans are the Moznaim printing, which adds Rabbeinu Gershom, שינויי נוסחאות and שיטה מקובצת in the margins;
  the main block (Gemara / Rashi / Tosafot) follows the Vilna layout.
- Third scan for the long-Gemara check: **Kiddushin 5b** (`scans/kiddushin-5b.pdf`), still to be measured.
