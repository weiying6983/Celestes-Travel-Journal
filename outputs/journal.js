"use strict";
const $ = id => document.getElementById(id);
const login = $("journal-login"), view = $("journal-view"), status = $("journal-status");
const left = $("journal-left"), right = $("journal-right");
const stage = document.querySelector(".journal-turn-stage");
const back = $("journal-back"), next = $("journal-next"), del = $("journal-delete");
const retry = $("journal-retry"), dialog = $("journal-confirm");
const variants = { "#171615": "black", "#a44b4b": "dark-red", "#365a77": "dark-blue", "#38614f": "dark-green" };
const names = new Set(["christchurch", "queenstown", "methven", "mt-hutt"]);
const cache = new Map();
let entries = [], index = 0, busy = false, pending = [], deleteId = null, loggedIn = false, reloadNeeded = false;
const motionReduced = matchMedia("(prefers-reduced-motion: reduce)");

async function api(action, body, id) {
  const query = new URLSearchParams({ action });
  if (id) query.set("id", id);
  const response = await fetch("/api/journal?" + query, {
    method: body === undefined ? "GET" : "POST", credentials: "same-origin", cache: "no-store",
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || "The journal is unavailable. Please try again.");
    error.status = response.status;
    throw error;
  }
  return data;
}
function message(text = "") { status.textContent = text; }
function controls() {
  back.disabled = busy || index <= 0;
  next.disabled = busy || index >= entries.length - 1;
  del.disabled = busy || !entries.length;
  $("journal-logout").disabled = busy;
  $("journal-counter").textContent = entries.length ? (index + 1) + " of " + entries.length : "0 of 0";
}
function setBusy(value) { busy = value; controls(); }
function showLogin() {
  loggedIn = false; reloadNeeded = false; entries = []; pending = []; cache.clear(); index = 0;
  left.replaceChildren(); right.replaceChildren(); stage.replaceChildren();
  view.hidden = true; login.hidden = false; retry.hidden = true;
}
async function loadEntry(id) {
  const cached = cache.get(id);
  if (cached && Date.now() - cached.time < 480000) return cached.promise;
  const promise = (async () => {
    const entry = await api("entry", undefined, id);
    const sources = [
      ...entry.photos.map(p => p.src),
      ...entry.stamps.filter(s => names.has(s.name) && variants[s.color]).map(s => "/assets/stamps/" + s.name + "-" + variants[s.color] + ".png"),
    ];
    await Promise.all(sources.map(src => new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = resolve;
      image.onerror = () => reject(new Error("A photo or stamp could not be loaded. Please try again."));
      image.src = src;
    })));
    return entry;
  })();
  cache.set(id, { time: Date.now(), promise });
  try { return await promise; } catch (error) { cache.delete(id); throw error; }
}
function pageContent(entry, side) {
  const fragment = document.createDocumentFragment();
  if (!entry) return fragment;
  if (side === "left") {
    for (const photo of entry.photos) {
      const frame = document.createElement("div");
      frame.className = "journal-photo";
      Object.assign(frame.style, {
        left: photo.x + "%", top: photo.y + "%", width: photo.width + "%",
        aspectRatio: String(photo.aspect), zIndex: String(photo.order),
        transform: "translate(-50%, -50%) rotate(" + photo.rotation + "deg)",
      });
      const image = document.createElement("img");
      image.src = photo.src; image.alt = photo.name || "Guest photo"; image.draggable = false;
      frame.append(image); fragment.append(frame);
    }
  } else {
    const note = document.createElement("div");
    note.className = "journal-note"; note.textContent = entry.note;
    fragment.append(note);
    for (const stamp of entry.stamps) {
      if (!names.has(stamp.name) || !variants[stamp.color]) continue;
      const image = document.createElement("img");
      image.className = "journal-stamp";
      image.src = "/assets/stamps/" + stamp.name + "-" + variants[stamp.color] + ".png";
      image.alt = stamp.name.replace("-", " ") + " stamp"; image.draggable = false;
      // Older entries have only a pixel width; use the desktop reference leaf for those.
      Object.assign(image.style, { left: stamp.x + "%", top: stamp.y + "%",
        width: (stamp.width / (stamp.pageWidth || 372) * 100) + "%",
        transform: "translate(-50%, -50%) rotate(" + stamp.rotation + "deg)" });
      fragment.append(image);
    }
  }
  return fragment;
}
function paint(entry) {
  left.replaceChildren(pageContent(entry, "left"));
  right.replaceChildren(pageContent(entry, "right"));
}
function face(entry, side, reverse) {
  const el = document.createElement("div");
  el.className = "journal-surface " + (reverse ? "journal-face-back" : "journal-face-front");
  el.append(pageContent(entry, side)); return el;
}
function turn(oldEntry, newEntry, forward) {
  if (motionReduced.matches) { paint(newEntry); return Promise.resolve(); }
  // Only the leaf moves. Paper, cover and spine remain mounted.
  if (forward) {
    left.replaceChildren(pageContent(oldEntry, "left"));
    right.replaceChildren(pageContent(newEntry, "right"));
  } else {
    left.replaceChildren(pageContent(newEntry, "left"));
    right.replaceChildren(pageContent(oldEntry, "right"));
  }
  const leaf = document.createElement("div");
  leaf.className = "journal-leaf " + (forward ? "forward" : "backward");
  leaf.append(face(oldEntry, forward ? "right" : "left", false),
    face(newEntry, forward ? "left" : "right", true));
  return new Promise(resolve => {
    let finished = false, timer;
    function finish() {
      if (finished) return;
      finished = true; clearTimeout(timer);
      paint(newEntry); stage.replaceChildren(); resolve();
    }
    leaf.addEventListener("animationend", finish, { once: true });
    leaf.addEventListener("animationcancel", finish, { once: true });
    stage.replaceChildren(leaf);
    timer = setTimeout(finish, 1100);
  });
}
function handleError(error) {
  if (error.status === 401) { showLogin(); message("Please sign in again."); }
  else {
    message(error.message || "Something went wrong. Please try again.");
    if (loggedIn) { reloadNeeded = true; retry.hidden = false; retry.textContent = "try again"; }
  }
}
async function navigate(delta) {
  const target = index + delta;
  if (busy || target < 0 || target >= entries.length) return;
  setBusy(true); message();
  try {
    const [oldEntry, newEntry] = await Promise.all([loadEntry(entries[index].id), loadEntry(entries[target].id)]);
    await turn(oldEntry, newEntry, delta > 0);
    index = target;
  } catch (error) { handleError(error); }
  finally { setBusy(false); }
}
function pendingNotice() {
  retry.hidden = !pending.length && !reloadNeeded;
  retry.textContent = reloadNeeded ? "try again" : "retry deletion";
  if (pending.length) message("A previous deletion needs to be completed.");
}
async function refresh() {
  const data = await api("list");
  reloadNeeded = false;
  entries = data.entries; pending = data.pending; index = Math.min(index, Math.max(0, entries.length - 1));
  loggedIn = true; login.hidden = true; view.hidden = false;
  if (entries.length) paint(await loadEntry(entries[index].id));
  else { paint(null); message("No memories yet."); }
  pendingNotice(); controls();
}
$("journal-login-form").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget, button = form.querySelector("button");
  if (busy) return;
  setBusy(true); button.disabled = true; message();
  try {
    const data = new FormData(form);
    await api("login", { email: data.get("email"), password: data.get("password") });
    form.reset(); await refresh();
  } catch (error) { handleError(error); }
  finally { setBusy(false); button.disabled = false; }
});
back.addEventListener("click", () => navigate(-1));
next.addEventListener("click", () => navigate(1));
del.addEventListener("click", () => {
  if (!busy && entries[index]) { deleteId = entries[index].id; dialog.showModal(); }
});
retry.addEventListener("click", async () => {
  if (busy) return;
  if (reloadNeeded) {
    setBusy(true); message();
    try { await refresh(); } catch (error) { handleError(error); }
    finally { setBusy(false); }
    return;
  }
  if (pending.length) { deleteId = pending[0]; dialog.showModal(); }
});
$("journal-cancel").addEventListener("click", () => dialog.close());
$("journal-confirm-delete").addEventListener("click", async () => {
  if (busy || !deleteId) return;
  const id = deleteId; dialog.close(); setBusy(true); message();
  try {
    await api("delete", { id }); cache.delete(id);
    paint(null);
    await refresh();
  } catch (error) {
    handleError(error);
    // Refresh so partially completed deletions are offered for retry.
    if (loggedIn) {
      try { await refresh(); message(error.message); } catch { /* Keep the error visible. */ }
    }
  } finally { deleteId = null; setBusy(false); }
});
$("journal-logout").addEventListener("click", async () => {
  if (busy) return;
  setBusy(true);
  try { await api("logout", {}); showLogin(); message(); }
  catch (error) { handleError(error); }
  finally { setBusy(false); }
});
let touchStart = null;
document.querySelector(".journal-spread").addEventListener("touchstart", event => {
  if (event.touches.length === 1) touchStart = { x: event.touches[0].clientX, y: event.touches[0].clientY };
}, { passive: true });
document.querySelector(".journal-spread").addEventListener("touchend", event => {
  if (!touchStart || !event.changedTouches.length) return;
  const dx = event.changedTouches[0].clientX - touchStart.x;
  const dy = event.changedTouches[0].clientY - touchStart.y;
  touchStart = null;
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) navigate(dx < 0 ? 1 : -1);
}, { passive: true });
document.querySelector(".journal-spread").addEventListener("touchcancel", () => { touchStart = null; });
// Start with the book hidden until the server has verified the session.
(async () => {
  setBusy(true);
  try { await refresh(); }
  catch (error) { if (error.status !== 401) message(error.message); }
  finally { setBusy(false); }
})();
