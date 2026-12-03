#!/usr/bin/env python3
"""Check written daf notes (docs/notes-writing-guide.md).

  python3 tools/notes-check.py data/notes/flow/Arakhin-14a.json [more files…]
  python3 tools/notes-check.py data/notes            # every file under a folder

Flow files: valid shape, 5–12 steps, known types, refTo points back, and every "he" quote is found word for word
in Sefaria's Hebrew of that amud (nikud, HTML and punctuation ignored). Foundations files: valid shape, 6–10 terms.
Prints one line per problem; exits 1 if there were any.
"""
import json, os, re, subprocess, sys, urllib.parse

NIKUD = re.compile(r"[֑-ׇ]")
TYPES = {"q", "a", "c", "p", "n"}
_cache = {}


def norm(t):
    t = re.sub(r"<[^>]+>", " ", t)
    t = NIKUD.sub("", t)
    t = re.sub(r"[^א-ת\s]", " ", t)
    return " ".join(t.split())


def hebrew_of(ref):
    if ref not in _cache:
        url = "https://www.sefaria.org/api/v3/texts/" + urllib.parse.quote(ref) + "?version=hebrew"
        # curl, not urllib: Python's urllib has hung on Sefaria for some writers
        out = subprocess.run(["curl", "-s", "-m", "40", "--retry", "2", "-A", "notes-check", url], capture_output=True, timeout=130).stdout
        d = json.loads(out)
        def flat(x):
            return [z for y in x for z in flat(y)] if isinstance(x, list) else [x or ""]
        _cache[ref] = norm(" ".join(flat(d["versions"][0]["text"])))
    return _cache[ref]


def check_flow(path, d, bad):
    for k in ("ref", "summary", "steps"):
        if k not in d:
            bad(f"missing {k}")
    steps = d.get("steps") or []
    if not 5 <= len(steps) <= 12:
        bad(f"{len(steps)} steps (want 5–12)")
    try:
        heb = hebrew_of(d.get("ref", ""))
    except Exception as e:
        heb = None
        bad(f"couldn't fetch Sefaria Hebrew for {d.get('ref')}: {e}")
    for i, s in enumerate(steps, 1):
        if s.get("type") not in TYPES:
            bad(f"step {i}: type {s.get('type')!r}")
        if not (s.get("en") or "").strip():
            bad(f"step {i}: empty en")
        q = norm(s.get("he") or "")
        if not q:
            bad(f"step {i}: empty he")
        elif len(q.split()) > 12:
            bad(f"step {i}: he quote has {len(q.split())} words (max 12)")
        elif heb is not None and q not in heb:
            bad(f"step {i}: he quote not found on the daf: {s.get('he')}")
        r = s.get("refTo")
        if r is not None and not (isinstance(r, int) and 1 <= r < i):
            bad(f"step {i}: refTo {r!r} must be an earlier step number")
    m = d.get("machlokes")
    if m is not None:
        cols = m.get("cols") or []
        if not 2 <= len(cols) <= 4:
            bad(f"machlokes: {len(cols)} columns (want 2–4)")
        for j, row in enumerate(m.get("rows") or [], 1):
            if len(row.get("cells") or []) != len(cols):
                bad(f"machlokes row {j}: {len(row.get('cells') or [])} cells for {len(cols)} columns")
        if m.get("ruling") is not None and len(m["ruling"]) != len(cols):
            bad("machlokes ruling: one entry per column")


def check_found(path, d, bad):
    for k in ("tractate", "perek", "name", "terms"):
        if k not in d:
            bad(f"missing {k}")
    terms = d.get("terms") or []
    if not 6 <= len(terms) <= 10:
        bad(f"{len(terms)} terms (want 6–10)")
    for i, t in enumerate(terms, 1):
        for k in ("he", "en", "explain"):
            if not (t.get(k) or "").strip():
                bad(f"term {i}: empty {k}")


def main(args):
    files = []
    for a in args:
        if os.path.isdir(a):
            for root, _, names in os.walk(a):
                files += [os.path.join(root, n) for n in names if n.endswith(".json")]
        else:
            files.append(a)
    problems = 0
    for f in sorted(files):
        def bad(msg, f=f):
            nonlocal problems
            problems += 1
            print(f"{f}: {msg}")
        try:
            d = json.load(open(f, encoding="utf-8"))
        except Exception as e:
            bad(f"not valid JSON: {e}")
            continue
        (check_found if "/foundations/" in f else check_flow)(f, d, bad)
    print(f"checked {len(files)} files, {problems} problems")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
