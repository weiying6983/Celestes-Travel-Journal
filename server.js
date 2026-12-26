// Standalone host for the journal and private guestbook submissions.
// Run with Node.js 18 or newer. Entries are stored outside the public folder.
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

const publicDir = path.join(__dirname, "outputs");
const dataDir = process.env.GUESTBOOK_DATA_DIR || path.join(__dirname, "guestbook-data");
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || "127.0.0.1";
const maxBytes = 32 * 1024 * 1024;
const types = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp",
  ".svg": "image/svg+xml", ".woff2": "font/woff2",
};
const stampNames = new Set(["christchurch", "queenstown", "methven", "mt-hutt"]);
const colors = new Set(["#171615", "#a44b4b", "#365a77", "#38614f"]);
const number = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;

function validEntry(entry) {
  return entry && typeof entry.id === "string" && /^[a-zA-Z0-9-]{8,100}$/.test(entry.id) &&
    typeof entry.note === "string" && entry.note.length <= 650 &&
    Array.isArray(entry.photos) && entry.photos.length <= 40 &&
    entry.photos.every((p) => p && typeof p.src === "string" &&
      /^data:image\/(jpeg|png|webp|gif|avif);base64,[a-zA-Z0-9+/=]+$/.test(p.src) &&
      typeof p.name === "string" && p.name.length <= 255 &&
      number(p.aspect, .01, 100) && number(p.x, 0, 100) && number(p.y, 0, 100) &&
      number(p.width, 0, 100) && number(p.rotation, -100000, 100000) && number(p.order, 0, 1e9)) &&
    Array.isArray(entry.stamps) && entry.stamps.length <= 100 &&
    entry.stamps.every((s) => s && stampNames.has(s.name) && colors.has(s.color) &&
      number(s.x, 0, 100) && number(s.y, 0, 100) && number(s.width, 1, 2000) &&
      number(s.rotation, -100000, 100000));
}

function json(response, status, value) {
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  response.end(JSON.stringify(value));
}

async function submit(request, response) {
  // Browser submissions must come from this host. Deploy behind HTTPS for public use.
  if (request.headers.origin && new URL(request.headers.origin).host !== request.headers.host) {
    return json(response, 403, { error: "Origin not allowed." });
  }
  if (!request.headers["content-type"]?.startsWith("application/json")) return json(response, 415, {});
  if (Number(request.headers["content-length"]) > maxBytes) return json(response, 413, {});
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBytes) return json(response, 413, {});
    chunks.push(chunk);
  }
  let entry;
  try { entry = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { return json(response, 400, {}); }
  if (!validEntry(entry)) return json(response, 400, { error: "Invalid entry." });
  await fs.mkdir(dataDir, { recursive: true, mode: 0o700 });
  const file = path.join(dataDir, entry.id + ".json");
  const temporary = path.join(dataDir, `.pending-${randomUUID()}`);
  try {
    // Publish only a complete, synced entry. Linking also makes retries idempotent.
    const handle = await fs.open(temporary, "wx", 0o600);
    try {
      await handle.writeFile(JSON.stringify(entry));
      await handle.sync();
    } finally { await handle.close(); }
    await fs.link(temporary, file);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  } finally {
    await fs.unlink(temporary).catch(() => {});
  }
  return json(response, 200, { saved: true, id: entry.id });
}

const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, "http://localhost");
    if (url.pathname === "/api/entries" && request.method === "POST") return await submit(request, response);
    if (request.method !== "GET" && request.method !== "HEAD") return json(response, 405, {});
    const pathname = decodeURIComponent(url.pathname);
    const file = path.resolve(publicDir, "." + (pathname === "/" ? "/index.html" : pathname));
    if (!file.startsWith(publicDir + path.sep)) return json(response, 404, {});
    const type = types[path.extname(file).toLowerCase()];
    if (!type) return json(response, 404, {});
    let content = await fs.readFile(file);
    if (file === path.join(publicDir, "index.html")) {
      content = Buffer.from(content.toString().replace(
        'name="guestbook-submit-endpoint" content=""',
        'name="guestbook-submit-endpoint" content="/api/entries"'
      ));
    }
    response.writeHead(200, { "Content-Type": type, "X-Content-Type-Options": "nosniff" });
    response.end(request.method === "HEAD" ? undefined : content);
  } catch (error) {
    if (!response.headersSent) json(response, error.code === "ENOENT" ? 404 : 500, {});
    else response.end();
  }
});

if (require.main === module) {
  server.listen(port, host, () => console.log(`Journal available at http://${host}:${port}`));
}
module.exports = { server, validEntry, submit };
