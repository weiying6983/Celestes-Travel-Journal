// Local host for the journal and its server-only Supabase endpoints.
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { createReadStream, existsSync } = require("node:fs");

if (existsSync(path.join(__dirname, ".env.local"))) {
  process.loadEnvFile(path.join(__dirname, ".env.local"));
}
const uploads = require("./api/uploads");
const entries = require("./api/entries");
const journal = require("./api/journal");
const publicDir = path.join(__dirname, "outputs");
const types = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml",
  ".woff2": "font/woff2", ".mp4": "video/mp4", ".txt": "text/plain; charset=utf-8",
};
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/api/uploads") return await uploads(req, res);
    if (url.pathname === "/api/entries") return await entries(req, res);
    if (url.pathname === "/api/journal") return await journal(req, res);
    if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); return res.end(); }
    const file = path.resolve(publicDir, "." + decodeURIComponent(url.pathname === "/" ? "/index.html" : /^\/journal\/?$/.test(url.pathname) ? "/journal.html" : url.pathname));
    const type = types[path.extname(file).toLowerCase()];
    if (!file.startsWith(publicDir + path.sep) || !type) { res.writeHead(404); return res.end(); }
    const stat = await fs.stat(file);
    if (!stat.isFile()) { res.writeHead(404); return res.end(); }
    res.setHeader("Content-Type", type);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Accept-Ranges", "bytes");
    let start = 0, end = stat.size - 1;
    if (req.headers.range) {
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range);
      if (!range || Number(range[1]) > end || (range[2] && Number(range[2]) < Number(range[1]))) {
        res.writeHead(416, { "Content-Range": "bytes */" + stat.size }); return res.end();
      }
      start = Number(range[1]);
      if (range[2]) end = Math.min(Number(range[2]), end);
      res.statusCode = 206;
      res.setHeader("Content-Range", `bytes ${start}-${end}/${stat.size}`);
    }
    res.setHeader("Content-Length", end - start + 1);
    if (req.method === "HEAD") return res.end();
    createReadStream(file, { start, end }).on("error", () => res.destroy()).pipe(res);
  } catch {
    if (!res.headersSent) res.writeHead(404);
    res.end();
  }
});
if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || "127.0.0.1";
  server.listen(port, host, () => console.log(`Journal available at http://${host}:${port}`));
}
module.exports = { server };
