# Learned word alignment (lexalign): status checkpoint

Goal: reliable Hebrew-line <-> English-line matching by teaching the site what words mean, learned from Sefaria data
(no hand lists). Held-out evaluation, nothing may get worse on any corpus. Never push/deploy.

## Setup for a fresh agent
- `.cache/` is gitignored. Recreate: `mkdir -p .cache && ln -s "/Users/adamsandler/Desktop/gemara api web/.claude/worktrees/agent-ad273e7a8dac40d6a/.cache/sefaria" .cache/sefaria` and copy `list-*.json` from that worktree's `.cache/` into `.cache/`.
- Baseline app for comparisons: the app.js before the buildPhrasesCore changes (git history: commit "WIP" parent) saved as `.cache/app.base.js` (`git show HEAD~1:preview/app.js > .cache/app.base.js` if the checkpoint is the first commit after 5eb68b6).

## Done
- `tools/align-check/learn.js`: IBM Model 1 EM both directions (he->en, en->he), seeded half split (`lexsplit.js`, hash of segment ref),
  Hebrew forms = token + prefix-stripped stems + frequent collocations (count + mutual-probability test), English = light-stemmed lowercase,
  bold-only when a literal layer exists. s = sqrt(p(e|h) p(h|e)); English frequency weight `w` shipped separately. Top 4 per form.
  Output `preview/data/lexalign.json` (trained on the TRAIN half only so held-out metrics are honest): 11,252 Hebrew forms, 13,033 entries,
  331 collocations, 317 KB raw / 101 KB gzip. Segments cached in `.cache/lexsegs.json` (108,656 total; 54,302 train). Runs in ~2 min.
  Learned: תלמוד לומר -> state .28 / verse .17; אמר -> said; מאי -> what; שנאמר -> stated; עולה -> burnt; etc.
- `preview/app.js`: `LEX`, `setLex`, `lexHe`, `lexHeForms`, `lexEn`, `lexTriples`, `lexPairs` (before "sentence layer");
  `buildPhrasesCore` adds lexical pairs (weight `LEX_W`*a) to the anchor pairs for clause/sentence DP, and a word-level boundary
  refinement (window `REFINE_W` words, penalty `REFINE_PEN` for non-punctuation cuts, `REFINE_GAIN`; Steinsaltz rule: new line must start on a
  bold word; never inside brackets/quotes). Options `noLex`, `noRefine`, `lexW`, `refineW`, `refinePen`, `refineGain` for tuning.
- `tools/align-check/run.js`: flags `--heldout`, `--train`, `--lex file|none`, `--applex 0|1`, `--opts '{json}'`, `--app path`; new SPILL line
  from `tools/align-check/spill.js` (strong associations on same / neighbour / far line, English side and Hebrew side).
- Baseline (held-out half, current app logic before lex use; Bavli/Mishnah/Tanach full, other = 100-section sample):
  - bavli: conflict lines 3.42%, bad pairs 5.73%, drift 0.10%
  - mishnah: conflict 2.29%, bad pairs 3.99%, drift 0.05%
  - tanach: conflict 2.03%, bad pairs 4.09%, drift 0.03%
  - other: conflict 8.93%, bad pairs 35.84%, drift 0.21%
  (the long-line share is in run output; whole run takes under a minute.)

## In progress / known issues
- SPILL metric prints n=0: `spill()` finds no strong triples. Debug (`node -e` with `load()`, `setLex`, `lexTriples`); the threshold `SPILL_T` (default 0.25)
  is applied to a*w and table values are mostly 0.1-0.5, so also check that `MET.setLex` receives the loaded JSON and `lines[].ws` exists.
- Parameters LEX_W / REFINE_* are untuned. Tune on `--train` units only, then report on `--heldout`.
- Not yet measured: new app vs baseline; Hebrew-side cut moving (idea 3: let the Hebrew cut move to the English clause boundary when no editorial punctuation).

## Next steps
1. Fix spill.js; run baseline (`--app .cache/app.base.js --applex 0`) and new (`--lex preview/data/lexalign.json`) with `--set full --corpus bavli,mishnah,tanach --heldout`, plus `--corpus other`.
2. Tune LEX_W / REFINE_PEN / REFINE_W on `--train`; make sure no corpus gets worse on conflict/drift/bad pairs/long lines; limit feature if so.
3. Load the table in the site: `fetch("data/lexalign.json")` once, `setLex(...)`, await with a short timeout before building pages, ignore failures.
   Update `preview/build.py` to copy `preview/data/lexalign.json` into `site/data/`.
4. 300-line held-out grading (correct/shifted/other via first/last content word translations), print 20; display sanity counts
   (English line starting with punctuation, " ,", " .", "[ ", " ]", empty English with Hebrew) before/after.
5. `node --check preview/app.js`, `python3 preview/build.py`, commit with the Co-Authored-By line; report the 10 worst cases.
