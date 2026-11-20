// Anchors: things that must fall on the same line in Hebrew and English.
//   name      proper names / titles, matched by consonant skeleton (transliteration-tolerant) plus a small explicit lexicon
//   num       number words (Hebrew) <-> digits / number words (English)
//   cite      parenthetical verse citations  (דברים ו)  <->  (Deuteronomy 6:7)
//   q         question marks
//   send      sentence ends (only when both sides have the same count in the segment)
// A Hebrew occurrence and an English occurrence are paired only when, within one segment, both sides have
// the same number of occurrences of that key, so the k-th pairs with the k-th.
"use strict";

const NIKUD = /[֑-ׇ]/g;
const hePlain = (w) => w.replace(NIKUD, "").replace(/[.,:;?!"“”—–()[\]׳״'\-׀|]/g, "");

// Hebrew consonant skeleton: matres lectionis and gutturals drop out
const HE_SK = { ב: "b", פ: "p", ף: "p", כ: "k", ך: "k", ק: "k", ג: "g", ד: "d", ט: "t", ת: "t", ס: "s", ש: "s", ז: "s", צ: "s", ץ: "s", ל: "l", מ: "m", ם: "m", נ: "n", ן: "n", ר: "r" };
const heSkel = (w) => collapse([...hePlain(w)].map((c) => HE_SK[c] || "").join(""));
const collapse = (s) => s.replace(/(.)\1+/g, "$1");
function enSkel(w) {
  let s = w.toLowerCase().replace(/[’']s$/, "").replace(/[^a-z]/g, "");
  s = s.replace(/ph/g, "p").replace(/kh|ch|sh/g, (m) => (m === "sh" ? "s" : "")).replace(/tz|ts|z/g, "s").replace(/ck|c|q/g, "k").replace(/th/g, "t")
    .replace(/[wv]/g, "b").replace(/f/g, "p").replace(/[hjy]/g, "").replace(/[aeiou]/g, "");
  return collapse(s);
}
// words the transliteration match must not treat as names
const EN_STOP = new Set("the and but he she they it if when this that there where what why how who for as in on at so now then his her their our my your one some all any do does did is are was were be not no yes god lord said says say i you we a an of to from with by or an also however thus therefore since because although what once such these those other another each every both either neither mishnah gemara talmud scripture".split(" "));
// Hebrew word -> English, for names the skeleton cannot reach (vav as a consonant, translated places...)
const LEX = {
  דוד: "David", נח: "Noah", עשו: "Esau", לוט: "Lot", לאה: "Leah", דן: "Dan", גד: "Gad", יהודה: "Judah", אביי: "Abaye", בבל: "Babylon", מצרים: "Egypt", רומי: "Rome", פרעה: "Pharaoh",
  שמעון: "Simeon", לוי: "Levi", ראובן: "Reuben", יששכר: "Issachar", זבולון: "Zebulun", נפתלי: "Naphtali", בנימין: "Benjamin", אפרים: "Ephraim", מנשה: "Manasseh", יוסף: "Joseph",
  אהרן: "Aaron", אהרון: "Aaron", שלמה: "Solomon", שמואל: "Samuel", ישעיהו: "Isaiah", ירמיהו: "Jeremiah", יחזקאל: "Ezekiel", דניאל: "Daniel", איוב: "Job", אסתר: "Esther", רות: "Ruth",
  בבלי: "Babylonian", ירושלמי: "Jerusalem", ציון: "Zion", סיני: "Sinai", כנען: "Canaan", עמלק: "Amalek", פלשתים: "Philistines", כושי: "Cushite", שאול: "Saul", גלית: "Goliath", אליהו: "Elijah", אלישע: "Elisha",
  חזקיהו: "Hezekiah", יאשיהו: "Josiah", נבוכדנצר: "Nebuchadnezzar", אחשורוש: "Ahasuerus", המן: "Haman", מרדכי: "Mordecai", רבי: "Rabbi", רבן: "Rabban", רבה: "Rabbah", רבא: "Rava", רב: "Rav",
  ירבעם: "Jeroboam", רחבעם: "Rehoboam", אבשלום: "Absalom", יונתן: "Jonathan", יהושע: "Joshua", כלב: "Caleb", פנחס: "Phinehas", אלעזר: "Eleazar", איתמר: "Ithamar", קורח: "Korah",
};
const LEX_SK = {}; for (const [h, e] of Object.entries(LEX)) LEX_SK[h] = enSkel(e);

const PREF = /^[ובהלמכשד]/;
function* heCands(w) { // the word, then without 1 and 2 prefix letters
  yield w; if (PREF.test(w) && w.length > 3) { const a = w.slice(1); yield a; if (PREF.test(a) && a.length > 3) yield a.slice(1); }
}

// ---- numbers
const HE_NUM = { שתי: 2, שני: 2, שנים: 2, שתים: 2, שתיים: 2, שנים: 2, שלש: 3, שלשה: 3, שלושה: 3, שלוש: 3, ארבע: 4, ארבעה: 4, חמש: 5, חמשה: 5, חמישה: 5, שש: 6, ששה: 6, שישה: 6, שבע: 7, שבעה: 7, שמונה: 8, תשע: 9, תשעה: 9,
  עשר: 10, עשרה: 10, עשרים: 20, שלשים: 30, שלושים: 30, ארבעים: 40, חמשים: 50, חמישים: 50, ששים: 60, שבעים: 70, שמונים: 80, תשעים: 90, מאה: 100, מאתים: 200, אלף: 1000, אלפים: 2000, רבוא: 10000, שלשת: 3, ארבעת: 4, חמשת: 5, ששת: 6, שבעת: 7, שמונת: 8, תשעת: 9, עשרת: 10 };
const EN_NUM = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000, twain: 2 };
const NUMBER_WORD_IGNORE_HE = new Set(["שני"]); // "second" / "the other": too ambiguous alone

const strongHe = /[.?!:;]["״׳)\]]*$/;
const enEnd = /[.?!:;]["”’)\]]*$/;
const abbr = /^\(?(gen|exod|ex|lev|num|deut|josh|judg|sam|kings|isa|jer|ezek|hos|ps|prov|eccl|chron|neh|dan|esth|comp|cf|ch|chap|v|vv|ver|p|pp|vol|e\.g|i\.e|viz|etc|mr|dr|st|r|rav|b|ibid|loc|op|cit|[a-z])\.$/i;
const SPEAK = /^(say|says|said|saying|taught|teaches|asked|answered|replied|states|stated|objected|raised|called|writes|wrote|explained|explains)$/i;

/**
 * lines: [{from,to,words:[english words in line]}] (Hebrew token ranges, English words per line)
 * tokens: Hebrew tokens. Returns pairs [{type,key,hl,el}] (hl/el = line index).
 */
function pairsFor(tokens, lines) {
  const heLineOf = new Array(tokens.length).fill(0);
  lines.forEach((l, i) => { for (let k = l.from; k < l.to; k++) heLineOf[k] = i; });
  const en = []; // {w, line}
  lines.forEach((l, i) => l.words.forEach((w) => en.push({ w, line: i })));
  const H = [], E = []; // occurrences {type,key,line}
  // ---- names
  const enNames = new Map(); // skeleton -> spellings seen
  en.forEach((e, k) => {
    for (const part of e.w.split(/[-–—]/)) {
      const bare = part.replace(/^[^A-Za-z]+/, "");
      if (!/^[A-Z]/.test(bare)) continue;
      const clean = bare.replace(/[^A-Za-z]/g, "");
      if (clean.length < 2 || EN_STOP.has(clean.toLowerCase())) continue;
      const sk = enSkel(clean); if (!sk) continue;
      E.push({ type: "name", key: sk, line: e.line, sp: clean.toLowerCase().replace(/s$/, "") }); (enNames.get(sk) || enNames.set(sk, new Set()).get(sk)).add(clean.toLowerCase().replace(/s$/, ""));
    }
  });
  tokens.forEach((t, k) => {
    const w = hePlain(t); if (!w) return;
    for (const c of heCands(w)) {
      let key = LEX_SK[c];
      if (key === undefined) { const sk = heSkel(c); if (sk.length >= 2) key = sk; }
      if (key !== undefined && enNames.has(key) && enNames.get(key).size === 1) { H.push({ type: "name", key, line: heLineOf[k] }); break; }
    }
  });
  for (let q = E.length - 1; q >= 0; q--) if (E[q].type === "name" && enNames.get(E[q].key).size > 1) E.splice(q, 1); // two different names with one skeleton: ambiguous
  // ---- numbers
  en.forEach((e, k) => {
    const raw = e.w.replace(/[“”"‘’(),.;:?!]/g, "");
    let v = null;
    if (/^\d+$/.test(raw) && !/[:(]/.test(e.w) && !/^\d+:\d+/.test(e.w)) v = +raw;
    else if (EN_NUM[raw.toLowerCase().replace(/s$/, "")] !== undefined && !/^(ten)s$/i.test(raw)) v = EN_NUM[raw.toLowerCase().replace(/s$/, "")];
    else if (/^(two|three|four|five|six|seven|eight|nine)-/i.test(raw)) v = null;
    if (v !== null && v > 1) E.push({ type: "num", key: String(v), line: e.line });
  });
  tokens.forEach((t, k) => {
    const w = hePlain(t); if (!w) return;
    for (const c of heCands(w)) { if (NUMBER_WORD_IGNORE_HE.has(c)) break; if (HE_NUM[c] !== undefined) { H.push({ type: "num", key: String(HE_NUM[c]), line: heLineOf[k] }); break; } }
  });
  // ---- citations: parenthetical groups
  let d = 0, hasD = false;
  tokens.forEach((t, k) => { if (/\(/.test(t)) { d += 1; } if (d > 0 && /\)/.test(t)) { d = 0; if (!/[?!]/.test(t)) H.push({ type: "cite", key: "c", line: heLineOf[k] }); } });
  d = 0; let buf = [];
  en.forEach((e, k) => {
    if (/\(/.test(e.w) && d === 0) { d = 1; buf = []; }
    if (d > 0) buf.push(e.w);
    if (d > 0 && /\)/.test(e.w)) { d = 0; const txt = buf.join(" "); if (/\d+(:\d+)?/.test(txt) && /[A-Z][a-z]+/.test(txt) && txt.split(" ").length <= 8) E.push({ type: "cite", key: "c", line: e.line }); }
  });
  // ---- question marks
  tokens.forEach((t, k) => { if (/\?["״׳)\]]*$/.test(t)) H.push({ type: "q", key: "q", line: heLineOf[k] }); });
  en.forEach((e) => { if (/\?["”’)\]]*$/.test(e.w)) E.push({ type: "q", key: "q", line: e.line }); });
  // ---- sentence ends (two tiers; the first with equal counts wins)
  const tiers = [/[.?!:;]["״׳)\]]*$/, /[.?!]["״׳)\]]*$/], etiers = [/[.?!:;]["”’)\]]*$/, /[.?!]["”’)\]]*$/];
  for (let tier = 0; tier < 2; tier++) {
    const hh = [], ee = [];
    tokens.forEach((t, k) => { if (tiers[tier].test(t)) hh.push({ type: "send", key: "s", line: heLineOf[k] }); });
    en.forEach((e, k) => {
      if (!etiers[tier].test(e.w) || abbr.test(e.w) || /^\d/.test(en[k + 1]?.w || "")) return;
      if (tier === 0 && /:["”’)\]]*$/.test(e.w) && SPEAK.test(e.w.replace(/[^A-Za-z]/g, ""))) return;
      ee.push({ type: "send", key: "s", line: e.line });
    });
    if (hh.length && hh.length === ee.length) { H.push(...hh); E.push(...ee); break; }
  }
  // ---- pair the k-th with the k-th when the counts agree
  const group = (arr) => { const m = new Map(); arr.forEach((o) => { const k = o.type + "|" + o.key; (m.get(k) || m.set(k, []).get(k)).push(o); }); return m; };
  const gh = group(H), ge = group(E), out = [];
  for (const [k, hs] of gh) { const es = ge.get(k); if (es && es.length === hs.length) hs.forEach((h, i) => out.push({ type: h.type, key: h.key.slice(0, 12), hl: h.line, el: es[i].line })); }
  return out;
}
module.exports = { pairsFor };
