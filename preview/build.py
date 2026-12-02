"""Build the clickable preview into dist/shali-sefer-preview.html for Otzar Shalhevet (one self-contained page).

Run:  python3 preview/build.py      then open preview/dist/index.html in a browser.
"""
import base64, os, urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
p = lambda *a: os.path.join(HERE, *a)
font = lambda f: base64.b64encode(open(p("fonts", f), "rb").read()).decode()

fonts_css = (
    f'@font-face {{ font-family: "Mekorot Rashi"; src: url(data:font/ttf;base64,{font("Mekorot-Rashi.ttf")}) format("truetype"); font-weight: 400; font-display: block; }}\n'
    f'@font-face {{ font-family: "Mekorot Vilna"; src: url(data:font/ttf;base64,{font("Mekorot-Vilna.ttf")}) format("truetype"); font-weight: 400; font-display: block; }}\n'
    f'@font-face {{ font-family: "Mekorot Vilna"; src: url(data:font/ttf;base64,{font("Mekorot-Vilna-Bold.ttf")}) format("truetype"); font-weight: 700; font-display: block; }}\n'
)
data = open(p("data", "sefaria-data.json"), encoding="utf-8").read().replace("</", "<\\/")
body = "".join([
    '<title>Otzar Shalhevet</title>\n<meta name="claude:viewport-fit-sides" content="cover">\n<style>\n',
    open(p("app.css"), encoding="utf-8").read(), fonts_css,
    '.brand .mark { background: url(data:image/png;base64,' + base64.b64encode(open(p("icons", "mark.png"), "rb").read()).decode() + ') center / cover no-repeat; color: transparent; font-size: 0; }\n',
    '\n</style>\n<div id="app" class="app"></div>\n',
    '<script src="https://cdn.jsdelivr.net/npm/daf-renderer@1.1.4/dist/daf-renderer.umd.js"></script>\n',
    '<script type="application/json" id="data">', data, '</script>\n<script>\n',
    open(p("app.js"), encoding="utf-8").read(), '\n</script>\n',
])
os.makedirs(p("dist"), exist_ok=True)
open(p("dist", "shali-sefer-preview.html"), "w", encoding="utf-8").write(body)  # artifact body
open(p("dist", "index.html"), "w", encoding="utf-8").write(
    '<!doctype html><html><head><meta charset="utf-8">'
    '<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">'
    + '<link rel="icon" type="image/png" href="data:image/png;base64,' + base64.b64encode(open(p("icons", "favicon.png"), "rb").read()).decode() + '">'
    + '</head><body>'
    + body + "</body></html>")
os.makedirs(p("dist", "data"), exist_ok=True)
open(p("dist", "data", "lexalign.json"), "wb").write(open(p("data", "lexalign.json"), "rb").read())
print("built preview/dist/index.html")

# The website (what Vercel serves): site/index.html + our translations, nothing else from the repo.
import shutil, glob, json
site = os.path.join(os.path.dirname(p("")), "..", "site")
site = os.path.normpath(site)
shutil.rmtree(site, ignore_errors=True)
os.makedirs(os.path.join(site, "translations"))
html = open(p("dist", "index.html"), encoding="utf-8").read().replace(
    '<meta charset="utf-8">', '<meta charset="utf-8"><meta name="apple-mobile-web-app-capable" content="yes">'
    '<meta name="theme-color" content="#f4ecdb"><meta name="description" content="Otzar Shalhevet: learn Gemara, Tanach and every sefer with a literal line-by-line translation.">', 1)
html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">'
    '<meta name="apple-mobile-web-app-status-bar-style" content="default"><meta name="apple-mobile-web-app-title" content="Otzar">'
    '<meta name="mobile-web-app-capable" content="yes"><link rel="apple-touch-icon" href="/apple-touch-icon.png">'
    '<link rel="manifest" href="/manifest.webmanifest">', 1)
open(os.path.join(site, "index.html"), "w", encoding="utf-8").write(html)
os.makedirs(os.path.join(site, "data"), exist_ok=True)
if os.path.exists(p("data", "lexalign.json")):
    shutil.copy(p("data", "lexalign.json"), os.path.join(site, "data", "lexalign.json"))
for f in ("apple-touch-icon.png", "icon-192.png", "icon-512.png"):
    shutil.copy(p("icons", f), os.path.join(site, f))
open(os.path.join(site, "manifest.webmanifest"), "w").write(json.dumps({
    "name": "Otzar Shalhevet", "short_name": "Otzar", "start_url": "/", "scope": "/", "display": "standalone",
    "orientation": "any", "background_color": "#f4ecdb", "theme_color": "#f4ecdb",
    "icons": [{"src": "/icon-192.png", "sizes": "192x192", "type": "image/png"},
              {"src": "/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any maskable"}]}))
for f in glob.glob(os.path.join(os.path.dirname(site), "translations", "*.json")):
    if os.path.basename(f) != "edits.json":
        shutil.copy(f, os.path.join(site, "translations"))
# the Tannaim and Amoraim (names and generations, from Sefaria's topics) for the sage cards
if os.path.exists(os.path.join(os.path.dirname(site), "data", "sages.json")):
    os.makedirs(os.path.join(site, "data"), exist_ok=True)
    shutil.copy(os.path.join(os.path.dirname(site), "data", "sages.json"), os.path.join(site, "data", "sages.json"))
# our own written daf notes (Flow per daf, Foundations per perek), fetched by the page when that daf opens
notes_src = os.path.join(os.path.dirname(site), "data", "notes")
if os.path.isdir(notes_src):
    shutil.copytree(notes_src, os.path.join(site, "notes"), dirs_exist_ok=True)
os.makedirs(os.path.join(site, "data"), exist_ok=True)  # learned word-association table, fetched lazily by the page
shutil.copy(p("data", "lexalign.json"), os.path.join(site, "data", "lexalign.json"))
print(f"built site/ ({len(os.listdir(os.path.join(site, 'translations')))} translation files)")
