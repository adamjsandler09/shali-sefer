/*
MIT License

Copyright (c) 2023 Phosphor Icons

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

*/
/* Preview of the reading app. Data is real Sefaria text, embedded at build time. */
(function () {
  "use strict";
  const DATA = JSON.parse(document.getElementById("data").textContent);
  const PAGE_W = 760, PAGE_H = 1075;
  const $ = (s, el = document) => el.querySelector(s);
  const h = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem("shali-preview:" + k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem("shali-preview:" + k, JSON.stringify(v)); } catch { /* storage off */ } cloudSave(k, v); },
  };
  // ---------- site language: English, Hebrew, or both ----------
  const uiLang = () => store.get("ui", "both");
  const L = (en, he) => `<span class="t-en">${en}</span><span class="t-he">${he}</span>`;
  const Lp = (en, he) => (uiLang() === "he" ? he : en);   // for placeholders and titles; the default reads like the original site
  const applyUi = () => { document.documentElement.dataset.ui = uiLang(); };

  // ---------- Google sign-in: everything saved on this device also saves to the account (Firebase) ----------
  const FB_CONFIG = { apiKey: "AIzaSyBs6XY9G9Iy3Xla0XwfLmTJfgNMDffzE6w", authDomain: "otzar-shalhevet.firebaseapp.com", projectId: "otzar-shalhevet",
    storageBucket: "otzar-shalhevet.firebasestorage.app", messagingSenderId: "248031243967", appId: "1:248031243967:web:104e962860b767b201a00a", measurementId: "G-RD7Z96LRR0" };
  const FB = "https://www.gstatic.com/firebasejs/10.14.1/";
  const cloud = { user: null, timers: {}, ready: null };
  const NO_SYNC = /^(adminToken|editor)$/;
  const kvId = (k) => k.replace(/\//g, "∕");
  function cloudSave(k, v) {
    if (!cloud.user || NO_SYNC.test(k)) return;
    clearTimeout(cloud.timers[k]);
    cloud.timers[k] = setTimeout(() => {
      const { doc, setDoc } = cloud.fs;
      setDoc(doc(cloud.db, "users", cloud.user.uid, "kv", kvId(k)), { v: JSON.stringify(v), at: Date.now() }).catch((e) => console.warn("save failed", k, e));
    }, 800);
  }
  async function cloudPull() {
    const { collection, getDocs, doc, setDoc } = cloud.fs, uid = cloud.user.uid;
    const snap = await getDocs(collection(cloud.db, "users", uid, "kv"));
    const remote = new Set();
    snap.forEach((d) => { remote.add(d.id); try { localStorage.setItem("shali-preview:" + d.id.replace(/∕/g, "/"), d.data().v); } catch { /* full */ } });
    // first sign-in on this device: send up what is only here
    for (let i = 0; i < localStorage.length; i++) {
      const full = localStorage.key(i); if (!full?.startsWith("shali-preview:")) continue;
      const k = full.slice(14); if (NO_SYNC.test(k) || remote.has(kvId(k))) continue;
      setDoc(doc(cloud.db, "users", uid, "kv", kvId(k)), { v: localStorage.getItem(full), at: Date.now() }).catch(() => {});
    }
  }
  function cloudInit() {
    cloud.ready = (async () => {
      const [appM, authM, fsM] = await Promise.all(["firebase-app", "firebase-auth", "firebase-firestore"].map((n) => import(FB + n + ".js")));
      const app = appM.initializeApp(FB_CONFIG);
      import(FB + "firebase-analytics.js").then((a) => a.getAnalytics(app)).catch(() => {});
      cloud.authM = authM; cloud.fs = fsM; cloud.auth = authM.getAuth(app); cloud.db = fsM.getFirestore(app);
      authM.getRedirectResult(cloud.auth).catch(() => {});
      authM.onAuthStateChanged(cloud.auth, async (u) => {
        const was = cloud.user?.uid; cloud.user = u;
        if (u && was !== u.uid) { try { await cloudPull(); } catch (e) { console.warn("sync failed", e); } toast(`Signed in as ${u.displayName || u.email}`, 2200); }
        if (state.view !== "reader" || (u && was !== u.uid)) render();
      });
    })().catch((e) => console.warn("sign-in unavailable", e));
  }
  async function signIn() {
    await cloud.ready; if (!cloud.auth) return toast("Sign-in needs an internet connection.");
    const { GoogleAuthProvider, signInWithPopup, signInWithRedirect } = cloud.authM, p = new GoogleAuthProvider();
    try { await signInWithPopup(cloud.auth, p); }
    catch (e) { if (/popup-blocked|operation-not-supported/.test(e.code || "")) await signInWithRedirect(cloud.auth, p); else if (!/popup-closed|cancelled-popup/.test(e.code || "")) toast("Couldn't sign in: " + (e.code || e.message)); }
  }
  function accountMenu() {
    const u = cloud.user; if (!u) return signIn();
    const m = h(`<div class="modal-bg"><div class="modal acct" role="dialog" aria-label="Account">
      <div class="acct-h">${u.photoURL ? `<img src="${esc(u.photoURL)}" alt="" referrerpolicy="no-referrer">` : ""}<div><strong>${esc(u.displayName || "")}</strong><span>${esc(u.email || "")}</span></div></div>
      <p class="sub">Your annotations, highlights, tags, saved texts and settings are saved to this account and follow you to every device.</p>
      <div class="acct-b"><button class="btn-ghost" data-out>Sign out</button><button class="btn-red" data-close>Done</button></div></div></div>`);
    m.addEventListener("click", async (e) => {
      if (e.target.closest("[data-out]")) { await cloud.authM.signOut(cloud.auth); m.remove(); toast("Signed out"); return; }
      if (e.target === m || e.target.closest("[data-close]")) m.remove();
    });
    document.body.appendChild(m);
  }
  const ver = (key, lang) => (DATA[key]?.versions || []).find((v) => v.lang === lang);

  // ---------- text utilities ----------
  const ENT = /&(#\d+|#x[\da-f]+|quot|apos|amp|lt|gt|rsquo|lsquo|rdquo|ldquo|ndash|mdash|hellip);/gi;
  const deEnt = (m, e) => { e = e.toLowerCase(); return e[0] === "#" ? String.fromCodePoint(e[1] === "x" ? parseInt(e.slice(2), 16) : +e.slice(1)) : { quot: '"', apos: "'", amp: "&", lt: "<", gt: ">", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…" }[e]; };
  // translators' footnotes (<i class="footnote">…</i>, which may hold italics of their own) and their markers
  const cutNotes = (h) => {
    h = String(h || "");
    if (!/footnote|<sup/i.test(h)) return h;
    h = h.replace(/<sup[^>]*>[\s\S]*?<\/sup>/gi, "");
    let out = "", k = 0;
    for (;;) {
      const st = h.slice(k).search(/<i\b[^>]*class="[^"]*footnote[^"]*"[^>]*>/i);
      if (st < 0) return out + h.slice(k);
      out += h.slice(k, k + st);
      const re = /<(\/?)i\b[^>]*>/gi; re.lastIndex = k + st; let depth = 0, m;
      while ((m = re.exec(h))) { depth += m[1] ? -1 : 1; if (depth === 0) break; }
      k = m ? re.lastIndex : h.length;
    }
  };
  const stripTags = (s) => cutNotes(s).replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "").replace(/&nbsp;|&thinsp;/g, " ").replace(ENT, deEnt).replace(/\s+/g, " ").trim();
  const heWords = (s) => stripTags(s).split(" ").filter(Boolean);
  const GERESH = /[׳״'"]/;
  const hebNum = (n) => {
    const ones = ["", "א", "ב", "ג", "ד", "ה", "ו", "ז", "ח", "ט"], tens = ["", "י", "כ", "ל", "מ", "נ", "ס", "ע", "פ", "צ"];
    if (n === 15) return "טו"; if (n === 16) return "טז";
    return (n >= 100 ? "ק" : "") + tens[Math.floor((n % 100) / 10)] + ones[n % 10];
  };

  /** English HTML → words, each flagged bold / italic, in order. */
  // translators' footnotes are not part of the translation
  function dropNotes(html) {
    return cutNotes(html);
  }
  function enWords(html) {
    // text split by a tag with no space ("<i>peruta</i>," or "[<i>yevama</i>]") is still one word:
    // glue it to the word before, so punctuation never stands alone with a space before it
    const out = []; let b = 0, i = 0, glue = false;
    for (const part of dropNotes(html).replace(/<br\s*\/?>/gi, " ").split(/(<[^>]+>)/)) {
      if (part.startsWith("<")) {
        const m = /^<(\/?)(\w+)/.exec(part); if (!m) continue;
        const d = m[1] ? -1 : 1;
        if (/^(b|strong)$/i.test(m[2])) b = Math.max(0, b + d);
        if (/^(i|em)$/i.test(m[2])) i = Math.max(0, i + d);
        continue;
      }
      const txt = part.replace(/&nbsp;|&thinsp;/g, " ").replace(ENT, deEnt);
      txt.split(/\s+/).forEach((w, k) => {
        if (!w) return;
        if (k === 0 && glue && out.length) { const last = out[out.length - 1]; last.w += w; if (b > 0 && /[A-Za-z]/.test(w)) last.b = true; return; }
        out.push({ w, b: b > 0, i: i > 0 });
      });
      if (txt) glue = !/\s$/.test(txt);
    }
    // punctuation that still stands alone (" , ") joins the word before; an opening bracket or quote joins the word after
    const tidy = [];
    out.forEach((t) => { if (/^[,.;:?!)\]”’]+$/.test(t.w) && tidy.length) tidy[tidy.length - 1].w += t.w; else tidy.push(t); });
    for (let k = tidy.length - 2; k >= 0; k--) if (/^[(\[“‘]+$/.test(tidy[k].w)) { tidy[k + 1].w = tidy[k].w + tidy[k + 1].w; tidy.splice(k, 1); }
    return tidy;
  }

  /** Hebrew word ranges about one printed line long, breaking at punctuation where possible. */
  function chunkHebrew(words, max = 8) {
    const chunks = []; let start = 0;
    for (let k = 0; k < words.length; k++) {
      const len = k - start + 1;
      const endsPunct = /[.:?!,;]$/.test(words[k]);
      if ((endsPunct && len >= 4) || len >= max) { chunks.push([start, k + 1]); start = k + 1; }
    }
    if (start < words.length) {
      if (chunks.length && words.length - start <= 2) chunks[chunks.length - 1][1] = words.length;
      else chunks.push([start, words.length]);
    }
    return chunks.length ? chunks : [[0, words.length]];
  }

  /**
   * Pair each Hebrew line-chunk with its English. With Sefaria's Steinsaltz/Davidson
   * style English the literal translation is bold: bold words are spread over the
   * Hebrew chunks in order, and only they are shown ("explain" reveals the rest).
   */
  function alignPhrases(heHtml, enHtml, opts = {}) {
    const hw = heWords(heHtml);
    const chunks = chunkHebrew(hw, opts.max || 8);
    const ew = enWords(enHtml);
    const H = hw.length || 1;
    const bounds = chunks.map(([a, b]) => [a / H, b / H]);
    const which = (f) => { const i = bounds.findIndex(([a, b]) => f >= a && f < b); return i < 0 ? chunks.length - 1 : i; };
    const literalIdx = [];
    ew.forEach((t, k) => {
      if (t.b) literalIdx.push(k);
      // transliterated terms (italic) that sit directly between bold words read as part of the literal line
      else if (t.i && ((ew[k - 1] && ew[k - 1].b) || (ew[k + 1] && ew[k + 1].b))) literalIdx.push(k);
    });
    const phrases = chunks.map(([a, b]) => ({ he: hw.slice(a, b).join(" "), from: a, to: b, lit: [], all: [] }));
    if (literalIdx.length && !opts.noBold) {
      const firstOf = new Array(chunks.length).fill(-1);
      // keep each run of literal words together, placed by the run's midpoint
      const runs = [];
      literalIdx.forEach((k, j) => { const r = runs[runs.length - 1]; if (r && k === r.ks[r.ks.length - 1] + 1) r.ks.push(k), r.j2 = j; else runs.push({ ks: [k], j1: j, j2: j }); });
      runs.forEach((r) => {
        const c = which(((r.j1 + r.j2) / 2 + 0.5) / literalIdx.length);
        phrases[c].lit.push(...r.ks);
        if (firstOf[c] < 0) firstOf[c] = r.ks[0];
      });
      // explanation = every English word from this chunk's first literal word to the next chunk's
      let prevEnd = 0;
      phrases.forEach((p, c) => {
        if (!p.lit.length) return;
        const nextStart = firstOf.slice(c + 1).find((x) => x >= 0) ?? ew.length;
        const start = c === 0 ? 0 : prevEnd;
        p.all = ew.slice(start, nextStart);
        prevEnd = nextStart;
      });
      phrases.forEach((p) => {
        let s = "", last = -2;
        for (const k of p.lit) { s += (s && k - last - 1 > 3 ? " … " : s ? " " : "") + ew[k].w; last = k; }
        p.en = s.replace(/^[,;:]\s*/, "");
        p.explain = p.all.map((t) => (t.b ? `<b>${esc(t.w)}</b>` : esc(t.w))).join(" ").replace(/<\/b> <b>/g, " ");
      });
    } else {
      // no literal marking (e.g. Rashi): split the English into sentences and spread them over the chunks
      const text = stripTags(enHtml);
      const sents = text ? text.match(/[^.?!;:]+[.?!;:]*["”’)]*\s*/g) || [text] : [];
      const total = sents.reduce((a, s) => a + s.length, 0) || 1;
      let acc = 0;
      sents.forEach((s) => { const c = which((acc + s.length / 2) / total); acc += s.length; (phrases[c].sent ||= []).push(s.trim()); });
      phrases.forEach((p) => { p.en = (p.sent || []).join(" "); p.explain = ""; });
    }
    return phrases;
  }

  /** Split a Rashi/Tosafot comment into its dibur hamaschil and body. */
  function splitDibur(he) {
    const t = stripTags(he);
    const dash = t.search(/\s[–-]\s/);
    if (dash > 0 && dash < 140) return { dh: t.slice(0, dash).trim(), body: t.slice(dash + 3).trim() };
    const dot = t.indexOf(".");
    if (dot > 0 && dot < 90) return { dh: t.slice(0, dot + 1), body: t.slice(dot + 1).trim() };
    return { dh: "", body: t };
  }

  // ---------- clause-based phrases (the way a teacher reads a sugya) ----------
  // vowels and cantillation, but not the maqaf (U+05BE): without it, joined words run together (אתעיניו)
  const NIKUD = /[\u0591-\u05BD\u05BF-\u05C7]/g;
  const plainHe = (w) => w.replace(NIKUD, "").replace(/[.,:;?!״"“”—–()[\]\u05BE]/g, "").replace(/׳$/, "׳");
  const HE_END = /[.,?!:;]["״׳)\]]*$/;
  const EN_END = /[.,?!:;]["”’)\]]*$/;
  const EN_ABBR = /^\(?(gen|exod|ex|lev|num|deut|josh|judg|sam|kings|isa|jer|ezek|hos|ps|prov|eccl|chron|neh|dan|esth|comp|cf|ch|chap|v|vv|ver|p|pp|vol|e\.g|i\.e|viz|etc|mr|dr|st|r|rav|b|ibid|loc|op|cit|[a-z])\.$/i;

  /** Split word tokens into clauses at their punctuation. */
  function clauses(tokens, isEnd) {
    const out = []; let a = 0;
    tokens.forEach((t, i) => { if (isEnd(t, i) || i === tokens.length - 1) { out.push([a, i + 1]); a = i + 1; } });
    return out.length ? out : [[0, tokens.length]];
  }

  /**
   * Align Hebrew clauses with English clauses (Gale–Church style dynamic program):
   * each phrase is one or more whole Hebrew clauses paired with whole English
   * clauses, so every step reads as a complete thought on both sides.
   * Weights are Hebrew word counts against English literal (bold) word counts.
   */
  const heBut_inside = (hb, a, i) => { for (let k = a + 1; k < i; k++) if (hb[k]) return true; return false; };
  const keep_inside = (hk, a, i) => { let c = 0; for (let k = a; k < i - 1; k++) if (hk[k]) c++; return c; };
  // lexical anchors (a name, a number, a verse citation seen on both sides) that a step must keep together: [hLine, eClause, weight]
  const pairCost = (pairs, a, i, b, j) => { let c = 0; for (const p of pairs) { const inH = p[0] >= a && p[0] < i, inE = p[1] >= b && p[1] < j; if (inH !== inE) c += p[2]; } return c; };
  function alignClauses(heW, enW, opts = {}) {
    const n = heW.length, m = enW.length;
    const H = heW.reduce((a, b) => a + b, 0) || 1, E = enW.reduce((a, b) => a + b, 0) || 1;
    const cH = [0], cE = [0];
    heW.forEach((w) => cH.push(cH[cH.length - 1] + w));
    enW.forEach((w) => cE.push(cE[cE.length - 1] + w));
    const maxHe = opts.maxHe || 12, INF = 1e9;
    const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(INF));
    const back = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(null));
    dp[0][0] = 0;
    for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
      for (let a = Math.max(0, i - 5); a < i; a++) for (let b = Math.max(0, j - 6); b < j; b++) {
        if (dp[a][b] >= INF) continue;
        const dev = cH[i] / H - cE[j] / E;
        const heLen = cH[i] - cH[a], enLen = cE[j] - cE[b];
        const cost = dp[a][b] + 40 * dev * dev + 0.10 * Math.max(0, heLen - maxHe) ** 2 + 0.02 * Math.max(0, enLen - maxHe * 1.5) ** 2 + 0.03
          + (heLen < 3 && i < n ? 0.08 : 0)
          // sentence ends anchor each other: a Hebrew full stop should meet an English one
          + (opts.heS && opts.enS && i < n && j < m && ((opts.heS[i - 1] === 2 && !opts.enS[j - 1]) || (opts.heS[i - 1] === 0 && opts.enS[j - 1])) ? 1.0 : 0)
          + (opts.pairs ? pairCost(opts.pairs, a, i, b, j) : 0)
          + (opts.heBut && heBut_inside(opts.heBut, a, i) ? 3 : 0)
          // the editors set this clause off (dash / comma after a dash): don't merge it into its neighbour while the English has the clause boundary
          + (opts.heKeep && keep_inside(opts.heKeep, a, i) * 0.7)
          + (opts.heEager && i < n && opts.heEager[i - 1] ? (opts.eagerPen ?? 0.6) : 0)
          + (opts.heBut && i < n && j < m && opts.heBut[i] && !opts.enBut[j] ? 3 : 0)
          + (opts.heV && i < n && j < m && opts.heV[i] !== opts.enAnd[j] ? (opts.heV[i] && opts.enAnd[j - 1] && !opts.enAnd[j] && enW[j - 1] <= 4 ? 1.2 : 0.25) : 0);
        if (cost < dp[i][j]) { dp[i][j] = cost; back[i][j] = [a, b]; }
      }
    }
    const steps = []; let i = n, j = m;
    while (i > 0 && j > 0 && back[i][j]) { const [a, b] = back[i][j]; steps.unshift({ h: [a, i], e: [b, j] }); i = a; j = b; }
    return steps.length ? steps : [{ h: [0, n], e: [0, m] }];
  }

  /** English words → HTML in the reading bar: literal words dark, explanation grey. */
  function phraseHtml(ws) {
    let html = "", mode = null;
    const open = (b) => (b ? '<b>' : '<span class="g">'), close = (b) => (b ? "</b>" : "</span>");
    ws.forEach((t, k) => {
      if (mode !== t.b) { if (mode !== null) html += close(mode); html += open(t.b); mode = t.b; }
      html += (k ? " " : "") + (t.i ? `<i>${esc(t.w)}</i>` : esc(t.w));
    });
    if (mode !== null) html += close(mode);
    return html.replace(/<\/b><b>/g, "").replace(/ <\/span><b>/g, "</span> <b>");
  }

  /**
   * Phrases for one segment. `heTokens` are the punctuated (vocalized) words, one per
   * word shown on the page. Returns [{from,to,html,text,lead}] in Hebrew word indices.
   */
  // Lines follow the Hebrew punctuation: a full stop / colon / question always ends a line; a comma ends one
  // only when that doesn't strand the last word or two of the sentence; a lone leftover word joins the line before.
  const HE_STRONG = /[.?!:;]["״׳)\]]*$/, HE_WEAK = /,["״׳)\]]*$/;
  let BUT_CUT = true, SAID_CUT = true;
  let OPEN_CUT = true;
  // words that open a new clause: אבל ("but"), אמר ("said"), and a word carrying the conjunction ו ("and…")
  const heOpens = (t) => { const w = plainHe(t || "").replace(/[^\u05D0-\u05EA]/g, ""); return w === "אבל" || /^ו?אמר$/.test(w) || (/^ו[\u05D0-\u05EA]{2,}/.test(w)); };
  function splitLines(tokens, longest = 7, eager = false) {
    const out = []; let a = 0, afterDash = false;
    const cut = (i, dash) => {
      out.push([a, i + 1]);
      a = i + 1; afterDash = !!dash;
    };
    let paren = 0, citeEnd = false;
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i], n = i - a + 1;
      // inside a parenthesised source citation ("(קהלת יב, ב)") no line ends: its comma is not a clause end
      const was = paren;
      paren = Math.max(0, paren + (t.match(/[(\[]/g) || []).length - (t.match(/[)\]]/g) || []).length);
      if (paren > 0 && n < longest + 8) continue;
      // a citation right after a clause end belongs to that clause: the line ends after it
      if (was > 0 && paren === 0 && citeEnd) { citeEnd = false; cut(i); continue; }
      if (paren === 0 && /^[(\[]/.test(tokens[i + 1] || "") && /[,;:.]["״׳]*$/.test(t) && n >= 2) { citeEnd = true; continue; }
      // the editors' dash ("אם יש לו דמים – חייב, …") ends a clause: a line of its own, however short; whatever the editors
      // then set off with a comma ("חייב,") stands as a line too. Decided by the punctuation, never by the words.
      if (/–,$/.test(t) && n >= 2) { cut(i, true); continue; }
      if (afterDash && HE_WEAK.test(t)) { cut(i); continue; }
      // a one-word sentence ("בכסף:") introduces what follows: it joins the next line
      if (HE_STRONG.test(t)) { if (n > 1 || i === tokens.length - 1 || /[.?!]["״׳)\]]*$/.test(t)) cut(i); continue; }
      // a comma cut that leaves one word alone before a clause opener ("בששיבר, דליתנהו, אבל נטל"): that word stays on this line
      const strands = OPEN_CUT && i + 2 < tokens.length && !HE_STRONG.test(tokens[i + 1]) && plainHe(tokens[i + 2] || "").replace(/[^\u05D0-\u05EA]/g, "") === "אבל";
      // a quotation introducer ("…, שנאמר:", "…, דכתיב:") closes the clause it follows: no line end at the comma before it
      const intro = /^(ש|ד|כד|וכ|כ)?(נאמר|כתיב|שנא|תנן|תניא|דתניא|אמר|אומר|אמרה|אמרו)$/.test(plainHe(tokens[i + 1] || "").replace(/[^\u05D0-\u05EA]/g, "")) && /:["״׳)\]]*$/.test(tokens[i + 1] || "");
      if (HE_WEAK.test(t) && n >= 2 && !strands && !intro && !(n === 2 && /^ו./.test(plainHe(t)))) { // a coordinated pair ("X ואנדרוגינוס,") stays with what follows
        // the whole sentence fits on one line: keep it together; otherwise cut here unless it strands 1–2 words
        let k = i + 1; while (k < tokens.length && !HE_STRONG.test(tokens[k])) k++;
        const toEnd = k - i;
        // eager: every comma is a candidate line end; the English clause boundaries decide which ones stay (see buildPhrases)
        if (eager || (k - a + 1 > longest && !(k < tokens.length && toEnd <= 2))) { cut(i); continue; }
      }
      // אבל ("but") opens a new clause: a line may end before it (unless that strands a word on either side)
      // אמר / ואמר ("X said") opens a new statement too — except the second link of a chain ("אמר רב יהודה אמר רב")
      if (SAID_CUT && n >= 2 && /^ו?אמר$/.test(plainHe(tokens[i + 1] || "")) && !/^ו?אמר$/.test(plainHe(tokens[a] || ""))) { let k = i + 1; while (k < tokens.length && !HE_STRONG.test(tokens[k])) k++; if (k - i >= 3) { cut(i); continue; } }
      if (BUT_CUT && n >= 2 && plainHe(tokens[i + 1] || "") === "אבל") { let k = i + 1; while (k < tokens.length && !HE_STRONG.test(tokens[k])) k++; if (k - i >= 2) { cut(i); continue; } }
      { const n1 = plainHe(tokens[i + 1] || "").replace(/[^\u05D0-\u05EA]/g, ""), n2 = plainHe(tokens[i + 2] || "").replace(/[^\u05D0-\u05EA]/g, "");
        if (n >= 2 && ((n1 === "או" && n2 === "דילמא") || (n1 === "הא" && n2 === "כיצד"))) { cut(i); continue; } }
      // never cut after a title or "son of": the name that follows belongs on the same line
      if (/^(רב|רבי|רבן|מר|בר|בן|ר|אבא)$/.test(plainHe(t).replace(/[׳']/g, ""))) continue;
      if (n >= longest + 3 || (n >= longest && !tokens.slice(i + 1, i + 4).some((x) => HE_STRONG.test(x) || HE_WEAK.test(x)))) {
        // a cut forced by length: end the line before the nearest clause opener instead of at an arbitrary word
        let j = i;
        if (OPEN_CUT) for (let m = i; m >= a + 2; m--) if (heOpens(tokens[m + 1]) && !/^(רב|רבי|רבן|מר|בר|בן|ר|אבא)$/.test(plainHe(tokens[m]).replace(/[׳']/g, ""))) { j = m; break; }
        cut(j); i = j;
      }
    }
    if (a < tokens.length) { if (out.length && tokens.length - a <= 1) out[out.length - 1][1] = tokens.length; else out.push([a, tokens.length]); }
    return out.length ? out : [[0, tokens.length]];
  }
  // ---------- anchors: names, numbers, citations that must sit on the same line in both languages ----------
  const A_HE_SK = { ב: "b", פ: "p", ף: "p", כ: "k", ך: "k", ק: "k", ג: "g", ד: "d", ט: "t", ת: "t", ס: "s", ש: "s", ז: "s", צ: "s", ץ: "s", ל: "l", מ: "m", ם: "m", נ: "n", ן: "n", ר: "r" };
  const aCollapse = (x) => x.replace(/(.)\1+/g, "$1");
  const heSkel = (w) => aCollapse([...w].map((c) => A_HE_SK[c] || "").join(""));
  const enSkel = (w) => aCollapse(w.toLowerCase().replace(/[’']s$/, "").replace(/[^a-z]/g, "").replace(/ph/g, "p").replace(/kh|ch|sh/g, (m) => (m === "sh" ? "s" : "")).replace(/tz|ts|z/g, "s").replace(/ck|c|q/g, "k").replace(/th/g, "t").replace(/[wv]/g, "b").replace(/f/g, "p").replace(/[hjy]/g, "").replace(/[aeiou]/g, ""));
  const A_STOP = new Set("the and but he she they it if when this that there where what why how who for as in on at so now then his her their our my your one some all any do does did is are was were be not no yes god lord said says say i you we a an of to from with by or also however thus therefore since because although once such these those other another each every both either neither mishnah gemara talmud scripture".split(" "));
  const A_LEX = { דוד: "David", נח: "Noah", עשו: "Esau", לוט: "Lot", לאה: "Leah", דן: "Dan", יהודה: "Judah", אביי: "Abaye", בבל: "Babylon", מצרים: "Egypt", רומי: "Rome", פרעה: "Pharaoh", שמעון: "Simeon", לוי: "Levi", ראובן: "Reuben", יששכר: "Issachar", זבולון: "Zebulun", נפתלי: "Naphtali", בנימין: "Benjamin", אפרים: "Ephraim", מנשה: "Manasseh", יוסף: "Joseph", אהרן: "Aaron", שלמה: "Solomon", שמואל: "Samuel", ישעיהו: "Isaiah", ירמיהו: "Jeremiah", יחזקאל: "Ezekiel", דניאל: "Daniel", איוב: "Job", אסתר: "Esther", סיני: "Sinai", כנען: "Canaan", שאול: "Saul", אליהו: "Elijah", אלישע: "Elisha", חזקיהו: "Hezekiah", יאשיהו: "Josiah", המן: "Haman", מרדכי: "Mordecai", רבי: "Rabbi", רבן: "Rabban", רבה: "Rabbah", רבא: "Rava", רב: "Rav", יהושע: "Joshua", אלעזר: "Eleazar", קורח: "Korah" };
  const A_LEX_SK = {}; Object.keys(A_LEX).forEach((k) => { A_LEX_SK[k] = enSkel(A_LEX[k]); });
  const A_HE_NUM = { שתי: 2, שנים: 2, שתים: 2, שתיים: 2, שלש: 3, שלשה: 3, שלושה: 3, שלוש: 3, ארבע: 4, ארבעה: 4, חמש: 5, חמשה: 5, חמישה: 5, שש: 6, ששה: 6, שישה: 6, שבע: 7, שבעה: 7, שמונה: 8, תשע: 9, תשעה: 9, עשר: 10, עשרה: 10, עשרים: 20, שלשים: 30, שלושים: 30, ארבעים: 40, חמשים: 50, חמישים: 50, ששים: 60, שבעים: 70, שמונים: 80, תשעים: 90, מאה: 100, מאתים: 200, אלף: 1000, אלפים: 2000, שלשת: 3, ארבעת: 4, חמשת: 5, ששת: 6, שבעת: 7, שמונת: 8, תשעת: 9, עשרת: 10 };
  const A_EN_NUM = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000 };
  /** [{h: Hebrew token, e: English word, w: weight}] for the names / numbers / citations that occur equally often on both sides. */
  function anchorPairs(heTokens, ew) {
    const H = [], E = [], hp = heTokens.map((t) => t.replace(NIKUD, "").replace(/[.,:;?!"“”—–()[\]׳״'\-׀|\u05BE]/g, ""));
    const enNames = new Map(); // skeleton -> the spellings seen (two different names with one skeleton are too ambiguous to anchor)
    ew.forEach((t, k) => {
      for (const part of t.w.split(/[-–—]/)) {
        const bare = part.replace(/^[^A-Za-z]+/, ""); if (!/^[A-Z]/.test(bare)) continue;
        const clean = bare.replace(/[^A-Za-z]/g, ""); if (clean.length < 2 || A_STOP.has(clean.toLowerCase())) continue;
        const sk = enSkel(clean); if (sk) { E.push({ key: "n" + sk, i: k }); (enNames.get(sk) || enNames.set(sk, new Set()).get(sk)).add(clean.toLowerCase().replace(/s$/, "")); }
      }
      const raw = t.w.replace(/[“”"‘’(),.;:?!]/g, ""), lw = raw.toLowerCase().replace(/s$/, "");
      const v = /^\d+$/.test(raw) && !/^\d+:\d+/.test(t.w) ? +raw : A_EN_NUM[lw] || null;
      if (v > 1) E.push({ key: "#" + v, i: k });
    });
    hp.forEach((w, k) => {
      if (!w) return;
      let done = false;
      const cands = [w]; if (/^[ובהלמכשד]/.test(w) && w.length > 3) { cands.push(w.slice(1)); if (/^[ובהלמכשד]/.test(w.slice(1)) && w.length > 4) cands.push(w.slice(2)); }
      cands.forEach((c, ci) => {
        if (done) return;
        if (A_HE_NUM[c]) { H.push({ key: "#" + A_HE_NUM[c], i: k }); done = true; return; }
        let key = A_LEX_SK[c];
        if (key === undefined) { const sk = heSkel(c); if (sk.length >= 3 || (sk.length === 2 && ci === 0 && c.length >= 3)) key = sk; }
        if (key !== undefined && enNames.has(key) && enNames.get(key).size === 1) { H.push({ key: "n" + key, i: k }); done = true; }
      });
    });
    // parenthetical citations
    let d = 0; heTokens.forEach((t, k) => { if (/\(/.test(t)) d = 1; if (d && /\)/.test(t)) { d = 0; H.push({ key: "c", i: k }); } });
    let buf = []; ew.forEach((t, k) => { if (/\(/.test(t.w) && !d) { d = 1; buf = []; } if (d) buf.push(t.w); if (d && /\)/.test(t.w)) { d = 0; const x = buf.join(" "); if (/\d/.test(x) && /[A-Z][a-z]+/.test(x) && buf.length <= 8) E.push({ key: "c", i: k }); } });
    const ambiguous = (o) => o.key[0] === "n" && enNames.get(o.key.slice(1)).size > 1;
    for (let q = E.length - 1; q >= 0; q--) if (ambiguous(E[q])) E.splice(q, 1);
    const by = (arr) => { const m = new Map(); arr.forEach((o) => { (m.get(o.key) || m.set(o.key, []).get(o.key)).push(o); }); return m; };
    const hm = by(H), em = by(E), out = [];
    hm.forEach((hs, k) => { const es = em.get(k); if (es && es.length === hs.length) hs.forEach((x, n) => out.push({ h: x.i, e: es[n].i, w: k[0] === "c" ? 1.5 : 1 })); });
    return out;
  }

  // ---------- learned word associations (Hebrew form -> English words), built by tools/align-check/learn.js ----------
  // data/lexalign.json is learned from Sefaria's own segment pairs (IBM Model 1, both directions); the site works without it.
  let LEX = null;
  const LEX_PRE = /^[ובהלמכשד]/;
  const lexHe = (t) => String(t).replace(NIKUD, "").replace(/[^א-ת]/g, "");
  /** the word itself and, when it starts with a one-letter prefix, the word without it (and without a second prefix) */
  // plus, for a long word, its first four letters (truncation stem: נזירה / נזיר, אמרינן / אמרי share what they mean)
  function lexHeForms(w) {
    if (!w || w.length < 2) return [];
    const f = [w];
    if (LEX_PRE.test(w) && w.length > 2) { f.push(w.slice(1)); if (LEX_PRE.test(w[1]) && w.length > 4) f.push(w.slice(2)); }
    for (let i = 0, n = f.length; i < n; i++) if (f[i].length >= 5 && !f.includes(f[i].slice(0, 4))) f.push(f[i].slice(0, 4));
    return f;
  }
  const lexEn = (w) => { let x = String(w).toLowerCase().replace(/[’']s$/, "").replace(/[^a-z]/g, ""); if (x.length > 3 && /s$/.test(x) && !/ss$/.test(x)) x = x.slice(0, -1); return x; };
  function setLex(d) {
    if (!d || !d.he) { LEX = null; return; }
    const inv = new Map(), w = new Map(Object.entries(d.w || {}).map(([e, v]) => [e, v / 100]));
    for (const [h, arr] of Object.entries(d.he)) for (let i = 0; i < arr.length; i += 2) { const e = arr[i]; (inv.get(e) || inv.set(e, []).get(e)).push([h, arr[i + 1] / 100]); }
    LEX = { inv, w };
  }
  const LEX_MIN = 0.12, LEX_W = 0, REFINE_W = 24, REFINE_PEN = 0.35, REFINE_GAIN = 0.2;
  /** every (Hebrew token k, English word j, association a) the learned table knows about in this segment */
  function lexTriples(heTokens, ew, anyBold, min = LEX_MIN) {
    if (!LEX) return [];
    const hm = new Map(), push = (f, k) => { const l = hm.get(f); if (l) l.push(k); else hm.set(f, [k]); };
    const plain = heTokens.map(lexHe);
    plain.forEach((p, k) => { lexHeForms(p).forEach((f) => push(f, k)); if (k + 1 < plain.length && p && plain[k + 1]) { const key = p + " " + plain[k + 1]; push(key, k); push(key, k + 1); } });
    const out = [];
    ew.forEach((t, j) => {
      if (anyBold && !t.b) return;
      const e = lexEn(t.w), list = e && LEX.inv.get(e); if (!list) return;
      const we = LEX.w.has(e) ? LEX.w.get(e) : 1;
      for (const [f, s] of list) { const ks = hm.get(f); if (ks && s * we >= min) for (const k of ks) out.push({ k, j, a: s * we }); }
    });
    return out;
  }
  /** the strongest partner of each English word and of each Hebrew token (a repeated word: the occurrence nearest in relative position) */
  function lexPairs(tr, n, m) {
    const bestJ = new Map(), bestK = new Map(), d = (x) => Math.abs(x.k / n - x.j / m);
    const better = (x, y) => !y || x.a > y.a + 1e-9 || (Math.abs(x.a - y.a) <= 1e-9 && d(x) < d(y));
    tr.forEach((x) => { if (better(x, bestJ.get(x.j))) bestJ.set(x.j, x); if (better(x, bestK.get(x.k))) bestK.set(x.k, x); });
    const seen = new Set(), out = [];
    for (const x of [...bestJ.values(), ...bestK.values()]) { const id = x.k * 100000 + x.j; if (!seen.has(id)) { seen.add(id); out.push(x); } }
    return out;
  }

  // ---------- sentence layer ----------
  // Lines are aligned inside each sentence pair, never across the whole paragraph, so one wrong guess cannot shift every later line.
  const HE_SPEAK = /^(ו|ד|וד)?(אמר|אמרו|אמרי|אמרה|אמרת|אומר|אומרים|אומרת|תנן|תניא|תני|תנא|תנו|כתיב|שנאמר|נאמר|קרי|דרש|מתיב|שאל|שאלו|ענה|השיב|אמרינן|איתמר|לימא|מקשי|פריך|קתני|מנא)$/;
  const EN_SPEAK = /^(say|says|said|saying|taught|teaches|teach|asked|asks|answered|answers|replied|states|stated|objected|raised|written|wrote|explained|explains|challenged|inquired|ruled|learned|quoted|continued|read|reads|called|cited|recited|asking|answering)$/i;
  /** Group lines/clauses into sentences. words(k) = the words of unit k, kind of its last word: 3 "?", 2 "." / "!", 1 ":" / ";" (a speech colon is no end), 0 none. */
  function sentenceGroups(n, lastWord, firstIdx, wordsIn, isSpeak) {
    const groups = []; let a = 0, spoken = false, count = 0;
    for (let k = 0; k < n; k++) {
      const w = lastWord(k) || "", bare = w.replace(/["”’“‘)\]״׳]+$/, "");
      const ws = wordsIn(k); count += ws.length; if (ws.some(isSpeak)) spoken = true;
      let kind = /\?$/.test(bare) ? 3 : /[.!]$/.test(bare) ? 2 : /[:;]$/.test(bare) ? 1 : 0;
      if (kind === 1 && /:$/.test(bare) && spoken && count <= 12 && k < n - 1) kind = 0; // "X said:" introduces what follows
      if (kind || k === n - 1) { groups.push({ a, b: k + 1, kind }); a = k + 1; spoken = false; count = 0; }
    }
    return groups;
  }
  /** Gale-Church style bead alignment of sentences (1-1, 1-2, 2-1, 2-2, up to 3 merged); `h`/`e` = [{w, kind}] */
  function alignSentences(h, e, pairs = []) {
    const n = h.length, m = e.length, INF = 1e9;
    const ch = [0], ce = [0]; h.forEach((x) => ch.push(ch[ch.length - 1] + x.w)); e.forEach((x) => ce.push(ce[ce.length - 1] + x.w));
    const c = (ce[m] || 1) / (ch[n] || 1);
    const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(INF)), back = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(null));
    dp[0][0] = 0;
    for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) for (let a = Math.max(0, i - 3); a < i; a++) for (let b = Math.max(0, j - 3); b < j; b++) {
      if (dp[a][b] >= INF) continue;
      const Hs = ch[i] - ch[a], Es = ce[j] - ce[b], d = Es - c * Hs, sd = Math.sqrt(Math.max(Hs, 3)) * 0.9 * Math.max(c, 0.6);
      let cost = dp[a][b] + 0.5 * (d / sd) ** 2 + 0.9 * (i - a + j - b - 2);
      if (pairs.length) cost += pairCost(pairs, a, i, b, j);
      if (i < n && j < m) { const hk = h[i - 1].kind, ek = e[j - 1].kind; if ((hk === 3) !== (ek === 3)) cost += 1.4; else if (hk !== ek) cost += 0.2; }
      if (cost < dp[i][j]) { dp[i][j] = cost; back[i][j] = [a, b]; }
    }
    if (dp[n][m] >= INF) return null;
    const beads = []; let i = n, j = m;
    while (i > 0 && j > 0 && back[i][j]) { const [a, b] = back[i][j]; beads.unshift({ h: [a, i], e: [b, j] }); i = a; j = b; }
    return beads;
  }
  const RF = { W: 40, pComma: 0.25, pNone: 0.3, move: 0.02, wH: 1, wE: 1, anch: 0.6, lead: 1, pIn: 0, min: 0.12 };
  /** cuts: [[a,b]] English word ranges per line (changed in place); groups: [from,to) Hebrew token ranges per line */
  function refineCuts(cuts, groups, tr, ew, anyBold, open, quoted, opts) {
    const P = { ...RF, ...(opts.rf || {}) }, K = cuts.length, M = ew.length;
    const lineOfTok = new Map(); groups.forEach(([a, b], l) => { for (let t = a; t < b; t++) lineOfTok.set(t, l); });
    const aff = new Map(); // English word -> best association with a Hebrew word of each line
    const hByLine = groups.map(() => []);
    for (const x of tr) {
      const l = lineOfTok.get(x.k); if (l === undefined) continue;
      let v = aff.get(x.j); if (!v) aff.set(x.j, (v = new Float64Array(K)));
      if (x.a > v[l]) v[l] = x.a;
      hByLine[l].push(x);
    }
    const STRONG = /[.?!;:]["”’)\]]*$/, WEAKP = /,["”’)\]]*$/;
    const orig = cuts.map((c) => c[1]);
    const allowed = (c, l) => {
      if (c === orig[l]) return true;
      if (c <= 0 || c >= M) return false;
      if (open[c - 1] || quoted[c - 1]) return false;
      // a line starts on a literal word, or (lead) on the explanation that introduces one, right after a clause end
      if (anyBold && !ew[c].b && !(ew[c - 1].b && STRONG.test(ew[c - 1].w)) && !(P.lead && (STRONG.test(ew[c - 1].w) || WEAKP.test(ew[c - 1].w)))) return false;
      return true;
    };
    // cutting inside an unpunctuated literal phrase ("with her | consent") costs more than at its edge
    const prior = (c, l) => { const w = ew[c - 1].w; return (STRONG.test(w) ? 0 : WEAKP.test(w) ? P.pComma : P.pNone + (anyBold && ew[c - 1].b && ew[c].b ? P.pIn : 0)) + P.move * Math.abs(c - orig[l]); };
    // prefix sums: literal words, and each line's English association mass
    const litC = new Int32Array(M + 1); for (let t = 0; t < M; t++) litC[t + 1] = litC[t] + (!anyBold || ew[t].b ? 1 : 0);
    const eSum = groups.map((_, l) => { const q = new Float64Array(M + 1); for (let j = 0; j < M; j++) { const r = aff.get(j); q[j + 1] = q[j] + (r ? P.wE * r[l] : 0); } return q; });
    hByLine.forEach((xs) => xs.sort((x, y) => x.j - y.j));
    const cand = [];
    for (let l = 0; l < K - 1; l++) { const c0 = orig[l], xs = []; for (let c = c0 - P.W; c <= c0 + P.W; c++) if (allowed(c, l)) xs.push(c); cand.push(xs); }
    const start = cuts[0][0], end = cuts[K - 1][1];
    let prev = [{ c: start, v: 0, back: null }];
    for (let l = 0; l < K; l++) {
      const xs = l < K - 1 ? cand[l] : [end], cur = xs.map((c) => ({ c, v: -Infinity, back: null, pr: l < K - 1 ? prior(c, l) : 0 }));
      const hx = hByLine[l], es = eSum[l];
      for (const p of prev) {
        if (p.v === -Infinity) continue;
        // sweep the line's end rightwards, adding each Hebrew word's best partner as it comes into the line
        const best = new Map(); let hs = 0, q = 0;
        while (q < hx.length && hx[q].j < p.c) q++;
        for (const node of cur) {
          const c = node.c; if (c <= p.c) continue;
          for (; q < hx.length && hx[q].j < c; q++) { const x = hx[q], o = best.get(x.k) || 0; if (x.a > o) { hs += P.wH * (x.a - o); best.set(x.k, x.a); } }
          if (litC[c] - litC[p.c] <= 0) continue;
          const v = p.v + es[c] - es[p.c] + hs - node.pr;
          if (v > node.v) { node.v = v; node.back = p; }
        }
      }
      prev = cur;
    }
    let node = prev[0]; if (!node || node.v === -Infinity) return;
    for (let l = K - 1; l >= 0 && node; l--) { if (l < K - 1) { cuts[l][1] = node.c; cuts[l + 1][0] = node.c; } node = node.back; }
  }
  function buildPhrases(heTokens, enHtml, opts = {}) {
    const r = buildPhrasesCore(heTokens, enHtml, opts);
    if (opts.noEager) return r;
    // the every-comma split is only trusted when no line swallows a Hebrew full stop / semicolon;
    // otherwise the English had no clause boundary to confirm it, and the ordinary split stands
    const swallowed = r.some((p) => heTokens.slice(p.from, p.to - 1).some((t) => HE_STRONG.test(t) && !/:["״׳)\]]*$/.test(t)));
    return r;
  }
  function buildPhrasesCore(heTokens, enHtml, opts = {}) {
    const ew = enWords(enHtml);
    const hc = splitLines(heTokens, Math.max(6, opts.maxHe || 7), !opts.noEager);
    // line ends that only the eager (every-comma) split makes: they stand only where the English has a clause boundary too
    const stdEnds = new Set(opts.noEager ? [] : splitLines(heTokens, Math.max(6, opts.maxHe || 7)).map((r) => r[1]));
    const heEager = hc.map(([, b]) => !stdEnds.has(b) && b < heTokens.length);
    if (!ew.length) return hc.map(([a, b]) => ({ from: a, to: b, html: "", text: "" }));
    const anyBold = ew.some((t) => t.b);
    // English clauses; explanation-only clauses (no literal words) join the clause before them
    const toks = ew.map((t) => t.w);
    // no cut after an abbreviation ("Exod.", "Comp.", "R."), before a verse number, or inside brackets
    // (a bracket left unclosed in the source must not swallow the rest of the text: it lapses after 25 words)
    let depth = 0, openedAt = 0;
    const open = toks.map((t, i) => { const was = depth; depth = Math.max(0, depth + (t.match(/[(\[]/g) || []).length - (t.match(/[)\]]/g) || []).length); if (!was && depth) openedAt = i; if (depth && i - openedAt > 25) depth = 0; return depth > 0; });
    // a comma inside a quotation (“Do not remember the former events, and do not ponder…”) is not a clause end
    let inQ = false;
    const quoted = toks.map((t) => { if (/^[(\[]*[“]/.test(t)) inQ = true; const q = inQ; if (/[”]["’)\]]*[.,;:?!]?["’)\]]*$/.test(t) && !/^[(\[]*[“]/.test(t) || /”/.test(t)) inQ = false; return q; });
    // soft breaks: a long clause may also split before "until", "because", "in order"… (the Hebrew often breaks there
    // with a comma the English leaves out); the alignment can still keep the pieces together
    const SOFT = /^(until|unless|because|although|except|whereas|lest)$/i;
    let lastCut = -1;
    const hard = (t, i) => (EN_END.test(t) || (/”["’)\]]*$/.test(t) && /^[“"\[(A-Z]/.test(toks[i + 1] || ""))) && !open[i] && !EN_ABBR.test(t) && !(quoted[i] && /,$/.test(t)) && !/^\d/.test(toks[i + 1] || "");
    const soft = (i) => !open[i] && !quoted[i] && i - lastCut >= 4 && (SOFT.test((toks[i + 1] || "").replace(/[^A-Za-z]/g, "")) || (/^in$/i.test(toks[i + 1] || "") && /^order/i.test(toks[i + 2] || "")));
    let ec = clauses(toks, (t, i) => { const c = hard(t, i) || soft(i); if (c) lastCut = i; return c; });
    ec = ec.map(([a, b]) => ({ a, b, lit: anyBold ? ew.slice(a, b).filter((t) => t.b).length : b - a }));
    let lead = [];
    while (anyBold && ec.length > 1 && ec[0].lit === 0) lead.push(ec.shift()); // an introduction before the Mishna/Gemara text
    const merged = [];
    ec.forEach((c) => { if (c.lit === 0 && merged.length) { merged[merged.length - 1].b = c.b; } else merged.push({ ...c }); });
    // a one- or two-word lead-in ("a parable:", "As it is taught:") belongs with what it introduces
    for (let k = merged.length - 2; k >= 0; k--) if (ew.slice(merged[k].a, merged[k].b).filter((t) => /[A-Za-z]/.test(t.w)).length <= 2 && /:["”’]*$/.test(ew[merged[k].b - 1]?.w || "") && !EN_SPEAK.test((ew[merged[k].b - 1]?.w || "").replace(/[^A-Za-z]/g, ""))) { merged[k].b = merged[k + 1].b; merged[k].lit += merged[k + 1].lit; merged.splice(k + 1, 1); }
        const heS = hc.map(([, b]) => { const t = heTokens[b - 1] || ""; return /[.?!;:]["״׳)\]]*$/.test(t) ? 2 : /,["״׳)\]]*$/.test(t) ? 1 : 0; });
    // "X says:" only introduces what X says: that colon is no sentence end
    const SPEAK = /^(say|says|said|saying|taught|teaches|asked|answered|replied|states|stated|objected|raised)$/i;
    const enS = merged.map((c) => { const w = ew[c.b - 1]?.w || ""; return /[.?!;]["”’)\]]*$/.test(w) || (/:["”’)\]]*$/.test(w) && !(opts.speechColon && SPEAK.test(w.replace(/[^A-Za-z]/g, "")))); });
    // a Hebrew line opening with ו ("and") should meet an English clause opening with "And"
    const heV = hc.map(([a]) => /^ו/.test(plainHe(heTokens[a] || "")) && !/^(ו|וה|וי)$/.test(plainHe(heTokens[a] || "")));
    // a Hebrew line opening with אבל ("but") should meet an English clause opening with "But"
    const heBut = hc.map(([a]) => plainHe(heTokens[a] || "") === "אבל");
    // lines the editors set off with a dash (and the short clause set off by a comma right after it)
    const heKeep = hc.map(([a, b], k) => /–,$/.test(heTokens[b - 1] || "") || (k > 0 && /–,$/.test(heTokens[hc[k - 1][1] - 1] || "") && HE_WEAK.test(heTokens[b - 1] || "")));
    const enBut = merged.map((c) => /^but$/i.test((ew[c.a]?.w || "").replace(/[^A-Za-z]/g, "")));
    const enAnd = merged.map((c) => /^(and|but|or)$/i.test((ew[c.a]?.w || "").replace(/[^A-Za-z]/g, "")));
    const heLen = hc.map(([a, b]) => b - a), enLen = merged.map((c) => c.lit || 1);
    // anchors in line / clause coordinates
    const lineOfTok = new Array(heTokens.length).fill(0); hc.forEach(([a, b], k) => { for (let t = a; t < b; t++) lineOfTok[t] = k; });
    const clauseOfWord = new Array(ew.length).fill(merged.length - 1); merged.forEach((c, k) => { for (let t = c.a; t < c.b; t++) clauseOfWord[t] = k; });
    const anchors = opts.noAnchors ? [] : anchorPairs(heTokens, ew).map((p) => [lineOfTok[p.h], clauseOfWord[p.e], p.w]);
    // learned word associations: each English word / Hebrew word and its strongest partner want to share a step
    const lp = LEX && !opts.noLex ? lexPairs(lexTriples(heTokens, ew, anyBold), heTokens.length, ew.length) : [];
    const cowLex = new Array(ew.length).fill(-1); merged.forEach((c, k) => { for (let t = c.a; t < c.b; t++) cowLex[t] = k; });
    const lexW = opts.lexW ?? LEX_W;
    const pairs = anchors.concat(lp.filter((x) => cowLex[x.j] >= 0).map((x) => [lineOfTok[x.k], cowLex[x.j], lexW * x.a]));
    const clauseOpts = { ...opts, heS, enS, heV, enAnd, heBut, enBut, heKeep, heEager, pairs };
    let steps = null;
    if (!opts.noSentences && hc.length > 1 && merged.length > 1) {
      // sentences on both sides, aligned first; the clause alignment then runs inside each sentence pair
      const hg = sentenceGroups(hc.length, (k) => heTokens[hc[k][1] - 1], 0, (k) => heTokens.slice(hc[k][0], hc[k][1]).map(plainHe), (t) => HE_SPEAK.test(t));
      const eg = sentenceGroups(merged.length, (k) => ew[merged[k].b - 1]?.w, 0, (k) => ew.slice(merged[k].a, merged[k].b).map((t) => t.w.replace(/[^A-Za-z]/g, "")), (t) => EN_SPEAK.test(t));
      const sum = (arr, g) => arr.slice(g.a, g.b).reduce((x, y) => x + y, 0);
      const beads = hg.length > 1 && eg.length > 1 ? alignSentences(hg.map((g) => ({ w: sum(heLen, g), kind: g.kind })), eg.map((g) => ({ w: sum(enLen, g), kind: g.kind })), pairs.map((p) => [hg.findIndex((g) => p[0] >= g.a && p[0] < g.b), eg.findIndex((g) => p[1] >= g.a && p[1] < g.b), p[2]])) : null;
      if (beads) {
        steps = [];
        beads.forEach((bd) => {
          const ha = hg[bd.h[0]].a, hb = hg[bd.h[1] - 1].b, ea = eg[bd.e[0]].a, eb = eg[bd.e[1] - 1].b;
          const sl = (x) => x && x.slice(ha, hb), sle = (x) => x && x.slice(ea, eb);
          alignClauses(heLen.slice(ha, hb), enLen.slice(ea, eb), { ...opts, pairs: pairs.filter((p) => p[0] >= ha && p[0] < hb && p[1] >= ea && p[1] < eb).map((p) => [p[0] - ha, p[1] - ea, p[2]]), heS: sl(heS), enS: sle(enS), heV: sl(heV), enAnd: sle(enAnd), heBut: sl(heBut), enBut: sle(enBut), heKeep: sl(heKeep), heEager: sl(heEager) })
            .forEach((st) => steps.push({ h: [st.h[0] + ha, st.h[1] + ha], e: [st.e[0] + ea, st.e[1] + ea] }));
        });
      }
    }
    if (!steps) steps = alignClauses(heLen, enLen, clauseOpts);
    // English cut points: a line must not end on a joining word ("and", "or", "that"…); it belongs to the next line
    const cuts = steps.map((s) => [merged[s.e[0]].a, merged[s.e[1] - 1].b]);
    // word-level boundaries (joint): the English cut between two lines may sit at any word, not only at the English punctuation.
    // All cuts of the segment are chosen together by a dynamic program that maximises the learned word associations inside each
    // line (each literal English word with the Hebrew of its own line, each Hebrew word with the English of its own line), with the
    // English punctuation as a soft prior (a sentence end costs nothing, a comma a little, no punctuation more) and the
    // translator's explanation (non-bold) kept with the literal words it follows unless a sentence ends before it.
    if (LEX && !opts.noRefine && cuts.length > 1) {
      // names, numbers and citations seen on both sides count as (strong) associations too
      const ap = opts.noAnchors ? [] : anchorPairs(heTokens, ew), anW = (opts.rf && opts.rf.anch) ?? RF.anch;
      const tr = lexTriples(heTokens, ew, anyBold, (opts.rf && opts.rf.min) ?? RF.min).concat(ap.map((p) => ({ k: p.h, j: p.e, a: anW * p.w })));
      if (tr.length) refineCuts(cuts, steps.map((s) => [hc[s.h[0]][0], hc[s.h[1] - 1][1]]), tr, ew, anyBold, open, quoted, opts);
    }
    const JOIN = /^(and|or|but|that|which|who|the|a|an|of|to|for|from|with|in|on|by|as|is|was|if|when|then|so)$/i;
    for (let k = 0; k < cuts.length - 1; k++) {
      for (;;) {
        if (/[.?!;:]["”’)\]]*$/.test(ew[cuts[k][1] - 1]?.w || "")) break; // a sentence really ends here (even if only in the grey explanation)
        // the last word the reader sees: with a literal (bold) layer, skip the plain explanation words after it
        let j = cuts[k][1] - 1;
        while (anyBold && j > cuts[k][0] && !ew[j].b) j--;
        if (j <= cuts[k][0] || !JOIN.test((ew[j].w || "").replace(/[^A-Za-z]/g, ""))) break;
        cuts[k][1] = j; cuts[k + 1][0] = j;
      }
    }
    return steps.map((s, k) => {
      const ws = ew.slice(cuts[k][0], cuts[k][1]);
      return {
        from: hc[s.h[0]][0], to: hc[s.h[1] - 1][1],
        html: phraseHtml(ws), literal: (anyBold ? ws.filter((t) => t.b) : ws).map((t) => t.w).join(" "), ws,
        text: ws.map((t) => t.w).join(" "),
        lead: k === 0 && lead.length ? phraseHtml(ew.slice(lead[0].a, lead[lead.length - 1].b)) : "",
      };
    });
  }

  // ---------- word-span HTML with stable ids for highlighting ----------
  // מתני׳ / גמ׳ open the Mishna and the Gemara: printed heavier so they stand out on the daf
  const MARKER = /^(מתני|מתניתין|גמ|גמרא)[׳'"״]*[:.]?$/;
  // the section heading (מתני׳ / גמ׳) only where a section starts — at the start of the text or right after a full stop — never
  // inside a clause ("וקשיא נמי מתניתין אהדדי", Rashi's "כלומר מתני׳ דקתני")
  const isMarker = (w, pos, prev) => (pos === 0 || /[:.]$/.test(prev || "")) && /^(מתני|גמ)[׳'"״]*[:.]?$/.test(w);
  function spanWords(words, prefix, offset = 0, cls = "") {
    return words.map((w, i) => `<span class="w ${cls}${isMarker(w, i + offset, words[i - 1]) ? " marker" : ""}" data-w="${prefix}:${i + offset}">${esc(w)}</span>`).join('<span class="gap"> </span>');
  }

  // =====================================================================
  // Sources: build page models
  // =====================================================================
  /** A Vilna amud from a loaded bundle: { daf, book, heBook, perekHe, gem, voc, rashi, tosafot, links2, literal } */
  function buildDafPage(D) {
    const daf = D.daf;
    const he = D.gem.he || [], en = D.gem.en || [];
    const rashiHe = D.rashi?.he || [], rashiEn = D.rashi?.en || [];
    const tosHe = D.tosafot?.he || [], tosEn = D.tosafot?.en || [];
    const streams = { gemara: [], rashi: [], tosafot: [] };
    let mainHtml = "";
    const voc = D.voc || he;
    const gemLit = D.pipeline?.gemara;
    voc.forEach((seg, s) => {
      // one token per word printed on the daf: the punctuated text, without vowels or punctuation;
      // a stand-alone dash ends a clause too: mark the word before it
      const rawT = heWords(seg), tokens = [], rawMap = [];
      rawT.forEach((t) => {
        rawMap.push(tokens.length);
        if (plainHe(t)) tokens.push(t); else if (/[—–-]/.test(t) && tokens.length && !HE_END.test(tokens[tokens.length - 1])) tokens[tokens.length - 1] += "–,"; // "–," = the editors' dash (a clause boundary), still a comma for everything else
      });
      rawMap.push(tokens.length);
      const words = tokens.map(plainHe);
      const ours = gemLit?.filter((l) => l.unit === String(s));
      const parts = ours?.length
        ? ours.map((l) => ({ from: rawMap[l.from], to: rawMap[l.to], html: esc(l.literal), literal: l.literal, note: l.note }))
        : buildPhrases(tokens, en[s] || "", { maxHe: 6 });
      parts.forEach((p) => streams.gemara.push({ key: `g${s}`, seg: s, from: p.from, to: p.to, he: words.slice(p.from, p.to).join(" "), html: p.html, literal: p.literal, ws: p.ws, note: p.note, lead: p.lead, src: "Gemara" }));
      let html = spanWords(words, `g${s}`);
      // the opening word of a perek (Sefaria marks it large) stands alone in its frame
      const isHadran = /^\s*הדרן/.test(stripTags(seg)), afterHadran = s > 0 && /^\s*הדרן/.test(stripTags(voc[s - 1] || ""));
      if ((s === 0 && /^\s*<big>/.test(seg)) || afterHadran) html = html.replace(MARKER.test(words[0] || "") ? /(?<=^<span class="w [^"]*"[^>]*>[^<]*<\/span><span class="gap"> <\/span>)<span class="w ([^"]*)"([^>]*)>([^<]*)<\/span>/ : /^<span class="w ([^"]*)"([^>]*)>([^<]*)<\/span>/, '<span class="petach-box"><span class="w petach $1"$2>$3</span></span>');
      const end = !voc.some((x) => /הדרן/.test(x)) && (D.perek?.ends || []).find((e) => e.seg === s || (e.seg >= voc.length && s === voc.length - 1));
      const hadran = end ? `<span class="hadran">הדרן עלך ${esc(end.name)}${end.last ? ` וסליקא לה מסכת ${esc(D.heBook || "")}` : ""}</span>` : "";
      if (isHadran) { mainHtml += `<span class="seg-span hadran" data-seg="${s}">${html}</span>`; return; }
      mainHtml += `<span class="seg-span" data-seg="${s}">${html}</span>${hadran ? '<span class="colon">:</span> ' + hadran : s < voc.length - 1 ? '<span class="colon">:</span> ' : ""}`;
    });
    const commentary = (heArr, enArr, kind, label, perClause, pipe) => {
      let html = "";
      (heArr || []).forEach((cms, s) => (Array.isArray(cms) ? cms : [cms]).forEach((c, j) => {
        if (!c) return;
        const { dh, body } = splitDibur(c);
        const dhW = dh ? dh.split(" ") : [], bodyW = body.split(" ").filter(Boolean);
        const key = `${kind[0]}${s}_${j}`;
        const all = [...dhW, ...bodyW];
        const enC = (enArr[s] || [])[j] || "";
        // our literal lines (hand-written, or from tools/translate.py) were split on the raw comment
        const lit = (D.literal || {})[key] || pipe?.filter((l) => l.unit === `${s}_${j}`).map((l) => [l.from, l.to, l.literal]);
        const raw = stripTags(c).split(" ").filter(Boolean), map = []; let jsI = 0;
        raw.forEach((t) => { map.push(jsI); if (!/^[–-]$/.test(t)) jsI++; }); map.push(jsI);
        const parts = lit?.length
          ? lit.map(([a, b, e]) => ({ from: map[a], to: map[b], html: esc(e), literal: e }))
          : perClause ? buildPhrases(all, enC, { maxHe: 8 }) : [{ from: 0, to: all.length, html: phraseHtml(enWords(enC)), literal: "" }];
        parts.forEach((p) => streams[kind].push({ key, seg: s, from: p.from, to: p.to, he: all.slice(p.from, p.to).join(" "), html: p.html, literal: p.literal, src: label, dh: dh }));
        html += `<span class="cm" data-key="${key}" data-seg="${s}" data-ref="">${spanWords(dhW, key, 0, "dh")}<span class="gap"> </span>${spanWords(bodyW, key, dhW.length)}</span> `;
      }));
      return html;
    };
    const innerHtml = commentary(rashiHe, rashiEn, "rashi", "Rashi", false, D.pipeline?.rashi);
    const outerHtml = commentary(tosHe, tosEn, "tosafot", "Tosafot", true, D.pipeline?.tosafot);
    const n = parseInt(daf, 10);
    return {
      id: `${D.book}-${daf}`.toLowerCase().replace(/\s+/g, "-"), kind: "daf", amud: daf.endsWith("b") ? "b" : "a",
      ref: `${D.book} ${daf}`,
      title: `${D.heBook} ${hebNum(n)}${daf.endsWith("a") ? "." : ":"}`, sub: `${D.book} ${daf}`, short: hebNum(n).replace(/["״׳']/g, "") + (daf.endsWith("a") ? "." : ":"),
      head: { mas: D.heBook, ord: D.perek?.ord || "", name: D.perek?.name || "", daf: hebNum(n) + (daf.endsWith("a") ? "." : ":"), heDaf: hebNum(n).replace(/["״׳']/g, "") + (daf.endsWith("a") ? "." : ":"), latin: n + (daf.endsWith("a") ? "A" : "B") },
      mainHtml, innerHtml, outerHtml, streams, links2: D.links2 || {}, conntext: D.conntext || {}, pesukim: D.pesukim || {},
      license: [D.gem.heLic, D.gem.enLic].filter(Boolean).join(" · "),
    };
  }

  /** Mikraos Gedolos units from a loaded perek: { book, heBook, chapter, he, en, targum, coms[], from } */
  function buildChumashPages(D) {
    const ps = D.he, en = D.en || [];
    const onk = D.targum?.he || [], onkEn = D.targum?.en || [];
    const head = `${D.heBook} · פרק ${hebNum(D.chapter)}${D.parashaHe ? " · " + D.parashaHe : ""}`;
    const verses = [];
    for (let v = D.from || 0; v < ps.length; v++) verses.push(v);
    return verses.map((v) => {
      const units = [];
      const pW = heWords(ps[v]);
      units.push({ type: "pasuk", v, head, html: `<span class="ps" data-key="p${v}"><span class="pasuk-num">${hebNum(v + 1)}</span>${spanWords(pW, "p" + v)}</span> `, stream: buildPhrases(heWords(ps[v]).filter((t) => !/^[׀|]$/.test(t)).map((t) => (/[\u0591\u0592\u0594\u0595]/.test(t) ? t + "," : t)), en[v] || "", { maxHe: 7 }).map((p) => ({ key: "p" + v, seg: v, from: p.from, to: p.to, he: pW.slice(p.from, p.to).join(" "), html: p.html, literal: p.literal, src: "Pasuk" })) });
      if (onk[v]) {
        const oW = heWords(onk[v]);
        units.push({ type: "onk", v, head, html: `<span class="cm" data-key="o${v}"><span class="cm-ref">(${hebNum(v + 1)})</span>${spanWords(oW, "o" + v)}</span> `, stream: [{ key: "o" + v, seg: v, from: 0, to: oW.length, he: oW.join(" "), html: phraseHtml(enWords(onkEn[v] || "")), src: D.targum.name }] });
      }
      (D.coms || []).forEach((c) => (Array.isArray(c.heT[v]) ? c.heT[v] : c.heT[v] ? [c.heT[v]] : []).forEach((cm, j) => {
        // meforshim are printed without vowels, in Rashi script
        const { dh, body } = splitDibur(stripTags(cm).replace(NIKUD, ""));
        const dhW = dh ? dh.split(" ") : [], bodyW = body.split(" ").filter(Boolean);
        const key = `${c.key}-${v}-${j}`;
        const all = [...dhW, ...bodyW];
        const stream = [{ key, seg: v, from: 0, to: all.length, he: all.join(" "), html: phraseHtml(enWords((c.enT[v] || [])[j] || "")), src: c.name, dh }];
        units.push({ type: "com", com: c, v, head, html: `<span class="cm" data-key="${key}"><span class="cm-ref">(${hebNum(v + 1)})</span>${spanWords(dhW, key, 0, "dh")} ${spanWords(bodyW, key, dhW.length)}</span> `, stream });
      }));
      return { v, units };
    });
  }

  /** Any other sefer: numbered paragraphs, one unit per segment. */
  // a bold heading the Hebrew opens with ("<b>דין השכמת הבוקר. ובו ט סעיפים:</b><br>") that the English does not have:
  // it stands as its own line with no English, so it cannot take the first English sentence and shift every line after it
  function headingSplit(heHtml, enHtml) {
    const m = /^\s*<b>([\s\S]*?)<\/b>\s*<br\s*\/?>/i.exec(String(heHtml || ""));
    if (!m || /^\s*<b>[\s\S]*?<\/b>\s*<br/i.test(String(enHtml || ""))) return 0;
    return heWords(m[1]).length;
  }
  function buildSeferUnits(D) {
    return D.he.map((seg, i) => {
      const tokens = heWords(seg), words = tokens.map((t) => t.replace(/[״"“”]/g, ""));
      const hn = headingSplit(seg, D.en[i]);
      const head = hn ? [{ from: 0, to: hn, html: "", literal: "", ws: null }] : [];
      const body = buildPhrases(tokens.slice(hn), D.en[i] || "", { maxHe: 8, speechColon: D.kulp }).map((p) => ({ ...p, from: p.from + hn, to: p.to + hn }));
      const stream = head.concat(body).map((p) => ({ key: "s" + i, seg: i, from: p.from, to: p.to, he: words.slice(p.from, p.to).join(" "), html: p.html, literal: p.literal, ws: p.ws, src: "Text" }));
      return { v: i, units: [{ type: "seg", v: i, head: D.head, html: `<p class="sf-seg"><span class="seg-num">${D.he.length > 1 ? hebNum(i + 1) : ""}</span>${spanWords(words, "s" + i)}</p>`, stream }] };
    });
  }
  function seferHtml(units) {
    const head = units[0]?.head || "";
    return `<div class="running-head"><span class="r"></span><span class="c">${esc(head)}</span><span class="l"></span></div>
      <div class="mg sf">${units.map((u) => u.html).join("")}</div>`;
  }

  // =====================================================================
  // Rendering
  // =====================================================================
  // The Vilna running head: the daf number in the outer corner, then the masechta,
  // "perek N" and the perek's name toward the spine; no rule under it.
  function vilnaHead(page) {
    // the daf in Hebrew at the outer edge, the perek and masechet centered as one group
    const h = page.head, b = page.amud === "b";
    const title = [h.name, h.ord, h.mas].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join("");
    const he = `<span class="vh-daf">${esc(h.heDaf || h.daf)}</span>`, la = `<span class="vh-latin"></span>`; // an empty cell keeps the title centered
    return `<div class="vilna-head">${b ? la : he}<div class="vh-title">${title}</div>${b ? he : la}</div>`;
  }
  let dafRendererReady = null;
  function renderDaf(leafInner, page) {
    leafInner.innerHTML = `
      ${vilnaHead(page)}
      <div class="margin-notes" style="${page.amud === "a" ? "right:12px" : "left:12px"}">${marginNotes(page, "inner")}</div>
      <div class="margin-notes" style="${page.amud === "a" ? "left:12px" : "right:12px"}">${marginNotes(page, "outer")}</div>
      <div class="daf-host"><div class="daf-mount"></div></div>
      <div class="folio">${page.title}</div>
`;
    const mount = $(".daf-mount", leafInner);
    const avail = PAGE_H - 86 - 70;
    let scale = 1;
    const draw = () => {
      mount.innerHTML = "";
      const r = window.dafRenderer(mount, {
        contentWidth: "600px", mainWidth: "47%",
        // the gutters between the Gemara and Rashi/Tosafot never shrink with a crowded daf: the text shrinks instead
        padding: { vertical: Math.max(11, Math.round(14 * scale)) + "px", horizontal: Math.max(20, Math.round(24 * scale)) + "px" },
        innerPadding: "4px", outerPadding: "4px",
        fontFamily: { main: "'Mekorot Vilna', 'Frank Ruhl Libre', serif", inner: "'Mekorot Rashi', 'Noto Rashi Hebrew', serif", outer: "'Mekorot Rashi', 'Noto Rashi Hebrew', serif" },
        direction: "rtl",
        fontSize: { main: (15.5 * scale).toFixed(2) + "px", side: (10.2 * scale).toFixed(2) + "px" },
        lineHeight: { main: (18.4 * scale).toFixed(2) + "px", side: (13.1 * scale).toFixed(2) + "px" },
      });
      r.render(page.mainHtml, page.innerHtml, page.outerHtml, page.amud);
      return mount.offsetHeight;
    };
    let height = draw();
    for (let i = 0; i < 6 && height > avail; i++) { scale *= Math.sqrt(avail / height) * 0.995; height = draw(); }
    freezeDaf(mount);
  }

  // daf-renderer keeps its spacer sizes in shared CSS variables; pin them per page so
  // the outgoing page keeps its shape during a page turn.
  function freezeDaf(mount) {
    mount.querySelectorAll("div").forEach((el) => {
      const cs = getComputedStyle(el);
      if (cs.float !== "none" || el.childElementCount === 0) {
        el.style.height = cs.height; el.style.width = cs.width; el.style.marginTop = cs.marginTop; el.style.marginBottom = cs.marginBottom;
        el.style.marginLeft = cs.marginLeft; el.style.marginRight = cs.marginRight; el.style.float = cs.float;
      }
    });
    mount.querySelectorAll("div").forEach((el) => {
      const cs = getComputedStyle(el);
      if (el.childElementCount) { el.style.fontSize = cs.fontSize; el.style.lineHeight = cs.lineHeight; el.style.fontFamily = cs.fontFamily; }
    });
  }

  // ---------- Vilna margin notes: Ein Mishpat, Mesores HaShas, Torah Ohr ----------
  const unq = (x) => String(x || "").replace(/[׳״'"]/g, "");
  const gersh = (x) => { const t = unq(x); return t.length > 1 ? t.slice(0, -1) + "״" + t.slice(-1) : t + "׳"; };
  function formatCode(l) {
    const r = l.heRef;
    let m;
    if ((m = /^משנה תורה, הלכות (.+?) ([א-ת׳״]+):([א-ת׳״]+)/.exec(r))) return `מיי׳ פ${gersh(m[2])} מהל׳ ${m[1]} הל׳ ${unq(m[3])}`;
    if ((m = /^שולחן ערוך, (אורח חיים|יורה דעה|אבן העזר|חושן משפט) ([א-ת׳״]+):?([א-ת׳״]*)/.exec(r)))
      return `טוש״ע ${({ "אורח חיים": "או״ח", "יורה דעה": "יו״ד", "אבן העזר": "אה״ע", "חושן משפט": "חו״מ" })[m[1]]} סי׳ ${unq(m[2])}${m[3] ? ` סעי׳ ${unq(m[3])}` : ""}`;
    if ((m = /^טור, (.+?) ([א-ת׳״]+)/.exec(r))) return `טור ${m[1].replace("אורח חיים", "או״ח")} סי׳ ${unq(m[2])}`;
    if ((m = /^ספר מצוות גדול, (עשין|לאוין) ([א-ת׳״]+)/.exec(r))) return `סמג ${m[1]} ${unq(m[2])}`;
    return r;
  }
  function formatDaf(r) {
    const m = /^(.+?) ([א-ת׳״]+) ([אב])/.exec(r);
    return m ? `${m[1]} ${unq(m[2])}${m[3] === "א" ? "." : ":"}` : r;
  }
  function formatPasuk(l, page) {
    const words = (page?.pesukim || {})[l.ref];
    const m = /^(.+?) ([א-ת׳״]+):([א-ת׳״]+)/.exec(l.heRef);
    const where = m ? `[${m[1]} ${unq(m[2])}, ${unq(m[3])}]` : `[${l.heRef}]`;
    return words ? `${words} וגו׳ ${where}` : where;
  }
  function marginNotes(page, side) {
    const segs = Object.entries(page.links2 || {}).sort((a, b) => +a[0] - +b[0]);
    const codes = (l) => l.cat === "Halakhah" && /^(Mishneh Torah|Shulchan Arukh|Tur|Sefer Mitzvot Gadol)/.test(l.t);
    if (side === "outer") {
      let n = 0;
      const notes = segs.map(([, ls]) => {
        const seen = new Set(); const c = ls.filter((l) => codes(l) && !seen.has(l.ref) && seen.add(l.ref));
        if (!c.length) return "";
        // Vilna order: Rambam, Smag, Tur and Shulchan Aruch
        const order = (l) => (/^Mishneh/.test(l.t) ? 0 : /Mitzvot/.test(l.t) ? 1 : /^Tur/.test(l.t) ? 2 : 3);
        c.sort((a, b) => order(a) - order(b));
        return `<div class="em"><b>${hebNum(++n)}</b> ${c.map((l) => `<span class="mref" data-src-ref="${esc(l.ref)}">${formatCode(l)}</span>`).join(" ")}</div>`;
      }).join("");
      return `<div class="t">עין משפט<br>נר מצוה</div>${notes}`;
    }
    const mes = segs.map(([, ls]) => {
      const seen = new Set();
      const t = ls.filter((l) => l.cat === "Talmud" && /^[א-ת]/.test(l.heRef) && !seen.has(l.ref) && seen.add(l.ref)).map((l) => `<span class="mref" data-src-ref="${esc(l.ref)}">${formatDaf(l.heRef)}</span>`);
      return t.length ? `<div>${t.join(", ")}</div>` : "";
    }).join("");
    let k = 0;
    const toh = segs.map(([, ls]) => {
      const seen = new Set();
      return ls.filter((l) => l.cat === "Tanakh" && !seen.has(l.ref) && seen.add(l.ref)).map((l) => `<div><b>${hebNum(++k)})</b> <span class="mref" data-src-ref="${esc(l.ref)}">${formatPasuk(l, page)}</span></div>`).join("");
    }).join("");
    return `<div class="t">מסורת הש״ס</div>${mes}${toh ? `<div class="t" style="margin-top:8px">תורה אור</div>${toh}` : ""}`;
  }

  /** Mikraot Gedolot pages: fill pesukim with their meforshim until the page is full. */
  function paginateChumash(verses, toHtml = chumashHtml) {
    const measure = document.createElement("div");
    measure.className = "leaf"; measure.style.cssText = "visibility:hidden;left:-9999px;top:0;position:absolute";
    document.body.appendChild(measure);
    const pages = []; let i = 0; let carry = [];
    while (i < verses.length) {
      let units = [...carry]; carry = [];
      let taken = 0;
      while (i + taken < verses.length) {
        const trial = units.concat(verses[i + taken].units);
        measure.innerHTML = toHtml(trial);
        if (overflows(measure) && taken > 0) break;
        units = trial; taken++;
        if (overflows(measure)) {
          // one pasuk alone is too long: move its last meforshim to the next page
          while (overflows(measure) && units.some((u) => u.type === "com")) {
            const idx = units.map((u) => u.type).lastIndexOf("com");
            carry.unshift(units.splice(idx, 1)[0]);
            measure.innerHTML = toHtml(units);
          }
          break;
        }
      }
      i += taken;
      pages.push(units);
    }
    if (carry.length) pages.push(carry);
    measure.remove();
    return pages;
  }
  const overflows = (leaf) => { const mg = $(".mg", leaf); return mg && mg.scrollHeight > mg.clientHeight + 1; };
  function chumashHtml(units) {
    const pas = units.filter((u) => u.type === "pasuk").map((u) => u.html).join("");
    const onk = units.filter((u) => u.type === "onk").map((u) => u.html).join("");
    const byCom = new Map();
    units.filter((u) => u.type === "com").forEach((u) => { if (!byCom.has(u.com.key)) byCom.set(u.com.key, { c: u.com, html: "" }); byCom.get(u.com.key).html += u.html; });
    const rashi = [...byCom.values()].find((x) => x.c.place === "rashi");
    const others = [...byCom.values()].filter((x) => x !== rashi);
    const vs = units.map((u) => u.v);
    const lo = Math.min(...vs), hi = Math.max(...vs);
    return `
      <div class="running-head"><span class="r">${hebNum(lo + 1)}</span><span class="c">${esc(units[0]?.head || "")}</span><span class="l">${hebNum(hi + 1)}</span></div>
      <div class="mg">
        ${pas || onk ? `<div class="mg-top"><div class="pasuk-text">${pas}</div><div>${onk ? `<div class="onk-title">${units.find((u) => u.type === "onk")?.stream[0].src === "Onkelos" ? "אונקלוס" : "תרגום"}</div><div class="onk">${onk}</div>` : ""}</div></div>` : `<div class="blk-title" style="border:0">המשך</div>`}
        ${rashi ? `<hr class="mg-rule"><div class="mg-rashi"><div class="mg-blk"><div class="blk-title">רש״י</div><div class="rashi-txt">${rashi.html}</div></div></div>` : ""}
        ${others.length ? `<hr class="mg-rule"><div class="mg-others">${others.map((o) => `<div class="mg-blk"><div class="blk-title">${o.c.he}</div><div class="rashi-txt">${o.html}</div></div>`).join("")}</div>` : ""}
      </div>
      <div class="folio">מקראות גדולות</div>`;
  }

  // =====================================================================
  // Reader state
  // =====================================================================
  const state = {
    view: "home",
    book: null, // { kind, pages:[...], page }
    stream: "gemara", idx: 0, // current phrase stream + position
    translate: store.get("translate", true),
    pen: false, tool: "pen", color: "#1a1a1a", fingerDraw: store.get("fingerDraw", false), showInk: true,
    explain: false, settings: false, layout: store.get("layout", "readable"), zoom: 1, tagMode: "all", unit: store.get("unit", "line"), glFold: store.get("glFold", false), wi: 0, mode: store.get("mode", store.get("translate", true) === false ? "he" : "both"), pendingTag: null, connScope: null, level: store.get("level", 1), autoTags: store.get("autoTags2", false), tLang: "en", tSize: 1,
  };

  // =====================================================================
  // Loading any text from Sefaria (live), with the built-in texts as the offline fallback
  // =====================================================================
  const SEF = "https://www.sefaria.org";
  const memo = new Map();
  async function sget(path) {
    if (!memo.has(path)) memo.set(path, fetch(SEF + path).then((r) => { if (!r.ok) throw new Error("Sefaria " + r.status); return r.json(); }));
    try { return await memo.get(path); } catch (e) { memo.delete(path); throw e; }
  }
  const opt = (p) => p.catch(() => null);
  const flat = (x) => (Array.isArray(x) ? x.flatMap((y) => (Array.isArray(y) ? flat(y) : [y])) : x ? [x] : []);
  async function stext(ref, heVersion, enVersion) {
    // enVersion "best": every English edition, and the one that covers most of this passage (a tie keeps Sefaria's priority order)
    const best = enVersion === "best";
    const q = "version=hebrew" + (heVersion ? "|" + encodeURIComponent(heVersion) : "") + "&version=english" + (best ? "|all" : enVersion ? "|" + encodeURIComponent(enVersion) : "");
    const d = await sget(`/api/v3/texts/${encodeURIComponent(ref)}?${q}`);
    if (d.error) throw new Error(d.error);
    const filled = (v) => flat(v.text).filter((x) => x && String(x).trim()).length;
    const H = d.versions.find((v) => v.language === "he");
    const E = best ? d.versions.filter((v) => v.language === "en").reduce((m, v) => (!m || filled(v) > filled(m) ? v : m), null) : d.versions.find((v) => v.language === "en");
    return {
      ref: d.ref, heRef: d.heRef, sectionRef: d.sectionRef, he: H?.text ?? [], en: E?.text ?? [],
      heLic: H ? `${H.versionTitle} · ${H.license || "license not stated"}` : "", enLic: E ? `${E.versionTitle} · ${E.license || "license not stated"}` : "",
      next: d.next, prev: d.prev, sections: d.sections || [], book: d.book, heBook: d.heIndexTitle || d.heTitle,
      indexTitle: d.indexTitle, categories: d.categories || [], alts: d.alts || [],
    };
  }
  // literal translations made by tools/translate.py, when this page is served next to them
  async function ourTranslation(ref) {
    const slug = ref.replace(/[^\w]+/g, "_").replace(/^_|_$/g, "");
    for (const base of ["../../translations/", "translations/", "../translations/"]) {
      try { const r = await fetch(base + slug + ".json"); if (r.ok) return (await r.json()).lines; } catch { /* not served here */ }
    }
    return null;
  }
  const ORD = ["", "ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שביעי", "שמיני", "תשיעי", "עשירי"];
  function linksBySeg(links) {
    const out = {};
    (links || []).forEach((l) => {
      const m = /:(\d+)/.exec(l.anchorRef); if (!m) return;
      const cd = Array.isArray(l.compDate) ? l.compDate[0] : l.compDate;
      (out[+m[1] - 1] ||= []).push({ t: l.collectiveTitle?.en || l.index_title, he: l.collectiveTitle?.he || "", cat: l.category, ref: l.sourceRef, heRef: l.sourceHeRef, y: cd ?? null });
    });
    return out;
  }

  // which perek a daf falls in (the index's chapter ranges), for the running head
  async function perekOf(book, daf) {
    try {
      const idx = await sget(`/api/index/${encodeURIComponent(book)}`);
      const toI = (d) => (parseInt(d, 10) - 1) * 2 + (/b/.test(d) ? 1 : 0), at = toI(daf);
      const nodes = idx.alts?.Chapters?.nodes || [];
      const i = nodes.findIndex((n) => {
        const m = /(\d+[ab])(?::\d+)?(?:-(\d+[ab]))?/.exec(n.wholeRef || "");
        return m && at >= toI(m[1]) && at <= toI(m[2] || m[1]);
      });
      if (i < 0) return null;
      // perakim that end on this daf: "הדרן עלך" goes after their last line (0-based segment)
      const ends = nodes.map((n, k) => { const m = /-(\d+[ab]):(\d+)\s*$/.exec(n.wholeRef || "") || /^[^\d]*(\d+[ab]):\d+-(\d+)$/.exec(n.wholeRef || "");
        return m && m[1] === daf ? { seg: +m[2] - 1, name: (n.heTitle || "").replace(/^פרק\s+/, ""), last: k === nodes.length - 1 } : null; }).filter(Boolean);
      return { name: (nodes[i].heTitle || "").replace(/^פרק\s+/, ""), ord: `פרק ${ORD[i + 1] || hebNum(i + 1)}`, ends };
    } catch { return null; }
  }

  async function loadDaf(book, daf) {
    const ref = `${book} ${daf}`;
    try {
      const [g, v, r, t, links, pg, pr, pt] = await Promise.all([
        stext(ref), opt(stext(ref, "William Davidson Edition - Vocalized Aramaic")),
        opt(stext("Rashi on " + ref, null, "best")), opt(stext("Tosafot on " + ref, null, "best")), opt(sget(`/api/links/${encodeURIComponent(ref)}?with_text=0`)),
        ourTranslation(ref), ourTranslation("Rashi on " + ref), ourTranslation("Tosafot on " + ref),
      ]);
      const pk = await perekOf(g.book || book, daf);
      return {
        book: g.book || book, daf, heBook: g.heBook, perek: pk, perekHe: pk ? `${pk.name} ${pk.ord}` : "",
        gem: { he: g.he, en: g.en, heLic: g.heLic, enLic: g.enLic }, voc: v?.he?.length ? v.he : g.he,
        rashi: r && { he: r.he, en: r.en }, tosafot: t && { he: t.he, en: t.en }, links2: linksBySeg(links),
        pipeline: { gemara: pg, rashi: pr, tosafot: pt }, next: g.next, prev: g.prev,
      };
    } catch (e) {
      if (book === "Berakhot" && DATA["gemara_" + daf]) return embeddedDaf(daf);
      throw e;
    }
  }
  function embeddedDaf(daf) {
    const v = (k, l) => ver(k, l)?.text || [];
    return {
      book: "Berakhot", daf, heBook: "ברכות", perek: { name: "מאימתי", ord: "פרק ראשון" }, perekHe: "מאימתי פרק ראשון",
      gem: { he: v("gemara_" + daf, "he"), en: v("gemara_" + daf, "en") }, voc: DATA["gemara_" + daf].voc,
      rashi: { he: v("rashi_" + daf, "he"), en: v("rashi_" + daf, "en") }, tosafot: { he: v("tosafot_" + daf, "he"), en: v("tosafot_" + daf, "en") },
      links2: (DATA.links2 || {})[daf] || {}, conntext: DATA.conntext, pesukim: DATA.pesukim, literal: (DATA.literal || {})[daf] || {},
      next: daf === "2a" ? "Berakhot 2b" : null, prev: daf === "2b" ? "Berakhot 2a" : null,
    };
  }

  // more meforshim for the Commentaries panel (not printed on the page); fetched when the panel opens
  const on = (n) => (b) => `${n} on ${b}`, comma = (n) => (b) => `${n}, ${b}`;
  const MORE_MEFORSHIM = {
    torah: [["Rashbam", "רשב״ם", on("Rashbam")], ["Chizkuni", "חזקוני", comma("Chizkuni")], ["Bekhor Shor", "בכור שור", comma("Bekhor Shor")], ["Radak", "רד״ק", on("Radak")],
      ["Abarbanel", "אברבנאל", (b) => `Abarbanel on Torah, ${b}`], ["Kli Yakar", "כלי יקר", on("Kli Yakar")], ["Or HaChaim", "אור החיים", on("Or HaChaim")],
      ["Netziv · Haamek Davar", "העמק דבר", on("Haamek Davar")], ["Malbim", "מלבי״ם", on("Malbim")], ["Siftei Chakhamim", "שפתי חכמים", comma("Siftei Chakhamim")]],
    nach: [["Abarbanel", "אברבנאל", on("Abarbanel")], ["Ralbag", "רלב״ג", on("Ralbag")], ["Metzudat Tzion", "מצודת ציון", on("Metzudat Tzion")]],
  };
  const TORAH_BOOKS = ["Genesis", "Exodus", "Leviticus", "Numbers", "Deuteronomy"];
  async function moreMeforshim(sheet, page, v) {
    const box = $(".more-mef", sheet); if (!box) return;
    const m = /^(.+?) (\d+):/.exec(page.sub || ""); if (!m) { box.remove(); return; }
    const [, book, ch] = m, set = TORAH_BOOKS.includes(book) ? MORE_MEFORSHIM.torah : MORE_MEFORSHIM.nach;
    const res = await Promise.all(set.map(([, , t]) => opt(stext(`${t(book)} ${ch}`, null, "best"))));
    const vs = v != null ? [v] : [...new Set((page.streams.pasuk || []).map((x) => x.seg))];
    const groups = set.map(([en, he, t], k) => {
      const g = res[k]; if (!g) return "";
      const items = vs.flatMap((vv) => { const c = g.he?.[vv]; const arr = (Array.isArray(c) ? c : [c]).filter(Boolean); return arr.length ? [[vv, stripTags(arr.join(" "))]] : []; });
      if (!items.length) return "";
      return `<div class="cgroup"><div class="cg-h"><strong>${esc(en)}</strong><span class="he">${he}</span><span class="n">${items.length}</span></div>${items.map(([vv, txt]) => `<button class="item" data-src-ref="${esc(`${t(book)} ${ch}:${vv + 1}`)}"><span class="he">${esc(txt.split(" ").slice(0, 14).join(" "))}…</span><span>${v == null ? `${ch}:${vv + 1}` : ""}</span></button>`).join("")}</div>`;
    }).join("");
    box.innerHTML = groups ? `<div class="sub more-h">More meforshim</div>${groups}` : "";
    sheet.querySelector(".conn-q")?.dispatchEvent(new Event("input"));
  }

  const MEFORSHIM = {
    torah: [["Rashi", "רש״י", "rashi"], ["Ramban", "רמב״ן"], ["Ibn Ezra", "אבן עזרא"], ["Sforno", "ספורנו"]],
    nach: [["Rashi", "רש״י", "rashi"], ["Radak", "רד״ק"], ["Metzudat David", "מצודת דוד"], ["Malbim", "מלבי״ם"]],
  };
  async function loadChapter(book, chapter, isTorah) {
    const ref = `${book} ${chapter}`;
    try {
      const g = await stext(ref);
      const set = isTorah ? MEFORSHIM.torah : MEFORSHIM.nach;
      const [targ, ...coms] = await Promise.all([
        opt(stext(isTorah ? `Onkelos ${ref}` : `Targum Jonathan on ${ref}`)),
        ...set.map(([n]) => opt(stext(`${n} on ${ref}`, null, "best"))),
      ]);
      const ours = (await Promise.all([ref, isTorah ? `Onkelos ${ref}` : `Targum Jonathan on ${ref}`, ...set.map(([n]) => `${n} on ${ref}`)].map(ourTranslation))).filter(Boolean);
      return {
        ours, book: g.book || book, heBook: g.heBook, chapter, he: g.he, en: g.en, lic: [g.heLic, g.enLic].filter(Boolean).join(" · "),
        targum: targ && { he: targ.he, en: targ.en, name: isTorah ? "Onkelos" : "Targum Yonasan" },
        coms: coms.map((c, i) => c && { key: set[i][0].toLowerCase().replace(/\W/g, ""), name: set[i][0], he: set[i][1], place: set[i][2] || "other", heT: c.he, enT: c.en }).filter(Boolean),
        next: g.next, prev: g.prev,
      };
    } catch (e) {
      if (book === "Genesis" && +chapter === 28) return embeddedChapter();
      throw e;
    }
  }
  function embeddedChapter() {
    const v = (k, l) => ver(k, l)?.text || [];
    return {
      book: "Genesis", heBook: "בראשית", chapter: 28, he: v("gen28", "he"), en: v("gen28", "en"), parashaHe: "פרשת ויצא",
      targum: { he: v("onkelos28", "he"), en: v("onkelos28", "en"), name: "Onkelos" },
      coms: [["rashi28", "Rashi", "רש״י", "rashi"], ["ramban28", "Ramban", "רמב״ן"], ["ibnezra28", "Ibn Ezra", "אבן עזרא"], ["sforno28", "Sforno", "ספורנו"]]
        .map(([k, name, he, place]) => ({ key: k, name, he, place: place || "other", heT: v(k, "he"), enT: v(k, "en") })),
      next: null, prev: null,
    };
  }

  // The Mishnah reads best in Kulp's Mishnah Yomit: close to the Hebrew, his additions in [brackets].
  // The words outside brackets are the literal layer (bold); bracketed additions show as explanation.
  const KULP = "Mishnah Yomit by Dr. Joshua Kulp";
  const kulpHtml = (t) => ("<b>" + String(t).replace(/\[([^\]]*)\]/g, "</b>$1<b>") + "</b>").replace(/<b>\s*<\/b>/g, " ");
  async function loadSection(ref) {
    const g = await stext(ref);
    let he = flat(g.he), en = flat(g.en);
    if (g.categories[0] === "Mishnah" && /^Mishnah /.test(g.book || "")) {
      const k = await opt(stext(ref, null, KULP));
      const ke = k && flat(k.en);
      if (ke?.length === he.length && ke.some(Boolean)) { en = ke.map(kulpHtml); g.enLic = k.enLic; g.kulp = true; }
    }
    const ours = [await ourTranslation(g.ref)].filter(Boolean);
    return { ours, kulp: !!g.kulp, ref: g.ref, he, en, head: g.heRef, label: g.indexTitle || g.book, lic: [g.heLic, g.enLic].filter(Boolean).join(" · "), next: g.next, prev: g.prev, categories: g.categories };
  }

  // ---------- turning loaded text into pages ----------
  function dafPages(D) {
    const pg = buildDafPage(D); autoTag(pg);
    return { pages: [pg], next: D.next, prev: D.prev };
  }
  function chapterPages(D) {
    const unitsPages = paginateChumash(buildChumashPages(D));
    const pages = unitsPages.map((units, i) => {
      const streams = { pasuk: [], onkelos: [], rashi: [], other: [] };
      units.forEach((u) => {
        if (u.type === "pasuk") streams.pasuk.push(...u.stream);
        else if (u.type === "onk") streams.onkelos.push(...u.stream);
        else if (u.com.place === "rashi") streams.rashi.push(...u.stream);
        else streams.other.push(...u.stream);
      });
      const vs = units.map((u) => u.v);
      return { id: `${D.book}-${D.chapter}-p${i}`.toLowerCase(), kind: "chumash", units, streams, title: `${D.heBook} ${hebNum(D.chapter)}`, sub: `${D.book} ${D.chapter}:${Math.min(...vs) + 1}–${Math.max(...vs) + 1}`, short: `${D.chapter}:${Math.min(...vs) + 1}`, license: D.lic };
    });
    applyOurs(pages, D.ours);
    return { pages, next: D.next, prev: D.prev };
  }
  // Our own literal lines (translations/*.json) win over Sefaria's English: each phrase on the
  // page is found word-for-word in our files and takes the English of the lines it covers.
  function applyOurs(pages, docs) {
    if (!docs?.length) return;
    const norm = (t) => String(t || "").replace(NIKUD, "").replace(/[^\u05D0-\u05EA\s]/g, " ").split(/\s+/).filter(Boolean);
    const W = [], O = [], lits = [], at = new Map();
    docs.flat().forEach((ln) => {
      const k = lits.push(ln.literal) - 1;
      norm(ln.he).forEach((w) => { (at.get(w) || at.set(w, []).get(w)).push(W.length); W.push(w); O.push(k); });
    });
    pages.forEach((pg) => Object.values(pg.streams).flat().forEach((p) => {
      const P = norm(p.he); if (!P.length) return;
      const start = (at.get(P[0]) || []).find((i) => P.every((w, j) => W[i + j] === w));
      if (start == null) return;
      const ks = [...new Set(O.slice(start, start + P.length))];
      const t = ks.map((k) => lits[k]).join(" ");
      if (t) { p.literal = t; p.html = esc(t); p.ws = null; p.ours = true; }
    }));
  }
  function sectionPages(D) {
    const unitsPages = paginateChumash(buildSeferUnits(D), seferHtml);
    const pages = unitsPages.map((units, i) => ({
      id: `${D.ref}-p${i}`.toLowerCase().replace(/\W+/g, "-"), kind: "sefer", units, streams: { main: units.flatMap((u) => u.stream) },
      title: D.head, sub: D.ref, short: `${i + 1}`, license: D.lic,
    }));
    applyOurs(pages, D.ours);
    return { pages, next: D.next, prev: D.prev };
  }
  function linkCatchwords(pages) {
    pages.forEach((pg, i) => {
      const nx = pages[i + 1]; if (!nx || pg.catchword) return;
      const first = (nx.streams.gemara || nx.streams.pasuk || nx.streams.main || nx.streams.rashi || [])[0];
      if (first) pg.catchword = first.he.replace(NIKUD, "").split(" ")[0];
    });
  }

  /** Where a reference opens: a Vilna daf, a Mikraos Gedolos perek, or a sefer page. */
  async function routeOf(ref) {
    const m = /^(Berakhot)[ .](2[ab])$/i.exec(ref.trim());
    try {
      const g = await stext(ref);
      const [top, sub] = g.categories;
      if (top === "Talmud" && sub === "Bavli" && g.sections[0]) return { kind: "daf", book: g.book, sec: String(g.sections[0]) };
      if (top === "Tanakh" && g.sections[0]) return { kind: "chumash", book: g.book, sec: +g.sections[0], verse: +(g.sections[1] || 1), torah: g.categories.includes("Torah") };
      return { kind: "sefer", ref: g.sectionRef || g.ref };
    } catch (e) {
      if (m) return { kind: "daf", book: "Berakhot", sec: m[2].toLowerCase() };
      if (/^(Genesis|Bereshit)[ .]28/i.test(ref)) return { kind: "chumash", book: "Genesis", sec: 28, verse: +(/28[.:](\d+)/.exec(ref)?.[1] || 1), torah: true };
      throw e;
    }
  }
  // the learned word-association table: fetched once; the site works (with plainer line matching) if it can't be loaded
  const lexReady = (async () => { try { const r = await fetch("data/lexalign.json"); if (r.ok) setLex(await r.json()); } catch { /* optional */ } })();
  const lexWait = () => Promise.race([lexReady, new Promise((ok) => setTimeout(ok, 2500))]);
  let builtNoLex = false;
  // if the table arrives after the page was built without it, rebuild the page's lines (same place) with it
  lexReady.then(() => { if (builtNoLex && LEX && state.view === "reader") { builtNoLex = false; state.view = "relex"; applyHash(); } });
  async function loadRoute(r) {
    await lexWait();
    builtNoLex = !LEX;
    if (r.kind === "daf") return dafPages(await loadDaf(r.book, r.sec));
    if (r.kind === "chumash") return chapterPages(await loadChapter(r.book, r.sec, r.torah));
    return sectionPages(await loadSection(r.ref));
  }

  async function openRef(ref) {
    toast("Opening " + ref + "…", 1400);
    let r, chunk;
    try { r = await routeOf(ref); chunk = await loadRoute(r); }
    catch { toast("Couldn't load that text. The full library needs the internet version of the app; here, try Berakhot 2a or Bereshit 28."); return; }
    const label = r.kind === "daf" ? `Talmud Bavli · ${r.book}` : r.kind === "chumash" ? `Tanach · ${r.book}` : chunk.pages[0]?.sub || ref;
    state.book = { kind: r.kind, route: r, pages: chunk.pages, page: 0, next: chunk.next, prev: chunk.prev, label };
    if (r.kind === "chumash") {
      const at = chunk.pages.findIndex((pg) => pg.units.some((u) => u.v === r.verse - 1));
      if (at > 0) state.book.page = at;
    }
    linkCatchwords(state.book.pages);
    const pg = state.book.pages[state.book.page];
    const recent = store.get("recent", []).filter((x) => x.ref !== ref);
    store.set("recent", [{ ref, title: pg.title, sub: pg.sub }, ...recent].slice(0, 8));
    state.stream = Object.keys(pg.streams).find((k) => pg.streams[k].length) || "main";
    document.querySelectorAll("[data-toast]").forEach(n=>n.remove());
    state.idx = 0; state.explain = false; state.view = "reader";
    render();
    prefetch(1);
  }

  /** Load the section after (or before) the ones open now, and add its pages to the book. */
  async function extend(dir) {
    const b = state.book; const ref = dir > 0 ? b.next : b.prev;
    if (!ref || b.loading) return false;
    b.loading = true;
    try {
      const r = await routeOf(ref);
      const chunk = await loadRoute(r);
      if (dir > 0) { b.pages.push(...chunk.pages); b.next = chunk.next; }
      else { b.pages.unshift(...chunk.pages); b.page += chunk.pages.length; b.prev = chunk.prev; }
      linkCatchwords(b.pages);
      return true;
    } catch { return false; } finally { b.loading = false; }
  }
  // quietly fetch the next section so the page turn (and the catchword) is ready
  async function prefetch(dir) {
    const b = state.book;
    if (b && dir > 0 && b.page >= b.pages.length - 1 && b.next && await extend(1) && state.view === "reader") {
      const leaf = document.querySelector(".leaf:not(.turning) .leaf-inner");
      const pg = b.pages[b.page];

    }
  }

  // ---------- views ----------
  // Apple SF Symbols from brendanballon/sfsymbols-svg. Private Apple-platform mockup only. Not cleared for web deployment.
  const ICON = {
    "globe": "<svg viewBox=\"0 0 65.892578125 80.888671875\" preserveAspectRatio=\"xMidYMid meet\" aria-hidden=\"true\" focusable=\"false\" width='65.892578125px' height='80.888671875px' xmlns='http://www.w3.org/2000/svg' version='1.1'>\n<g fill-rule='nonzero' transform='scale(1,-1) translate(0,-80.888671875)'>\n<path fill=\"currentColor\" stroke=\"none\" fill-opacity='1.0' stroke-width='1.0' d='\n    M 32.935546875,13.70703125\n    Q 30.142578125,13.70703125 27.6396484375,15.6728515625\n    Q 25.13671875,17.638671875 23.224609375,21.2265625\n    Q 21.3125,24.814453125 20.216796875,29.6806640625\n    Q 19.12109375,34.546875 19.12109375,40.369140625\n    Q 19.12109375,46.212890625 20.216796875,51.1005859375\n    Q 21.3125,55.98828125 23.224609375,59.576171875\n    Q 25.13671875,63.1640625 27.62890625,65.140625\n    Q 30.12109375,67.1171875 32.935546875,67.1171875\n    Q 35.75,67.1171875 38.2529296875,65.140625\n    Q 40.755859375,63.1640625 42.66796875,59.576171875\n    Q 44.580078125,55.98828125 45.6650390625,51.1005859375\n    Q 46.75,46.212890625 46.75,40.369140625\n    Q 46.75,34.546875 45.6650390625,29.6806640625\n    Q 44.580078125,24.814453125 42.6572265625,21.2265625\n    Q 40.734375,17.638671875 38.2421875,15.6728515625\n    Q 35.75,13.70703125 32.935546875,13.70703125\n    Z\n    M 32.935546875,64.216796875\n    Q 30.8515625,64.216796875 28.939453125,62.3369140625\n    Q 27.02734375,60.45703125 25.544921875,57.1591796875\n    Q 24.0625,53.861328125 23.203125,49.5537109375\n    Q 22.34375,45.24609375 22.34375,40.369140625\n    Q 22.34375,35.62109375 23.203125,31.345703125\n    Q 24.0625,27.0703125 25.544921875,23.7509765625\n    Q 27.02734375,20.431640625 28.939453125,18.51953125\n    Q 30.8515625,16.607421875 32.935546875,16.607421875\n    Q 35.041015625,16.607421875 36.9423828125,18.51953125\n    Q 38.84375,20.431640625 40.3369140625,23.7509765625\n    Q 41.830078125,27.0703125 42.6787109375,31.345703125\n    Q 43.52734375,35.62109375 43.52734375,40.369140625\n    Q 43.52734375,45.24609375 42.6787109375,49.5537109375\n    Q 41.830078125,53.861328125 40.3369140625,57.1591796875\n    Q 38.84375,60.45703125 36.9423828125,62.3369140625\n    Q 35.041015625,64.216796875 32.935546875,64.216796875\n    Z\n    M 31.3671875,66.708984375\n    L 34.525390625,66.708984375\n    L 34.525390625,14.265625\n    L 31.3671875,14.265625\n    Z\n    M 32.935546875,29.60546875\n    Q 37.16796875,29.60546875 40.94921875,28.9072265625\n    Q 44.73046875,28.208984375 47.7490234375,26.94140625\n    Q 50.767578125,25.673828125 52.72265625,23.955078125\n    L 50.31640625,21.978515625\n    Q 48.447265625,23.396484375 45.84765625,24.3955078125\n    Q 43.248046875,25.39453125 40.00390625,25.9208984375\n    Q 36.759765625,26.447265625 32.935546875,26.447265625\n    Q 29.111328125,26.447265625 25.8671875,25.9208984375\n    Q 22.623046875,25.39453125 20.0341796875,24.3955078125\n    Q 17.4453125,23.396484375 15.576171875,21.978515625\n    L 13.169921875,23.955078125\n    Q 15.103515625,25.673828125 18.1220703125,26.94140625\n    Q 21.140625,28.208984375 24.9326171875,28.9072265625\n    Q 28.724609375,29.60546875 32.935546875,29.60546875\n    Z\n    M 58.65234375,42.0234375\n    L 58.65234375,38.865234375\n    L 7.240234375,38.865234375\n    L 7.240234375,42.0234375\n    Z\n    M 32.935546875,51.1328125\n    Q 28.724609375,51.1328125 24.9326171875,51.8310546875\n    Q 21.140625,52.529296875 18.1220703125,53.796875\n    Q 15.103515625,55.064453125 13.169921875,56.783203125\n    L 15.576171875,58.759765625\n    Q 17.4453125,57.341796875 20.0341796875,56.3427734375\n    Q 22.623046875,55.34375 25.8671875,54.8173828125\n    Q 29.111328125,54.291015625 32.935546875,54.291015625\n    Q 36.759765625,54.291015625 40.00390625,54.8173828125\n    Q 43.248046875,55.34375 45.84765625,56.3427734375\n    Q 48.447265625,57.341796875 50.31640625,58.759765625\n    L 52.72265625,56.783203125\n    Q 50.767578125,55.064453125 47.7490234375,53.796875\n    Q 44.73046875,52.529296875 40.94921875,51.8310546875\n    Q 37.16796875,51.1328125 32.935546875,51.1328125\n    Z\n    M 32.935546875,12.4609375\n    Q 28.31640625,12.4609375 24.1162109375,13.8681640625\n    Q 19.916015625,15.275390625 16.4248046875,17.853515625\n    Q 12.93359375,20.431640625 10.35546875,23.9228515625\n    Q 7.77734375,27.4140625 6.3701171875,31.6142578125\n    Q 4.962890625,35.814453125 4.962890625,40.43359375\n    Q 4.962890625,45.07421875 6.3701171875,49.263671875\n    Q 7.77734375,53.453125 10.35546875,56.955078125\n    Q 12.93359375,60.45703125 16.4248046875,63.0244140625\n    Q 19.916015625,65.591796875 24.1162109375,67.009765625\n    Q 28.31640625,68.427734375 32.935546875,68.427734375\n    Q 37.576171875,68.427734375 41.765625,67.009765625\n    Q 45.955078125,65.591796875 49.45703125,63.0244140625\n    Q 52.958984375,60.45703125 55.5263671875,56.955078125\n    Q 58.09375,53.453125 59.51171875,49.263671875\n    Q 60.9296875,45.07421875 60.9296875,40.43359375\n    Q 60.9296875,35.814453125 59.51171875,31.6142578125\n    Q 58.09375,27.4140625 55.5263671875,23.9228515625\n    Q 52.958984375,20.431640625 49.45703125,17.853515625\n    Q 45.955078125,15.275390625 41.765625,13.8681640625\n    Q 37.576171875,12.4609375 32.935546875,12.4609375\n    Z\n    M 32.935546875,15.7265625\n    Q 37.0390625,15.7265625 40.7451171875,16.97265625\n    Q 44.451171875,18.21875 47.5341796875,20.4853515625\n    Q 50.6171875,22.751953125 52.89453125,25.845703125\n    Q 55.171875,28.939453125 56.41796875,32.6455078125\n    Q 57.6640625,36.3515625 57.6640625,40.43359375\n    Q 57.6640625,44.537109375 56.41796875,48.2431640625\n    Q 55.171875,51.94921875 52.89453125,55.0322265625\n    Q 50.6171875,58.115234375 47.5341796875,60.392578125\n    Q 44.451171875,62.669921875 40.7451171875,63.916015625\n    Q 37.0390625,65.162109375 32.935546875,65.162109375\n    Q 28.853515625,65.162109375 25.1474609375,63.916015625\n    Q 21.44140625,62.669921875 18.34765625,60.392578125\n    Q 15.25390625,58.115234375 12.9873046875,55.0322265625\n    Q 10.720703125,51.94921875 9.474609375,48.2431640625\n    Q 8.228515625,44.537109375 8.228515625,40.43359375\n    Q 8.228515625,36.3515625 9.474609375,32.6455078125\n    Q 10.720703125,28.939453125 12.9873046875,25.845703125\n    Q 15.25390625,22.751953125 18.34765625,20.4853515625\n    Q 21.44140625,18.21875 25.1474609375,16.97265625\n    Q 28.853515625,15.7265625 32.935546875,15.7265625\n    Z\n' />\n</g>\n</svg>",
    "user": "<svg viewBox=\"0 0 65.892578125 80.888671875\" preserveAspectRatio=\"xMidYMid meet\" aria-hidden=\"true\" focusable=\"false\" width='65.892578125px' height='80.888671875px' xmlns='http://www.w3.org/2000/svg' version='1.1'>\n<g fill-rule='nonzero' transform='scale(1,-1) translate(0,-80.888671875)'>\n<path fill=\"currentColor\" stroke=\"none\" fill-opacity='1.0' stroke-width='1.0' d='\n    M 32.935546875,12.4609375\n    Q 28.31640625,12.4609375 24.1162109375,13.8681640625\n    Q 19.916015625,15.275390625 16.4248046875,17.853515625\n    Q 12.93359375,20.431640625 10.35546875,23.9228515625\n    Q 7.77734375,27.4140625 6.3701171875,31.6142578125\n    Q 4.962890625,35.814453125 4.962890625,40.43359375\n    Q 4.962890625,45.07421875 6.3701171875,49.263671875\n    Q 7.77734375,53.453125 10.35546875,56.955078125\n    Q 12.93359375,60.45703125 16.4248046875,63.0244140625\n    Q 19.916015625,65.591796875 24.1162109375,67.009765625\n    Q 28.31640625,68.427734375 32.935546875,68.427734375\n    Q 37.576171875,68.427734375 41.765625,67.009765625\n    Q 45.955078125,65.591796875 49.45703125,63.0244140625\n    Q 52.958984375,60.45703125 55.5263671875,56.955078125\n    Q 58.09375,53.453125 59.51171875,49.263671875\n    Q 60.9296875,45.07421875 60.9296875,40.43359375\n    Q 60.9296875,35.814453125 59.51171875,31.6142578125\n    Q 58.09375,27.4140625 55.5263671875,23.9228515625\n    Q 52.958984375,20.431640625 49.45703125,17.853515625\n    Q 45.955078125,15.275390625 41.765625,13.8681640625\n    Q 37.576171875,12.4609375 32.935546875,12.4609375\n    Z\n    M 32.935546875,16.45703125\n    Q 36.91015625,16.45703125 40.5087890625,17.6708984375\n    Q 44.107421875,18.884765625 47.1044921875,21.0869140625\n    Q 50.1015625,23.2890625 52.3037109375,26.2861328125\n    Q 54.505859375,29.283203125 55.708984375,32.87109375\n    Q 56.912109375,36.458984375 56.912109375,40.43359375\n    Q 56.912109375,44.408203125 55.708984375,48.0068359375\n    Q 54.505859375,51.60546875 52.3037109375,54.6025390625\n    Q 50.1015625,57.599609375 47.1044921875,59.8017578125\n    Q 44.107421875,62.00390625 40.5087890625,63.20703125\n    Q 36.91015625,64.41015625 32.935546875,64.41015625\n    Q 28.9609375,64.41015625 25.373046875,63.20703125\n    Q 21.78515625,62.00390625 18.7880859375,59.8017578125\n    Q 15.791015625,57.599609375 13.5888671875,54.6025390625\n    Q 11.38671875,51.60546875 10.1728515625,48.0068359375\n    Q 8.958984375,44.408203125 8.958984375,40.43359375\n    Q 8.958984375,36.458984375 10.1728515625,32.87109375\n    Q 11.38671875,29.283203125 13.5888671875,26.2861328125\n    Q 15.791015625,23.2890625 18.7880859375,21.0869140625\n    Q 21.78515625,18.884765625 25.373046875,17.6708984375\n    Q 28.9609375,16.45703125 32.935546875,16.45703125\n    Z\n    M 51.8203125,22.279296875\n    Q 49.28515625,19.787109375 45.998046875,18.0146484375\n    Q 42.7109375,16.2421875 39.294921875,15.296875\n    Q 35.87890625,14.3515625 32.935546875,14.3515625\n    Q 30.03515625,14.3515625 26.5869140625,15.3076171875\n    Q 23.138671875,16.263671875 19.830078125,18.0361328125\n    Q 16.521484375,19.80859375 14.05078125,22.279296875\n    L 14.115234375,22.580078125\n    Q 14.673828125,24.083984375 16.263671875,25.587890625\n    Q 17.853515625,27.091796875 20.3134765625,28.337890625\n    Q 22.7734375,29.583984375 25.9638671875,30.3466796875\n    Q 29.154296875,31.109375 32.935546875,31.109375\n    Q 36.716796875,31.109375 39.9072265625,30.3466796875\n    Q 43.09765625,29.583984375 45.5576171875,28.3271484375\n    Q 48.017578125,27.0703125 49.607421875,25.5556640625\n    Q 51.197265625,24.041015625 51.755859375,22.537109375\n    Z\n    M 32.935546875,35.814453125\n    Q 30.271484375,35.8359375 28.123046875,37.2109375\n    Q 25.974609375,38.5859375 24.7177734375,40.9384765625\n    Q 23.4609375,43.291015625 23.4609375,46.27734375\n    Q 23.439453125,49.0703125 24.70703125,51.390625\n    Q 25.974609375,53.7109375 28.1337890625,55.107421875\n    Q 30.29296875,56.50390625 32.935546875,56.50390625\n    Q 35.578125,56.50390625 37.7265625,55.107421875\n    Q 39.875,53.7109375 41.142578125,51.390625\n    Q 42.41015625,49.0703125 42.41015625,46.27734375\n    Q 42.41015625,43.291015625 41.1533203125,40.927734375\n    Q 39.896484375,38.564453125 37.748046875,37.1787109375\n    Q 35.599609375,35.79296875 32.935546875,35.814453125\n    Z\n' />\n</g>\n</svg>",
    "bookmark": "<svg viewBox=\"0 0 57.1484375 86.23828125\" preserveAspectRatio=\"xMidYMid meet\" aria-hidden=\"true\" focusable=\"false\" width='57.1484375px' height='86.23828125px' xmlns='http://www.w3.org/2000/svg' version='1.1'>\n<g fill-rule='nonzero' transform='scale(1,-1) translate(0,-86.23828125)'>\n<path fill=\"currentColor\" stroke=\"none\" fill-opacity='1.0' stroke-width='1.0' d='\n    M 12.93359375,13.79296875\n    Q 11.6875,13.79296875 10.978515625,14.609375\n    Q 10.26953125,15.42578125 10.26953125,16.865234375\n    L 10.26953125,64.83984375\n    Q 10.26953125,68.62109375 12.1708984375,70.533203125\n    Q 14.072265625,72.4453125 17.810546875,72.4453125\n    L 39.337890625,72.4453125\n    Q 43.076171875,72.4453125 44.9775390625,70.533203125\n    Q 46.87890625,68.62109375 46.87890625,64.83984375\n    L 46.87890625,16.865234375\n    Q 46.87890625,15.42578125 46.169921875,14.609375\n    Q 45.4609375,13.79296875 44.21484375,13.79296875\n    Q 43.3125,13.79296875 42.5390625,14.3837890625\n    Q 41.765625,14.974609375 40.197265625,16.5\n    L 28.810546875,27.865234375\n    Q 28.57421875,28.123046875 28.337890625,27.865234375\n    L 16.951171875,16.5\n    Q 15.3828125,14.974609375 14.5986328125,14.3837890625\n    Q 13.814453125,13.79296875 12.93359375,13.79296875\n    Z\n    M 14.8671875,20.06640625\n    L 27.2421875,32.291015625\n    Q 27.84375,32.87109375 28.57421875,32.87109375\n    Q 29.3046875,32.87109375 29.90625,32.291015625\n    L 42.28125,20.06640625\n    Q 42.603515625,19.765625 42.8720703125,19.8408203125\n    Q 43.140625,19.916015625 43.140625,20.345703125\n    L 43.140625,64.775390625\n    Q 43.140625,66.708984375 42.1416015625,67.7080078125\n    Q 41.142578125,68.70703125 39.166015625,68.70703125\n    L 17.982421875,68.70703125\n    Q 16.02734375,68.70703125 15.017578125,67.7080078125\n    Q 14.0078125,66.708984375 14.0078125,64.775390625\n    L 14.0078125,20.345703125\n    Q 14.0078125,19.916015625 14.287109375,19.8408203125\n    Q 14.56640625,19.765625 14.8671875,20.06640625\n    Z\n' />\n</g>\n</svg>",
    "clock": "<svg viewBox=\"0 0 65.892578125 80.888671875\" preserveAspectRatio=\"xMidYMid meet\" aria-hidden=\"true\" focusable=\"false\" width='65.892578125px' height='80.888671875px' xmlns='http://www.w3.org/2000/svg' version='1.1'>\n<g fill-rule='nonzero' transform='scale(1,-1) translate(0,-80.888671875)'>\n<path fill=\"currentColor\" stroke=\"none\" fill-opacity='1.0' stroke-width='1.0' d='\n    M 18.068359375,37.619140625\n    Q 17.359375,37.619140625 16.88671875,38.1025390625\n    Q 16.4140625,38.5859375 16.4140625,39.294921875\n    Q 16.4140625,39.982421875 16.88671875,40.4658203125\n    Q 17.359375,40.94921875 18.068359375,40.94921875\n    L 31.259765625,40.94921875\n    L 31.259765625,58.458984375\n    Q 31.259765625,59.146484375 31.7431640625,59.6298828125\n    Q 32.2265625,60.11328125 32.9140625,60.11328125\n    Q 33.623046875,60.11328125 34.1064453125,59.6298828125\n    Q 34.58984375,59.146484375 34.58984375,58.458984375\n    L 34.58984375,39.294921875\n    Q 34.58984375,38.5859375 34.1064453125,38.1025390625\n    Q 33.623046875,37.619140625 32.9140625,37.619140625\n    Z\n    M 32.935546875,12.4609375\n    Q 28.31640625,12.4609375 24.1162109375,13.8681640625\n    Q 19.916015625,15.275390625 16.4248046875,17.853515625\n    Q 12.93359375,20.431640625 10.35546875,23.9228515625\n    Q 7.77734375,27.4140625 6.3701171875,31.6142578125\n    Q 4.962890625,35.814453125 4.962890625,40.43359375\n    Q 4.962890625,45.07421875 6.3701171875,49.263671875\n    Q 7.77734375,53.453125 10.35546875,56.955078125\n    Q 12.93359375,60.45703125 16.4248046875,63.0244140625\n    Q 19.916015625,65.591796875 24.1162109375,67.009765625\n    Q 28.31640625,68.427734375 32.935546875,68.427734375\n    Q 37.576171875,68.427734375 41.765625,67.009765625\n    Q 45.955078125,65.591796875 49.45703125,63.0244140625\n    Q 52.958984375,60.45703125 55.5263671875,56.955078125\n    Q 58.09375,53.453125 59.51171875,49.263671875\n    Q 60.9296875,45.07421875 60.9296875,40.43359375\n    Q 60.9296875,35.814453125 59.51171875,31.6142578125\n    Q 58.09375,27.4140625 55.5263671875,23.9228515625\n    Q 52.958984375,20.431640625 49.45703125,17.853515625\n    Q 45.955078125,15.275390625 41.765625,13.8681640625\n    Q 37.576171875,12.4609375 32.935546875,12.4609375\n    Z\n    M 32.935546875,16.45703125\n    Q 36.91015625,16.45703125 40.5087890625,17.6708984375\n    Q 44.107421875,18.884765625 47.1044921875,21.0869140625\n    Q 50.1015625,23.2890625 52.3037109375,26.2861328125\n    Q 54.505859375,29.283203125 55.708984375,32.87109375\n    Q 56.912109375,36.458984375 56.912109375,40.43359375\n    Q 56.912109375,44.408203125 55.708984375,48.0068359375\n    Q 54.505859375,51.60546875 52.3037109375,54.6025390625\n    Q 50.1015625,57.599609375 47.1044921875,59.8017578125\n    Q 44.107421875,62.00390625 40.5087890625,63.20703125\n    Q 36.91015625,64.41015625 32.935546875,64.41015625\n    Q 28.9609375,64.41015625 25.373046875,63.20703125\n    Q 21.78515625,62.00390625 18.7880859375,59.8017578125\n    Q 15.791015625,57.599609375 13.5888671875,54.6025390625\n    Q 11.38671875,51.60546875 10.1728515625,48.0068359375\n    Q 8.958984375,44.408203125 8.958984375,40.43359375\n    Q 8.958984375,36.458984375 10.1728515625,32.87109375\n    Q 11.38671875,29.283203125 13.5888671875,26.2861328125\n    Q 15.791015625,23.2890625 18.7880859375,21.0869140625\n    Q 21.78515625,18.884765625 25.373046875,17.6708984375\n    Q 28.9609375,16.45703125 32.935546875,16.45703125\n    Z\n' />\n</g>\n</svg>",
    "tag": "<svg viewBox=\"0 0 74.20703125 94.896484375\" preserveAspectRatio=\"xMidYMid meet\" aria-hidden=\"true\" focusable=\"false\" width='74.20703125px' height='94.896484375px' xmlns='http://www.w3.org/2000/svg' version='1.1'>\n<g fill-rule='nonzero' transform='scale(1,-1) translate(0,-94.896484375)'>\n<path fill=\"currentColor\" stroke=\"none\" fill-opacity='1.0' stroke-width='1.0' d='\n    M 38.5859375,19.63671875\n    Q 35.70703125,16.7578125 32.7744140625,16.7470703125\n    Q 29.841796875,16.736328125 26.8984375,19.658203125\n    L 9.302734375,37.232421875\n    Q 6.359375,40.1328125 6.380859375,43.0869140625\n    Q 6.40234375,46.041015625 9.28125,48.919921875\n    L 36.501953125,76.0546875\n    Q 37.490234375,77.04296875 38.28515625,77.4833984375\n    Q 39.080078125,77.923828125 40.025390625,78.0419921875\n    Q 40.970703125,78.16015625 42.453125,78.16015625\n    L 52.98046875,78.16015625\n    Q 54.376953125,78.16015625 55.2578125,77.923828125\n    Q 56.138671875,77.6875 56.9013671875,77.107421875\n    Q 57.6640625,76.52734375 58.716796875,75.474609375\n    L 65.140625,69.029296875\n    Q 66.193359375,67.998046875 66.7841796875,67.224609375\n    Q 67.375,66.451171875 67.611328125,65.5810546875\n    Q 67.84765625,64.7109375 67.84765625,63.314453125\n    L 67.84765625,52.765625\n    Q 67.84765625,51.3046875 67.71875,50.3486328125\n    Q 67.58984375,49.392578125 67.1494140625,48.59765625\n    Q 66.708984375,47.802734375 65.720703125,46.8359375\n    Z\n    M 36.029296875,22.47265625\n    L 63.03515625,49.521484375\n    Q 63.5078125,49.994140625 63.765625,50.53125\n    Q 64.0234375,51.068359375 64.0234375,51.8203125\n    L 64.0234375,63.486328125\n    Q 64.0234375,64.75390625 63.03515625,65.763671875\n    L 55.4296875,73.369140625\n    Q 54.44140625,74.357421875 53.173828125,74.357421875\n    L 41.486328125,74.357421875\n    Q 40.734375,74.357421875 40.197265625,74.099609375\n    Q 39.66015625,73.841796875 39.1875,73.369140625\n    L 12.1171875,46.36328125\n    Q 10.52734375,44.7734375 10.5166015625,43.09765625\n    Q 10.505859375,41.421875 12.138671875,39.7890625\n    L 29.43359375,22.494140625\n    Q 32.7421875,19.185546875 36.029296875,22.47265625\n    Z\n    M 49.822265625,56.611328125\n    Q 48.296875,56.611328125 47.287109375,57.6318359375\n    Q 46.27734375,58.65234375 46.27734375,60.134765625\n    Q 46.27734375,61.6171875 47.287109375,62.6376953125\n    Q 48.296875,63.658203125 49.822265625,63.658203125\n    Q 51.326171875,63.658203125 52.3359375,62.6376953125\n    Q 53.345703125,61.6171875 53.345703125,60.134765625\n    Q 53.345703125,58.65234375 52.3359375,57.6318359375\n    Q 51.326171875,56.611328125 49.822265625,56.611328125\n    Z\n' />\n</g>\n</svg>",
    "home": "<svg viewBox=\"0 0 78.955078125 84.240234375\" preserveAspectRatio=\"xMidYMid meet\" aria-hidden=\"true\" focusable=\"false\" width='78.955078125px' height='84.240234375px' xmlns='http://www.w3.org/2000/svg' version='1.1'>\n<g fill-rule='nonzero' transform='scale(1,-1) translate(0,-84.240234375)'>\n<path fill=\"currentColor\" stroke=\"none\" fill-opacity='1.0' stroke-width='1.0' d='\n    M 31.517578125,15.705078125\n    L 31.517578125,33.708984375\n    Q 31.517578125,34.611328125 32.0654296875,35.1484375\n    Q 32.61328125,35.685546875 33.515625,35.685546875\n    L 45.4609375,35.685546875\n    Q 46.36328125,35.685546875 46.900390625,35.1484375\n    Q 47.4375,34.611328125 47.4375,33.708984375\n    L 47.4375,15.705078125\n    Z\n    M 9.109375,42.302734375\n    Q 8.142578125,42.302734375 7.60546875,42.8828125\n    Q 7.068359375,43.462890625 7.068359375,44.171875\n    Q 7.068359375,44.6015625 7.2509765625,45.009765625\n    Q 7.43359375,45.41796875 7.841796875,45.76171875\n    L 36.373046875,69.6953125\n    Q 37.833984375,70.94140625 39.466796875,70.94140625\n    Q 41.12109375,70.94140625 42.58203125,69.6953125\n    L 71.11328125,45.76171875\n    Q 71.521484375,45.41796875 71.7041015625,45.009765625\n    Q 71.88671875,44.6015625 71.88671875,44.171875\n    Q 71.88671875,43.462890625 71.349609375,42.8828125\n    Q 70.8125,42.302734375 69.845703125,42.302734375\n    Q 69.3515625,42.302734375 68.9541015625,42.5283203125\n    Q 68.556640625,42.75390625 68.19140625,43.0546875\n    L 40.51953125,66.279296875\n    Q 40.025390625,66.6875 39.466796875,66.6875\n    Q 38.9296875,66.6875 38.435546875,66.279296875\n    L 10.763671875,43.0546875\n    Q 10.3984375,42.75390625 10.0009765625,42.5283203125\n    Q 9.603515625,42.302734375 9.109375,42.302734375\n    Z\n    M 57.79296875,55.751953125\n    L 57.79296875,62.6484375\n    Q 57.79296875,63.443359375 58.2978515625,63.9267578125\n    Q 58.802734375,64.41015625 59.59765625,64.41015625\n    L 62.326171875,64.41015625\n    Q 63.142578125,64.41015625 63.6259765625,63.9267578125\n    Q 64.109375,63.443359375 64.109375,62.6484375\n    L 64.109375,50.423828125\n    Z\n    M 20.775390625,13.298828125\n    Q 17.939453125,13.298828125 16.392578125,14.8134765625\n    Q 14.845703125,16.328125 14.845703125,19.142578125\n    L 14.845703125,49.779296875\n    L 18.6484375,52.37890625\n    L 18.6484375,20.06640625\n    Q 18.6484375,18.60546875 19.3896484375,17.853515625\n    Q 20.130859375,17.1015625 21.5703125,17.1015625\n    L 57.36328125,17.1015625\n    Q 58.82421875,17.1015625 59.5654296875,17.853515625\n    Q 60.306640625,18.60546875 60.306640625,20.06640625\n    L 60.306640625,52.421875\n    L 64.109375,49.779296875\n    L 64.109375,19.142578125\n    Q 64.109375,16.349609375 62.5625,14.82421875\n    Q 61.015625,13.298828125 58.1796875,13.298828125\n    Z\n' />\n</g>\n</svg>",
    "book": "<svg viewBox=\"0 0 75.044921875 69.974609375\" preserveAspectRatio=\"xMidYMid meet\" aria-hidden=\"true\" focusable=\"false\" width='75.044921875px' height='69.974609375px' xmlns='http://www.w3.org/2000/svg' version='1.1'>\n<g fill-rule='nonzero' transform='scale(1,-1) translate(0,-69.974609375)'>\n<path fill=\"currentColor\" stroke=\"none\" fill-opacity='1.0' stroke-width='1.0' d='\n    M 7.068359375,13.685546875\n    L 7.068359375,51.26171875\n    Q 7.068359375,51.626953125 7.1328125,51.9169921875\n    Q 7.197265625,52.20703125 7.390625,52.572265625\n    Q 8.63671875,54.677734375 11.0107421875,56.41796875\n    Q 13.384765625,58.158203125 16.5751953125,59.2001953125\n    Q 19.765625,60.2421875 23.439453125,60.2421875\n    Q 28.05859375,60.2421875 31.75390625,58.5556640625\n    Q 35.44921875,56.869140625 37.533203125,54.205078125\n    Q 39.6171875,56.869140625 43.3125,58.5556640625\n    Q 47.0078125,60.2421875 51.60546875,60.2421875\n    Q 55.30078125,60.2421875 58.48046875,59.2001953125\n    Q 61.66015625,58.158203125 64.0341796875,56.41796875\n    Q 66.408203125,54.677734375 67.654296875,52.572265625\n    Q 67.869140625,52.20703125 67.9228515625,51.9169921875\n    Q 67.9765625,51.626953125 67.9765625,51.26171875\n    L 67.9765625,13.685546875\n    Q 67.9765625,12.267578125 67.181640625,11.6552734375\n    Q 66.38671875,11.04296875 65.35546875,11.04296875\n    Q 64.732421875,11.04296875 64.173828125,11.3330078125\n    Q 63.615234375,11.623046875 62.94921875,12.052734375\n    Q 60.71484375,13.79296875 57.79296875,14.7705078125\n    Q 54.87109375,15.748046875 51.69140625,15.7265625\n    Q 48.533203125,15.705078125 45.5361328125,14.501953125\n    Q 42.5390625,13.298828125 40.154296875,10.978515625\n    Q 39.423828125,10.26953125 38.80078125,10.0009765625\n    Q 38.177734375,9.732421875 37.533203125,9.732421875\n    Q 36.888671875,9.732421875 36.265625,10.0009765625\n    Q 35.642578125,10.26953125 34.890625,10.978515625\n    Q 32.548828125,13.3203125 29.5302734375,14.5126953125\n    Q 26.51171875,15.705078125 23.353515625,15.7265625\n    Q 20.173828125,15.748046875 17.2626953125,14.7705078125\n    Q 14.3515625,13.79296875 12.095703125,12.052734375\n    Q 11.4296875,11.623046875 10.87109375,11.3330078125\n    Q 10.3125,11.04296875 9.689453125,11.04296875\n    Q 8.658203125,11.04296875 7.86328125,11.6552734375\n    Q 7.068359375,12.267578125 7.068359375,13.685546875\n    Z\n    M 10.87109375,15.8125\n    Q 13.041015625,17.48828125 16.328125,18.5087890625\n    Q 19.615234375,19.529296875 23.439453125,19.529296875\n    Q 25.888671875,19.529296875 28.1552734375,18.94921875\n    Q 30.421875,18.369140625 32.333984375,17.40234375\n    Q 34.24609375,16.435546875 35.62109375,15.296875\n    L 35.62109375,50.552734375\n    Q 34.052734375,53.259765625 30.787109375,54.849609375\n    Q 27.521484375,56.439453125 23.439453125,56.439453125\n    Q 20.818359375,56.439453125 18.369140625,55.73046875\n    Q 15.919921875,55.021484375 13.96484375,53.75390625\n    Q 12.009765625,52.486328125 10.87109375,50.7890625\n    Z\n    M 39.423828125,15.296875\n    Q 40.798828125,16.435546875 42.7109375,17.40234375\n    Q 44.623046875,18.369140625 46.8896484375,18.94921875\n    Q 49.15625,19.529296875 51.60546875,19.529296875\n    Q 55.451171875,19.529296875 58.73828125,18.5087890625\n    Q 62.025390625,17.48828125 64.173828125,15.8125\n    L 64.173828125,50.7890625\n    Q 63.03515625,52.486328125 61.0908203125,53.75390625\n    Q 59.146484375,55.021484375 56.697265625,55.73046875\n    Q 54.248046875,56.439453125 51.60546875,56.439453125\n    Q 47.544921875,56.439453125 44.279296875,54.849609375\n    Q 41.013671875,53.259765625 39.423828125,50.552734375\n    Z\n' />\n</g>\n</svg>",
    "pen": "<svg viewBox=\"0 0 56.84765625 57.083984375\" preserveAspectRatio=\"xMidYMid meet\" aria-hidden=\"true\" focusable=\"false\" width='56.84765625px' height='57.083984375px' xmlns='http://www.w3.org/2000/svg' version='1.1'>\n<g fill-rule='nonzero' transform='scale(1,-1) translate(0,-57.083984375)'>\n<path fill=\"currentColor\" stroke=\"none\" fill-opacity='1.0' stroke-width='1.0' d='\n    M 13.53515625,9.216796875\n    L 7.43359375,6.681640625\n    Q 7.1328125,6.552734375 6.853515625,6.6923828125\n    Q 6.57421875,6.83203125 6.4453125,7.1220703125\n    Q 6.31640625,7.412109375 6.4453125,7.712890625\n    L 9.130859375,13.642578125\n    L 40.111328125,44.580078125\n    L 44.515625,40.154296875\n    Z\n    M 46.814453125,42.388671875\n    L 42.345703125,46.8359375\n    L 44.966796875,49.4140625\n    Q 45.93359375,50.380859375 46.9541015625,50.4560546875\n    Q 47.974609375,50.53125 48.85546875,49.650390625\n    L 49.62890625,48.876953125\n    Q 50.53125,47.99609375 50.4775390625,46.9755859375\n    Q 50.423828125,45.955078125 49.4140625,44.966796875\n    Z\n' />\n</g>\n</svg>",
    "lang": "<svg viewBox=\"0 0 74.658203125 85.529296875\" preserveAspectRatio=\"xMidYMid meet\" aria-hidden=\"true\" focusable=\"false\" width='74.658203125px' height='85.529296875px' xmlns='http://www.w3.org/2000/svg' version='1.1'>\n<g fill-rule='nonzero' transform='scale(1,-1) translate(0,-85.529296875)'>\n<path fill=\"currentColor\" stroke=\"none\" fill-opacity='1.0' stroke-width='1.0' d='\n    M 23.396484375,14.501953125\n    Q 22.150390625,14.501953125 21.4736328125,15.318359375\n    Q 20.796875,16.134765625 20.796875,17.509765625\n    L 20.796875,24.900390625\n    L 19.185546875,24.900390625\n    Q 15.296875,24.900390625 12.58984375,26.318359375\n    Q 9.8828125,27.736328125 8.4755859375,30.443359375\n    Q 7.068359375,33.150390625 7.068359375,36.99609375\n    L 7.068359375,58.91015625\n    Q 7.068359375,62.755859375 8.4755859375,65.462890625\n    Q 9.8828125,68.169921875 12.58984375,69.5986328125\n    Q 15.296875,71.02734375 19.185546875,71.02734375\n    L 55.47265625,71.02734375\n    Q 59.361328125,71.02734375 62.068359375,69.5986328125\n    Q 64.775390625,68.169921875 66.1826171875,65.462890625\n    Q 67.58984375,62.755859375 67.58984375,58.91015625\n    L 67.58984375,36.99609375\n    Q 67.58984375,33.171875 66.1826171875,30.46484375\n    Q 64.775390625,27.7578125 62.068359375,26.3291015625\n    Q 59.361328125,24.900390625 55.47265625,24.900390625\n    L 36.48046875,24.900390625\n    L 26.791015625,16.37109375\n    Q 25.73828125,15.447265625 25.0078125,14.974609375\n    Q 24.27734375,14.501953125 23.396484375,14.501953125\n    Z\n    M 24.341796875,18.8203125\n    L 33.38671875,27.521484375\n    Q 34.095703125,28.251953125 34.740234375,28.4775390625\n    Q 35.384765625,28.703125 36.39453125,28.703125\n    L 55.451171875,28.703125\n    Q 58.201171875,28.703125 60.048828125,29.669921875\n    Q 61.896484375,30.63671875 62.841796875,32.4951171875\n    Q 63.787109375,34.353515625 63.787109375,37.0390625\n    L 63.787109375,58.888671875\n    Q 63.787109375,61.57421875 62.841796875,63.4326171875\n    Q 61.896484375,65.291015625 60.048828125,66.2578125\n    Q 58.201171875,67.224609375 55.451171875,67.224609375\n    L 19.20703125,67.224609375\n    Q 16.435546875,67.224609375 14.587890625,66.2578125\n    Q 12.740234375,65.291015625 11.8056640625,63.4326171875\n    Q 10.87109375,61.57421875 10.87109375,58.888671875\n    L 10.87109375,37.0390625\n    Q 10.87109375,34.353515625 11.8056640625,32.4951171875\n    Q 12.740234375,30.63671875 14.587890625,29.669921875\n    Q 16.435546875,28.703125 19.20703125,28.703125\n    L 22.55859375,28.703125\n    Q 23.525390625,28.703125 23.93359375,28.294921875\n    Q 24.341796875,27.88671875 24.341796875,26.8984375\n    Z\n    M 28.23046875,34.9765625\n    Q 27.4140625,34.9765625 26.9306640625,35.427734375\n    Q 26.447265625,35.87890625 26.447265625,36.630859375\n    Q 26.447265625,37.08203125 26.705078125,37.833984375\n    L 34.67578125,59.2109375\n    Q 35.384765625,61.080078125 37.296875,61.080078125\n    Q 39.2734375,61.080078125 39.9609375,59.2109375\n    L 47.931640625,37.833984375\n    Q 48.189453125,37.08203125 48.189453125,36.609375\n    Q 48.189453125,35.900390625 47.7060546875,35.4384765625\n    Q 47.22265625,34.9765625 46.44921875,34.9765625\n    Q 45.095703125,34.9765625 44.580078125,36.501953125\n    L 42.388671875,42.75390625\n    L 32.248046875,42.75390625\n    L 30.056640625,36.501953125\n    Q 29.77734375,35.6640625 29.326171875,35.3203125\n    Q 28.875,34.9765625 28.23046875,34.9765625\n    Z\n    M 33.236328125,45.654296875\n    L 41.400390625,45.654296875\n    L 37.447265625,56.869140625\n    L 37.189453125,56.869140625\n    Z\n' />\n</g>\n</svg>",
    "link": "<svg viewBox=\"0 0 70.68359375 84.583984375\" preserveAspectRatio=\"xMidYMid meet\" aria-hidden=\"true\" focusable=\"false\" width='70.68359375px' height='84.583984375px' xmlns='http://www.w3.org/2000/svg' version='1.1'>\n<g fill-rule='nonzero' transform='scale(1,-1) translate(0,-84.583984375)'>\n<path fill=\"currentColor\" stroke=\"none\" fill-opacity='1.0' stroke-width='1.0' d='\n    M 34.697265625,53.5390625\n    Q 37.619140625,53.216796875 39.5634765625,52.2822265625\n    Q 41.5078125,51.34765625 42.96875,49.88671875\n    Q 45.439453125,47.416015625 46.6533203125,44.55859375\n    Q 47.8671875,41.701171875 47.8671875,38.7255859375\n    Q 47.8671875,35.75 46.642578125,32.9033203125\n    Q 45.41796875,30.056640625 42.990234375,27.62890625\n    L 33.515625,18.154296875\n    Q 31.109375,15.7265625 28.2626953125,14.501953125\n    Q 25.416015625,13.27734375 22.4404296875,13.27734375\n    Q 19.46484375,13.27734375 16.607421875,14.4912109375\n    Q 13.75,15.705078125 11.279296875,18.17578125\n    Q 8.80859375,20.646484375 7.5947265625,23.50390625\n    Q 6.380859375,26.361328125 6.380859375,29.3369140625\n    Q 6.380859375,32.3125 7.60546875,35.1591796875\n    Q 8.830078125,38.005859375 11.2578125,40.412109375\n    L 19.765625,48.919921875\n    Q 19.529296875,47.716796875 19.658203125,46.4384765625\n    Q 19.787109375,45.16015625 20.259765625,44.064453125\n    L 14.158203125,37.94140625\n    Q 11.6875,35.470703125 10.849609375,32.484375\n    Q 10.01171875,29.498046875 10.828125,26.5009765625\n    Q 11.64453125,23.50390625 14.13671875,21.01171875\n    Q 16.5859375,18.5625 19.5830078125,17.74609375\n    Q 22.580078125,16.9296875 25.5771484375,17.767578125\n    Q 28.57421875,18.60546875 31.044921875,21.076171875\n    L 40.08984375,30.12109375\n    Q 42.560546875,32.5703125 43.3876953125,35.5673828125\n    Q 44.21484375,38.564453125 43.3984375,41.572265625\n    Q 42.58203125,44.580078125 40.111328125,47.029296875\n    Q 38.607421875,48.5546875 36.544921875,49.392578125\n    Q 34.482421875,50.23046875 31.49609375,50.31640625\n    Z\n    M 35.986328125,31.044921875\n    Q 33.064453125,31.3671875 31.1201171875,32.3017578125\n    Q 29.17578125,33.236328125 27.71484375,34.697265625\n    Q 25.244140625,37.16796875 24.0302734375,40.025390625\n    Q 22.81640625,42.8828125 22.81640625,45.8583984375\n    Q 22.81640625,48.833984375 24.041015625,51.6806640625\n    Q 25.265625,54.52734375 27.693359375,56.955078125\n    L 37.16796875,66.4296875\n    Q 39.57421875,68.857421875 42.41015625,70.08203125\n    Q 45.24609375,71.306640625 48.232421875,71.306640625\n    Q 51.21875,71.306640625 54.076171875,70.0927734375\n    Q 56.93359375,68.87890625 59.404296875,66.408203125\n    Q 61.853515625,63.9375 63.078125,61.080078125\n    Q 64.302734375,58.22265625 64.302734375,55.2470703125\n    Q 64.302734375,52.271484375 63.078125,49.4248046875\n    Q 61.853515625,46.578125 59.42578125,44.171875\n    L 50.91796875,35.6640625\n    Q 51.154296875,36.8671875 51.025390625,38.1455078125\n    Q 50.896484375,39.423828125 50.423828125,40.51953125\n    L 56.525390625,46.642578125\n    Q 58.99609375,49.11328125 59.8232421875,52.099609375\n    Q 60.650390625,55.0859375 59.833984375,58.0830078125\n    Q 59.017578125,61.080078125 56.546875,63.572265625\n    Q 54.076171875,66.021484375 51.08984375,66.837890625\n    Q 48.103515625,67.654296875 45.1064453125,66.81640625\n    Q 42.109375,65.978515625 39.638671875,63.5078125\n    L 30.59375,54.462890625\n    Q 28.123046875,52.013671875 27.2958984375,49.0166015625\n    Q 26.46875,46.01953125 27.28515625,43.01171875\n    Q 28.1015625,40.00390625 30.572265625,37.5546875\n    Q 32.076171875,36.029296875 34.1279296875,35.19140625\n    Q 36.1796875,34.353515625 39.166015625,34.267578125\n    Z\n' />\n</g>\n</svg>",
    "eye": "<svg viewBox=\"0 0 86.259765625 63.443359375\" preserveAspectRatio=\"xMidYMid meet\" aria-hidden=\"true\" focusable=\"false\" width='86.259765625px' height='63.443359375px' xmlns='http://www.w3.org/2000/svg' version='1.1'>\n<g fill-rule='nonzero' transform='scale(1,-1) translate(0,-63.443359375)'>\n<path fill=\"currentColor\" stroke=\"none\" fill-opacity='1.0' stroke-width='1.0' d='\n    M 43.140625,8.12109375\n    Q 37.68359375,8.12109375 32.7958984375,9.453125\n    Q 27.908203125,10.78515625 23.7294921875,12.9873046875\n    Q 19.55078125,15.189453125 16.220703125,17.83203125\n    Q 12.890625,20.474609375 10.52734375,23.138671875\n    Q 8.1640625,25.802734375 6.91796875,28.0693359375\n    Q 5.671875,30.3359375 5.671875,31.732421875\n    Q 5.671875,33.12890625 6.9287109375,35.3955078125\n    Q 8.185546875,37.662109375 10.548828125,40.326171875\n    Q 12.912109375,42.990234375 16.2421875,45.6328125\n    Q 19.572265625,48.275390625 23.7509765625,50.466796875\n    Q 27.9296875,52.658203125 32.8173828125,53.990234375\n    Q 37.705078125,55.322265625 43.140625,55.322265625\n    Q 48.640625,55.322265625 53.5390625,53.990234375\n    Q 58.4375,52.658203125 62.6162109375,50.466796875\n    Q 66.794921875,48.275390625 70.1142578125,45.6328125\n    Q 73.43359375,42.990234375 75.775390625,40.326171875\n    Q 78.1171875,37.662109375 79.3525390625,35.3955078125\n    Q 80.587890625,33.12890625 80.587890625,31.732421875\n    Q 80.587890625,30.3359375 79.3525390625,28.0693359375\n    Q 78.1171875,25.802734375 75.7861328125,23.138671875\n    Q 73.455078125,20.474609375 70.1357421875,17.83203125\n    Q 66.81640625,15.189453125 62.6484375,12.9873046875\n    Q 58.48046875,10.78515625 53.5712890625,9.453125\n    Q 48.662109375,8.12109375 43.140625,8.12109375\n    Z\n    M 43.140625,11.923828125\n    Q 47.802734375,11.923828125 52.056640625,13.0947265625\n    Q 56.310546875,14.265625 60.02734375,16.1669921875\n    Q 63.744140625,18.068359375 66.751953125,20.32421875\n    Q 69.759765625,22.580078125 71.9189453125,24.8251953125\n    Q 74.078125,27.0703125 75.23828125,28.896484375\n    Q 76.3984375,30.72265625 76.3984375,31.732421875\n    Q 76.3984375,32.61328125 75.23828125,34.396484375\n    Q 74.078125,36.1796875 71.9189453125,38.4140625\n    Q 69.759765625,40.6484375 66.751953125,42.947265625\n    Q 63.744140625,45.24609375 60.02734375,47.1904296875\n    Q 56.310546875,49.134765625 52.056640625,50.337890625\n    Q 47.802734375,51.541015625 43.140625,51.541015625\n    Q 38.478515625,51.541015625 34.2138671875,50.337890625\n    Q 29.94921875,49.134765625 26.2431640625,47.1904296875\n    Q 22.537109375,45.24609375 19.5185546875,42.947265625\n    Q 16.5,40.6484375 14.3408203125,38.4140625\n    Q 12.181640625,36.1796875 11.021484375,34.396484375\n    Q 9.861328125,32.61328125 9.861328125,31.732421875\n    Q 9.861328125,30.72265625 11.021484375,28.896484375\n    Q 12.181640625,27.0703125 14.3408203125,24.8251953125\n    Q 16.5,22.580078125 19.5185546875,20.32421875\n    Q 22.537109375,18.068359375 26.2431640625,16.1669921875\n    Q 29.94921875,14.265625 34.2138671875,13.0947265625\n    Q 38.478515625,11.923828125 43.140625,11.923828125\n    Z\n    M 43.140625,16.220703125\n    Q 39.91796875,16.220703125 37.103515625,17.4345703125\n    Q 34.2890625,18.6484375 32.1513671875,20.7861328125\n    Q 30.013671875,22.923828125 28.7998046875,25.73828125\n    Q 27.5859375,28.552734375 27.5859375,31.775390625\n    Q 27.5859375,34.998046875 28.7998046875,37.8232421875\n    Q 30.013671875,40.6484375 32.1513671875,42.7861328125\n    Q 34.2890625,44.923828125 37.103515625,46.126953125\n    Q 39.91796875,47.330078125 43.140625,47.330078125\n    Q 46.36328125,47.330078125 49.177734375,46.126953125\n    Q 51.9921875,44.923828125 54.140625,42.7861328125\n    Q 56.2890625,40.6484375 57.4921875,37.8232421875\n    Q 58.6953125,34.998046875 58.6953125,31.775390625\n    Q 58.6953125,28.552734375 57.4921875,25.73828125\n    Q 56.2890625,22.923828125 54.140625,20.7861328125\n    Q 51.9921875,18.6484375 49.177734375,17.4345703125\n    Q 46.36328125,16.220703125 43.140625,16.220703125\n    Z\n    M 43.140625,26.7265625\n    Q 44.537109375,26.7265625 45.67578125,27.4033203125\n    Q 46.814453125,28.080078125 47.501953125,29.21875\n    Q 48.189453125,30.357421875 48.189453125,31.75390625\n    Q 48.189453125,33.150390625 47.501953125,34.2998046875\n    Q 46.814453125,35.44921875 45.67578125,36.1259765625\n    Q 44.537109375,36.802734375 43.140625,36.802734375\n    Q 41.744140625,36.802734375 40.60546875,36.1259765625\n    Q 39.466796875,35.44921875 38.7900390625,34.2998046875\n    Q 38.11328125,33.150390625 38.11328125,31.75390625\n    Q 38.11328125,30.357421875 38.7900390625,29.21875\n    Q 39.466796875,28.080078125 40.60546875,27.4033203125\n    Q 41.744140625,26.7265625 43.140625,26.7265625\n    Z\n' />\n</g>\n</svg>",
    "undo": "<svg viewBox=\"0 0 66.236328125 75.947265625\" preserveAspectRatio=\"xMidYMid meet\" aria-hidden=\"true\" focusable=\"false\" width='66.236328125px' height='75.947265625px' xmlns='http://www.w3.org/2000/svg' version='1.1'>\n<g fill-rule='nonzero' transform='scale(1,-1) translate(0,-75.947265625)'>\n<path fill=\"currentColor\" stroke=\"none\" fill-opacity='1.0' stroke-width='1.0' d='\n    M 59.16796875,29.69140625\n    Q 59.16796875,24.53515625 56.955078125,20.6572265625\n    Q 54.7421875,16.779296875 50.552734375,14.630859375\n    Q 46.36328125,12.482421875 40.43359375,12.482421875\n    L 33.2578125,12.482421875\n    Q 32.291015625,12.482421875 31.7001953125,13.0947265625\n    Q 31.109375,13.70703125 31.109375,14.56640625\n    Q 31.109375,15.42578125 31.689453125,16.0380859375\n    Q 32.26953125,16.650390625 33.236328125,16.650390625\n    L 40.390625,16.650390625\n    Q 45.095703125,16.650390625 48.3505859375,18.369140625\n    Q 51.60546875,20.087890625 53.302734375,23.07421875\n    Q 55,26.060546875 55,29.90625\n    Q 55,33.751953125 53.302734375,36.6845703125\n    Q 51.60546875,39.6171875 48.3505859375,41.2607421875\n    Q 45.095703125,42.904296875 40.390625,42.904296875\n    L 19.744140625,42.904296875\n    L 11.666015625,43.2265625\n    L 12.07421875,44.279296875\n    L 18.755859375,38.37109375\n    L 27.2421875,30.056640625\n    Q 27.521484375,29.77734375 27.6611328125,29.4228515625\n    Q 27.80078125,29.068359375 27.80078125,28.6171875\n    Q 27.80078125,27.71484375 27.2314453125,27.1240234375\n    Q 26.662109375,26.533203125 25.73828125,26.533203125\n    Q 24.857421875,26.533203125 24.212890625,27.19921875\n    L 7.755859375,43.44140625\n    Q 7.412109375,43.763671875 7.240234375,44.1611328125\n    Q 7.068359375,44.55859375 7.068359375,45.009765625\n    Q 7.068359375,45.439453125 7.240234375,45.8369140625\n    Q 7.412109375,46.234375 7.755859375,46.556640625\n    L 24.212890625,62.798828125\n    Q 24.857421875,63.46484375 25.73828125,63.46484375\n    Q 26.662109375,63.46484375 27.2314453125,62.8740234375\n    Q 27.80078125,62.283203125 27.80078125,61.40234375\n    Q 27.80078125,60.9296875 27.6611328125,60.5751953125\n    Q 27.521484375,60.220703125 27.2421875,59.94140625\n    L 18.755859375,51.626953125\n    L 12.07421875,45.71875\n    L 11.666015625,46.771484375\n    L 19.744140625,47.09375\n    L 40.08984375,47.09375\n    Q 44.6015625,47.09375 48.146484375,45.8369140625\n    Q 51.69140625,44.580078125 54.1513671875,42.2705078125\n    Q 56.611328125,39.9609375 57.8896484375,36.759765625\n    Q 59.16796875,33.55859375 59.16796875,29.69140625\n    Z\n' />\n</g>\n</svg>",
    "moon": "<svg viewBox=\"0 0 65.01171875 79.771484375\" preserveAspectRatio=\"xMidYMid meet\" aria-hidden=\"true\" focusable=\"false\" width='65.01171875px' height='79.771484375px' xmlns='http://www.w3.org/2000/svg' version='1.1'>\n<g fill-rule='nonzero' transform='scale(1,-1) translate(0,-79.771484375)'>\n<path fill=\"currentColor\" stroke=\"none\" fill-opacity='1.0' stroke-width='1.0' d='\n    M 48.189453125,29.9921875\n    Q 49.84375,29.9921875 51.51953125,30.185546875\n    Q 53.1953125,30.37890625 54.6669921875,30.7119140625\n    Q 56.138671875,31.044921875 57.19140625,31.474609375\n    Q 57.62109375,31.625 57.8896484375,31.6787109375\n    Q 58.158203125,31.732421875 58.458984375,31.732421875\n    Q 59.0390625,31.732421875 59.5439453125,31.2705078125\n    Q 60.048828125,30.80859375 60.048828125,30.03515625\n    Q 60.048828125,29.841796875 59.9951171875,29.4658203125\n    Q 59.94140625,29.08984375 59.7265625,28.6171875\n    Q 57.921875,24.814453125 55.21484375,21.7744140625\n    Q 52.5078125,18.734375 49.11328125,16.5859375\n    Q 45.71875,14.4375 41.8193359375,13.298828125\n    Q 37.919921875,12.16015625 33.751953125,12.16015625\n    Q 28.982421875,12.16015625 24.6748046875,13.62109375\n    Q 20.3671875,15.08203125 16.7685546875,17.724609375\n    Q 13.169921875,20.3671875 10.5166015625,23.9658203125\n    Q 7.86328125,27.564453125 6.4130859375,31.8828125\n    Q 4.962890625,36.201171875 4.962890625,40.970703125\n    Q 4.962890625,45.353515625 6.2412109375,49.435546875\n    Q 7.51953125,53.517578125 9.83984375,56.998046875\n    Q 12.16015625,60.478515625 15.33984375,63.12109375\n    Q 18.51953125,65.763671875 22.30078125,67.2890625\n    Q 22.81640625,67.482421875 23.181640625,67.546875\n    Q 23.546875,67.611328125 23.697265625,67.611328125\n    Q 24.44921875,67.611328125 24.943359375,67.0634765625\n    Q 25.4375,66.515625 25.4375,65.9140625\n    Q 25.4375,65.548828125 25.3515625,65.2158203125\n    Q 25.265625,64.8828125 25.0078125,64.345703125\n    Q 24.19140625,62.712890625 23.6650390625,60.091796875\n    Q 23.138671875,57.470703125 23.138671875,54.333984375\n    Q 23.138671875,46.814453125 26.16796875,41.357421875\n    Q 29.197265625,35.900390625 34.8154296875,32.9462890625\n    Q 40.43359375,29.9921875 48.189453125,29.9921875\n    Z\n    M 8.6796875,41.12109375\n    Q 8.6796875,36.802734375 9.9150390625,32.978515625\n    Q 11.150390625,29.154296875 13.427734375,26.017578125\n    Q 15.705078125,22.880859375 18.841796875,20.603515625\n    Q 21.978515625,18.326171875 25.7919921875,17.0908203125\n    Q 29.60546875,15.85546875 33.90234375,15.85546875\n    Q 38.45703125,15.85546875 42.58203125,17.2841796875\n    Q 46.70703125,18.712890625 50.037109375,21.3662109375\n    Q 53.3671875,24.01953125 55.515625,27.671875\n    Q 53.796875,27.0703125 51.841796875,26.791015625\n    Q 49.88671875,26.51171875 47.6953125,26.51171875\n    Q 41.099609375,26.51171875 35.8896484375,28.380859375\n    Q 30.6796875,30.25 27.0380859375,33.81640625\n    Q 23.396484375,37.3828125 21.4951171875,42.474609375\n    Q 19.59375,47.56640625 19.59375,54.033203125\n    Q 19.59375,56.4609375 19.9697265625,58.7275390625\n    Q 20.345703125,60.994140625 21.0546875,62.9921875\n    Q 17.2734375,60.7578125 14.501953125,57.341796875\n    Q 11.73046875,53.92578125 10.205078125,49.7685546875\n    Q 8.6796875,45.611328125 8.6796875,41.12109375\n    Z\n' />\n</g>\n</svg>",
    "info": "<svg viewBox=\"0 0 65.892578125 80.888671875\" preserveAspectRatio=\"xMidYMid meet\" aria-hidden=\"true\" focusable=\"false\" width='65.892578125px' height='80.888671875px' xmlns='http://www.w3.org/2000/svg' version='1.1'>\n<g fill-rule='nonzero' transform='scale(1,-1) translate(0,-80.888671875)'>\n<path fill=\"currentColor\" stroke=\"none\" fill-opacity='1.0' stroke-width='1.0' d='\n    M 32.935546875,12.4609375\n    Q 28.31640625,12.4609375 24.1162109375,13.8681640625\n    Q 19.916015625,15.275390625 16.4248046875,17.853515625\n    Q 12.93359375,20.431640625 10.35546875,23.9228515625\n    Q 7.77734375,27.4140625 6.3701171875,31.6142578125\n    Q 4.962890625,35.814453125 4.962890625,40.43359375\n    Q 4.962890625,45.07421875 6.3701171875,49.263671875\n    Q 7.77734375,53.453125 10.35546875,56.955078125\n    Q 12.93359375,60.45703125 16.4248046875,63.0244140625\n    Q 19.916015625,65.591796875 24.1162109375,67.009765625\n    Q 28.31640625,68.427734375 32.935546875,68.427734375\n    Q 37.576171875,68.427734375 41.765625,67.009765625\n    Q 45.955078125,65.591796875 49.45703125,63.0244140625\n    Q 52.958984375,60.45703125 55.5263671875,56.955078125\n    Q 58.09375,53.453125 59.51171875,49.263671875\n    Q 60.9296875,45.07421875 60.9296875,40.43359375\n    Q 60.9296875,35.814453125 59.51171875,31.6142578125\n    Q 58.09375,27.4140625 55.5263671875,23.9228515625\n    Q 52.958984375,20.431640625 49.45703125,17.853515625\n    Q 45.955078125,15.275390625 41.765625,13.8681640625\n    Q 37.576171875,12.4609375 32.935546875,12.4609375\n    Z\n    M 32.935546875,16.45703125\n    Q 36.91015625,16.45703125 40.5087890625,17.6708984375\n    Q 44.107421875,18.884765625 47.1044921875,21.0869140625\n    Q 50.1015625,23.2890625 52.3037109375,26.2861328125\n    Q 54.505859375,29.283203125 55.708984375,32.87109375\n    Q 56.912109375,36.458984375 56.912109375,40.43359375\n    Q 56.912109375,44.408203125 55.708984375,48.0068359375\n    Q 54.505859375,51.60546875 52.3037109375,54.6025390625\n    Q 50.1015625,57.599609375 47.1044921875,59.8017578125\n    Q 44.107421875,62.00390625 40.5087890625,63.20703125\n    Q 36.91015625,64.41015625 32.935546875,64.41015625\n    Q 28.9609375,64.41015625 25.373046875,63.20703125\n    Q 21.78515625,62.00390625 18.7880859375,59.8017578125\n    Q 15.791015625,57.599609375 13.5888671875,54.6025390625\n    Q 11.38671875,51.60546875 10.1728515625,48.0068359375\n    Q 8.958984375,44.408203125 8.958984375,40.43359375\n    Q 8.958984375,36.458984375 10.1728515625,32.87109375\n    Q 11.38671875,29.283203125 13.5888671875,26.2861328125\n    Q 15.791015625,23.2890625 18.7880859375,21.0869140625\n    Q 21.78515625,18.884765625 25.373046875,17.6708984375\n    Q 28.9609375,16.45703125 32.935546875,16.45703125\n    Z\n    M 28.015625,25.05078125\n    Q 27.28515625,25.05078125 26.7802734375,25.5341796875\n    Q 26.275390625,26.017578125 26.275390625,26.748046875\n    Q 26.275390625,27.45703125 26.7802734375,27.9404296875\n    Q 27.28515625,28.423828125 28.015625,28.423828125\n    L 31.796875,28.423828125\n    L 31.796875,42.1953125\n    L 28.423828125,42.1953125\n    Q 27.693359375,42.1953125 27.1884765625,42.6787109375\n    Q 26.68359375,43.162109375 26.68359375,43.892578125\n    Q 26.68359375,44.580078125 27.1884765625,45.07421875\n    Q 27.693359375,45.568359375 28.423828125,45.568359375\n    L 33.708984375,45.568359375\n    Q 34.611328125,45.568359375 35.083984375,44.98828125\n    Q 35.556640625,44.408203125 35.556640625,43.462890625\n    L 35.556640625,28.423828125\n    L 39.359375,28.423828125\n    Q 40.08984375,28.423828125 40.5947265625,27.9404296875\n    Q 41.099609375,27.45703125 41.099609375,26.748046875\n    Q 41.099609375,26.017578125 40.5947265625,25.5341796875\n    Q 40.08984375,25.05078125 39.359375,25.05078125\n    Z\n    M 32.7421875,50.466796875\n    Q 31.388671875,50.466796875 30.443359375,51.412109375\n    Q 29.498046875,52.357421875 29.498046875,53.7109375\n    Q 29.498046875,55.0859375 30.443359375,56.03125\n    Q 31.388671875,56.9765625 32.7421875,56.9765625\n    Q 34.1171875,56.9765625 35.0625,56.03125\n    Q 36.0078125,55.0859375 36.0078125,53.7109375\n    Q 36.0078125,52.357421875 35.0625,51.412109375\n    Q 34.1171875,50.466796875 32.7421875,50.466796875\n    Z\n' />\n</g>\n</svg>",
    "left": "<svg viewBox=\"0 0 33.537109375 62.734375\" preserveAspectRatio=\"xMidYMid meet\" aria-hidden=\"true\" focusable=\"false\" width='33.537109375px' height='62.734375px' xmlns='http://www.w3.org/2000/svg' version='1.1'>\n<g fill-rule='nonzero' transform='scale(1,-1) translate(0,-62.734375)'>\n<path fill=\"currentColor\" stroke=\"none\" fill-opacity='1.0' stroke-width='1.0' d='\n    M 3.544921875,31.3671875\n    Q 3.544921875,31.83984375 3.716796875,32.2265625\n    Q 3.888671875,32.61328125 4.232421875,32.935546875\n    L 26.318359375,54.18359375\n    Q 26.94140625,54.806640625 27.84375,54.806640625\n    Q 28.4453125,54.806640625 28.9287109375,54.52734375\n    Q 29.412109375,54.248046875 29.7021484375,53.7646484375\n    Q 29.9921875,53.28125 29.9921875,52.6796875\n    Q 29.9921875,51.8203125 29.369140625,51.17578125\n    L 8.787109375,31.3671875\n    L 29.369140625,11.580078125\n    Q 29.9921875,10.935546875 29.9921875,10.076171875\n    Q 29.9921875,9.453125 29.7021484375,8.9697265625\n    Q 29.412109375,8.486328125 28.9287109375,8.20703125\n    Q 28.4453125,7.927734375 27.84375,7.927734375\n    Q 26.94140625,7.927734375 26.318359375,8.55078125\n    L 4.232421875,29.798828125\n    Q 3.888671875,30.12109375 3.716796875,30.5185546875\n    Q 3.544921875,30.916015625 3.544921875,31.3671875\n    Z\n' />\n</g>\n</svg>",
    "right": "<svg viewBox=\"0 0 47.673828125 62.734375\" preserveAspectRatio=\"xMidYMid meet\" aria-hidden=\"true\" focusable=\"false\" width='47.673828125px' height='62.734375px' xmlns='http://www.w3.org/2000/svg' version='1.1'>\n<g fill-rule='nonzero' transform='scale(1,-1) translate(0,-62.734375)'>\n<path fill=\"currentColor\" stroke=\"none\" fill-opacity='1.0' stroke-width='1.0' d='\n    M 37.060546875,31.3671875\n    Q 37.060546875,30.916015625 36.888671875,30.5185546875\n    Q 36.716796875,30.12109375 36.373046875,29.798828125\n    L 14.287109375,8.55078125\n    Q 13.6640625,7.927734375 12.76171875,7.927734375\n    Q 12.16015625,7.927734375 11.6767578125,8.20703125\n    Q 11.193359375,8.486328125 10.9033203125,8.9697265625\n    Q 10.61328125,9.453125 10.61328125,10.076171875\n    Q 10.61328125,10.935546875 11.236328125,11.580078125\n    L 31.818359375,31.3671875\n    L 11.236328125,51.17578125\n    Q 10.61328125,51.8203125 10.61328125,52.6796875\n    Q 10.61328125,53.28125 10.9033203125,53.7646484375\n    Q 11.193359375,54.248046875 11.6767578125,54.52734375\n    Q 12.16015625,54.806640625 12.76171875,54.806640625\n    Q 13.6640625,54.806640625 14.287109375,54.18359375\n    L 36.373046875,32.935546875\n    Q 36.716796875,32.61328125 36.888671875,32.2265625\n    Q 37.060546875,31.83984375 37.060546875,31.3671875\n    Z\n' />\n</g>\n</svg>",
    "up": "<svg viewBox=\"0 0 61.05859375 32.828125\" preserveAspectRatio=\"xMidYMid meet\" aria-hidden=\"true\" focusable=\"false\" width='61.05859375px' height='32.828125px' xmlns='http://www.w3.org/2000/svg' version='1.1'>\n<g fill-rule='nonzero' transform='scale(1,-1) translate(0,-32.828125)'>\n<path fill=\"currentColor\" stroke=\"none\" fill-opacity='1.0' stroke-width='1.0' d='\n    M 7.712890625,6.853515625\n    L 28.896484375,28.91796875\n    Q 29.240234375,29.283203125 29.6484375,29.4658203125\n    Q 30.056640625,29.6484375 30.529296875,29.6484375\n    Q 31.001953125,29.6484375 31.4208984375,29.455078125\n    Q 31.83984375,29.26171875 32.162109375,28.91796875\n    L 53.345703125,6.853515625\n    Q 53.646484375,6.552734375 53.818359375,6.166015625\n    Q 53.990234375,5.779296875 53.990234375,5.328125\n    Q 53.990234375,4.7265625 53.7109375,4.2431640625\n    Q 53.431640625,3.759765625 52.9482421875,3.4697265625\n    Q 52.46484375,3.1796875 51.841796875,3.1796875\n    Q 50.896484375,3.1796875 50.31640625,3.802734375\n    L 29.21875,25.759765625\n    L 31.861328125,25.759765625\n    L 10.720703125,3.802734375\n    Q 10.162109375,3.1796875 9.216796875,3.1796875\n    Q 8.59375,3.1796875 8.1103515625,3.4697265625\n    Q 7.626953125,3.759765625 7.34765625,4.2431640625\n    Q 7.068359375,4.7265625 7.068359375,5.328125\n    Q 7.068359375,5.779296875 7.240234375,6.1767578125\n    Q 7.412109375,6.57421875 7.712890625,6.853515625\n    Z\n' />\n</g>\n</svg>",
    "down": "<svg viewBox=\"0 0 61.05859375 28.9609375\" preserveAspectRatio=\"xMidYMid meet\" aria-hidden=\"true\" focusable=\"false\" width='61.05859375px' height='28.9609375px' xmlns='http://www.w3.org/2000/svg' version='1.1'>\n<g fill-rule='nonzero' transform='scale(1,-1) translate(0,-28.9609375)'>\n<path fill=\"currentColor\" stroke=\"none\" fill-opacity='1.0' stroke-width='1.0' d='\n    M 30.529296875,1.24609375\n    Q 30.056640625,1.24609375 29.6484375,1.439453125\n    Q 29.240234375,1.6328125 28.896484375,1.9765625\n    L 7.712890625,24.041015625\n    Q 7.412109375,24.36328125 7.240234375,24.75\n    Q 7.068359375,25.13671875 7.068359375,25.587890625\n    Q 7.068359375,26.189453125 7.34765625,26.6728515625\n    Q 7.626953125,27.15625 8.1103515625,27.435546875\n    Q 8.59375,27.71484375 9.216796875,27.71484375\n    Q 10.09765625,27.71484375 10.720703125,27.11328125\n    L 31.861328125,5.15625\n    L 29.21875,5.15625\n    L 50.31640625,27.11328125\n    Q 50.9609375,27.71484375 51.841796875,27.71484375\n    Q 52.46484375,27.71484375 52.9482421875,27.435546875\n    Q 53.431640625,27.15625 53.7109375,26.6728515625\n    Q 53.990234375,26.189453125 53.990234375,25.587890625\n    Q 53.990234375,25.13671875 53.818359375,24.7607421875\n    Q 53.646484375,24.384765625 53.345703125,24.0625\n    L 32.162109375,1.998046875\n    Q 31.83984375,1.654296875 31.4208984375,1.4501953125\n    Q 31.001953125,1.24609375 30.529296875,1.24609375\n    Z\n' />\n</g>\n</svg>",
    "more": "<svg viewBox=\"0 0 60.091796875 31.044921875\" preserveAspectRatio=\"xMidYMid meet\" aria-hidden=\"true\" focusable=\"false\" width='60.091796875px' height='31.044921875px' xmlns='http://www.w3.org/2000/svg' version='1.1'>\n<g fill-rule='nonzero' transform='scale(1,-1) translate(0,-31.044921875)'>\n<path fill=\"currentColor\" stroke=\"none\" fill-opacity='1.0' stroke-width='1.0' d='\n    M 9.990234375,10.505859375\n    Q 8.59375,10.505859375 7.455078125,11.1826171875\n    Q 6.31640625,11.859375 5.6396484375,12.998046875\n    Q 4.962890625,14.13671875 4.962890625,15.51171875\n    Q 4.962890625,16.908203125 5.6396484375,18.046875\n    Q 6.31640625,19.185546875 7.455078125,19.8623046875\n    Q 8.59375,20.5390625 9.990234375,20.5390625\n    Q 11.365234375,20.5390625 12.5146484375,19.8623046875\n    Q 13.6640625,19.185546875 14.3408203125,18.046875\n    Q 15.017578125,16.908203125 15.017578125,15.51171875\n    Q 15.017578125,14.13671875 14.3408203125,12.998046875\n    Q 13.6640625,11.859375 12.5146484375,11.1826171875\n    Q 11.365234375,10.505859375 9.990234375,10.505859375\n    Z\n    M 30.03515625,10.505859375\n    Q 28.66015625,10.505859375 27.521484375,11.1826171875\n    Q 26.3828125,11.859375 25.7060546875,12.998046875\n    Q 25.029296875,14.13671875 25.029296875,15.51171875\n    Q 25.029296875,16.908203125 25.7060546875,18.046875\n    Q 26.3828125,19.185546875 27.521484375,19.8623046875\n    Q 28.66015625,20.5390625 30.03515625,20.5390625\n    Q 31.431640625,20.5390625 32.5703125,19.8623046875\n    Q 33.708984375,19.185546875 34.3857421875,18.046875\n    Q 35.0625,16.908203125 35.0625,15.51171875\n    Q 35.0625,14.13671875 34.3857421875,12.998046875\n    Q 33.708984375,11.859375 32.5703125,11.1826171875\n    Q 31.431640625,10.505859375 30.03515625,10.505859375\n    Z\n    M 50.1015625,10.505859375\n    Q 48.7265625,10.505859375 47.5771484375,11.1826171875\n    Q 46.427734375,11.859375 45.7509765625,12.998046875\n    Q 45.07421875,14.13671875 45.07421875,15.51171875\n    Q 45.07421875,16.908203125 45.7509765625,18.046875\n    Q 46.427734375,19.185546875 47.5771484375,19.8623046875\n    Q 48.7265625,20.5390625 50.1015625,20.5390625\n    Q 51.498046875,20.5390625 52.63671875,19.8623046875\n    Q 53.775390625,19.185546875 54.4521484375,18.046875\n    Q 55.12890625,16.908203125 55.12890625,15.51171875\n    Q 55.12890625,14.13671875 54.4521484375,12.998046875\n    Q 53.775390625,11.859375 52.63671875,11.1826171875\n    Q 51.498046875,10.505859375 50.1015625,10.505859375\n    Z\n' />\n</g>\n</svg>",
    "external": "<svg viewBox=\"0 0 54.806640625 50.337890625\" preserveAspectRatio=\"xMidYMid meet\" aria-hidden=\"true\" focusable=\"false\" width='54.806640625px' height='50.337890625px' xmlns='http://www.w3.org/2000/svg' version='1.1'>\n<g fill-rule='nonzero' transform='scale(1,-1) translate(0,-50.337890625)'>\n<path fill=\"currentColor\" stroke=\"none\" fill-opacity='1.0' stroke-width='1.0' d='\n    M 47.73828125,15.0390625\n    Q 47.73828125,14.072265625 47.09375,13.4384765625\n    Q 46.44921875,12.8046875 45.58984375,12.8046875\n    Q 44.73046875,12.8046875 44.107421875,13.4599609375\n    Q 43.484375,14.115234375 43.484375,14.953125\n    L 43.484375,27.15625\n    L 43.892578125,39.14453125\n    L 39.380859375,34.16015625\n    L 10.720703125,5.5\n    Q 10.09765625,4.85546875 9.259765625,4.85546875\n    Q 8.658203125,4.85546875 8.1640625,5.1669921875\n    Q 7.669921875,5.478515625 7.369140625,5.9833984375\n    Q 7.068359375,6.48828125 7.068359375,7.046875\n    Q 7.068359375,7.884765625 7.712890625,8.529296875\n    L 36.3515625,37.189453125\n    L 41.3359375,41.658203125\n    L 28.294921875,41.29296875\n    L 17.14453125,41.29296875\n    Q 16.306640625,41.29296875 15.662109375,41.9052734375\n    Q 15.017578125,42.517578125 15.017578125,43.376953125\n    Q 15.017578125,44.21484375 15.6298828125,44.8486328125\n    Q 16.2421875,45.482421875 17.23046875,45.482421875\n    L 45.439453125,45.482421875\n    Q 46.470703125,45.482421875 47.0830078125,44.859375\n    Q 47.6953125,44.236328125 47.6953125,43.2265625\n    Z\n' />\n</g>\n</svg>",
    "close": "<svg viewBox=\"0 0 57.599609375 56.224609375\" preserveAspectRatio=\"xMidYMid meet\" width='57.599609375px' height='56.224609375px' xmlns='http://www.w3.org/2000/svg' version='1.1'>\n<g fill-rule='nonzero' transform='scale(1,-1) translate(0,-56.224609375)'>\n<path fill=\"currentColor\" stroke=\"none\" fill-opacity='1.0' stroke-width='1.0' d='\n    M 7.669921875,6.982421875\n    Q 7.26171875,7.390625 7.1328125,7.927734375\n    Q 7.00390625,8.46484375 7.1435546875,9.0126953125\n    Q 7.283203125,9.560546875 7.669921875,9.947265625\n    L 25.82421875,28.1015625\n    L 7.669921875,46.255859375\n    Q 7.283203125,46.642578125 7.1435546875,47.1796875\n    Q 7.00390625,47.716796875 7.1435546875,48.2646484375\n    Q 7.283203125,48.8125 7.669921875,49.220703125\n    Q 8.078125,49.62890625 8.6259765625,49.7685546875\n    Q 9.173828125,49.908203125 9.7109375,49.7685546875\n    Q 10.248046875,49.62890625 10.65625,49.220703125\n    L 28.7890625,31.06640625\n    L 46.943359375,49.220703125\n    Q 47.3515625,49.62890625 47.888671875,49.7578125\n    Q 48.42578125,49.88671875 48.962890625,49.7578125\n    Q 49.5,49.62890625 49.908203125,49.220703125\n    Q 50.31640625,48.8125 50.4560546875,48.275390625\n    Q 50.595703125,47.73828125 50.4560546875,47.1904296875\n    Q 50.31640625,46.642578125 49.908203125,46.255859375\n    L 31.775390625,28.1015625\n    L 49.908203125,9.947265625\n    Q 50.31640625,9.560546875 50.4453125,9.0234375\n    Q 50.57421875,8.486328125 50.4453125,7.9384765625\n    Q 50.31640625,7.390625 49.908203125,6.982421875\n    Q 49.5,6.57421875 48.962890625,6.4453125\n    Q 48.42578125,6.31640625 47.888671875,6.4453125\n    Q 47.3515625,6.57421875 46.943359375,6.982421875\n    L 28.7890625,25.13671875\n    L 10.65625,6.982421875\n    Q 10.248046875,6.57421875 9.7109375,6.4453125\n    Q 9.173828125,6.31640625 8.63671875,6.4453125\n    Q 8.099609375,6.57421875 7.669921875,6.982421875\n    Z\n' />\n</g>\n</svg>"
};

  function render() {
    const root = $("#app");
    root.innerHTML = "";
    const bar = h(`<header class="bar">
      <button class="brand" data-act="home" title="Home"><span class="mark">א</span><span class="name">Otzar Shalhevet</span><span class="brand-he">אוצר שלהבת</span></button>
      <span class="sp"></span>
      <button class="icon-btn" data-act="library">${ICON.book}<span class="lbl">${L("Library", "ספרייה")}</span></button>
      <button class="icon-btn acct-btn" data-act="account" title="${cloud.user ? "Account" : "Sign in with Google"}">${cloud.user?.photoURL ? `<img src="${esc(cloud.user.photoURL)}" alt="" referrerpolicy="no-referrer">` : ICON.user}<span class="lbl">${cloud.user ? esc((cloud.user.displayName || "Account").split(" ")[0]) : L("Sign in", "התחברות")}</span></button>
      <button class="icon-btn lang-btn" data-act="lang" title="Site language">${ICON.globe}<span class="lbl">${{ en: "English", he: "עברית", both: "Language" }[uiLang()]}</span></button>
      <button class="icon-btn" data-act="zmanim" title="Zemanim">${ICON.clock}<span class="lbl">${L("Zemanim", "זמנים")}</span></button>
      <button class="icon-btn" data-act="topics" title="Topics">${ICON.tag || ICON.book}<span class="lbl">${L("Topics", "נושאים")}</span></button>
      <button class="icon-btn" data-act="paper" title="Paper: light / dark">${ICON.moon}<span class="lbl">${L("Page", "דף")}</span></button>
      <button class="icon-btn" data-act="licenses" title="Sources and licenses">${ICON.info}<span class="lbl">${L("Sources", "מקורות")}</span></button>
    </header>`);
    if (state.view !== "reader") root.appendChild(bar);
    const view = h(`<main class="view"></main>`);
    root.appendChild(view);
    if (state.view === "home") view.appendChild(homeView());
    else if (state.view === "library") view.appendChild(libraryView());
    else if (state.view === "toc") view.appendChild(tocView());
    else if (state.view === "admin") view.appendChild(adminView());
    else if (state.view === "search") view.appendChild(searchView());
    else if (state.view === "topics") view.appendChild(topicsView());
    else view.appendChild(readerView());
    syncHash();
    bar.addEventListener("click", (e) => {
      const a = e.target.closest("[data-act]")?.dataset.act;
      if (a === "home") { state.view = "home"; render(); }
      if (a === "library") { state.view = "library"; state.libPath = []; render(); }
      if (a === "topics") { state.view = "topics"; state.topic = ""; render(); }
      if (a === "zmanim") showZmanim();
      if (a === "account") accountMenu();
      if (a === "lang") { const order = ["both", "en", "he"]; store.set("ui", order[(order.indexOf(uiLang()) + 1) % 3]); applyUi(); render(); }
      if (a === "paper") { const d = document.documentElement; d.dataset.paper = d.dataset.paper === "dark" ? "" : "dark"; store.set("paper", d.dataset.paper); }
      if (a === "licenses") showLicenses();
    });
  }

  function homeView() {
    let heDate = "";
    try { heDate = new Intl.DateTimeFormat("he-u-ca-hebrew", { day: "numeric", month: "long", year: "numeric" }).format(new Date()); } catch { /* old browser */ }
    const recent = store.get("recent", []);
    const shelves = DATA.shelves || [];
    const el = h(`<div class="home"><div class="home-in home2">
      <section class="library-intro"><div class="hero-copy"><span class="eyebrow">YOUR BEIT MIDRASH, ANYWHERE</span><h1>Make room<br>for Torah.</h1><p>A world of learning.<br>One page at a time.</p><button class="hero-open" data-ref="Berakhot 2a">Open Berakhot 2a ${ICON.external}</button></div><div class="hero-he" lang="he" dir="rtl" aria-hidden="true">אוצר<br>שלהבת<span>ללמוד. להבין. להתחבר.</span></div></section><section class="find">
        <form class="goto" id="goto">
          <input id="goto-in" aria-label="Go to a reference" placeholder="${Lp("Search or open a sefer", "חיפוש או פתיחת ספר")}" autocomplete="off">
          <button class="btn-red" type="submit">${L("Go", "חפש")}</button>
        </form>
      </section>
      <section>
        <div class="section-title">${L("Daily learning", "לימוד יומי")}</div>
        <div class="today" id="today">${todayTiles(DATA.calendar || [])}</div>
      </section>
      ${store.get("saved", []).length ? `<section><div class="section-title">${L("Saved", "שמורים")}</div><div class="recent">${store.get("saved", []).map((r) => `<button class="rec" data-ref="${esc(r.ref)}"><span class="he">${esc(r.title)}</span><span class="t">${esc(r.sub)}</span></button>`).join("")}</div></section>` : ""}
      ${recent.length ? `<section><div class="section-title">${L("Recently opened", "נפתחו לאחרונה")}</div><div class="recent">${recent.map((r) => `<button class="rec" data-ref="${esc(r.ref)}"><span class="he">${esc(r.title)}</span><span class="t">${esc(r.sub)}</span></button>`).join("")}</div></section>` : ""}
      <section>
        <div class="section-title">${L("Library", "ספרייה")}</div>
        <div class="shelf-list">${shelves.map((s) => `<button class="shelf-row" data-shelf="${esc(s.cat)}"><span class="he">${SHELF_HE[s.cat] || ""}</span><span class="t">${esc(s.cat)}</span><span class="n">${s.count.toLocaleString()}</span></button>`).join("")}</div>
      </section>
      <section>
        <div class="section-title">${L("Topics", "נושאים")}</div>
        <div class="shelf-list">${TOPIC_CATS.map(([slug, en, he]) => `<button class="shelf-row" data-topic="${slug}"><span class="he">${he}</span><span class="t">${en}</span></button>`).join("")}</div>
      </section>
      <p class="footnote"><button class="linkish" data-admin>${L("Review edits", "עריכות לבדיקה")}</button></p>
    </div></div>`);
    // today's calendar, live when online
    sget("/api/calendars").then((c) => { const t = $("#today", el); if (t) t.innerHTML = todayTiles(c.calendar_items || []); }).catch(() => {});
    el.addEventListener("click", (e) => {
      const o = e.target.closest("[data-ref]");
      if (o) openRef(o.dataset.ref);
      const sh = e.target.closest("[data-shelf]");
      if (sh) { state.view = "library"; state.libPath = [sh.dataset.shelf]; render(); }
      const tp = e.target.closest("[data-topic]"); if (tp) { state.view = "topics"; state.topic = tp.dataset.topic; render(); }
      if (e.target.closest("[data-admin]")) { state.view = "admin"; render(); }
    });
    $("#goto", el).addEventListener("submit", (e) => {
      e.preventDefault();
      const q = $("#goto-in", el).value.trim();
      if (q) goTo(q);
    });
    return el;
  }
  function todayTiles(items) {
    const want = [["Daf Yomi", L("Daf Yomi", "דף יומי")], ["Parashat Hashavua", L("Parasha", "פרשת השבוע")], ["Daily Mishnah", L("Mishnah Yomis", "משנה יומית")], ["Daily Rambam", L("Rambam", "רמב״ם יומי")]];
    return want.map(([k, label]) => {
      const c = items.find((x) => x.title.en === k); if (!c) return "";
      return `<button class="tile" data-ref="${esc(c.url.replace(/-.*$/, ""))}"><span class="label">${label}</span><span class="he">${esc(c.displayValue.he)}</span><span class="t">${esc(c.displayValue.en)}</span></button>`;
    }).join("");
  }

  // ---------- go to any reference (English or Hebrew) ----------
  function search(q) { state.view = "search"; state.q = q; state.qStart = 0; state.qCat = ""; render(); }
  async function goTo(q) {
    try {
      const n = await sget(`/api/name/${encodeURIComponent(q)}?limit=5`);
      if (n.is_ref && n.ref) {
        if (n.is_book && !n.is_section) { state.view = "toc"; state.tocTitle = n.index || n.ref; render(); return; }
        return openRef(n.ref);
      }
      const norm = (x) => String(x).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
      const book = (n.completion_objects || []).find((c) => c.type === "ref" && norm(c.key) === norm(q));
      if (book) { state.view = "toc"; state.tocTitle = book.key; render(); return; }
      return search(q);
    } catch { search(q); }
  }

  // ---------- the library: every shelf of Sefaria's catalog ----------
  const SHELF_HE = { Tanakh: "תנ״ך", Mishnah: "משנה", Talmud: "תלמוד", Midrash: "מדרש", Halakhah: "הלכה", Kabbalah: "קבלה", Liturgy: "תפילה", "Jewish Thought": "מחשבה", Tosefta: "תוספתא", Chasidut: "חסידות", Musar: "מוסר", Responsa: "שו״ת", "Second Temple": "בית שני", Reference: "עזר" };
  const countBooks = (n) => (n.title ? 1 : 0) + (n.contents || []).reduce((a, c) => a + countBooks(c), 0);
  function libraryView() {
    const el = h(`<div class="home"><div class="home-in lib"><div class="loading-s">Opening the library…</div></div></div>`);
    const inner = $(".lib", el);
    (async () => {
      let toc;
      try { toc = await sget("/api/index"); }
      catch { inner.innerHTML = `<p class="sub">The library catalog needs an internet connection. Berakhot 2a–2b and Parashas Vayetzei open offline from the home screen.</p>`; return; }
      let nodes = toc, here = null; const path = state.libPath || [];
      for (const c of path) { here = nodes.find((x) => x.category === c); if (!here) break; nodes = here.contents || []; }
      const cats = nodes.filter((x) => x.category), books = nodes.filter((x) => x.title);
      inner.innerHTML = `
        <nav class="crumbs-l"><button data-lib="">${L("Library", "ספרייה")}</button>${path.map((c, i) => `<span>›</span><button data-lib="${esc(path.slice(0, i + 1).join("/"))}">${esc(c)}</button>`).join("")}</nav>
        <div class="greet"><h1>${here ? `${esc(here.category)} <span class="he">${esc(here.heCategory || "")}</span>` : L("The library", "הספרייה")}</h1>${here?.enShortDesc ? `<p>${esc(here.enShortDesc)}</p>` : `<p>${L("Every sefer, shelf by shelf.", "כל הספרים, מדף אחר מדף.")}</p>`}</div>
        ${cats.length ? `<div class="shelves">${cats.map((c) => `<button class="shelf" data-lib="${esc([...path, c.category].join("/"))}"><span class="he">${esc(c.heCategory || SHELF_HE[c.category] || "")}</span><strong>${esc(c.category)}</strong><span class="n">${countBooks(c).toLocaleString()} sefarim</span></button>`).join("")}</div>` : ""}
        ${books.length ? `<div class="booklist">${books.map((b) => `<button class="bookrow" data-toc="${esc(b.title)}"><span class="he">${esc(b.heTitle || "")}</span><span class="t">${esc(b.title)}</span>${b.enShortDesc ? `<span class="d">${esc(b.enShortDesc)}</span>` : ""}</button>`).join("")}</div>` : ""}`;
    })();
    el.addEventListener("click", (e) => {
      const l = e.target.closest("[data-lib]"); if (l) { state.libPath = l.dataset.lib ? l.dataset.lib.split("/") : []; render(); return; }
      const t = e.target.closest("[data-toc]"); if (t) { state.view = "toc"; state.tocTitle = t.dataset.toc; render(); }
    });
    return el;
  }

  // ---------- phrase search over the whole library (Sefaria's index) ----------
  const hlHtml = (s) => esc(stripTags(String(s).replace(/<\/?b>/g, (m) => (m[1] === "/" ? "\u0002" : "\u0001")))).replace(/\u0001/g, "<b>").replace(/\u0002/g, "</b>");
  async function sefariaSearch(q, start, cat) {
    const body = { query: q, type: "text", field: "exact", slop: 0, size: cat ? 100 : 40, start, sort_type: "relevance", source_proj: true,
      aggs: start ? [] : ["path"] };
    const r = await fetch(SEF + "/api/search-wrapper", { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error("search " + r.status);
    return r.json();
  }
  function searchView() {
    const q = state.q || "";
    const el = h(`<div class="home"><div class="home-in lib">
      <form class="goto" id="sgo"><input id="sq" value="${esc(q)}" aria-label="Search the library" autocomplete="off"><button class="btn-red" type="submit">${L("Search", "חפש")}</button></form>
      <div class="s-cats"></div><div class="s-res"><div class="loading-s">Searching the library…</div></div></div></div>`);
    const res = $(".s-res", el), catsBox = $(".s-cats", el);
    const seen = new Set(); let start = 0, total = 0;
    async function more() {
      let j;
      try { j = await sefariaSearch(q, start, state.qCat); } catch { res.innerHTML = `<p class="sub">Search needs an internet connection.</p>`; return; }
      $(".loading-s", res)?.remove(); $(".s-more", res)?.remove();
      total = j.hits.total?.value ?? j.hits.total ?? 0;
      if (start === 0) {
        const b = j.aggregations?.path?.buckets || [];
        const tops = {}; b.forEach((x) => { const t = x.key.split("/")[0]; tops[t] = (tops[t] || 0) + x.doc_count; });
        const list = Object.entries(tops).filter(([t]) => t !== "Kabbalah").sort((a, b) => b[1] - a[1]);
        catsBox.innerHTML = `<p class="sub">${(state.qCat ? tops[state.qCat] || 0 : total).toLocaleString()} places${state.qCat ? ` in ${esc(state.qCat)}` : ""} contain “${esc(q)}”.</p>` + (list.length || state.qCat ? `<div class="s-chips"><button class="${state.qCat ? "" : "on"}" data-cat="">All</button>${list.map(([t, n]) => `<button class="${state.qCat === t ? "on" : ""}" data-cat="${esc(t)}">${esc(t)} <span>${n.toLocaleString()}</span></button>`).join("")}</div>` : "");
      }
      // Sefaria's server ignores category filters, so the shelf filter is applied here
      const rows = j.hits.hits.filter((x) => { const r = x._source.ref; if (seen.has(r) || (state.qCat && (x._source.categories || [])[0] !== state.qCat)) return false; seen.add(r); return true; });
      res.insertAdjacentHTML("beforeend", rows.map((x) => {
        const s = x._source, snip = (x.highlight?.exact || [])[0] || "";
        return `<button class="hit" data-ref="${esc(s.ref)}"><span class="hit-ref"><span class="he">${esc(s.heRef || "")}</span><span class="t">${esc(s.ref)}</span></span><span class="hit-snip ${s.lang === "he" ? "he" : ""}" dir="${s.lang === "he" ? "rtl" : "ltr"}">${hlHtml(snip)}</span><span class="hit-cat">${esc((s.categories || []).slice(0, 2).join(" · "))}</span></button>`;
      }).join("") || (start === 0 ? `<p class="sub">Nothing found. Try fewer words, or drop the nikud.</p>` : ""));
      start += state.qCat ? 100 : 40;
      if (state.qCat && rows.length < 10 && start < total) return more();
      if (start < total) res.insertAdjacentHTML("beforeend", `<button class="btn-ghost s-more">Show more</button>`);
    }
    more();
    el.addEventListener("submit", (e) => { e.preventDefault(); const v = $("#sq", el).value.trim(); if (v) goTo(v); });
    el.addEventListener("click", (e) => {
      const c = e.target.closest("[data-cat]"); if (c) { state.qCat = c.dataset.cat; render(); return; }
      if (e.target.closest(".s-more")) { e.target.closest(".s-more").textContent = "Loading…"; more(); return; }
      const o = e.target.closest("[data-ref]"); if (o) openRef(o.dataset.ref);
    });
    return el;
  }

  // ---------- topics: Sefaria's topic index (no Kabbalah) ----------
  const TOPIC_CATS = [["torah-portions", "Torah Portions", "פרשות התורה"], ["laws", "Laws", "הלכות"], ["values", "Values", "ערכים"], ["beliefs", "Beliefs", "אמונות"], ["prayer", "Prayer", "תפילה"], ["places", "Places", "מקומות"]];
  // "[text](https://www.sefaria.org/Bava_Batra.8b.2?lang=bi)" → a link that opens it here
  function mdLinks(t) {
    return esc(t).replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (m, txt, url) => {
      const u = url.replace(/&amp;/g, "&"), tp = /\/topics\/([^?#/]+)/.exec(u), r = /sefaria\.org\/([^?#]+)/.exec(u);
      if (tp) return `<button class="linkish" data-topic="${esc(tp[1])}">${txt}</button>`;
      if (r) return `<button class="linkish" data-ref="${esc(decodeURIComponent(r[1]).replace(/_/g, " "))}">${txt}</button>`;
      return txt;
    });
  }
  function topicsView() {
    const slug = state.topic || "";
    const el = h(`<div class="home"><div class="home-in lib"><div class="loading-s">Opening topics…</div></div></div>`);
    const inner = $(".lib", el);
    (async () => {
      if (!slug) {
        inner.innerHTML = `<nav class="crumbs-l"><button data-topic="">${L("Topics", "נושאים")}</button></nav>
          <div class="greet"><h1>${L("Topics", "נושאים")}</h1><p>${L("Sources gathered by subject.", "מקורות לפי נושא.")}</p></div>
          <div class="shelves">${TOPIC_CATS.map(([s, en, he]) => `<button class="shelf" data-topic="${s}"><span class="he">${he}</span><strong>${en}</strong></button>`).join("")}</div>`;
        return;
      }
      let t;
      try { t = await sget(`/api/topics/${encodeURIComponent(slug)}?with_links=1&annotate_links=1&with_refs=1&group_related=1`); }
      catch { inner.innerHTML = `<p class="sub">Topics need an internet connection.</p>`; return; }
      const L = t.links || {};
      const kids = (L["displays-above"]?.links || []).filter((x) => x.isInverse !== false || true).sort((a, b) => (b.order?.numSources || 0) - (a.order?.numSources || 0));
      const related = ["related-to", "is-a", "participates-in", "similar-to"].flatMap((k) => L[k]?.links || []).slice(0, 16);
      const refs = (t.refs?.about?.refs || (Array.isArray(t.refs) ? t.refs : [])).filter((r) => !r.is_sheet && r.ref)
        .sort((a, b) => (b.order?.curatedPrimacy?.en || 0) - (a.order?.curatedPrimacy?.en || 0) || (b.order?.pr || 0) - (a.order?.pr || 0));
      const desc = t.description?.en || t.categoryDescription?.en || "";
      inner.innerHTML = `
        <nav class="crumbs-l"><button data-topic="">${L("Topics", "נושאים")}</button><span>›</span><span>${esc(t.primaryTitle?.en || slug)}</span></nav>
        <div class="greet"><h1>${esc(t.primaryTitle?.en || slug)} <span class="he">${esc(t.primaryTitle?.he || "")}</span></h1>${desc ? `<p>${mdLinks(desc)}</p>` : ""}</div>
        ${kids.length ? `<div class="shelves">${kids.map((k) => `<button class="shelf" data-topic="${esc(k.topic)}"><span class="he">${esc(k.title?.he || "")}</span><strong>${esc(k.title?.en || k.topic)}</strong>${k.order?.numSources ? `<span class="n">${k.order.numSources} sources</span>` : ""}</button>`).join("")}</div>` : ""}
        ${refs.length ? `<div class="section-title">${L("Sources", "מקורות")}</div><div class="booklist">${refs.slice(0, 200).map((r) => { const d = r.descriptions?.en; return `<button class="bookrow" data-ref="${esc(r.ref)}"><span class="t">${esc(r.ref)}</span>${d?.title ? `<span class="d">${esc(d.title)}</span>` : ""}</button>`; }).join("")}</div>` : ""}
        ${related.length ? `<div class="section-title">${L("Related", "נושאים קשורים")}</div><div class="s-chips">${related.map((k) => `<button data-topic="${esc(k.topic)}">${esc(k.title?.en || k.topic)}</button>`).join("")}</div>` : ""}`;
    })();
    el.addEventListener("click", (e) => {
      const tp = e.target.closest("[data-topic]"); if (tp) { state.topic = tp.dataset.topic; render(); $(".view .home")?.scrollTo(0, 0); return; }
      const o = e.target.closest("[data-ref]"); if (o) openRef(o.dataset.ref);
    });
    return el;
  }

  // ---------- a sefer's table of contents: dapim, perakim, simanim ----------
  function tocView() {
    const title = state.tocTitle;
    const el = h(`<div class="home"><div class="home-in lib"><div class="loading-s">Opening ${esc(title)}…</div></div></div>`);
    const inner = $(".lib", el);
    (async () => {
      let idx, shape;
      try { [idx, shape] = await Promise.all([sget(`/api/index/${encodeURIComponent(title)}`), sget(`/api/shape/${encodeURIComponent(title)}`)]); }
      catch { inner.innerHTML = `<p class="sub">This sefer's contents need an internet connection.</p>`; return; }
      const sh = Array.isArray(shape) ? shape[0] : shape;
      const isBavli = idx.categories?.[0] === "Talmud" && idx.categories?.[1] === "Bavli";
      const amud = (i) => `${Math.floor(i / 2) + 1}${i % 2 ? "b" : "a"}`;
      const amudHe = (i) => `${hebNum(Math.floor(i / 2) + 1)}${i % 2 ? ":" : "."}`;
      const cells = (base, arr, talmud) => `<div class="toc-cells">${arr.map((len, i) => (!len || (Array.isArray(len) && !len.length)) ? "" :
        `<button class="toc-c" data-ref="${esc(`${base} ${talmud ? amud(i) : i + 1}`)}">${talmud ? amudHe(i) : hebNum(i + 1)}</button>`).join("")}</div>`;
      let body = "";
      const ch = sh?.chapters;
      if (isBavli && Array.isArray(ch)) {
        const perakim = idx.alts?.Chapters?.nodes || [];
        if (perakim.length) {
          const toI = (d) => (parseInt(d, 10) - 1) * 2 + (/b/.test(d) ? 1 : 0);
          body = perakim.map((n, pi) => {
            const m = /(\d+[ab])(?::\d+)?-(\d+[ab])/.exec(n.wholeRef || "") || /(\d+[ab])/.exec(n.wholeRef || "");
            const a = m ? toI(m[1]) : 0, b = m && m[2] ? toI(m[2]) : a;
            const list = Array.from({ length: b - a + 1 }, (_, k) => a + k);
            return `<div class="toc-n"><div class="toc-t"><span class="he">פרק ${hebNum(pi + 1)} · ${esc(n.heTitle || "")}</span><span>${esc((n.title || "").replace(/^Chapter \d+;\s*/, ""))}</span></div><div class="toc-cells">${list.map((i) => `<button class="toc-c" data-ref="${esc(`${idx.title} ${amud(i)}`)}">${amudHe(i)}</button>`).join("")}</div></div>`;
          }).join("");
        } else body = cells(idx.title, ch, true);
      } else if (Array.isArray(ch) && ch.length && typeof ch[0] === "object" && !Array.isArray(ch[0])) {
        body = ch.map((leaf) => `<div class="toc-n"><div class="toc-t"><span class="he">${esc(leaf.heTitle || "")}</span><span>${esc((leaf.title || "").replace(idx.title + ", ", ""))}</span></div>${Array.isArray(leaf.chapters) ? cells(leaf.title, leaf.chapters, false) : `<div class="toc-cells"><button class="toc-c wide" data-ref="${esc(leaf.title)}">פתח · Open</button></div>`}</div>`).join("");
      } else if (Array.isArray(ch)) body = cells(idx.title, ch, false);
      else body = `<div class="toc-cells"><button class="toc-c wide" data-ref="${esc(idx.title)}">פתח · Open</button></div>`;
      const path = idx.categories || [];
      inner.innerHTML = `
        <nav class="crumbs-l"><button data-lib="">Library</button>${path.map((c, i) => `<span>›</span><button data-lib="${esc(path.slice(0, i + 1).join("/"))}">${esc(c)}</button>`).join("")}</nav>
        <div class="greet"><h1>${esc(idx.title)} <span class="he">${esc(idx.heTitle || "")}</span></h1>${idx.enShortDesc || idx.enDesc ? `<p>${esc(stripTags(idx.enShortDesc || idx.enDesc).slice(0, 320))}</p>` : ""}</div>
        ${body}`;
    })();
    el.addEventListener("click", (e) => {
      const l = e.target.closest("[data-lib]"); if (l) { state.view = "library"; state.libPath = l.dataset.lib ? l.dataset.lib.split("/") : []; render(); return; }
      const r = e.target.closest("[data-ref]"); if (r) openRef(r.dataset.ref);
    });
    return el;
  }

  function currentStream() {
    const p = state.book.pages[state.book.page];
    return p.streams[state.stream] || [];
  }

  // =====================================================================
  // Reader: Merkava's structure — the page fills the screen, a slim bar on top,
  // amud arrows at the side, and the one-phrase translation bar at the bottom.
  // =====================================================================
  const TAGS = [["מימרא", "Statement", "#475569"], ["ראיה", "Proof", "#0d9488"], ["קושיא", "Challenge", "#ea580c"], ["תירוץ", "Resolution", "#16a34a"], ["שאלה", "Question", "#7c3aed"], ["תשובה", "Answer", "#0284c7"]];
  function readerView() {
    const b = state.book, page = b.pages[b.page];
    const comCount = page.kind === "daf" ? countConnections(page) : Object.values(page.streams).reduce((a, l, i) => a + (i ? new Set(l.map((x) => x.key)).size : 0), 0);
    const el = h(`<div class="reader mk ${state.layout === "readable" ? "readable" : "full-daf"}">
      <div class="mk-top">
        <button class="mk-ic" data-act="home" title="Library">${ICON.book}</button>
        <div class="pg-nav"><button data-act="prev" aria-label="Previous page">${ICON.left}<span>Previous</span></button><button class="pg-at" data-act="contents" title="Contents">${esc(page.short || "")}</button><button data-act="next" aria-label="Next page"><span>Next</span>${ICON.right}</button></div>
        <div class="mk-title"><span class="workspace-kicker">OTZAR · STUDY</span><span class="he">${page.title}</span><small>${esc(page.sub)}</small></div>
        <span class="sp"></span>
        <div class="modes" role="radiogroup" aria-label="Reading mode">${[["he", "עברית", "Hebrew only"], ["both", "עב׳ · Eng", "Hebrew with the translation of the current line"], ["en", "English", "The translation only"]].map(([m, l, t]) => `<button data-rmode="${m}" role="radio" aria-checked="${state.mode === m}" title="${t}" class="${state.mode === m ? "on" : ""}">${l}</button>`).join("")}</div>
        <button class="mk-ic more-toggle" data-act="more" aria-label="More reading tools" aria-expanded="false">${ICON.more}</button><button class="mk-ic ${isSaved() ? "on" : ""}" data-act="save" title="${isSaved() ? "Saved" : "Save this text"}">${ICON.bookmark}</button>
        <button class="mk-ic" data-act="zmanim" title="Zemanim">${ICON.clock}</button>
        <button class="mk-ic ${state.pen ? "on" : ""}" data-act="pen" title="Write with Apple Pencil">${ICON.pen}</button>
        <button class="mk-ic ${state.showInk ? "" : "on"}" data-act="ink" title="Show or hide my writing">${ICON.eye}</button>
        <button class="mk-ic" data-act="paper" title="Light or dark page">${ICON.moon}</button>
      </div>
      <div class="pen-tools ${state.pen ? "show" : ""}">
        ${["pen", "highlighter", "eraser"].map((t) => `<button data-tool="${t}" class="${state.tool === t ? "on" : ""}">${t[0].toUpperCase() + t.slice(1)}</button>`).join("")}
        ${["#1a1a1a", "#cc0000", "#1d4ed8", "#15803d"].map((c) => `<button class="swatch ${state.color === c ? "on" : ""}" data-color="${c}" style="background:${c}" aria-label="Ink color"></button>`).join("")}
        <button data-act="undo">Undo</button>
        <button data-act="finger" class="${state.fingerDraw ? "on" : ""}">Finger</button>
      </div>
      <div class="reading-layout" role="group" aria-label="Page layout"><button data-layout="readable" aria-pressed="${state.layout === 'readable'}">Readable</button><button data-layout="daf" aria-pressed="${state.layout === 'daf'}">Full daf</button></div>
      <div class="mk-stage">
        <div class="leaf-scroll"><div class="leaf-box"></div></div>
        <div class="amud-nav">
          <button data-act="prev" aria-label="Previous page">${ICON.up}</button>
          <span>${esc(page.short || "")}</span>
          <button data-act="next" aria-label="Next page">${ICON.down}</button>
        </div>
      </div>
      <div class="mk-dock"><div class="inspector-title"><span>Translation</span><small>Stay with the meaning.</small></div>
        <div class="gloss${state.glFold ? " folded" : ""}" ${state.translate ? "" : "hidden"}>
          <div class="gl-meta"><span class="gl-src"></span><span class="gl-ed" hidden>edited</span><span class="sp"></span><span class="gl-unit" role="radiogroup" aria-label="Translate by"><button data-unit="line" class="${state.unit === "line" ? "on" : ""}">Line</button><button data-unit="word" class="${state.unit === "word" ? "on" : ""}">Word</button><button data-unit="select" class="${state.unit === "select" ? "on" : ""}">Select</button></span><span class="gl-pos"></span><button class="gl-edit" data-edit title="Suggest a better translation for this line">${ICON.pen}<span>Edit</span></button><button class="gl-fold" data-glfold aria-expanded="${!state.glFold}" aria-label="Show or hide the translation" title="Show or hide the translation">${ICON.down}</button></div>
          <div class="gl-row">
            <div class="gl-nav">
              <button class="gl-next" data-step="1" aria-label="Next phrase" title="Next phrase (←)">${ICON.left}</button>
              <button class="gl-prev" data-step="-1" aria-label="Previous phrase" title="Previous phrase (→)">${ICON.right}</button>
            </div>
            <div class="ttext" dir="ltr"></div>
            <div class="gl-he he" dir="rtl"></div>
          </div>
        </div>
        <div class="tags" ${page.kind === "daf" ? "" : "hidden"}>

          <span class="sp"></span>
          ${TAGS.map(([he, en, c]) => `<button class="tag ${state.pendingTag === c && state.tagMode !== "all" ? "armed" : ""}" data-tag="${c}" style="--c:${c}">${en}</button>`).join("")}
          <button class="tag erase ${state.pendingTag === "" && state.tagMode !== "all" ? "armed" : ""}" data-tag="" title="Remove tags">Clear</button>
          <span class="sp"></span>
          <button class="auto ${state.autoTags ? "on" : ""}" data-act="autotags" title="Color each line by its role in the sugya">Sugya colors ${state.autoTags ? "on" : "off"}</button>
        </div>
        <div class="mk-foot">
          <button class="link-s" data-act="coms">${comCount} ${page.kind === "daf" ? "Connections" : "Commentaries"}</button>
          <button class="chev" data-act="settings" aria-label="Reading settings">${state.settings ? ICON.down : ICON.up}</button>
        </div>
        <div class="mk-settings" ${state.settings ? "" : "hidden"}>
          <div><div class="st">Page Display</div><div class="sb"><button data-act="zoom-out">−</button><button data-act="zoom-in">+</button></div></div>
          <div><div class="st">Translation &amp; Explanation</div>
            <div class="levels" role="radiogroup" aria-label="How much explanation">${["Off", "Literal", "Short", "Full"].map((l, i) => `<button role="radio" aria-checked="${state.level === i}" data-level="${i}" class="${state.level === i ? "on" : ""} ${state.level >= i ? "fill" : ""}"><span></span>${l}</button>`).join("")}</div></div>
          <div><div class="st">Language</div><div class="sb"><button data-act="en" class="${state.tLang === "he" ? "" : "on"}">En</button><button data-act="he" class="${state.tLang === "he" ? "on" : ""}">He</button></div></div>
          <div><div class="st">Text size</div><div class="sb"><button data-act="tsize-">A</button><button data-act="tsize+" style="font-size:18px">A</button></div></div>
        </div>
      </div>
    </div>`);
    el.addEventListener("click", (e) => {
      const lay = e.target.closest("[data-layout]"); if (lay) { state.layout = lay.dataset.layout; store.set("layout", state.layout); rerender(); return; }
      if(e.target.closest('[data-act="more"]')) { const open=el.classList.toggle('tools-open'); e.target.closest('button').setAttribute('aria-expanded',String(open)); return; }
      const st = e.target.closest("[data-step]"); if (st) { step(+st.dataset.step); return; }
      const un = e.target.closest("[data-unit]"); if (un) { state.unit = un.dataset.unit; state.wi = 0; state.sel = null; store.set("unit", state.unit); document.querySelectorAll("[data-unit]").forEach((b) => b.classList.toggle("on", b.dataset.unit === state.unit)); showPhrase(); return; }
      const rm = e.target.closest("[data-rmode]");
      if (rm) { state.mode = rm.dataset.rmode; state.translate = state.mode !== "he"; store.set("mode", state.mode); store.set("translate", state.translate); rerender(); return; }
      const ep = e.target.closest(".enp"); if (ep) { state.stream = ep.dataset.s; state.idx = +ep.dataset.i; showPhrase(); return; }
      if (e.target.closest("[data-glfold]")) { state.glFold = !state.glFold; store.set("glFold", state.glFold); const g = e.target.closest(".gloss"); g.classList.toggle("folded", state.glFold); e.target.closest("[data-glfold]").setAttribute("aria-expanded", String(!state.glFold)); return; }
      if (e.target.closest("[data-edit]")) { suggestEdit(); return; }
      const md = e.target.closest("[data-mode]"); if (md) { state.tagMode = md.dataset.mode; state.pendingTag = null; store.set("tagMode", state.tagMode); rerender(); return; }
      const tg = e.target.closest("button[data-tag]");
      if (tg) {
        // a tag marks whatever is highlighted: the line (Line), the word (Word), or the selected words (Select)
        const leafT = document.querySelector(".leaf:not(.turning)");
        if (state.unit === "select") {
          const sl = window.getSelection(), rg = sl && !sl.isCollapsed && sl.rangeCount ? sl.getRangeAt(0) : null;
          const ws = rg ? [...leafT.querySelectorAll(".w[data-w]")].filter((x) => rg.intersectsNode(x)) : [];
          if (ws.length) setTag(ws, tg.dataset.tag); else toast("Select some words first.", 1500);
        } else if (state.unit === "word") { const w = leafT?.querySelector(".w.hl"); if (w) setTag([w], tg.dataset.tag); }
        else tagPhrase(tg.dataset.tag);
        return;
      }
      const lv = e.target.closest("[data-level]"); if (lv) { state.level = +lv.dataset.level; store.set("level", state.level); rerender(); return; }
      const rf = e.target.closest("[data-src-ref]"); if (rf) { openSource(rf.dataset.srcRef); return; }
      const t = e.target.closest("[data-act],[data-tool],[data-color]");
      if (!t) return;
      if (t.dataset.tool) { state.tool = t.dataset.tool; refreshTools(el); return; }
      if (t.dataset.color) { state.color = t.dataset.color; if (state.tool === "eraser") state.tool = "pen"; refreshTools(el); return; }
      const a = t.dataset.act;
      if (a === "home") { state.view = "home"; render(); }
      if (a === "next") turnPage(1);
      if (a === "prev") turnPage(-1);
      if (a === "contents") { const ref = page.sub || ""; sget(`/api/name/${encodeURIComponent(ref)}`).then((n) => { state.view = "toc"; state.tocTitle = n.index || ref.replace(/\s+[\d:.ab–-]+$/i, ""); render(); }).catch(() => {}); }
      if (a === "translate") { state.translate = !state.translate; store.set("translate", state.translate); rerender(); }
      if (a === "pen") { state.layout = "daf"; state.pen = !state.pen; rerender(); }
      if (a === "save") { toggleSaved(); rerender(); }
      if (a === "zmanim") showZmanim();
      if (a === "finger") { state.fingerDraw = !state.fingerDraw; store.set("fingerDraw", state.fingerDraw); refreshTools(el); }
      if (a === "undo") ink.undo();
      if (a === "ink") { state.showInk = !state.showInk; rerender(); }
      if (a === "paper") { const d = document.documentElement; d.dataset.paper = d.dataset.paper === "dark" ? "" : "dark"; store.set("paper", d.dataset.paper); }
      if (a === "coms") showCommentaries();
      if (a === "autotags") { state.autoTags = !state.autoTags; store.set("autoTags2", state.autoTags); rerender(); }
      if (a === "settings") { state.settings = !state.settings; rerender(); }
      if (a === "zoom-in") { state.zoom = Math.min(1.6, state.zoom + 0.1); rerender(); }
      if (a === "zoom-out") { state.zoom = Math.max(0.6, state.zoom - 0.1); rerender(); }
      if (a === "lit" || a === "full") { state.literal = a === "lit"; store.set("literal", state.literal); rerender(); }
      if (a === "en" || a === "he") { state.tLang = a; rerender(); }
      if (a === "tsize-" || a === "tsize+") { state.tSize = Math.max(0.8, Math.min(1.4, state.tSize + (a === "tsize+" ? 0.1 : -0.1))); rerender(); }
    });
    requestAnimationFrame(() => mountLeaf(el));
    return el;
  }
  function rerender() { const r = document.querySelector(".reader"); if (r) r.replaceWith(readerView()); }
  function refreshTools(el) {
    el.querySelectorAll("[data-tool]").forEach((b) => b.classList.toggle("on", b.dataset.tool === state.tool));
    el.querySelectorAll("[data-color]").forEach((b) => b.classList.toggle("on", b.dataset.color === state.color));
    el.querySelector('[data-act="finger"]')?.classList.toggle("on", state.fingerDraw);
  }

  let fit = { scale: 1 };
  function mountLeaf(el) {
    const area = $(".leaf-scroll", el), box = $(".leaf-box", el);
    const b = state.book, page = b.pages[b.page];
    // Merkava fits the page to the width; a tall daf scrolls a little inside its page
    const cs = getComputedStyle(area);
    const availW = area.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const reflow = state.layout === "readable" && matchMedia("(max-width: 700px)").matches;
    const s = reflow ? 1 : (availW / PAGE_W) * state.zoom;
    fit.scale = s;
    box.style.width = reflow ? "100%" : PAGE_W * s + "px"; box.style.height = reflow ? "auto" : PAGE_H * s + "px";
    const leaf = h(`<div class="leaf"><div class="leaf-inner"></div><canvas class="ink-layer ${state.showInk ? "" : "hidden-ink"}"></canvas></div>`);
    // a transform, not CSS zoom: the daf layout measures its own lines, and zoom skews those measurements (lines overlap)
    leaf.style.transform = `scale(${s})`;
    box.appendChild(leaf);
    const inner = $(".leaf-inner", leaf);
    const go = () => {
      if (reflow && state.mode !== "en") inner.innerHTML = readableHtml(page);
      else if (state.mode === "en") inner.innerHTML = englishHtml(page);
      else if (page.kind === "daf") renderDaf(inner, page);
      else inner.innerHTML = (page.kind === "sefer" ? seferHtml(page.units) : chumashHtml(page.units));
      bindText(inner);
      paintTags(inner, page);
      paintUserTags(inner);
      translator.request();
      edits.apply();
      ink.attach($("canvas", leaf), page.id);
      showPhrase();
    };
    if (page.kind === "daf" && state.mode !== "en") dafRendererReady.then(go); else go();
    // swipe like a real page: the page follows the finger sideways; past a short pull (or a flick) it turns.
    // A Hebrew sefer turns left-to-right: dragging toward the right is the next page.
    let t0 = null, dragging = false;
    const boxEl = $(".leaf-box", el);
    const reset = (anim) => { boxEl.style.transition = anim ? "transform .2s cubic-bezier(.2,.7,.2,1)" : ""; boxEl.style.transform = ""; boxEl.style.willChange = ""; };
    let raf = 0, lastDx = 0;
    area.addEventListener("touchstart", (e) => {
      if (e.touches.length !== 1 || state.pen) { t0 = null; return; }
      t0 = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() }; dragging = false;
    }, { passive: true });
    area.addEventListener("touchmove", (e) => {
      if (!t0) return;
      const dx = e.touches[0].clientX - t0.x, dy = e.touches[0].clientY - t0.y;
      if (!dragging) { if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.3) { if (Math.abs(dy) > 12) t0 = null; return; } dragging = true; boxEl.style.transition = ""; boxEl.style.willChange = "transform"; }
      e.preventDefault();
      lastDx = dx;
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; boxEl.style.transform = `translate3d(${lastDx}px,0,0)`; });
    }, { passive: false });
    area.addEventListener("touchend", (e) => {
      if (!t0) return;
      const dx = (e.changedTouches[0]?.clientX ?? t0.x) - t0.x, dt = Date.now() - t0.t, was = dragging; t0 = null; dragging = false;
      if (!was) return;
      cancelAnimationFrame(raf); raf = 0;
      const go = Math.abs(dx) > Math.min(110, area.clientWidth * 0.16) || (Math.abs(dx) > 35 && dt < 260);
      if (!go) return reset(true);
      const dir = dx > 0 ? 1 : -1;
      boxEl.style.transition = "transform .16s cubic-bezier(.4,0,1,1)";
      boxEl.style.transform = `translate3d(${dir * area.clientWidth}px,0,0)`;
      setTimeout(() => turnPage(dir, false, false, true), 150);
    });
    area.addEventListener("touchcancel", () => { t0 = null; dragging = false; reset(true); });
    // two-finger swipe on a trackpad: a sideways scroll turns the page, same direction as a finger on the iPad
    let wx = 0, wlock = 0, wt;
    area.addEventListener("wheel", (e) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.2 || state.pen) return;
      e.preventDefault();
      if (Date.now() < wlock) return;
      wx += e.deltaX; clearTimeout(wt); wt = setTimeout(() => { wx = 0; }, 180);
      if (Math.abs(wx) > 90) { const d = wx < 0 ? 1 : -1; wx = 0; wlock = Date.now() + 700; turnPage(d); }
    }, { passive: false });
  }

  function readableHtml(page) {
    return `<div class="readable-page" lang="he" dir="rtl"><header><span>${esc(page.title)}</span><small>${esc(page.sub || '')}</small></header>${Object.entries(page.streams).filter(([,v])=>v.length).map(([key,list])=>`<section><h3>${esc(STREAM_NAME[key] || list[0].src || '')}</h3>${list.map((q,i)=>`<p class="read-phrase" data-s="${esc(key)}" data-i="${i}">${spanWords(heWords(q.he), q.key, q.from)}</p>`).join('')}</section>`).join('')}</div>`;
  }

  // Select mode: select any words with the cursor (or a long-press drag on iPad); each selected word gets its English
  // from this passage's translation, found with the word associations learned from Sefaria (data/lexalign.json),
  // falling back to the dictionary; nothing depends on the preset line blocks.
  let SEL_LEX = null, selLexLoad = null;
  const loadSelLex = () => (selLexLoad ||= fetch("data/lexalign.json").then((r) => (r.ok ? r.json() : null)).then((d) => { if (d?.he) SEL_LEX = d.he; }).catch(() => {}));
  const heForm = (t) => String(t).replace(NIKUD, "").replace(/[^א-ת]/g, "");
  const enStem = (w) => { let x = String(w).toLowerCase().replace(/[’']s$/, "").replace(/[^a-z]/g, ""); if (x.length > 3 && /s$/.test(x) && !/ss$/.test(x)) x = x.slice(0, -1); return x; };
  const heVariants = (w) => { const f = [w]; if (/^[ובהלמכשד]/.test(w) && w.length > 3) { f.push(w.slice(1)); if (/^[ובהלמכשד]/.test(w[1]) && w.length > 4) f.push(w.slice(2)); } return f; };
  function wordPos(w) {
    const [key, i] = w.dataset.w.split(":"), page = state.book.pages[state.book.page];
    for (const [name, list] of Object.entries(page.streams)) {
      const idx = list.findIndex((p) => p.key === key && +i >= p.from && +i < p.to);
      if (idx >= 0) return { stream: name, idx, i: +i };
    }
    return null;
  }
  let selTimer = 0;
  document.addEventListener("selectionchange", () => {
    if (state.view !== "reader" || state.unit !== "select") return;
    clearTimeout(selTimer); selTimer = setTimeout(glossSelection, 250);
  });
  async function glossSelection() {
    const leaf = document.querySelector(".leaf:not(.turning)"), t = document.querySelector(".ttext"); if (!leaf || !t) return;
    const sel = window.getSelection(); if (!sel || sel.isCollapsed || !sel.rangeCount) return;
    const range = sel.getRangeAt(0), words = [...leaf.querySelectorAll(".w[data-w]")].filter((x) => range.intersectsNode(x));
    if (!words.length) return;
    if (words.length === 1) return showWord(words[0]);   // one word: its dictionary entry
    await loadSelLex();
    const page = state.book.pages[state.book.page];
    const used = new Set(), picks = [];   // picks: {he, en:[{seg,j,w}]}
    words.forEach((w, n) => {
      const pos = wordPos(w); const he = w.textContent.trim(); const out = { he, en: [] };
      if (pos && SEL_LEX) {
        const list = page.streams[pos.stream] || [];
        // the translation around this word: its own line and the lines next to it (the preset blocks are not trusted)
        const pool = [];
        for (let k = Math.max(0, pos.idx - 1); k <= Math.min(list.length - 1, pos.idx + 1); k++) (list[k].ws || []).forEach((tk, j) => pool.push({ seg: k, j, tk, near: k === pos.idx ? 0 : 1 }));
        const anyBold = pool.some((x) => x.tk.b);
        const f = heForm(he), next = words[n + 1] ? heForm(words[n + 1].textContent) : "";
        const cands = [...(next ? [f + " " + next] : []), ...heVariants(f)];
        let best = null;
        for (const c of cands) {
          const arr = SEL_LEX[c]; if (!arr) continue;
          for (let q = 0; q < arr.length; q += 2) {
            const stem = arr[q], score = arr[q + 1] / 100 - (c.includes(" ") ? 0 : 0.02);
            for (const x of pool) {
              if ((anyBold && !x.tk.b) || used.has(x.seg + ":" + x.j) || enStem(x.tk.w) !== stem) continue;
              const sc = score - x.near * 0.08;
              if (!best || sc > best.sc) best = { sc, x, c };
            }
          }
        }
        if (best && best.sc > 0.08) {
          out.en.push(best.x); used.add(best.x.seg + ":" + best.x.j);
          // a two-word expression may own a second English word right next to the first ("the verse states")
          if (best.c.includes(" ")) { const arr = SEL_LEX[best.c]; for (const y of pool) if (y.seg === best.x.seg && Math.abs(y.j - best.x.j) === 1 && !used.has(y.seg + ":" + y.j) && arr.some((v, q) => q % 2 === 0 && v === enStem(y.tk.w))) { out.en.push(y); used.add(y.seg + ":" + y.j); } }
        }
      }
      picks.push(out);
    });
    // the selection in English: the chosen words in the translator's own order, with the short connecting words between them
    const chosen = picks.flatMap((p) => p.en).sort((a, b) => a.seg - b.seg || a.j - b.j);
    const strm = page.streams[wordPos(words[0])?.stream] || [];
    const bySeg = new Map(); chosen.forEach((x) => { const r = bySeg.get(x.seg) || { a: x.j, b: x.j, n: 0 }; r.a = Math.min(r.a, x.j); r.b = Math.max(r.b, x.j); r.n++; bySeg.set(x.seg, r); });
    const flow = [...bySeg.entries()].sort((a, b) => a[0] - b[0]).map(([seg, r]) => {
      const ws = strm[seg]?.ws || [];
      // a short lead-in right before the first matched word belongs to the sentence ("the verse states:", "and")
      let a = r.a; while (a > 0 && a > r.a - 3 && !/[.;:?!]$/.test(ws[a - 1].w) && !ws[a - 1].b) a--;
      return ws.slice(a, r.b + 1).map((tk) => tk.w).join(" ");
    }).join(" ");
    const heBox = document.querySelector(".gl-he"); if (heBox) heBox.textContent = words.map((w) => w.textContent.trim()).join(" ");
    const posEl = document.querySelector(".gl-pos"); if (posEl) posEl.textContent = `${words.length} word${words.length > 1 ? "s" : ""}`;
    const row = (p, en) => `<span class="sw"><span class="he" dir="rtl">${esc(p.he)}</span><span class="sw-en">${en}</span></span>`;
    t.classList.add("open");
    t.innerHTML = `<div class="sel-flow">${flow.trim() ? esc(flow.trim().replace(/\s+([,.;:?!])/g, "$1")) : `<span class="g">…</span>`}</div><div class="sel-words">${picks.map((p, k) => row(p, p.en.length ? esc(p.en.map((x) => x.tk.w.replace(/[,.;:?!]+$/, "")).join(" ")) : `<span class="g" data-dict="${k}">…</span>`)).join("")}</div>`;
    // words the passage's translation doesn't cover: the dictionary's first sense
    const ref = page.sub || "";
    picks.forEach((p, k) => { if (p.en.length) return; lookupWord(heForm(p.he), ref).then((ents) => { const el = t.querySelector(`[data-dict="${k}"]`); if (el) el.textContent = ents[0] ? ents[0].def.split(/[;,.]/)[0].slice(0, 40) : "—"; }); });
  }

  // Word mode: the highlighted word, its dictionary meaning (Jastrow first, from Sefaria's lexicons), and the line's English for context
  const lexCache = new Map();
  async function lookupWord(word, ref) {
    const k = word + "|" + ref; if (lexCache.has(k)) return lexCache.get(k);
    const fetchOne = (w) => sget(`/api/words/${encodeURIComponent(w)}?lookup_ref=${encodeURIComponent(ref)}&never_split=1`).then((list) => (Array.isArray(list) ? list : [])).catch(() => []);
    const toEntry = (e) => {
      const senses = []; const walk = (c) => (c || []).forEach((x) => { if (x.definition) senses.push(stripTags(x.definition)); walk(x.senses); });
      walk(e.content?.senses);
      return { hw: e.headword, lex: (e.parent_lexicon || "").replace(/ Dictionary| Lexicon/g, ""), def: senses.slice(0, 3).join("; ").slice(0, 360), jas: /Jastrow/i.test(e.parent_lexicon || "") };
    };
    const pr = (async () => {
      // Jastrow always: the word as printed, then without its prefix letters (ו ה ב ל מ כ ש ד), until Jastrow has it
      const forms = [word]; let w = word;
      while (/^[ובהלמכשד]/.test(w) && w.length > 3) { w = w.slice(1); forms.push(w); }
      let other = [];
      for (const f of forms) {
        const ents = (await fetchOne(f)).map(toEntry).filter((e) => e.def);
        const jas = ents.filter((e) => e.jas);
        if (jas.length) return jas.slice(0, 2);
        if (!other.length) other = ents;
      }
      return other.slice(0, 1);   // only when Jastrow has nothing at all
    })();
    lexCache.set(k, pr); return pr;
  }
  function showWordMeaning(w, p, t) {
    const word = w.textContent.trim().replace(/[״"׳']/g, (c) => (c === "׳" || c === "'" ? c : ""));
    const heBox = document.querySelector(".gl-he"); if (heBox) heBox.textContent = w.textContent.trim();
    const pos = document.querySelector(".gl-pos"); if (pos) pos.textContent = state.unit === "word" ? `${state.wi + 1} / ${p.to - p.from}` : "";
    const ctx = p.literal || p.text || "";
    t.innerHTML = `<span class="g">Looking up…</span>`;
    const ref = state.book.pages[state.book.page].sub || "";
    lookupWord(word, ref).then((ents) => {
      if (document.querySelector(".gl-he")?.textContent !== w.textContent.trim()) return;   // moved on already
      t.innerHTML = (ents.length ? ents.map((e) => `<span class="tsrc">${esc(e.lex)}:</span> <b>${esc(e.hw)}</b> ${esc(e.def)}`).join("<br>") : `<span class="g">No dictionary entry for this word.</span>`)
        + (ctx ? `<div class="wm-ctx"><span class="g">In this line:</span> ${esc(ctx)}</div>` : "");
    });
  }
  // double-click (or select) one word: its dictionary entry, Jastrow first, in any mode
  function showWord(w) {
    const leaf = document.querySelector(".leaf:not(.turning)"), t = document.querySelector(".ttext");
    if (!leaf || !t) return;
    leaf.querySelectorAll(".hl").forEach((x) => x.classList.remove("hl"));
    w.classList.add("hl");
    const pos = wordPos(w), p = pos ? (state.book.pages[state.book.page].streams[pos.stream] || [])[pos.idx] : null;
    showWordMeaning(w, p || { from: 0, to: 1, literal: "" }, t);
  }

  function bindText(inner) {
    inner.addEventListener("dblclick", (e) => {
      const w = e.target.closest(".w[data-w]"); if (!w) return;
      window.getSelection()?.removeAllRanges();
      showWord(w);
    });
    inner.addEventListener("mouseup", () => {
      if (state.tagMode !== "multiple" || state.pendingTag == null) return;
      const sel = window.getSelection(); if (!sel || sel.isCollapsed || !sel.rangeCount) return;
      const range = sel.getRangeAt(0);
      const words = [...inner.querySelectorAll(".w[data-w]")].filter((w) => range.intersectsNode(w));
      sel.removeAllRanges();
      if (words.length) setTag(words, state.pendingTag);
    });
    inner.addEventListener("click", (e) => {
      const w = e.target.closest(".w[data-w]");
      if (!w) return;
      if (state.tagMode === "single" && state.pendingTag != null) { setTag([w], state.pendingTag); return; }
      if (state.unit === "select") return;   // selecting with the cursor; the selectionchange handler translates it
      const [key, i] = w.dataset.w.split(":");
      const page = state.book.pages[state.book.page];
      for (const [name, list] of Object.entries(page.streams)) {
        const idx = list.findIndex((p) => p.key === key && +i >= p.from && +i < p.to);
        if (idx >= 0) { state.stream = name; state.idx = idx; state.wi = +i - list[idx].from; showPhrase(); return; }
      }
    });
  }

  // ---------- shakla v'tarya: label each line by its role in the sugya ----------
  const CUES = [
    ["attack", /\b(raises a difficulty|raised an objection|objected|refutes?|refuted|contradiction|contradicts|is difficult|challenges?|but isn't it|but didn't|but doesn't|isn't that|but wasn't)\b/i],
    ["defense", /\b(resolves?|one can say|it is referring to|this is what (he|it) is saying|rather,? (say|explain)|it is necessary|that is not difficult|no,)\b/i],
    ["proof", /\b(as it is taught in a baraita|come and hear|a proof|proves?|as it is written|is derived from|the verse states|as we learned|support)\b/i],
    ["question", /\b(asks|what is the reason|from where|why|on the basis of what|what is|where is)\b/i],
    ["answer", /\b(answers|the reason is|it is because|that is because|replies)\b/i],
  ];
  function autoTag(page) {
    let cur = "statement", seg = -1;
    page.streams.gemara.forEach((p) => {
      if (p.seg !== seg) { seg = p.seg; cur = "statement"; }
      const text = (p.ws || []).map((t) => t.w).join(" ");
      const hit = CUES.find(([, re]) => re.test(text));
      let tag = hit ? hit[0] : cur;
      if (!hit && /\?\s*$/.test(p.literal || text)) tag = "question";
      if (/^(MISHNA|GEMARA)/.test(p.literal || "")) tag = /\?/.test(p.literal) ? "question" : "statement";
      p.tag = tag;
      cur = tag === "question" ? "answer" : tag === "attack" ? "defense" : tag;
    });
  }
  const TAG_COLOR = { statement: "#475569", proof: "#0d9488", attack: "#ea580c", defense: "#16a34a", question: "#7c3aed", answer: "#0284c7" };
  function paintTags(root, page) {
    root.querySelectorAll("[data-auto]").forEach((w) => { w.removeAttribute("data-auto"); w.style.removeProperty("--tag"); });
    if (!state.autoTags || !page.streams.gemara) return;
    page.streams.gemara.forEach((p) => {
      for (let i = p.from; i < p.to; i++) {
        const w = root.querySelector(`.w[data-w="${p.key}:${i}"]`);
        if (!w) continue;
        // the space after a word joins the highlight when the next word is in the same line: one continuous band
        const gap = i < p.to - 1 && w.nextElementSibling?.classList.contains("gap") ? w.nextElementSibling : null;
        [w, gap].forEach((x) => { if (x) { x.dataset.auto = p.tag; x.style.setProperty("--tag", TAG_COLOR[p.tag]); } });
      }
    });
  }

  // ---------- our own translations (tools/serve.py translates and saves them) ----------
  const lineId = (p) => `${p.key}:${p.from}-${p.to}`;
  // approved user edits for this page (from the local server); they override any other English
  const edits = {
    on: /^https?:$/.test(location.protocol), done: new Set(),
    async apply() {
      const b = state.book; if (!b || !this.on) return;
      const page = b.pages[b.page], ref = page.ref || page.sub; if (this.done.has(page.id)) return;
      this.done.add(page.id);
      try {
        const r = await fetch(`/api/edits/approved?ref=${encodeURIComponent(ref)}`);
        if (!r.ok) { this.on = false; return; }
        const by = new Map((await r.json()).edits.map((e) => [e.he, e.literal]));
        if (!by.size) return;
        Object.values(page.streams).flat().forEach((p) => { const t = by.get((p.he || "").replace(NIKUD, "")); if (t) { p.literal = t; p.html = esc(t); p.ws = null; p.ours = true; p.edited = true; } });
        if (state.view === "reader") showPhrase();
      } catch { this.on = false; }
    },
  };
  function suggestEdit() {
    const b = state.book, page = b.pages[b.page], p = currentStream()[state.idx];
    if (!p) return;
    if (!edits.on) return toast("Editing needs the local server (tools/serve.py).", 3500);
    document.querySelector(".sheet")?.remove();
    const cur = p.literal || stripTags(p.html || "");
    const sheet = h(`<aside class="sheet edit" aria-label="Suggest a translation">
      <div class="sheet-h"><h3>Suggest a translation</h3><span class="sp"></span><button class="mk-ic" data-close aria-label="Close">${ICON.close || "×"}</button></div>
      <form class="sheet-b ed-form">
        <div class="conn-line he">${esc(p.he)}</div>
        <label>Now<div class="ed-old">${esc(cur) || "<i>no translation yet</i>"}</div></label>
        <label>Your literal translation<textarea name="literal" rows="3" required maxlength="600">${esc(cur)}</textarea></label>
        <label>Why (optional)<input name="note" maxlength="400" placeholder="e.g. ‘amar’ is ‘said’, not ‘taught’"></label>
        <label>Your name (optional)<input name="by" maxlength="60" value="${esc(store.get("editor", ""))}"></label>
        <p class="sub">An admin reviews every edit before anyone sees it.</p>
        <button class="btn-red" type="submit">Send for review</button>
      </form></aside>`);
    sheet.addEventListener("click", (e) => { if (e.target.closest("[data-close]")) sheet.remove(); });
    $("form", sheet).addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = new FormData(e.target), lit = String(f.get("literal")).trim();
      if (!lit || lit === cur) return toast("Change the translation first.");
      store.set("editor", String(f.get("by") || ""));
      try {
        const r = await fetch("/api/edits", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ref: page.ref || page.sub, he: p.he.replace(NIKUD, ""), old: cur, literal: lit, note: f.get("note"), by: f.get("by") }) });
        if (!r.ok) throw 0;
        sheet.remove(); toast("Sent. It shows up once an admin approves it.");
      } catch { toast("Couldn't send the edit; is the server running?"); }
    });
    document.querySelector(".mk-stage").appendChild(sheet);
  }

  const translator = {
    pending: false, done: new Set(), off: true, // translations are written ahead of time into translations/*.json; no API
    async request() {
      const b = state.book; if (!b || this.off || this.pending) return;
      const page = b.pages[b.page]; if (this.done.has(page.id)) return;
      const all = Object.values(page.streams).flat();
      const lines = all.filter((p) => !p.ours && p.he).map((p) => ({ id: lineId(p), he: p.he.replace(NIKUD, "") }));
      if (!lines.length) { this.done.add(page.id); return; }
      this.pending = true;
      try {
        const r = await fetch("/api/translate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ref: page.ref || page.sub, lines }) });
        if (!r.ok) {
          const data = await r.json().catch(() => ({}));
          this.off = true;
          
          return;
        }
        const data = await r.json();
        all.forEach((p) => { const t = data.translations?.[lineId(p)]; if (t) { p.literal = t; p.html = esc(t); p.ws = null; p.ours = true; } });
        this.done.add(page.id);
      } catch { this.off = true; } finally { this.pending = false; if (state.view === "reader") showPhrase(); }
    },
  };

  // ---------- English mode: the page as running literal English, phrase by phrase ----------
  const STREAM_NAME = { gemara: "Gemara", rashi: "Rashi", tosafot: "Tosafot", pasuk: "Pasuk", onkelos: "Onkelos", other: "Ramban · Ibn Ezra · Sforno", main: "" };
  function englishHtml(page) {
    const order = ["gemara", "pasuk", "main", "onkelos", "rashi", "tosafot", "other"].filter((k) => page.streams[k]?.length);
    return `<div class="en-page"><div class="en-head">${esc(page.sub || "")}</div>${order.map((k) => {
      const paras = []; let cur = null;
      page.streams[k].forEach((p, i) => {
        if (!cur || cur.key !== p.key) paras.push(cur = { key: p.key, src: p.src, items: [] });
        const t = p.literal || stripTags(p.html || "");
        cur.items.push(`<span class="enp" data-s="${k}" data-i="${i}">${t ? esc(t) : `<span class="g">${esc(p.he)}</span>`}</span>`);
      });
      return `<section class="en-sec">${STREAM_NAME[k] ? `<h4>${STREAM_NAME[k]}</h4>` : ""}${paras.map((x) => `<p>${k === "other" && x.src ? `<b>${esc(x.src)}.</b> ` : ""}${x.items.join(" ")}</p>`).join("")}</section>`;
    }).join("")}</div>`;
  }

  // ---------- the one-phrase translation bar ----------
  function showPhrase() {
    if (state.view === "reader") syncHash();
    if (state.unit === "select") { const lf = document.querySelector(".leaf:not(.turning)"); lf?.querySelectorAll(".hl").forEach((x) => x.classList.remove("hl")); const tt = document.querySelector(".ttext"); if (tt && !window.getSelection()?.toString()) tt.innerHTML = `<span class="g">Select any words on the page.</span>`; return; }
    const list = currentStream();
    const leaf = document.querySelector(".leaf:not(.turning)");
    if (!leaf) return;
    leaf.querySelectorAll(".hl").forEach((w) => w.classList.remove("hl"));
    leaf.querySelector(`.enp[data-s="${state.stream}"][data-i="${state.idx}"]`)?.classList.add("hl");
    state.word = null;
    const p = list[state.idx];
    let first = null;
    const wordMode = state.unit === "word" && p;
    if (wordMode) state.wi = Math.max(0, Math.min(state.wi, p.to - p.from - 1));
    if (p) for (let i = wordMode ? p.from + state.wi : p.from; i < (wordMode ? p.from + state.wi + 1 : p.to); i++) {
      const w = leaf.querySelector(`.w[data-w="${p.key}:${i}"]`);
      if (!w) continue;
      w.classList.add("hl"); first ||= w;
      const gap = w.nextElementSibling;
      if (i < p.to - 1 && gap?.classList.contains("gap")) gap.classList.add("hl");
    }
    const enp = leaf.querySelector(".enp.hl"); if (enp) enp.scrollIntoView({ block: "nearest", behavior: "smooth" });
    if (first) {
      const sc = document.querySelector(".leaf-scroll"), r = first.getBoundingClientRect(), sr = sc.getBoundingClientRect();
      if (r.top < sr.top + 20 || r.bottom > sr.bottom - 20) sc.scrollBy({ top: r.top - sr.top - sr.height * 0.35, behavior: "smooth" });
    }
    const t = document.querySelector(".ttext");
    if (wordMode && first && t) return showWordMeaning(first, p, t);
    if (!t) return;
    t.style.fontSize = 20 * state.tSize + "px";
    const heBox = document.querySelector(".gl-he"), src = document.querySelector(".gl-src"), pos = document.querySelector(".gl-pos");
    if (heBox) heBox.textContent = p ? p.he : "";
    if (src) src.textContent = p ? ({ Gemara: "Gemara", Pasuk: "Pasuk", Text: "" }[p.src] ?? p.src) : "";
    if (pos) pos.textContent = p ? `${state.idx + 1} / ${list.length}` : "";
    const ed = document.querySelector(".gl-ed"); if (ed) ed.hidden = !p?.edited;
    if (state.connScope === "line" && document.querySelector(".sheet.conn")) showCommentaries("line");
    if (!p) { t.innerHTML = ""; return; }
    const label = "";
    let body;
    if (state.tLang === "he") body = `<span class="he" dir="rtl">${esc(p.he)}</span>`;
    else if (state.level === 0) body = "";
    else if (p.ws && state.level === 1) {
      // Literal: only the translator's literal (bold) words, the translation of the Hebrew itself; none of the explanation.
      // One plain ink, no grey notes.
      const lit = p.ws.filter((x) => x.b).map((x) => x.w).join(" ");
      body = esc(lit || p.literal || p.text || "");
    }
    else if (p.ws && state.level === 2) {
      // literal words plus short glosses (up to four words); longer explanation is left out
      const runs = []; p.ws.forEach((t) => { const r = runs[runs.length - 1]; if (r && r.b === t.b) r.ws.push(t); else runs.push({ b: t.b, ws: [t] }); });
      body = phraseHtml(runs.filter((r) => r.b || r.ws.length <= 8).flatMap((r) => r.ws));
    } else body = p.html || "";
    t.classList.remove("open");
    t.innerHTML = body ? `${label}${body}` : state.level === 0 ? `<span class="g">Translation off</span>` : `<span class="g">${translator.pending ? "Translating…" : ""}</span>`;
    if (!body && state.level !== 0) translator.request();
    t.onclick = () => t.classList.toggle("open");
  }

  // tags are kept per page in this browser: { "key:index": color }
  const tagKey = () => "tags:" + state.book.pages[state.book.page].id;
  function setTag(words, color) {
    const tags = store.get(tagKey(), {});
    const allSame = words.every((w) => tags[w.dataset.w] === color);
    words.forEach((w) => { if (!color || allSame) delete tags[w.dataset.w]; else tags[w.dataset.w] = color; });
    store.set(tagKey(), tags);
    paintUserTags(document.querySelector(".leaf:not(.turning)"));
  }
  function paintUserTags(root) {
    if (!root) return;
    const tags = store.get(tagKey(), {});
    root.querySelectorAll(".w[data-w]").forEach((w) => {
      const c = tags[w.dataset.w]; w.classList.toggle("ut", !!c); if (c) w.style.setProperty("--ut", c); else w.style.removeProperty("--ut");
      // join the band across the space when the next word has the same tag
      const gap = w.nextElementSibling?.classList.contains("gap") ? w.nextElementSibling : null;
      const nx = gap?.nextElementSibling, same = c && nx?.dataset?.w && tags[nx.dataset.w] === c;
      if (gap) { gap.classList.toggle("ut", !!same); if (same) gap.style.setProperty("--ut", c); else gap.style.removeProperty("--ut"); }
    });
  }
  function tagPhrase(color) {
    const p = currentStream()[state.idx]; if (!p) return;
    const leaf = document.querySelector(".leaf:not(.turning)");
    const words = [];
    for (let i = p.from; i < p.to; i++) { const w = leaf.querySelector(`.w[data-w="${p.key}:${i}"]`); if (w) words.push(w); }
    setTag(words, color);
  }

  function step(d) {
    const list = currentStream();
    if (state.unit === "word" && list[state.idx]) {
      const p = list[state.idx], len = p.to - p.from, w = state.wi + d;
      if (w >= 0 && w < len) { state.wi = w; showPhrase(); return; }
      const n = state.idx + d;
      if (n >= 0 && n < list.length) { state.idx = n; state.wi = d > 0 ? 0 : list[n].to - list[n].from - 1; showPhrase(); return; }
      state.wi = 0;
    }
    const n = state.idx + d;
    if (n >= 0 && n < list.length) { state.idx = n; showPhrase(); return; }
    if (d > 0 && state.book.page < state.book.pages.length - 1) turnPage(1, true);
    else if (d < 0 && state.book.page > 0) turnPage(-1, true, true);
  }

  async function turnPage(d, keepStream, toEnd, slid) {
    const b = state.book;
    if (b.page + d >= b.pages.length && !(await extend(1))) { toast(b.next ? "Couldn't load the next page." : "End of this sefer."); return; }
    if (b.page + d < 0 && !(await extend(-1))) { toast(b.prev ? "Couldn't load the previous page." : "This is the first page."); return; }
    const np = b.page + d;
    const old = document.querySelector(".leaf");
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ghost = old && !slid && !calm ? old.cloneNode(true) : null;
    b.page = np;
    const page = b.pages[np];
    if (!keepStream || !page.streams[state.stream]?.length) state.stream = Object.keys(page.streams).find((k) => page.streams[k].length) || "main";
    state.idx = toEnd ? Math.max(0, (page.streams[state.stream] || []).length - 1) : 0;
    const fresh = readerView();
    document.querySelector(".reader").replaceWith(fresh);
    if (slid && !calm) fresh.querySelector(".leaf-box")?.animate([{ transform: `translate3d(${-d * 28}%,0,0)`, opacity: 0.2 }, { transform: "translate3d(0,0,0)", opacity: 1 }], { duration: 240, easing: "cubic-bezier(.2,.7,.2,1)" });
    if (ghost) {
      ghost.classList.add("turning");
      fresh.querySelector(".leaf-box").appendChild(ghost);
      ghost.style.transformOrigin = d > 0 ? "100% 50%" : "0% 50%";
      ghost.animate([
        { transform: `${ghost.style.zoom ? "" : `scale(${fit.scale}) `}perspective(2400px) rotateY(0deg)`, opacity: 1 },
        { transform: `${ghost.style.zoom ? "" : `scale(${fit.scale}) `}perspective(2400px) rotateY(${d > 0 ? 95 : -95}deg)`, opacity: 0.1 },
      ], { duration: 480, easing: "cubic-bezier(.3,.1,.2,1)", fill: "forwards" }).onfinish = () => ghost.remove();
    }
    if (d > 0) prefetch(1);
  }

  // ---------- Connections: Rishonim, Acharonim, halachah and parallels for this line ----------
  const ON_PAGE = /^(Rashi|Tosafot|Steinsaltz|Abraham Cohen|Jastrow|A Dictionary of the Talmud|Ben Yehuda Dictionary|Sefer HeArukh|Introductions to|Mevo HaTalmud|Gilyon HaShas)/;
  const NAMES = { "Chidushei Halachot": "Maharsha", "Chidushei Agadot": "Maharsha (Aggados)", "Reshimot Shiurim": "Rav Soloveitchik · Reshimos Shiurim", "Penei Yehoshua": "Pnei Yehoshua", "Tzelach": "Tzlach", "Shita Mekubetzet": "Shitah Mekubetzes", "Chiddushei Rabbi Akiva Eiger": "Rabbi Akiva Eiger", "Ra'ah": "Ra'ah", "HaMaor": "Ba'al HaMaor" };
  function classify(l) {
    if (ON_PAGE.test(l.t)) return null;
    if (l.cat === "Halakhah" || /^(Mishneh Torah|Shulchan Arukh|Tur)\b/.test(l.t) || / on (Mishneh Torah|Shulchan Arukh)/.test(l.t) || /^(Biur Halacha|Beur HaGra|Be'er HaGolah|Eliyah Rabbah|Machatzit HaShekel|Prisha|Kessef Mishneh|Maggid Mishneh|Migdal Oz|Arukh HaShulchan)/.test(l.t)) return "halachah";
    if (l.cat === "Tanakh") return "tanach";
    if (["Mishnah", "Tosefta", "Talmud", "Midrash"].includes(l.cat)) return "parallels";
    if (["Chasidut", "Musar", "Kabbalah", "Jewish Thought"].includes(l.cat)) return "thought";
    if (l.cat === "Reference" || l.cat === "Essay" || l.cat === "Guides") return null;
    return l.y != null && l.y < 1500 ? "rishonim" : "acharonim";
  }
  const GROUPS = [["rishonim", "Rishonim", "ראשונים"], ["acharonim", "Acharonim", "אחרונים"], ["halachah", "Halachah · Rambam, Tur, Shulchan Aruch", "הלכה"], ["parallels", "Parallel sugyos · Mishnah, Tosefta, Midrash", "מקבילות"], ["tanach", "Pesukim quoted", "פסוקים"], ["thought", "Machshavah, Mussar, Chassidus", "מחשבה ומוסר"]];
  function connectionsFor(page, seg) {
    const lists = seg == null ? Object.values(page.links2 || {}).flat() : (page.links2 || {})[String(seg)] || [];
    const by = {}; const seen = new Set();
    lists.forEach((l) => {
      const g = classify(l); if (!g || seen.has(l.ref)) return; seen.add(l.ref);
      const name = NAMES[l.t] || l.t.replace(/ on (Berakhot|Shabbat|Megillah|Pesachim|Taanit|Gittin|Eruvin|Yevamot|Zevachim|Menachot)$/, " ($1)");
      ((by[g] ||= {})[name] ||= { he: l.he, y: l.y, refs: [] }).refs.push(l);
    });
    return by;
  }
  function countConnections(page) { return Object.values(connectionsFor(page, null)).reduce((a, g) => a + Object.values(g).reduce((b, x) => b + x.refs.length, 0), 0); }
  function showCommentaries(scope) {
    document.querySelector(".sheet")?.remove();
    if (scope === "close") return;
    const page = state.book.pages[state.book.page];
    const p = currentStream()[state.idx];
    if (page.kind !== "daf") return showMeforshim(page, scope);
    const whole = scope === "amud" || !p;
    state.connScope = whole ? "amud" : "line";
    const by = connectionsFor(page, whole ? null : p.seg);
    const total = Object.values(by).reduce((a, g) => a + Object.values(g).reduce((b, x) => b + x.refs.length, 0), 0);
    const sheet = h(`<aside class="sheet conn" aria-label="Connections">
      <div class="sheet-h"><h3>Connections</h3><span class="sp"></span><button class="mk-ic" data-close aria-label="Close">${ICON.close || "×"}</button></div>
      <div class="scope"><button class="${whole ? "" : "on"}" data-scope="line">This line</button><button class="${whole ? "on" : ""}" data-scope="amud">Whole amud</button></div>
      <div class="conn-search"><input type="search" class="conn-q" placeholder="Search commentators and sources" aria-label="Search commentators and sources" autocomplete="off"></div>
      <div class="sheet-b">
        ${!whole && p ? `<div class="conn-line he">${esc(p.he)}</div>` : ""}
        <div class="sub">${total} sources</div>
        ${GROUPS.filter(([g]) => by[g]).map(([g, en, he]) => {
          const books = Object.entries(by[g]).sort((a, b) => (a[1].y ?? 3000) - (b[1].y ?? 3000));
          const n = books.reduce((a, [, x]) => a + x.refs.length, 0);
          return `<div class="cgroup"><div class="cg-h"><span class="he">${he}</span><strong>${esc(en)}</strong><span class="n">${n}</span></div>
            ${books.map(([name, x]) => `<details class="book"><summary><span>${esc(name)}</span><span class="he">${esc(x.he)}</span><span class="n">${x.refs.length}</span></summary>
              ${x.refs.map((l) => `<button class="ref" data-src-ref="${esc(l.ref)}"><span class="he">${esc(l.heRef)}</span><span>${esc(l.ref)}</span></button>`).join("")}</details>`).join("")}
          </div>`;
        }).join("") || `<p class="sub">No connections for this line.</p>`}
      </div></aside>`);
    sheet.addEventListener("click", (e) => {
      const rf = e.target.closest("[data-src-ref]"); if (rf) { openSource(rf.dataset.srcRef); return; }
      if (e.target.closest("[data-close]")) { state.connScope = null; showCommentaries("close"); }
      const sc = e.target.closest("[data-scope]"); if (sc) showCommentaries(sc.dataset.scope);
    });
    connSearch(sheet);
    document.querySelector(".mk-stage").appendChild(sheet);
  }
  // filter the open sheet by commentator or source name (English or Hebrew, nikud ignored)
  function connSearch(sheet) {
    const q = $(".conn-q", sheet); if (!q) return;
    const norm = (x) => String(x).toLowerCase().replace(NIKUD, "").replace(/[״"׳'’.,:()]/g, "");
    q.value = state.connQ || "";
    const run = () => {
      const v = norm(q.value.trim()); state.connQ = q.value;
      sheet.querySelectorAll(".cgroup").forEach((g) => {
        let any = false;
        g.querySelectorAll("details.book, .item").forEach((b) => {
          const head = norm((b.querySelector("summary") || b).textContent), hitRefs = v && b.tagName === "DETAILS" ? [...b.querySelectorAll(".ref")].filter((r) => norm(r.textContent).includes(v)) : [];
          const show = !v || head.includes(v) || hitRefs.length > 0 || (b.tagName !== "DETAILS" && norm(g.querySelector(".cg-h")?.textContent || "").includes(v));
          b.hidden = !show; if (show) any = true;
          if (b.tagName === "DETAILS") { b.open = !!v && !head.includes(v) && hitRefs.length > 0; b.querySelectorAll(".ref").forEach((r) => (r.hidden = !!v && !head.includes(v) && !norm(r.textContent).includes(v) && hitRefs.length > 0)); }
        });
        g.hidden = !any;
      });
      const none = sheet.querySelector(".conn-none"); if (none) none.remove();
      if (v && ![...sheet.querySelectorAll(".cgroup")].some((g) => !g.hidden)) $(".sheet-b", sheet).insertAdjacentHTML("beforeend", `<p class="sub conn-none">Nothing here matches “${esc(q.value)}”.</p>`);
    };
    q.addEventListener("input", run); if (q.value) run();
  }
  async function openSource(ref) {
    let t = (state.book.pages[state.book.page].conntext || {})[ref];
    if (!t) {
      try { const g = await stext(ref); t = { he: stripTags(flat(g.he).join(" ")).slice(0, 3000), en: stripTags(flat(g.en).join(" ")).slice(0, 3000), heRef: g.heRef, t: g.indexTitle }; }
      catch { t = null; }
    }
    document.querySelector(".src-pane")?.remove();
    const page = state.book.pages[state.book.page];
    const pane = h(`<section class="src-pane" aria-label="${esc(ref)}">
      <div class="crumbs"><button data-back>‹ ${esc(page.sub)}</button><span>›</span><span>${esc(t?.t || ref)}</span><span class="sp"></span><button class="mk-ic" data-back aria-label="Close">${ICON.close || "×"}</button></div>
      <div class="src-leaf">
        <div class="src-head he">${esc(t?.heRef || ref)}</div>
        <div class="src-en-title">${esc(ref)}</div>
        ${t?.he ? `<div class="src-he">${esc(t.he)}${t.he.length >= 2400 ? " …" : ""}</div>` : `<p class="sub">This source opens from the full library in the app.</p>`}
        ${t?.en ? `<div class="src-en">${esc(t.en)}${t.en.length >= 2400 ? " …" : ""}</div>` : ""}
      </div>
      <div class="src-acts"><button class="btn-red" data-save>Save to source sheet</button></div>
    </section>`);
    pane.addEventListener("click", (e) => {
      if (e.target.closest("[data-back]")) pane.remove();
      if (e.target.closest("[data-save]")) { const list = store.get("sheet", []); if (!list.includes(ref)) list.push(ref); store.set("sheet", list); toast(`Saved to your source sheet (${list.length} sources).`); }
    });
    document.querySelector(".mk-stage").appendChild(pane);
  }

  // Chumash: Merkava-style list of the meforshim on this page
  // Commentaries on the current pasuk (they follow the reader pasuk by pasuk), or the whole page
  function showMeforshim(page, scope) {
    const names = { rashi: "רש״י · Rashi", onkelos: "אונקלוס · Onkelos", other: "רמב״ן · אבן עזרא · ספורנו" };
    const p = currentStream()[state.idx];
    const whole = scope === "amud" || !p;
    state.connScope = whole ? "amud" : "line";
    const v = p?.seg;
    const groups = Object.entries(page.streams).filter(([k]) => k !== "pasuk" && k !== "main")
      .map(([k, l]) => [k, l.map((x, i) => [x, i]).filter(([x]) => whole || x.seg === v)]).filter(([, l]) => l.length);
    const sheet = h(`<aside class="sheet conn" aria-label="Commentaries">
      <div class="sheet-h"><h3>Commentaries</h3><span class="sp"></span><button class="mk-ic" data-close aria-label="Close">${ICON.close || "×"}</button></div>
      <div class="scope"><button class="${whole ? "" : "on"}" data-scope="line">This pasuk</button><button class="${whole ? "on" : ""}" data-scope="amud">Whole page</button></div>
      <div class="conn-search"><input type="search" class="conn-q" placeholder="Search commentators and sources" aria-label="Search commentators and sources" autocomplete="off"></div>
      <div class="sheet-b">
        ${!whole && v != null ? `<div class="conn-line he">פסוק ${hebNum(v + 1)}</div>` : ""}
        ${groups.length ? groups.map(([k, l]) => `<div class="cgroup"><div class="cg-h"><strong>${names[k] || k}</strong><span class="n">${l.length}</span></div>${l.map(([x, i]) => `<button class="item ${state.stream === k && state.idx === i ? "on" : ""}" data-s="${k}" data-i="${i}"><span class="he">${esc((x.dh || x.he).split(" ").slice(0, 8).join(" "))}</span><span>${k === "other" ? esc(x.src) : ""}</span></button>`).join("")}</div>`).join("") : `<p class="sub">No commentary on this pasuk.</p>`}
        <div class="more-mef"><p class="sub">Loading more meforshim…</p></div>
      </div></aside>`);
    sheet.addEventListener("click", (e) => {
      if (e.target.closest("[data-close]")) { state.connScope = null; sheet.remove(); }
      const sc = e.target.closest("[data-scope]"); if (sc) { showCommentaries(sc.dataset.scope); return; }
      const rf = e.target.closest("[data-src-ref]"); if (rf) { openSource(rf.dataset.srcRef); return; }
      const it = e.target.closest(".item"); if (it) { state.stream = it.dataset.s; state.idx = +it.dataset.i; showPhrase(); }
    });
    connSearch(sheet);
    moreMeforshim(sheet, page, whole ? null : v);
    document.querySelector(".mk-stage").appendChild(sheet);
  }

  // ---------- ink (Apple Pencil writes; fingers turn pages and tap phrases) ----------
  const ink = (() => {
    let canvas, ctx, pageId, strokes = [], redo = [], cur = null, dpr = 1;
    const key = () => "ink:" + pageId;
    function attach(c, id) {
      canvas = c; pageId = id; strokes = store.get(key(), []); redo = [];
      dpr = Math.min(3, (window.devicePixelRatio || 1) * Math.max(1, fit.scale));
      canvas.width = PAGE_W * dpr; canvas.height = PAGE_H * dpr;
      canvas.style.width = PAGE_W + "px"; canvas.style.height = PAGE_H + "px";
      ctx = canvas.getContext("2d");
      draw();
      canvas.addEventListener("pointerdown", down);
      canvas.addEventListener("pointermove", move);
      canvas.addEventListener("pointerup", up);
      canvas.addEventListener("pointercancel", up);
    }
    const toPage = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) / fit.scale, (e.clientY - r.top) / fit.scale, e.pressure || 0.5]; };
    const writes = (e) => state.pen && (e.pointerType === "pen" || e.pointerType === "mouse" || (e.pointerType === "touch" && state.fingerDraw)); // only with the annotate tool on
    let tap = null;
    function down(e) {
      if (!state.showInk) return passThrough(e);
      if (!writes(e)) { tap = { x: e.clientX, y: e.clientY, e }; return; }
      e.preventDefault(); canvas.setPointerCapture(e.pointerId);
      const tool = e.pointerType === "pen" && !state.pen ? "pen" : state.tool;
      if (tool === "eraser") { cur = { erase: true }; eraseAt(toPage(e)); return; }
      cur = { tool, color: state.color, pts: [toPage(e)] };
    }
    function move(e) {
      if (!cur) return;
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      if (cur.erase) { evs.forEach((x) => eraseAt(toPage(x))); return; }
      evs.forEach((x) => cur.pts.push(toPage(x)));
      draw(); stroke(cur);
    }
    function up(e) {
      if (tap) { const t = tap; tap = null; if (Math.hypot(e.clientX - t.x, e.clientY - t.y) < 10) passThrough(e); return; }
      if (!cur) return;
      if (!cur.erase && cur.pts.length > 1) { strokes.push(cur); redo = []; }
      cur = null; store.set(key(), strokes); draw();
    }
    // a finger tap on the page reaches the word underneath
    let lastTap = { t: 0, x: 0, y: 0 };
    function passThrough(e) {
      canvas.style.pointerEvents = "none";
      const under = document.elementFromPoint(e.clientX, e.clientY);
      canvas.style.pointerEvents = "";
      const now = performance.now();
      const dbl = now - lastTap.t < 350 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 24;
      lastTap = dbl ? { t: 0, x: 0, y: 0 } : { t: now, x: e.clientX, y: e.clientY };
      if (dbl) under?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      else under?.click();
    }
    function eraseAt([x, y]) {
      const before = strokes.length;
      strokes = strokes.filter((s) => !s.pts.some(([px, py]) => Math.hypot(px - x, py - y) < 9));
      if (strokes.length !== before) { store.set(key(), strokes); draw(); }
    }
    function stroke(s) {
      const hl = s.tool === "highlighter";
      ctx.save(); ctx.scale(dpr, dpr);
      ctx.lineCap = hl ? "butt" : "round"; ctx.lineJoin = "round";
      ctx.strokeStyle = s.color; ctx.globalAlpha = hl ? 0.28 : 0.95;
      if (hl) ctx.globalCompositeOperation = "multiply";
      const p = s.pts;
      for (let i = 1; i < p.length; i++) {
        const [x0, y0, p0] = p[i - 1], [x1, y1, p1] = p[i];
        ctx.lineWidth = hl ? 14 : 0.7 + 2.6 * ((p0 + p1) / 2);
        ctx.beginPath();
        const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
        if (i === 1) ctx.moveTo(x0, y0); else { const [xa, ya] = p[i - 2]; ctx.moveTo((xa + x0) / 2, (ya + y0) / 2); }
        ctx.quadraticCurveTo(x0, y0, mx, my);
        if (i === p.length - 1) ctx.lineTo(x1, y1);
        ctx.stroke();
      }
      ctx.restore();
    }
    function draw() { if (!ctx) return; ctx.clearRect(0, 0, canvas.width, canvas.height); strokes.forEach(stroke); }
    function undo() { const s = strokes.pop(); if (s) { redo.push(s); store.set(key(), strokes); draw(); } }
    return { attach, undo };
  })();

  // ---------- admin: review suggested translations ----------
  function adminView() {
    const el = h(`<div class="home"><div class="home-in admin">
      <div class="find-top"><h2>Translation edits</h2><span class="sp"></span>
        <div class="seg-a">${["pending", "approved", "rejected"].map((s) => `<button data-st="${s}" class="${(state.adminSt || "pending") === s ? "on" : ""}">${s[0].toUpperCase() + s.slice(1)}</button>`).join("")}</div></div>
      <form class="goto adm-key" ${store.get("adminToken", "") ? "hidden" : ""}><input name="tok" type="password" placeholder="Admin token (printed when the server starts)" autocomplete="off"><button class="btn-red">Sign in</button></form>
      <div class="adm-list"><p class="sub">Loading…</p></div>
    </div></div>`);
    const list = $(".adm-list", el);
    const api = (path, opts = {}) => fetch(path, { ...opts, headers: { "Content-Type": "application/json", "X-Admin-Token": store.get("adminToken", ""), ...(opts.headers || {}) } });
    async function load() {
      if (!store.get("adminToken", "")) { list.innerHTML = `<p class="sub">Sign in to review edits.</p>`; return; }
      try {
        const r = await api(`/api/edits?status=${state.adminSt || "pending"}`);
        if (r.status === 403) { store.set("adminToken", ""); $(".adm-key", el).hidden = false; list.innerHTML = `<p class="sub">That token didn't work.</p>`; return; }
        const es = (await r.json()).edits.sort((a, b) => b.at - a.at);
        list.innerHTML = es.length ? es.map((e) => `<div class="adm-card" data-id="${e.id}">
          <div class="adm-top"><button class="adm-ref" data-ref="${esc(e.ref)}">${esc(e.ref)}</button><span class="t">${esc(e.by)} · ${new Date(e.at * 1000).toLocaleString()}</span></div>
          <div class="he adm-he" dir="rtl">${esc(e.he)}</div>
          <div class="adm-old"><span class="label">Was</span> ${esc(e.old) || "<i>none</i>"}</div>
          ${e.status === "pending" ? `<textarea rows="2">${esc(e.literal)}</textarea>` : `<div class="adm-new"><span class="label">Now</span> ${esc(e.literal)}</div>`}
          ${e.note ? `<div class="adm-note">“${esc(e.note)}”</div>` : ""}
          ${e.status === "pending" ? `<div class="adm-acts"><button class="btn-ghost" data-do="reject">Reject</button><button class="btn-red" data-do="approve">Approve</button></div>` : ""}
        </div>`).join("") : `<p class="sub">Nothing ${state.adminSt || "pending"}.</p>`;
      } catch { list.innerHTML = `<p class="sub">Couldn't reach the server (tools/serve.py).</p>`; }
    }
    $(".adm-key", el).addEventListener("submit", (e) => { e.preventDefault(); store.set("adminToken", e.target.tok.value.trim()); e.target.hidden = true; load(); });
    el.addEventListener("click", async (e) => {
      const st = e.target.closest("[data-st]");
      if (st) { state.adminSt = st.dataset.st; render(); return; }
      const ref = e.target.closest("[data-ref]");
      if (ref) return openRef(ref.dataset.ref);
      const d = e.target.closest("[data-do]"); if (!d) return;
      const card = d.closest(".adm-card"), lit = $("textarea", card)?.value.trim();
      const r = await api(`/api/edits/${card.dataset.id}/${d.dataset.do}`, { method: "POST", body: JSON.stringify({ literal: lit }) });
      if (r.ok) { card.remove(); edits.done.clear(); toast(d.dataset.do === "approve" ? "Approved; readers see it now." : "Rejected."); } else toast("That didn't go through.");
    });
    load();
    return el;
  }

  // ---------- small UI ----------
  function toast(msg, ms = 2600) {
    const t = h(`<div role="status" style="position:fixed;left:50%;bottom:calc(24px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:var(--surface);border:1px solid var(--line-2);color:var(--text);padding:10px 16px;border-radius:12px;z-index:60;font-size:14px;box-shadow:0 10px 30px rgba(0,0,0,.35)">${esc(msg)}</div>`);
    document.querySelectorAll("[data-toast]").forEach((x) => x.remove()); t.dataset.toast = ""; document.body.appendChild(t); setTimeout(() => t.remove(), ms);
  }
  function showLicenses() {
    const rows = [];
    const add = (k, what) => (DATA[k]?.versions || []).forEach((v) => rows.push([what + (v.lang === "en" ? " (English)" : " (Hebrew)"), v.title, v.license || "—"]));
    add("gemara_2a", "Talmud Bavli, Berakhot"); add("rashi_2a", "Rashi on Berakhot"); add("tosafot_2a", "Tosafot on Berakhot");
    add("gen28", "Bereshit"); add("onkelos28", "Onkelos"); add("rashi28", "Rashi on Bereshit"); add("ramban28", "Ramban"); add("ibnezra28", "Ibn Ezra"); add("sforno28", "Sforno");
    const m = h(`<div class="modal-bg"><div class="modal" role="dialog" aria-label="Sources and licenses">
      <h2>Sources and licenses</h2><p class="sub">All texts and translations come from Sefaria (sefaria.org). Each keeps its own license.</p>
      <div style="overflow-x:auto"><table><tr><th>Text</th><th>Edition</th><th>License</th></tr>${rows.map((r) => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join("")}</table></div>
      <p class="sub">Fonts: Mekorot-Vilna (Maxim Iorsh, GPL), Mekorot-Rashi (from the Makor set, LPPL), Noto Serif Hebrew, Frank Ruhl Libre, Plus Jakarta Sans (SIL Open Font License). Daf layout in this preview: daf-renderer (MIT). Calendar: Sefaria.</p>
      <button class="btn-red" data-close style="height:40px">Done</button></div></div>`);
    m.addEventListener("click", (e) => { if (e.target === m || e.target.closest("[data-close]")) m.remove(); });
    document.body.appendChild(m);
  }

  // keyboard: arrows step phrases, page keys turn pages
  document.addEventListener("keydown", (e) => {
    if (state.view !== "reader" || e.target.closest?.("input")) return;
    // a Hebrew book reads right to left: ← is the next phrase, → the previous one
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); step(1); }
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); step(-1); }
    if (e.key === "PageDown") turnPage(1);
    if (e.key === "PageUp") turnPage(-1);
    if (e.key === "Escape") document.querySelector(".sheet")?.remove();
  });
  let rt; window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => state.view === "reader" && render(), 200); });

  // ---------- saved texts ----------
  const curRef = () => { const pg = state.book?.pages[state.book.page]; return { ref: (pg?.sub || "").replace(/[–-]\d+(:\d+)?$/, ""), title: pg?.title || "", sub: pg?.sub || "" }; };
  const isSaved = () => store.get("saved", []).some((x) => x.ref === curRef().ref);
  function toggleSaved() {
    const c = curRef(), list = store.get("saved", []);
    if (list.some((x) => x.ref === c.ref)) { store.set("saved", list.filter((x) => x.ref !== c.ref)); toast("Removed from Saved"); }
    else { store.set("saved", [c, ...list].slice(0, 200)); toast(cloud.user ? "Saved to your account" : "Saved on this device · sign in to keep it everywhere", 2200); }
  }

  // ---------- Zemanim (Hebcal) ----------
  const ZMANIM = [["alotHaShachar", "עלות השחר", "Dawn (Alos)"], ["misheyakir", "משיכיר", "Earliest tallis & tefillin"], ["sunrise", "הנץ החמה", "Sunrise"],
    ["sofZmanShmaMGA", "סוף זמן ק״ש · מג״א", "Latest Shema (Magen Avraham)"], ["sofZmanShma", "סוף זמן ק״ש · גר״א", "Latest Shema (Gra)"],
    ["sofZmanTfillaMGA", "סוף זמן תפילה · מג״א", "Latest Shacharis (Magen Avraham)"], ["sofZmanTfilla", "סוף זמן תפילה · גר״א", "Latest Shacharis (Gra)"],
    ["chatzot", "חצות", "Midday"], ["minchaGedola", "מנחה גדולה", "Earliest Mincha"], ["minchaKetana", "מנחה קטנה", "Mincha Ketana"],
    ["plagHaMincha", "פלג המנחה", "Plag HaMincha"], ["sunset", "שקיעה", "Sunset"], ["tzeit7083deg", "צאת הכוכבים", "Nightfall (3 stars)"], ["tzeit72min", "צאת · ר״ת", "Rabbeinu Tam (72 min)"]];
  const ZM_CITIES = [["Jerusalem", { lat: 31.778, lon: 35.235, tzid: "Asia/Jerusalem" }], ["Bnei Brak", { lat: 32.084, lon: 34.834, tzid: "Asia/Jerusalem" }],
    ["Brooklyn", { zip: "11230" }], ["Lakewood", { zip: "08701" }], ["Teaneck", { zip: "07666" }], ["Five Towns", { zip: "11516" }], ["Monsey", { zip: "10952" }],
    ["Baltimore", { zip: "21215" }], ["Chicago", { zip: "60645" }], ["Los Angeles", { zip: "90035" }], ["Miami Beach", { zip: "33139" }],
    ["London", { lat: 51.5074, lon: -0.1278, tzid: "Europe/London" }], ["Toronto", { lat: 43.6532, lon: -79.3832, tzid: "America/Toronto" }]];
  const zmQuery = (l) => (l.zip ? `zip=${enc(l.zip)}` : `latitude=${l.lat}&longitude=${l.lon}&tzid=${enc(l.tzid)}`);
  const hhmm = (iso) => { const m = /T(\d\d):(\d\d)/.exec(iso || ""); if (!m) return "–"; const h = +m[1]; return `${h % 12 || 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`; };
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  function showZmanim() {
    document.querySelector(".zm-bg")?.remove();
    let day = new Date();
    const m = h(`<div class="modal-bg zm-bg"><div class="modal zm" role="dialog" aria-label="Zemanim">
      <div class="zm-h"><h2>Zemanim <span class="he">זמנים</span></h2><button class="mk-ic" data-close aria-label="Close">${ICON.close || "×"}</button></div>
      <div class="zm-body"></div></div></div>`);
    const body = $(".zm-body", m);
    const picker = (msg) => {
      body.innerHTML = `${msg ? `<p class="sub">${esc(msg)}</p>` : ""}
        <button class="btn-red zm-geo" data-geo>Use my location</button>
        <form class="goto zm-zip"><input name="zip" inputmode="numeric" maxlength="5" placeholder="US ZIP code" aria-label="ZIP code"><button class="btn-red" type="submit">Set</button></form>
        <div class="s-chips">${ZM_CITIES.map(([n], i) => `<button data-city="${i}">${esc(n)}</button>`).join("")}</div>`;
    };
    const setLoc = (l) => { store.set("zmanLoc", l); load(); };
    async function load() {
      const loc = store.get("zmanLoc", null);
      if (!loc) return picker("Where are you? Zemanim depend on your location.");
      body.innerHTML = `<p class="sub">Loading…</p>`;
      try {
        const q = zmQuery(loc), date = ymd(day);
        const [z, sh] = await Promise.all([fetch(`https://www.hebcal.com/zmanim?cfg=json&${q}&date=${date}`).then((r) => r.json()),
          fetch(`https://www.hebcal.com/shabbat?cfg=json&${q}&M=on&gy=${day.getFullYear()}&gm=${day.getMonth() + 1}&gd=${day.getDate()}`).then((r) => r.json()).catch(() => null)]);
        if (!z.times) throw new Error(z.error || "no times");
        const now = new Date(), isToday = ymd(now) === date;
        const next = isToday ? ZMANIM.find(([k]) => z.times[k] && new Date(z.times[k]) > now)?.[0] : null;
        let heDate = ""; try { heDate = new Intl.DateTimeFormat("he-u-ca-hebrew", { day: "numeric", month: "long" }).format(day); } catch { /* old browser */ }
        const shab = (sh?.items || []).filter((i) => i.category === "candles" || i.category === "havdalah");
        body.innerHTML = `
          <div class="zm-loc"><span>${esc(loc.name || z.location?.title || "")}</span><button class="linkish" data-change>Change</button></div>
          <div class="zm-day"><button class="mk-ic" data-day="-1" aria-label="Previous day">‹</button>
            <div><strong>${day.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</strong><span class="he">${esc(heDate)}</span></div>
            <button class="mk-ic" data-day="1" aria-label="Next day">›</button></div>
          <div class="zm-list">${ZMANIM.filter(([k]) => z.times[k]).map(([k, he, en]) => `<div class="zm-row ${k === next ? "next" : ""}"><span class="zm-en">${esc(en)}</span><span class="he">${he}</span><span class="zm-t">${hhmm(z.times[k])}</span></div>`).join("")}</div>
          ${shab.length ? `<div class="section-title zm-st">Shabbos</div><div class="zm-list">${shab.map((i) => `<div class="zm-row"><span class="zm-en">${i.category === "candles" ? "Candle lighting" : "Havdalah"} · ${new Date(i.date).toLocaleDateString(undefined, { weekday: "short" })}</span><span class="he">${i.category === "candles" ? "הדלקת נרות" : "הבדלה"}</span><span class="zm-t">${hhmm(i.date)}</span></div>`).join("")}</div>` : ""}
          <p class="footnote">Times from Hebcal.</p>`;
      } catch { picker("Couldn't get zemanim for that place. Try another."); }
    }
    m.addEventListener("click", (e) => {
      if (e.target === m || e.target.closest("[data-close]")) return m.remove();
      const d = e.target.closest("[data-day]"); if (d) { day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + +d.dataset.day); return load(); }
      if (e.target.closest("[data-change]")) return picker("");
      const c = e.target.closest("[data-city]"); if (c) { const [n, l] = ZM_CITIES[+c.dataset.city]; return setLoc({ ...l, name: n }); }
      if (e.target.closest("[data-geo]")) {
        if (!navigator.geolocation) return picker("Location isn't available on this device.");
        body.insertAdjacentHTML("afterbegin", `<p class="sub">Finding you…</p>`);
        navigator.geolocation.getCurrentPosition((p) => setLoc({ lat: +p.coords.latitude.toFixed(4), lon: +p.coords.longitude.toFixed(4), tzid: Intl.DateTimeFormat().resolvedOptions().timeZone, name: "My location" }),
          () => picker("Location was blocked. Pick a city or enter a ZIP code."), { timeout: 10000, maximumAge: 3600000 });
      }
    });
    m.addEventListener("submit", (e) => { e.preventDefault(); const z = String(new FormData(e.target).get("zip") || "").trim(); if (/^\d{5}$/.test(z)) setLoc({ zip: z }); });
    document.body.appendChild(m);
    load();
  }

  // ---------- every screen has its own address, so a refresh (or a shared link) lands on the same page ----------
  const enc = encodeURIComponent;
  function hashOf() {
    const v = state.view;
    if (v === "library") return "#/library" + (state.libPath?.length ? "/" + state.libPath.map(enc).join("/") : "");
    if (v === "toc") return "#/contents/" + enc(state.tocTitle || "");
    if (v === "topics") return "#/topics" + (state.topic ? "/" + enc(state.topic) : "");
    if (v === "search") return "#/search/" + enc(state.q || "") + (state.qCat ? "?in=" + enc(state.qCat) : "");
    if (v === "admin") return "#admin";
    if (v === "reader" && state.book) {
      const pg = state.book.pages[state.book.page];
      const ref = (pg?.sub || "").replace(/[–-]\d+(:\d+)?$/, "");
      return ref ? "#/read/" + enc(ref) + "?at=" + enc(`${state.stream}.${state.idx}`) : "#/";
    }
    return "#/";
  }
  function syncHash() {
    const h = hashOf(); if (location.hash === h) return;
    const same = location.hash.split("?")[0] === h.split("?")[0];
    try { history[same ? "replaceState" : "pushState"](null, "", h); } catch { /* sandboxed */ }
  }
  async function applyHash() {
    const raw = location.hash.replace(/^#\/?/, ""), [path, query = ""] = raw.split("?");
    const parts = path.split("/").map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
    const qp = new URLSearchParams(query);
    if (raw === "admin") { state.view = "admin"; return render(); }
    if (parts[0] === "library") { state.view = "library"; state.libPath = parts.slice(1).filter(Boolean); return render(); }
    if (parts[0] === "contents" && parts[1]) { state.view = "toc"; state.tocTitle = parts[1]; return render(); }
    if (parts[0] === "topics") { state.view = "topics"; state.topic = parts[1] || ""; return render(); }
    if (parts[0] === "search" && parts[1]) { state.view = "search"; state.q = parts[1]; state.qCat = qp.get("in") || ""; return render(); }
    if (parts[0] === "read" && parts[1]) {
      const cur = state.book?.pages[state.book.page]?.sub || "";
      if (state.view !== "reader" || !cur.startsWith(parts[1])) await openRef(parts[1]);
      const [st, i] = (qp.get("at") || "").split(".");
      const list = state.book?.pages[state.book.page]?.streams?.[st];
      if (list && +i < list.length) { state.stream = st; state.idx = +i; showPhrase(); }
      return;
    }
    state.view = "home"; render();
  }
  window.addEventListener("popstate", () => applyHash());

  // iPad Safari ignores user-scalable=no: stop the pinch that zooms the whole site
  ["gesturestart", "gesturechange"].forEach((t) => document.addEventListener(t, (e) => e.preventDefault(), { passive: false }));

  // for checking line alignment from the console: __otzar.lines(hebrew, englishHtml)
  window.__otzar = { buildPhrases, heWords, kulpHtml, lines: (he, en, maxHe = 8, o = {}) => { const t = heWords(he); return buildPhrases(t, en, { maxHe, ...o }).map((p) => t.slice(p.from, p.to).join(" ").replace(NIKUD, "") + " = " + (p.literal || p.text)); } };

  // Retargetable one-axis spring. Position and velocity survive interruption.
  function fluidAxis(paint, start=0) {
    let x=start, v=0, target=start, id=0, last=0, done=null;
    const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
    function frame(t) {
      const dt=Math.min((t-last)/1000 || .016,.032);last=t;
      const k=440,c=42;
      v+=(-k*(x-target)-c*v)*dt;x+=v*dt;paint(x);
      if(Math.abs(v)<.2&&Math.abs(x-target)<.2){x=target;v=0;paint(x);id=0;const cb=done;done=null;cb?.();}
      else id=requestAnimationFrame(frame);
    }
    return { get value(){return x;}, get velocity(){return v;},
      hold(){cancelAnimationFrame(id);id=0;done=null;return x;},
      set(n){x=n;paint(x);},
      to(n,velocity=v,cb=null){target=n;v=velocity;done=cb;if(reduced()){cancelAnimationFrame(id);id=0;x=n;v=0;paint(x);done=null;cb?.();return;}if(!id){last=performance.now();id=requestAnimationFrame(frame);}}
    };
  }
  function installFluidPanels(){
    const observe=new MutationObserver(()=>{
      document.querySelectorAll('.sheet:not([data-fluid])').forEach(panel=>{
        panel.dataset.fluid='true';
        const mobile=matchMedia('(max-width: 700px)').matches;
        const trigger=document.activeElement;
        let scrim=null,closing=false;
        const head=panel.querySelector('.sheet-h');
        const grip=document.createElement('button');grip.className='sheet-grip';grip.type='button';grip.setAttribute('aria-label','Drag panel or press Escape to close');grip.innerHTML='<span></span>';
        if(mobile) panel.prepend(grip);
        panel.tabIndex=-1;panel.setAttribute('role',mobile?'dialog':'complementary');
        if(mobile){panel.setAttribute('aria-modal','true');scrim=document.createElement('div');scrim.className='panel-scrim';panel.before(scrim);}
        const dimension=()=>mobile?panel.clientHeight:panel.clientWidth;
        const axis=fluidAxis(n=>panel.style.transform=mobile?`translate3d(0,${n}px,0)`:`translate3d(${n}px,0,0)`,matchMedia('(prefers-reduced-motion: reduce)').matches?0:dimension());
        axis.to(0);
        function close(){if(closing)return;closing=true;axis.to(dimension(),axis.velocity,()=>{panel.remove();scrim?.remove();if(trigger?.isConnected)trigger.focus();});}
        scrim?.addEventListener('click',close);
        panel.addEventListener('click',e=>{if(e.target.closest('[data-close]')){e.preventDefault();e.stopImmediatePropagation();close();}},true);
        function key(e){if(!panel.isConnected){document.removeEventListener('keydown',key,true);return;}if(e.key==='Escape'){e.stopImmediatePropagation();e.preventDefault();close();}if(mobile&&e.key==='Tab'){const a=[...panel.querySelectorAll('button,input,select,textarea,a[href]')].filter(x=>!x.disabled&&x.getClientRects().length);const f=a[0],l=a[a.length-1];if(e.shiftKey&&(document.activeElement===f||document.activeElement===panel)){e.preventDefault();l?.focus();}else if(!e.shiftKey&&document.activeElement===l){e.preventDefault();f?.focus();}}}
        document.addEventListener('keydown',key,true);
        if(mobile)panel.focus({preventScroll:true});
        let drag=null;
        const handle=mobile?grip:head;
        handle.style.touchAction='none';
        handle.addEventListener('pointerdown',e=>{if(e.button!==0||e.target.closest('[data-close]'))return;closing=false;const current=axis.hold();drag={start:mobile?e.clientY:e.clientX,origin:current,active:false,history:[[performance.now(),current]]};handle.setPointerCapture(e.pointerId);});
        handle.addEventListener('pointermove',e=>{if(!drag)return;const delta=(mobile?e.clientY:e.clientX)-drag.start;if(!drag.active&&Math.abs(delta)<10)return;drag.active=true;let n=drag.origin+delta;const d=dimension();if(n<0)n=(n*d*.55)/(d+.55*Math.abs(n));if(n>d)n=d+((n-d)*d*.55)/(d+.55*Math.abs(n-d));axis.set(n);const t=performance.now();drag.history.push([t,n]);drag.history=drag.history.filter(([at])=>t-at<90);});
        function release(e,cancel=false){if(!drag)return;const d=drag;drag=null;if(!d.active){axis.to(0);return;}const hist=d.history;const first=hist[0],end=hist[hist.length-1];const v=(end[1]-first[1])/Math.max(.001,(end[0]-first[0])/1000);const projected=axis.value+(v/1000)*.998/(1-.998);if(!cancel&&projected>dimension()/2){closing=false;axis.to(dimension(),v,()=>{panel.remove();scrim?.remove();if(trigger?.isConnected)trigger.focus();});}else axis.to(0,cancel?0:v);}
        handle.addEventListener('pointerup',e=>release(e,false));handle.addEventListener('pointercancel',e=>release(e,true));
        const cleanup=new MutationObserver(()=>{if(!panel.isConnected){axis.hold();scrim?.remove();document.removeEventListener('keydown',key,true);cleanup.disconnect();}});cleanup.observe(document.getElementById('app'),{childList:true,subtree:true});
      });
      document.querySelectorAll('button[title]:not([aria-label])').forEach(b=>b.setAttribute('aria-label',b.title));
      document.querySelectorAll('[data-unit]').forEach(b=>{b.setAttribute('role','radio');b.setAttribute('aria-checked',String(b.classList.contains('on')));});
    });
    observe.observe(document.getElementById('app'),{childList:true,subtree:true});
  }

  // boot
  try { const pp = store.get("paper", ""); if (pp) document.documentElement.dataset.paper = pp; } catch { /* ignore */ }
  dafRendererReady = (document.fonts ? document.fonts.ready : Promise.resolve()).then(() =>
    Promise.all(["Mekorot Vilna", "Mekorot Rashi", "Frank Ruhl Libre", "Noto Rashi Hebrew"].map((f) => document.fonts?.load(`16px "${f}"`, "אבג")).filter(Boolean)));
  // the edit queue lives on tools/serve.py; a plain static host (Vercel) has none, so editing hides there
  fetch("/api/admin/check").then((r) => r.ok && r.headers.get("content-type")?.includes("json") ? (document.documentElement.dataset.edits = "on") : (edits.on = false)).catch(() => { edits.on = false; });
  installFluidPanels();
  applyUi();
  cloudInit();
  lexWait().then(applyHash);
})();
