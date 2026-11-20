"""Literal, line-by-line English for any Sefaria text, saved once and reused forever.

Each section (an amud, a perek, a siman) is split into the same short lines the reader
steps through (about one printed line of Hebrew). Claude translates every line literally,
in the order of the Hebrew, and the result is checked and saved to translations/.

    python3 tools/translate.py "Berakhot 2b"                 # Gemara + Rashi + Tosafot, now
    python3 tools/translate.py "Rashi on Genesis 28"         # any single text
    python3 tools/translate.py "Berakhot 3a" "Berakhot 3b" --batch   # queue at half price
    python3 tools/translate.py --collect msgbatch_...        # save a finished batch

Needs an Anthropic API key (ANTHROPIC_API_KEY in the environment, or `ant auth login`).
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import pathlib
import re
import sys
import urllib.parse
import urllib.request

import anthropic
from anthropic.types.message_create_params import MessageCreateParamsNonStreaming
from anthropic.types.messages.batch_create_params import Request
from pydantic import BaseModel, ValidationError

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "translations"
MODEL = "claude-opus-5-5"
EFFORT = "medium"  # raise to "high" if spot checks show errors; it costs more

SYSTEM = """You translate Torah texts (Tanach, Mishnah, Gemara, Rishonim, Acharonim, halachah) into literal English for a reader who learns from the Hebrew/Aramaic.

