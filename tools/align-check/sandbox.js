// Loads the pure alignment functions out of preview/app.js (no browser): runs the top of the file in a vm
// with minimal DOM stubs, stopping before the page-building code.
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
function load(file = path.resolve(__dirname, "../../preview/app.js")) {
  const src = fs.readFileSync(file, "utf8");
  const cut = src.indexOf("// ---------- word-span HTML");
  if (cut < 0) throw new Error("marker not found in app.js");
  const body = "(" + src.slice(0, cut).replace(/^[\s\S]*?\(function \(\) \{/, "function () {") +
    "\nreturn { splitLines, clauses, enWords, buildPhrases, alignClauses, heWords, stripTags, plainHe, NIKUD, HE_STRONG, HE_WEAK, EN_END, EN_ABBR, HE_END, setLex: typeof setLex !== 'undefined' ? setLex : null, lexHe: typeof lexHe !== 'undefined' ? lexHe : null, lexHeForms: typeof lexHeForms !== 'undefined' ? lexHeForms : null, lexEn: typeof lexEn !== 'undefined' ? lexEn : null, lexTriples: typeof lexTriples !== 'undefined' ? lexTriples : null, lexPairs: typeof lexPairs !== 'undefined' ? lexPairs : null, anchorPairs: typeof anchorPairs !== 'undefined' ? anchorPairs : null };\n})";
  const document = {
    getElementById: () => ({ textContent: "{}" }),
    createElement: () => {
      let html = "";
      return { get innerHTML() { return html; }, set innerHTML(v) { html = v; },
        content: { querySelectorAll: () => [{ remove() { html = html.replace(/<i class="footnote">[\s\S]*?<\/i>/gi, "").replace(/<sup[^>]*>[\s\S]*?<\/sup>/gi, ""); } }] } };
    },
  };
  const ctx = vm.createContext({ document, window: {}, localStorage: { getItem() { return null; }, setItem() {} }, console });
  return vm.runInContext(body, ctx, { filename: "app.js" })();
}
const kulpHtml = (t) => ("<b>" + String(t).replace(/\[([^\]]*)\]/g, "</b>$1<b>") + "</b>").replace(/<b>\s*<\/b>/g, " ");
module.exports = { load, kulpHtml };
