# Line-translation errors outside the Talmud (read by hand)

Date: 2026-11-22. Method: `FULL=1 node tools/align-check/show.js <kind> "<Ref>"` (current preview/app.js +
learned table). Every Hebrew line was read with the English shown beside it and graded:
**correct** / **spill** (English belongs to a neighbouring line; the neighbour that lost its words is
counted too, as "missing") / **other** (bad mid-phrase Hebrew cut, footnote text leaking in, source mismatch).
Long chapters were read for their first 30-50 lines only. Small samples: treat percentages as +/- 5-10 points.

## Passages read

| Type | Passages (lines read / lines with an error) |
|---|---|
| Mishnah | Berakhot 2 (47/2), Shabbat 7 (33/18), Yevamot 4 (89/13), Bava Kamma 2 (53/16), Menachot 5:1-6 (41/7), Niddah 2 (44/7) |
| Tanach | Genesis 22 (50/9), Leviticus 19:1-16 (33/4), Judges 4:1-14 (31/9), Isaiah 40:1-14 (30/7), Psalms 23 (9/0), Proverbs 3:1-18 (21/0), Esther 4:1-13 (27/3) |
| Other | SA Orach Chayim 1 (24/13), SA Yoreh De'ah 1:1 part (28/24), Mishneh Torah Repentance 2:1-4 (39/19), Sefer HaChinukh 1 (17/8), Pirkei Avot 2:1-4 (28/4), Mesillat Yesharim 1:1-5 (24/9) |
| Bavli | Kiddushin 2b (41/10), Berakhot 10a part (38/9), Bava Metzia 21a part (35/1) |

## Results

| Type | Lines read | Correct | Spill-over | Other errors |
|---|---|---|---|---|
| Mishnah | 307 | 79.5% | 20.2% | 0.3% |
| Tanach | 201 | 84.1% | 11.9% | 4.0% (footnotes 3.0%, bad cut 1.0%) |
| Other (all) | 160 | 51.9% | 43.1% | 5.0% (bad cuts at citations) |
| Other without Shulchan Arukh | 108 | 63.0% | 29.6% | 7.4% |
| Bavli (comparison) | 114 | 82.5% | 17.5% (4 of 20 are only a trailing "The Gemara answers:") | 0% |

## Error patterns by text type

**Mishnah** - the same one-boundary spill as the Talmud, about as often. Worst in lists and
dense halakhic sequences, where the English does not repeat the Hebrew's word order and the cut
drifts by a few words for many lines in a row (Shabbat 7:2, the 39 melakhot: 10 of 11 lines wrong;
7:4 the straw/stalks shiurim: 7 of 10 wrong).
- `החולץ ליבמתו... אמרו לו תלמידיו, לא למדתנו,` = "His students said to him:" / next line
  `רבנו, שחתן פטור...` = "Our master, have you not taught us..." (Berakhot 2:5; "have you not taught us" belongs to line 1).
- `כיצד הרגל מועדת.` = "How is the leg... an attested danger to break what it tramples upon as it walks along?"
  - the purpose clause is the next Hebrew line `לשבר בדרך הלוכה` (BK 2:1).
- `אמר להם רבי טרפון, ומה במקום שהקל על השן...` = only "Rabbi Tarfon said to them:"; the whole
  argument is pushed onto the next line (BK 2:5).

**Tanach** - the best of the four. Verse boundaries anchor everything, so an error never spreads
past one verse; poetry (Psalms, Proverbs, Isaiah's parallel half-lines) is almost clean. The spill is in
narrative verses that are split into 2-4 lines, where JPS reorders the clause:
- `ויהי אחר הדברים האלה, והאלהים, נסה את אברהם,` = "Some time afterward, God put Abraham to the test - saying to him,"
  (the "saying to him" is `ויאמר אליו` on the next line) (Gen 22:1).
- `ותאמר אליו הלא צוה יהוה... לך ומשכת בהר תבור,` = "...has commanded:" ; "Go, march up to Mount Tabor"
  shown on the next line (Judg 4:6).
- Tanach-only: translator's footnotes leak into the English: `וישא אברהם את עיניו וירא והנה איל,` =
  "...his eye fell upon a with many Heb." / `אחר, נאחז בסבך` = "mss. and ancient versions; text 'ahar...' ram,
  caught..." (Gen 22:13); "Do not deal basely with uncertain." (Lev 19:16).
- Display only: maqaf is dropped so words run together (`אתאברהם`, `עלהמזבח`).

**Other (post-Talmudic)** - clearly the worst, and the errors differ in kind.
- Cascading drift from untranslated header lines. Shulchan Arukh's chapter title lines
  (`דין השכמת הבוקר.` / `ובו ט סעיפים:`, `מי הם הכשרים לשחוט. ובו י"ד סעיפים:`) have no English, so
  they take the first English sentence and every line after them is shifted:
  `דין השכמת הבוקר.` = "One should strengthen himself like a lion..." ; `מי הם הכשרים לשחוט` = "All may".
  OC 1:1 9/9 lines wrong, YD 1:1 ~24/28 wrong.
- Unpunctuated Hebrew (Mishneh Torah, Rema glosses) is cut by length, mid-clause, and the English
  drifts by half a clause for several lines: `זה שבא לידו דבר שעבר בו` = "...when he has the potential to
  commit [the sin again]," ; `ואפשר בידו לעשותו ופרש ולא עשה מפני התשובה.` = "...and not because" ;
  `לא מיראה ולא מכשלון כח.` = "of fear or a lack of strength." (Repentance 2:1).
- Cuts inside source citations: `שנאמר (קהלת יב` / `ב) "עד אשר לא תחשך...` (MT), `(קדושין לו,` /
  `ב) וחיב אדם...` (Chinukh 1:4): the Hebrew line breaks inside the parenthesis.
- Verse quotations in Mesillat Yesharim shift by one line: `ואני קרבת אלהים לי טוב.` = "and, one thing I
  asked from G-d;" ; `ואומר (שם כז):` = "that I seek," (1:5).
- Pirkei Avot behaves like Mishnah (4/28), e.g. `הוא היה אומר, עשה רצונו כרצונך,` = "He used to say:" only.

**Bavli (comparison)** - the familiar spill (Kiddushin 2b: `הוה אמינא אפילו בעל כרחה` ending "Therefore
the mishna taught:"), plus Steinsaltz frame words ("The Gemara answers:", "It means:") attached to the
line before the one they introduce. Rate varies a lot by amud (BM 21a: 1/35; Kiddushin 2b: 10/41).

## Answer

Yes - the syntax issue is not specific to the Talmud; it is the same mechanism (the English cut for a
Hebrew line lands one clause early or late) and it appears in every corpus. In the Mishnah it is about as
frequent as in the Bavli (~20% vs ~18% of lines), concentrated in lists and in mishnayot where the
English reorders clauses. Tanach is somewhat better (~12% spill, ~16% all errors), because verse
boundaries cap every error at one verse and poetic half-verses align almost perfectly, but it has its own
footnote-leak bug. The post-Talmudic "other" texts are much worse (~48% of lines wrong; ~37% even without
Shulchan Arukh): untranslated chapter headings in Shulchan Arukh shift the whole siman, and the sparsely
punctuated Hebrew of Mishneh Torah / Rema is cut mid-clause, including inside source citations. Highest
value fixes outside the Talmud: skip header lines that have no English (SA), never cut inside a
parenthesised citation, and strip Tanach footnote text before aligning.
