const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function makeTurnHarness() {
  const classes = new Set();
  const guestbook = { classList: {
    add: (...names) => names.forEach((name) => classes.add(name)),
    remove: (...names) => names.forEach((name) => classes.delete(name)),
    contains: (name) => classes.has(name),
  } };
  function element() {
    const listeners = new Map();
    return {
      hidden: false, inert: false,
      setAttribute() {},
      addEventListener: (type, fn) => listeners.set(type, fn),
      removeEventListener: (type, fn) => { if (listeners.get(type) === fn) listeners.delete(type); },
      emit(type, props) { listeners.get(type)?.({ target: this, ...props }); },
      listenerCount: () => listeners.size,
    };
  }
  const welcome = element(), photos = element(), introLeaf = element(), photoLeaf = element(), book = element();
  photos.hidden = true;
  let nextId = 0;
  const timers = new Map();
  const window = {
    matchMedia: (query) => ({ matches: query.includes("max-width") }),
    setTimeout: (fn) => { const id = ++nextId; timers.set(id, fn); return id; },
    clearTimeout: (id) => timers.delete(id),
    getComputedStyle: () => ({ transform: "none" }),
  };
  const context = vm.createContext({
    window,
    document: {
      getElementById: (id) => id === "screen-welcome" ? welcome : photos,
      querySelector: (selector) => selector === ".guestbook" ? guestbook
        : selector.includes("screen-welcome") ? introLeaf
        : selector.includes("photo-entry-page") ? photoLeaf : book,
    },
    placeNotesPageForMobile() {},
    prepareMobileEditorAnimation: () => () => guestbook.classList.remove("is-mobile-editor-legacy"),
    showScreen(name) {
      welcome.hidden = name !== "welcome";
      photos.hidden = name !== "photos";
      if (name === "photos") guestbook.classList.add("is-mobile-book-mode", "is-mobile-photo-page");
      else guestbook.classList.remove("is-mobile-book-mode", "is-mobile-photo-page");
    },
  });
  const source = fs.readFileSync("outputs/app.js", "utf8");
  vm.runInContext("let pageTurnTimer = null; let cancelWelcomeTurn = null;\n" +
    source.slice(source.indexOf("function turnIntoPhotoStep"), source.indexOf("function turnToNotesStep")), context);
  function flushTimers() {
    let limit = 20;
    while (timers.size && limit--) {
      const [id, fn] = timers.entries().next().value;
      timers.delete(id);
      fn();
    }
    assert.equal(timers.size, 0);
  }
  return { context, classes, welcome, photos, introLeaf, photoLeaf, book, flushTimers };
}

test("repeated mobile welcome and pictures turns retire their listeners and classes", () => {
  const h = makeTurnHarness();
  for (let cycle = 0; cycle < 5; cycle++) {
    h.context.turnIntoPhotoStep();
    h.introLeaf.emit("animationend", { animationName: "right-page-turn-mobile" });
    h.flushTimers();
    assert.equal(h.welcome.hidden, true);
    assert.equal(h.photos.hidden, false);
    assert.equal(h.classes.has("is-turning-to-photos"), false);
    assert.equal(h.classes.has("is-zooming-to-mobile-photo"), false);
    h.context.turnBackToWelcome();
    h.book.emit("transitionend", { propertyName: "transform" });
    h.photoLeaf.emit("animationend", { animationName: "left-page-turn-back-mobile" });
    h.flushTimers();
    assert.equal(h.welcome.hidden, false);
    assert.equal(h.photos.hidden, true);
    assert.equal(h.classes.size, 0);
    for (const leaf of [h.introLeaf, h.photoLeaf, h.book]) assert.equal(leaf.listenerCount(), 0);
    assert.equal(vm.runInContext("cancelWelcomeTurn", h.context), null);
  }
});
