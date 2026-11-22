#!/usr/bin/env node
// Alignment checker.  usage:
//   node tools/align-check/run.js [--set sample|full] [--corpus bavli,mishnah,tanach,other] [--name label] [--examples N] [--app path]
// Fetches (cached, <=~4 req/s) Sefaria data, runs preview/app.js buildPhrases on every segment and scores the lines.
"use strict";
const fs = require("fs"), path = require("path");
const F = require("./fetch");
const { load } = require("./sandbox");
const C = require("./corpus");
const { pairsFor } = require("./anchors");

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf("--" + k); return i >= 0 ? args[i + 1] : d; };
const TYPE = opt("type", ""), SET = opt("set", "sample"), NAME = opt("name", "run"), NEX = +opt("examples", 30), SEED = +opt("seed", 20240611);
const CORPORA = opt("corpus", "bavli,mishnah,tanach,other").split(",");
const APP = load(opt("app", undefined));
// the metric helpers always come from the current app.js, with the learned table (also used for the held-out spill-over metric)
const MET = load();
const LEXF = opt("lex", path.resolve(__dirname, "../../preview/data/lexalign.json"));
const LEXJ = fs.existsSync(LEXF) && LEXF !== "none" ? JSON.parse(fs.readFileSync(LEXF, "utf8")) : null;
MET.setLex(LEXJ);
if (opt("applex", "1") === "1" && APP.setLex) APP.setLex(LEXJ);
const HELD = args.includes("--heldout"), TRAIN = args.includes("--train");
const OPTS = JSON.parse(opt("opts", "{}"));
const { heldOut } = require("./lexsplit");
const { spill } = require("./spill");
const OUT = path.resolve(__dirname, "../../.cache/results");
fs.mkdirSync(OUT, { recursive: true });

async function sections(kind) {
  const lf = path.resolve(__dirname, "../../.cache/list-" + kind + ".json");
  let all;
  if (fs.existsSync(lf)) all = JSON.parse(fs.readFileSync(lf, "utf8")); else { all = await C.ALL[kind](); fs.writeFileSync(lf, JSON.stringify(all)); }
  if (SET === "full") return all;
  return C.pick(all, C.SAMPLE[kind], SEED + kind.length);
}

function evaluate(allPairs, lines, keep) {
  const pairs = allPairs.filter(keep);
  const anchored = new Set(), flagged = new Set(), bad = [];
  for (const p of pairs) { anchored.add(p.hl); anchored.add(p.el); if (p.hl !== p.el) { flagged.add(p.hl); flagged.add(p.el); bad.push(p); } }
  // drift: consecutive Hebrew lines whose anchors sit one line the same way off
  const dir = new Map(); // hl -> Set(sign)
  bad.filter((p) => Math.abs(p.el - p.hl) === 1).forEach((p) => { (dir.get(p.hl) || dir.set(p.hl, new Set()).get(p.hl)).add(Math.sign(p.el - p.hl)); });
  const drift = new Set();
  for (const [hl, s] of dir) for (const sg of s) { const nb = dir.get(hl + 1), pb = dir.get(hl - 1); if ((nb && nb.has(sg)) || (pb && pb.has(sg))) drift.add(hl); }
  return { lines: lines.length, anchored, flagged, pairs, bad, drift };
}
// "lex" = lexical anchors only (names, numbers, citations, question marks); "all" adds sentence-end pairing, which is noisier
const MODES = { lex: (p) => p.type !== "send", all: () => true };
function scoreUnit(u) {
  const ph = APP.buildPhrases(u.he, u.en, { maxHe: u.maxHe, ...u.opts, ...OPTS });
  const lines = ph.map((p) => ({ from: p.from, to: p.to, ws: p.ws || [], words: (p.ws || []).map((t) => t.w), text: p.text, lit: p.literal }));
  const pairs = lines.length < 2 ? [] : pairsFor(u.he, lines);
  const out = { rows: lines, spill: spill(MET, u, lines) };
  for (const m of Object.keys(MODES)) out[m] = evaluate(pairs, lines, MODES[m]);
  return out;
}

function show(u, r) {
  const rows = r.rows.map((l, i) => `${r.flagged.has(i) ? "!" : " "}${String(i).padStart(2)} ${u.he.slice(l.from, l.to).join(" ").replace(APP.NIKUD, "")}  =  ${l.lit || l.text}`);
  return rows.join("\n");
}

