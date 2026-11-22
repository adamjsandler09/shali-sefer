// Lexical spill-over metric: how many strong word associations (learned table, p above a threshold) sit on a neighbouring
// line instead of the same line.  English side: each English word's strongest Hebrew partner; Hebrew side: each Hebrew
// token's strongest English partner.  A repeated word counts at the occurrence nearest to its partner (benefit of the doubt).
"use strict";
const T = +(process.env.SPILL_T || 0.25);
function spill(MET, u, lines) {
  const out = { eSame: 0, eNear: 0, eFar: 0, hSame: 0, hNear: 0, hFar: 0 };
  if (!lines.length) return out;
  const ew = MET.enWords(u.en), anyBold = ew.some((t) => t.b);
  const tr = MET.lexTriples(u.he, ew, anyBold).filter((x) => x.a >= T);
  if (!tr.length) return out;
  // English word index -> line (lines carry their words in order; words before the first line are an introduction)
  const jLine = new Array(ew.length).fill(-1); let p = 0;
  lines.forEach((l, li) => {
    const ws = l.ws || []; if (!ws.length) return;
    let s = p; while (s < ew.length && ew[s].w !== ws[0].w) s++;
    if (s >= ew.length) return;
    for (let q = 0; q < ws.length && s + q < ew.length; q++) jLine[s + q] = li;
    p = s + ws.length;
  });
  const kLine = new Array(u.he.length).fill(-1); lines.forEach((l, li) => { for (let k = l.from; k < l.to; k++) kLine[k] = li; });
  const group = (key) => { const m = new Map(); tr.forEach((x) => { const id = x[key]; (m.get(id) || m.set(id, []).get(id)).push(x); }); return m; };
  const classify = (xs, own, other, pre) => {
    const best = Math.max(...xs.map((x) => x.a)), near = xs.filter((x) => x.a >= 0.85 * best);
    const here = own(near[0]); if (here < 0) return;
    let d = Infinity; near.forEach((x) => { const o = other(x); if (o >= 0) d = Math.min(d, Math.abs(o - here)); });
    if (d === Infinity) return;
    out[pre + (d === 0 ? "Same" : d === 1 ? "Near" : "Far")]++;
  };
  group("j").forEach((xs) => classify(xs, (x) => jLine[x.j], (x) => kLine[x.k], "e"));
  group("k").forEach((xs) => classify(xs, (x) => kLine[x.k], (x) => jLine[x.j], "h"));
  return out;
}
module.exports = { spill };
