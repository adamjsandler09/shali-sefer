#!/usr/bin/env node
// Print the line alignment of one section by eye.  usage: node tools/align-check/show.js <bavli|mishnah|tanach|other> "<Ref>" [--app path] [--seg N]
"use strict";
const C = require("./corpus");
const { load } = require("./sandbox");
const a = process.argv.slice(2), kind = a[0], ref = a[1];
const ai = a.indexOf("--app"), APP = load(ai >= 0 ? a[ai + 1] : undefined);
if (APP.setLex && !a.includes("--nolex")) APP.setLex(JSON.parse(require("fs").readFileSync(require("path").resolve(__dirname, "../../preview/data/lexalign.json"), "utf8")));
const si = a.indexOf("--seg"), only = si >= 0 ? +a[si + 1] : null;
(async () => {
  const us = await C.units({ kind, ref });
  us.forEach((u, i) => {
    if (only !== null && only !== i + 1) return;
    const ph = APP.buildPhrases(u.he, u.en, { maxHe: u.maxHe, ...u.opts, ...(process.env.OPTS ? JSON.parse(process.env.OPTS) : {}) });
    console.log(`--- ${u.ref}`);
    ph.forEach((p) => console.log("  " + u.he.slice(p.from, p.to).join(" ").replace(APP.NIKUD, "") + "  =  " + (process.env.FULL ? p.text : (p.literal || p.text))));
  });
})();
