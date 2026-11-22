#!/usr/bin/env node
// Learn a Hebrew/Aramaic -> English word-association table from Sefaria's own segment pairs (cached by fetch.js).
//   node tools/align-check/learn.js [--all] [--iters 6] [--out preview/data/lexalign.json]
// Method: IBM Model 1 EM in both directions (Hebrew->English and English->Hebrew) over a seeded random half of the
// Bavli + Mishnah + Tanach segments (the other half is held out for evaluation; --all trains on everything).
// Hebrew side: each token and, for a one-letter prefix (ו ה ב ל מ ש כ ד), also the stem; plus frequent two-word
// collocations found by count (no hand lists).  English side: lowercased light-stemmed words; Steinsaltz / Kulp use only the
// bold literal words.  Final association s = sqrt(p(e|h) * p(h|e)); each Hebrew form keeps its top few English words.
"use strict";
const fs = require("fs"), path = require("path");
const C = require("./corpus");
const { heldOut } = require("./lexsplit");
const A = C.A;

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf("--" + k); return i >= 0 ? args[i + 1] : d; };
const ALL = args.includes("--all"), HELDHALF = args.includes("--held"), ITERS = +opt("iters", 6);
const OUT = path.resolve(opt("out", path.resolve(__dirname, "../../preview/data/lexalign.json")));
const SEGS = path.resolve(__dirname, "../../.cache/lexsegs.json");

async function extract() {
  if (fs.existsSync(SEGS)) return JSON.parse(fs.readFileSync(SEGS, "utf8"));
  const segs = [];
  for (const kind of ["bavli", "mishnah", "tanach"]) {
    const list = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../.cache/list-" + kind + ".json"), "utf8"));
    let n = 0;
    for (const sec of list) {
      const us = await C.units(sec);
      for (const u of us) {
        const ew = A.enWords(u.en), anyBold = ew.some((t) => t.b);
        const en = (anyBold ? ew.filter((t) => t.b) : ew).map((t) => A.lexEn(t.w)).filter(Boolean);
        const he = u.he.map(A.lexHe).filter(Boolean);
        if (he.length && en.length) segs.push([kind, u.ref, he, en]);
      }
      if (++n % 500 === 0) process.stderr.write(`  ${kind} ${n}/${list.length}\n`);
    }
  }
  fs.writeFileSync(SEGS, JSON.stringify(segs));
  return segs;
}

/** IBM Model 1. S, T: arrays of Int32Array (source ids / target ids per segment). Returns rows[s] = {t: Int32Array sorted, p: Float32Array} (p(t|s)). */
function model1(S, T, nS, nT, minSrc, iters, label) {
  const freq = new Int32Array(nS);
  S.forEach((a) => a.forEach((s) => freq[s]++));
  // inverted index: source id -> segments
  const seg = Array.from({ length: nS }, () => []);
  S.forEach((a, i) => { let last = -1; for (const s of a) if (freq[s] >= minSrc && last !== i) { if (!seg[s].length || seg[s][seg[s].length - 1] !== i) seg[s].push(i); } });
  const rows = new Array(nS).fill(null), tmp = new Int32Array(nT);
  for (let s = 0; s < nS; s++) {
    if (freq[s] < minSrc) continue;
    const touched = [];
    for (const i of seg[s]) for (const t of T[i]) { if (!tmp[t]) touched.push(t); tmp[t]++; }
    touched.sort((a, b) => a - b);
    const ids = Int32Array.from(touched), p = new Float32Array(ids.length);
    for (let k = 0; k < ids.length; k++) { p[k] = 1 / ids.length; tmp[ids[k]] = 0; }
    rows[s] = { t: ids, p, c: new Float32Array(ids.length) };
  }
  const find = (r, t) => { let lo = 0, hi = r.t.length - 1; while (lo <= hi) { const m = (lo + hi) >> 1, v = r.t[m]; if (v === t) return m; if (v < t) lo = m + 1; else hi = m - 1; } return -1; };
  const NULLP = new Float32Array(nT).fill(1 / nT), NULLC = new Float32Array(nT);
  for (let it = 0; it < iters; it++) {
    for (const r of rows) if (r) r.c.fill(0);
    NULLC.fill(0);
    for (let i = 0; i < S.length; i++) {
      const src = [...new Set(S[i])].filter((s) => rows[s]);
      const idx = new Array(src.length);
      for (const t of T[i]) {
        let z = NULLP[t] * 0.5 + 1e-12;
        for (let q = 0; q < src.length; q++) { const k = find(rows[src[q]], t); idx[q] = k; if (k >= 0) z += rows[src[q]].p[k]; }
        for (let q = 0; q < src.length; q++) if (idx[q] >= 0) rows[src[q]].c[idx[q]] += rows[src[q]].p[idx[q]] / z;
        NULLC[t] += NULLP[t] * 0.5 / z;
      }
    }
    for (const r of rows) if (r) { let tot = 0; for (let k = 0; k < r.c.length; k++) tot += r.c[k]; if (tot > 0) for (let k = 0; k < r.c.length; k++) r.p[k] = r.c[k] / tot; }
    let tn = 0; for (let t = 0; t < nT; t++) tn += NULLC[t]; for (let t = 0; t < nT; t++) NULLP[t] = NULLC[t] / (tn || 1);
    process.stderr.write(`  ${label} iter ${it + 1}/${iters}\n`);
  }
  return { rows, find, freq };
}

