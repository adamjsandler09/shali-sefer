#!/usr/bin/env node
// Print sample spill-over flags by eye: node tools/align-check/spilldbg.js [kind] [n] [--app path] [--seed s]
"use strict";
const fs = require("fs"), path = require("path");
const C = require("./corpus"), { load } = require("./sandbox"), { heldOut } = require("./lexsplit");
const a = process.argv.slice(2), kind = a[0] || "bavli", N = +(a[1] || 20);
const ai = a.indexOf("--app"), APP = load(ai >= 0 ? a[ai + 1] : undefined), MET = load();
const si = a.indexOf("--seed"), SEED = si >= 0 ? +a[si + 1] : 7;
const lex = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../preview/data/lexalign.json"), "utf8"));
MET.setLex(lex); if (APP.setLex) APP.setLex(lex);
const T = +(process.env.SPILL_T || 0.25);
(async () => {
  const list = C.pick(JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../.cache/list-" + kind + ".json"))), 400, SEED);
  let shown = 0;
  for (const sec of list) {
    for (const u of await C.units(sec)) {
      if (!heldOut(u.ref) || shown >= N) continue;
      const lines = APP.buildPhrases(u.he, u.en, { maxHe: u.maxHe, ...u.opts });
      const ew = MET.enWords(u.en), anyBold = ew.some((t) => t.b);
      const tr = MET.lexTriples(u.he, ew, anyBold).filter((x) => x.a >= T);
      const jLine = new Array(ew.length).fill(-1); let p = 0;
      lines.forEach((l, li) => { const ws = l.ws || []; if (!ws.length) return; let s = p; while (s < ew.length && ew[s].w !== ws[0].w) s++; for (let q = 0; q < ws.length; q++) jLine[s + q] = li; p = s + ws.length; });
      const kLine = new Array(u.he.length).fill(-1); lines.forEach((l, li) => { for (let k = l.from; k < l.to; k++) kLine[k] = li; });
      const byJ = new Map(); tr.forEach((x) => (byJ.get(x.j) || byJ.set(x.j, []).get(x.j)).push(x));
      const flags = [];
      byJ.forEach((xs, j) => { const best = Math.max(...xs.map((x) => x.a)); const near = xs.filter((x) => x.a >= 0.85 * best); const d = Math.min(...near.map((x) => Math.abs(kLine[x.k] - jLine[j]))); if (d >= 1) flags.push(`  "${ew[j].w}" (line ${jLine[j]}) -> ${near.map((x) => MET.lexHe(u.he[x.k]) + "@" + kLine[x.k] + ":" + x.a.toFixed(2)).join(" ")}`); });
      if (!flags.length) continue;
      shown++;
      console.log(`--- ${u.ref}`);
      lines.forEach((l, i) => console.log(`  ${i} ${u.he.slice(l.from, l.to).join(" ").replace(MET.NIKUD, "")} = ${l.literal || l.text}`));
      flags.forEach((f) => console.log(f));
    }
    if (shown >= N) break;
  }
})();
