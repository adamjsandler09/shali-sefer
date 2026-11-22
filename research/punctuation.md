# Gemara punctuation / clause segmentation: sources and tools

Researched 2026-11-22. The question was who else punctuates or segments the Bavli into clause-level lines, how they do it, and whether
Otzar Shalhevet can use it for all of Shas without paid APIs.

## 1. Mercava (themercava.com)

**What it is.** Mercava is a Jewish-education platform: Tanach, Mishnah, Bavli and Yerushalmi on Vilna-style pages, plus apps
called Markup, Sync, **Punctuate**, Chavruta and Flowcharts. All of Shas is now listed (in 2023 the Seforim Blog reported Berakhot only).
The Bavli is "The Ralph S. Gindi a"h Edition".

**There are two separate things that look like "punctuation":**
1. **The Punctuate app** is a *user tool*. Teachers and students make their own punctuation on any page, then turn it on or off, share it
   or publish it. People do this by hand. It is not a model.
2. **The phrase-by-phrase translation** is the segmentation the user saw. Every Gemara page is cut into short Hebrew word ranges, and
   each range has its own English. The English has bracketed elucidations and looks Soncino-derived ("burntoffering", "Vayikrah xxvii, 9").
   The ranges are nested: coarse units plus finer sub-units, and in places (Berakhot 2a) several overlapping layers. This looks like
   editorial work by hand, not model output. The finest layer is clause-level and sometimes phrase-level: about 28 breaks per 100 words.

**How the page gets it.** The app makes a POST to `/torah/metanav/frameless` with `parentType=metanav&id=<pageId>&lang=en`. No login
is needed in the browser, but a bare curl gets "An error occurred", so the call needs the page's own session. The JSON has
`pageObj.page.sections[].lines[].segments[]`, which holds the vocalized words and their word ids, and `translations[]`, which holds
`entity.range = "<parent>:<firstWordId>~<parent>:<lastWordId>"` plus the English HTML. Page ids are sparse: Berakhot 2a = 1695, then +4
per amud (Arakhin 5a = 21394). The search endpoint returns 500. A full fetch would be about 5,400 amudim × about 105 KB, so about
570 MB in about 5,400 requests. That was **not** done. Only 4 amudim were read for the comparison below.

**Terms (themercava.com/termsofuse; robots.txt = 404, none):**
- §4.1: all content on the Platform is owned by Mercava or its licensors. "Except for that information which is in the public domain …
  no Content may be sold, copied, reproduced, republished, uploaded, displayed, posted, transmitted, distributed, modified, …
  used in any derivative works … or otherwise used for any public or commercial purpose without our prior written consent."
- Allowed: "print or otherwise utilize copies of Content … for your non-commercial use only", with attribution to Mercava and
  the Platform URL, and only if the use does not "directly or indirectly compete with us".
- You may not decompile or "otherwise attempt to extract any software underlying" the Platform, or disrupt it.
- The terms have no explicit scraping, robot or crawling clause. Content that users publish (Your Content) is licensed to Mercava.

**Verdict.** Showing Mercava's break positions (or their English) on a public website is "republished / displayed / derivative works …
public purpose". Under the terms that needs **prior written consent**. A personal Torah-study site that shows a daf with phrase
translations also arguably "competes". Looking at a few pages privately for evaluation is within the non-commercial-use allowance.
**To use their line breaks on the site, write to Mercava and ask.** Do not crawl the site. The Vilna text itself is public domain. Their
segmentation and English are not.

## 2. Comparison: Mercava breaks vs Davidson punctuation vs our current lines

Sample: Berakhot 2b, Berakhot 3a and Arakhin 5a. Words were aligned by consonants. Of Mercava's 1,167 words, 1,021 matched Sefaria's words.
Berakhot 2a was left out because its Mercava ranges overlap in several layers.
"site lines" = current `splitLines`/`buildPhrases` output (tools/align-check/show.js). "punct" = any , . : ; ? ! – in the Davidson Hebrew.

| amud | Mercava /100w | site lines /100w | Davidson punct /100w | Mercava breaks that Davidson punctuates | site lines that are Mercava breaks |
|---|---|---|---|---|---|
| Berakhot 2b | 25.5 | 16.8 | 24.7 | 88% | 94% |
| Berakhot 3a | 25.3 | 20.2 | 23.8 | 83% | 88% |
| Arakhin 5a | 37.0 | 20.9 | 26.0 | 69% | 98% |
| **total** | **28.3** | **19.1** | **24.7** | **80%** | ~93% |

What this shows:
- **Davidson already has about 80% of Mercava's breaks as punctuation.** Our lines are coarser than both, because the length rules merge
  punctuated clauses. Almost every break we make is also a Mercava break (precision about 93%). What we lack is recall: we use only about 63% of
  Mercava's breaks. The cheapest gain is to **stop merging at Davidson punctuation** (or merge less), not to find a new source.
- Most of the remaining Mercava-only breaks (about 20%) are formulaic:
  - after a citation or quote formula: שנאמר / דכתיב / תלמוד לומר / ת"ש / ואומר | quote
  - after יכול | (the proposed reading)
  - after "R. X אומר" | content, and "אמר לי / ואמרתי לו" | speech
  - before או דילמא, הא כיצד, אלא, אבל
  - between list items in a סימן (משמרה ראשונה | חמור נוער | שניה | …)
  - between halves of a quoted verse
