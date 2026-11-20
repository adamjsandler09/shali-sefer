// Cached, rate-limited Sefaria fetcher (<= ~3.7 requests/second, every response cached on disk).
"use strict";
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const ROOT = path.resolve(__dirname, "../..");
const CACHE = path.join(ROOT, ".cache", "sefaria");
const SEF = "https://www.sefaria.org";
const UA = "TorahStudyAlignmentChecker/1.0 (offline research script; cached; <=4 req/s)";
const GAP = 270;
let last = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(p) {
  const url = SEF + p, h = crypto.createHash("sha1").update(url).digest("hex");
  const f = path.join(CACHE, h.slice(0, 2), h + ".json");
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, "utf8"));
  for (let attempt = 0; attempt < 6; attempt++) {
    const wait = last + GAP - Date.now(); if (wait > 0) await sleep(wait);
    last = Date.now();
    let r;
    try { r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } }); }
    catch { await sleep(2000 * (attempt + 1)); continue; }
    if (r.status === 429 || r.status >= 500) { await sleep(15000 * (attempt + 1)); continue; }
    let body; try { body = r.ok ? await r.json() : { error: "HTTP " + r.status }; } catch { body = { error: "bad json" }; }
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify(body));
    return body;
  }
  return { error: "failed" };
}
const enc = encodeURIComponent;
/** One request: Hebrew (optionally a named version) and English (optionally a named version). */
async function text(ref, heVer, enVer) {
  const q = "version=hebrew" + (heVer ? "%7C" + enc(heVer) : "") + "&version=english" + (enVer ? "%7C" + enc(enVer) : "");
  const d = await get(`/api/v3/texts/${enc(ref)}?${q}`);
  if (d.error || !d.versions) return null;
  const H = d.versions.find((v) => v.language === "he"), E = d.versions.find((v) => v.language === "en");
  return { he: H && H.text, en: E && E.text, heTitle: H && H.versionTitle, enTitle: E && E.versionTitle };
}
const shape = async (t) => get(`/api/shape/${enc(t)}`);
const toc = async () => get("/api/index");
module.exports = { get, text, shape, toc, CACHE };
