// Server-only Supabase integration. Never import this module in browser code.
const { createHmac, timingSafeEqual, randomUUID } = require("node:crypto");

const bucket = "guestbook-photos";
const extensions = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif" };
const stampNames = new Set(["christchurch", "queenstown", "methven", "mt-hutt"]);
const colors = new Set(["#171615", "#a44b4b", "#365a77", "#38614f"]);
const number = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;
const validId = (id) => typeof id === "string" && /^[a-zA-Z0-9-]{8,100}$/.test(id);

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function config() {
  const url = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new HttpError(503, "Supabase is not configured.");
  return { url, key };
}
async function supabase(path, options = {}) {
  const { url, key } = config();
  const response = await fetch(url + path, {
    ...options,
    headers: { apikey: key, ...options.headers },
    signal: AbortSignal.timeout(20000),
  });
  return response;
}
function jsonBody(value) {
  return { headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) };
}
function seal(payload) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", config().key).update(encoded).digest("base64url");
  return encoded + "." + signature;
}
function unseal(receipt) {
  if (typeof receipt !== "string" || receipt.length > 16000) throw new HttpError(400, "Invalid upload receipt.");
  const [encoded, signature, extra] = receipt.split(".");
  if (!encoded || !signature || extra) throw new HttpError(400, "Invalid upload receipt.");
  const expected = createHmac("sha256", config().key).update(encoded).digest();
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new HttpError(400, "Invalid upload receipt.");
  let payload;
  try { payload = JSON.parse(Buffer.from(encoded, "base64url").toString()); }
  catch { throw new HttpError(400, "Invalid upload receipt."); }
  if (payload.expires < Date.now()) throw new HttpError(400, "Upload receipt expired.");
  return payload;
}
async function exists(id) {
  const r = await supabase("/rest/v1/guestbook_entries?select=id&id=eq." + encodeURIComponent(id) + "&limit=1");
  if (!r.ok) throw new HttpError(503, "Guestbook database is not ready.");
  return (await r.json()).length > 0;
}
async function prepare(body) {
  if (!validId(body?.id) || !Array.isArray(body.photos) || body.photos.length > 40 ||
      !body.photos.every(p => p && Object.hasOwn(extensions, p.mime) && Number.isSafeInteger(p.size) && p.size > 0 && p.size <= 20971520) ||
      body.photos.reduce((sum, p) => sum + p.size, 0) > 33554432) throw new HttpError(400, "Invalid photos.");
  if (await exists(body.id)) return { saved: true, id: body.id };
  const session = randomUUID();
  const photos = body.photos.map((p, i) => ({
    mime: p.mime, size: p.size, path: body.id + "/" + session + "/" + i + "." + extensions[p.mime],
  }));
  const uploads = await Promise.all(photos.map(async p => {
    const r = await supabase("/storage/v1/object/upload/sign/" + bucket + "/" + p.path, { method: "POST", ...jsonBody({}) });
    if (!r.ok) throw new HttpError(503, "Photo storage is not ready.");
    const result = await r.json();
    // Storage returns a path relative to /storage/v1.
    const base = config().url + "/storage/v1";
    const url = new URL(base + result.url);
    if (url.origin !== new URL(base).origin) throw new HttpError(503, "Invalid storage response.");
    return url.href;
  }));
  return { uploads, receipt: seal({ id: body.id, photos, expires: Date.now() + 3600000 }) };
}
async function save(body) {
  const ticket = unseal(body?.receipt);
  if (!validId(body.id) || ticket.id !== body.id || typeof body.note !== "string" || body.note.length > 650 ||
      !Array.isArray(body.photos) || body.photos.length !== ticket.photos.length ||
      !body.photos.every(p => p && typeof p.name === "string" && p.name.length <= 255 &&
        number(p.aspect, .01, 100) && number(p.x, 0, 100) && number(p.y, 0, 100) &&
        number(p.width, 0, 100) && number(p.rotation, -100000, 100000) && number(p.order, 0, 1e9)) ||
      !Array.isArray(body.stamps) || body.stamps.length > 100 ||
      !body.stamps.every(s => s && stampNames.has(s.name) && colors.has(s.color) &&
        number(s.x, 0, 100) && number(s.y, 0, 100) && number(s.width, 1, 2000) && number(s.rotation, -100000, 100000) &&
        (s.pageWidth === undefined || number(s.pageWidth, 100, 4000)))) {
    throw new HttpError(400, "Invalid entry.");
  }
  if (await exists(body.id)) return { saved: true, id: body.id };
  await Promise.all(ticket.photos.map(async p => {
    const r = await supabase("/storage/v1/object/info/" + bucket + "/" + p.path);
    if (!r.ok) throw new HttpError(400, "A photo has not been uploaded.");
    const info = await r.json();
    if (Number(info.size) !== p.size || info.content_type?.split(";")[0] !== p.mime) {
      throw new HttpError(400, "A photo does not match its upload.");
    }
  }));
  const photos = body.photos.map((p, i) => ({
    name: p.name, aspect: p.aspect, x: p.x, y: p.y, width: p.width, rotation: p.rotation, order: p.order,
    storage_path: ticket.photos[i].path, mime: ticket.photos[i].mime, size: ticket.photos[i].size,
  }));
  const r = await supabase("/rest/v1/guestbook_entries?on_conflict=id", {
    method: "POST", ...jsonBody({ id: body.id, note: body.note, photos, stamps: body.stamps.map(({ name, color, x, y, width, rotation, pageWidth }) =>
      ({ name, color, x, y, width, rotation, ...(pageWidth === undefined ? {} : { pageWidth }) })) }),
    headers: { "Content-Type": "application/json", Prefer: "resolution=ignore-duplicates,return=minimal" },
  });
  if (!r.ok) throw new HttpError(503, "Entry could not be saved.");
  return { saved: true, id: body.id };
}
async function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
      if (Buffer.byteLength(JSON.stringify(req.body)) > 131072) throw new HttpError(413, "Request too large.");
      return req.body;
    }
    if (Buffer.byteLength(req.body) > 131072) throw new HttpError(413, "Request too large.");
    try { return JSON.parse(req.body); } catch { throw new HttpError(400, "Invalid JSON."); }
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 131072) throw new HttpError(413, "Request too large.");
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString()); } catch { throw new HttpError(400, "Invalid JSON."); }
}
async function handle(req, res, action) {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  try {
    if (req.method !== "POST") throw new HttpError(405, "Method not allowed.");
    if (req.headers.origin) {
      let origin;
      try { origin = new URL(req.headers.origin); } catch { throw new HttpError(403, "Origin not allowed."); }
      if (origin.host !== req.headers.host) throw new HttpError(403, "Origin not allowed.");
    }
    if (!req.headers["content-type"]?.startsWith("application/json")) throw new HttpError(415, "JSON required.");
    const body = await readBody(req);
    const result = await (action === "prepare" ? prepare(body) : save(body));
    res.statusCode = 200;
    res.end(JSON.stringify(result));
  } catch (error) {
    res.statusCode = error instanceof HttpError ? error.status : 503;
    res.end(JSON.stringify({ error: error instanceof HttpError ? error.message : "Guestbook unavailable." }));
  }
}
module.exports = { handle, prepare, save };