- About 10% of Davidson's punctuation is *not* a Mercava break. Examples: לימא קרא: | ויטהר, סיפא | ודאי פליגא. Davidson sometimes cuts
  before a quoted word, where Mercava keeps "לימא קרא ויטהר" together.

## 3. Free / open alternatives

| source | what | Shas coverage | granularity | license | access | usable? |
|---|---|---|---|---|---|---|
| Sefaria *William Davidson – Vocalized Aramaic* (current) | Koren/Steinsaltz punctuated, vocalized text | all | clause (about 25 marks/100w) | CC-BY-NC | API, local cache | **yes, already used.** It has 80% of Mercava's breaks, and we drop many of them. |
| Sefaria *Wikisource Talmud Bavli* | Vilna text with light punctuation | all | sentence (2.7 marks/100w on Berakhot 2b) | CC-BY-SA | API | no. Too sparse. |
| he.wikisource "תלמוד מנוקד ומעוצב" (R. Dan Be'eri's principles) | volunteer-vocalized, punctuated, laid-out chapters | selected chapters only (e.g. Berakhot ch. 1, 2, 4, 5) | clause, with layout | CC-BY-SA | MediaWiki API | partial. Fine where it exists, but coverage is small, so not for all of Shas. |
| Mercava phrase ranges | edited phrase-by-phrase segmentation plus English | all | clause/phrase (28/100w) | proprietary (ToS §4.1) | in-app JSON | **only with written permission** |
| Joshua2/talmud-punctuator-D-sefaria-quotes (Hugging Face) | BEREL 3.0 fine-tuned to predict Davidson punctuation and quote boundaries | runs on any text | Davidson-level | **MIT** | HF weights (token classification, about BERT-base) | useful for text *without* Davidson punctuation, or to re-score cuts. It cannot add breaks finer than Davidson. 0.93 accuracy on held-out Berakhot/Shabbat. Could run offline once (Python), or in the browser via ONNX/transformers.js after conversion. |
| Joshua2/talmud-punctuator-A-quotes | same idea, trained on Al-HaTorah's punctuated Berakhot | runs on any text | Al-HaTorah style | MIT (weights) | HF | same as above. Training on only one tractate makes it weaker. |
| dicta-il BEREL 2.0/3.0, DictaBERT | rabbinic-Hebrew BERT base models (Dicta) | n/a | n/a | CC-BY-4.0 (check per model card) | HF | base model for a custom clause-break classifier |
| Rosensweig, Resnick, Shmidman et al., ALP 2025, "Automatic Text Segmentation of Ancient and Historic Hebrew" | clause / "semi-complete unit" segmentation: MLM, few-shot LLM, SaT; new hand-segmented dataset | rabbinic texts | clause | paper CC-BY-4.0; code and data at github.com/ERC-Midrash/rabbinic_chunker (license not checked) | GitHub | worth reading for the dataset and the SaT recipe |
| Dicta Nakdan / Dicta library | vocalizer; Dicta's text library | — | — | free web tools; the API terms do not allow bulk use | web | no Talmud punctuation product found |
| Al-HaTorah (alhatorah.org) | punctuated, vocalized Bavli (at least Berakhot) | partial? | clause | site copyright (not verified) | web only | no, unless permission is given |
| Koren/Steinsaltz Hebrew, Oz VeHadar, Artscroll | punctuated, vocalized print/app editions | all | clause | copyrighted | — | no. Davidson on Sefaria *is* the licensed Koren text. |
| Torat Emet, Mechon Mamre | unpunctuated or lightly punctuated Vilna | all / partial | sentence or none | free | download | no. Too coarse. |

## 4. Recommendation

1. **Use Davidson's own punctuation fully first.** About 80% of a Mercava-quality segmentation is already in the text we have. Change
   `splitLines` so that every comma, colon, period, question mark and editor dash in the Davidson Hebrew can start a line. Allow 2–3-word
   lines (Mercava has many: "ת"ר |", "שנאמר |", "יכול |", "או דילמא |"). Merge only when a fragment is a single function word.
   Measure the change with evalshas.js: spill/conflicts must not get worse.
2. **Add the remaining formulaic breaks as rules.** Break after the citation/quote formulas (שנאמר, דכתיב, ת"ל, ת"ש, ואומר, יכול),
   after "X אומר / אמר לי / ואמרתי לו" when speech follows, before או דילמא / הא כיצד / אלא / אבל, and between items of a סימן list.
   These cover most of the roughly 20% of Mercava-only breaks seen in the samples.
3. **Optional model:** the MIT-licensed BEREL punctuator (Joshua2 D-Q) can score candidate cuts where Davidson has a long unpunctuated
   run. It could be run once offline over Shas, saving only the break positions to a small JSON. This adds no runtime cost and no API.
4. **Mercava:** to use their exact line breaks, email them for written permission (ToS §4.1). Until they agree, use at most a
   handful of their pages privately as an evaluation reference. Do not publish their breaks or English, and do not crawl the site.
