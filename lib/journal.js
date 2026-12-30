// Owner-only journal API. All privileged Supabase requests stay on the server.
const { randomBytes, createHash } = require("node:crypto");
const { HttpError, readBody } = require("./journal-request");
const names = new Set(["christchurch", "queenstown", "methven", "mt-hutt"]);
const colors = new Set(["#171615", "#a44b4b", "#365a77", "#38614f"]);
const validId = id => typeof id === "string" && /^[a-zA-Z0-9-]{8,100}$/.test(id);
const ownerId = () => process.env.JOURNAL_OWNER_USER_ID?.trim();
function config() {
  const url = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const secret = process.env.SUPABASE_SECRET_KEY;
  const publishable = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !secret || !publishable || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ownerId() || "")) {
    throw new HttpError(503, "Journal access is not configured.");
  }
  return { url, secret, publishable };
}
async function request(path, options = {}, token) {
  const { url, secret, publishable } = config();
  const headers = { apikey: token === undefined ? secret : publishable, ...options.headers };
  if (token) headers.Authorization = "Bearer " + token;
  return fetch(url + path, { ...options, headers, signal: AbortSignal.timeout(20000) });
}
const json = value => ({ headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) });
async function authRequest(path, body, token = "") {
  return request("/auth/v1/" + path, { method: "POST", ...json(body) }, token);
}
function cookies(req) {
  return Object.fromEntries((req.headers.cookie || "").split(";").map(v => {
    const i = v.indexOf("="); return i < 0 ? ["", ""] : [v.slice(0, i).trim(), v.slice(i + 1).trim()];
  }));
}
function setSession(res, session, req) {
  const secure = process.env.NODE_ENV === "production" || req.headers["x-forwarded-proto"] === "https";
  const flags = "; Path=/; HttpOnly; SameSite=Strict" + (secure ? "; Secure" : "");
  const access = session?.access_token || "";
  const refresh = session?.refresh_token || "";
  const validToken = s => typeof s === "string" && /^[A-Za-z0-9_.-]+$/.test(s);
  if (session && (!validToken(access) || !validToken(refresh))) throw new HttpError(503, "Invalid session.");
  res.setHeader("Set-Cookie", [
    "journal_access=" + access + "; Max-Age=" + (session ? Math.max(60, Math.min(86400, Number(session.expires_in) || 3600)) : 0) + flags,
    "journal_refresh=" + refresh + "; Max-Age=" + (session ? 2592000 : 0) + flags,
  ]);
}
async function verify(token) {
  if (!token || token.length > 10000) return false;
  const r = await request("/auth/v1/user", {}, token);
  if (!r.ok) return false;
  const user = await r.json();
  return user.id === ownerId() && Boolean(user.email_confirmed_at);
}
async function requireOwner(req, res) {
  config();
  const c = cookies(req);
  if (await verify(c.journal_access)) return c.journal_access;
  if (c.journal_refresh && c.journal_refresh.length < 10000) {
    const r = await authRequest("token?grant_type=refresh_token", { refresh_token: c.journal_refresh });
    if (r.ok) {
      const session = await r.json();
      if (await verify(session.access_token)) {
        setSession(res, session, req);
        return session.access_token;
      }
    }
  }
  setSession(res, null, req);
  throw new HttpError(401, "Please sign in to your journal.");
}
async function login(req, res, body) {
  config();
  if (typeof body.email !== "string" || body.email.length > 254 ||
      typeof body.password !== "string" || body.password.length > 1024 || !body.password) {
    throw new HttpError(400, "Enter your email and password.");
  }
  const r = await authRequest("token?grant_type=password", { email: body.email.trim(), password: body.password });
  if (!r.ok) throw new HttpError(401, "Email or password is incorrect.");
  const session = await r.json();
  if (!await verify(session.access_token)) {
    await authRequest("logout?scope=local", {}, session.access_token).catch(() => {});
    throw new HttpError(401, "Email or password is incorrect.");
  }
  setSession(res, session, req);
  return { ok: true };
}
function safePath(id, path) {
  if (!validId(id) || typeof path !== "string" || !path.startsWith(id + "/")) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9]+\.(jpg|png|webp|gif|avif)$/i.test(path.slice(id.length + 1));
}
const pathEncode = path => path.split("/").map(encodeURIComponent).join("/");
async function db(path, options = {}) {
  const r = await request("/rest/v1/" + path, options);
  if (!r.ok) throw new HttpError(503, "Journal database is unavailable.");
  return r;
}
async function list() {
  const entries = [];
  for (let offset = 0; ; offset += 500) {
    const r = await db("guestbook_entries?select=id,created_at&deletion_pending_at=is.null&order=created_at.asc,id.asc&limit=500&offset=" + offset);
    const rows = await r.json();
    entries.push(...rows);
    if (rows.length < 500) break;
  }
  const pending = await (await db("guestbook_deletion_jobs?select=entry_id&completed_at=is.null&order=started_at.asc")).json();
  return { entries, pending: pending.map(row => row.entry_id) };
}
async function entry(id) {
  if (!validId(id)) throw new HttpError(400, "Invalid entry.");
  const rows = await (await db("guestbook_entries?select=id,created_at,note,photos,stamps&id=eq." + encodeURIComponent(id) + "&deletion_pending_at=is.null&limit=1")).json();
  if (!rows.length) throw new HttpError(404, "Entry not found.");
  const row = rows[0];
  const photos = [];
  // Limit concurrent signing requests for large submissions.
  for (let i = 0; i < row.photos.length; i += 4) {
    const group = await Promise.all(row.photos.slice(i, i + 4).map(async p => {
      if (!safePath(id, p.storage_path)) throw new HttpError(503, "Invalid stored photo.");
      const r = await request("/storage/v1/object/sign/guestbook-photos/" + pathEncode(p.storage_path),
        { method: "POST", ...json({ expiresIn: 600 }) });
      if (!r.ok) throw new HttpError(503, "A journal photo could not be opened.");
      const result = await r.json();
      const { url } = config();
      const signed = new URL(url + "/storage/v1" + result.signedURL);
      if (signed.origin !== new URL(url).origin) throw new HttpError(503, "Invalid photo response.");
      const { name, aspect, x, y, width, rotation, order } = p;
      return { name, aspect, x, y, width, rotation, order, src: signed.href };
    }));
    photos.push(...group);
  }
  return { id: row.id, created_at: row.created_at, note: row.note, photos,
    stamps: row.stamps.filter(s => names.has(s.name) && colors.has(s.color)) };
}
async function rpc(name, id) {
  return (await db("rpc/" + name, { method: "POST", ...json({ p_id: id }) })).json();
}
async function remove(id) {
  if (!validId(id)) throw new HttpError(400, "Invalid entry.");
  const job = await rpc("journal_begin_deletion", id);
  if (!job) throw new HttpError(404, "Entry not found.");
  if (job.completed) return { deleted: true };
  if (!Array.isArray(job.paths) || !job.paths.every(p => safePath(id, p))) {
    throw new HttpError(503, "Stored photo paths need attention.");
  }
  if (job.paths.length) {
    const r = await request("/storage/v1/object/guestbook-photos", { method: "DELETE", ...json({ prefixes: job.paths }) });
    if (!r.ok) throw new HttpError(503, "Photo removal is incomplete. Please retry deletion.");
    // Storage may return success for missing objects on a retry.
    for (const path of job.paths) {
      const check = await request("/storage/v1/object/info/guestbook-photos/" + pathEncode(path));
      if (check.ok) throw new HttpError(503, "Photo removal is incomplete. Please retry deletion.");
      if (check.status !== 404) {
        const info = await check.json().catch(() => ({}));
        if (String(info.statusCode) !== "404" && info.error !== "not_found" && info.error !== "Not Found") {
          throw new HttpError(503, "Photo removal could not be confirmed. Please retry deletion.");
        }
      }
    }
  }
  await rpc("journal_finish_deletion", id);
  return { deleted: true };
}
// Best-effort throttling supplements Supabase Auth's own rate limits.
const attempts = new Map();
function throttle(req) {
  const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "local").split(",")[0].trim();
  const key = createHash("sha256").update(ip).digest("hex");
  const now = Date.now();
  if (attempts.size > 2000) for (const [k, v] of attempts) if (v.until < now) attempts.delete(k);
  const item = attempts.get(key);
  if (!item || item.until < now) attempts.set(key, { count: 1, until: now + 60000 });
  else if (++item.count > 10) throw new HttpError(429, "Too many sign-in attempts. Please try again shortly.");
}
async function handle(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  try {
    const url = new URL(req.url, "http://localhost");
    const action = url.searchParams.get("action");
    let result;
    if (req.method === "POST") {
      let origin;
      try { origin = new URL(req.headers.origin); } catch { throw new HttpError(403, "Origin not allowed."); }
      if (origin.host !== req.headers.host) throw new HttpError(403, "Origin not allowed.");
      if (!req.headers["content-type"]?.startsWith("application/json")) throw new HttpError(415, "JSON required.");
      const body = await readBody(req);
      if (action === "login") { throttle(req); result = await login(req, res, body); }
      else if (action === "logout") {
        const token = cookies(req).journal_access;
        if (token) await authRequest("logout?scope=local", {}, token).catch(() => {});
        setSession(res, null, req); result = { ok: true };
      } else if (action === "delete") {
        await requireOwner(req, res); result = await remove(body.id);
      } else throw new HttpError(404, "Not found.");
    } else if (req.method === "GET") {
      await requireOwner(req, res);
      if (action === "list") result = await list();
      else if (action === "entry") result = await entry(url.searchParams.get("id"));
      else throw new HttpError(404, "Not found.");
    } else throw new HttpError(405, "Method not allowed.");
    res.statusCode = 200; res.end(JSON.stringify(result));
  } catch (error) {
    res.statusCode = error instanceof HttpError ? error.status : 503;
    res.end(JSON.stringify({ error: error instanceof HttpError ? error.message : "Journal unavailable. Please try again." }));
  }
}
module.exports = { handle, safePath };
