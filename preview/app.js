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
      book: D.book, daf, perekNum: D.perek?.num || 0,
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
        // proportions measured on the Vilna scans (docs/daf-spec-arakhin-8a.md): Gemara 40% of the width, gutters ~3.5%,
        // commentary line pitch 88% of the Gemara's and letters ~81% of its size
        padding: { vertical: Math.max(10, Math.round(12 * scale)) + "px", horizontal: Math.max(17, Math.round(21 * scale)) + "px" },
        innerPadding: "4px", outerPadding: "4px",
        fontFamily: { main: "'Mekorot Vilna', 'Frank Ruhl Libre', serif", inner: "'Mekorot Rashi', 'Noto Rashi Hebrew', serif", outer: "'Mekorot Rashi', 'Noto Rashi Hebrew', serif" },
        direction: "rtl",
        fontSize: { main: (14 * scale).toFixed(2) + "px", side: (11.3 * scale).toFixed(2) + "px" },
        lineHeight: { main: (16.6 * scale).toFixed(2) + "px", side: (14.6 * scale).toFixed(2) + "px" },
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
    explain: false, settings: false, layout: store.get("layout", matchMedia("(max-width: 700px)").matches ? "readable" : "daf"), zoom: 1, tagMode: "all", unit: store.get("unit", "line"), glFold: store.get("glFold", false), wi: 0, mode: store.get("mode", store.get("translate", true) === false ? "he" : "both"), pendingTag: null, connScope: null, level: store.get("level", 1), autoTags: store.get("autoTags2", false), tLang: "en", tSize: 1,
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
      return { name: (nodes[i].heTitle || "").replace(/^פרק\s+/, ""), ord: `פרק ${ORD[i + 1] || hebNum(i + 1)}`, num: i + 1, ends };
    } catch { return null; }
  }

  // The Baal HaMaor comments on the Rif, so Sefaria links most of it to the Rif and only a little to the Gemara.
  // Follow the daf's own links to the Rif: each Rif passage's HaMaor comments go on the Gemara line that passage is linked to.
  // A comment whose Rif passage has no Gemara line on this daf is left out rather than guessed.
  const ON_RIF = /^HaMaor (HaGadol|HaKatan) on /;
  async function viaRif(links) {
    const segs = (r) => { const m = /:(\d+)(?:-(\d+))?$/.exec(r || ""); if (!m) return []; const a = +m[1], b = +(m[2] || a); return Array.from({ length: Math.max(0, b - a) + 1 }, (_, k) => a + k); };
    const rifToGem = new Map(), pages = new Set();
    (links || []).forEach((l) => {
      const m = /^(Rif .+? \d+[ab]):[\d-]+$/.exec(l.sourceRef || ""), g = /:(\d+)/.exec(l.anchorRef || "");
      if (!m || !g) return;
      pages.add(m[1]);
      segs(l.sourceRef).forEach((n) => { if (!rifToGem.has(m[1] + ":" + n)) rifToGem.set(m[1] + ":" + n, l.anchorRef.replace(/:(\d+).*$/, ":$1")); });
    });
    const lists = await Promise.all([...pages].slice(0, 4).map((pg) => opt(sget(`/api/links/${encodeURIComponent(pg)}?with_text=0`))));
    const out = [];
    lists.flat().forEach((l) => {
      if (!l || !ON_RIF.test(l.sourceRef || "")) return;
      const base = /^(Rif .+? \d+[ab])/.exec(l.anchorRef || "")?.[1]; if (!base) return;
      const at = segs(l.anchorRef).map((n) => rifToGem.get(base + ":" + n)).find(Boolean);
      if (at) out.push({ ...l, anchorRef: at });
    });
    return out;
  }

  async function loadDaf(book, daf) {
    const ref = `${book} ${daf}`;
    try {
      const [g, v, r, t, links, pg, pr, pt] = await Promise.all([
        stext(ref), opt(stext(ref, "William Davidson Edition - Vocalized Aramaic")),
        opt(stext("Rashi on " + ref, null, "best")), opt(stext("Tosafot on " + ref, null, "best")), opt(sget(`/api/links/${encodeURIComponent(ref)}?with_text=0`)),
        ourTranslation(ref), ourTranslation("Rashi on " + ref), ourTranslation("Tosafot on " + ref),
      ]);
      const [pk, rifLinked] = await Promise.all([perekOf(g.book || book, daf), opt(viaRif(links))]);
      return {
        book: g.book || book, daf, heBook: g.heBook, perek: pk, perekHe: pk ? `${pk.name} ${pk.ord}` : "",
        gem: { he: g.he, en: g.en, heLic: g.heLic, enLic: g.enLic }, voc: v?.he?.length ? v.he : g.he,
        rashi: r && { he: r.he, en: r.en }, tosafot: t && { he: t.he, en: t.en }, links2: linksBySeg((links || []).concat(rifLinked || [])),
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
    // Readable: the whole perek on one page (only its pesukim are shown); Sefer view: Mikraos Gedolos pages filled with meforshim
    const verses = buildChumashPages(D);
    const unitsPages = state.layout === "readable" ? [verses.flatMap((x) => x.units)] : paginateChumash(verses);
    const pages = unitsPages.map((units, i) => {
      const streams = { pasuk: [], onkelos: [], rashi: [], other: [] };
      units.forEach((u) => {
        if (u.type === "pasuk") streams.pasuk.push(...u.stream);
        else if (u.type === "onk") streams.onkelos.push(...u.stream);
        else if (u.com.place === "rashi") streams.rashi.push(...u.stream);
        else streams.other.push(...u.stream);
      });
      const vs = units.map((u) => u.v);
      return { id: `${D.book}-${D.chapter}-p${i}`.toLowerCase(), kind: "chumash", units, streams, title: `${D.heBook} ${hebNum(D.chapter)}`, sub: `${D.book} ${D.chapter}:${Math.min(...vs) + 1}${Math.max(...vs) > Math.min(...vs) ? "–" + (Math.max(...vs) + 1) : ""}`, short: state.layout === "readable" ? `${D.chapter}` : `${D.chapter}:${Math.min(...vs) + 1}`, license: D.lic };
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
      // a Gemara daf only for the masechta itself (Talmud › Bavli › Seder …); the Rif, the Baal HaMaor, the Rashba, Ritva,
      // Meiri… open as a plain sefer page of their own text, not dressed up as a Gemara daf
      if (top === "Talmud" && sub === "Bavli" && /^Seder /.test(g.categories[2] || "") && g.sections[0]) return { kind: "daf", book: g.book, sec: String(g.sections[0]) };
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
    const recent = store.get("recent", []).filter((x) => x.ref !== ref && x.sub !== pg.sub);
    store.set("recent", [{ ref, title: pg.title, sub: pg.sub }, ...recent].slice(0, 8));
    state.stream = Object.keys(pg.streams).find((k) => pg.streams[k].length) || "main";
    document.querySelectorAll("[data-toast]").forEach(n=>n.remove());
    state.idx = 0; state.explain = false; state.view = "reader";
    if (r.kind === "chumash" && state.stream === "pasuk") state.idx = Math.max(0, pg.streams.pasuk.findIndex((q) => q.seg === r.verse - 1));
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
  // the site's own line icons (drawn for Otzar Shalhevet; free to use on the web)
  const ICON = {
    globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/></svg>',
    user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></svg>',
    bookmark: '<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4z"/></svg>',
    clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    tag: '<svg viewBox="0 0 24 24"><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/></svg>',
    home: '<svg viewBox="0 0 24 24"><path d="M3 10.5 12 3l9 7.5V21H3z"/><path d="M9 21v-6h6v6"/></svg>',
    book: '<svg viewBox="0 0 24 24"><path d="M4 19.5V5a2 2 0 0 1 2-2h14v16H6a2 2 0 0 0-2 2z"/><path d="M8 7h8"/></svg>',
    pen: '<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z"/></svg>',
    lang: '<svg viewBox="0 0 24 24"><path d="M4 5h8M8 3v2m3.5 0c-1 4-4 7-7.5 8.5M6.5 9c1 2 3 3.5 5.5 4.5"/><path d="M13 21l4-9 4 9m-6.5-3h5"/></svg>',
    link: '<svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>',
    eye: '<svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    undo: '<svg viewBox="0 0 24 24"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
    moon: '<svg viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
    info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg>',
    left: '<svg viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></svg>',
    right: '<svg viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></svg>',
    up: '<svg viewBox="0 0 24 24"><path d="m6 15 6-6 6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>',
    more: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/></svg>',
    external: '<svg viewBox="0 0 24 24"><path d="M7 17 17 7"/><path d="M8 7h9v9"/></svg>',
    close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    kuntres: '<svg viewBox="0 0 24 24"><path d="M3 5.5c2.8-1.2 6-1.1 9 .8 3-1.9 6.2-2 9-.8v13c-2.8-1.2-6-1.1-9 .8-3-1.9-6.2-2-9-.8z"/><path d="M12 6.3v13"/></svg>',
    dict: '<svg viewBox="0 0 24 24"><path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3"/><circle cx="11.5" cy="9.5" r="2.6"/><path d="M13.4 11.4l2.3 2.3"/></svg>',
    chart: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 9.5h18M9.5 4v16"/></svg>',
  };

  function render() {
    const root = $("#app");
    root.innerHTML = "";
    const bar = h(`<header class="bar"><div class="pane-grip bar-grip" data-grip="bar" title="Drag to resize · double-click to collapse" aria-hidden="true"></div>
      <button class="brand" data-act="home" title="Home"><span class="mark">א</span><span class="name">Otzar Shalhevet</span><span class="brand-he">אוצר שלהבת</span></button>
      <span class="sp"></span>
      <button class="icon-btn" data-act="library">${ICON.book}<span class="lbl">${L("Library", "ספרייה")}</span></button>
      <button class="icon-btn acct-btn" data-act="account" title="${cloud.user ? "Account" : "Sign in with Google"}">${cloud.user?.photoURL ? `<img src="${esc(cloud.user.photoURL)}" alt="" referrerpolicy="no-referrer">` : ICON.user}<span class="lbl">${cloud.user ? esc((cloud.user.displayName || "Account").split(" ")[0]) : L("Sign in", "התחברות")}</span></button>
      <button class="icon-btn lang-btn" data-act="lang" title="Site language">${ICON.globe}<span class="lbl">${{ en: "English", he: "עברית", both: "Language" }[uiLang()]}</span></button>
      <button class="icon-btn" data-act="charts" title="My charts">${ICON.chart}<span class="lbl">${L("Charts", "תרשימים")}</span></button>
      <button class="icon-btn" data-act="kuntres" title="My sugyot">${ICON.kuntres}<span class="lbl">${L("Sugyot", "סוגיות")}</span></button>
      <button class="icon-btn" data-act="dict" title="Jastrow dictionary">${ICON.dict}<span class="lbl">${L("Dictionary", "מילון")}</span></button>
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
      if (a === "dict") showDictionary();
      if (a === "charts") showCharts();
      if (a === "kuntres") showKuntres();
      if (a === "account") accountMenu();
      if (a === "lang") { const order = ["both", "en", "he"]; store.set("ui", order[(order.indexOf(uiLang()) + 1) % 3]); applyUi(); render(); }
      if (a === "paper") { const d = document.documentElement; d.dataset.paper = d.dataset.paper === "dark" ? "" : "dark"; store.set("paper", d.dataset.paper); }
      if (a === "licenses") showLicenses();
    });
  }

  function homeView() {
    let heDate = "";
    try { heDate = new Intl.DateTimeFormat("he-u-ca-hebrew", { day: "numeric", month: "long", year: "numeric" }).format(new Date()); } catch { /* old browser */ }
    const recent = store.get("recent", []).map((x) => ({ ...x, sub: String(x.sub || "").replace(/(\d+):(\d+)–\2(?!\d)/, "$1:$2") })).filter((x, i, a) => a.findIndex((y) => y.sub === x.sub && y.title === x.title) === i);
    const shelves = (DATA.shelves || []).filter((s) => s.cat !== "Kabbalah"); // no Kabbalah on the site
    const el = h(`<div class="home"><div class="home-in home2">
      <header class="lib-head"><span class="lib-he" lang="he" dir="rtl">אוצר שלהבת</span><span class="lib-en">Otzar Shalhevet</span></header><section class="find">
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
        <div class="shelf-list">${shelves.map((s) => `<button class="shelf-row" data-shelf="${esc(s.cat)}"><span class="he">${SHELF_HE[s.cat] || ""}</span><span class="t">${esc(s.cat)}</span></button>`).join("")}</div>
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
      // works printed around another work (the Baal HaMaor, Milchemet Hashem, Nimukei Yosef on the Rif; those on the Rosh)
      // sit in Sefaria under "<work> › Commentary": show them on this shelf too, next to the work they comment on
      const lifted = [], liftedBooks = [];
      cats.forEach((c) => (c.contents || []).filter((x) => x.category === "Commentary").forEach((cm) => (cm.contents || []).forEach((x) => {
        if (x.category && (x.contents || []).length) lifted.push({ ...x, on: c.category, heOn: c.heCategory || "", path: [...path, c.category, "Commentary", x.category] });
        else if (x.title) liftedBooks.push({ ...x, on: c.category });
      })));
      inner.innerHTML = `
        <nav class="crumbs-l"><button data-lib="">${L("Library", "ספרייה")}</button>${path.map((c, i) => `<span>›</span><button data-lib="${esc(path.slice(0, i + 1).join("/"))}">${esc(c)}</button>`).join("")}</nav>
        <div class="greet"><h1>${here ? `${esc(here.category)} <span class="he">${esc(here.heCategory || "")}</span>` : L("The library", "הספרייה")}</h1></div>
        ${cats.length ? `<div class="shelves">${cats.map((c) => `<button class="shelf" data-lib="${esc([...path, c.category].join("/"))}"><span class="he">${esc(c.heCategory || SHELF_HE[c.category] || "")}</span><strong>${esc(c.category)}</strong></button>`).join("")}</div>` : ""}
        ${lifted.length ? `<h2 class="lib-sub">Printed with the ${[...new Set(lifted.map((x) => x.on))].map(esc).join(" and the ")}</h2><div class="shelves">${lifted.map((c) => `<button class="shelf" data-lib="${esc(c.path.join("/"))}"><span class="he">${esc(c.heCategory || "")}</span><strong>${esc(c.category)}</strong><small class="shelf-on">on the ${esc(c.on)}</small></button>`).join("")}</div>` : ""}
        ${books.length || liftedBooks.length ? `<div class="booklist">${books.concat(liftedBooks).map((b) => `<button class="bookrow" data-toc="${esc(b.title)}"><span class="he">${esc(b.heTitle || "")}</span><span class="t">${esc(b.title)}</span></button>`).join("")}</div>` : ""}`;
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
      const LK = t.links || {};
      const kids = (LK["displays-above"]?.links || []).filter((x) => x.isInverse !== false || true).sort((a, b) => (b.order?.numSources || 0) - (a.order?.numSources || 0));
      const related = ["related-to", "is-a", "participates-in", "similar-to"].flatMap((k) => LK[k]?.links || []).slice(0, 16);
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
        <div class="greet"><h1>${esc(idx.title)} <span class="he">${esc(idx.heTitle || "")}</span></h1></div>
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
        <div class="pg-nav"><button data-act="next" aria-label="Next page">${ICON.left}<span>Next</span></button><button class="pg-at" data-act="contents" title="Contents" dir="rtl">${esc(page.short || "")}</button><button data-act="prev" aria-label="Previous page"><span>Previous</span>${ICON.right}</button></div>
        <div class="mk-title"><span class="workspace-kicker">OTZAR</span><span class="he">${page.title}</span><small>${esc(page.sub)}</small></div>
        <span class="sp"></span>
        <div class="modes" role="radiogroup" aria-label="Reading mode">${[["he", "עברית", "Hebrew only"], ["both", "עב׳ · Eng", "Hebrew with the translation of the current line"], ["en", "English", "The translation only"]].map(([m, l, t]) => `<button data-rmode="${m}" role="radio" aria-checked="${state.mode === m}" title="${t}" class="${state.mode === m ? "on" : ""}">${l}</button>`).join("")}</div>
        <button class="mk-ic more-toggle" data-act="more" aria-label="More reading tools" aria-expanded="false">${ICON.more}</button><button class="mk-ic ${isSaved() ? "on" : ""}" data-act="save" title="${isSaved() ? "Saved" : "Save this text"}">${ICON.bookmark}</button>
        <button class="mk-ic" data-act="charts" title="My charts">${ICON.chart}</button>
        <button class="mk-ic" data-act="zmanim" title="Zemanim">${ICON.clock}</button>
        <button class="mk-ic" data-act="dict" title="Jastrow dictionary">${ICON.dict}</button>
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
      <div class="mk-stage">
        <div class="leaf-scroll"><div class="leaf-box"></div></div>
        <div class="amud-nav">
          <button data-act="prev" aria-label="Previous page">${ICON.up}</button>
          <span>${esc(page.short || "")}</span>
          <button data-act="next" aria-label="Next page">${ICON.down}</button>
        </div>
      </div>
      <div class="pane-grip dock-grip" data-grip="dock" title="Drag to resize · double-click to hide" aria-hidden="true"><button class="dock-tab" data-dockopen>Translation</button></div>
      <div class="mk-dock"><div class="inspector-title"><span>Translation</span><small>Stay with the meaning.</small></div>
        <div class="gloss${state.glFold ? " folded" : ""}" ${state.translate ? "" : "hidden"}>
          <div class="gl-meta"><span class="gl-src"></span><span class="gl-ed" hidden>edited</span><span class="sp"></span><span class="gl-unit" role="radiogroup" aria-label="Translate by"><button data-unit="line" class="${state.unit === "line" ? "on" : ""}">Line</button><button data-unit="word" class="${state.unit === "word" ? "on" : ""}">Word</button><button data-unit="select" class="${state.unit === "select" ? "on" : ""}">Select</button></span><span class="gl-pos"></span><button class="gl-addk" data-addk title="Add this line to a sugya" aria-label="Add this line to a sugya"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H18v15H6.5A1.5 1.5 0 0 0 5 19.5z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H18v-3"/><path d="M11.5 7.5v6M8.5 10.5h6"/></svg></button><button class="gl-edit" data-edit title="Suggest a better translation for this line">${ICON.pen}<span>Edit</span></button><button class="gl-fold" data-glfold aria-expanded="${!state.glFold}" aria-label="Show or hide the translation" title="Show or hide the translation">${ICON.down}</button></div>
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
          ${page.kind === "daf" && page.streams.gemara?.length ? `<button class="link-s daf-note" data-ribbon="flow" title="The flow of the sugya, as a chart">Flow</button><button class="link-s daf-note" data-ribbon="found" title="The key concepts of this perek" hidden>Foundations</button><button class="link-s daf-note" data-ribbon="sages" title="The Tannaim and Amoraim on this daf">Tannaim &amp; Amoraim</button>` : ""}
          <button class="link-s" data-act="coms">${comCount} ${page.kind === "daf" ? "Connections" : "Commentaries"}</button>
          <button class="chev" data-act="settings" aria-label="Reading settings">${state.settings ? ICON.down : ICON.up}</button>
        </div>
        <div class="mk-settings" ${state.settings ? "" : "hidden"}>
          <div><div class="st">Page Display</div><div class="sb"><button data-act="zoom-out">−</button><button data-act="zoom-in">+</button></div><div class="reading-layout" role="group" aria-label="Page layout"><button data-layout="readable" aria-pressed="${state.layout === 'readable'}">Readable</button><button data-layout="daf" aria-pressed="${state.layout === 'daf'}">Sefer view</button></div></div>
          <div><div class="st">Translation &amp; Explanation</div>
            <div class="levels" role="radiogroup" aria-label="How much explanation">${["Off", "Literal", "Short", "Full"].map((l, i) => `<button role="radio" aria-checked="${state.level === i}" data-level="${i}" class="${state.level === i ? "on" : ""} ${state.level >= i ? "fill" : ""}"><span></span>${l}</button>`).join("")}</div></div>
          <div><div class="st">Language</div><div class="sb"><button data-act="en" class="${state.tLang === "he" ? "" : "on"}">En</button><button data-act="he" class="${state.tLang === "he" ? "on" : ""}">He</button></div></div>
          <div><div class="st">Text size</div><div class="sb"><button data-act="tsize-">A</button><button data-act="tsize+" style="font-size:18px">A</button></div></div>
        </div>
      </div>
    </div>`);
    el.addEventListener("click", (e) => {
      if (e.target.closest('[data-ribbon="flow"]')) { showFlowPanel(page); return; }
      if (e.target.closest('[data-ribbon="found"]')) { showFoundations(page); return; }
      if (e.target.closest('[data-ribbon="sages"]')) { showSages(page); return; }
      const lay = e.target.closest("[data-layout]"); if (lay) { const was = state.layout; state.layout = lay.dataset.layout; store.set("layout", state.layout); if (was !== state.layout && state.book?.kind === "chumash") reopenChumash(); else rerender(); return; }
      if(e.target.closest('[data-act="more"]') && getComputedStyle(el.querySelector('.mk-top [data-act="save"]')).display !== "none") { state.settings = !state.settings; rerender(); return; }   // every tool already shows: ••• opens the reading settings
      if(e.target.closest('[data-act="more"]')) { const open=el.classList.toggle('tools-open'); e.target.closest('button').setAttribute('aria-expanded',String(open)); return; }
      const st = e.target.closest("[data-step]"); if (st) { step(+st.dataset.step); return; }
      const un = e.target.closest("[data-unit]"); if (un) { state.unit = un.dataset.unit; state.wi = 0; state.sel = null; store.set("unit", state.unit); document.querySelectorAll("[data-unit]").forEach((b) => b.classList.toggle("on", b.dataset.unit === state.unit)); showPhrase(); return; }
      const rm = e.target.closest("[data-rmode]");
      if (rm) { state.mode = rm.dataset.rmode; state.translate = state.mode !== "he"; store.set("mode", state.mode); store.set("translate", state.translate); rerender(); return; }
      const ep = e.target.closest(".enp"); if (ep) { state.stream = ep.dataset.s; state.idx = +ep.dataset.i; showPhrase(); return; }
      if (e.target.closest("[data-addk]")) { kAddCurrent(); return; }
      if (e.target.closest("[data-glfold]")) { state.glFold = !state.glFold; store.set("glFold", state.glFold); const g = e.target.closest(".gloss"); g.classList.toggle("folded", state.glFold); e.target.closest("[data-glfold]").setAttribute("aria-expanded", String(!state.glFold)); return; }
      if (e.target.closest("[data-edit]")) { suggestEdit(); return; }
      const md = e.target.closest("[data-mode]"); if (md) { state.tagMode = md.dataset.mode; state.pendingTag = null; store.set("tagMode", state.tagMode); rerender(); return; }
      const tg = e.target.closest("button[data-tag]");
      if (tg) {
        // a tag marks whatever is highlighted: the line (Line), the word (Word), or the selected words (Select)
        const leafT = document.querySelector(".leaf:not(.turning)");
        const sl0 = window.getSelection(), hasSel = sl0 && !sl0.isCollapsed && sl0.rangeCount && leafT?.contains(sl0.getRangeAt(0).commonAncestorContainer);
        if (state.unit === "select" || hasSel) {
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
      if (a === "pen") { const was = state.layout; state.layout = "daf"; state.pen = !state.pen; if (was !== "daf" && state.book?.kind === "chumash") reopenChumash(); else rerender(); }
      if (a === "save") { toggleSaved(); rerender(); }
      if (a === "zmanim") showZmanim();
      if (a === "dict") showDictionary();
      if (a === "charts") showCharts();
      if (a === "kuntres") showKuntres();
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
    // the pen tools open just under the top bar, however tall the bar is on this screen
    const placePen = () => { const top = el.querySelector(".mk-top"), pen = el.querySelector(".pen-tools"), box = pen?.offsetParent || el; if (top) el.style.setProperty("--pen-top", Math.round(top.getBoundingClientRect().bottom - box.getBoundingClientRect().top + 8) + "px"); };
    requestAnimationFrame(() => { mountLeaf(el); placePen(); });
    if (page.kind === "daf" && page.perekNum) notesGet(`foundations/${noteSlug(page.book)}-perek-${page.perekNum}.json`).then((f) => { const b = el.querySelector('[data-ribbon="found"]'); if (b && f?.terms?.length) b.hidden = false; });
    if (window.ResizeObserver) new ResizeObserver(placePen).observe(el.querySelector(".mk-top"));
    return el;
  }
  // Tanach pages are cut differently in Readable (a whole perek) and Sefer view (Mikraos Gedolos pages): rebuild at the same pasuk
  function reopenChumash() {
    const b = state.book, p = currentStream()[state.idx];
    const ch = /(\d+):(\d+)/.exec(b.pages[b.page].sub || "");
    if (ch) openRef(`${b.route.book} ${ch[1]}:${p?.key?.[0] === "p" ? p.seg + 1 : ch[2]}`); else rerender();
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
    const reflow = state.layout === "readable"; // Readable on any device; Sefer view is the daf page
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
      // Sefer view: a passage longer than one page (common in the Rif and the Rishonim) can't be split; the page grows to hold
      // it instead of cutting the text off, and the page area scrolls
      if (!reflow && page.kind !== "daf") {
        const mg = $(".mg", inner), extra = mg ? mg.scrollHeight - mg.clientHeight : 0;
        if (extra > 1) { const hgt = PAGE_H + extra + 24; leaf.style.height = hgt + "px"; box.style.height = hgt * s + "px"; }
      }
      bindText(inner);
      paintTags(inner, page);
      if (page.kind === "daf") markSages(inner, page);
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
    // Readable shows only the text itself (the pesukim, the Gemara, the sefer); the meforshim stay in Commentaries / Connections
    const mainKey = ["pasuk", "gemara", "main"].find((k) => page.streams[k]?.length);
    // Tanach: just the pesukim of the perek, running on as one text with their numbers
    if (page.kind === "chumash") return `<div class="readable-page" lang="he" dir="rtl"><header><span>${esc(page.title)}</span><small>${esc(page.sub || '')}</small></header><p class="read-perek">${page.units.filter((u) => u.type === "pasuk").map((u) => u.html).join("")}</p></div>`;
    return `<div class="readable-page" lang="he" dir="rtl"><header><span>${esc(page.title)}</span><small>${esc(page.sub || '')}</small></header>${Object.entries(page.streams).filter(([k,v])=>v.length && (!mainKey || k === mainKey)).map(([key,list])=>`<section><h3>${esc(STREAM_NAME[key] || list[0].src || '')}</h3>${list.map((q,i)=>`<p class="read-phrase" data-s="${esc(key)}" data-i="${i}">${spanWords(heWords(q.he), q.key, q.from)}</p>`).join('')}</section>`).join('')}</div>`;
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
  let selTimer = 0, selDown = false;
  // while the finger or mouse is still down the selection is still being made: translate it once it's let go
  document.addEventListener("pointerdown", (e) => { if (e.target.closest?.(".leaf")) selDown = true; }, true);
  // (an iPad long-press ends in pointercancel, not pointerup, when the system takes over the selection)
  ["pointerup", "pointercancel"].forEach((t) => document.addEventListener(t, () => { if (!selDown) return; selDown = false; clearTimeout(selTimer); selTimer = setTimeout(glossSelection, 60); }, true));
  // On the daf the columns sit in the page out of their reading order, so a drag inside Rashi also takes in Tosafos and
  // the Gemara around it. Keep the selection to the text it started in: from the first word to the word of that same
  // text nearest where the drag ended.
  const keyText = new Map();
  function textOf(w) {
    const key = w.dataset.w.split(":")[0];
    if (!keyText.has(key)) keyText.set(key, wordPos(w)?.stream || key.replace(/\d.*$/, ""));
    return keyText.get(key);
  }
  function oneText(sel, leaf) {
    const elOf = (n) => (n?.nodeType === 1 ? n : n?.parentElement);
    const range = sel.getRangeAt(0);
    const words = [...leaf.querySelectorAll(".w[data-w]")].filter((x) => range.intersectsNode(x));
    if (words.length < 2) return words;
    const a = elOf(sel.anchorNode)?.closest(".w[data-w]") || (sel.anchorNode === range.startContainer ? words[0] : words[words.length - 1]);
    const txt = textOf(a);
    if (words.every((w) => textOf(w) === txt)) return words;
    const f = elOf(sel.focusNode), fr = (f?.closest(".w[data-w]") || f)?.getBoundingClientRect();
    const mine = [...leaf.querySelectorAll(".w[data-w]")].filter((w) => textOf(w) === txt);
    let end = a;
    if (fr) {
      let best = Infinity;
      mine.forEach((w) => { const r = w.getBoundingClientRect(); if (!r.width) return; const d = Math.abs(r.top + r.height / 2 - (fr.top + fr.height / 2)) * 3 + Math.abs(r.left + r.width / 2 - (fr.left + fr.width / 2)); if (d < best) { best = d; end = w; } });
    }
    const i = mine.indexOf(a), j = mine.indexOf(end), lo = Math.min(i, j), hi = Math.max(i, j);
    const first = mine[lo], last = mine[hi];
    keepSel = true;
    sel.setBaseAndExtent(first.firstChild || first, 0, last.firstChild || last, (last.firstChild || last).textContent.length);
    return mine.slice(lo, hi + 1);
  }
  let keepSel = false;
  document.addEventListener("selectionchange", () => {
    if (keepSel) { keepSel = false; return; }   // the selection we just trimmed to one text
    if (state.view !== "reader") return;
    // selecting words on the page translates them in any mode (Line, Word or Select); only a selection inside the page counts
    const sel = window.getSelection(), leaf = document.querySelector(".leaf:not(.turning)");
    if (!sel || sel.isCollapsed || !sel.rangeCount || !leaf || !leaf.contains(sel.getRangeAt(0).commonAncestorContainer)) return;
    if (selDown) return;   // still dragging: pointerup translates it
    clearTimeout(selTimer); selTimer = setTimeout(glossSelection, 250);
  });
  // Common Talmudic words whose meaning doesn't depend on the line (discourse markers, legal terms, plurals a
  // dictionary gets wrong): a fixed meaning, ahead of anything else. The list is from talmud.dev's word-glosses
  // (github.com/Shaun-Regenbaum/talmud, MIT License, © Shaun Regenbaum).
  const TALMUD_GLOSS = new Map(Object.entries({"אמר": "said", "אמרי": "they say", "תניא": "it was taught (baraita)", "תנו רבנן": "our Rabbis taught", "ת\"ר": "our Rabbis taught", "מתניתין": "our Mishnah", "מתני'": "our Mishnah", "גמרא": "Gemara", "מאי": "what", "מאי טעמא": "what is the reason", "מנא": "from where", "מנלן": "from where do we know", "אלא": "rather", "אבל": "but", "אטו": "is it the case that?", "אדרבה": "on the contrary", "איתמר": "it was stated", "איבעיא להו": "they raised a dilemma", "אי": "if", "אנא": "I", "אנן": "we", "הני": "these", "הא": "this", "ההוא": "that one", "בעי": "asked", "קמ\"ל": "it teaches us", "וכו'": "etc.", "ליה": "to him", "לה": "to her", "דאמר": "who said", "דתנן": "as we learned (in the Mishnah)", "דתניא": "as it was taught (in a baraita)", "דתני": "as he taught", "בשלמא": "granted", "מיגו": "since-they-could-have (legal principle)", "תיובתא": "refutation", "קל וחומר": "a fortiori", "ק\"ו": "a fortiori", "גזירה שווה": "analogical derivation", "גברא": "person (legal)", "חפצא": "object (legal)", "כי": "when / because", "היכי": "how", "היכא": "where", "היכי דמי": "what are the circumstances", "שמע מינה": "learn from this", "ש\"מ": "learn from this", "ת\"ש": "come and hear", "תא שמע": "come and hear", "רישא": "first clause", "סיפא": "last clause", "קמא": "the first [view]", "בתרא": "the later [view]", "הלכה": "halakha", "מצוה": "mitzvah", "איסור": "prohibition", "מותר": "permitted", "אסור": "forbidden", "חייב": "liable", "פטור": "exempt", "כשר": "valid", "פסול": "invalid", "טהור": "ritually pure", "טמא": "ritually impure", "שעה": "hour", "שעות": "hours", "יום": "day", "ימים": "days", "לילה": "night", "לילות": "nights", "שנה": "year", "שנים": "years", "אדם": "person", "בני אדם": "people", "בית": "house", "בתים": "houses", "איש": "man", "אנשים": "men", "אשה": "woman", "נשים": "women"}).map(([k, v]) => [k.replace(NIKUD, "").replace(/[״“”]/g, '"').replace(/׳/g, "'"), v]));
  // a few of our own: words with no English of their own, or so common the dictionary entry is noise
  [["דף", "page (daf)"], ["את", "(marks the object; no English word)"], ["של", "of"], ["לא", "not"], ["אין", "there is not / no"], ["כל", "all, every"]].forEach(([k, v]) => TALMUD_GLOSS.set(k, v));
  function talmudGloss(word) {
    const k = String(word).replace(NIKUD, "").replace(/[״“”]/g, '"').replace(/׳/g, "'").replace(/[.,:;?!]+$/, "").trim();
    if (TALMUD_GLOSS.has(k)) return TALMUD_GLOSS.get(k);
    if (/^ו./.test(k) && TALMUD_GLOSS.has(k.slice(1))) return "and " + TALMUD_GLOSS.get(k.slice(1));   // ואמר → "and said"
    return "";
  }
  // A word's English as this line's own translation renders it: the learned word associations (data/lexalign.json)
  // pick the English word(s) in the line (or the lines next to it) that this Hebrew word stands for.
  function englishFor(w, nextW, used = new Set()) {
  const pos = wordPos(w), he = w.textContent.trim(), en = [], page = state.book.pages[state.book.page];
  if (pos && SEL_LEX) {
      const list = page.streams[pos.stream] || [];
      // the translation around this word: its own line and the lines next to it (the preset blocks are not trusted)
      const pool = [];
      for (let k = Math.max(0, pos.idx - 1); k <= Math.min(list.length - 1, pos.idx + 1); k++) (list[k].ws || []).forEach((tk, j) => pool.push({ seg: k, j, tk, near: k === pos.idx ? 0 : 1 }));
      const anyBold = pool.some((x) => x.tk.b);
      const f = heForm(he), next = nextW ? heForm(nextW.textContent) : "";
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
        en.push(best.x); used.add(best.x.seg + ":" + best.x.j);
        // a two-word expression may own a second English word right next to the first ("the verse states")
        if (best.c.includes(" ")) { const arr = SEL_LEX[best.c]; for (const y of pool) if (y.seg === best.x.seg && Math.abs(y.j - best.x.j) === 1 && !used.has(y.seg + ":" + y.j) && arr.some((v, q) => q % 2 === 0 && v === enStem(y.tk.w))) { en.push(y); used.add(y.seg + ":" + y.j); } }
      }
    }
    return en;
  }
  async function glossSelection() {
    const leaf = document.querySelector(".leaf:not(.turning)"), t = document.querySelector(".ttext"); if (!leaf || !t) return;
    const sel = window.getSelection(); if (!sel || sel.isCollapsed || !sel.rangeCount) return;
    if (!leaf.contains(sel.getRangeAt(0).commonAncestorContainer)) return;
    const words = oneText(sel, leaf);
    if (!words.length) return;
    if (words.length === 1) return showWord(words[0]);   // one word: its dictionary entry
    leaf.querySelectorAll(".hl").forEach((x) => x.classList.remove("hl"));   // the selection is what's highlighted now, not the line
    await loadSelLex();
    const page = state.book.pages[state.book.page];
    const used = new Set(), picks = [];   // picks: {he, en:[{seg,j,w}]}
    words.forEach((w, n) => {
      const pos = wordPos(w); const he = w.textContent.trim(); const out = { he, en: [] };
      out.en = englishFor(w, words[n + 1], used);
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
    { const sp = wordPos(words[0]), q = sp && page.streams[sp.stream]?.[sp.idx], src = document.querySelector(".gl-src"); if (src && q) src.textContent = ({ Gemara: "Gemara", Pasuk: "Pasuk", Text: "" }[q.src] ?? q.src); }   // label: the text the selection is in (Rashi, Tosafos…)
    const posEl = document.querySelector(".gl-pos"); if (posEl) posEl.textContent = "";
    // shown like a line: the selected Hebrew above (gl-he), the English as one plain sentence below
    t.classList.remove("open");
    t.style.fontSize = 20 * state.tSize + "px";
    // which lines the selection touches: across lines, or most of one line, it reads as those lines English;
    // a short piece inside one line gets just its own words, when the word matches cover most of it
    const idxs = [...new Set(words.map((w) => wordPos(w)).filter((q) => q && strm === page.streams[q.stream]).map((q) => q.idx))].sort((x, y) => x - y);
    const lineEn = idxs.map((k) => strm[k]?.literal || stripTags(strm[k]?.html || "")).filter(Boolean).join(" ");
    const one = idxs.length === 1 ? strm[idxs[0]] : null, part = one && words.length < (one.to - one.from) * 0.7;
    const covered = picks.filter((p) => p.en.length).length;
    if (part && flow.trim() && covered >= Math.ceil(picks.length * 0.6)) { t.textContent = flow.trim().replace(/\s+([,.;:?!])/g, "$1"); return; }
    if (lineEn) { t.textContent = lineEn; return; }
    if (flow.trim()) { t.textContent = flow.trim().replace(/\s+([,.;:?!])/g, "$1"); return; }
    // nothing in the passage's translation covers these words: say so, never string dictionary senses together into a fake sentence
    t.innerHTML = `<span class="g">There's no English translation of this text yet. Double-click any word for its dictionary meaning.</span>`;
  }

  // Word mode: the highlighted word, its dictionary meaning (Jastrow first, from Sefaria's lexicons), and the line's English for context
  // ---------- Jastrow, picked right and read cleanly ----------
  // Sefaria's word lookup guesses the entry from the spelling alone (שיעלה → "mountain goat", השחר → "to dig").
  // Instead: try the forms the word can come from (prefix letters off, a future-tense letter off, common endings off),
  // fetch every Jastrow entry for them, and rank the entries by whether their meanings appear in this line's English.
  const toFinal = (w) => w.replace(/[כמנפצ]$/, (c) => ({ כ: "ך", מ: "ם", נ: "ן", פ: "ף", צ: "ץ" }[c]));
  function jasForms(word) {
    const w0 = String(word).replace(NIKUD, "").replace(/[^א-ת]/g, "");
    const out = [], add = (f, cost) => { f = toFinal(f); if (f.length >= 2 && !out.some((o) => o.f === f)) out.push({ f, cost }); };
    if (!w0) return out;
    const bases = [[w0, 0]];
    for (let i = 1; i <= 3 && w0.length - i >= 2; i++) { if (!"ובהלמכשד".includes(w0[i - 1])) break; bases.push([w0.slice(i), i]); }
    bases.forEach(([b, c]) => add(b, c));
    // weak roots lose a letter: a two-letter stem may be a hollow root (בא → בוא, קם → קום) or end in א / ה (קר → קרא, הו → הוה)
    const weak = (st, c) => { if (st.length === 2) [st[0] + "ו" + st[1], st[0] + "י" + st[1], st + "א", st + "ה"].forEach((x) => add(x, c + 0.5)); };
    const stems = [];
    bases.forEach(([b, c]) => {
      stems.push([b, c]);
      if (/^[יתנא]/.test(b) && b.length >= 4) stems.push([b.slice(1), c + 1.5]);   // future / first person: יעלה → עלה
      if (b.length >= 4) for (let k = 1; k < b.length - 1; k++) if (b[k] === "ו" || (b[k] === "י" && k === b.length - 2)) stems.push([b.slice(0, k) + b.slice(k + 1), c + 0.5]);   // a vowel letter inside: קורין → קרין, לאכול → אכל
    });
    stems.forEach(([b, c]) => {
      add(b, c); weak(b, c);
      const suf = /(יהו|ינן|יה|ין|ים|ות|תא|נא|הו|ן|י|ה|א|ו|ת)$/.exec(b);
      if (suf && b.length - suf[1].length >= 2) { const st = b.slice(0, -suf[1].length); add(st, c + 1.5); weak(st, c + 1.5); }
    });
    return out.sort((a, b) => a.cost - b.cost).slice(0, 14);
  }
  // the meanings in a Jastrow entry are the italic text in its definitions; everything else is citations and notes
  const JAS_ABBR = [[/\bb\.\s?h\./g, "Biblical Hebrew"], [/\bch\./g, "Aramaic"], [/\bpr\.\s?n\./g, "proper name"], [/\bdenom\./g, "from the noun"], [/\ba\.\s?fr\./g, "and often"], [/\bcmp\./g, "compare"], [/\bsq\./g, "and following"], [/\bib\./g, "same place"], [/\bl\.\s?c\./g, "same passage"], [/\bvar\./g, "variant"], [/\bed\./g, "edition"], [/\bMs\./g, "manuscript"], [/\bv\./g, "see"]];
  const jasAbbr = (t) => JAS_ABBR.reduce((x, [re, v]) => x.replace(re, v), t);
  const MORPH = { "m.": "noun, masculine", "f.": "noun, feminine", "c.": "noun", "adj.": "adjective", "adv.": "adverb", "pl.": "plural", "ch.": "Aramaic", "prep.": "preposition", "conj.": "conjunction", "pron.": "pronoun", "interj.": "exclamation", "pr. n.": "proper name", "b. h.": "Biblical Hebrew", "denom.": "from a noun" };
  const morphText = (m) => (m || "").split(/\s*,\s*|\s+(?=[a-z]+\.)/).map((x) => MORPH[x.trim()] || x.trim()).filter(Boolean).join(", ");
  function jasMeanings(e) {
    const out = [];
    const walk = (list, label) => (list || []).forEach((x) => {
      const bin = x.grammar?.binyan_form ? [].concat(x.grammar.binyan_form).join(", ") : x.form || "";
      const its = [];
      if (x.definition) { const d = new DOMParser().parseFromString(`<div>${x.definition}</div>`, "text/html"); const full = d.body.textContent; let at = 0;
        // Jastrow puts a root's origin in brackets first ("[to rub, grind,] to eat"): a meaning inside [ ] is not the meaning
        d.querySelectorAll("i, em").forEach((n) => { const pos = full.indexOf(n.textContent, at); if (pos >= 0) at = pos + n.textContent.length;
          const before = pos >= 0 ? full.slice(0, pos) : ""; if ((before.match(/\[/g) || []).length > (before.match(/\]/g) || []).length) return;
          const t = n.textContent.replace(/\s+/g, " ").trim().replace(/^[,;:.\s]+|[,;:\s]+$/g, ""); if (t && /[a-z]/i.test(t) && !/^(ib|a\. fr|v|s|l\. c)\.?$/i.test(t)) its.push(t); }); }
      if (its.length) out.push({ bin: bin || label || "", text: [...new Set(its)].join("; ") });
      walk(x.senses, bin || label);
    });
    walk(e.content?.senses);
    return out;
  }
  const jasCache = new Map();
  // a failed lookup is not remembered (it is tried again next time), and one retry covers a dropped request
  const jasGet = (f) => sget(`/api/words/${encodeURIComponent(f)}?never_split=1`).catch(() => new Promise((ok) => setTimeout(ok, 400)).then(() => sget(`/api/words/${encodeURIComponent(f)}?never_split=1`)));
  const jasFetch = (f) => {
    if (jasCache.has(f)) return jasCache.get(f);
    const pr = jasGet(f).then((l) => (Array.isArray(l) ? l : [])).catch(() => { jasCache.delete(f); return []; });
    jasCache.set(f, pr); return pr;
  };
  // ranked entries for a word: [{ e, hw, meanings, score, lex, jas }]; ctxEn = this line's English (may be "")
  async function jastrowFind(word, ctxEn = "") {
    // the likely forms first (the word, prefixes off); the rest only when those give nothing good
    const all = jasForms(word);
    let forms = all.filter((x) => x.cost <= 1.5);
    let lists = await Promise.all(forms.map((x) => jasFetch(x.f)));
    const good = lists.some((l) => l.some((e) => /Jastrow/i.test(e.parent_lexicon || "") && JSON.stringify(e.content?.senses || []).length > 1500));
    if (!good) { const more = all.filter((x) => x.cost > 1.5); forms = forms.concat(more); lists = lists.concat(await Promise.all(more.map((x) => jasFetch(x.f)))); }
    const ctx = new Set(String(ctxEn).toLowerCase().split(/[^a-z]+/).filter((x) => x.length > 2 && !EN_STOP.has(x)).map(enStem));
    const seen = new Set(), ranked = [], other = [];
    lists.forEach((list, i) => list.forEach((e) => {
      const key = (e.parent_lexicon || "") + "|" + e.headword; if (seen.has(key)) return; seen.add(key);
      const jas = /Jastrow/i.test(e.parent_lexicon || "");
      const meanings = jasMeanings(e);
      const hwPlain = String(e.headword || "").replace(NIKUD, "").replace(/[^א-ת]/g, "");
      // a long entry is a common word (עלה "go up"), a few lines a rare one ("gazelle"): size is the frequency guess
      const size = JSON.stringify(e.content?.senses || []).length;
      let score = -forms[i].cost + Math.log2(Math.max(1, size / 120));
      if (toFinal(hwPlain) === forms[i].f) score += 1.5;
      if (/[־-]\s*$/.test(e.headword || "")) score -= 6;               // a prefix or suffix entry (אִתְ־)
      if (!meanings.length) score -= 6;                                  // only "see X": a pointer, no meaning
      const words = meanings.slice(0, 4).map((m) => m.text).join(" ").toLowerCase().split(/[^a-z]+/).filter((x) => x.length > 2 && !EN_STOP.has(x)).map(enStem);
      const hits = new Set(words.filter((x) => ctx.has(x))).size;
      score += Math.min(hits, 2) * 2.5;   // its main meanings are in this line's English
      const item = { e, hw: e.headword, meanings, score, lex: (e.parent_lexicon || "").replace(/ Dictionary| Lexicon/g, ""), jas, hits };
      (jas ? ranked : other).push(item);
    }));
    ranked.sort((a, b) => b.score - a.score);
    return ranked.length ? ranked : other.sort((a, b) => b.score - a.score).slice(0, 1);
  }
  // Word mode wants a short form: the best entries with their first meanings
  const lexCache = new Map();
  async function lookupWord(word, ref, ctxEn = "") {
    const k = word + "|" + ctxEn; if (lexCache.has(k)) return lexCache.get(k);
    const pr = jastrowFind(word, ctxEn).then((list) => list.filter((x) => x.meanings.length || !x.jas).slice(0, 2).map((x) => ({
      hw: x.hw, lex: x.lex, jas: x.jas, hits: x.hits,
      def: x.meanings.length ? x.meanings.slice(0, 3).map((m) => (m.bin ? m.bin + " " : "") + m.text).join("; ") : jasAbbr(stripTags((x.e.content?.senses || []).map((y) => y.definition || "").join(" "))).slice(0, 200),
    })).filter((x) => x.def));
    lexCache.set(k, pr); return pr;
  }
  const EN_STOP = new Set("the a an of to and or in on at by for from with as is are was were be been it its he she they his her their this that these those who whom which what when one not no so but if than then there here i you we us our your him them also etc".split(" "));
  function dictInLine(ents, p) {
    const want = new Set();
    ents.forEach((e) => (e.def || "").replace(/\([^)]*\)|\[[^\]]*\]/g, " ").toLowerCase().split(/[^a-z]+/).forEach((x) => { if (x.length > 2 && !EN_STOP.has(x)) want.add(enStem(x)); }));
    const toks = p?.ws || enWords(p?.html || "").map((x) => ({ w: x.w ?? x, b: x.b }));
    const anyBold = toks.some((x) => x.b);
    const hit = toks.find((x) => (!anyBold || x.b) && want.has(enStem(x.w)) && !EN_STOP.has(String(x.w).toLowerCase()))
      || toks.find((x) => want.has(enStem(x.w)) && !EN_STOP.has(String(x.w).toLowerCase()));
    return hit ? String(hit.w).replace(/^[("“'[]+|[.,;:?!)"”'\]]+$/g, "") : "";
  }
  // Word mode / one word: like talmud.dev — a fixed Talmudic meaning for common words, otherwise the word's English
  // in this line's own translation; the dictionary (Jastrow) only underneath, short, or when nothing else has it.
  async function showWordMeaning(w, p, t) {
    const word = w.textContent.trim().replace(/[״"׳']/g, (c) => (c === "׳" || c === "'" ? c : ""));
    const shown = w.textContent.trim();
    const heBox = document.querySelector(".gl-he"); if (heBox) heBox.textContent = shown;
    const pos = document.querySelector(".gl-pos"); if (pos) pos.textContent = state.unit === "word" ? `${state.wi + 1} / ${p.to - p.from}` : "";
    const ctx = p.literal || p.text || stripTags(p.html || "");
    t.innerHTML = `<span class="g">Looking up…</span>`;
    const ref = state.book.pages[state.book.page].sub || "";
    const [key, i] = (w.dataset.w || "").split(":");
    const nextW = key ? w.closest(".leaf-inner")?.querySelector(`.w[data-w="${key}:${+i + 1}"]`) : null;
    const fixed = talmudGloss(shown);
    let inLine = "";
    const ents = await lookupWord(word, ref, ctx);
    // the dictionary's meanings found among this line's English words (both agree: בערבין → "evening");
    // otherwise the learned word association; the dictionary's own meaning last
    if (!fixed && ents.length) inLine = dictInLine(ents.slice(0, 1), p);
    // dictionary and line don't agree: Jastrow's own first meaning; the learned word association only when Jastrow has nothing
    let fromDict = "";
    if (!fixed && !inLine && ents[0]?.jas) fromDict = ents[0].def.split(/;\s*/)[0].replace(/^(Pi|Pa|Af|Hif|Nif|Ithpa|Ithpe|Hithp|Pe|Kal|Pol|Ithpol)\.?\s+/, "");
    if (!fixed && !inLine && !fromDict) { await loadSelLex(); inLine = englishFor(w, nextW).map((x) => x.tk.w).join(" ").replace(/^[("“'[]+|[.,;:?!)"”'\]]+$/g, ""); }
    const main = fixed || inLine || fromDict;
    if (document.querySelector(".gl-he")?.textContent !== shown) return;   // moved on already
    const first = (e) => e.def.split(/;\s*/)[0].replace(/\s*\b(Gen|Ex|Lev|Num|Deut|Ber|Shabb|Yoma|Sabb|Y\.|Tosef|Sifra|Sifre|Pes|Keth|Snh|Kidd|Git|B\. Kam|B\. Mets|B\. Bath|Ib)\b.*$/, "").trim().slice(0, 110);
    const dict = ents.length ? `<span class="tsrc">${esc(ents[0].lex)}:</span> <b>${esc(ents[0].hw)}</b> ${esc(main ? first(ents[0]) : ents.map(first).filter(Boolean).join("; "))}` : "";
    t.innerHTML = (main
        ? `<div class="wm-main">${esc(main)}</div><div class="wm-how g">${fixed ? "Talmudic term" : fromDict ? `Jastrow · ${esc(ents[0].hw || "")}` : "as this line's translation renders it"}</div>${dict ? `<div class="wm-dict">${dict}</div>` : ""}`
        : dict || `<span class="g">No meaning found for this word.</span>`)
      + (ctx ? `<div class="wm-ctx"><span class="g">In this line:</span> ${esc(ctx)}</div>` : "");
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
      // a sage's name, while the Tannaim & Amoraim panel is open: show that sage's card
      if (w.dataset.sage && document.querySelector(".sheet.sages")) { sageCard(w.dataset.sage); return; }
      if (state.tagMode === "single" && state.pendingTag != null) { setTag([w], state.pendingTag); return; }
      if (state.unit === "select") return;   // selecting with the cursor; the selectionchange handler translates it
      { const sl = window.getSelection(); if (sl && !sl.isCollapsed && sl.toString().trim().includes(" ")) return; }   // words were just selected: they stay translated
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
      <div class="src-acts"><button class="btn-red" data-save ${t?.he || t?.en ? "" : "disabled"}>Add to a sugya</button></div>
    </section>`);
    pane.addEventListener("click", (e) => {
      if (e.target.closest("[data-back]")) pane.remove();
      // the source goes into a sugya (Sugyot is where saved sources live), with its Hebrew and English, and opens from there
      if (e.target.closest("[data-save]") && t) kAddCurrent({ id: chUid(), t: "source", ref, he: t.he || "", en: t.en || "", at: { sub: ref } });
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
  // ---------- resizable panes (wide screens): drag the sidebar's or the translation panel's edge; drag it small to collapse ----------
  const PANES_KEY = "otzar:panes";
  const panes = (() => { try { return JSON.parse(localStorage.getItem(PANES_KEY)) || {}; } catch { return {}; } })();
  function applyPanes() {
    const r = document.documentElement, rem = parseFloat(getComputedStyle(r).fontSize) || 16;
    r.classList.toggle("bar-mini", !!panes.barMini);
    r.classList.toggle("dock-off", !!panes.dockOff);
    if (panes.barW) r.style.setProperty("--bar-w", panes.barW / rem + "rem"); else r.style.removeProperty("--bar-w");
    if (panes.dockW) r.style.setProperty("--dock-w", panes.dockW / rem + "rem"); else r.style.removeProperty("--dock-w");
  }
  const savePanes = () => { try { localStorage.setItem(PANES_KEY, JSON.stringify(panes)); } catch { /* private mode: this session only */ } };
  applyPanes();
  document.addEventListener("pointerdown", (e) => {
    const g = e.target.closest("[data-grip]"); if (!g || e.target.closest("[data-dockopen]") || innerWidth < 1100) return;
    e.preventDefault();
    const which = g.dataset.grip, x0 = e.clientX;
    const el = which === "bar" ? document.querySelector(".app > .bar") : document.querySelector(".reader.mk > .mk-dock");
    const w0 = which === "dock" && panes.dockOff ? 0 : el ? el.getBoundingClientRect().width : 0;
    document.documentElement.classList.add("pane-dragging");
    try { g.setPointerCapture(e.pointerId); } catch { /* no capture: moves still reach the grip while over it */ }
    const move = (ev) => {
      const w = w0 + (which === "bar" ? 1 : -1) * (ev.clientX - x0);
      if (which === "bar") {
        panes.barMini = w < 150; panes.barW = panes.barMini ? 0 : Math.max(190, Math.min(340, w));
      } else {
        panes.dockOff = w < 190; panes.dockW = panes.dockOff ? panes.dockW : Math.max(260, Math.min(innerWidth * 0.55, w));
      }
      applyPanes();
    };
    const up = () => { g.removeEventListener("pointermove", move); document.documentElement.classList.remove("pane-dragging"); savePanes(); };
    g.addEventListener("pointermove", move);
    g.addEventListener("pointerup", up, { once: true });
    g.addEventListener("pointercancel", up, { once: true });
  });
  document.addEventListener("dblclick", (e) => {
    const g = e.target.closest("[data-grip]"); if (!g) return;
    if (g.dataset.grip === "bar") panes.barMini = !panes.barMini; else panes.dockOff = !panes.dockOff;
    applyPanes(); savePanes();
  });
  document.addEventListener("click", (e) => { if (e.target.closest("[data-dockopen]")) { panes.dockOff = false; applyPanes(); savePanes(); } });

  // ---------- Jastrow dictionary: type a word, pick from the headwords, read the whole entry ----------
  const NIK = /[\u0591-\u05C7]/g;
  function jasHtml(html) {
    // Sefaria's entry html → safe html: links to texts open them here, links to other Jastrow entries open those entries
    const doc = new DOMParser().parseFromString(`<div>${html || ""}</div>`, "text/html");
    const walk = (node) => [...node.childNodes].map((c) => {
      if (c.nodeType === 3) return esc(jasAbbr(c.textContent));
      if (c.nodeType !== 1) return "";
      const inner = walk(c), tag = c.tagName.toLowerCase(), ref = c.getAttribute("data-ref");
      if (tag === "a" && ref) {
        const jm = /^Jastrow, (.+?)(?: [IVX]+)?(?: \d+)?$/.exec(ref);
        return jm ? `<button class="dj-x he" data-dgo="${esc(jm[1].replace(NIK, ""))}">${inner}</button>` : `<button class="dj-ref" data-ref="${esc(ref)}">${inner}</button>`;
      }
      if (["b", "strong", "i", "em", "sup", "sub"].includes(tag)) return `<${tag}>${inner}</${tag}>`;
      return inner;
    }).join("");
    return walk(doc.body.firstChild);
  }
  function jasSenses(list, depth = 0) {
    const items = (list || []).map((x) => {
      const head = [x.number ? `<b class="dj-n">${esc(x.number)}</b>` : "", x.form ? `<i>${esc(x.form)}</i>` : "", x.grammar?.binyan_form ? `<i>${esc([].concat(x.grammar.binyan_form).join(", "))}</i>` : "", x.definition ? jasHtml(x.definition) : ""].filter(Boolean).join(" ");
      const sub = x.senses?.length ? jasSenses(x.senses, depth + 1) : "";
      return head || sub ? `<li>${head}${sub}</li>` : "";
    }).join("");
    return items ? `<ol class="dj-senses d${depth}">${items}</ol>` : "";
  }
  function showDictionary(word, ctxEn = "") {
    document.querySelector(".dj-bg")?.remove();
    const m = h(`<div class="modal-bg ch-bg dj-bg"><div class="ch-app dj-app" role="dialog" aria-label="Jastrow dictionary">
      <div class="ch-h"><div class="ch-hd"><h2>Dictionary <span class="he">מילון</span></h2><small>Jastrow</small></div><span class="sp"></span><button class="mk-ic" data-close aria-label="Close">${ICON.close}</button></div>
      <div class="dj-body"><form class="chs-row dj-search"><input name="q" dir="rtl" placeholder="חפש מילה" aria-label="Word" autocomplete="off" spellcheck="false"><button class="btn-red" type="submit" aria-label="Look up">Look up</button></form>
      <div class="dj-sugg" role="listbox"></div><div class="dj-out"></div></div></div></div>`);
    const app = $(".dj-app", m), input = $("input", m), sugg = $(".dj-sugg", m), out = $(".dj-out", m);
    const close = () => m.remove();
    m.addEventListener("click", (e) => { if (e.target === m) close(); });
    document.addEventListener("keydown", function k(e) { if (!m.isConnected) return document.removeEventListener("keydown", k); if (e.key === "Escape") close(); });
    document.body.appendChild(m);
    let seq = 0, tmr = 0;
    const clean = (q) => q.replace(NIK, "").replace(/[^\u05D0-\u05EA'"׳״ ]/g, "").replace(/[״"]/g, "").trim();
    async function suggest(q) {
      const my = ++seq, w = clean(q);
      if (!w) { sugg.innerHTML = ""; return; }
      const list = await sget(`/api/words/completion/${encodeURIComponent(w)}/Jastrow Dictionary`).catch(() => []);
      if (my !== seq) return;
      sugg.innerHTML = (Array.isArray(list) ? list : []).slice(0, 12).map(([key, voc]) => `<button class="dj-s he" data-dgo="${esc(key.replace(/ [IVX]+$/, ""))}">${esc(voc || key)}</button>`).join("");
    }
    async function lookup(q) {
      const w = clean(q); if (!w) return;
      const my = ++seq; sugg.innerHTML = "";
      out.innerHTML = `<p class="dj-hint">Looking up ${esc(w)}…</p>`;
      // the forms the word can come from, every Jastrow entry for them, best first (pointer-only entries last)
      const found = (await jastrowFind(w, ctxEn)).filter((x) => x.jas);
      const ents = found.filter((x) => x.score > -5).slice(0, 4).map((x) => x.e);
      if (my !== seq) return;
      if (!ents.length) { out.innerHTML = `<p class="dj-hint">Jastrow has no entry for <span class="he">${esc(w)}</span>. Try the word without its prefix or suffix, or pick from the list as you type.</p>`; return; }
      // each entry: its meanings as a clean numbered list (the italic glosses, with the verb pattern), the whole entry one tap away
      out.innerHTML = ents.map((e) => { const ms = jasMeanings(e); return `<article class="dj-entry"><h3><span class="he">${esc(e.headword || "")}</span>${e.content?.morphology ? `<small>${esc(morphText(e.content.morphology))}</small>` : ""}</h3>${e.alt_headwords?.length ? `<div class="dj-alt he">${esc(e.alt_headwords.join(", "))}</div>` : ""}${ms.length ? `<ol class="dj-mean">${ms.map((m) => `<li>${m.bin ? `<span class="dj-bin">${esc(m.bin)}</span> ` : ""}${esc(m.text)}</li>`).join("")}</ol><details class="dj-full"><summary>Full entry with sources</summary>${jasSenses(e.content?.senses)}</details>` : jasSenses(e.content?.senses)}</article>`; }).join("");
      out.scrollTop = 0;
    }
    input.addEventListener("input", () => { clearTimeout(tmr); tmr = setTimeout(() => suggest(input.value), 180); });
    $(".dj-search", m).addEventListener("submit", (e) => { e.preventDefault(); lookup(input.value); });
    app.addEventListener("click", (e) => {
      if (e.target.closest("[data-close]")) return close();
      const go = e.target.closest("[data-dgo]"); if (go) { input.value = go.dataset.dgo; lookup(go.dataset.dgo); return; }
      const r = e.target.closest("[data-ref]"); if (r) { close(); openRef(r.dataset.ref); }
    });
    if (word) { input.value = word; lookup(word); } else setTimeout(() => input.focus(), 50);
  }

  function showZmanim() {
    document.querySelector(".zm-bg")?.remove();
    let day = new Date();
    const m = h(`<div class="modal-bg zm-bg"><div class="modal zm" role="dialog" aria-label="Zemanim">
      <div class="zm-h"><h2>Zemanim <span class="he">זמנים</span></h2><button class="mk-ic" data-close aria-label="Close">${ICON.close || "×"}</button></div>
      <div class="zm-body"></div></div></div>`);
    const body = $(".zm-body", m);
    const picker = (msg) => {
      body.innerHTML = `${msg ? `<p class="sub">${esc(msg)}</p>` : ""}
        <form class="zm-zip"><input name="zip" inputmode="numeric" maxlength="5" placeholder="US ZIP code" aria-label="ZIP code"><button class="btn-red" type="submit">Set</button></form>
        <button class="zm-geo" data-geo>Use my location</button>
`;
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
          () => picker("Location was blocked. Enter a ZIP code instead."), { timeout: 10000, maximumAge: 3600000 });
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
    if (parts[0] === "kuntres" && parts[1]) { if (state.view !== "home") { state.view = "home"; render(); } openSharedKuntres(parts[1]); return; }
    if (parts[0] === "chart" && parts[1]) { if (state.view !== "home") { state.view = "home"; render(); } openSharedChart(parts[1]); return; }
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

  // chart pieces: stick figures drawn for the site; the other icons are Phosphor Icons (MIT License, (c) 2023 Phosphor Icons)
  const CH_IC = {"beisdin": "<svg class=\"chi ph\" viewBox=\"0 0 256 256\" aria-hidden=\"true\"><path d=\"M24,104H48v64H32a8,8,0,0,0,0,16H224a8,8,0,0,0,0-16H208V104h24a8,8,0,0,0,4.19-14.81l-104-64a8,8,0,0,0-8.38,0l-104,64A8,8,0,0,0,24,104Zm40,0H96v64H64Zm80,0v64H112V104Zm48,64H160V104h32ZM128,41.39,203.74,88H52.26ZM248,208a8,8,0,0,1-8,8H16a8,8,0,0,1,0-16H240A8,8,0,0,1,248,208Z\"/></svg>", "house": "<svg class=\"chi ph\" viewBox=\"0 0 256 256\" aria-hidden=\"true\"><path d=\"M219.31,108.68l-80-80a16,16,0,0,0-22.62,0l-80,80A15.87,15.87,0,0,0,32,120v96a8,8,0,0,0,8,8h64a8,8,0,0,0,8-8V160h32v56a8,8,0,0,0,8,8h64a8,8,0,0,0,8-8V120A15.87,15.87,0,0,0,219.31,108.68ZM208,208H160V152a8,8,0,0,0-8-8H104a8,8,0,0,0-8,8v56H48V120l80-80,80,80Z\"/></svg>", "field": "<svg class=\"chi ph\" viewBox=\"0 0 256 256\" aria-hidden=\"true\"><path d=\"M208,56a87.53,87.53,0,0,0-31.85,6c-14.32-29.7-43.25-44.46-44.57-45.12a8,8,0,0,0-7.16,0c-1.33.66-30.25,15.42-44.57,45.12A87.53,87.53,0,0,0,48,56a8,8,0,0,0-8,8v80a88,88,0,0,0,176,0V64A8,8,0,0,0,208,56ZM120,215.56A72.1,72.1,0,0,1,56,144V128.44A72.1,72.1,0,0,1,120,200Zm0-66.1a88,88,0,0,0-64-37.09V72.44A72.1,72.1,0,0,1,120,144ZM94.15,69.11c9.22-19.21,26.41-31.33,33.85-35.9,7.44,4.58,24.63,16.7,33.84,35.9A88.61,88.61,0,0,0,128,107.36,88.57,88.57,0,0,0,94.15,69.11ZM200,144a72.1,72.1,0,0,1-64,71.56V200a72.1,72.1,0,0,1,64-71.56Zm0-31.63a88,88,0,0,0-64,37.09V144a72.1,72.1,0,0,1,64-71.56Z\"/></svg>", "pit": "<svg class=\"chi ph\" viewBox=\"0 0 256 256\" aria-hidden=\"true\"><path d=\"M128,16C87.63,16,56,35.33,56,60V196c0,24.67,31.63,44,72,44s72-19.33,72-44V60C200,35.33,168.37,16,128,16Zm0,16c26.49,0,56,11.5,56,28s-29.51,28-56,28S72,76.5,72,60,101.51,32,128,32Zm0,192c-29.83,0-56-13.08-56-28V88c13.1,9.85,33.14,16,56,16s42.9-6.2,56-16V196C184,210.92,157.83,224,128,224Z\"/></svg>", "road": "<svg class=\"chi ph\" viewBox=\"0 0 256 256\" aria-hidden=\"true\"><path d=\"M235.92,199A8,8,0,0,1,225,195.92L155.32,72H136v8a8,8,0,0,1-16,0V72H100.68L31,195.92A8,8,0,0,1,17,188.08L82.32,72H24a8,8,0,0,1,0-16H232a8,8,0,0,1,0,16H173.68L239,188.08A8,8,0,0,1,235.92,199ZM128,112a8,8,0,0,0-8,8v16a8,8,0,0,0,16,0V120A8,8,0,0,0,128,112Zm0,56a8,8,0,0,0-8,8v16a8,8,0,0,0,16,0V176A8,8,0,0,0,128,168Z\"/></svg>", "mikdash": "<svg class=\"chi ph\" viewBox=\"0 0 256 256\" aria-hidden=\"true\"><path d=\"M208,57.38V32a8,8,0,0,0-16,0V57.38A24,24,0,0,0,176,80v42.21L136,99.36V72a8,8,0,0,0-16,0V99.36L80,122.21V80A24,24,0,0,0,64,57.38V32a8,8,0,0,0-16,0V57.38A24,24,0,0,0,32,80V216a8,8,0,0,0,8,8h72a8,8,0,0,0,8-8V176a8,8,0,0,1,16,0v40a8,8,0,0,0,8,8h72a8,8,0,0,0,8-8V80A24,24,0,0,0,208,57.38ZM200,72a8,8,0,0,1,8,8v24H192V80A8,8,0,0,1,200,72ZM56,72a8,8,0,0,1,8,8v24H48V80A8,8,0,0,1,56,72Zm-8,48H64v88H48Zm80,32a24,24,0,0,0-24,24v32H80V140.64l48-27.43,48,27.43V208H152V176A24,24,0,0,0,128,152Zm64,56V120h16v88Z\"/></svg>", "ox": "<svg class=\"chi ph\" viewBox=\"0 0 256 256\" aria-hidden=\"true\"><path d=\"M104,192a8,8,0,0,1-8,8H80a8,8,0,0,1,0-16H96A8,8,0,0,1,104,192Zm72-8H160a8,8,0,0,0,0,16h16a8,8,0,0,0,0-16Zm-76-48a12,12,0,1,0-12-12A12,12,0,0,0,100,136Zm56,0a12,12,0,1,0-12-12A12,12,0,0,0,156,136Zm88.39-13.88A16,16,0,0,1,232,128H200v32a40,40,0,0,1-24,72H80a40,40,0,0,1-24-72V128H24A16,16,0,0,1,8.31,109,56.13,56.13,0,0,1,63.22,64h1.64A55.83,55.83,0,0,1,48,24a8,8,0,0,1,16,0,40,40,0,0,0,40,40h48a40,40,0,0,0,40-40,8,8,0,0,1,16,0,55.83,55.83,0,0,1-16.86,40h1.64a56.13,56.13,0,0,1,54.91,45A15.82,15.82,0,0,1,244.39,122.12ZM72,152.8a40.57,40.57,0,0,1,8-.8h96a40.57,40.57,0,0,1,8,.8V104a24,24,0,0,0-24-24H96a24,24,0,0,0-24,24ZM56,112v-8a39.81,39.81,0,0,1,8-24h-.8A40.09,40.09,0,0,0,24,112Zm144,80a24,24,0,0,0-24-24H80a24,24,0,0,0,0,48h96A24,24,0,0,0,200,192Zm32-80a40.08,40.08,0,0,0-39.2-32H192a39.81,39.81,0,0,1,8,24v8Z\"/></svg>", "donkey": "<svg class=\"chi ph\" viewBox=\"0 0 256 256\" aria-hidden=\"true\"><path d=\"M136,100a12,12,0,1,1-12-12A12,12,0,0,1,136,100Zm96,29.48A104.29,104.29,0,0,1,130.1,232l-2.17,0a103.32,103.32,0,0,1-69.26-26A8,8,0,1,1,69.34,194a84.71,84.71,0,0,0,20.1,13.37L116,170.84c-22.78-9.83-47.47-5.65-61.4-3.29A31.84,31.84,0,0,1,23.3,154.72l-.3-.43-13.78-22a8,8,0,0,1,2.59-11.05L112,59.53V32a8,8,0,0,1,8-8h8A104,104,0,0,1,232,129.48Zm-16-.22A88,88,0,0,0,128,40V64a8,8,0,0,1-3.81,6.81L27.06,130.59l9.36,15A15.92,15.92,0,0,0,52,151.77c16-2.7,48.77-8.24,78.07,8.18A40.06,40.06,0,0,0,168,120a8,8,0,0,1,16,0,56.07,56.07,0,0,1-51.8,55.83l-27.11,37.28A90.89,90.89,0,0,0,129.78,216,88.29,88.29,0,0,0,216,129.26Z\"/></svg>", "ring": "<svg class=\"chi ph\" viewBox=\"0 0 256 256\" aria-hidden=\"true\"><path d=\"M235.33,116.72,139.28,20.66a16,16,0,0,0-22.56,0l-96,96.06a16,16,0,0,0,0,22.56l96.05,96.06h0a16,16,0,0,0,22.56,0l96.05-96.06a16,16,0,0,0,0-22.56ZM128,224h0L32,128,128,32,224,128Z\"/></svg>", "money": "<svg class=\"chi ph\" viewBox=\"0 0 256 256\" aria-hidden=\"true\"><path d=\"M184,89.57V84c0-25.08-37.83-44-88-44S8,58.92,8,84v40c0,20.89,26.25,37.49,64,42.46V172c0,25.08,37.83,44,88,44s88-18.92,88-44V132C248,111.3,222.58,94.68,184,89.57ZM232,132c0,13.22-30.79,28-72,28-3.73,0-7.43-.13-11.08-.37C170.49,151.77,184,139,184,124V105.74C213.87,110.19,232,122.27,232,132ZM72,150.25V126.46A183.74,183.74,0,0,0,96,128a183.74,183.74,0,0,0,24-1.54v23.79A163,163,0,0,1,96,152,163,163,0,0,1,72,150.25Zm96-40.32V124c0,8.39-12.41,17.4-32,22.87V123.5C148.91,120.37,159.84,115.71,168,109.93ZM96,56c41.21,0,72,14.78,72,28s-30.79,28-72,28S24,97.22,24,84,54.79,56,96,56ZM24,124V109.93c8.16,5.78,19.09,10.44,32,13.57v23.37C36.41,141.4,24,132.39,24,124Zm64,48v-4.17c2.63.1,5.29.17,8,.17,3.88,0,7.67-.13,11.39-.35A121.92,121.92,0,0,0,120,171.41v23.46C100.41,189.4,88,180.39,88,172Zm48,26.25V174.4a179.48,179.48,0,0,0,24,1.6,183.74,183.74,0,0,0,24-1.54v23.79a165.45,165.45,0,0,1-48,0Zm64-3.38V171.5c12.91-3.13,23.84-7.79,32-13.57V172C232,180.39,219.59,189.4,200,194.87Z\"/></svg>", "shtar": "<svg class=\"chi ph\" viewBox=\"0 0 256 256\" aria-hidden=\"true\"><path d=\"M96,104a8,8,0,0,1,8-8h64a8,8,0,0,1,0,16H104A8,8,0,0,1,96,104Zm8,40h64a8,8,0,0,0,0-16H104a8,8,0,0,0,0,16Zm128,48a32,32,0,0,1-32,32H88a32,32,0,0,1-32-32V64a16,16,0,0,0-32,0c0,5.74,4.83,9.62,4.88,9.66h0A8,8,0,0,1,24,88a7.89,7.89,0,0,1-4.79-1.61h0C18.05,85.54,8,77.61,8,64A32,32,0,0,1,40,32H176a32,32,0,0,1,32,32V168h8a8,8,0,0,1,4.8,1.6C222,170.46,232,178.39,232,192ZM96.26,173.48A8.07,8.07,0,0,1,104,168h88V64a16,16,0,0,0-16-16H67.69A31.71,31.71,0,0,1,72,64V192a16,16,0,0,0,32,0c0-5.74-4.83-9.62-4.88-9.66A7.82,7.82,0,0,1,96.26,173.48ZM216,192a12.58,12.58,0,0,0-3.23-8h-94a26.92,26.92,0,0,1,1.21,8,31.82,31.82,0,0,1-4.29,16H200A16,16,0,0,0,216,192Z\"/></svg>", "fire": "<svg class=\"chi ph\" viewBox=\"0 0 256 256\" aria-hidden=\"true\"><path d=\"M183.89,153.34a57.6,57.6,0,0,1-46.56,46.55A8.75,8.75,0,0,1,136,200a8,8,0,0,1-1.32-15.89c16.57-2.79,30.63-16.85,33.44-33.45a8,8,0,0,1,15.78,2.68ZM216,144a88,88,0,0,1-176,0c0-27.92,11-56.47,32.66-84.85a8,8,0,0,1,11.93-.89l24.12,23.41,22-60.41a8,8,0,0,1,12.63-3.41C165.21,36,216,84.55,216,144Zm-16,0c0-46.09-35.79-85.92-58.21-106.33L119.52,98.74a8,8,0,0,1-13.09,3L80.06,76.16C64.09,99.21,56,122,56,144a72,72,0,0,0,144,0Z\"/></svg>", "man": "<svg class=\"chi fig\" viewBox=\"0 0 256 256\" aria-hidden=\"true\"><circle cx=\"128\" cy=\"58\" r=\"26\"/><path d=\"M128 84v84M128 112 90 142M128 112l38 30M128 168 100 226M128 168l28 58\"/></svg>", "woman": "<svg class=\"chi fig\" viewBox=\"0 0 256 256\" aria-hidden=\"true\"><circle cx=\"128\" cy=\"58\" r=\"26\"/><path d=\"M128 84v28M128 106 90 136M128 106l38 30\"/><path d=\"M128 112 92 190h72z\"/><path d=\"M114 190v36M142 190v36\"/></svg>", "two": "<svg class=\"chi fig\" viewBox=\"0 0 256 256\" aria-hidden=\"true\"><g transform=\"translate(-30 26) scale(.8)\"><circle cx=\"128\" cy=\"58\" r=\"26\"/><path d=\"M128 84v84M128 112 90 142M128 112l38 30M128 168 100 226M128 168l28 58\"/></g><g transform=\"translate(80 26) scale(.8)\"><circle cx=\"128\" cy=\"58\" r=\"26\"/><path d=\"M128 84v84M128 112 90 142M128 112l38 30M128 168 100 226M128 168l28 58\"/></g></svg>"};

  // =====================================================================
  // Charts: each user's own diagrams (board, machlokes table, ✓/✗ matrix, sugya flow), saved to their account.
  // Storage: "charts" = index [{id,title,ref,kind,updated}], "chart:<id>" = the chart. store.set syncs both to Firebase.
  // =====================================================================
  const CH_PAL = [
    ["People", [["man", "Man"], ["woman", "Woman"], ["two", "Two people"], ["beisdin", "Beis din"]]],
    ["Places", [["zone", "Area (yard, field)"], ["house", "House"], ["field", "Field"], ["pit", "Pit"], ["road", "Road"], ["mikdash", "Mikdash"]]],
    ["Animals & things", [["ox", "Ox / cow"], ["donkey", "Donkey"], ["ring", "Ring"], ["money", "Money"], ["shtar", "Shtar"], ["fire", "Fire"]]],
  ];
  const CH_RULES = ["חייב", "פטור", "מותר", "אסור", "כשר", "פסול", "יצא", "לא יצא"];
  const CH_KINDS = {
    whiteboard: ["Blank whiteboard", "Draw and write freely"],
    board: ["Board", "Place people, places and things; connect them with arrows"],
    table: ["Machlokes table", "Shitos across, cases down, a ruling row"],
    matrix: ["✓ / ✗ matrix", "Who holds what, at a glance"],
    flow: ["Sugya flow", "Numbered steps: question, answer, proof"],
  };
  // small drawings that show what each kind of chart looks like
  const CH_THUMB = {
    whiteboard: '<svg viewBox="0 0 160 100"><path d="M22 62c10-22 22-30 30-18s-6 22 6 22 18-30 30-26 4 26 16 24 14-18 26-20" stroke="#7a1f2b" stroke-width="3.2" fill="none" stroke-linecap="round"/><path d="M30 30h34M30 40h22" stroke="#2456a6" stroke-width="3" stroke-linecap="round"/><path d="M104 80l26-26" stroke="#1d1913" stroke-width="3" stroke-linecap="round"/></svg>',
    board: '<svg viewBox="0 0 160 100" fill="none" stroke-linecap="round" stroke-linejoin="round"><rect x="78" y="14" width="66" height="72" rx="10" stroke="#c9b597" stroke-width="2" stroke-dasharray="5 5" fill="#f1e6d2"/><g stroke="#4a1f26" stroke-width="3"><circle cx="34" cy="30" r="7"/><path d="M34 37v22M34 44l-9 8M34 44l9 8M34 59l-7 14M34 59l7 14"/><circle cx="112" cy="36" r="7"/><path d="M112 43v22M112 50l-9 8M112 50l9 8M112 65l-7 14M112 65l7 14"/></g><path d="M48 52h44" stroke="#7a1f2b" stroke-width="3"/><path d="M86 46l8 6-8 6" stroke="#7a1f2b" stroke-width="3"/></svg>',
    table: '<svg viewBox="0 0 160 100"><rect x="14" y="14" width="132" height="72" rx="8" fill="#fffdf8" stroke="#d3c3a5" stroke-width="2"/><rect x="14" y="14" width="132" height="18" rx="8" fill="#4a1f26"/><path d="M14 50h132M14 68h132M58 14v72M102 14v72" stroke="#d3c3a5" stroke-width="2"/><rect x="15" y="69" width="130" height="16" fill="#7a1f2b" opacity=".12"/><path d="M68 41h24M112 41h24M68 59h18M112 59h22" stroke="#7b6957" stroke-width="3" stroke-linecap="round"/></svg>',
    matrix: '<svg viewBox="0 0 160 100" fill="none" stroke-linecap="round" stroke-linejoin="round"><rect x="14" y="14" width="132" height="72" rx="8" fill="#fffdf8" stroke="#d3c3a5" stroke-width="2"/><rect x="14" y="14" width="132" height="18" rx="8" fill="#4a1f26"/><path d="M14 50h132M14 68h132M58 14v72M102 14v72" stroke="#d3c3a5" stroke-width="2"/><path d="M72 41l5 5 10-10M118 59l5 5 10-10" stroke="#2f7d6d" stroke-width="3.4"/><path d="M118 36l12 10M130 36l-12 10M74 54l12 10M86 54l-12 10" stroke="#7a1f2b" stroke-width="3.4"/></svg>',
    flow: '<svg viewBox="0 0 160 100" fill="none"><path d="M38 28v44" stroke="#c9b597" stroke-width="3"/><g fill="#4a1f26"><circle cx="38" cy="22" r="9"/><circle cx="38" cy="50" r="9"/><circle cx="38" cy="78" r="9"/></g><g stroke-linecap="round" stroke-width="4"><path d="M58 22h64" stroke="#b7798a"/><path d="M58 50h48" stroke="#2f7d6d"/><path d="M58 78h70" stroke="#5b7fa6"/></g><path d="M134 76c14-10 14-40 -4-52" stroke="#7a1f2b" stroke-width="2.4" stroke-dasharray="5 5"/></svg>',
  };
  const chUid = () => Math.random().toString(36).slice(2, 9);
  const chIndex = () => store.get("charts", []);
  function chBlank(kind, ref) {
    const c = { id: chUid(), title: "", ref, kind, updated: Date.now() };
    if (kind === "whiteboard") c.wb = { strokes: [], texts: [] };
    if (kind === "board") c.board = { items: [], links: [] };
    if (kind === "table") c.table = { cols: ["", ""], rows: [{ label: "", cells: ["", ""] }, { label: "", cells: ["", ""] }, { label: "", cells: ["", ""], v: true }] };
    if (kind === "matrix") c.table = { matrix: true, cols: ["", "", ""], rows: [{ label: "", cells: ["", "", ""] }, { label: "", cells: ["", "", ""] }] };
    if (kind === "flow") c.flow = { steps: [{ id: chUid(), type: "q", text: "", note: "" }, { id: chUid(), type: "a", text: "", note: "" }] };
    return c;
  }
  let chSaveT = 0;
  function chSave(c) {
    if (c._ro) return;
    c.updated = Date.now();
    clearTimeout(chSaveT);
    const st = document.querySelector(".ch-saved-st"); if (st) st.textContent = "Saving…";
    chSaveT = setTimeout(() => {
      const st2 = document.querySelector(".ch-saved-st"); if (st2) st2.textContent = cloud.user ? "Saved to your account" : "Saved on this device";
      store.set("chart:" + c.id, c);
      const idx = chIndex().filter((x) => x.id !== c.id);
      store.set("charts", [{ id: c.id, title: c.title, ref: c.ref, kind: c.kind, updated: c.updated }, ...idx]);
    }, 350);
  }
  function chDelete(id) {
    store.set("charts", chIndex().filter((x) => x.id !== id));
    try { localStorage.removeItem("shali-preview:chart:" + id); } catch { /* ignore */ }
    store.set("chart:" + id, null);
  }

  // ---------- Flow: the Otzar's own chart of the daf's sugya, built from each line's role (question, answer, challenge, proof).
  // It opens read-only; "Make a copy" saves the reader's own copy to their charts. The base is never changed or saved.
  const FLOW_TYPE = { question: "q", answer: "a", attack: "c", defense: "a", proof: "p", statement: "n" };
  function baseFlow(page) {
    const steps = [];
    let last = null;
    (page.streams.gemara || []).forEach((p) => {
      const type = FLOW_TYPE[p.tag] || "n";
      const en = stripTags(p.literal || p.html || "").trim();
      // consecutive lines with the same role in the same passage are one step
      if (last && last.type === type && last.seg === p.seg) { last.he.push(p.he); if (en) last.en.push(en); return; }
      last = { id: chUid(), type, seg: p.seg, he: [p.he], en: en ? [en] : [] };
      steps.push(last);
    });
    const short = (t, n) => (t.length > n ? t.slice(0, n).replace(/\s+\S*$/, "") + " …" : t);
    const out = steps.map((x) => ({ id: x.id, type: x.type, text: short(x.he.join(" ").replace(NIKUD, ""), 90), note: short(x.en.join(" "), 160) }));
    // a challenge refers back to what it challenges; an answer to the question or challenge it answers
    out.forEach((x, i) => {
      const back = (types) => { for (let j = i - 1; j >= 0; j--) if (types.includes(out[j].type)) return j + 1; return null; };
      if (x.type === "c") x.refTo = back(["a", "n", "p"]);
      else if (x.type === "a" && i && ["q", "c"].includes(out[i - 1].type)) x.refTo = null;   // right after it: the order says it
      else if (x.type === "a") x.refTo = back(["q", "c"]);
    });
    return { id: "base-" + page.id, kind: "flow", title: `Flow · ${page.sub}`, ref: page.sub, flow: { steps: out }, updated: Date.now(), _ro: true, _base: true };
  }
  // ---------- written daf notes (data/notes, shipped as site/notes): our own Flows per daf, Foundations per perek ----------
  const noteSlug = (book) => String(book || "").replace(/\s+/g, "_");
  const notesCache = new Map();
  const notesGet = (path) => (notesCache.has(path) ? notesCache.get(path) : notesCache.set(path, fetch("notes/" + path).then((r) => (r.ok ? r.json() : null)).catch(() => null)).get(path));
  // a read-only chart on screen: nothing can be changed until you make a copy
  function chReadOnly(body) { body.classList.add("ro"); body.querySelectorAll("[contenteditable]").forEach((x) => x.setAttribute("contenteditable", "false")); body.onclick = body.oninput = body.onchange = null; body.querySelectorAll("select, input").forEach((x) => (x.disabled = true)); }
  function chCopy(c) { const n = JSON.parse(JSON.stringify(c)); delete n._ro; delete n._base; n.id = chUid(); n.title = `${c.title} (my copy)`; chSave(n); toast("Saved to your charts"); showCharts(n); }
  // the written Flow for a daf as charts: the sugya flow, and a machlokes table when the daf has one
  function writtenFlow(page, w) {
    const flow = { id: "base-" + page.id, kind: "flow", title: `Flow · ${page.sub}`, ref: page.sub, updated: Date.now(), _ro: true, _base: true,
      flow: { steps: (w.steps || []).map((x) => ({ id: chUid(), type: x.type || "n", text: x.he || "", note: x.en || "", refTo: x.refTo || null })) } };
    const m = w.machlokes;
    const table = m?.cols?.length ? { id: "base-t-" + page.id, kind: "table", title: `${m.title || "Machlokes"} · ${page.sub}`, ref: page.sub, updated: Date.now(), _ro: true, _base: true,
      table: { cols: m.cols, rows: (m.rows || []).map((r) => ({ label: r.label || "", cells: r.cells || [] })).concat(m.ruling ? [{ label: "Ruling", cells: [].concat(m.ruling), v: true }] : []) } } : null;
    return { flow, table, summary: w.summary || "" };
  }
  // Flow opens beside the daf (like Connections), not over the whole screen; your copy opens in Charts to edit
  async function showFlowPanel(page) {
    const open = document.querySelector(".sheet.flow"); document.querySelector(".sheet")?.remove();
    if (open) return;   // the button toggles the panel
    const w = await notesGet(`flow/${noteSlug(page.book)}-${page.daf}.json`);
    const { flow, table, summary } = w ? writtenFlow(page, w) : { flow: baseFlow(page), table: null, summary: "" };
    const sheet = h(`<aside class="sheet flow" aria-label="Flow">
      <div class="sheet-h"><h3>Flow</h3><small class="fl-ro">Otzar's chart · ${w ? "written" : "automatic"} · read only</small><span class="sp"></span><button class="mk-ic" data-close aria-label="Close">${ICON.close}</button></div>
      <div class="sheet-b">${summary ? `<p class="fl-sum">${esc(summary)}</p>` : ""}
        <div class="fl-h"><b>Sugya flow</b><button class="ch-act pri" data-copy="flow">Make a copy</button></div><div class="ch-body" data-c="flow"></div>
        ${table ? `<div class="fl-h"><b>${esc(table.title.replace(/ · .*$/, ""))}</b><button class="ch-act" data-copy="table">Make a copy</button></div><div class="ch-body" data-c="table"></div>` : ""}</div></aside>`);
    const fb = $('[data-c="flow"]', sheet); chFlow(fb, flow); chReadOnly(fb);
    if (table) { const tb = $('[data-c="table"]', sheet); chTable(tb, table); chReadOnly(tb); }
    sheet.addEventListener("click", (e) => {
      if (e.target.closest("[data-close]")) return sheet.remove();
      const cp = e.target.closest("[data-copy]"); if (cp) { sheet.remove(); chCopy(cp.dataset.copy === "table" ? table : flow); }
    });
    document.querySelector(".mk-stage").appendChild(sheet);
  }
  // Foundations: the perek's key concepts, Hebrew term first, each in two or three plain sentences
  async function showFoundations(page) {
    const open = document.querySelector(".sheet.found"); document.querySelector(".sheet")?.remove();
    if (open) return;
    const f = await notesGet(`foundations/${noteSlug(page.book)}-perek-${page.perekNum}.json`);
    const sheet = h(`<aside class="sheet flow found" aria-label="Foundations">
      <div class="sheet-h"><h3>Foundations</h3><small class="fl-ro">${esc(page.head?.name ? `${page.head.ord} · ${page.head.name}` : "This perek")}</small><span class="sp"></span><button class="mk-ic" data-close aria-label="Close">${ICON.close}</button></div>
      <div class="sheet-b">${f?.terms?.length ? f.terms.map((t) => `<div class="fd-t"><div class="fd-h"><b>${esc(t.en || "")}</b><span class="he">${esc(t.he || "")}</span></div><p>${esc(t.explain || "")}</p></div>`).join("") : `<p class="sub">Foundations for this perek aren't written yet.</p>`}</div></aside>`);
    sheet.addEventListener("click", (e) => { if (e.target.closest("[data-close]")) sheet.remove(); });
    document.querySelector(".mk-stage").appendChild(sheet);
  }
  // ---------- Tannaim & Amoraim: the sages on the daf (names from data/sages.json, built from Sefaria's topics) ----------
  // Each name's Hebrew forms are matched on the Gemara, longest first, with a prefix letter allowed (דרב הונא, ורבי יוחנן).
  // The card (bio, generation, teachers and students) is read from Sefaria when it opens.
  let SAGES = null, sagesLoad = null, SAGE_BY = null, SAGE_FORMS = null;
  const loadSages = () => (sagesLoad ||= fetch("data/sages.json").then((r) => (r.ok ? r.json() : null)).then((d) => {
    if (!d) return;
    SAGES = d.people; SAGE_BY = new Map(SAGES.map((p) => [p.slug, p])); SAGE_FORMS = new Map();
    const COMMON = new Set(["אבא", "בר", "בן", "רבינו", "מר", "אחר", "אחרים", "חכמים", "רבנן", "תנא", "זקן", "הזקן", "נשיא"]);   // ordinary words (or a nickname like אחר, "another") when they stand alone
    // a form shared by several people goes to the one Sefaria gives a generation to (the Talmud's usual sage of that name)
    SAGES.slice().sort((a, b) => (b.gen ? 1 : 0) - (a.gen ? 1 : 0)).forEach((p) => p.he.forEach((f) => {
      const k = f.replace(/['"]/g, ""); if (k.length < 2 || COMMON.has(k)) return;
      if (!SAGE_FORMS.has(k)) SAGE_FORMS.set(k, p.slug);
    }));
  }).catch(() => {}));
  const plainW = (t) => String(t).replace(NIKUD, "").replace(/[^א-ת]/g, "");
  function findSages(words) {
    // words: plain Hebrew tokens of one passage → [{from, to, slug}]
    const out = [];
    for (let i = 0; i < words.length; ) {
      let hit = null;
      for (let n = Math.min(6, words.length - i); n >= 1 && !hit; n--) {
        const seq = words.slice(i, i + n);
        const tries = [seq.join(" ")];
        if (/^[ודלכמשב]/.test(seq[0]) && seq[0].length > 2) tries.push([seq[0].slice(1), ...seq.slice(1)].join(" "));
        for (const t of tries) { const slug = SAGE_FORMS.get(t); if (slug) { hit = { from: i, to: i + n, slug }; break; } }
      }
      if (hit) { out.push(hit); i = hit.to; } else i++;
    }
    return out;
  }
  async function markSages(inner, page) {
    await loadSages(); if (!SAGE_FORMS) return;
    const found = [];
    (page.streams.gemara || []).forEach((p) => {
      const els = []; for (let i = p.from; i < p.to; i++) { const w = inner.querySelector(`.w[data-w="${p.key}:${i}"]`); if (w) els.push(w); }
      findSages(els.map((w) => plainW(w.textContent))).forEach((m) => {
        els.slice(m.from, m.to).forEach((w) => { w.dataset.sage = m.slug; w.classList.add("sage"); });
        if (!found.includes(m.slug)) found.push(m.slug);
      });
    });
    page.sages = found;
  }
  const GEN_YEARS = { Z: [-200, 10], T1: [10, 80], T2: [80, 110], T3: [110, 135], T4: [135, 170], T5: [170, 200], T6: [200, 220], A1: [220, 250], A2: [250, 290], A3: [290, 320], A4: [320, 350], A5: [350, 375], A6: [375, 425], A7: [425, 460], A8: [460, 500] };
  const genText = (g) => (!g ? "" : g[0] === "T" ? `Tanna · ${g.slice(1) ? ORDN(+g.slice(1)) + " generation" : ""}` : g[0] === "A" ? `Amora · ${ORDN(+g.slice(1))} generation` : g[0] === "Z" ? "Zugot (pairs)" : g);
  const ORDN = (n) => (n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : n + "th");
  async function showSages(page) {
    const open = document.querySelector(".sheet.sages"); document.querySelector(".sheet")?.remove();
    if (open) return;
    await loadSages();
    if (!page.sages) { const inner = document.querySelector(".leaf:not(.turning) .leaf-inner"); if (inner) await markSages(inner, page); }
    const list = (page.sages || []).map((s) => SAGE_BY.get(s)).filter(Boolean);
    const sheet = h(`<aside class="sheet flow sages" aria-label="Tannaim and Amoraim">
      <div class="sheet-h"><h3>Tannaim &amp; Amoraim</h3><small class="fl-ro">${list.length} on this daf · tap a name</small><span class="sp"></span><button class="mk-ic" data-close aria-label="Close">${ICON.close}</button></div>
      <div class="sheet-b"><div class="sg-list">${list.map((p) => `<button class="sg-row" data-sg="${esc(p.slug)}"><b>${esc(p.en)}</b><span class="he">${esc(p.heName)}</span><small>${esc(genText(p.gen))}</small></button>`).join("") || `<p class="sub">No Tannaim or Amoraim found on this daf.</p>`}</div><div class="sg-card"></div></div></aside>`);
    sheet.addEventListener("click", (e) => {
      if (e.target.closest("[data-close]")) return sheet.remove();
      if (e.target.closest("[data-back]")) { $(".sg-card", sheet).innerHTML = ""; $(".sg-list", sheet).hidden = false; return; }
      const r = e.target.closest("[data-sg]"); if (r) sageCard(r.dataset.sg);
    });
    document.querySelector(".mk-stage").appendChild(sheet);
  }
  const sageCache = new Map();
  async function sageCard(slug) {
    const sheet = document.querySelector(".sheet.sages"); if (!sheet) return;
    const card = $(".sg-card", sheet), list = $(".sg-list", sheet), p = SAGE_BY?.get(slug) || { slug, en: slug, heName: "", gen: "" };
    list.hidden = true;
    card.innerHTML = `<button class="linkish" data-back>‹ All on this daf</button><p class="sub">Loading…</p>`;
    let d = sageCache.get(slug); if (!d) { d = await sget(`/api/topics/${encodeURIComponent(slug)}?with_links=1`).catch(() => null); sageCache.set(slug, d); }
    if (!document.contains(card)) return;
    const links = (k) => (d?.links?.[k]?.links || []).map((x) => x.topic).filter((x) => SAGE_BY?.has(x));
    const chips = (arr) => arr.map((x) => `<button class="chip" data-sg="${esc(x)}">${esc(SAGE_BY.get(x).en)}</button>`).join("");
    const yr = GEN_YEARS[p.gen];
    const pos = (y) => Math.max(0, Math.min(100, ((y + 200) / 700) * 100));   // the bar spans 200 BCE to 500 CE
    const bio = d?.description?.en || "";
    card.innerHTML = `<button class="linkish" data-back>‹ All on this daf</button>
      <div class="sg-hd"><b>${esc(p.en)}</b><span class="he">${esc(p.heName)}</span></div>
      <div class="sg-gen">${esc(genText(p.gen)) || "Generation not listed"}</div>
      ${yr ? `<div class="sg-era"><span style="left:${pos(yr[0])}%;width:${Math.max(2, pos(yr[1]) - pos(yr[0]))}%"></span></div><div class="sg-era-k"><span>Zugot</span><span>Tannaim</span><span>Amoraim</span></div>` : ""}
      ${bio ? `<p class="sg-bio">${esc(bio)}</p>` : `<p class="sub">Sefaria has no biography for this sage yet.</p>`}
      ${links("learned-from").length ? `<div class="sg-k">Teachers</div>${chips(links("learned-from"))}` : ""}
      ${links("taught").length ? `<div class="sg-k">Students</div>${chips(links("taught"))}` : ""}`;
  }
  function showCharts(open) {
    document.querySelector(".ch-bg")?.remove();
    const ref = state.view === "reader" ? curRef().ref : "";
    const m = h(`<div class="modal-bg ch-bg"><div class="ch-app" role="dialog" aria-label="Charts"></div></div>`);
    const app = $(".ch-app", m);
    const close = () => m.remove();
    m.addEventListener("click", (e) => { if (e.target === m) close(); });
    document.addEventListener("keydown", function esc(e) { if (!m.isConnected) return document.removeEventListener("keydown", esc); if (e.key === "Escape" && !e.target.closest("[contenteditable],input")) close(); });
    document.body.appendChild(m);

    function home() {
      const all = chIndex();
      const here = all.filter((x) => ref && x.ref === ref), rest = all.filter((x) => !(ref && x.ref === ref));
      const when = (t) => { const d = Math.round((Date.now() - t) / 864e5); return d <= 0 ? "today" : d === 1 ? "yesterday" : d < 30 ? d + " days ago" : new Date(t).toLocaleDateString(); };
      const card = (x) => `<button class="ch-saved" data-open="${x.id}"><span class="ch-th sm">${CH_THUMB[x.kind] || ""}</span><span class="ch-st"><b>${esc(x.title || "Untitled")}</b><small>${esc(CH_KINDS[x.kind]?.[0] || "")}${x.ref ? " · " + esc(x.ref) : ""} · ${when(x.updated)}</small></span></button>`;
      app.innerHTML = `<div class="ch-h"><div class="ch-hd"><h2>Charts</h2><small>Your own diagrams for any sugya${cloud.user ? ", saved to your account" : ""}.</small></div><span class="sp"></span><button class="mk-ic" data-close aria-label="Close">${ICON.close}</button></div>
        <div class="ch-home"><div class="ch-in">
          <div class="ch-sec">Start a new chart${ref ? ` <span class="ch-on">on ${esc(ref)}</span>` : ""}</div>
          <div class="ch-new">${Object.entries(CH_KINDS).map(([k, [t, d]]) => `<button data-new="${k}" class="${k === "whiteboard" ? "wide" : ""}"><span class="ch-th">${CH_THUMB[k]}</span><span class="ch-nt"><b>${t}</b><small>${d}</small></span></button>`).join("")}</div>
          ${here.length ? `<div class="ch-sec">On this page</div><div class="ch-list">${here.map(card).join("")}</div>` : ""}
          ${rest.length ? `<div class="ch-sec">${here.length ? "All my charts" : "My charts"}</div><div class="ch-list">${rest.map(card).join("")}</div>` : here.length ? "" : `<p class="ch-empty">Charts you make show up here${cloud.user ? "." : ". Sign in to keep them on all your devices."}</p>`}
        </div></div>`;
      app.onclick = (e) => {
        if (e.target.closest("[data-close]")) return close();
        const n = e.target.closest("[data-new]"); if (n) { const c = chBlank(n.dataset.new, ref); chSave(c); return edit(c); }
        const o = e.target.closest("[data-open]"); if (o) { const c = store.get("chart:" + o.dataset.open, null); if (c) edit(c); else toast("That chart isn't on this device yet."); }
      };
    }

    function edit(c) {
      app.classList.remove("kt-fit");
      app.innerHTML = `<div class="ch-h"><button class="ch-back" data-home>${ICON.left}<span>Charts</span></button>
          <input class="ch-title" placeholder="Name this chart" value="${esc(c.title)}" aria-label="Chart name">
          ${c._ro ? `<span class="ch-ref">${esc(c.ref || "")}</span>` : `<button class="ch-ref ch-attach" data-attach title="Which text this chart belongs to">${c.ref ? esc(c.ref) : "Attach to a text"}</button>`}<span class="sp"></span>
          ${c._ro ? `<span class="ch-ro">${c._base ? "Otzar's chart · read only" : `Shared with you${c._by ? " by " + esc(c._by) : ""}`}</span><button class="ch-act pri" data-copy>${c._base ? "Make a copy" : "Save a copy"}</button>` : `<span class="ch-saved-st">${cloud.user ? "Saved to your account" : "Saved on this device"}</span>`}
          <button class="ch-act" data-pdf>Export PDF</button>${c._ro ? "" : `<button class="ch-act" data-share>Share</button><button class="ch-del" data-del>Delete</button>`}<button class="mk-ic" data-close aria-label="Close">${ICON.close}</button></div>
        <div class="ch-body"></div>`;
      $(".ch-title", app).oninput = (e) => { c.title = e.target.value; chSave(c); };
      if (c._ro) $(".ch-title", app).readOnly = true;
      app.onclick = (e) => {
        if (e.target.closest("[data-close]")) return close();
        if (e.target.closest("[data-home]")) return home();
        if (e.target.closest("[data-del]")) { if (confirm("Delete this chart? This can't be undone.")) { chDelete(c.id); home(); } }
        if (e.target.closest("[data-pdf]")) chExport(c, app);
        if (e.target.closest("[data-share]")) chShare(c);
        if (e.target.closest("[data-attach]")) chAttach(c, () => edit(c));
        if (e.target.closest("[data-copy]")) { const n = JSON.parse(JSON.stringify(c)); delete n._ro; delete n._by; delete n.shareId; n.id = chUid(); n.title = c._base ? `${c.title} (my copy)` : n.title || "Shared chart"; delete n._base; chSave(n); toast("Saved to your charts"); edit(n); }
      };
      const body = $(".ch-body", app);
      if (c.kind === "whiteboard") chWhiteboard(body, c);
      else if (c.kind === "board") chBoard(body, c);
      else if (c.kind === "flow") chFlow(body, c);
      else chTable(body, c);
      // a read-only chart (shared with you, or the Otzar's own): nothing on it can be changed until you make a copy
      if (c._ro) { body.classList.add("ro"); body.querySelectorAll("[contenteditable]").forEach((x) => x.setAttribute("contenteditable", "false")); body.onclick = body.oninput = body.onchange = null; body.querySelectorAll("select, input").forEach((x) => (x.disabled = true)); }
    }
    const first = open && (typeof open === "object" ? open : store.get("chart:" + open, null));
    first ? edit(first) : home();
  }


  // ---------- attach a chart to a text (a chart made from the Charts screen starts unattached) ----------
  function chAttach(c, done) {
    document.querySelector(".cha-bg")?.remove();
    const here = state.view === "reader" ? curRef().ref : "";
    const m = h(`<div class="modal-bg cha-bg"><div class="modal cha" role="dialog" aria-label="Attach to a text">
      <div class="zm-h"><h2>Attach to a text</h2><button class="mk-ic" data-close aria-label="Close">${ICON.close}</button></div>
      <p class="sub">The chart shows up under "On this page" whenever you open that text.${c.ref ? ` Now attached to <b>${esc(c.ref)}</b>.` : ""}</p>
      ${here && here !== c.ref ? `<button class="cha-here" data-here>Attach to ${esc(here)}</button>` : ""}
      <form class="chs-row cha-form"><input name="ref" placeholder="Any text, e.g. Bava Kamma 24b or Rashi on Genesis 1:1" aria-label="Reference" autocomplete="off"><button class="btn-red" type="submit">Attach</button></form>
      ${c.ref ? '<button class="cha-off" data-off>Detach from this text</button>' : ""}
      <p class="cha-err" hidden></p></div></div>`);
    const set = (ref) => { c.ref = ref; chSave(c); m.remove(); toast(ref ? "Attached to " + ref : "Detached"); done(); };
    m.onclick = (e) => {
      if (e.target === m || e.target.closest("[data-close]")) return m.remove();
      if (e.target.closest("[data-here]")) return set(here);
      if (e.target.closest("[data-off]")) return set("");
    };
    m.onsubmit = async (e) => {
      e.preventDefault();
      const q = String(new FormData(e.target).get("ref") || "").trim(); if (!q) return;
      const err = $(".cha-err", m);
      try {
        const n = await sget(`/api/name/${encodeURIComponent(q)}`);
        if (n && n.is_ref) return set(n.ref || q);
        err.hidden = false; err.textContent = "That isn't a reference we can find. Try e.g. “Berakhot 2a” or “Genesis 1:1”.";
      } catch { err.hidden = false; err.textContent = "Couldn't check that reference (offline?)."; }
    };
    document.body.appendChild(m);
    setTimeout(() => $("input", m)?.focus(), 30);
  }

  // ---------- export a chart as a PDF (the browser's print dialog, "Save as PDF") ----------
  function chExport(c, app) {
    const src = app.querySelector(".chw-board, .chb-canvas, .cht-wrap, .chf"); if (!src) return;
    document.querySelector(".ch-print")?.remove();
    const w = src.getBoundingClientRect().width, clone = src.cloneNode(true);
    clone.querySelectorAll("[contenteditable]").forEach((n) => n.removeAttribute("contenteditable"));
    clone.querySelectorAll(".chb-ll button, .chb-rs, .chf-ft, .chf-ty").forEach((n) => n.remove());
    clone.querySelectorAll(".sel").forEach((n) => n.classList.remove("sel"));
    const out = h(`<div class="ch-print"><header><h1>${esc(c.title || "Chart")}</h1><span>${esc([CH_KINDS[c.kind]?.[0], c.ref].filter(Boolean).join(" · "))}</span><small>Otzar Shalhevet</small></header><div class="ch-pr-body"></div></div>`);
    const holder = $(".ch-pr-body", out);
    holder.style.width = w + "px"; holder.style.zoom = String(Math.min(1, 1000 / w));
    holder.appendChild(clone);
    document.body.appendChild(out);
    document.documentElement.classList.add("printing-chart");
    const done = () => { document.documentElement.classList.remove("printing-chart"); out.remove(); removeEventListener("afterprint", done); };
    addEventListener("afterprint", done);
    setTimeout(() => window.print(), 60);
  }

  // ---------- share a chart: a read-only copy anyone with the link can open (and save a copy of) ----------
  async function chShare(c) {
    await cloud.ready;
    if (!cloud.user) { toast("Sign in to share charts."); return signIn(); }
    const { doc, setDoc } = cloud.fs;
    const id = c.shareId || (c.shareId = chUid() + chUid());
    const snap = JSON.parse(JSON.stringify(c)); delete snap.shareId;
    try { await setDoc(doc(cloud.db, "shares", id), { owner: cloud.user.uid, by: cloud.user.displayName || "", title: c.title || "", kind: c.kind, chart: JSON.stringify(snap), at: Date.now() }); }
    catch (e) { console.warn("share failed", e); toast("Couldn't share yet: sharing needs to be switched on in the site's Firebase settings."); return; }
    chSave(c);
    const url = location.origin + location.pathname + "#/chart/" + id;
    document.querySelector(".chs-bg")?.remove();
    const m = h(`<div class="modal-bg chs-bg"><div class="modal chs" role="dialog" aria-label="Share chart">
      <div class="zm-h"><h2>Share this chart</h2><button class="mk-ic" data-close aria-label="Close">${ICON.close}</button></div>
      <p class="sub">Anyone with this link can view it and save a copy to their own charts. If you change the chart, press Share again to update the link.</p>
      <div class="chs-row"><input readonly value="${esc(url)}" aria-label="Share link"><button class="btn-red" data-cp>Copy link</button></div>
      ${navigator.share ? '<button class="chs-native" data-ns>Send with…</button>' : ""}</div></div>`);
    m.onclick = async (e) => {
      if (e.target === m || e.target.closest("[data-close]")) return m.remove();
      if (e.target.closest("[data-cp]")) { try { await navigator.clipboard.writeText(url); toast("Link copied"); } catch { $("input", m).select(); } }
      if (e.target.closest("[data-ns]")) navigator.share({ title: c.title || "Chart", url }).catch(() => {});
    };
    document.body.appendChild(m);
  }
  async function openSharedChart(id) {
    await cloud.ready;
    if (!cloud.db) return toast("Opening a shared chart needs an internet connection.");
    const { doc, getDoc } = cloud.fs;
    try {
      const d = await getDoc(doc(cloud.db, "shares", id));
      if (!d.exists()) return toast("That shared chart isn't available anymore.");
      const v = d.data(), c = JSON.parse(v.chart);
      c._ro = true; c._by = v.by || "";
      showCharts(c);
    } catch (e) { console.warn(e); toast("Couldn't open that shared chart."); }
  }


  // =====================================================================
  // Sugya: a bound booklet a user puts together for a sugya — sources, charts, notes and section
  // dividers in their own order, read page by page like a sefer. Saved to the account like charts:
  // "kuntresim" = index [{id,title,count,updated}], "kuntres:<id>" = {id,title,items:[…],updated,shareId?}
  // items: {id,t:"source",ref,he,en,at?} | {id,t:"chart",chartId,chart?} | {id,t:"note",text} | {id,t:"div",title}
  // =====================================================================
  const kIndex = () => store.get("kuntresim", []);
  let kSaveT = 0;
  function kSave(k) {
    if (k._ro) return;
    k.updated = Date.now();
    clearTimeout(kSaveT);
    kSaveT = setTimeout(() => {
      store.set("kuntres:" + k.id, k);
      store.set("kuntresim", [{ id: k.id, title: k.title, count: k.items.length, updated: k.updated }, ...kIndex().filter((x) => x.id !== k.id)]);
    }, 300);
  }
  const kNew = (title) => ({ id: chUid(), title: title || "", items: [], updated: Date.now() });
  const kTypeName = { source: "Source", chart: "Chart", note: "Notes", div: "Section" };

  // the reader's current line → a source item (the whole segment the line belongs to, Hebrew and English)
  function kCurrentSource() {
    const b = state.book; if (!b) return null;
    const page = b.pages[b.page], list = page.streams[state.stream] || [], p = list[state.idx]; if (!p) return null;
    const same = list.map((q, i) => [q, i]).filter(([q]) => q.key === p.key);
    const he = same.map(([q]) => q.he).join(" ");
    const en = same.map(([q]) => stripTags(q.literal || q.html || "")).filter(Boolean).join(" ");
    const src = STREAM_NAME[state.stream] || p.src || "";
    // the exact place: a pasuk ("Genesis 1:1"), a Gemara section ("Berakhot 2a:3"), or the page itself
    let where = page.sub || page.ref || "";
    const ch = /^(.*?\d+):\d+(?:[–-]\d+)?$/.exec(where);
    let range = null;
    if (page.kind === "chumash" && ch && p.seg != null) { where = `${ch[1]}:${p.seg + 1}`; if (state.stream === "pasuk") range = { base: ch[1], v: p.seg + 1 }; }
    else if (page.kind === "daf" && state.stream === "gemara" && p.seg != null) where = `${page.ref}:${p.seg + 1}`;
    else where = where.replace(/:(\d+)[–-]\1$/, ":$1");
    return { id: chUid(), t: "source", ref: (src && src !== "Gemara" && src !== "Pasuk" ? src + " · " : "") + where, he, en, at: { sub: page.sub, stream: state.stream, idx: same[0][1] }, _range: range };
  }

  // "Add to kuntres" from the reader: pick which sugya (or start one)
  function kAddCurrent(given) {
    const item = given || kCurrentSource(); if (!item) return toast("Pick a line first.");
    document.querySelector(".kp-bg")?.remove();
    const list = kIndex();
    const m = h(`<div class="modal-bg kp-bg"><div class="modal kp" role="dialog" aria-label="Add to a sugya">
      <div class="zm-h"><h2>Add to a sugya <span class="he">סוגיא</span></h2><button class="mk-ic" data-close aria-label="Close">${ICON.close}</button></div>
      <div class="kp-src"><div class="he" dir="rtl">${esc(item.he.slice(0, 160))}${item.he.length > 160 ? "…" : ""}</div><small>${esc(item.ref)}</small></div>
      ${item._range ? `<div class="kp-range"><span>Pesukim</span><label>from <input type="number" min="1" name="ra" value="${item._range.v}" inputmode="numeric"></label><label>to <input type="number" min="1" name="rb" value="${item._range.v}" inputmode="numeric"></label><small>${esc(item._range.base)}</small></div>` : ""}
      ${list.length ? `<div class="kp-list">${list.map((x) => `<button data-to="${x.id}"><b>${esc(x.title || "Untitled sugya")}</b><small>${x.count || 0} pages</small></button>`).join("")}</div>` : ""}
      <form class="chs-row kp-new"><input name="t" placeholder="${list.length ? "Or start a new sugya…" : "Name your first sugya"}" aria-label="New sugya name" autocomplete="off"><button class="btn-red" type="submit">Start</button></form>
    </div></div>`);
    const put = async (k) => {
      const r = item._range; delete item._range;
      if (r) {
        let a = +$('[name="ra"]', m).value || r.v, b = +$('[name="rb"]', m).value || a; if (b < a) [a, b] = [b, a];
        if (a !== r.v || b !== r.v) {
          try {
            const g = await stext(`${r.base}:${a}-${b}`);
            const fl = (x) => (Array.isArray(x) ? x.flatMap(fl) : x ? [x] : []);
            const he = fl(g.he).map(stripTags), en = fl(g.en).map(stripTags);
            item.he = he.map((t, i) => `(${hebNum(a + i)}) ${t}`).join(" "); item.en = en.join(" ");
            item.ref = a === b ? `${r.base}:${a}` : `${r.base}:${a}–${b}`;
            if (item.at) item.at.sub = `${r.base}:${a}`;
          } catch { toast("Couldn't load those pesukim (offline?)."); return; }
        }
      }
      k.items.push(item); kSave(k); m.remove(); toast(`Added to ${k.title || "your sugya"}`);
    };
    m.onclick = (e) => {
      if (e.target === m || e.target.closest("[data-close]")) return m.remove();
      const to = e.target.closest("[data-to]"); if (to) { const k = store.get("kuntres:" + to.dataset.to, null); if (k) put(k); else toast("That sugya isn't on this device yet."); }
    };
    m.onsubmit = (e) => { e.preventDefault(); put(kNew(String(new FormData(e.target).get("t") || "").trim() || "Untitled sugya")); };
    document.body.appendChild(m);
  }

  function showKuntres(open) {
    document.querySelector(".kt-bg")?.remove();
    const m = h(`<div class="modal-bg ch-bg kt-bg"><div class="ch-app kt-app" role="dialog" aria-label="Sugyot"></div></div>`);
    const app = $(".kt-app", m), close = () => m.remove();
    m.addEventListener("click", (e) => { if (e.target === m) close(); });
    document.body.appendChild(m);

    const clearRead = () => { app.onchange = app.onkeydown = app.onpointerdown = app.onpointerup = null; };
    function home() {
      clearRead();
      const all = kIndex();
      app.classList.toggle("kt-fit", all.length < 5);   // a short list: the window is only as tall as what is in it
      const when = (t) => { const d = Math.round((Date.now() - t) / 864e5); return d <= 0 ? "today" : d === 1 ? "yesterday" : d + " days ago"; };
      app.innerHTML = `<div class="ch-h"><div class="ch-hd"><h2>Sugyot <span class="he kt-he">סוגיות</span></h2><small>Your own booklets: sources, charts and notes for a sugya, in your order.</small></div><span class="sp"></span><button class="mk-ic" data-close aria-label="Close">${ICON.close}</button></div>
        <div class="ch-home"><div class="ch-in">
          <form class="chs-row kt-start"><input name="t" placeholder="Name a new sugya, e.g. בא במחתרת" aria-label="New sugya name" autocomplete="off"><button class="btn-red" type="submit">Start</button></form>
          ${all.length ? `<div class="ch-sec">My sugyot</div><div class="ch-list">${all.map((x) => `<button class="ch-saved kt-card" data-open="${x.id}"><span class="kt-spine"></span><span class="ch-st"><b>${esc(x.title || "Untitled sugya")}</b><small>${x.count || 0} pages · ${when(x.updated)}</small></span></button>`).join("")}</div>`
            : `<p class="ch-empty">Start a sugya here, or press <b>+ Sugya</b> under any line while you learn to collect it.</p>`}
        </div></div>`;
      app.onclick = (e) => {
        if (e.target.closest("[data-close]")) return close();
        const o = e.target.closest("[data-open]"); if (o) { const k = store.get("kuntres:" + o.dataset.open, null); if (k) read(k, 0); else toast("That sugya isn't on this device yet."); }
      };
      app.onsubmit = (e) => { e.preventDefault(); const k = kNew(String(new FormData(e.target).get("t") || "").trim() || "Untitled sugya"); kSave(k); build(k); };
    }

    // ----- build: the pages in order; add, reorder, remove -----
    function build(k) {
      clearRead();
      const row = (it, i) => `<li class="kb-it kb-${it.t}" data-i="${i}"><span class="kb-n">${i + 1}</span>
          <span class="kb-b">${it.t === "source" ? `<b class="he" dir="rtl">${esc((it.he || "").slice(0, 90))}${(it.he || "").length > 90 ? "…" : ""}</b><small>${esc(it.ref)}</small>`
            : it.t === "chart" ? `<b>${esc((store.get("chart:" + it.chartId, null) || it.chart || {}).title || "Untitled chart")}</b><small>Chart</small>`
            : it.t === "div" ? `<input class="kb-div" value="${esc(it.title || "")}" placeholder="Section title, e.g. שיטת רש״י" aria-label="Section title">`
            : `<b>${esc((it.text || "").slice(0, 80) || "Notes page")}</b><small>Notes</small>`}</span>
          <span class="kb-ctl"><button data-up ${i ? "" : "disabled"} aria-label="Move up">↑</button><button data-down ${i < k.items.length - 1 ? "" : "disabled"} aria-label="Move down">↓</button><button data-rm aria-label="Remove">×</button></span></li>`;
      app.classList.remove("kt-fit");
      app.innerHTML = `<div class="ch-h"><button class="ch-back" data-home>${ICON.left}<span>Sugyot</span></button>
          <input class="ch-title" placeholder="Name this sugya" value="${esc(k.title)}" aria-label="Sugya name"><span class="sp"></span>
          <button class="ch-act pri" data-read ${k.items.length ? "" : "disabled"}>Read</button><button class="ch-act" data-pdf ${k.items.length ? "" : "disabled"}>Export PDF</button><button class="ch-act" data-share>Share</button><button class="ch-del" data-del>Delete</button><button class="mk-ic" data-close aria-label="Close">${ICON.close}</button></div>
        <div class="ch-body"><div class="kb">
          <div class="kb-add"><span class="ch-sec">Add a page</span>
            <form class="chs-row kb-ref"><input name="ref" placeholder="Any source by reference, e.g. Rashi on Bava Kamma 24b:1" aria-label="Source reference" autocomplete="off"><button class="btn-red" type="submit">Add source</button></form>
            <div class="kb-btns"><button data-add-chart>+ Chart</button><button data-add-note>+ Notes page</button><button data-add-div>+ Section divider</button></div>
            <p class="kb-tip">Lines from the Gemara, Rashi, Tosafot or any sefer: press <b>+ Sugya</b> under the line while you learn.</p>
          </div>
          ${k.items.length ? `<ol class="kb-list">${k.items.map(row).join("")}</ol>` : `<p class="ch-empty">No pages yet.</p>`}
        </div></div>`;
      $(".ch-title", app).oninput = (e) => { k.title = e.target.value; kSave(k); };
      app.oninput = (e) => { const d = e.target.closest(".kb-div"); if (d) { k.items[+d.closest(".kb-it").dataset.i].title = d.value; kSave(k); } };
      app.onclick = (e) => {
        if (e.target.closest("[data-close]")) return close();
        if (e.target.closest("[data-home]")) return home();
        if (e.target.closest("[data-read]")) return read(k, 0);
        if (e.target.closest("[data-pdf]")) return kExport(k);
        if (e.target.closest("[data-share]")) return kShare(k);
        if (e.target.closest("[data-del]")) { if (confirm("Delete this sugya? Its charts stay in your charts. This can't be undone.")) { store.set("kuntresim", kIndex().filter((x) => x.id !== k.id)); store.set("kuntres:" + k.id, null); home(); } return; }
        if (e.target.closest("[data-add-note]")) { k.items.push({ id: chUid(), t: "note", text: "" }); kSave(k); return read(k, k.items.length - 1); }
        if (e.target.closest("[data-add-div]")) { k.items.push({ id: chUid(), t: "div", title: "" }); kSave(k); build(k); app.querySelector(".kb-it:last-child .kb-div")?.focus(); return; }
        if (e.target.closest("[data-add-chart]")) return pickChart(k);
        const li = e.target.closest(".kb-it"); if (!li) return; const i = +li.dataset.i;
        if (e.target.closest("[data-up]")) { [k.items[i - 1], k.items[i]] = [k.items[i], k.items[i - 1]]; kSave(k); return build(k); }
        if (e.target.closest("[data-down]")) { [k.items[i + 1], k.items[i]] = [k.items[i], k.items[i + 1]]; kSave(k); return build(k); }
        if (e.target.closest("[data-rm]")) { k.items.splice(i, 1); kSave(k); return build(k); }
        if (!e.target.closest("input")) read(k, i);
      };
      app.onsubmit = async (e) => {
        e.preventDefault();
        const q = String(new FormData(e.target).get("ref") || "").trim(); if (!q) return;
        try {
          const n = await sget(`/api/name/${encodeURIComponent(q)}`);
          if (!n?.is_ref) return toast("That isn't a reference we can find.");
          const g = await stext(n.ref || q, null, "best");
          const flat2 = (x) => (Array.isArray(x) ? x.flatMap(flat2) : x ? [x] : []);
          k.items.push({ id: chUid(), t: "source", ref: g.ref || n.ref || q, he: flat2(g.he).map(stripTags).join(" "), en: flat2(g.en).map(stripTags).join(" ") });
          kSave(k); build(k);
        } catch { toast("Couldn't load that source (offline?)."); }
      };
    }
    function pickChart(k) {
      const charts = chIndex();
      if (!charts.length) return toast("Make a chart first (Charts), then add it here.");
      const box = h(`<div class="modal-bg kc-bg"><div class="modal kp" role="dialog" aria-label="Add a chart"><div class="zm-h"><h2>Add a chart</h2><button class="mk-ic" data-close aria-label="Close">${ICON.close}</button></div>
        <div class="kp-list">${charts.map((c) => `<button data-c="${c.id}"><span class="ch-th sm">${CH_THUMB[c.kind] || ""}</span><b>${esc(c.title || "Untitled chart")}</b><small>${esc(CH_KINDS[c.kind]?.[0] || "")}${c.ref ? " · " + esc(c.ref) : ""}</small></button>`).join("")}</div></div></div>`);
      box.onclick = (e) => {
        if (e.target === box || e.target.closest("[data-close]")) return box.remove();
        const c = e.target.closest("[data-c]"); if (c) { k.items.push({ id: chUid(), t: "chart", chartId: c.dataset.c }); kSave(k); box.remove(); build(k); }
      };
      document.body.appendChild(box);
    }

    // ----- read: one page at a time, like a sefer -----
    function read(k, at) {
      let i = Math.max(0, Math.min(at, k.items.length - 1));
      const draw = () => {
        const it = k.items[i];
        app.classList.remove("kt-fit");
        app.innerHTML = `<div class="ch-h"><button class="ch-back" data-home>${ICON.left}<span>Sugyot</span></button>
            <div class="kr-t"><b>${esc(k.title || "Untitled sugya")}</b><small>${k._ro ? `Shared with you${k._by ? " by " + esc(k._by) : ""}` : `${i + 1} of ${k.items.length}`}</small></div><span class="sp"></span>
            <select class="kr-toc" aria-label="Contents">${k.items.map((x, j) => `<option value="${j}" ${j === i ? "selected" : ""}>${j + 1}. ${esc(x.t === "div" ? x.title || "Section" : x.t === "source" ? x.ref : x.t === "chart" ? (store.get("chart:" + x.chartId, null) || x.chart || {}).title || "Chart" : (x.text || "Notes").slice(0, 40))}</option>`).join("")}</select>
            ${k._ro ? `<button class="ch-act pri" data-copy>Save a copy</button>` : `<button class="ch-act" data-build>Edit pages</button>`}<button class="mk-ic" data-close aria-label="Close">${ICON.close}</button></div>
          <div class="kr-page" dir="ltr"></div>
          <div class="kr-nav"><button data-next ${i < k.items.length - 1 ? "" : "disabled"}>${ICON.left}<span>Next</span></button><span class="kr-at">${i + 1} / ${k.items.length}</span><button data-prev ${i ? "" : "disabled"}><span>Previous</span>${ICON.right}</button></div>`;
        const pg = $(".kr-page", app);
        if (!it) { pg.innerHTML = `<p class="ch-empty">This sugya has no pages yet.</p>`; return; }
        if (it.t === "source") {
          pg.innerHTML = `<article class="kr-src"><header><span>${esc(it.ref)}</span>${it.at && !k._ro ? `<button class="linkish" data-go>Open in the reader</button>` : ""}</header>
            <div class="kr-he he" dir="rtl">${esc(it.he)}</div>${it.en ? `<div class="kr-en">${esc(it.en)}</div>` : ""}</article>`;
        } else if (it.t === "div") {
          pg.innerHTML = `<div class="kr-div"><span class="he" dir="auto">${esc(it.title || "Section")}</span></div>`;
        } else if (it.t === "note") {
          pg.innerHTML = `<div class="kr-note" ${k._ro ? "" : 'contenteditable="true"'} dir="auto" data-ph="Write your notes for this page">${esc(it.text || "")}</div>`;
          const n = $(".kr-note", pg); n.oninput = () => { it.text = n.innerText; kSave(k); };
          if (!it.text && !k._ro) setTimeout(() => n.focus(), 30);
        } else if (it.t === "chart") {
          const c = it.chart || store.get("chart:" + it.chartId, null);
          if (!c) { pg.innerHTML = `<p class="ch-empty">This chart isn't on this device yet (or was deleted).</p>`; return; }
          const view = JSON.parse(JSON.stringify(c)); view._ro = true;
          pg.innerHTML = `<div class="kr-chart"><div class="kr-ch-h"><b>${esc(c.title || "Untitled chart")}</b><small>${esc(CH_KINDS[c.kind]?.[0] || "")}</small>${k._ro ? "" : `<button class="linkish" data-editchart>Edit this chart</button>`}</div><div class="kr-ch-b ch-body"></div></div>`;
          const b = $(".kr-ch-b", pg);
          (c.kind === "whiteboard" ? chWhiteboard : c.kind === "board" ? chBoard : c.kind === "flow" ? chFlow : chTable)(b, view);
          b.querySelectorAll(".chw-tools, .chb-pal, .chb-tools, .cht-tools, .chf-ft, .chf-ty, .chw-pal").forEach((x) => x.remove());
          b.querySelectorAll("[contenteditable]").forEach((x) => x.removeAttribute("contenteditable"));
        }
      };
      draw();
      app.onclick = (e) => {
        if (e.target.closest("[data-close]")) return close();
        if (e.target.closest("[data-home]")) return home();
        if (e.target.closest("[data-build]")) return build(k);
        if (e.target.closest("[data-next]")) { i = Math.min(k.items.length - 1, i + 1); return draw(); }
        if (e.target.closest("[data-prev]")) { i = Math.max(0, i - 1); return draw(); }
        if (e.target.closest("[data-copy]")) { const n = JSON.parse(JSON.stringify(k)); delete n._ro; delete n._by; delete n.shareId; n.id = chUid(); kSave(n); toast("Saved to your sugyot"); return read(n, i); }
        if (e.target.closest("[data-editchart]")) { const it = k.items[i]; close(); return showCharts(it.chartId); }
        if (e.target.closest("[data-go]")) { const a = k.items[i].at; close(); location.hash = `#/read/${encodeURIComponent(a.sub)}` + (a.stream ? `?at=${a.stream}.${a.idx}` : ""); }
      };
      app.onchange = (e) => { if (e.target.matches(".kr-toc")) { i = +e.target.value; draw(); } };
      app.onkeydown = (e) => { if (e.target.closest("[contenteditable],input,select")) return; if (e.key === "ArrowLeft" && i < k.items.length - 1) { i++; draw(); } if (e.key === "ArrowRight" && i > 0) { i--; draw(); } };
      app.tabIndex = -1; app.focus();
      // swipe like a sefer: drag right for the next page
      let sx = null;
      app.onpointerdown = (e) => { if (e.pointerType !== "mouse" && !e.target.closest("[contenteditable],.kr-chart")) sx = e.clientX; };
      app.onpointerup = (e) => { if (sx === null) return; const dx = e.clientX - sx; sx = null; if (dx > 60 && i < k.items.length - 1) { i++; draw(); } else if (dx < -60 && i > 0) { i--; draw(); } };
    }

    if (open && typeof open === "object") read(open, 0);
    else { const k = open && store.get("kuntres:" + open, null); k ? read(k, 0) : home(); }
  }

  // ---------- sugya → PDF: every page in order, one per printed page ----------
  function kExport(k) {
    document.querySelector(".ch-print")?.remove();
    const pages = k.items.map((it) => {
      if (it.t === "source") return `<section class="kp-pg"><h2>${esc(it.ref)}</h2><div class="kr-he he" dir="rtl">${esc(it.he)}</div>${it.en ? `<div class="kr-en">${esc(it.en)}</div>` : ""}</section>`;
      if (it.t === "div") return `<section class="kp-pg kp-div"><h1 dir="auto">${esc(it.title || "Section")}</h1></section>`;
      if (it.t === "note") return `<section class="kp-pg"><div class="kr-note" dir="auto">${esc(it.text || "")}</div></section>`;
      const c = it.chart || store.get("chart:" + it.chartId, null); if (!c) return "";
      const holder = document.createElement("div"); holder.className = "ch-body"; const view = JSON.parse(JSON.stringify(c)); view._ro = true;
      document.body.appendChild(holder); holder.style.cssText = "position:absolute;left:-9999px;width:1000px";
      (c.kind === "whiteboard" ? chWhiteboard : c.kind === "board" ? chBoard : c.kind === "flow" ? chFlow : chTable)(holder, view);
      holder.querySelectorAll(".chw-tools, .chb-pal, .chb-tools, .cht-tools, .chf-ft, .chf-ty, .chw-pal").forEach((x) => x.remove());
      const html = holder.innerHTML; holder.remove();
      return `<section class="kp-pg"><h2>${esc(c.title || "Chart")}</h2><div class="kp-chart ch-body" style="width:1000px;zoom:.9">${html}</div></section>`;
    }).join("");
    const out = h(`<div class="ch-print kp-print"><header><h1>${esc(k.title || "Sugya")}</h1><small>Otzar Shalhevet</small></header>${pages}</div>`);
    document.body.appendChild(out);
    document.documentElement.classList.add("printing-chart");
    const done = () => { document.documentElement.classList.remove("printing-chart"); out.remove(); removeEventListener("afterprint", done); };
    addEventListener("afterprint", done);
    setTimeout(() => window.print(), 80);
  }

  // ---------- share a kuntres: a read-only copy (charts included) anyone with the link can open and save ----------
  async function kShare(k) {
    await cloud.ready;
    if (!cloud.user) { toast("Sign in to share."); return signIn(); }
    const { doc, setDoc } = cloud.fs;
    const id = k.shareId || (k.shareId = chUid() + chUid());
    const snap = JSON.parse(JSON.stringify(k)); delete snap.shareId;
    snap.items.forEach((it) => { if (it.t === "chart" && !it.chart) { const c = store.get("chart:" + it.chartId, null); if (c) it.chart = c; } });
    try { await setDoc(doc(cloud.db, "shares", id), { owner: cloud.user.uid, by: cloud.user.displayName || "", title: k.title || "", kind: "kuntres", chart: JSON.stringify(snap), at: Date.now() }); }
    catch (e) { console.warn(e); toast("Couldn't share right now."); return; }
    kSave(k);
    const url = location.origin + location.pathname + "#/kuntres/" + id;
    try { await navigator.clipboard.writeText(url); toast("Link copied — anyone with it can read this sugya"); } catch { prompt("Copy this link:", url); }
  }
  async function openSharedKuntres(id) {
    await cloud.ready;
    if (!cloud.db) return toast("Opening a shared sugya needs an internet connection.");
    try {
      const d = await cloud.fs.getDoc(cloud.fs.doc(cloud.db, "shares", id));
      if (!d.exists()) return toast("That shared sugya isn't available anymore.");
      const v = d.data(), k = JSON.parse(v.chart); k._ro = true; k._by = v.by || "";
      showKuntres(k);
    } catch (e) { console.warn(e); toast("Couldn't open that shared sugya."); }
  }

  // ---------- blank whiteboard: draw and write freely (strokes and text are saved as shapes, so they stay sharp) ----------
  function chWhiteboard(body, c) {
    const W = c.wb || (c.wb = { strokes: [], texts: [] });
    W.items ||= [];
    const COLS = [["#1d1913", "Black"], ["#7a1f2b", "Maroon"], ["#2456a6", "Blue"], ["#2f7d6d", "Green"]];
    let col = COLS[0][0], wid = 4, tool = "pen";
    const undo = [];
    body.innerHTML = `<div class="chw">
      <div class="chw-tools">
        <div class="chw-cols" role="radiogroup" aria-label="Marker color">${COLS.map(([v, n], i) => `<button data-col="${v}" class="${i ? "" : "on"}" style="--c:${v}" aria-label="${n}"></button>`).join("")}</div>
        <span class="dv"></span>
        <button data-w="4" class="on">Thin</button><button data-w="9">Thick</button>
        <span class="dv"></span>
        <button data-tool="pen" class="on">Marker</button><button data-tool="text">Text</button><button data-tool="erase">Eraser</button>
        <span class="sp"></span>
        <button data-a="parts" class="chw-parts-btn">+ Parts</button><button data-a="undo">Undo</button><button data-a="clear">Clear</button>
      </div>
      <div class="chw-main">
        <aside class="chb-pal chw-pal" hidden>${CH_PAL.map(([t, l]) => `<div class="chb-sec">${t}</div><div class="chb-grid">${l.map(([k, n]) => `<button data-add="${k}">${k === "zone" ? '<span class="chb-zi"></span>' : CH_IC[k]}<span>${n}</span></button>`).join("")}</div>`).join("")}
          <div class="chb-sec">Blocks</div><div class="chb-row"><button data-add="note">Note</button><button data-add="tbl">Table</button></div>
          <div class="chb-sec">Rulings</div><div class="chb-row">${CH_RULES.map((r) => `<button class="he" data-rule="${r}">${r}</button>`).join("")}</div>
          <p class="chb-hint">Tap a part to place it. Drag it anywhere; tap its label to rename it. The eraser removes a part.</p></aside>
        <div class="chw-stage"><div class="chw-board"><svg class="chw-svg" viewBox="0 0 1600 1000" preserveAspectRatio="none"></svg></div></div>
      </div>
    </div>`;
    const board = $(".chw-board", body), svg = $(".chw-svg", body);
    const save = () => chSave(c);
    const dOf = (p) => {
      if (!p.length) return "";
      if (p.length < 3) return `M${p[0][0]} ${p[0][1]}` + p.slice(1).map((q) => ` L${q[0]} ${q[1]}`).join("") + (p.length === 1 ? ` l0.1 0` : "");
      let d = `M${p[0][0]} ${p[0][1]}`;
      for (let i = 1; i < p.length - 1; i++) d += ` Q${p[i][0]} ${p[i][1]} ${(p[i][0] + p[i + 1][0]) / 2} ${(p[i][1] + p[i + 1][1]) / 2}`;
      return d + ` L${p[p.length - 1][0]} ${p[p.length - 1][1]}`;
    };
    function draw() {
      svg.innerHTML = W.strokes.map((s) => `<path d="${dOf(s.p)}" stroke="${s.c}" stroke-width="${s.w}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`).join("");
      board.querySelectorAll(".chw-tx, .chb-it").forEach((n) => n.remove());
      W.items.slice().sort((a, b) => (a.t === "zone" ? -1 : 0) - (b.t === "zone" ? -1 : 0)).forEach((it) => board.insertAdjacentHTML("beforeend", wbItem(it)));
      W.texts.forEach((t) => board.insertAdjacentHTML("beforeend", `<div class="chw-tx" data-id="${t.id}" contenteditable="true" spellcheck="false" dir="auto" style="left:${t.x / 16}%;top:${t.y / 10}%;color:${t.c};font-size:${t.s}cqw">${esc(t.t)}</div>`));
    }
    function wbItem(it) {
      const lab = (ph) => `<div class="chb-lab" contenteditable="true" spellcheck="false" data-ph="${ph}">${esc(it.label || "")}</div>`;
      const pos = `left:${it.x}%;top:${it.y}%`;
      if (it.t === "zone") return `<div class="chb-it chb-zone" data-id="${it.id}" style="${pos};width:${it.w}%;height:${it.h}%">${lab("Label")}<span class="chb-rs" data-rs></span></div>`;
      if (it.t === "note") return `<div class="chb-it chb-note" data-id="${it.id}" style="${pos}">${lab("Write a note")}</div>`;
      if (it.t === "rule") return `<div class="chb-it chb-rule" data-id="${it.id}" style="${pos}"><div class="chb-lab he" contenteditable="true" spellcheck="false">${esc(it.label)}</div></div>`;
      if (it.t === "tbl") return `<div class="chb-it chw-tbl" data-id="${it.id}" style="${pos}"><span class="chw-grip" title="Drag">⠿</span><div class="chw-tg" dir="rtl" style="grid-template-columns:repeat(${it.cells[0].length},minmax(72px,auto))">${it.cells.map((r, ri) => r.map((x, ci) => `<div class="${ri ? "" : "h"}" contenteditable="true" spellcheck="false" data-r="${ri}" data-ci="${ci}">${esc(x)}</div>`).join("")).join("")}</div><div class="chw-tb"><button data-tb="row">+ Row</button><button data-tb="col">+ Column</button><button data-tb="-row">− Row</button><button data-tb="-col">− Column</button></div></div>`;
      return `<div class="chb-it chb-pc" data-id="${it.id}" style="${pos}">${CH_IC[it.icon] || ""}${lab("Label")}</div>`;
    }
    const pal = $(".chw-pal", body);
    pal.onclick = (e) => {
      const a = e.target.closest("[data-add]"), r = e.target.closest("[data-rule]"); if (!a && !r) return;
      const k = a?.dataset.add, n = W.items.length;
      const base = { id: chUid(), x: 10 + (n % 5) * 16, y: 12 + (Math.floor(n / 5) % 4) * 20 };
      const it = r ? { ...base, t: "rule", label: r.dataset.rule } : k === "zone" ? { ...base, t: "zone", label: "", w: 30, h: 36 } : k === "note" ? { ...base, t: "note", label: "" } : k === "tbl" ? { ...base, t: "tbl", cells: [["", ""], ["", ""], ["", ""]] } : { ...base, t: "pc", icon: k, label: "" };
      W.items.push(it); undo.push({ t: "it", id: it.id }); draw(); save();
    };
    board.addEventListener("click", (e) => {
      const b = e.target.closest("[data-tb]"); if (!b) return;
      const it = W.items.find((x) => x.id === b.closest(".chb-it").dataset.id); if (!it) return;
      const k = b.dataset.tb, C = it.cells;
      if (k === "row") C.push(C[0].map(() => ""));
      if (k === "col") C.forEach((r) => r.push(""));
      if (k === "-row" && C.length > 1) C.pop();
      if (k === "-col" && C[0].length > 1) C.forEach((r) => r.pop());
      draw(); save();
    });
    const pt = (e) => { const r = board.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / r.width * 1600), Math.round((e.clientY - r.top) / r.height * 1000)]; };
    body.querySelector(".chw-tools").onclick = (e) => {
      const b = e.target.closest("button"); if (!b) return;
      const grp = (sel) => body.querySelectorAll(sel).forEach((x) => x.classList.toggle("on", x === b));
      if (b.dataset.col) { col = b.dataset.col; grp("[data-col]"); if (tool === "erase") { tool = "pen"; body.querySelectorAll("[data-tool]").forEach((x) => x.classList.toggle("on", x.dataset.tool === "pen")); } }
      if (b.dataset.w) { wid = +b.dataset.w; grp("[data-w]"); }
      if (b.dataset.tool) { tool = b.dataset.tool; grp("[data-tool]"); board.dataset.tool = tool; }
      if (b.dataset.a === "parts") { pal.hidden = !pal.hidden; b.classList.toggle("on", !pal.hidden); return; }
      if (b.dataset.a === "undo") {
        const u = undo.pop(); if (!u) return;
        if (u.t === "it") W.items = W.items.filter((x) => x.id !== u.id);
        if (u.t === "itdel") W.items.splice(u.i, 0, u.it);
        if (u.t === "s") W.strokes.pop();
        if (u.t === "del") W.strokes.splice(u.i, 0, u.s);
        if (u.t === "tx") W.texts = W.texts.filter((x) => x.id !== u.id);
        if (u.t === "clear") { W.strokes = u.s; W.texts = u.x; W.items = u.i || []; }
        draw(); save();
      }
      if (b.dataset.a === "clear" && (W.strokes.length || W.texts.length || W.items.length) && confirm("Clear the whole whiteboard?")) { undo.push({ t: "clear", s: W.strokes, x: W.texts, i: W.items }); W.strokes = []; W.texts = []; W.items = []; draw(); save(); }
    };
    board.addEventListener("pointerdown", (e) => {
      if (e.target.closest(".chw-tx")) return;
      const pn = e.target.closest(".chb-it");
      if (pn) {
        const it = W.items.find((x) => x.id === pn.dataset.id); if (!it) return;
        if (tool === "erase") { const i = W.items.indexOf(it); W.items.splice(i, 1); undo.push({ t: "itdel", it, i }); draw(); save(); e.preventDefault(); return; }
        if (e.target.closest("[data-tb]")) return;
        const editing = e.target.closest("[contenteditable]");
        if (editing && document.activeElement === editing) return;
        const rs = e.target.closest("[data-rs]"), r = board.getBoundingClientRect(), sx = e.clientX, sy = e.clientY, ox = it.x, oy = it.y, ow = it.w, oh = it.h;
        let moved = false;
        board.querySelectorAll(".chb-it.sel").forEach((n) => n.classList.remove("sel")); pn.classList.add("sel");
        const mv = (ev) => {
          if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
          if (!moved) { moved = true; document.activeElement?.blur?.(); }
          const dx = (ev.clientX - sx) / r.width * 100, dy = (ev.clientY - sy) / r.height * 100;
          if (rs) { it.w = Math.max(6, ow + dx); it.h = Math.max(6, oh + dy); pn.style.width = it.w + "%"; pn.style.height = it.h + "%"; }
          else { it.x = Math.min(97, Math.max(-3, ox + dx)); it.y = Math.min(95, Math.max(-3, oy + dy)); pn.style.left = it.x + "%"; pn.style.top = it.y + "%"; }
        };
        const up = () => { board.removeEventListener("pointermove", mv); board.removeEventListener("pointerup", up); if (moved) save(); else if (editing) editing.focus(); };
        board.setPointerCapture(e.pointerId); board.addEventListener("pointermove", mv); board.addEventListener("pointerup", up);
        if (!editing) e.preventDefault();
        return;
      }
      board.querySelectorAll(".chb-it.sel").forEach((n) => n.classList.remove("sel"));
      if (e.button > 0) return;
      e.preventDefault();
      document.activeElement?.blur?.();
      const p0 = pt(e);
      if (tool === "text") {
        const t = { id: chUid(), x: p0[0], y: p0[1] - 20, c: col, s: wid > 5 ? 3 : 2, t: "" };
        W.texts.push(t); undo.push({ t: "tx", id: t.id }); draw();
        board.querySelector(`.chw-tx[data-id="${t.id}"]`)?.focus();
        return;
      }
      board.setPointerCapture(e.pointerId);
      if (tool === "erase") {
        const hit = (q) => { for (let i = W.strokes.length - 1; i >= 0; i--) if (W.strokes[i].p.some((a) => Math.hypot(a[0] - q[0], a[1] - q[1]) < 16 + W.strokes[i].w)) { undo.push({ t: "del", i, s: W.strokes[i] }); W.strokes.splice(i, 1); draw(); return true; } return false; };
        hit(p0);
        const mv = (ev) => hit(pt(ev));
        const up = () => { board.removeEventListener("pointermove", mv); board.removeEventListener("pointerup", up); save(); };
        board.addEventListener("pointermove", mv); board.addEventListener("pointerup", up);
        return;
      }
      const s = { c: col, w: wid, p: [p0] };
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("stroke", col); path.setAttribute("stroke-width", wid); path.setAttribute("fill", "none"); path.setAttribute("stroke-linecap", "round"); path.setAttribute("stroke-linejoin", "round");
      svg.appendChild(path); path.setAttribute("d", dOf(s.p));
      const mv = (ev) => {
        for (const ce of ev.getCoalescedEvents?.() || [ev]) { const q = pt(ce), l = s.p[s.p.length - 1]; if (Math.hypot(q[0] - l[0], q[1] - l[1]) >= 3) s.p.push(q); }
        path.setAttribute("d", dOf(s.p));
      };
      const up = () => { board.removeEventListener("pointermove", mv); board.removeEventListener("pointerup", up); W.strokes.push(s); undo.push({ t: "s" }); save(); };
      board.addEventListener("pointermove", mv); board.addEventListener("pointerup", up);
    });
    board.addEventListener("input", (e) => {
      const pn = e.target.closest(".chb-it"); if (!pn) return;
      const it = W.items.find((x) => x.id === pn.dataset.id); if (!it) return;
      if (e.target.dataset.r !== undefined) it.cells[+e.target.dataset.r][+e.target.dataset.ci] = e.target.textContent; else it.label = e.target.textContent;
      save();
    });
    board.addEventListener("input", (e) => { const n = e.target.closest(".chw-tx"); if (!n) return; const t = W.texts.find((x) => x.id === n.dataset.id); if (t) { t.t = n.textContent; save(); } });
    board.addEventListener("focusout", (e) => { const n = e.target.closest(".chw-tx"); if (n && !n.textContent.trim()) { W.texts = W.texts.filter((x) => x.id !== n.dataset.id); n.remove(); save(); } });
    board.dataset.tool = tool;
    draw();
  }

  // ---------- board: Canva-style pieces, groups, arrows ----------
  function chBoard(body, c) {
    const B = c.board;
    body.innerHTML = `<div class="chb">
      <aside class="chb-pal">${CH_PAL.map(([t, l]) => `<div class="chb-sec">${t}</div><div class="chb-grid">${l.map(([k, n]) => `<button data-add="${k}">${k === "zone" ? '<span class="chb-zi"></span>' : CH_IC[k]}<span>${n}</span></button>`).join("")}</div>`).join("")}
        <div class="chb-sec">Text</div><div class="chb-row"><button data-add="note">Note</button></div>
        <div class="chb-sec">Rulings</div><div class="chb-row">${CH_RULES.map((r) => `<button class="he" data-rule="${r}">${r}</button>`).join("")}</div>
        <p class="chb-hint">Tap a piece to add it, drag to move, tap its label to rename it. Select several and Group them to move together.</p></aside>
      <div class="chb-main">
        <div class="chb-tools"><span class="chb-cnt"></span><span class="sp"></span><button data-t="multi" aria-pressed="false">Select several</button>
          <button data-t="link">Connect</button><button data-t="group">Group</button><button data-t="ungroup">Ungroup</button><button data-t="dup">Duplicate</button><button data-t="del">Delete</button></div>
        <div class="chb-canvas"><svg class="chb-links"><defs><marker id="chah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 10 5 0 10z" fill="currentColor"/></marker></defs></svg></div>
      </div></div>`;
    const cv = $(".chb-canvas", body), svg = $(".chb-links", body), sel = new Set(); let multi = false;
    const save = () => chSave(c);
    const byId = (id) => B.items.find((x) => x.id === id);
    const members = (it) => (it.g ? B.items.filter((x) => x.g === it.g) : [it]);
    function itemHtml(it) {
      const lab = `<div class="chb-lab" contenteditable="true" spellcheck="false" data-ph="${it.t === "note" ? "Write a note" : "Label"}">${esc(it.label || "")}</div>`;
      if (it.t === "zone") return `<div class="chb-it chb-zone" data-id="${it.id}" style="left:${it.x}%;top:${it.y}%;width:${it.w}%;height:${it.h}%">${lab}<span class="chb-rs" data-rs></span></div>`;
      if (it.t === "note") return `<div class="chb-it chb-note" data-id="${it.id}" style="left:${it.x}%;top:${it.y}%">${lab}</div>`;
      if (it.t === "rule") return `<div class="chb-it chb-rule" data-id="${it.id}" style="left:${it.x}%;top:${it.y}%"><div class="chb-lab he" contenteditable="true" spellcheck="false">${esc(it.label)}</div></div>`;
      return `<div class="chb-it chb-pc" data-id="${it.id}" style="left:${it.x}%;top:${it.y}%">${CH_IC[it.icon] || ""}${lab}</div>`;
    }
    function render() {
      cv.querySelectorAll(".chb-it,.chb-ll").forEach((n) => n.remove());
      B.items.slice().sort((a, b) => (a.t === "zone" ? -1 : 0) - (b.t === "zone" ? -1 : 0)).forEach((it) => cv.insertAdjacentHTML("beforeend", itemHtml(it)));
      paint(); links();
    }
    function paint() {
      cv.querySelectorAll(".chb-it").forEach((n) => n.classList.toggle("sel", sel.has(n.dataset.id)));
      const n = sel.size, grp = [...sel].some((id) => byId(id)?.g);
      $(".chb-cnt", body).textContent = n ? `${n} selected` : B.items.length ? "Shift-click (or “Select several”) to pick more than one" : "Tap a piece on the left to start";
      body.querySelector('[data-t="link"]').disabled = n !== 2;
      body.querySelector('[data-t="group"]').disabled = n < 2;
      body.querySelector('[data-t="ungroup"]').disabled = !grp;
      body.querySelector('[data-t="dup"]').disabled = body.querySelector('[data-t="del"]').disabled = !n;
    }
    function center(id) {
      const n = cv.querySelector(`.chb-it[data-id="${id}"]`); if (!n) return null;
      const r = n.getBoundingClientRect(), c0 = cv.getBoundingClientRect();
      return { x: r.left - c0.left + r.width / 2, y: r.top - c0.top + r.height / 2, r: Math.min(r.width, r.height) / 2 + 6 };
    }
    function links() {
      svg.querySelectorAll("path.l").forEach((p) => p.remove());
      cv.querySelectorAll(".chb-ll").forEach((n) => n.remove());
      B.links = B.links.filter((l) => byId(l.a) && byId(l.b));
      for (const l of B.links) {
        const a = center(l.a), b = center(l.b); if (!a || !b) continue;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
        const x1 = a.x + ux * a.r, y1 = a.y + uy * a.r, x2 = b.x - ux * b.r, y2 = b.y - uy * b.r;
        svg.insertAdjacentHTML("beforeend", `<path class="l${l.dashed ? " d" : ""}" d="M${x1} ${y1} L${x2} ${y2}" marker-end="url(#chah)"/>`);
        cv.insertAdjacentHTML("beforeend", `<div class="chb-ll" data-link="${l.id}" style="left:${(x1 + x2) / 2}px;top:${(y1 + y2) / 2}px"><span contenteditable="true" spellcheck="false" data-ph="label">${esc(l.label || "")}</span><button data-dash title="Solid / dashed">┄</button><button data-unlink title="Remove arrow">×</button></div>`);
      }
    }
    function add(it) { const k = B.items.length; B.items.push({ id: chUid(), x: 14 + (k % 5) * 17, y: 16 + (Math.floor(k / 5) % 4) * 21, ...it }); sel.clear(); sel.add(B.items[B.items.length - 1].id); render(); save(); }
    body.querySelector(".chb-pal").onclick = (e) => {
      const a = e.target.closest("[data-add]"), r = e.target.closest("[data-rule]");
      if (a) { const k = a.dataset.add; add(k === "zone" ? { t: "zone", label: "", w: 34, h: 40, x: 30, y: 20 } : k === "note" ? { t: "note", label: "" } : { t: "pc", icon: k, label: "" }); }
      if (r) add({ t: "rule", label: r.dataset.rule });
    };
    body.querySelector(".chb-tools").onclick = (e) => {
      const t = e.target.closest("[data-t]")?.dataset.t; if (!t) return;
      if (t === "multi") { multi = !multi; e.target.closest("[data-t]").setAttribute("aria-pressed", String(multi)); e.target.closest("[data-t]").classList.toggle("on", multi); return; }
      const ids = [...sel];
      if (t === "link" && ids.length === 2) B.links.push({ id: chUid(), a: ids[0], b: ids[1], label: "" });
      if (t === "group") { const g = chUid(); ids.forEach((id) => (byId(id).g = g)); }
      if (t === "ungroup") ids.forEach((id) => delete byId(id).g);
      if (t === "dup") { const map = {}; const copies = ids.map((id) => { const o = byId(id), n = { ...o, id: chUid(), x: o.x + 4, y: o.y + 4 }; map[id] = n.id; return n; }); const ng = {}; copies.forEach((n) => { if (n.g) n.g = ng[n.g] ||= chUid(); }); B.items.push(...copies); sel.clear(); copies.forEach((n) => sel.add(n.id)); }
      if (t === "del") { B.items = B.items.filter((x) => !sel.has(x.id)); sel.clear(); }
      render(); save();
    };
    // labels
    cv.addEventListener("input", (e) => {
      const ll = e.target.closest(".chb-ll"); if (ll) { const l = B.links.find((x) => x.id === ll.dataset.link); if (l) l.label = e.target.textContent; return save(); }
      const n = e.target.closest(".chb-it"); if (n) { const it = byId(n.dataset.id); if (it) { it.label = e.target.textContent; save(); requestAnimationFrame(links); } }
    });
    cv.addEventListener("click", (e) => {
      const ll = e.target.closest(".chb-ll"); if (!ll) return;
      const l = B.links.find((x) => x.id === ll.dataset.link); if (!l) return;
      if (e.target.closest("[data-dash]")) { l.dashed = !l.dashed; links(); save(); }
      if (e.target.closest("[data-unlink]")) { B.links = B.links.filter((x) => x !== l); links(); save(); }
    });
    // select, drag (groups move together), resize areas
    cv.addEventListener("pointerdown", (e) => {
      if (e.target.closest(".chb-ll")) return;
      const n = e.target.closest(".chb-it");
      if (!n) { if (!e.shiftKey && !multi) { sel.clear(); paint(); } document.activeElement?.blur?.(); return; }
      const it = byId(n.dataset.id);
      if (e.shiftKey || (multi && !e.target.closest(".chb-lab"))) { const on = sel.has(it.id); members(it).forEach((m) => (on ? sel.delete(m.id) : sel.add(m.id))); paint(); e.preventDefault(); return; }
      if (!sel.has(it.id)) { sel.clear(); members(it).forEach((m) => sel.add(m.id)); paint(); }
      if (e.target.closest(".chb-lab") && document.activeElement === e.target.closest(".chb-lab")) return; // editing text
      const rs = e.target.closest("[data-rs]"), r = cv.getBoundingClientRect(), sx = e.clientX, sy = e.clientY;
      const start = [...sel].map((id) => { const o = byId(id); return { o, x: o.x, y: o.y, w: o.w, h: o.h }; });
      let moved = false;
      const mv = (ev) => {
        const dx = (ev.clientX - sx) / r.width * 100, dy = (ev.clientY - sy) / r.height * 100;
        if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
        if (!moved) { moved = true; document.activeElement?.blur?.(); }
        if (rs) { it.w = Math.max(8, start.find((s) => s.o === it).w + dx); it.h = Math.max(8, start.find((s) => s.o === it).h + dy); const z = cv.querySelector(`[data-id="${it.id}"]`); z.style.width = it.w + "%"; z.style.height = it.h + "%"; }
        else start.forEach((s) => { s.o.x = Math.min(98, Math.max(-2, s.x + dx)); s.o.y = Math.min(96, Math.max(-2, s.y + dy)); const z = cv.querySelector(`[data-id="${s.o.id}"]`); z.style.left = s.o.x + "%"; z.style.top = s.o.y + "%"; });
        links();
      };
      const up = () => { cv.removeEventListener("pointermove", mv); cv.removeEventListener("pointerup", up); if (moved) save(); else if (e.target.closest(".chb-lab")) e.target.closest(".chb-lab").focus(); };
      cv.setPointerCapture?.(e.pointerId);
      cv.addEventListener("pointermove", mv); cv.addEventListener("pointerup", up);
      if (!e.target.closest(".chb-lab")) e.preventDefault();
    });
    body.addEventListener("keydown", (e) => {
      if (e.target.closest("[contenteditable],input")) return;
      if ((e.key === "Delete" || e.key === "Backspace") && sel.size) { e.preventDefault(); body.querySelector('[data-t="del"]').click(); }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "g") { e.preventDefault(); body.querySelector(`[data-t="${e.shiftKey ? "ungroup" : "group"}"]`).click(); }
    });
    body.tabIndex = -1;
    new ResizeObserver(() => links()).observe(cv);
    render();
  }

  // ---------- machlokes table / ✓ ✗ matrix ----------
  function chTable(body, c) {
    const T = c.table;
    const draw = () => {
      const nc = T.cols.length;
      body.innerHTML = `<div class="cht-tools">
          <button data-c="+col">+ ${T.matrix ? "Shita" : "Shita (column)"}</button><button data-c="+row">+ ${T.matrix ? "Question" : "Case (row)"}</button>
          ${T.matrix ? "" : `<button data-c="+v">+ Ruling row</button>`}<span class="dv"></span>
          <button data-c="-col" ${nc < 2 ? "disabled" : ""}>− Column</button><button data-c="-row" ${T.rows.length < 2 ? "disabled" : ""}>− Row</button>
          ${T.matrix ? `<span class="cht-tip">Tap a cell to switch ✓ / ✗ / blank</span>` : `<span class="dv"></span><button data-mark="✓">✓</button><button data-mark="✗">✗</button><span class="cht-tip">Type in any cell</span>`}</div>
        <div class="cht-wrap"><div class="cht" dir="rtl" style="grid-template-columns:minmax(90px,.8fr) repeat(${nc},minmax(0,1fr))">
          <div class="h corner"></div>${T.cols.map((x, i) => `<div class="h" contenteditable="true" spellcheck="false" data-col="${i}" data-ph="${T.matrix ? "שיטה" : "שיטה"}">${esc(x)}</div>`).join("")}
          ${T.rows.map((r, ri) => `<div class="rh${r.v ? " v" : ""}" contenteditable="true" spellcheck="false" data-rl="${ri}" data-ph="${r.v ? "פסק" : T.matrix ? "שאלה" : "מקרה"}">${esc(r.label)}</div>${r.cells.map((x, ci) => T.matrix
            ? `<button class="c mk ${x === "✓" ? "yes" : x === "✗" ? "no" : ""}" data-r="${ri}" data-ci="${ci}">${esc(x)}</button>`
            : `<div class="c${r.v ? " v" : ""}" contenteditable="true" spellcheck="false" data-r="${ri}" data-ci="${ci}">${esc(x)}</div>`).join("")}`).join("")}
        </div></div>`;
    };
    let last = null;
    body.oninput = (e) => {
      const d = e.target.dataset;
      if (d.col !== undefined) T.cols[+d.col] = e.target.textContent;
      else if (d.rl !== undefined) T.rows[+d.rl].label = e.target.textContent;
      else if (d.r !== undefined) T.rows[+d.r].cells[+d.ci] = e.target.textContent;
      chSave(c);
    };
    body.addEventListener("focusin", (e) => { if (e.target.dataset.r !== undefined) last = e.target; });
    body.onclick = (e) => {
      const b = e.target.closest("[data-c]"), mk = e.target.closest("[data-mark]"), cell = e.target.closest("button.c.mk");
      if (cell) { const r = T.rows[+cell.dataset.r], i = +cell.dataset.ci; r.cells[i] = r.cells[i] === "✓" ? "✗" : r.cells[i] === "✗" ? "" : "✓"; chSave(c); return draw(); }
      if (mk && last) { last.textContent = mk.dataset.mark; T.rows[+last.dataset.r].cells[+last.dataset.ci] = mk.dataset.mark; chSave(c); return; }
      if (!b) return;
      const k = b.dataset.c;
      if (k === "+col") { T.cols.push(""); T.rows.forEach((r) => r.cells.push("")); }
      if (k === "-col" && T.cols.length > 1) { T.cols.pop(); T.rows.forEach((r) => r.cells.pop()); }
      if (k === "+row") { const i = T.rows.findIndex((r) => r.v); const row = { label: "", cells: T.cols.map(() => "") }; i < 0 ? T.rows.push(row) : T.rows.splice(i, 0, row); }
      if (k === "+v") T.rows.push({ label: "", cells: T.cols.map(() => ""), v: true });
      if (k === "-row" && T.rows.length > 1) T.rows.pop();
      chSave(c); draw();
    };
    draw();
  }

  // ---------- sugya flow ----------
  function chFlow(body, c) {
    const F = c.flow;
    const TY = { q: "Question", a: "Answer", p: "Proof", c: "Challenge", n: "Note" };
    const draw = () => {
      body.innerHTML = `<div class="cht-tools"><button data-f="add">+ Step</button><span class="cht-tip">Steps read in order. “Refers to” draws a dashed link back to an earlier step.</span></div>
        <ol class="chf">${F.steps.map((s, i) => `<li class="chf-s t-${s.type}" data-i="${i}">
          <div class="chf-n">${i + 1}</div>
          <div class="chf-b">
            <div class="chf-ty">${Object.entries(TY).map(([k, t]) => `<button data-ty="${k}" class="${s.type === k ? "on" : ""}">${t}</button>`).join("")}</div>
            <div class="chf-t he" contenteditable="true" spellcheck="false" data-k="text" data-ph="מה אומר הגמרא כאן">${esc(s.text)}</div>
            <div class="chf-note" contenteditable="true" spellcheck="false" data-k="note" data-ph="Note (optional)">${esc(s.note)}</div>
            <div class="chf-ft"><label>Refers to <select data-ref>${["", ...F.steps.slice(0, i).map((x, j) => j + 1)].map((v) => `<option value="${v}" ${String(s.refTo || "") === String(v) ? "selected" : ""}>${v ? "#" + v : "—"}</option>`).join("")}</select></label>
              <span class="sp"></span><button data-mv="-1" ${i ? "" : "disabled"} aria-label="Move up">↑</button><button data-mv="1" ${i < F.steps.length - 1 ? "" : "disabled"} aria-label="Move down">↓</button><button data-rm aria-label="Remove step">×</button></div>
            ${s.refTo ? `<div class="chf-back">↩ refers back to step ${s.refTo}</div>` : ""}
          </div></li>`).join("")}</ol>`;
    };
    body.oninput = (e) => { const li = e.target.closest(".chf-s"); if (!li) return; const s = F.steps[+li.dataset.i]; if (e.target.dataset.k) s[e.target.dataset.k] = e.target.textContent; chSave(c); };
    body.onchange = (e) => { const li = e.target.closest(".chf-s"); if (li && e.target.matches("[data-ref]")) { F.steps[+li.dataset.i].refTo = e.target.value ? +e.target.value : null; chSave(c); draw(); } };
    body.onclick = (e) => {
      if (e.target.closest('[data-f="add"]')) { F.steps.push({ id: chUid(), type: "a", text: "", note: "" }); chSave(c); draw(); return; }
      const li = e.target.closest(".chf-s"); if (!li) return; const i = +li.dataset.i, s = F.steps[i];
      const ty = e.target.closest("[data-ty]"); if (ty) { s.type = ty.dataset.ty; chSave(c); draw(); return; }
      const mv = e.target.closest("[data-mv]"); if (mv) { const j = i + +mv.dataset.mv; [F.steps[i], F.steps[j]] = [F.steps[j], F.steps[i]]; F.steps.forEach((x, k) => { if (x.refTo && x.refTo > k) x.refTo = null; }); chSave(c); draw(); return; }
      if (e.target.closest("[data-rm]")) { F.steps.splice(i, 1); F.steps.forEach((x) => { if (x.refTo && x.refTo > F.steps.length) x.refTo = null; }); chSave(c); draw(); }
    };
    draw();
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
