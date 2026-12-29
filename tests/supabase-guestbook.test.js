const test = require("node:test");
const assert = require("node:assert/strict");
const { prepare, save } = require("../lib/guestbook");

test("private uploads and entry metadata are validated and retries are idempotent", async () => {
  const originalFetch = global.fetch;
  const oldUrl = process.env.SUPABASE_URL;
  const oldKey = process.env.SUPABASE_SECRET_KEY;
  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SECRET_KEY = "test-server-secret";
  const records = new Map();
  const paths = [];
  let uploaded = false;
  global.fetch = async (url, options = {}) => {
    const path = new URL(url).pathname;
    assert.equal(options.headers.apikey, "test-server-secret");
    const reply = (data, status = 200) => new Response(JSON.stringify(data), { status });
    if (path.startsWith("/rest/v1/")) {
      if (options.method === "POST") {
        const entry = JSON.parse(options.body);
        if (!records.has(entry.id)) records.set(entry.id, entry);
        return reply({});
      }
      const id = new URL(url).searchParams.get("id").slice(3);
      return reply(records.has(id) ? [{ id }] : []);
    }
    if (path.includes("/upload/sign/")) {
      const objectPath = path.split("/guestbook-photos/")[1];
      paths.push(objectPath);
      return reply({ url: "/object/upload/sign/guestbook-photos/" + objectPath + "?token=test" });
    }
    if (path.includes("/object/info/")) {
      return uploaded ? reply({ size: 42, content_type: "image/png" }) : reply({}, 404);
    }
    throw new Error("Unexpected request");
  };
  try {
    const prepared = await prepare({ id: "entry-12345678", photos: [{ mime: "image/png", size: 42 }] });
    assert.equal(prepared.uploads.length, 1);
    const entry = {
      id: "entry-12345678", receipt: prepared.receipt, note: "A lovely trip",
      photos: [{ name: "trip.png", aspect: 1, x: 50, y: 50, width: 40, rotation: 12, order: 1 }],
      stamps: [{ name: "christchurch", color: "#171615", x: 25, y: 30, width: 90, rotation: -5 }],
    };
    await assert.rejects(save(entry), /not been uploaded/);
    await assert.rejects(save({ ...entry, receipt: prepared.receipt + "x" }), /receipt/);
    uploaded = true;
    assert.deepEqual(await save(entry), { saved: true, id: entry.id });
    assert.equal(records.get(entry.id).photos[0].storage_path, paths[0]);
    assert.deepEqual(records.get(entry.id).stamps, entry.stamps);
    assert.deepEqual(await prepare({ id: entry.id, photos: [] }), { saved: true, id: entry.id });
    await save({ ...entry, note: "Changed" });
    assert.equal(records.get(entry.id).note, "A lovely trip");
  } finally {
    global.fetch = originalFetch;
    if (oldUrl === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.SUPABASE_SECRET_KEY; else process.env.SUPABASE_SECRET_KEY = oldKey;
  }
});