(async () => {
  const all = await extract();
  // --held trains the independent EVALUATOR table on the held-out half (never used by the site)
  const segs = ALL ? all : all.filter((s) => heldOut(s[1]) === HELDHALF);
  console.error(`segments: ${all.length} total, training on ${segs.length} (${ALL ? "all" : "train half"})`);
  // Hebrew forms
  const hId = new Map(), hName = [], eId = new Map(), eName = [];
  const hid = (f) => { let x = hId.get(f); if (x === undefined) { x = hName.length; hId.set(f, x); hName.push(f); } return x; };
  const eid = (f) => { let x = eId.get(f); if (x === undefined) { x = eName.length; eId.set(f, x); eName.push(f); } return x; };
  // collocations: adjacent word pairs that are frequent and bind to each other
  const uni = new Map(), bi = new Map();
  segs.forEach((s) => { const h = s[2]; h.forEach((w, k) => { uni.set(w, (uni.get(w) || 0) + 1); if (k + 1 < h.length) { const b = w + " " + h[k + 1]; bi.set(b, (bi.get(b) || 0) + 1); } }); });
  const colloc = new Set();
  for (const [b, c] of bi) { if (c < 10) continue; const [x, y] = b.split(" "); if (c / uni.get(x) >= 0.12 && c / uni.get(y) >= 0.12 && x !== y) colloc.add(b); }
  console.error(`collocations: ${colloc.size}`);
  const S = [], T = [], Tn = [];
  const eng = segs.map((s) => s[3]);
  segs.forEach((s) => {
    const forms = new Set(), h = s[2];
    h.forEach((w, k) => { A.lexHeForms(w).forEach((f) => forms.add(f)); if (k + 1 < h.length && colloc.has(w + " " + h[k + 1])) forms.add(w + " " + h[k + 1]); });
    S.push(Int32Array.from([...forms].map(hid)));
    T.push(Int32Array.from(s[3].map(eid)));
  });
  const nH = hName.length, nE = eName.length;
  console.error(`Hebrew forms ${nH}, English words ${nE}`);
  const fw = model1(S, T, nH, nE, 5, ITERS, "he->en");
  const bw = model1(T, S, nE, nH, 5, ITERS, "en->he");
  // English document frequency -> weight (frequent words carry little information)
  const df = new Int32Array(nE); T.forEach((t) => new Set(t).forEach((e) => df[e]++));
  const N = segs.length, df0 = N * 0.02, wOf = (e) => Math.min(1, Math.max(0.08, Math.log(N / df[e]) / Math.log(N / df0)));
  // association per Hebrew form
  const table = {}, wtab = {};
  const hf = new Int32Array(nH); S.forEach((a) => a.forEach((h) => hf[h]++));
  let entries = 0;
  const cands = [];
  for (let h = 0; h < nH; h++) {
    const r = fw.rows[h]; if (!r || hf[h] < 4) continue;
    const list = [];
    for (let k = 0; k < r.t.length; k++) {
      const e = r.t[k], pf = r.p[k]; if (pf < 0.04 || df[e] < 4) continue;
      const rb = bw.rows[e]; if (!rb) continue; const kb = bw.find(rb, h); if (kb < 0) continue;
      const pr = rb.p[kb], s = Math.sqrt(pf * pr);
      if (s * wOf(e) >= 0.08) list.push([eName[e], s, pf, pr, s * wOf(e)]);
    }
    list.sort((a, b) => b[4] - a[4]);
    if (list.length) cands.push({ h: hName[h], list: list.slice(0, 4), f: hf[h] });
  }
  cands.forEach((c) => { table[c.h] = c.list.flatMap(([e, s]) => [e, Math.round(s * 100)]); entries += c.list.length; });
  for (let e = 0; e < nE; e++) if (df[e] >= 4 && wOf(e) < 0.95) wtab[eName[e]] = Math.round(wOf(e) * 100);
  // keep only English words that occur in the table in the weight list
  const used = new Set(Object.values(table).flatMap((a) => a.filter((_, i) => i % 2 === 0)));
  for (const e of Object.keys(wtab)) if (!used.has(e)) delete wtab[e];
  const json = { v: 1, trained: ALL ? "all" : HELDHALF ? "held-half (evaluator)" : "half", he: table, w: wtab };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(json));
  const zlib = require("zlib"), raw = fs.statSync(OUT).size, gz = zlib.gzipSync(fs.readFileSync(OUT)).length;
  console.log(`wrote ${OUT}: ${Object.keys(table).length} Hebrew forms, ${entries} entries, ${Object.keys(table).filter((k) => k.includes(" ")).length} collocations, raw ${(raw / 1024).toFixed(0)} KB, gzip ${(gz / 1024).toFixed(0)} KB`);
  const show = (k) => table[k] && console.log("  " + k + " -> " + table[k].map((x, i) => (i % 2 ? "(" + x + ") " : x)).join(""));
  ["תלמוד לומר", "תלמוד", "לומר", "אמר", "רבי", "שנאמר", "כתיב", "יכול", "קדש", "עולה", "פרה", "אדם", "בן", "מצוה", "שבת", "דכתיב", "אלא", "מאי", "לא", "הלכה"].forEach(show);
  // top collocations
  console.log("sample collocations:");
  cands.filter((c) => c.h.includes(" ")).sort((a, b) => b.f - a.f).slice(0, 25).forEach((c) => console.log("  " + c.h + " (" + c.f + ") -> " + c.list.map((x) => x[0] + ":" + x[1].toFixed(2)).join(", ")));
})();
