"""Translations written by hand (or by Claude in a chat), saved in the same format as translate.py.

    .venv/bin/python tools/manual.py dump "Rashi on Berakhot 2b" > lines.txt    # [id] hebrew, one per line
    .venv/bin/python tools/manual.py save "Rashi on Berakhot 2b" done.txt       # done.txt: id<TAB>literal
    .venv/bin/python tools/manual.py todo "Berakhot 2b"                         # which parts still lack a file

No API key and no cost: the Hebrew comes from Sefaria, the English from whoever writes done.txt.
"""
from __future__ import annotations

import datetime as dt
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import translate as T  # noqa: E402

BY = "Otzar Shalhevet (written in Claude Code), literal line-by-line"


def path_for(ref: str) -> Path:
    return T.OUT / (re.sub(r"[^\w]+", "_", ref).strip("_") + ".json")


def dump(ref: str):
    ref, version, lic, text = T.fetch_hebrew(ref)
    for ln in T.build_lines(text):
        print(f"[{ln['id']}] {ln['he']}")


def save(ref: str, done: str):
    ref, version, lic, text = T.fetch_hebrew(ref)
    lines = T.build_lines(text)
    got = {}
    for row in Path(done).read_text(encoding="utf-8").splitlines():
        m = re.match(r"\[?([\w.]+)\]?\t(.+)", row.strip("\n"))
        if m:
            got[m[1]] = m[2].strip()
    missing = [ln["id"] for ln in lines if ln["id"] not in got]
    if missing:
        print(f"! {len(missing)} lines without English: {missing[:8]}")
    doc = {
        "ref": ref,
        "hebrew_source": {"version": version, "license": lic, "from": "Sefaria"},
        "translation": {"by": BY, "created": dt.date.today().isoformat()},
        "lines": [{**ln, "literal": got[ln["id"]], "note": ""} for ln in lines if ln["id"] in got],
    }
    T.OUT.mkdir(exist_ok=True)
    p = path_for(ref)
    p.write_text(json.dumps(doc, ensure_ascii=False, indent=1))
    print(f"✓ {ref}: {len(doc['lines'])}/{len(lines)} lines → {p.relative_to(T.ROOT)}")


def todo(ref: str):
    for r in T.expand(ref, True):
        print(("✓ " if path_for(r).exists() else "· ") + r)


if __name__ == "__main__":
    cmd, *rest = sys.argv[1:] or ["-h"]
    {"dump": lambda: dump(rest[0]), "save": lambda: save(rest[0], rest[1]), "todo": lambda: todo(rest[0])}.get(
        cmd, lambda: print(__doc__))()
