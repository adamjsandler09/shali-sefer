#!/usr/bin/env node
// Daf line maps: where every printed line of a Vilna page breaks, in terms of the site's own word ids.
//
//   node scripts/build-daf-layout.js align arakhin-8a      # transcription + site words -> data/dafLayout/arakhin-8a.json
//   node scripts/build-daf-layout.js measure scans/x.png    # column gutters + line counts (Step 1 measurements)
//
// Inputs for "align":
//   data/dafLayout/src/<daf>.txt         printed lines read off the scan (see the header of arakhin-8a.txt)
//   data/dafLayout/src/<daf>.words.json  the site's words and ids for that amud ({words: {key: [w0, w1, …]}}),
//                                        dumped from the reader (each .w span's data-w = "key:index")
// The site's text stays the source of the words; the map only says where each printed line starts and ends.
"use strict";
const fs = require("fs"), path = require("path"), { execFileSync } = require("child_process");
const ROOT = path.resolve(__dirname, "..");
const [cmd, arg] = process.argv.slice(2);

const NIKUD = /[֑-ֽֿ-ׇ]/g;
const norm = (w) => String(w).replace(NIKUD, "").replace(/[.:,;׳״'"()\[\]–\-]/g, "").replace(/[ךםןףץ]/g, (c) => ({ ך: "כ", ם: "מ", ן: "נ", ף: "פ", ץ: "צ" }[c]));
const isAbbr = (w) => /[״"]/.test(w) || /׳$/.test(w);

function lev(a, b) {
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[n];
}
// cost of matching a printed word to a site word: 0 identical, small for spelling variants
function sub(p, s) {
  const a = norm(p), b = norm(s);
  if (a === b) return 0;
  if (!a || !b) return 1.2;
  const d = lev(a, b) / Math.max(a.length, b.length);
  if (d <= 0.34) return 0.4 + d;
  if (isAbbr(p) && b.startsWith(a[0])) return 0.9; // abbreviation in print, spelled out on the site
  return 2.5;
}

function parseSrc(file) {
  const regions = {}; let cur = null;
  for (const raw of fs.readFileSync(file, "utf8").split("\n")) {
    const line = raw.trim(); if (!line || line.startsWith("#")) continue;
    if (line.startsWith("@")) { cur = line.slice(1); regions[cur] = []; continue; }
    const m = /^(\d+)\s+([^|]+)\|\s*(.*)$/.exec(line); if (!m) throw new Error("bad line: " + line);
    const tags = m[2].trim().split(/\s+/);
    const big = tags.find((t) => t.startsWith("big:"));
    regions[cur].push({ row: +m[1], width: tags[0], center: tags.includes("center") || undefined, big: big ? +big.split(":")[1] : undefined, text: m[3].trim() });
  }
  return regions;
}

function siteSeq(words, prefix) {
  const ord = (k) => { const m = /^[a-z](\d+)(?:_(\d+))?$/.exec(k); return [+m[1], +(m[2] || 0)]; };
  const keys = Object.keys(words).filter((k) => k[0] === prefix).sort((a, b) => { const x = ord(a), y = ord(b); return x[0] - y[0] || x[1] - y[1]; });
  const seq = []; for (const k of keys) words[k].forEach((w, i) => { if (w != null) seq.push({ key: k, i, w }); });
  return seq;
}

// global alignment (Needleman–Wunsch): printed words P (with line numbers) against site words S
function align(P, S) {
  const n = P.length, m = S.length, GAP_P = 1.0, GAP_S = 0.8;
  const D = new Float64Array((n + 1) * (m + 1)), B = new Uint8Array((n + 1) * (m + 1)), at = (i, j) => i * (m + 1) + j;
  for (let i = 1; i <= n; i++) { D[at(i, 0)] = i * GAP_P; B[at(i, 0)] = 1; }
  for (let j = 1; j <= m; j++) { D[at(0, j)] = j * GAP_S; B[at(0, j)] = 2; }
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const d = D[at(i - 1, j - 1)] + sub(P[i - 1].w, S[j - 1].w), u = D[at(i - 1, j)] + GAP_P, l = D[at(i, j - 1)] + GAP_S;
    if (d <= u && d <= l) { D[at(i, j)] = d; B[at(i, j)] = 0; } else if (u <= l) { D[at(i, j)] = u; B[at(i, j)] = 1; } else { D[at(i, j)] = l; B[at(i, j)] = 2; }
  }
  const pairs = []; let i = n, j = m;
  while (i > 0 || j > 0) { const b = B[at(i, j)]; if (i > 0 && j > 0 && b === 0) { pairs.push([i - 1, j - 1]); i--; j--; } else if (i > 0 && (j === 0 || b === 1)) { pairs.push([i - 1, null]); i--; } else { pairs.push([null, j - 1]); j--; } }
  return pairs.reverse();
}

function alignRegion(lines, S) {
  const P = []; lines.forEach((l, li) => l.text.split(/\s+/).filter(Boolean).forEach((w) => P.push({ w, li })));
  const pairs = align(P, S);
  // each site word goes to the printed line of its match; unmatched site words go with the previous printed word
  const lineOf = new Array(S.length).fill(null); let last = 0;
  const stats = lines.map(() => ({ ok: 0, near: 0, miss: [], extra: [] }));
  for (const [pi, sj] of pairs) {
    if (pi !== null) last = P[pi].li;
    if (sj !== null) lineOf[sj] = pi !== null ? P[pi].li : last;
    if (pi !== null && sj !== null) { const c = sub(P[pi].w, S[sj].w); if (c === 0) stats[P[pi].li].ok++; else { stats[P[pi].li].near++; if (c > 0.8) stats[P[pi].li].miss.push(`${P[pi].w}≈${S[sj].w}`); } }
    else if (pi !== null) stats[P[pi].li].miss.push(`print:${P[pi].w}`);
    else stats[last].extra.push(S[sj].w);
  }
  return lines.map((l, li) => {
    const ids = S.map((s, j) => (lineOf[j] === li ? s : null)).filter(Boolean);
    const spans = []; for (const s of ids) { const t = spans[spans.length - 1]; if (t && t[0] === s.key && t[2] === s.i) t[2] = s.i + 1; else spans.push([s.key, s.i, s.i + 1]); }
    const n = l.text.split(/\s+/).filter(Boolean).length, st = stats[li];
    const flag = l.width !== "catch" && (st.ok + st.near < n * 0.8 || st.miss.length > 2) ? `check: ${st.miss.join(", ")}${st.extra.length ? " | site-only: " + st.extra.join(" ") : ""}` : undefined;
    return { row: l.row, width: l.width, ...(l.center ? { center: true } : {}), ...(l.big ? { big: l.big } : {}), print: l.text, spans, ...(st.extra.length && !flag ? { siteOnly: st.extra } : {}), ...(st.miss.length && !flag ? { variants: st.miss } : {}), ...(flag ? { flag } : {}) };
  });
}

if (cmd === "align") {
  const daf = arg;
  const src = parseSrc(path.join(ROOT, "data/dafLayout/src", daf + ".txt"));
  const { words, ref } = JSON.parse(fs.readFileSync(path.join(ROOT, "data/dafLayout/src", daf + ".words.json"), "utf8"));
  const out = { ref, amud: /b$/.test(daf) ? "b" : "a", source: `scans/${daf}.pdf (HebrewBooks, Moznaim Vilna layout)`,
    grid: { commentaryPitch: 40.66, gemaraPitch: 46.25, marginPitch: 28.94, scanWidth: 3656, scanHeight: 5052 }, regions: {} };
  for (const [name, prefix] of [["gemara", "g"], ["rashi", "r"], ["tosafot", "t"]]) {
    if (!src[name]) continue;
    const lines = src[name].filter((l) => l.width !== "catch"), catches = src[name].filter((l) => l.width === "catch");
    out.regions[name] = { lines: alignRegion(lines, siteSeq(words, prefix)), catchword: catches.map((c) => c.text).join(" ") || undefined };
  }
  const file = path.join(ROOT, "data/dafLayout", daf + ".json");
  fs.writeFileSync(file, JSON.stringify(out, null, 1));
  for (const [name, r] of Object.entries(out.regions)) {
    const flags = r.lines.filter((l) => l.flag);
    console.log(`${name}: ${r.lines.length} lines${r.catchword ? " + catchword " + r.catchword : ""}; ${flags.length} flagged`);
    flags.forEach((l) => console.log(`  row ${l.row}: ${l.flag}`));
  }
  console.log("→", path.relative(ROOT, file));
} else if (cmd === "measure") {
  const py = path.join(ROOT, ".venv/bin/python");
  console.log(execFileSync(py, [path.join(__dirname, "daf_gutters.py"), arg, "120"], { encoding: "utf8" }));
} else {
  console.log("usage: build-daf-layout.js align <daf> | measure <scan.png>");
}
