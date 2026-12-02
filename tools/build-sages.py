#!/usr/bin/env python3
"""Build data/sages.json: every Tanna and Amora on Sefaria (topics "mishnaic-people" and "talmudic-people") with the Hebrew forms of
their name and their generation, so the reader can find them on any daf. Bios and teachers/students are read
from Sefaria when a card opens, so this file stays small.

  python3 tools/build-sages.py
"""
import json, os, re, urllib.request, concurrent.futures as cf

API = "https://www.sefaria.org/api/topics/"
NIKUD = re.compile(r"[֑-ׇ]")
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "data", "sages.json")


def get(path):
    req = urllib.request.Request(API + path, headers={"User-Agent": "otzar-build"})
    for _ in range(3):
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
                return json.load(r)
        except Exception:
            pass
    return None


def plain(t):
    t = NIKUD.sub("", t).replace("׳", "'").replace("״", '"')
    return " ".join(re.sub(r"[^א-ת'\" ]", " ", t).split())


def one(slug):
    d = get(slug)
    if not d:
        return None
    titles = d.get("titles") or []
    en = next((t["text"] for t in titles if t.get("lang") == "en" and t.get("primary")), slug)
    he = sorted({plain(t["text"]) for t in titles if t.get("lang") == "he" and plain(t["text"])}, key=len, reverse=True)
    gen = (d.get("properties") or {}).get("generation", {})
    gen = gen.get("value") if isinstance(gen, dict) else gen
    hep = next((plain(t["text"]) for t in titles if t.get("lang") == "he" and t.get("primary")), he[0] if he else "")
    return {"slug": slug, "en": en, "heName": hep, "he": he, "gen": gen or ""}


def main():
    # Amoraim are filed under "talmudic-people", Tannaim under "mishnaic-people"
    slugs = []
    for cat in ("mishnaic-people", "talmudic-people"):
        root = get(cat + "?with_links=1")
        slugs += [x["topic"] for x in root["links"]["is-category-of"]["links"] if x["topic"] not in slugs]
    with cf.ThreadPoolExecutor(4) as ex:
        people = [p for p in ex.map(one, slugs) if p and p["he"]]
    people.sort(key=lambda p: p["slug"])
    json.dump({"source": "Sefaria topics (mishnaic-people, talmudic-people)", "people": people}, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(f"wrote {OUT}: {len(people)} of {len(slugs)} people")


if __name__ == "__main__":
    main()
