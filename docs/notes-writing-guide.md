# Writing the Otzar's daf notes (Flow per amud, Foundations per perek)

These are Otzar Shalhevet's own study notes. They are written fresh from the Gemara itself.

## Sources (only these)
- Sefaria's public API: the Hebrew, the William Davidson English, and Steinsaltz on Sefaria (to check your understanding).
  - `https://www.sefaria.org/api/v3/texts/<Tractate>.<daf>?version=hebrew&version=english`
  - `https://www.sefaria.org/api/v3/texts/Steinsaltz%20on%20<Tractate>.<daf>?version=english`
  - Perakim: `https://www.sefaria.org/api/index/<Tractate>` → `alts.Chapters.nodes[]` (`wholeRef`, `heTitle`); perek numbers are 1-based in that order.
- Never open or read talmud.dev or any other site's summaries or notes. Write everything in your own words.
- Keep tool output lean: print only what you need, never whole API responses.

## Flow — one file per amud: `data/notes/flow/<Tractate_with_underscores>-<daf>.json`
```json
{
  "ref": "Arakhin 14a",
  "summary": "2–3 plain sentences: what the amud is about and where it lands (say if it continues from/into the next amud).",
  "steps": [
    { "type": "q|a|c|p|n", "he": "short quote copied exactly from the Hebrew of the daf (≤12 words, no nikud, no HTML)", "en": "one clear sentence in your own words", "refTo": null }
  ],
  "machlokes": null
}
```
- Types: `q` question · `a` answer / resolution · `c` challenge / objection / contradiction · `p` proof / support (a baraita or verse brought as support) · `n` statement / teaching / Mishnah.
- 5–12 steps per amud, in the Gemara's real order. Merge small moves; never skip a real one.
- `refTo`: the 1-based number of the earlier step this one answers or challenges; `null` when it simply follows the step before it.
- `machlokes`: only when the amud has a clear dispute worth tabling:
  `{ "title": "short name", "cols": ["Opinion A", "Opinion B"], "rows": [{ "label": "case or question", "cells": ["A's view", "B's view"] }], "ruling": ["outcome for A's column, or 'Not decided'", "…"] }`
  Keep cells to a few words. Up to 4 columns.
- Aggadic amudim are fine: the steps can be teachings (`n`) and supports (`p`).

## Foundations — one file per perek: `data/notes/foundations/<Tractate_with_underscores>-perek-<N>.json`
```json
{ "tractate": "Arakhin", "perek": 3, "name": "Hebrew perek name", "terms": [ { "he": "term as it appears in the Gemara", "en": "short English name", "explain": "2–3 plain sentences a beginner needs" } ] }
```
- 6–10 terms: the concepts, institutions and technical terms someone must know to learn this perek. Not every word.
- Write a perek's Foundations only if the file doesn't exist yet AND the perek starts inside your range (so two writers never write the same perek). Read the perek's opening Mishnah and enough of it to choose well.

## Accuracy
- Every step must match what the Gemara says. Check the Hebrew and the English.
- Read every segment's English in full, never cut off. If a passage is long, read it in pieces; a step written from a cut-off passage isn't acceptable.
- `he` quotes are copied exactly from Sefaria's Hebrew (strip nikud and HTML).
- Don't invent rulings. If the Gemara doesn't decide, say "Not decided".
- When a table cell is inferred rather than stated, keep it cautious and mention it in your report.

## Working
- Writers share one scratch folder: name any helper script or temp file after your range (e.g. `keritot-14a-28b-helper.py`), and never write into `data/notes` outside your range.
- Skip any amud whose file already exists. Write each file as soon as it's done (so work is never lost).
- After writing, run `python3 tools/notes-check.py <files…>` and fix anything it reports.
- Don't change code. Don't commit or push.
- Report briefly at the end: files written, amudim skipped and why, anything you were unsure about.
