#!/usr/bin/env node
// Screenshots of the local preview on every device size, for a visual check of the layout.
//   node tools/qa-shots.js [outDir] [baseUrl]      (needs the preview running: node tools/serve-site.js)
// Drives headless Chrome over the DevTools protocol (Node's built-in WebSocket); each device × screen → outDir/<screen>__<device>.png
"use strict";
const { spawn } = require("child_process"), fs = require("fs"), path = require("path"), os = require("os");
const OUT = path.resolve(process.argv[2] || ".cache/qa"), BASE = process.argv[3] || "http://localhost:8769/";
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", PORT = 9333;
const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const IPAD_UA = "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const DEVICES = [
  ["iphone-portrait", 390, 844, true, IPHONE_UA], ["iphone-landscape", 844, 390, true, IPHONE_UA],
  ["ipad-portrait", 820, 1180, true, IPAD_UA], ["ipad-landscape", 1180, 820, true, IPAD_UA],
  ["laptop", 1440, 900, false], ["monitor", 1920, 1080, false],
];
// QA_DEVICES=ipads → every iPad size, upright and sideways, plus split-screen widths
if (process.env.QA_DEVICES === "ipads") DEVICES.splice(0, DEVICES.length,
  ["mini-portrait", 744, 1133, true, IPAD_UA], ["mini-landscape", 1133, 744, true, IPAD_UA],
  ["pro11-portrait", 834, 1194, true, IPAD_UA], ["pro11-landscape", 1194, 834, true, IPAD_UA],
  ["pro13-portrait", 1024, 1366, true, IPAD_UA], ["pro13-landscape", 1366, 1024, true, IPAD_UA],
  ["split-half", 678, 1024, true, IPAD_UA], ["split-third", 375, 1024, true, IPAD_UA], ["split-twothirds", 981, 1024, true, IPAD_UA]);
const SCREENS = [
  ["home", "#/", null],
  ["library", "#/library/Tanakh", null],
  ["daf-sefer", "#/read/Berakhot%202a?at=gemara.3", "daf"],
  ["daf-readable", "#/read/Berakhot%202a?at=gemara.3", "readable"],
  ["chumash", "#/read/Genesis%201?at=pasuk.0", "daf"],
  ["charts", "#/", null, `document.querySelector('[data-act="charts"]')?.click()`],
  ["kuntres", "#/", null, `document.querySelector('[data-act="kuntres"]')?.click()`],
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), "qa-chrome-"));
  const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`, "--hide-scrollbars", "--disable-gpu", "about:blank"], { stdio: "ignore" });
  let tab; for (let i = 0; i < 40 && !tab; i++) { await sleep(250); try { tab = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === "page"); } catch { /* starting */ } }
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const wait = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } };
  const cdp = (method, params = {}) => new Promise((r) => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await cdp("Page.enable"); await cdp("Runtime.enable");
  const js = (expr) => cdp("Runtime.evaluate", { expression: expr, awaitPromise: true });
  for (const [dev, w, h, mobile, ua] of DEVICES) {
    await cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile, screenOrientation: { type: w > h ? "landscapePrimary" : "portraitPrimary", angle: w > h ? 90 : 0 } });
    await cdp("Emulation.setTouchEmulationEnabled", { enabled: !!mobile, maxTouchPoints: mobile ? 5 : 0 });
    await cdp("Network.setUserAgentOverride", { userAgent: ua || "" });
    for (const [name, hash, layout, action] of SCREENS) {
      await cdp("Page.navigate", { url: BASE + "?qa=" + Date.now() });
      await sleep(1200);
      await js(`localStorage.clear(); ${layout ? `localStorage.setItem("shali-preview:layout", JSON.stringify("${layout}"));` : ""} location.hash = "${hash}"; location.reload();`);
      await sleep(hash.includes("read") ? 9000 : 3500);
      if (action) { await js(action); await sleep(1200); }
      const shot = await cdp("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(OUT, `${name}__${dev}.png`), Buffer.from(shot.result.data, "base64"));
      // overflow report: anything wider than the window, or the page scrolling sideways
      const r = await js(`(() => { const W = innerWidth, out = []; if (document.documentElement.scrollWidth > W + 1) out.push("page scrolls sideways (" + document.documentElement.scrollWidth + " > " + W + ")"); return out.join("; "); })()`);
      const msg = r.result?.result?.value; console.log(`${name} @ ${dev}${msg ? "  ⚠ " + msg : ""}`);
    }
  }
  ws.close(); chrome.kill();
})();
