"""Local server for Otzar Shalhevet.

    .venv/bin/python tools/serve.py            # http://localhost:8767/preview/dist/index.html

Serves the repo as static files, plus:
  POST /api/translate        {ref, lines:[{id, he}]}  -> {translations:{id: literal}}   (our own literal English)
  GET  /api/edits/approved?ref=...                    -> {edits:[{he, literal}]}       (approved user edits)
  POST /api/edits            {ref, he, old, literal, note, by}  -> {ok, id}            (suggest an edit; waits for an admin)
  GET  /api/edits?status=pending                      (admin)  -> {edits:[...]}
  POST /api/edits/<id>/approve | /reject               (admin)

Admin requests carry the header  X-Admin-Token: <token>. The token is printed on start
and kept in translations/.admin-token (git-ignored). Edits live in translations/edits.json.
"""
from __future__ import annotations

import json
import os
import re
import secrets
import sys
import threading
import time
import uuid
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, str(Path(__file__).resolve().parent))
import translate as T  # noqa: E402  (SYSTEM, request_params, check, Translation)

ROOT = T.ROOT
CACHE = ROOT / "translations" / "cache"
EDITS = ROOT / "translations" / "edits.json"
TOKEN_FILE = ROOT / "translations" / ".admin-token"
PORT = int(os.environ.get("PORT", "8767"))
lock = threading.Lock()


def admin_token() -> str:
    TOKEN_FILE.parent.mkdir(parents=True, exist_ok=True)
    if not TOKEN_FILE.exists():
        TOKEN_FILE.write_text(secrets.token_urlsafe(18))
    return TOKEN_FILE.read_text().strip()


def load_edits() -> list[dict]:
    try:
        return json.loads(EDITS.read_text())
    except (FileNotFoundError, json.JSONDecodeError):
        return []


def save_edits(edits: list[dict]):
    EDITS.parent.mkdir(parents=True, exist_ok=True)
    EDITS.write_text(json.dumps(edits, ensure_ascii=False, indent=1))


def slug(ref: str) -> str:
    return re.sub(r"[^\w]+", "_", ref).strip("_")


# ---------- our own literal translations, on demand, cached by Hebrew line ----------
_client = None


def client():
    global _client
    if _client is None:
        if not os.environ.get("ANTHROPIC_API_KEY"):
            return None
        import anthropic
        _client = anthropic.Anthropic()
    return _client


def translate(ref: str, lines: list[dict]) -> dict[str, str]:
    path = CACHE / f"{slug(ref)}.json"
    with lock:
        cache = json.loads(path.read_text()) if path.exists() else {}
    out = {ln["id"]: cache[ln["he"]] for ln in lines if ln["he"] in cache}
    todo = [ln for ln in lines if ln["id"] not in out]
    if not todo:
        return out
    c = client()
    if c is None:
        raise PermissionError("no_key")
    with c.beta.messages.stream(**T.request_params(ref, todo), betas=["server-side-fallback-2026-07-01"], fallbacks="default") as s:
        msg = s.get_final_message()
    if msg.stop_reason == "refusal":
        raise RuntimeError("declined")
    result = T.Translation.model_validate_json(T.text_of(msg))
    got = {ln.id: ln.literal.strip() for ln in result.lines if ln.literal.strip()}
    he_of = {ln["id"]: ln["he"] for ln in todo}
    with lock:
        cache = json.loads(path.read_text()) if path.exists() else {}
        for i, lit in got.items():
            if i in he_of:
                cache[he_of[i]] = lit
                out[i] = lit
        CACHE.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(cache, ensure_ascii=False, indent=1))
    return out


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)

    def log_message(self, fmt, *args):
        if "/api/" in (args[0] if args else ""):
            super().log_message(fmt, *args)

    def send_json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def body(self) -> dict:
        n = int(self.headers.get("Content-Length") or 0)
        if n > 200_000:
            raise ValueError("too large")
        return json.loads(self.rfile.read(n) or b"{}")

    def is_admin(self) -> bool:
        return secrets.compare_digest(self.headers.get("X-Admin-Token", ""), admin_token())

    def do_GET(self):
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        if u.path == "/api/edits/approved":
            ref = q.get("ref", "")
            return self.send_json({"edits": [{"he": e["he"], "literal": e["literal"]} for e in load_edits()
                                             if e["status"] == "approved" and e["ref"] == ref]})
        if u.path == "/api/edits":
            if not self.is_admin():
                return self.send_json({"error": "not_admin"}, 403)
            st = q.get("status", "pending")
            return self.send_json({"edits": [e for e in load_edits() if st == "all" or e["status"] == st]})
        if u.path == "/api/admin/check":
            return self.send_json({"admin": self.is_admin()})
        return super().do_GET()

    def do_POST(self):
        u = urlparse(self.path)
        try:
            data = self.body()
        except (ValueError, json.JSONDecodeError):
            return self.send_json({"error": "bad_request"}, 400)

        if u.path == "/api/translate":
            lines = [{"id": str(ln["id"]), "he": str(ln["he"])} for ln in data.get("lines", []) if ln.get("he")][:120]
            try:
                return self.send_json({"translations": translate(str(data.get("ref", "")), lines)})
            except PermissionError:
                return self.send_json({"error": "no_key"}, 503)
            except Exception as e:  # noqa: BLE001
                return self.send_json({"error": str(e)[:200]}, 502)

        if u.path == "/api/edits":
            lit = str(data.get("literal", "")).strip()
            he = str(data.get("he", "")).strip()
            if not lit or not he or len(lit) > 600:
                return self.send_json({"error": "bad_request"}, 400)
            e = {"id": uuid.uuid4().hex[:10], "ref": str(data.get("ref", ""))[:200], "he": he[:600],
                 "old": str(data.get("old", ""))[:600], "literal": lit, "note": str(data.get("note", ""))[:400],
                 "by": str(data.get("by", ""))[:60] or "anonymous", "at": int(time.time()), "status": "pending"}
            with lock:
                edits = load_edits()
                edits.append(e)
                save_edits(edits)
            return self.send_json({"ok": True, "id": e["id"]})

        m = re.fullmatch(r"/api/edits/(\w+)/(approve|reject)", u.path)
        if m:
            if not self.is_admin():
                return self.send_json({"error": "not_admin"}, 403)
            with lock:
                edits = load_edits()
                e = next((x for x in edits if x["id"] == m[1]), None)
                if not e:
                    return self.send_json({"error": "not_found"}, 404)
                if "literal" in data and str(data["literal"]).strip():  # admin may touch it up before approving
                    e["literal"] = str(data["literal"]).strip()[:600]
                e["status"] = "approved" if m[2] == "approve" else "rejected"
                e["decided"] = int(time.time())
                if e["status"] == "approved":  # newest approved wording wins for that line
                    for x in edits:
                        if x is not e and x["status"] == "approved" and x["ref"] == e["ref"] and x["he"] == e["he"]:
                            x["status"] = "superseded"
                save_edits(edits)
            return self.send_json({"ok": True})

        return self.send_json({"error": "not_found"}, 404)


if __name__ == "__main__":
    tok = admin_token()
    print(f"Otzar Shalhevet → http://localhost:{PORT}/preview/dist/index.html")
    print(f"Admin token (for approving edits): {tok}")
    if not os.environ.get("ANTHROPIC_API_KEY"):
        print("No ANTHROPIC_API_KEY set: new translations are off; edits and cached translations still work.")
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