For every numbered line, give the literal translation of exactly that line:
- Follow the Hebrew/Aramaic word order as far as English allows, and add nothing that is not in the line.
- Do not explain, summarize or resolve the argument. If a word or two are needed for the English to make sense, put them in [square brackets].
- A line may stop mid-sentence; translate it as a fragment, so that reading the lines in order gives the whole passage.
- Expand abbreviations (ר״ת → Rabbeinu Tam, א״כ → if so, וכו׳ → etc.).
- Keep familiar terms in yeshiva transliteration: Shema, Kohanim, terumah, mitzvah, korban, tamei, tahor, beraisa, Tanna, Gemara, Rashi, Tosafos, pasuk, perek, daf, Hashem.
- Write names as learners say them: Rabbi Eliezer, Rabban Gamliel, Rava, Abaye, Rav Yehudah.
- Put a quoted pasuk in quotation marks.
- In "note", give at most 12 words of plain explanation only when a learner would otherwise be lost; otherwise leave it empty."""


# ---------------------------------------------------------------- Sefaria

def sefaria(path: str):
    """GET from Sefaria, retrying its occasional timeouts."""
    import time
    import urllib.error
    for attempt in range(4):
        try:
            req = urllib.request.Request("https://www.sefaria.org" + path,
                                         headers={"User-Agent": "OtzarShalhevet/0.1 (Torah study app; translation tool)"})
            with urllib.request.urlopen(req, timeout=90) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code < 500 or attempt == 3:
                raise
        except urllib.error.URLError:
            if attempt == 3:
                raise
        time.sleep(3 * (attempt + 1))


def fetch_hebrew(ref: str):
    """Hebrew of a section, as a list of segments (each a list of comments for commentaries)."""
    q = "version=hebrew"
    if not ref.split(" on ")[0].startswith(("Rashi", "Tosafot")) and _is_talmud(ref):
        # the punctuated Gemara text marks clause breaks, so lines end at natural pauses
        q = "version=hebrew|" + urllib.parse.quote("William Davidson Edition - Vocalized Aramaic")
    data = sefaria(f"/api/v3/texts/{urllib.parse.quote(ref)}?{q}")
    if "error" in data:
        raise SystemExit(f"Sefaria: {data['error']}")
    v = data["versions"][0]
    return data["ref"], v["versionTitle"], v.get("license"), v["text"]


def _is_talmud(ref: str) -> bool:
    return bool(re.search(r"\s\d+[ab]\b", ref))


# ---------------------------------------------------------------- the reader's lines

NIKUD = re.compile(r"[֑-ׇ]")
END = re.compile(r"[.:,?;]['\"״׳)]*$")


def words(html: str) -> list[str]:
    text = re.sub(r"<[^>]+>", " ", html).replace("&nbsp;", " ").replace("&thinsp;", "")
    return text.split()


STRONG = re.compile(r"[.?!:;]['\"״׳)\]]*$")
WEAK = re.compile(r",['\"״׳)\]]*$")


def split_lines(raw: list[str], longest: int = 7) -> list[tuple[int, int]]:
    """Same split as the reader (splitLines in preview/app.js, without its English-confirmed "every comma" pass).
    A stand-alone dash is not a word: it marks the word before it ("–,") and stays with that word's line.
    Returns ranges over `raw`."""
    ws, idx = [], []
    for k, w in enumerate(raw):
        if NIKUD.sub("", re.sub(r"[.,:;?!״\"“”—–()\[\]]", "", w)):
            ws.append(w)
            idx.append(k)
        elif re.search(r"[—–-]", w) and ws and not re.search(r"[.,?!:;]['\"״׳)\]]*$", ws[-1]):
            ws[-1] += "–,"
    idx.append(len(raw))
    return [(idx[a], idx[b]) for a, b in _split(ws, longest)]


def _split(ws: list[str], longest: int) -> list[tuple[int, int]]:
    """A full stop always ends a line; a comma only when the sentence doesn't fit on one line and the cut doesn't
    strand its last 1-2 words; a lone leftover word joins the line before. A dash always ends a clause (a line of its
    own however short), and so does the comma-set-off clause right after it ("אם יש לו דמים – חייב, …")."""
    out, a, after_dash = [], 0, False

    def cut(i, dash=False):
        nonlocal a, after_dash
        out.append((a, i + 1))
        a = i + 1
        after_dash = dash

    for i, w in enumerate(ws):
        n = i - a + 1
        if w.endswith("–,") and n >= 2:
            cut(i, True)
            continue
        if after_dash and WEAK.search(w):
            cut(i)
            continue
        if STRONG.search(w):
            # a one-word colon ("בכסף:") introduces what follows: it joins the next line; a one-word full stop/question stands alone
            if n > 1 or i == len(ws) - 1 or re.search(r"[.?!][\"״׳)\]]*$", w):
                cut(i)
            continue
        plain = re.sub(r"[.,:;?!״\"“”—–()\[\]]", "", NIKUD.sub("", w))
        # a coordinated pair ("X ואנדרוגינוס,") stays with what follows
        if WEAK.search(w) and n >= 2 and not (n == 2 and re.match(r"ו.", plain)):
            k = i + 1
            while k < len(ws) and not STRONG.search(ws[k]):
                k += 1
            if k - a + 1 > longest and not (k < len(ws) and k - i <= 2):
                cut(i)
                continue
        # never cut after a title or "son of": the name that follows belongs on the same line
        if re.sub(r"[׳']", "", plain) in ("רב", "רבי", "רבן", "מר", "בר", "בן", "ר", "אבא"):
            continue
        if n >= longest + 3 or (n >= longest and not any(STRONG.search(x) or WEAK.search(x) for x in ws[i + 1:i + 4])):
            cut(i)
    if a < len(ws):
        if out and len(ws) - a <= 1:
            out[-1] = (out[-1][0], len(ws))
        else:
            out.append((a, len(ws)))
    return out or [(0, len(ws))]


def units(text) -> list[dict]:
    """Flatten a section into translatable units: one per segment, or one per comment."""
    out = []
    for s, seg in enumerate(text if isinstance(text, list) else [text]):
        if isinstance(seg, list):
            for j, c in enumerate(seg):
                if isinstance(c, str) and c.strip():
                    out.append({"key": f"{s}_{j}", "seg": s, "he": c})
        elif isinstance(seg, str) and seg.strip():
            out.append({"key": f"{s}", "seg": s, "he": seg})
    return out


def build_lines(text) -> list[dict]:
    lines = []
    for u in units(text):
        ws = words(u["he"])
        for k, (a, b) in enumerate(split_lines(ws)):
            lines.append({"id": f"{u['key']}.{k}", "unit": u["key"], "seg": u["seg"],
                          "from": a, "to": b, "he": NIKUD.sub("", " ".join(ws[a:b]))})
    return lines


# ---------------------------------------------------------------- the request

class Line(BaseModel):
    id: str
    literal: str
    note: str


class Translation(BaseModel):
    lines: list[Line]


SCHEMA = {
    "type": "object",
    "properties": {
        "lines": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"id": {"type": "string"}, "literal": {"type": "string"}, "note": {"type": "string"}},
                "required": ["id", "literal", "note"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["lines"],
    "additionalProperties": False,
}


def request_params(ref: str, lines: list[dict]) -> dict:
    body = "\n".join(f"[{ln['id']}] {ln['he']}" for ln in lines)
    return {
        "model": MODEL,
        "max_tokens": 32000,
        "thinking": {"type": "adaptive"},
        "output_config": {"effort": EFFORT, "format": {"type": "json_schema", "schema": SCHEMA}},
        "system": SYSTEM,
        "messages": [{"role": "user", "content": f"Source: {ref}\nTranslate each line. Return one entry per id, in order.\n\n{body}"}],
    }


def check(lines: list[dict], result: Translation) -> list[str]:
    """Problems that make a translation unusable in the reader."""
    problems = []
    got = {ln.id: ln for ln in result.lines}
    for ln in lines:
        t = got.get(ln["id"])
        if not t or not t.literal.strip():
            problems.append(f"{ln['id']}: missing")
            continue
        he_n, en_n = len(ln["he"].split()), len(t.literal.split())
        if en_n > he_n * 3 + 8:  # a literal line can't be much longer than its Hebrew
            problems.append(f"{ln['id']}: too long ({en_n} words for {he_n})")
        if len(t.note.split()) > 14:
            problems.append(f"{ln['id']}: note too long")
    return problems


def save(ref: str, version: str, license_: str | None, lines: list[dict], result: Translation, usage=None):
    got = {ln.id: ln for ln in result.lines}
    doc = {
        "ref": ref,
        "hebrew_source": {"version": version, "license": license_, "from": "Sefaria"},
        "translation": {"by": f"Claude ({MODEL}), literal line-by-line", "created": dt.date.today().isoformat()},
        "lines": [{**ln, "literal": got[ln["id"]].literal, "note": got[ln["id"]].note} for ln in lines if ln["id"] in got],
    }
    if usage is not None:
        doc["translation"]["tokens"] = {"input": usage.input_tokens, "output": usage.output_tokens}
    OUT.mkdir(exist_ok=True)
    path = OUT / (re.sub(r"[^\w]+", "_", ref).strip("_") + ".json")
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=1))
    return path


def text_of(message) -> str:
    return "".join(b.text for b in message.content if b.type == "text")


# ---------------------------------------------------------------- run now

def translate_now(client: anthropic.Anthropic, ref: str, force: bool):
    ref, version, license_, text = fetch_hebrew(ref)
    path = OUT / (re.sub(r"[^\w]+", "_", ref).strip("_") + ".json")
    if path.exists() and not force:
        print(f"✓ {ref} already translated ({path.relative_to(ROOT)})")
        return
    lines = build_lines(text)
    for attempt in (1, 2):
        params = request_params(ref, lines)
        # Refused requests are re-run on Anthropic's recommended fallback model.
        with client.beta.messages.stream(**params, betas=["server-side-fallback-2026-07-01"], fallbacks="default") as stream:
            msg = stream.get_final_message()
        if msg.stop_reason == "refusal":
            print(f"✗ {ref}: declined ({getattr(msg.stop_details, 'category', None)})")
            return
        if msg.stop_reason == "max_tokens":
            print(f"✗ {ref}: output cut off; split the section into smaller refs")
            return
        try:
            result = Translation.model_validate_json(text_of(msg))
        except ValidationError as e:
            print(f"… {ref}: unreadable output, retrying ({e.error_count()} errors)")
            continue
        problems = check(lines, result)
        if problems and attempt == 1:
            print(f"… {ref}: {len(problems)} problems, retrying: {problems[:3]}")
            continue
        out = save(ref, version, license_, lines, result, msg.usage)
        print(f"✓ {ref}: {len(lines)} lines → {out.relative_to(ROOT)}  "
              f"(tokens in {msg.usage.input_tokens:,}, out {msg.usage.output_tokens:,})"
              + (f"  ⚠ {len(problems)} problems left" if problems else ""))
        return


# ---------------------------------------------------------------- batch (half price)

def submit_batch(client: anthropic.Anthropic, refs: list[str], force: bool):
    pending, requests = {}, []
    for r in refs:
        ref, version, license_, text = fetch_hebrew(r)
        path = OUT / (re.sub(r"[^\w]+", "_", ref).strip("_") + ".json")
        if path.exists() and not force:
            continue
        lines = build_lines(text)
        cid = f"t{len(requests)}"
        pending[cid] = {"ref": ref, "version": version, "license": license_, "lines": lines}
        requests.append(Request(custom_id=cid, params=MessageCreateParamsNonStreaming(**request_params(ref, lines))))
    if not requests:
        print("Nothing to translate.")
        return
    batch = client.messages.batches.create(requests=requests)
    OUT.mkdir(exist_ok=True)
    (OUT / f"_pending_{batch.id}.json").write_text(json.dumps(pending, ensure_ascii=False))
    print(f"Queued {len(requests)} sections as {batch.id}. Most finish within an hour.\n"
          f"Then run: python3 tools/translate.py --collect {batch.id}")


def collect_batch(client: anthropic.Anthropic, batch_id: str):
    batch = client.messages.batches.retrieve(batch_id)
    if batch.processing_status != "ended":
        c = batch.request_counts
        print(f"Still running: {c.processing} in progress, {c.succeeded} done.")
        return
    pending = json.loads((OUT / f"_pending_{batch_id}.json").read_text())
    for res in client.messages.batches.results(batch_id):
        job = pending[res.custom_id]  # results come back in any order
        if res.result.type != "succeeded":
            print(f"✗ {job['ref']}: {res.result.type} — run it again")
            continue
        msg = res.result.message
        try:
            result = Translation.model_validate_json(text_of(msg))
        except ValidationError:
            print(f"✗ {job['ref']}: unreadable output — run it again without --batch")
            continue
        problems = check(job["lines"], result)
        out = save(job["ref"], job["version"], job["license"], job["lines"], result, msg.usage)
        print(f"✓ {job['ref']} → {out.relative_to(ROOT)}" + (f"  ⚠ {len(problems)} problems" if problems else ""))


# ---------------------------------------------------------------- main

def expand(ref: str, with_commentaries: bool) -> list[str]:
    refs = [ref]
    if with_commentaries and _is_talmud(ref) and " on " not in ref:
        refs += [f"Rashi on {ref}", f"Tosafot on {ref}"]
    return refs


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("refs", nargs="*", help='Sefaria references, e.g. "Berakhot 2b"')
    ap.add_argument("--batch", action="store_true", help="queue through the Batches API at half price")
    ap.add_argument("--collect", metavar="BATCH_ID", help="save the results of a finished batch")
    ap.add_argument("--text-only", action="store_true", help="for a daf, skip Rashi and Tosafot")
    ap.add_argument("--force", action="store_true", help="translate again even if a file exists")
    ap.add_argument("--dry-run", action="store_true", help="show how each section is split; no API calls")
    args = ap.parse_args()

    if args.dry_run:
        for r in [r for ref in args.refs for r in expand(ref, not args.text_only)]:
            ref, version, _, text = fetch_hebrew(r)
            lines = build_lines(text)
            n = sum(len(ln["he"].split()) for ln in lines)
            print(f"{ref}: {len(lines)} lines, {n} Hebrew words  ({version})")
            for ln in lines[:4]:
                print(f"   [{ln['id']}] {ln['he']}")
        return

    client = anthropic.Anthropic()
    try:
        if args.collect:
            collect_batch(client, args.collect)
            return
        if not args.refs:
            ap.error("give at least one reference")
        refs = [r for ref in args.refs for r in expand(ref, not args.text_only)]
        if args.batch:
            submit_batch(client, refs, args.force)
        else:
            for r in refs:
                translate_now(client, r, args.force)
    except anthropic.AuthenticationError:
        sys.exit("No working Anthropic API key. Set ANTHROPIC_API_KEY or run `ant auth login`.")
    except anthropic.RateLimitError:
        sys.exit("Rate limited by the API. Wait a minute and run again; finished sections are kept.")
    except anthropic.APIConnectionError:
        sys.exit("Could not reach the Anthropic API. Check the internet connection.")


if __name__ == "__main__":
    main()
