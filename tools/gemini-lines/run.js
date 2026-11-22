#!/usr/bin/env node
// Gemini line pass for the Gemara (test): for each amud, Gemini reads the Aramaic (numbered words) and Steinsaltz's English
// (numbered words) and returns, per segment, the clause lines: which Aramaic words, which English words, and simpler words
// for hard ones. Output: data/gemini-lines/<Ref>.json (nothing on the site changes).
//
//   export GEMINI_API_KEY=...            (your key; never printed or saved by this script)
//   node tools/gemini-lines/run.js                       # the three test amudim
//   node tools/gemini-lines/run.js "Berakhot 2a" ...     # other amudim
//   node tools/gemini-lines/run.js Berakhot              # one masechet (skips amudim already done; stops at the daily limit)
//   node tools/gemini-lines/run.js --all                 # all of Shas (skips amudim already done; stops at the daily limit)
//   node tools/gemini-lines/run.js --list                # models your key can use
//   GEMINI_MODEL=<name> node tools/gemini-lines/run.js   # pick a model (default below)
"use strict";
const fs = require("fs"), path = require("path");
const C = require("../align-check/corpus"), A = C.A;

const KEY = (process.env.GEMINI_API_KEY || "").trim();
const MODEL = process.env.GEMINI_MODEL || "gemini-4-hydrogen";
const GAP = +(process.env.GEMINI_GAP_MS || 8000); // pause between requests (free tier limits)
const API = "https://generativelanguage.googleapis.com/v1beta";
const OUT = path.resolve(__dirname, "../../data/gemini-lines");
const DEFAULT_REFS = ["Kiddushin 2b", "Yoma 5a", "Sanhedrin 72a"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!KEY) { console.error("Set your key first:  export GEMINI_API_KEY=<your key>"); process.exit(1); }

