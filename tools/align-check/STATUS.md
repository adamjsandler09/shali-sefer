# Line alignment: spill-over fix — status

Goal: the English shown beside a Hebrew line translates exactly that line (no words from the neighbouring line, none of its
own missing). General mechanisms only, measured on held-out data across the whole corpus; nothing may get worse.

## Setup for a fresh agent
- `.cache/` is gitignored. Recreate: `mkdir -p .cache && ln -s "<main repo>/.claude/worktrees/agent-ad273e7a8dac40d6a/.cache/sefaria" .cache/sefaria`,
  copy `list-*.json` (and `lexsegs.json` if available, else `learn.js` rebuilds it) from that worktree's `.cache/`.
- Baseline app: `git show 5eb68b6:preview/app.js > .cache/app.base.js`.
- Evaluator table: `node tools/align-check/learn.js --held --out .cache/lexeval.json` (trained on the HELD-OUT half only; the site's
  table `preview/data/lexalign.json` comes from `node tools/align-check/learn.js`, which trains on the other half).

## What the site does now (preview/app.js)
- `refineCuts`: after the clause/sentence alignment has decided which Hebrew lines form each displayed line, every English cut
  of the segment is chosen jointly by a dynamic program at word level (not only at English punctuation). Score = learned
  associations inside each line (each literal English word with its line's Hebrew, each Hebrew word's best partner in its
  line's English) + names/numbers/citations matched on both sides; soft priors: sentence-end cut 0, comma 0.25, no punctuation 0.3,
  0.02 per word moved from the punctuation-based cut; never inside brackets/quotations; with a Steinsaltz literal layer a line
  starts on a bold word (or on an explanation that follows a full stop), so explanation stays with the literal words it follows.
  Parameters `RF` (W 40, pComma .25, pNone .3, move .02, anch .6) tuned on the TRAIN half (every 4th section), user's example
  amudim excluded. ~1 ms per segment.
- `lexHeForms`: prefix-stripping now also for 3-letter words (דרב→רב) and a 4-letter truncation stem for long words.
- Table loads lazily (`lexWait`, 2.5 s cap); without it the old behaviour stands. `build.py` copies it to `site/data/`.

## Evaluation: `node tools/align-check/evalshas.js --half held --books [--worst N] [--grade N]`
Frozen evaluator (own copy of the lookup code + `.cache/lexeval.json`), conflicts/bad pairs/drift from anchors.js, display sanity,
per-line grade, per-book table, amudim with most spill-over. Arakhin 5a and Kiddushin 2a are excluded from all numbers.
`tune.sh` = parallel parameter sweep on the train half. Results: `results-heldout.txt`, `results-all-bavli.txt`.

Held-out, baseline -> now (spill = share of strong word associations whose partner sits on the neighbouring line):
| corpus | segs | spill E | spill H | conflict lines | bad pairs | drift | correct | shifted |
|---|---|---|---|---|---|---|---|---|
| Bavli (all of Shas, held-out half) | 40,740 | 7.48 -> 1.84 | 7.02 -> 1.41 | 3.41 -> 2.53 | 5.73 -> 3.98 | 0.10 -> 0.05 | 61.4 -> 69.3 | 10.3 -> 2.3 |
| Bavli (all segments; half was training) | 81,455 | 7.50 -> 1.82 | 7.02 -> 1.39 | 3.44 -> 2.54 | 5.79 -> 4.00 | 0.11 -> 0.05 | 61.3 -> 69.3 | 10.2 -> 2.3 |
| Mishnah | 2,095 | 9.67 -> 3.86 | 8.57 -> 2.93 | 2.29 -> 1.17 | 3.99 -> 1.81 | 0.05 -> 0.01 | 54.7 -> 61.0 | 10.3 -> 3.9 |
| Tanach | 11,613 | 8.00 -> 3.78 | 5.47 -> 2.11 | 2.03 -> 1.11 | 4.09 -> 2.12 | 0.03 -> 0.00 | 48.7 -> 51.6 | 5.1 -> 2.2 |
| other (300 sections) | 1,157 | 23.3 -> 6.9 | 23.2 -> 6.1 | 10.3 -> 6.0 | 35.7 -> 19.1 | 0.39 -> 0.04 | 32.3 -> 49.4 | 26.2 -> 8.4 |
Every Bavli masechet improves on spill E and H. Long lines unchanged (Hebrew lines are not changed). Display sanity unchanged (0-1 per corpus).
Caveat: anchors are now also used by the DP, so conflict/bad-pair numbers are no longer fully independent of the method.

## Left to do
- Quotations: no cut inside an English quotation, so a verse quoted across two Hebrew lines lands on one (e.g. Menachot 77b:1).
- Hebrew cuts never move; a length-forced Hebrew cut without punctuation could shift to the English clause boundary.
- Explanation (non-bold) words are not scored by the evaluator; their placement is only governed by the bold-start rule.
- "other" corpus (Shulchan Arukh with translator notes, Chinukh) still has long notes interleaved with the text.
