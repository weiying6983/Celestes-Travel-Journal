const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

test("starting another memory preserves the saved entry and uses a new ID", async () => {
  const source = fs.readFileSync("outputs/submission.js", "utf8");
  const section = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
  const saved = new Map();
  const session = new Map();
  const noteMessage = { value: "First memory" };
  const photos = [{ src: "photo", name: "first", aspect: 1, x: 50, y: 50, width: 40, rotation: 0, order: 1 }];
  const placedNoteStamps = [{ name: "christchurch", color: "#171615", x: 20, y: 30, width: 92, rotation: 0 }];
  const label = { textContent: "" };
  const button = { disabled: false, setAttribute() {}, removeAttribute() {}, querySelector: () => label };
  const success = { hidden: false, inert: false };
  const context = vm.createContext({
    saving: false, restarting: false, submissionConfirmed: false, submissionId: null,
    closedBookOverlay: null, stopClosedBookAlignment: null, endpoint: "/api/entries",
    guestbook: { inert: false }, success, restartButton: { disabled: false },
    errorMessage: {}, noteMessage, photos, placedNoteStamps,
    coverVideo: { pause() {}, currentTime: 0 }, coverImage: { classList: { remove() {} } },
    crypto: { randomUUID: () => `id-${saved.size + 1}` },
    AbortController,
    window: { setTimeout, clearTimeout, history: { replaceState() {} } },
    sessionStorage: { setItem: (key, value) => session.set(key, value), removeItem: (key) => session.delete(key) },
    document: {
      getElementById: () => ({ ...button, focus() {} }),
      querySelector: () => null,
    },
    fetch: async (url, options) => {
      if (url === "photo") return { ok: true, blob: async () => ({ type: "image/png", size: 100 }) };
      if (url === "/api/uploads") return { ok: true, json: async () => ({ uploads: JSON.parse(options.body).photos.map(() => "signed"), receipt: "ticket" }) };
      if (url === "signed") return { ok: true };
      const entry = JSON.parse(options.body);
      saved.set(entry.id, entry);
      return { ok: true, json: async () => ({ saved: true, id: entry.id }) };
    },
    closeBook: async () => {},
    animate: async () => ({ cancel() {} }),
    showScreen() {},
    resetGuestbookDraft: () => { noteMessage.value = ""; photos.length = 0; placedNoteStamps.length = 0; },
  });
  vm.runInContext(
    section("  function makeId()", "  function saveOnDevice(") +
    section("  async function saveEntry(", "  function cleanClone(") +
    section("  async function submit()", '  document.getElementById("finish-button").addEventListener'),
    context
  );
  await context.submit();
  assert.equal(saved.size, 1);
  await context.leaveAnotherMemory();
  assert.equal(noteMessage.value, "");
  assert.equal(photos.length, 0);
  assert.equal(placedNoteStamps.length, 0);
  assert.equal(session.has("celeste-submitted"), false);
  noteMessage.value = "Second memory";
  await context.submit();
  assert.equal(saved.size, 2);
  assert.equal(saved.get("id-1").note, "First memory");
  assert.equal(saved.get("id-1").photos.length, 1);
  assert.equal(saved.get("id-1").stamps.length, 1);
  assert.equal(saved.get("id-2").note, "Second memory");
});
