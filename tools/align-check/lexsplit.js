// Seeded train / held-out split of Sefaria segments (by reference, so a segment is never in both halves).
"use strict";
function fnv(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const heldOut = (ref) => (fnv("lex-split-1:" + ref) & 1) === 1;
module.exports = { heldOut };
