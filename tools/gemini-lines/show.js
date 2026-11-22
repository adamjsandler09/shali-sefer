// Print a Gemini line file next to the site's current lines:  node tools/gemini-lines/show.js "Kiddushin 2b" [segment#]
"use strict";
const fs = require("fs"), path = require("path"), C = require("../align-check/corpus"), A = C.A;
const ref = process.argv[2], only = process.argv[3] ? +process.argv[3] : null;
const G = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../data/gemini-lines", ref.replace(/[^\w]+/g, "_") + ".json"), "utf8"));
C.units({ kind: "bavli", ref }).then((us) => us.forEach((u) => {
  const s = Number(u.ref.split(":").pop()) - 1, g = G.segs[s]; if (only !== null && only !== s + 1) return;
  const ew = A.enWords(u.en).map((w) => w.w);
  console.log(`\n--- ${u.ref}${g ? "" : "  (Gemini failed: site's old lines kept)"}`);
  if (!g) return;
  for (const l of g.lines) {
    let en = ew.slice(l.en[0], l.en[1]).join(" ");
    for (const [a, b] of l.swaps || []) if (en.includes(a)) { const pre = en.slice(0, en.indexOf(a)).trim().split(" ").pop(), bb = b.split(" ")[0] === pre && b.includes(" ") ? b.split(" ").slice(1).join(" ") : b; en = en.replace(a, `${bb} [${a}]`); }
    console.log("  " + u.he.slice(l.he[0], l.he[1]).join(" ").replace(A.NIKUD, "") + "\n      = " + (en || "—"));
  }
}));
