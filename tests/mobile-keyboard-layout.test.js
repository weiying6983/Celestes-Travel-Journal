const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function makeKeyboardLayout() {
  const source = fs.readFileSync("outputs/app.js", "utf8");
  const start = source.indexOf("let mobileEditorViewport = null;");
  const end = source.indexOf("function clearNoteStampSelection", start);
  const properties = new Map();
  const classes = new Set();
  const guestbook = {
    style: {
      setProperty: (key, value) => properties.set(key, value),
      getPropertyValue: (key) => properties.get(key) || "",
      removeProperty: (key) => properties.delete(key),
    },
    classList: {
      toggle: (key, on) => on ? classes.add(key) : classes.delete(key),
      contains: (key) => classes.has(key),
    },
  };
  const root = { classList: { toggle() {} } };
  let viewportMinHeight = 844;
  const screen = { getBoundingClientRect: () => ({ top: 0 }) };
  const content = { getBoundingClientRect: () => ({ top: 42 }) };
  const context = vm.createContext({
    window: {
      innerWidth: 390, innerHeight: 844, visualViewport: { height: 844, offsetTop: 0 },
      getComputedStyle: () => ({ minHeight: `${viewportMinHeight}px` }),
    },
    document: {
      querySelector: (selector) => selector === "#screen-notes" ? screen
        : selector === "#screen-notes .notes-content" ? content : guestbook,
      documentElement: root, body: root,
    },
    noteMessage: { closest: () => ({ getBoundingClientRect: () => ({ top: 250 }) }) },
    isMobileViewport: () => true,
    mobileStampToolboxOpen: false,
  });
  vm.runInContext(source.slice(start, end), context);
  return { context, properties, classes, setViewportMinHeight: (height) => { viewportMinHeight = height; } };
}

test("keyboard resize and dismissal keep the editor stage locked until the viewport recovers", () => {
  const { context, properties } = makeKeyboardLayout();
  context.rememberMobileEditorViewport();
  context.setMobileNoteKeyboardOpen(true);
  context.window.visualViewport.height = 490;
  context.updateMobileKeyboardInset();
  context.rememberMobileEditorViewport();
  assert.equal(properties.get("--mobile-editor-locked-viewport-height"), "844px");
  assert.equal(properties.get("--mobile-note-visible-height"), "232px");
  context.setMobileNoteKeyboardOpen(false);
  assert.equal(properties.get("--mobile-editor-locked-viewport-height"), "844px");
  context.window.visualViewport.height = 700;
  context.updateMobileKeyboardInset();
  assert.equal(properties.get("--mobile-editor-locked-viewport-height"), "844px");
  context.window.visualViewport.height = 844;
  context.updateMobileKeyboardInset();
  assert.equal(properties.has("--mobile-editor-locked-viewport-height"), false);
  assert.equal(properties.has("--mobile-note-visible-height"), false);
});

test("repeated iOS and Android keyboard cycles retain the original stepper anchor", () => {
  const { context, properties, classes, setViewportMinHeight } = makeKeyboardLayout();
  context.rememberMobileEditorViewport();
  for (const resizeLayout of [false, true, false, true]) {
    context.lockMobileEditorViewport();
    context.setMobileNoteKeyboardOpen(true);
    context.window.visualViewport.height = 490;
    context.window.visualViewport.offsetTop = resizeLayout ? 0 : 30;
    if (resizeLayout) {
      context.window.innerHeight = 490;
      setViewportMinHeight(490);
    }
    context.updateMobileKeyboardInset();
    context.rememberMobileEditorViewport();
    assert.equal(properties.get("--mobile-editor-locked-viewport-height"), "844px");
    assert.equal(properties.get("--mobile-notes-content-top"), "42px");
    assert.equal(classes.has("has-locked-mobile-editor"), true);
    context.setMobileNoteKeyboardOpen(false);
    context.window.visualViewport.height = 700;
    context.updateMobileKeyboardInset();
    assert.equal(classes.has("has-locked-mobile-editor"), true);
    context.window.innerHeight = 844;
    setViewportMinHeight(844);
    context.window.visualViewport.height = 844;
    context.window.visualViewport.offsetTop = 0;
    context.updateMobileKeyboardInset();
    assert.equal(classes.has("has-locked-mobile-editor"), false);
    assert.equal(properties.has("--mobile-notes-content-top"), false);
  }
});
