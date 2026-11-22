#!/usr/bin/env node
// Whole-corpus evaluation of the line alignment, baseline app vs current app, with a FROZEN evaluator.
//   node tools/align-check/evalshas.js [--corpus bavli,mishnah,tanach,other] [--half held|train|all] [--app path] [--base path]
//        [--opts '{json}'] [--books] [--worst N] [--grade N --seed S] [--name label]
// Evaluator (independent of the method):
//   * spill-over: the association table .cache/lexeval.json, trained by `learn.js --held` on the HELD-OUT half only
//     (the site's table is trained on the other half), read with the lookup code below (a frozen copy, not app.js);
//     each literal English word with a strong partner (>= T) in the segment: is its best partner on the same line, a
//     neighbouring line ("near" = spill-over) or further ("far")?  Hebrew side: each Hebrew token with a strong partner.
//   * conflicts / bad pairs / drift: names, numbers, citations (anchors.js), no learned table involved.
//   * display sanity: English lines starting with punctuation, containing " ," " ." "[ " " ]", or empty beside Hebrew.
//   * grade per line: correct / shifted / other (first and last Hebrew content words translated on the line, the next
//     line's first content word not translated here).
// The amudim the user named as examples are excluded from every number here (they are reported separately).
"use strict";
const fs = require("fs"), path = require("path");
const C = require("./corpus"), { load } = require("./sandbox"), { heldOut } = require("./lexsplit"), { pairsFor } = require("./anchors");
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf("--" + k); return i >= 0 ? args[i + 1] : d; };
const ROOT = path.resolve(__dirname, "../.."), CACHE = path.join(ROOT, ".cache");
const CORPORA = opt("corpus", "bavli,mishnah,tanach,other").split(","), HALF = opt("half", "held"), NAME = opt("name", "eval");
const OPTS = JSON.parse(opt("opts", "{}")), BOOKS = args.includes("--books"), WORST = +opt("worst", 0);
const GRADE_N = +opt("grade", 0), SEED = +opt("seed", 5781);
const EXCLUDE = new Set(["Arakhin 5a", "Kiddushin 2a"]);
const OTHER_N = 300;
const T = 0.25;

