// Corpora: which sections exist, a seeded sample of them, and how each page type turns a Sefaria section into
// alignment inputs (mirrors buildDafPage / buildSeferUnits / buildChumashPages in preview/app.js).
"use strict";
const F = require("./fetch");
const { load, kulpHtml } = require("./sandbox");
const A = load();
const KULP = "Mishnah Yomit by Dr. Joshua Kulp";
const VOC = "William Davidson Edition - Vocalized Aramaic";

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function pick(list, n, seed) { const r = rng(seed), a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, n); }

function leaves(node, out = []) { for (const c of node.contents || []) { if (c.contents) leaves(c, out); else if (c.title) out.push(c.title); } return out; }
async function tocPath(...names) {
  let nodes = await F.toc();
  let node = { contents: nodes };
  for (const n of names) { node = (node.contents || []).find((c) => c.category === n); if (!node) return []; }
  return node;
}

async function allBavli() {
  const b = await tocPath("Talmud", "Bavli");
  const out = [];
  for (const sed of (b.contents || []).filter((c) => /^Seder /.test(c.category))) for (const t of leaves(sed)) {
    const sh = await F.shape(t); const ch = sh[0] && sh[0].chapters; if (!Array.isArray(ch)) continue;
    ch.forEach((n, i) => { if (n > 0) out.push({ kind: "bavli", ref: `${t} ${Math.floor(i / 2) + 1}${i % 2 ? "b" : "a"}`, book: t }); });
  }
  return out;
}
async function allMishnah() {
  const m = await tocPath("Mishnah"), out = [];
  for (const sed of (m.contents || []).filter((c) => /^Seder /.test(c.category))) for (const t of leaves(sed)) {
    const sh = await F.shape(t); const ch = sh[0] && sh[0].chapters; if (!Array.isArray(ch)) continue;
    ch.forEach((n, i) => { if (n > 0) out.push({ kind: "mishnah", ref: `${t} ${i + 1}`, book: t }); });
  }
  return out;
}
async function allTanach() {
  const t = await tocPath("Tanakh"), out = [];
  for (const part of ["Torah", "Prophets", "Writings"]) {
    const p = (t.contents || []).find((c) => c.category === part);
    for (const b of leaves(p || {})) {
      const sh = await F.shape(b); const ch = sh[0] && sh[0].chapters; if (!Array.isArray(ch)) continue;
      ch.forEach((n, i) => { if (n > 0) out.push({ kind: "tanach", ref: `${b} ${i + 1}`, book: b, part }); });
    }
  }
  return out;
}
const OTHER_BOOKS = ["Kuzari", "Pirkei Avot", "Shulchan Arukh, Orach Chayim", "Shulchan Arukh, Yoreh De'ah", "Shulchan Arukh, Even HaEzer", "Shulchan Arukh, Choshen Mishpat",
  "Sefer HaChinukh", "Duties of the Heart", "Mesillat Yesharim", "Derekh Hashem", "Shemonah Perakim", "Sefer Hamitzvot"];
async function allOther() {
  const out = [];
  const mt = await tocPath("Halakhah", "Mishneh Torah");
  const titles = [...leaves(mt).filter((t) => /^Mishneh Torah, /.test(t)), ...OTHER_BOOKS];
  const g = await tocPath("Jewish Thought", "Rishonim");
  for (const t of leaves(g).filter((t) => /^Guide for the Perplexed, Part/.test(t))) titles.push(t);
  if (!titles.some((t) => /^Guide/.test(t))) titles.push("Guide for the Perplexed, Part 1", "Guide for the Perplexed, Part 2", "Guide for the Perplexed, Part 3");
  for (const t of [...new Set(titles)]) {
    const sh = await F.shape(t); const ch = sh[0] && sh[0].chapters; if (!Array.isArray(ch)) continue;
    ch.forEach((n, i) => { if (n > 0 || typeof n !== "number") out.push({ kind: "other", ref: `${t} ${i + 1}`, book: t }); });
  }
  return out;
}
const ALL = { bavli: allBavli, mishnah: allMishnah, tanach: allTanach, other: allOther };
const SAMPLE = { bavli: 300, mishnah: 150, tanach: 150, other: 100 };

/** Section → alignment units [{ref, he:[tokens], en: html, maxHe, opts}] */
async function units(sec) {
  const out = [];
  if (sec.kind === "bavli") {
    const d = await F.text(sec.ref, VOC);
    if (!d || !Array.isArray(d.he) || !Array.isArray(d.en)) return out;
    d.he.forEach((seg, s) => {
      const rawT = A.heWords(seg), tokens = [];
      rawT.forEach((t) => { if (A.plainHe(t)) tokens.push(t); else if (/[—–-]/.test(t) && tokens.length && !A.HE_END.test(tokens[tokens.length - 1])) tokens[tokens.length - 1] += "–,"; });
      if (tokens.length && d.en[s]) out.push({ ref: `${sec.ref}:${s + 1}`, he: tokens, en: d.en[s], maxHe: 6, opts: {} });
    });
  } else if (sec.kind === "mishnah") {
    const d = await F.text(sec.ref, null, KULP);
    if (!d || !/Kulp/.test(d.enTitle || "") || !Array.isArray(d.he) || !Array.isArray(d.en) || d.en.length !== d.he.length) return out;
    d.he.forEach((seg, i) => { if (d.en[i]) out.push({ ref: `${sec.ref}:${i + 1}`, he: A.heWords(seg), en: kulpHtml(d.en[i]), maxHe: 8, opts: { speechColon: true } }); });
  } else if (sec.kind === "tanach") {
    const d = await F.text(sec.ref);
    if (!d || !Array.isArray(d.he) || !Array.isArray(d.en)) return out;
    d.he.forEach((seg, v) => { if (seg && d.en[v]) out.push({ ref: `${sec.ref}:${v + 1}`, he: A.heWords(seg).filter((t) => !/^[׀|]$/.test(t)).map((t) => (/[֑֒֔֕]/.test(t) ? t + "," : t)), en: d.en[v], maxHe: 7, opts: {} }); });
  } else {
    const d = await F.text(sec.ref);
    if (!d || !Array.isArray(d.he) || !Array.isArray(d.en)) return out;
    const flat = (x) => (Array.isArray(x) ? x.flatMap(flat) : [x]);
    const he = d.he.length === d.en.length ? d.he : null; if (!he) return out;
    // as the site does: an untranslated bold heading the Hebrew opens with stands apart (no English), so it is not aligned
    const headN = (h, e) => { const m = /^\s*<b>([\s\S]*?)<\/b>\s*<br\s*\/?>/i.exec(h); return !m || /^\s*<b>[\s\S]*?<\/b>\s*<br/i.test(e) ? 0 : A.heWords(m[1]).length; };
    he.forEach((seg, i) => { const e = d.en[i]; if (typeof seg === "string" && typeof e === "string" && seg && e) { const t = A.heWords(seg).slice(headN(seg, e)); if (t.length) out.push({ ref: `${sec.ref}:${i + 1}`, he: t, en: e, maxHe: 8, opts: {} }); } });
  }
  return out;
}
module.exports = { ALL, SAMPLE, pick, units, A };
