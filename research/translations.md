# Free English translations for texts that lack a default English on the site

Researched 2026-11-22. Scope: Tanach meforshim, Talmud commentaries, responsa, and major halakhic, philosophical and midrashic works. Kabbalah and commentaries on Midrash are left out.

## How this was measured

- **Version lists:** for about 110 key titles, from the Sefaria API (`/api/texts/versions/{title}`), with license fields.
- **Coverage figures:** from Sefaria-Export (the monthly `books.json` plus the GCS bucket `storage.googleapis.com/sefaria-export/json/...`). For 1,166 titles I counted the non-empty English segments in the **merged** English file (the union of all English versions) against the non-empty Hebrew segments.
  - So "100%" means every Hebrew segment has some English in at least one version. It does not mean one version covers all of it.
  - Spot checks per version through the API are noted where they matter.
- **Outside sources:** checked by web search and by reading pages (AlHaTorah terms, Chabad copyright policy, Sefaria AI notes, an AI Aruch HaShulchan project).

> **The main finding:** much of the missing English is already on Sefaria, just not as the default version. The site asks for `version=english` (Sefaria's default English) in `preview/app.js:916` and `tools/translate.py`. For many commentaries that default is a sparse "Sefaria Community Translation". A full published translation often sits beside it, for example Munk, Chavel, Strickman, Judaica Press, Touger or Guggenheimer. Picking the right `versionTitle` for each book, or taking Sefaria's **merged** English from the export, fills most of the Tanach-meforshim gap and most of the "major works" gap without any machine translation.
>
> Sefaria's `llms.txt` asks heavy automated users to use **Sefaria-Export** instead of the API when they need more than a few dozen requests. Bulk-download per book from GCS.

---

## 1. Executive summary

"Usable now" means it is on Sefaria with a CC or public-domain license, so it can be fetched through the API or export, and it is aligned to Sefaria's Hebrew segments. CC-BY-NC is fine for this personal, non-commercial site. Effort levels:
- **Low:** set a `versionTitle` or use merged.
- **Medium:** import plus re-segmenting.
- **High:** scraping, OCR or manual alignment.

| Text | Best free English | Coverage | License | Usable now? | Effort |
|---|---|---|---|---|---|
| Rashi on Nach | Judaica Press (A.J. Rosenberg); Metsudah Tanach series for Joshua, Judges, Samuel, Kings | ~100% of Nach (28,116 of 28,246 segments incl. Torah) | CC-BY | Yes | Low |
| Ramban on Torah | Chavel (Shilo, 1971–76) | 99–100% of all 5 books | CC-BY (as on Sefaria) | Yes | Low |
| Ibn Ezra on Torah | Strickman & Silver (Menorah) | 97–100% of all 5 books | CC-BY-NC | Yes (non-commercial) | Low |
| Ibn Ezra on Isaiah | M. Friedlander, 1873 | 99% | Public domain | Yes | Low |
| Ibn Ezra, other Nach | Community translation | Ruth 100%, Daniel 48%, Jonah 30%; Psalms 4%, Proverbs 1% | CC0 | Partial | Low |
| Radak on Genesis | Munk, *HaChut HaMeshulash* | 98% | CC-BY | Yes | Low |
| Radak on Chronicles | "The Commentary of Radak to Chronicles" translation | 99% | (per Sefaria) | Yes | Low |
| Radak on Psalms | R.G. Finch, 1919 (Psalms 1–41 only) | ~11% of Psalms (book 1) | Public domain | Partial | Low |
| Radak, rest of Nach | none | ~0–16% | — | No; machine translation candidate | — |
| Sforno on Torah | Munk, *HaChut HaMeshulash* | 94% | CC-BY | Yes | Low |
| Rashbam on Torah | Munk | 98% | CC-BY | Yes | Low |
| Chizkuni | Munk | 95% | CC-BY | Yes | Low |
| Rabbeinu Bahya | Munk | 98% | CC-BY | Yes | Low |
| Tur HaArokh | Munk | 98% | CC-BY | Yes | Low |
| Daat Zekenim | Munk | 99% | CC-BY | Yes | Low |
| Or HaChaim | Munk | 98% | CC-BY | Yes | Low |
| Siftei Chakhamim | Metsudah, 2009 | 99% | CC-BY | Yes | Low |
| Kli Yakar | Sefaria 2026, Claude 3.7 draft edited by R. Francis Nataf (✧ = AI-assisted) | 100% of Torah | CC-BY | Yes (AI-assisted, human-edited) | Low |
| R. S.R. Hirsch on Torah | Isaac Levy (Judaica Press) | full Torah | CC-BY-NC | Yes, but not aligned (Hirsch's Hebrew is not on Sefaria; the English stands alone) | Medium |
| Malbim on Nach | B.A. Feinstein, 2026 | 100% of Joshua, Judges, Trei Asar, Proverbs, Song of Songs, Ruth, Daniel, Ezra–Nehemiah; Job 44% | (per Sefaria; check license field) | Yes for those books | Low |
| Malbim on Torah, Isaiah, Jeremiah, Ezekiel, Psalms, Samuel, Kings | none of substance | 1–6% | — | No | — |
| Haamek Davar (Netziv) | Community translation, plus Greenman (introductions only) | 8% | CC0 / CC-BY | No | — |
| Abarbanel | Community translation / scattered | 7% (Torah 11%, Jonah 76%) | CC0 / various | No | — |
| Metzudat David / Metzudat Zion | none | 2–3% | — | No; good machine translation candidate (simple Hebrew) | — |
| Ralbag on Tanach | none | ~3% | — | No | — |
| Shadal, Gur Aryeh, Mizrachi, Torah Temimah | none | 0–4% | — | No | — |
| AlHaTorah meforshim | Hebrew only, apart from Rashi | — | Personal/educational use; **no robots** | No | — |
| Rashi on Shas | Community translation (Megillah 20%, others ~1–9%) | 3% of Shas | CC0 | No | — |
| Tosafot on Shas | Buckler; Piekarski; community | 10% (Gittin 56%, Berakhot 37%, Bava Batra 37%, Ketubot 27%) | CC-BY / CC0 | Partial | Low |
| Rif, Rosh, Rashba, Ritva, Ran, Meiri, Ramban, Maharsha, Penei Yehoshua, Rabbi Akiva Eiger (Gilyon HaShas) | none | 0–3% | — | No; machine translation only | — |
| Responsa | "Sefaria Responsa Anthology" (selected teshuvot); Maharshal (Hurwitz 1938, public domain) 91%; Maharam (Agus 1947, public domain digest) 30%; Teshuvot Min HaShamayim 100% | selective | CC-BY / public domain | Partial | Low |
| Mishneh Torah | Touger (Moznaim), complete; also Hyamson (Madda + Ahavah, public domain), Nataf (Shabbat), Brauner (Kings) | 100% | CC-BY-NC (Touger) | Yes | Low |
| Shulchan Arukh, Orach Chayim | Community translation (wiki-sourced) | 94% | CC0 / CC-BY-SA | Yes (check quality) | Low |
| Shulchan Arukh, Even HaEzer | Community / Wikisource | 99% | CC0 / CC-BY-SA | Yes | Low |
| Shulchan Arukh, Yoreh De'ah | Community / Wikisource / Denburg (part) | 76% | mixed CC | Mostly | Low |
| Shulchan Arukh, Choshen Mishpat | Denburg (1955, part) / community | 16% | CC-BY / CC0 | No | — |
| Mishnah Berurah | Community, scattered | 6% | CC0 | No (Feldheim edition is copyrighted) | — |
| Nosei kelim on Shulchan Arukh (Taz, Shakh, Magen Avraham etc.) | none | 0–4% | — | No | — |
| Arukh HaShulchan | AI draft (JoshB29 project) | all 4 sections | **no license stated** | Ask the author; still machine translation | Medium |
| Tur | Community | 3% | CC0 | No | — |
| Kitzur Shulchan Arukh | Metsudah (Davis) | 100% | CC-BY | Yes | Low |
| Sefer HaChinukh | Nataf, 2018 | 100% | CC0 | Yes | Low |
| Sefer HaMitzvot (Rambam) | Nataf, 2021 | 99% | (per Sefaria) | Yes | Low |
| Kuzari | Hirschfeld, 1905 | 100% | Public domain | Yes | Low |
| Guide for the Perplexed | Friedlander, 1903 (also a revised version) | 99% | Public domain | Yes | Low |
| Chovot HaLevavot | Sebag (CC-BY); Hyamson 1925 (public domain) | 98% | CC-BY / public domain | Yes | Low |
| Mesillat Yesharim | Sebag | 100% | CC-BY | Yes | Low |
| Other musar and thought: Orchot Tzadikim, Sha'arei Teshuvah, Sefer HaIkkarim, Derashot HaRan, Shemirat HaLashon, Chafetz Chaim (81%), Akeidat Yitzchak (70%), Eight Chapters, Emunot veDeot | various | 70–100% | mostly CC-BY / public domain | Yes | Low |
| Pirkei Avot commentaries | Rabbeinu Yonah (community, 100%); Bartenura (Alpert, 99%); Rambam (community, partial); Derekh Chayyim (Nataf, 60%); Tosafot Yom Tov on Avot (Dukhovny) | high | CC0 / CC-BY | Yes | Low |
| Rambam's Mishnah commentary (all of Shas) | Community + Alpert 2023 (partial) | 37% | CC0 / CC-BY | Partial | Low |
| Tosafot Yom Tov / Yachin / Melekhet Shelomoh | none | 0–21% | — | No | — |
| Ein Yaakov | Glick, *En Jacob* (1916–21), separate index "Ein Yaakov (Glick Edition)": Berakhot through Chullin | about 31 tractates, by Glick's own divisions | Public domain | Yes, but needs alignment to the Vilna Ein Yaakov | Medium |
| Yerushalmi | Guggenheimer (De Gruyter) | 100% of all tractates | CC-BY (on Sefaria) | Yes | Low |
| Tosefta | Community (wiki-sourced) | Vilna edition: Zeraim 90%, Nashim 67%, Moed 58%, Tahorot 55%, Nezikin 38%, Kodashim 27%. Lieberman edition: 26–53% | CC0 | Partial | Low |
| Midrash Rabbah (all 10) | The Sefaria Midrash Rabbah, 2022 | 94% | CC-BY | Yes | Low |
| Mekhilta, Sifra, Sifrei | Silverstein (plus Jaffee, Sifrei Devarim) | 95–100% | CC-BY | Yes | Low |
| Minor tractates (incl. Avot DeRabbi Natan) | A. Cohen (Soncino 1965, CC-BY on Sefaria); Kasher | 68% | CC-BY | Yes | Low |

---

## 2. Details by category

### 2.1 Tanach meforshim

**Ready on Sefaria, with full and aligned English.** These follow Sefaria's dibbur-hamatchil segments, so each English segment maps one-to-one to the Hebrew:

- **Rashi on all of Nach.**
  - Judaica Press (Rosenberg) for Prophets and Writings.
  - Metsudah Tanach series for Joshua, Judges, Samuel and Kings. The API returned "The Metsudah Tanach series, Lakewood, N.J" for I Kings, Judges and II Samuel, and "The Book of Joshua, Metsudah Publications, 1997" for Joshua.
  - Megillot also have the Metsudah Five Megillot.
  - Chabad.org shows the same Judaica Press Rashi, but under Chabad's copyright policy (republishing needs permission). Use Sefaria's CC-BY copy instead.
- **Ramban on Torah:** Chavel, all five books. Ramban on Job: about 6% only.
- **Ibn Ezra on Torah:** Strickman & Silver, CC-BY-NC.
- **Ibn Ezra on Isaiah:** Friedlander 1873, public domain, with footnotes inline as `<sup>`/`<i class="footnote">` that need stripping.
- **Eliyahu Munk's translations, all CC-BY on Sefaria and complete for the Torah:**
  - *HaChut HaMeshulash*: Rashbam, Sforno, Radak on Genesis, Rabbeinu Chananel.
  - Also Chizkuni, Rabbeinu Bahya, Tur HaArokh, Daat Zekenim, Or HaChaim, Akeidat Yitzchak (70%) and Shelah (34%).
  - Some Munk segments begin with the Hebrew dibbur hamatchil and then the English ("ויאמר ה'..., in this instance..."). Decide whether to strip the leading Hebrew.
- **Siftei Chakhamim:** Metsudah 2009, 99%.
- **Kli Yakar:** Sefaria's own 2026 edition, drafted by Claude 3.7 and edited for six months by R. Francis Nataf. It is labeled ✧, meaning AI-assisted. It is complete and CC-BY, and editorially reviewed, so it is better than raw machine translation. Label it as AI-assisted on the site.
- **Malbim on Nach:** B.A. Feinstein (2026) is complete for Joshua, Judges, all of Trei Asar, Proverbs, Song of Songs, Ruth, Daniel, Ezra and Nehemiah. Also Malbim's *Ayelet HaShachar* (95%). Check the license field when importing.
- **Radak on Chronicles:** 99%. **Radak on Psalms:** Finch 1919 covers Psalms 1–41 (public domain).
- **Rav Hirsch on Torah:** Isaac Levy, CC-BY-NC. Sefaria has no Hebrew for it: the commentary was written in German, and the German version is also on Sefaria. So nothing needs aligning. Show it as English attached to the verse.

**Effectively no English (machine translation is the only route):**
- Radak on Prophets and Psalms 42–150
- Ralbag (all of Tanach)
- Metzudat David and Metzudat Zion (2–3%)
- Malbim on Torah, Isaiah, Jeremiah, Ezekiel, Psalms, Samuel and Kings
- Abarbanel (7%; a Cohen PhD thesis and VBM excerpts are fragments)
- Haamek Davar (8%; one Exodus version is labeled "Google translate", so avoid it)
- Shadal, Gur Aryeh, Mizrachi, Torah Temimah
- Ibn Ezra on Psalms, Proverbs and Ecclesiastes

The Metzudot are short and lexical, which makes them the easiest machine translation case.

**AlHaTorah:**
- The Mikraot Gedolot texts are high-quality critical Hebrew from manuscripts, but there is no English for the meforshim beyond Rashi.
- Terms of Use: content is for "personal and educational use only", and §4(iv) bans automated access without express permission.
- So it is not a source for English translations. It is only a possible permissioned source for better Hebrew.

**Public-domain scans to know about:** Ibn Ezra on Isaiah (Friedlander), Rashi on the Torah (Rosenbaum & Silbermann 1929–34) and Radak on Psalms 1–41 (Finch). Sefaria already has all three. I found no other substantial public-domain English for these meforshim.

### 2.2 Talmud commentaries

- **Rashi on Shas:** 3% overall, all scattered community segments. Megillah has 20%; Chullin has an "AI version" with 133 segments. No free full translation exists. ArtScroll/Schottenstein and Koren weave Rashi into their elucidation, and both are copyrighted.
- **Tosafot:** 10% overall.
  - Jan Buckler (CC-BY): Berakhot, Bava Kamma, Bava Metzia and Ketubot, partial.
  - R. Ephraim Piekarski: Gittin 56%, Bava Batra 37%, Ketubot.
  - Both are aligned to Sefaria's Tosafot segments.
- **Kollel Iyun HaDaf (dafyomi.co.il):**
  - Has "Insights" essays and a Tosfos translation in outline form, sent as an email series.
  - It is a paraphrase, not segment-level, and it is scrape-only.
  - The redistribution header seen on mirrors allows reprinting if the header and footer are kept. No explicit terms are on the main site.
  - Useful as a study aid, but cannot be aligned without heavy work. Low priority.
- **Rishonim (Rif, Rosh, Rashba, Ritva, Ran, Meiri, Chiddushei HaRamban, Rabbeinu Chananel, Rabbeinu Gershom, Shita Mekubetzet) and Acharonim (Maharsha/Chidushei Agadot 3%, Maharsha Halachot 0%, Penei Yehoshua 0%, Gilyon HaShas/R. Akiva Eiger 0%, Chatam Sofer 0%, Ben Yehoyada 2%):** no meaningful free English anywhere I found. These are machine translation territory.
- **Halakhah.com / sacred-texts:**
  - Halakhah.com hosts the Soncino Bavli. Its copyright status is disputed: no US notices, possibly lapsed. It is not needed, since Steinsaltz is already on the site.
  - The Rodkinson Talmud (1896–1903) is public domain but abridged and paraphrased. It is not useful.

### 2.3 Responsa

Sefaria has a **"Sefaria Responsa Anthology"** (CC-BY): hand-picked teshuvot translated across many collections. Collections it covers:
- Rashi, Ri Migash, Rambam (incl. Pe'er HaDor 100%), Rashba, Ritva, Rashbash, Rosh
- Maharam, Terumat HaDeshen, Mahari Weil, Mahari Bruna, Maharshal
- Radbaz, Chakham Tzvi, Havot Yair, Noda BiYehudah II, Binyan Tziyon, Melammed Lehoil, Chatam Sofer, Mateh Levi

Fuller translations:
- Teshuvot Maharshal: Hurwitz 1938, public domain, 91%.
- Teshuvot Maharam: Agus 1947 digest, public domain, 30%. It is a digest, so it aligns only at the teshuvah level.
- Teshuvot Min HaShamayim: 100%.
- Maharach Or Zarua: Goldstein digest, 50%.
- Collected Responsa in Wartime / to Chaplains: public domain.

Everything else, such as Teshuvot HaRosh (2%), HaRashba, Rabbi Akiva Eiger (French only) and Igrot Moshe (not on Sefaria), has nothing. Feinstein's *Care of the Critically Ill* (Tendler) is a translated selection on Sefaria.

**Note:** the YU Torah miTzion entries with license "unknown" are source-sheet snippets. Skip them.

### 2.4 Major works

- **Mishneh Torah:** complete in Touger (Moznaim; the same translation Chabad.org shows), CC-BY-NC on Sefaria, covering all 83+ hilchot.
  - Segment-aligned per halakhah, with footnotes embedded as `<i class="footnote">`.
  - Alternatives: Hyamson (Madda and Ahavah, public domain), Glazer 1927 (partial, public domain) and the Nataf Sefaria Edition (Shabbat).
- **Shulchan Arukh:**
  - Orach Chayim is 94% and Even HaEzer 99%, mostly a CC0 community translation built from the English Wikisource project.
  - Spot check: it reads as plain, decent English with Hebrew terms kept.
  - Yoreh De'ah 76%; Choshen Mishpat 16% (Denburg 1955 for parts).
  - Aligned per se'if. Mixed quality, so review it.
- **Mishnah Berurah:** 6%. The Feldheim/Pirchei English edition is copyrighted, and the snippets labeled "Feldheim edition" on Sefaria should not be relied on. No free full source exists. Biur Halacha is 1%.
- **Nosei kelim (Taz, Shakh, Magen Avraham, Ba'er Hetev, Pitchei Teshuva, Kaf HaChaim, Beur HaGra):** about 0%.
- **Arukh HaShulchan:** a 2026 independent AI translation of all 1,507 simanim and 24,161 se'ifim, one API call per se'if, so it is se'if-aligned.
  - Site: aruch-hashulchan-transla-53666.web.app. Data: github.com/JoshB29/Texts_AI_Translations.
  - The GitHub repo has **no license**. Ask the author before using it.
  - It is still a machine translation, but it would save the cost of running one.
- **Tur:** 3%. Nothing free.
- **Kitzur Shulchan Arukh:** Metsudah, 100%, CC-BY.
- **Sefer HaChinukh:** Nataf, 100%, CC0.
- **Sefer HaMitzvot:** Nataf, 99%.
- **Philosophy and musar, all near-complete on Sefaria:**
  - Kuzari (Hirschfeld, public domain)
  - Guide (Friedlander, public domain; translated from the Arabic, so it follows chapters, not the Ibn Tibbon Hebrew word for word)
  - Chovot HaLevavot (Sebag, CC-BY; Hyamson, public domain)
  - Mesillat Yesharim (Sebag)
  - Orchot Tzadikim, Sefer HaIkkarim (JPS 1929), Derashot HaRan, Sha'arei Teshuvah, Shemonah Perakim (Gorfinkle, public domain), Emunot veDeot, Ohr Hashem, Kav HaYashar, Shemirat HaLashon, Chafetz Chaim (81%)
  - Peninei Halakhah, many volumes, ~100%, also on Sefaria.
- **Pirkei Avot commentaries:** see the table. Gaps: Maharal's Derekh Chayyim is 60%; Rashi on Avot is 13%; Tosafot Yom Tov on Avot is partial.
- **Ein Yaakov:** Glick's public-domain *En Jacob* is on Sefaria under the separate index "Ein Yaakov (Glick Edition)".
  - It runs from Berakhot to Chullin (Kodashim only partly; no Niddah).
  - The main "Ein Yaakov" index has Glick English only for Berakhot (19 of 288 segments) and Shabbat.
  - Glick's units do not match the Vilna Ein Yaakov segmentation, so they need alignment. The same daf-level DP aligner the project already uses would work.
- **Yerushalmi:** Guggenheimer, complete and segment-aligned, with heavy footnotes. Schwab's French is also there.
- **Tosefta:** partial community translation, mostly from the Tosefta Online / wiki project. The Neusner translation is copyrighted and not on Sefaria.
- **Midrash Rabbah:** "The Sefaria Midrash Rabbah, 2022" (CC-BY) covers all ten midrashim at 94% and is segment-aligned.
  - The Soncino translation (1939) is on archive.org. Its US status is uncertain (it depends on renewal), so it is not needed.
- **Halakhic midrash:** Mekhilta, Sifra and Sifrei (Silverstein) are complete.

### 2.5 Other sources checked

| Source | Verdict |
|---|---|
| Sefaria-Export (GCS + GitHub `books.json`) | **Best access route.** One JSON per version with a `license` field, plus a `merged.json` per text. Refreshed monthly. Licensed per text. |
| Sefaria API v3 | Fine for per-chapter fetches. Pass `version=english\|<versionTitle>` to pick a specific translation. |
| AlHaTorah | Hebrew only apart from Rashi. Personal/educational use; robots banned. **Not usable** for English. |
| Chabad.org (Rashi/Tanach, Rambam/Touger, Kehot) | The same Judaica Press and Touger translations, but under Chabad's copyright policy: republishing needs permission and scraping is unclear. **Use Sefaria's licensed copies instead.** Kehot's Shulchan Arukh HaRav English is copyrighted. Sefaria has only 1%. |
| dafyomi.co.il (Kollel Iyun HaDaf) | Outlines and insights; not segment translations; scrape-only. Low value for alignment. |
| Halakhah.com | Soncino Bavli; status disputed; not needed. |
| sacred-texts / Wikisource / Gutenberg | Rodkinson (poor), JPS 1917 Tanach, plus public-domain works Sefaria already has (Friedlander, Hirschfeld, Glick). English Wikisource's Shulchan Arukh project already feeds Sefaria. Nothing new of substance. |
| Mechon Mamre | Hebrew, plus JPS 1917 Tanach only. No commentary English. |
| Open Siddur | Liturgy only. Out of scope. |
| ArtScroll / Schottenstein, Koren Noé, Feldheim MB, Neusner Tosefta, Soncino Midrash | Copyrighted. **Not usable.** |

---

## 3. Prioritized plan

1. **Pick the right version for each book (biggest gain, smallest effort).**
   - Add a table mapping each index title to its preferred English `versionTitle`, used in `preview/app.js` and `tools/translate.py`, falling back to Sefaria's default.
   - Alternatively, use Sefaria-Export's `merged.json` per text. Merged is simpler but blends sources; per-version keeps one consistent voice and a clean license line.
   - This one change unlocks:
     - Rashi on all of Nach
     - Ramban, Ibn Ezra, Sforno, Rashbam, Chizkuni, Rabbeinu Bahya, Tur HaArokh, Daat Zekenim, Or HaChaim, Siftei Chakhamim and Kli Yakar on the Torah
     - Radak on Genesis and Chronicles
     - Malbim on about 20 Nach books
     - Mishneh Torah (Touger)
     - Yerushalmi (Guggenheimer)
     - Midrash Rabbah, Mekhilta, Sifra and Sifrei
     - Sefer HaChinukh, Kitzur Shulchan Arukh, Kuzari, the Guide, Chovot HaLevavot, Mesillat Yesharim and the Avot commentaries
   - Together that is well over 100,000 segments, all already segment-aligned.
2. **Clean the markup.** Strip or convert Sefaria footnote markup (`<sup class="footnote-marker">`, `<i class="footnote">`). Optionally strip the leading Hebrew dibbur hamatchil that Munk's segments carry.
3. **Partial translations, merged per segment:**
   - Shulchan Arukh OC, EH and YD (wiki/community; review the quality)
   - Tosafot (Buckler and Piekarski tractates)
   - Tosefta (community)
   - Rambam's Mishnah commentary
   - The Responsa Anthology
   - Use Sefaria English wherever a segment has it, and machine-translate only the empty segments.
4. **Ein Yaakov (Glick Edition):** align it to the Vilna Ein Yaakov with the existing DP aligner (medium effort, about 31 tractates, public domain).
5. **Arukh HaShulchan:** ask the AI-draft author (GitHub JoshB29) for permission or a license before using it. It saves a whole machine translation run.
6. **Machine translation, ordered by value per token:**
   1. Metzudot (short, easy)
   2. Radak on Nach
   3. Malbim on the remaining books
   4. Rashi on Shas
   5. Haamek Davar, Abarbanel, Ralbag
   6. Mishnah Berurah, Tur and the nosei kelim
   7. The Rishonim on Shas (Rashba, Ritva, Ran, Meiri, Rosh, Rif)
   8. The Acharonim (Maharsha, Penei Yehoshua, R. Akiva Eiger)
   9. The rest of the responsa
   - Machine-translate only segments that are still empty after step 1.
7. **Show provenance.** Show the version title and license next to every line (the site already shows `enLic`). Mark CC-BY-NC, AI-assisted (✧) and machine-translated text clearly.

---

## 4. Ten main findings

1. Most "missing" English is a version-selection problem: Sefaria's default English is often a sparse community version, while a complete published translation sits beside it.
2. Rashi on all of Nach is complete (Judaica Press / Metsudah, CC-BY).
3. Eliyahu Munk's CC-BY translations cover the Torah for Rashbam, Sforno, Chizkuni, Rabbeinu Bahya, Tur HaArokh, Daat Zekenim and Or HaChaim. Add Ramban (Chavel) and Ibn Ezra (Strickman, NC), and the Torah meforshim are about 95–100% covered.
4. Kli Yakar has a complete, human-edited AI-assisted translation from Sefaria (2026). Malbim has a new full translation (Feinstein 2026) of about 20 Nach books.
5. Mishneh Torah is 100% in English (Touger, CC-BY-NC). The Yerushalmi is 100% (Guggenheimer). Midrash Rabbah is 94% (Sefaria 2022, CC-BY).
6. The Shulchan Arukh is unevenly covered: OC 94%, EH 99%, YD 76%, CM 16%. The Mishnah Berurah (6%), Tur (3%) and nosei kelim (about 0%) have no free English.
7. The Talmud commentaries are the real gap: Rashi on Shas is 3%, Tosafot 10% (a few tractates partly), and the Rishonim and Acharonim are about 0%. No free full English exists anywhere.
8. For responsa there is only Sefaria's selective Responsa Anthology plus a few public-domain digests (Maharshal 91%, Maharam 30%).
9. AlHaTorah and Chabad are not usable sources: AlHaTorah has no commentary English and bans robots, and Chabad requires permission to republish. Sefaria-Export is the recommended bulk route, with a license on every file.
10. An AI Arukh HaShulchan translation (all 4 sections, se'if-level) exists but has no license. Ein Yaakov has a public-domain Glick translation for about 31 tractates that only needs alignment.