// ---- frozen evaluator lookup ----
const EV = (() => {
  const d = JSON.parse(fs.readFileSync(path.join(CACHE, "lexeval.json"), "utf8"));
  const inv = new Map(), w = new Map(Object.entries(d.w || {}).map(([e, v]) => [e, v / 100]));
  for (const [h, arr] of Object.entries(d.he)) for (let i = 0; i < arr.length; i += 2) { const e = arr[i]; (inv.get(e) || inv.set(e, []).get(e)).push([h, arr[i + 1] / 100]); }
  return { inv, w };
})();
const NIK = /[֑-ׇ]/g, PRE = /^[ובהלמכשד]/;
const heP = (t) => String(t).replace(NIK, "").replace(/[^א-ת]/g, "");
function forms(w) {
  if (!w || w.length < 2) return [];
  const f = [w];
  if (PRE.test(w) && w.length > 2) { f.push(w.slice(1)); if (PRE.test(w[1]) && w.length > 4) f.push(w.slice(2)); }
  for (let i = 0, n = f.length; i < n; i++) if (f[i].length >= 5 && !f.includes(f[i].slice(0, 4))) f.push(f[i].slice(0, 4));
  return f;
}
const enN = (w) => { let x = String(w).toLowerCase().replace(/[’']s$/, "").replace(/[^a-z]/g, ""); if (x.length > 3 && /s$/.test(x) && !/ss$/.test(x)) x = x.slice(0, -1); return x; };
function triples(he, ew, anyBold) {
  const hm = new Map(), push = (f, k) => { const l = hm.get(f); if (l) { if (l[l.length - 1] !== k) l.push(k); } else hm.set(f, [k]); };
  const plain = he.map(heP);
  plain.forEach((p, k) => { forms(p).forEach((f) => push(f, k)); if (k + 1 < plain.length && p && plain[k + 1]) { const key = p + " " + plain[k + 1]; push(key, k); push(key, k + 1); } });
  const best = new Map(); // (k,j) -> a
  ew.forEach((t, j) => {
    if (anyBold && !t.b) return;
    const e = enN(t.w), list = e && EV.inv.get(e); if (!list) return;
    const we = EV.w.has(e) ? EV.w.get(e) : 1;
    for (const [f, s] of list) { const ks = hm.get(f); if (ks && s * we >= T) for (const k of ks) { const id = k * 100000 + j; if (!(best.get(id) >= s * we)) best.set(id, s * we); } }
  });
  return [...best].map(([id, a]) => ({ k: Math.floor(id / 100000), j: id % 100000, a }));
}

const BASE = load(path.resolve(opt("base", path.join(CACHE, "app.base.js"))));
const APP = load(opt("app", undefined));
const LEXF = path.join(ROOT, "preview/data/lexalign.json");
if (APP.setLex && fs.existsSync(LEXF) && opt("lex", "1") === "1") APP.setLex(JSON.parse(fs.readFileSync(LEXF, "utf8")));

function wordLines(ew, lines) {
  const jLine = new Array(ew.length).fill(-1); let p = 0;
  lines.forEach((l, li) => {
    const ws = l.ws || []; if (!ws.length) return;
    let s = p; while (s < ew.length && ew[s].w !== ws[0].w) s++;
    if (s >= ew.length) return;
    for (let q = 0; q < ws.length && s + q < ew.length; q++) jLine[s + q] = li;
    p = s + ws.length;
  });
  return jLine;
}
const mkStats = () => ({ segs: 0, lines: 0, long: 0, eS: 0, eN: 0, eF: 0, hS: 0, hN: 0, hF: 0, anch: 0, confl: 0, pairs: 0, bad: 0, drift: 0,
  sPunct: 0, sComma: 0, sDot: 0, sBrO: 0, sBrC: 0, sEmpty: 0, gC: 0, gS: 0, gO: 0, segSpill: 0 });
function score(u, lines, ew, tr, st, keepGrades) {
  st.segs++; st.lines += lines.length;
  const jLine = wordLines(ew, lines);
  const kLine = new Array(u.he.length).fill(-1); lines.forEach((l, li) => { for (let k = l.from; k < l.to; k++) kLine[k] = li; });
  let near = 0;
  const cls = (key, own, other, P) => {
    const g = new Map(); tr.forEach((x) => { (g.get(x[key]) || g.set(x[key], []).get(x[key])).push(x); });
    g.forEach((xs) => {
      const best = Math.max(...xs.map((x) => x.a)), nb = xs.filter((x) => x.a >= 0.85 * best), here = own(nb[0]); if (here < 0) return;
      let d = Infinity; nb.forEach((x) => { const o = other(x); if (o >= 0) d = Math.min(d, Math.abs(o - here)); });
      if (d === Infinity) return;
      if (d === 0) st[P + "S"]++; else if (d === 1) { st[P + "N"]++; near++; } else st[P + "F"]++;
    });
  };
  cls("j", (x) => jLine[x.j], (x) => kLine[x.k], "e");
  cls("k", (x) => kLine[x.k], (x) => jLine[x.j], "h");
  st.segSpill += near;
  // anchors
  if (lines.length > 1) {
    const pr = pairsFor(u.he, lines.map((l) => ({ from: l.from, to: l.to, ws: l.ws || [], words: (l.ws || []).map((t) => t.w), text: l.text }))).filter((p) => p.type !== "send");
    const an = new Set(), fl = new Set(), dir = new Map();
    for (const p of pr) { an.add(p.hl); an.add(p.el); if (p.hl !== p.el) { fl.add(p.hl); fl.add(p.el); st.bad++; if (Math.abs(p.el - p.hl) === 1) (dir.get(p.hl) || dir.set(p.hl, new Set()).get(p.hl)).add(Math.sign(p.el - p.hl)); } }
    for (const [hl, s] of dir) for (const sg of s) { const nb = dir.get(hl + 1), pb = dir.get(hl - 1); if ((nb && nb.has(sg)) || (pb && pb.has(sg))) st.drift++; }
    st.anch += an.size; st.confl += fl.size; st.pairs += pr.length;
  }
  // layout and display sanity
  const grades = [];
  lines.forEach((l, li) => {
    if (l.to - l.from > u.maxHe + 3) st.long++;
    const t = (l.text || "").trim();
    if (!t) { st.sEmpty++; } else {
      if (/^[,.;:?!)\]]/.test(t)) st.sPunct++;
      if (/ ,/.test(t)) st.sComma++;
      if (/ \./.test(t)) st.sDot++;
      if (/\[ /.test(t)) st.sBrO++;
      if (/ \]/.test(t)) st.sBrC++;
    }
    // grade
    const toks = tr.filter((x) => x.k >= l.from && x.k < l.to);
    const pres = (k, line) => tr.some((x) => x.k === k && jLine[x.j] === line);
    let g = "other";
    if (toks.length) {
      const ks = [...new Set(toks.map((x) => x.k))].sort((a, b) => a - b), f = ks[0], z = ks[ks.length - 1];
      const nx = li + 1 < lines.length ? tr.filter((x) => x.k >= lines[li + 1].from && x.k < lines[li + 1].to).map((x) => x.k) : [];
      const nf = nx.length ? Math.min(...nx) : -1;
      const intr = nf >= 0 && tr.some((x) => x.k === nf && jLine[x.j] === li && !tr.some((y) => y.j === x.j && kLine[y.k] === li));
      const okF = pres(f, li), okZ = pres(z, li);
      if (okF && okZ && !intr) g = "correct";
      else if (intr || (!okF && (pres(f, li - 1) || pres(f, li + 1))) || (!okZ && (pres(z, li - 1) || pres(z, li + 1)))) g = "shifted";
    }
    st[g === "correct" ? "gC" : g === "shifted" ? "gS" : "gO"]++;
    if (keepGrades) grades.push(g);
  });
  return { near, grades };
}
const add = (a, b) => { for (const k of Object.keys(a)) a[k] += b[k]; };
const pct = (a, b) => (b ? (100 * a / b).toFixed(2) : "n/a");
function row(label, s) {
  const e = s.eS + s.eN + s.eF, h = s.hS + s.hN + s.hF, g = s.gC + s.gS + s.gO;
  return { label, segs: s.segs, lines: s.lines, spillE: pct(s.eN, e), farE: pct(s.eF, e), spillH: pct(s.hN, h), farH: pct(s.hF, h), confl: pct(s.confl, s.lines), bad: pct(s.bad, s.pairs), drift: pct(s.drift, s.lines), long: pct(s.long, s.lines),
    correct: pct(s.gC, g), shifted: pct(s.gS, g), sanity: s.sPunct + s.sComma + s.sDot + s.sBrO + s.sBrC + s.sEmpty, san: [s.sPunct, s.sComma, s.sDot, s.sBrO, s.sBrC, s.sEmpty].join("/") };
}
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

(async () => {
  const t0 = Date.now(), out = {}, worst = [], pool = [];
  for (const kind of CORPORA) {
    let secs = JSON.parse(fs.readFileSync(path.join(CACHE, "list-" + kind + ".json"), "utf8"));
    if (kind === "other") secs = C.pick(secs, OTHER_N, 99);
    const EVERY = +opt("every", 1); if (EVERY > 1) secs = secs.filter((_, i) => i % EVERY === 0);
    if (args.includes("--nobase")) BASE.buildPhrases = APP.buildPhrases;
    const tot = { b: mkStats(), n: mkStats() }, books = new Map();
    for (const sec of secs) {
      if (EXCLUDE.has(sec.ref)) continue;
      const us = await C.units(sec);
      const bk = sec.book || sec.ref.replace(/ \d+[ab]?$/, "");
      if (!books.has(bk)) books.set(bk, { b: mkStats(), n: mkStats() });
      const B = books.get(bk);
      let amud = 0, amudB = 0;
      for (const u of us) {
        const h = heldOut(u.ref); if ((HALF === "held" && !h) || (HALF === "train" && h)) continue;
        const ew = BASE.enWords(u.en), anyBold = ew.some((t) => t.b), tr = triples(u.he, ew, anyBold);
        let lb, ln;
        try { lb = BASE.buildPhrases(u.he, u.en, { maxHe: u.maxHe, ...u.opts }); ln = APP.buildPhrases(u.he, u.en, { maxHe: u.maxHe, ...u.opts, ...OPTS }); } catch (e) { console.error("ERR", u.ref, e.stack); continue; }
        const sb = mkStats(), sn = mkStats();
        const rb = score(u, lb, ew, tr, sb, GRADE_N), rn = score(u, ln, ew, tr, sn, GRADE_N);
        add(B.b, sb); add(B.n, sn); add(tot.b, sb); add(tot.n, sn);
        amud += rn.near; amudB += rb.near;
        if (GRADE_N) ln.forEach((l, i) => pool.push({ kind, ref: u.ref, he: u.he.slice(l.from, l.to).join(" ").replace(NIK, ""), after: l.literal || l.text, ga: rn.grades[i],
          before: lb.filter((x) => x.from < l.to && x.to > l.from).map((x) => x.literal || x.text).join(" ‖ "), gb: (() => { const q = lb.findIndex((x) => x.from === l.from && x.to === l.to); return q >= 0 ? rb.grades[q] : "(different line)"; })() }));
        if (WORST && rn.near >= 2) worst.push({ ref: u.ref, near: rn.near, rows: ln.map((l) => `   ${u.he.slice(l.from, l.to).join(" ").replace(NIK, "")}  =  ${l.literal || l.text}`).join("\n") });
      }
      if (kind === "bavli") (B.amudim ||= []).push([sec.ref, amudB, amud]);
    }
    out[kind] = { tot, books };
  }
  const fmt = (r) => `${r.label.padEnd(22)} segs ${String(r.segs).padStart(6)} lines ${String(r.lines).padStart(7)} | SPILL E ${r.spillE.padStart(5)}% (far ${r.farE}) H ${r.spillH.padStart(5)}% (far ${r.farH}) | confl ${r.confl}% bad ${r.bad}% drift ${r.drift}% long ${r.long}% | correct ${r.correct}% shifted ${r.shifted}% | sanity ${r.sanity} (${r.san})`;
  const dump = { half: HALF, rows: [] };
  console.log(`== ${NAME}: half=${HALF}; excluded ${[...EXCLUDE].join(", ")}; sanity = start-punct/" ,"/" ."/"[ "/" ]"/empty ==`);
  for (const [kind, o] of Object.entries(out)) {
    const rb = row(kind + " BASE", o.tot.b), rn = row(kind + " NEW", o.tot.n);
    console.log(fmt(rb)); console.log(fmt(rn)); dump.rows.push(rb, rn);
    if (BOOKS && o.books.size > 1) {
      const rs = [...o.books].map(([bk, s]) => ({ bk, b: row(bk, s.b), n: row(bk, s.n), s }));
      console.log(`  per book: spill E base -> new | H base -> new | confl base -> new | correct base -> new`);
      rs.forEach(({ bk, b, n }) => { console.log(`  ${bk.padEnd(18)} E ${b.spillE} -> ${n.spillE}  H ${b.spillH} -> ${n.spillH}  confl ${b.confl} -> ${n.confl}  bad ${b.bad} -> ${n.bad}  correct ${b.correct} -> ${n.correct}${+n.spillE > +b.spillE || +n.spillH > +b.spillH ? "  <-- WORSE" : ""}`); dump.rows.push({ book: bk, base: b, new: n }); });
      if (kind === "bavli") {
        const am = rs.flatMap((r) => r.s.amudim || []).sort((a, b) => b[2] - a[2]).slice(0, 15);
        console.log("  amudim with the most spill-over flags after (base -> new): " + am.map((a) => `${a[0]} ${a[1]}->${a[2]}`).join(", "));
      }
    }
  }
  if (GRADE_N) {
    const r = rng(SEED), pick = [];
    const byK = {}; pool.forEach((p) => (byK[p.kind] ||= []).push(p));
    const share = { bavli: Math.round(GRADE_N * 0.6), mishnah: Math.round(GRADE_N * 0.13), tanach: Math.round(GRADE_N * 0.13) }; share.other = GRADE_N - share.bavli - share.mishnah - share.tanach;
    for (const k of Object.keys(byK)) { const a = byK[k]; for (let i = 0; i < Math.min(share[k] || 0, a.length); i++) { const q = i + Math.floor(r() * (a.length - i)); [a[i], a[q]] = [a[q], a[i]]; pick.push(a[i]); } }
    const cnt = (key) => { const c = { correct: 0, shifted: 0, other: 0, "(different line)": 0 }; pick.forEach((p) => c[p[key]]++); return c; };
    console.log(`\n-- ${pick.length} random held-out lines (seed ${SEED}): before ${JSON.stringify(cnt("gb"))}  after ${JSON.stringify(cnt("ga"))}`);
    fs.writeFileSync(path.join(CACHE, "graded.json"), JSON.stringify(pick, null, 1));
    pick.slice(0, 25).forEach((p) => console.log(`\n[${p.kind}] ${p.ref}  ${p.he}\n   before (${p.gb}): ${p.before}\n   after  (${p.ga}): ${p.after}`));
  }
  if (WORST) { worst.sort((a, b) => b.near - a.near); console.log(`\n-- worst ${WORST} after --`); worst.slice(0, WORST).forEach((w) => console.log(`${w.ref} (${w.near} near flags)\n${w.rows}`)); }
  fs.mkdirSync(path.join(CACHE, "results"), { recursive: true });
  fs.writeFileSync(path.join(CACHE, "results", NAME + ".json"), JSON.stringify(dump, null, 1));
  console.log(`elapsed ${((Date.now() - t0) / 60000).toFixed(1)} min`);
})();