async function call(pathq, body) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const r = await fetch(API + pathq, { method: body ? "POST" : "GET", headers: { "x-goog-api-key": KEY, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    if (r.ok) return r.json();
    const t = await r.text();
    // the free daily allowance is used up: stop the whole run (rerun tomorrow; finished amudim are skipped)
    if (r.status === 429 && /per.?day|PerDay|daily/i.test(t)) { const e = new Error("DAILY_LIMIT"); e.daily = true; throw e; }
    if (r.status === 429 || r.status >= 500) { const w = 30000 * (attempt + 1); console.log(`  busy/limit (${r.status}), waiting ${w / 1000}s…`); await sleep(w); continue; }
    throw new Error(`Gemini ${r.status}: ${t.slice(0, 300)}`);
  }
  throw new Error("Gemini kept refusing (rate limit). Try again later.");
}

const PROMPT = `You are preparing a line-by-line study view of the Babylonian Talmud.
For each segment below you get the Aramaic/Hebrew text as numbered words (H0, H1, …) and the William Davidson (Steinsaltz)
English as numbered words (E0, E1, …). In the English, **bold** words are the literal translation; the rest is explanation.

For EVERY segment, split it into short clause lines and pair each line with its English:
1. Hebrew lines: break by meaning, the way a teacher reads the Gemara aloud: a new line for each clause — a new speaker
   ("אמר רב…", "תנא"), a question, an answer, "אבל…", a quoted verse or mishna, a ruling (חייב / פטור / מותר / אסור)
   when it stands as its own conclusion. Typically 2–10 words. Never break inside a name ("רב יהודה") or inside a citation.
2. English: give each line the exact span of Steinsaltz's English that translates THAT line — no words that belong to
   the line before or after. Explanation words go with the line they explain (a lead-in like "Therefore the mishna
   taught:" belongs to the line with תנא, not the line before it). Keep the English in order.
3. Simpler words: where Steinsaltz uses a hard or formal word or phrase, suggest an easier one that means the same in
   context ("invalidates" → "disqualifies", "penetrated the ultimate mind-set" → "understood where he would end up").
   Only real improvements; most lines need none. Each swap must quote words that appear in that line's English exactly.
   The sentence must still read correctly with the swap in place (don't repeat a neighbouring word, keep the grammar).

Coverage rules (checked by a program): within a segment, the Hebrew ranges must cover H0…Hlast in order with no gaps or
overlaps, and the English ranges must cover E0…Elast in order with no gaps or overlaps. Ranges are [from, to) — "to" is
one past the last word.

Answer with JSON only, exactly this shape:
{"segments":[{"seg":<number>,"lines":[{"he":[from,to],"en":[from,to],"swaps":[["hard words","easier words"]]}]}]}`;

function segmentBlock(u, k) {
  const he = u.he.map((t, i) => `H${i}:${t.replace(A.NIKUD, "")}`).join(" ");
  const en = A.enWords(u.en).map((w, i) => `E${i}:${w.b ? "**" + w.w + "**" : w.w}`).join(" ");
  return `SEGMENT ${k}\nHEBREW: ${he}\nENGLISH: ${en}`;
}

function check(seg, u) {
  const nH = u.he.length, nE = A.enWords(u.en).length, L = seg && seg.lines;
  if (!Array.isArray(L) || !L.length) return "no lines";
  let h = 0, e = 0;
  for (const l of L) {
    if (!Array.isArray(l.he) || !Array.isArray(l.en)) return "bad range";
    if (l.he[0] !== h || l.he[1] <= l.he[0]) return `Hebrew gap/overlap at H${h}`;
    if (l.en[0] !== e || l.en[1] < l.en[0]) return `English gap/overlap at E${e}`;
    h = l.he[1]; e = l.en[1];
  }
  if (h !== nH) return `Hebrew ends at H${h}, not H${nH}`;
  if (e !== nE) return `English ends at E${e}, not E${nE}`;
  return null;
}

async function doAmud(ref) {
  const us = await C.units({ kind: "bavli", ref });
  if (!us.length) { console.log(`${ref}: no text found`); return; }
  const text = PROMPT + "\n\n" + us.map((u, k) => segmentBlock(u, k)).join("\n\n");
  let got = null, problems = [];
  for (let attempt = 0; attempt < 2 && !got; attempt++) {
    const r = await call(`/models/${MODEL}:generateContent`, { contents: [{ role: "user", parts: [{ text }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.2 } });
    const out = (r.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("");
    let j; try { j = JSON.parse(out); } catch { problems = ["answer was not valid JSON"]; await sleep(GAP); continue; }
    const byK = new Map((j.segments || []).map((s) => [s.seg, s]));
    problems = us.map((u, k) => { const e = check(byK.get(k), u); return e ? `segment ${k}: ${e}` : null; }).filter(Boolean);
    got = { j, byK };
    if (problems.length && attempt === 0) { console.log(`  ${problems.length} segment(s) failed the check, asking once more…`); got = null; await sleep(GAP); }
  }
  if (!got) got = { byK: new Map() };
  // any segment that still fails: ask for it alone (a much smaller task), up to 3 times
  for (const [k, u] of us.entries()) {
    for (let attempt = 0; attempt < 3 && check(got.byK.get(k), u); attempt++) {
      await sleep(GAP);
      try {
        const r = await call(`/models/${MODEL}:generateContent`, { contents: [{ role: "user", parts: [{ text: PROMPT + "\n\n" + segmentBlock(u, k) }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.2 } });
        const j = JSON.parse((r.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join(""));
        const seg = (j.segments || []).find((s) => s.seg === k) || (j.segments || [])[0];
        if (seg && !check(seg, u)) { got.byK.set(k, seg); console.log(`  segment ${k}: fixed on its own`); }
      } catch (e) { if (e.daily) throw e; /* otherwise try again */ }
    }
  }
  problems = us.map((u, k) => (check(got.byK.get(k), u) ? k : null)).filter((k) => k !== null);
  const segs = {};
  us.forEach((u, k) => {
    const s = Number(u.ref.split(":").pop()) - 1, seg = got.byK.get(k);
    if (check(seg, u)) return; // a segment that still fails keeps the site's own lines
    segs[s] = { n: u.he.length, lines: seg.lines.map((l) => ({ he: l.he, en: l.en, swaps: (l.swaps || []).filter((x) => Array.isArray(x) && x.length === 2) })) };
  });
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, ref.replace(/[^\w]+/g, "_") + ".json");
  fs.writeFileSync(file, JSON.stringify({ ref, model: MODEL, created: new Date().toISOString(), segs }, null, 1));
  const ok = Object.keys(segs).length;
  console.log(`${ref}: ${ok}/${us.length} segments done${problems.length ? ` (${problems.length} kept the old lines)` : ""} → ${path.relative(process.cwd(), file)}`);
}

(async () => {
  const args = process.argv.slice(2);
  if (args.includes("--list")) {
    const r = await call("/models?pageSize=200");
    (r.models || []).filter((m) => (m.supportedGenerationMethods || []).includes("generateContent")).forEach((m) => console.log(m.name.replace("models/", ""), "-", m.displayName));
    return;
  }
  let refs = args.filter((a) => !a.startsWith("--"));
  const all = args.includes("--all");
  if (all) {
    const list = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../.cache/list-bavli.json"), "utf8")).map((x) => x.ref);
    const done = new Set(fs.existsSync(OUT) ? fs.readdirSync(OUT) : []);
    refs = list.filter((r) => !done.has(r.replace(/[^\w]+/g, "_") + ".json"));
    console.log(`All of Shas: ${list.length - refs.length} of ${list.length} amudim already done, ${refs.length} to go.`);
  } else if (!refs.length) refs = DEFAULT_REFS;
  else if (refs.some((r) => !/ \d+[ab]$/.test(r))) {
    // a masechet name ("Berakhot", "Bava Metzia"): every amud of it, skipping those already done
    const list = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../.cache/list-bavli.json"), "utf8"));
    const done = new Set(fs.existsSync(OUT) ? fs.readdirSync(OUT) : []);
    refs = refs.flatMap((r) => {
      if (/ \d+[ab]$/.test(r)) return [r];
      const mine = list.filter((x) => x.book.toLowerCase() === r.toLowerCase()).map((x) => x.ref);
      if (!mine.length) { console.log(`No masechet called "${r}" (names as on Sefaria, e.g. "Bava Metzia").`); return []; }
      const todo = mine.filter((x) => !done.has(x.replace(/[^\w]+/g, "_") + ".json"));
      console.log(`${r}: ${mine.length - todo.length} of ${mine.length} amudim already done, ${todo.length} to go.`);
      return todo;
    });
  }
  console.log(`Model: ${MODEL}. ${refs.length} amud(im).`);
  for (const [i, ref] of refs.entries()) {
    try { await doAmud(ref); } catch (e) {
      if (e.daily) { console.log(`\nGoogle's free daily limit is used up. Stopped at ${ref}. Run the same command tomorrow to continue.`); return; }
      console.log(`${ref}: ${e.message}`); if (/40[13]/.test(e.message)) return;
    }
    if (i < refs.length - 1) await sleep(GAP);
  }
})();
