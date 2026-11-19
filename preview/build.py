"""Build the clickable preview into dist/shali-sefer-preview.html for Otzar Shalhevet (one self-contained page).

Run:  python3 preview/build.py      then open preview/dist/index.html in a browser.
"""
import base64, os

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
    '\n</style>\n<div id="app" class="app"></div>\n',
    '<script src="https://cdn.jsdelivr.net/npm/daf-renderer@1.1.4/dist/daf-renderer.umd.js"></script>\n',
    '<script type="application/json" id="data">', data, '</script>\n<script>\n',
    open(p("app.js"), encoding="utf-8").read(), '\n</script>\n',
])
os.makedirs(p("dist"), exist_ok=True)
open(p("dist", "shali-sefer-preview.html"), "w", encoding="utf-8").write(body)  # artifact body
open(p("dist", "index.html"), "w", encoding="utf-8").write(
    '<!doctype html><html><head><meta charset="utf-8">'
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"></head><body>'
    + body + "</body></html>")
print("built preview/dist/index.html")
