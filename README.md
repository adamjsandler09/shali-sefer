# Otzar Shalhevet (אוצר שלהבת): Torah study app

A Torah study app for Apple devices (iPad, iPhone and Mac) that reads like a printed sefer:
a real Vilna daf, Mikraos Gedolos for Chumash, Merkava-style phrase-by-phrase literal translation,
connections to Rishonim and Acharonim, and Apple Pencil writing on every page.

**Design sources:** the reading view follows Merkava's structure (our own code and translations);
menus, home and settings follow The Shali Special's look. Texts come from [Sefaria](https://www.sefaria.org)
under each text's own license.

## What's here

| Path | What it is |
|---|---|
| `preview/` | Clickable web preview of the design (HTML/CSS/JS). This is a mockup to agree on the look before the native app. |
| `preview/app.js`, `preview/app.css` | All of the preview's logic and styles. |
| `preview/data/sefaria-data.json` | Texts fetched from Sefaria for the preview: Berakhot 2a–2b (Gemara, Rashi, Tosafot, links), Bereshit 28 with Onkelos, Rashi, Ramban, Ibn Ezra, Sforno; calendar; library counts. |
| `preview/translations/` | Our own literal line-by-line translations (Rashi and Tosafot on Berakhot 2a) and in-context word meanings. |
| `preview/fonts/` | Mekorot-Vilna and Mekorot-Rashi (see `FONTS-LICENSES.md`). |
| `app/` *(coming next)* | The native SwiftUI app for iPad, iPhone and Mac. |

## Run the preview

```bash
python3 preview/build.py
open preview/dist/index.html
```

`build.py` puts everything (fonts, data, code) into one self-contained HTML file.
Live shared preview: https://claude.ai/artifact/7ZgsCPot2NX8v4za9L7hwJ (ask Adam for access).

## Translations

No free literal translation exists for most of the library, so we make our own:
`tools/translate.py` splits each section into the reader's short lines and has Claude
translate every line literally (checked, then saved to `translations/`, once per section).

```bash
python3 -m venv .venv && .venv/bin/pip install -r tools/requirements.txt
export ANTHROPIC_API_KEY=...            # from console.anthropic.com
.venv/bin/python tools/translate.py "Berakhot 2b" --dry-run   # see the lines, free
.venv/bin/python tools/translate.py "Berakhot 2b"             # Gemara + Rashi + Tosafot
.venv/bin/python tools/translate.py "Berakhot 3a" "Berakhot 3b" --batch   # half price, ~1 hour
```

Each saved file records the Hebrew edition and its license, the model, and the date.

## How we work together

1. Clone the repo, make a branch for your change: `git checkout -b your-name/what-you-are-doing`
2. Commit, push, and open a pull request on GitHub. The other person reviews and merges.
3. Keep anything copyrighted out of the repo: no Merkava, AlHaTorah or HebrewBooks content, and no screenshots
   (`reference/` is ignored on purpose).

## Ground rules for the reading view

- English is shown one short clause at a time (about one printed line), literal by default.
- Only the first word of a perek is large, framed and alone at the top of the Gemara.
- Each page shows the next page's first word at its foot (catchword), as in a printed sefer.
- Credit Sefaria and show the license of every text and translation.

## Run it with our translations and edits

```
.venv/bin/python tools/serve.py
```

Then open http://localhost:8767/preview/dist/index.html.

- **Our own literal translations:** start the server with `ANTHROPIC_API_KEY` set. Any line without our translation is translated the first time someone opens it, and the result is cached in `translations/cache/`.
- **Suggested edits:** readers tap **Edit** on the translation strip. Each edit waits in `translations/edits.json` until an admin approves it at *Review edits* on the home page (or `#admin`). The admin token is printed when the server starts and kept in `translations/.admin-token`, which is not committed.
