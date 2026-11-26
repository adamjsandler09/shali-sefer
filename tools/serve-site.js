// Local preview of the built site (site/), for checking changes before they go live.
//   node tools/serve-site.js            -> http://localhost:8769   (PORT env to change)
// POST /__save/<name> writes the request body to .cache/saved/<name> (used to pull data out of the page while measuring).
const http = require("http"), fs = require("fs"), path = require("path");
const root = path.resolve(__dirname, "../site"), out = path.resolve(__dirname, "../.cache/saved");
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".png": "image/png", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml" };
http.createServer((q, r) => {
  if (q.method === "POST" && q.url.startsWith("/__save/")) {
    const name = path.basename(decodeURIComponent(q.url.slice(8))); let b = "";
    q.on("data", (c) => (b += c)); q.on("end", () => { fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, name), b); r.writeHead(200); r.end("ok"); });
    return;
  }
  let f = path.join(root, decodeURIComponent(q.url.split("?")[0]));
  if (!f.startsWith(root)) { r.writeHead(403); return r.end(); }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, "index.html");
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end("not found"); } r.writeHead(200, { "Content-Type": T[path.extname(f)] || "application/octet-stream", "Cache-Control": "no-store" }); r.end(d); });
}).listen(+process.env.PORT || 8769, () => console.log("preview on http://localhost:" + (+process.env.PORT || 8769)));