(async () => {
  const t0 = Date.now(), summary = {}, worst = [];
  for (const kind of CORPORA) {
    const secs = await sections(kind);
    const mk = () => ({ sp: { eSame: 0, eNear: 0, eFar: 0, hSame: 0, hNear: 0, hFar: 0 }, longRows: 0, rows: 0, anchoredRows: 0, flaggedRows: 0, pairs: 0, badPairs: 0, near: 0, driftRows: 0, byType: {} });
    const st = { sections: secs.length, units: 0, lex: mk(), all: mk() };
    let done = 0;
    for (const sec of secs) {
      const us = await C.units(sec);
      for (const u of us) {
        if ((HELD && !heldOut(u.ref)) || (TRAIN && heldOut(u.ref))) continue;
        let r; try { r = scoreUnit(u); } catch (e) { console.error("ERR", u.ref, e.message); continue; }
        st.units++;
        for (const m of Object.keys(MODES)) {
          const x = r[m], t = st[m];
          if (m === 'lex') t.longRows += r.rows.filter((l, i) => l.to - l.from > u.maxHe + 3).length;
          if (m === 'lex') for (const q of Object.keys(r.spill)) t.sp[q] += r.spill[q];
          t.rows += x.lines; t.anchoredRows += x.anchored.size; t.flaggedRows += x.flagged.size; t.pairs += x.pairs.length;
          t.badPairs += x.bad.length; t.near += x.bad.filter((p) => Math.abs(p.hl - p.el) === 1).length; t.driftRows += x.drift.size;
          for (const p of x.pairs) { const b = (t.byType[p.type] ||= { pairs: 0, bad: 0 }); b.pairs++; if (p.hl !== p.el) b.bad++; }
        }
        const x = TYPE === "send" ? r.all : r.lex, badT = x.bad.filter((p) => !TYPE || p.type === TYPE);
        if (badT.length) worst.push({ ref: u.ref, bad: badT.length, score: badT.length / Math.sqrt(r.rows.length), text: show(u, { rows: r.rows, flagged: new Set(badT.flatMap((p) => [p.hl, p.el])) }), kind });
      }
      if (++done % 50 === 0) process.stderr.write(`  ${kind}: ${done}/${secs.length}  ${((Date.now() - t0) / 60000).toFixed(1)} min\n`);
    }
    summary[kind] = st;
  }
  const pct = (a, b) => (b ? (100 * a / b).toFixed(2) + "%" : "n/a");
  console.log(`\n== ${NAME} (${SET}) ==`);
  for (const [k, s] of Object.entries(summary)) {
    const L = s.lex, A = s.all;
    console.log(`${k.padEnd(8)} sections ${s.sections}  segments ${s.units}  lines ${L.rows}`);
    console.log(`  layout  : ${L.rows} lines, ${pct(L.longRows, L.rows)} longer than maxHe+3 Hebrew words`);
    console.log(`  lexical : anchored-lines ${pct(L.anchoredRows, L.rows)} | CONFLICT LINES ${pct(L.flaggedRows, L.rows)} of all, ${pct(L.flaggedRows, L.anchoredRows)} of anchored | bad pairs ${L.badPairs}/${L.pairs} = ${pct(L.badPairs, L.pairs)} (off-by-one ${pct(L.near, L.pairs)}) | DRIFT LINES ${pct(L.driftRows, L.rows)}`);
    console.log("            by type: " + Object.entries(L.byType).map(([t, b]) => `${t} ${pct(b.bad, b.pairs)} (${b.pairs})`).join("  "));
    { const q = L.sp, r3 = (a, b, c) => pct(b, a + b + c) + " near / " + pct(c, a + b + c) + " far (n=" + (a + b + c) + ")";
      console.log(`  SPILL   : English words whose best Hebrew partner is on a neighbour line ${r3(q.eSame, q.eNear, q.eFar)} | Hebrew words whose translation landed on a neighbour ${r3(q.hSame, q.hNear, q.hFar)} | misplacement (near of same+near) E ${pct(q.eNear, q.eSame + q.eNear)} H ${pct(q.hNear, q.hSame + q.hNear)}`); }
    console.log(`  +sent.  : conflict lines ${pct(A.flaggedRows, A.rows)} | bad pairs ${pct(A.badPairs, A.pairs)} | drift lines ${pct(A.driftRows, A.rows)} | sentence-end pairs bad ${pct((A.byType.send || { bad: 0 }).bad, (A.byType.send || { pairs: 0 }).pairs)} (${(A.byType.send || { pairs: 0 }).pairs})`);
  }
  fs.writeFileSync(path.join(OUT, `${NAME}-${SET}.json`), JSON.stringify({ summary, minutes: (Date.now() - t0) / 60000 }, null, 1));
  worst.sort((a, b) => b.score - a.score);
  if (NEX) { console.log(`\n-- ${NEX} worst examples ('!' = row with an anchor conflict) --`); worst.slice(0, NEX).forEach((w) => console.log(`\n[${w.kind}] ${w.ref}  bad pairs ${w.bad}\n${w.text}`)); }
  console.log(`\nelapsed ${((Date.now() - t0) / 60000).toFixed(1)} min`);
})();
