const test = require("node:test");
const assert = require("node:assert/strict");
const { Readable } = require("node:stream");
const { handle, safePath } = require("../lib/journal");
const owner = "11111111-1111-4111-8111-111111111111";
const path = "entry-12345678/22222222-2222-4222-8222-222222222222/0.png";
const reply = (data, status = 200) => new Response(JSON.stringify(data), { status });
async function call(method, action, body, cookie = "", origin = "https://journal.test") {
  const req = Readable.from(body ? [JSON.stringify(body)] : []);
  req.method = method;
  req.url = "/api/journal?action=" + action;
  req.headers = { host: "journal.test", origin, cookie, "content-type": "application/json" };
  const headers = {};
  let result;
  const res = { setHeader(k, v) { headers[k.toLowerCase()] = v; }, end(v) { result = JSON.parse(v); } };
  await handle(req, res);
  return { status: res.statusCode, body: result, headers };
}
test("journal authorizes only the configured owner and protects private data and deletion", async () => {
  const env = { ...process.env }, original = global.fetch;
  Object.assign(process.env, { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SECRET_KEY: "secret",
    SUPABASE_PUBLISHABLE_KEY: "public", JOURNAL_OWNER_USER_ID: owner });
  let storageFails = true, finished = false, reads = 0;
  global.fetch = async (url, options = {}) => {
    const u = new URL(url), p = u.pathname;
    if (p === "/auth/v1/user") {
      const id = options.headers.Authorization === "Bearer good" ? owner : "other";
      return reply({ id, email_confirmed_at: "2026-01-01" });
    }
    if (p === "/auth/v1/token") return reply({ access_token: "good", refresh_token: "refresh", expires_in: 3600 });
    if (p.startsWith("/rest/v1/")) {
      assert.equal(options.headers.apikey, "secret");
      if (p.endsWith("journal_begin_deletion")) return reply({ paths: [path], completed: finished });
      if (p.endsWith("journal_finish_deletion")) { finished = true; return reply(true); }
      reads++;
      if (p.endsWith("guestbook_deletion_jobs")) return reply([]);
      return reply([{ id: "entry-12345678", created_at: "2026-01-01", note: "Hello",
        photos: [{ storage_path: path, name: "photo.png", aspect: 1, x: 50, y: 50, width: 40, rotation: 5, order: 1 }],
        stamps: [{ name: "methven", color: "#171615", x: 20, y: 30, width: 92, rotation: 0 }] }]);
    }
    if (p.includes("/object/sign/")) return reply({ signedURL: "/object/sign/guestbook-photos/test?token=abc" });
    if (p === "/storage/v1/object/guestbook-photos") return storageFails ? reply({}, 503) : reply([]);
    if (p.includes("/object/info/")) return reply({ statusCode: "404" }, 404);
    return reply({});
  };
  try {
    assert.equal((await call("GET", "list")).status, 401);
    assert.equal((await call("GET", "list", null, "journal_access=other")).status, 401);
    assert.equal((await call("POST", "delete", { id: "entry-12345678" }, "journal_access=other")).status, 401);
    assert.equal(reads, 0);
    assert.equal((await call("POST", "login", { email: "a@example.com", password: "x" }, "", "https://evil.test")).status, 403);
    const signedIn = await call("POST", "login", { email: "a@example.com", password: "x" });
    assert.equal(signedIn.status, 200);
    assert.match(signedIn.headers["set-cookie"][0], /HttpOnly; SameSite=Strict/);
    const cookie = "journal_access=good";
    const entry = await handleEntry(cookie);
    assert.equal(entry.body.photos[0].src, "https://example.supabase.co/storage/v1/object/sign/guestbook-photos/test?token=abc");
    assert.equal(entry.body.photos[0].storage_path, undefined);
    assert.equal((await call("POST", "delete", { id: "entry-12345678" }, cookie)).status, 503);
    assert.equal(finished, false);
    storageFails = false;
    assert.equal((await call("POST", "delete", { id: "entry-12345678" }, cookie)).status, 200);
    assert.equal(finished, true);
    async function handleEntry(c) {
      // The URL includes the requested entry ID.
      const req = { method: "GET", url: "/api/journal?action=entry&id=entry-12345678", headers: { cookie: c } };
      let body, status;
      const res = { setHeader() {}, set statusCode(n) { status = n; }, end(s) { body = JSON.parse(s); } };
      await handle(req, res); assert.equal(status, 200); return { body };
    }
  } finally { global.fetch = original; process.env = env; }
});
test("photo paths must belong to the entry and cannot escape its folder", () => {
  assert.equal(safePath("entry-12345678", path), true);
  assert.equal(safePath("entry-87654321", path), false);
  assert.equal(safePath("entry-12345678", "entry-12345678/../../other.png"), false);
});
