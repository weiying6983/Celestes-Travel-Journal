const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const geometry = require("../outputs/photo-geometry");

const angle = -0.2 * Math.PI / 180;
function screenPoint(x, y) {
  return { clientX: 20 + x * Math.cos(angle) - y * Math.sin(angle),
    clientY: 120 + x * Math.sin(angle) + y * Math.cos(angle) };
}
function near(a, b, tolerance = 0.001) { assert.ok(Math.abs(a - b) < tolerance, `${a} != ${b}`); }

function makeEditor() {
  class Element {
    constructor() {
      this.style = { setProperty(key, value) { this[key] = value; } };
      this.dataset = {};
      this.children = [];
      this.listeners = {};
      const classes = new Set();
      this.classList = {
        add: (name) => classes.add(name), remove: (name) => classes.delete(name),
        toggle: (name, active) => active ? classes.add(name) : classes.delete(name),
        contains: (name) => classes.has(name),
      };
      this.parentElement = { classList: this.classList };
    }
    setAttribute() {}
    append(...children) { this.children.push(...children); }
    addEventListener(name, handler) { this.listeners[name] = handler; }
    setPointerCapture(id) { this.capture = id; }
    closest(selector) { return this.className?.split(" ").includes(selector.slice(1)) ? this : null; }
    get offsetWidth() { return parseFloat(this.style.width) / 100 * 350; }
    get offsetHeight() { return (this.offsetWidth - 10) / Number(this.style["--photo-image-aspect"]) + 15; }
  }
  const layer = new Element();
  layer.clientWidth = 350;
  layer.clientHeight = 493;
  layer.querySelector = (selector) => {
    const positions = { origin: [0, 0], right: [700, 0], bottom: [0, 986] };
    const p = positions[selector.split("-").at(-1)];
    const screen = screenPoint(...p);
    return { getBoundingClientRect: () => ({ left: screen.clientX, top: screen.clientY }) };
  };
  const elements = { "photo-canvas": new Element(), "photo-layer": layer,
    "photo-upload": new Element(), "photo-add-button": new Element(),
    "photo-status": new Element(), "review-photo-canvas": new Element() };
  const context = vm.createContext({
    PhotoGeometry: geometry, isMobileViewport: () => true,
    document: { getElementById: (id) => elements[id], createElement: () => new Element() },
  });
  const source = fs.readFileSync("outputs/app.js", "utf8");
  vm.runInContext(source.slice(source.indexOf("const photoCanvas ="), source.indexOf("function removePhoto(")) +
    "\nglobalThis.testPhotos = photos; globalThis.testElements = photoElements;", context);
  function send(element, type, point, target = element, pointerId = 1) {
    element.listeners[type]({ ...point, target, pointerId, pointerType: "touch", preventDefault() {} });
  }
  return { context, layer, send };
}

test("mobile photos stay attached through selection, drag, resize and rotation", () => {
  const { context, send } = makeEditor();
  for (const aspect of [0.65, 1, 2.4]) context.createPhoto({ name: "photo.jpg" }, "data:image", aspect);
  const [first, second, third] = context.testPhotos;
  const element = context.testElements.get(first.id);
  const original = { x: first.x, y: first.y, width: first.width, rotation: first.rotation };
  const x = first.x * 7, y = first.y * 9.86;
  send(element, "pointerdown", screenPoint(x, y));
  send(element, "pointermove", screenPoint(x, y));
  for (const key of Object.keys(original)) near(first[key], original[key]);
  send(element, "pointermove", screenPoint(x + 35, y + 49.3));
  near(first.x, original.x + 5);
  near(first.y, original.y + 5);
  send(element, "pointermove", screenPoint(-500, -500));
  assert.ok(first.x > 0 && first.y > 0);
  send(element, "pointerup", screenPoint(-500, -500));
  near(parseFloat(first.reviewElement.style.left), first.x);

  // Recenter for corner interactions, then exercise the actual handlers.
  first.x = 50; first.y = 50;
  context.selectPhoto(first.id);
  const w = element.offsetWidth * 2, h = element.offsetHeight * 2;
  const resize = { closest: (s) => s === ".photo-resize-handle" ? {} : null };
  const a = first.rotation * Math.PI / 180;
  const dx = .1 * (w * Math.cos(a) - h * Math.sin(a)) / 2;
  const dy = .1 * (w * Math.sin(a) + h * Math.cos(a)) / 2;
  const startWidth = first.width;
  send(element, "pointerdown", screenPoint(350 + w / 2, 493 + h / 2), resize);
  send(element, "pointermove", screenPoint(350 + w / 2 + dx, 493 + h / 2 + dy));
  near(first.width, startWidth * 1.1);
  send(element, "pointerup", screenPoint(350, 493));
  const rotate = { closest: (s) => s === ".photo-rotate-handle" ? {} : null };
  const startRotation = first.rotation;
  send(element, "pointerdown", screenPoint(450, 493), rotate);
  send(element, "pointermove", screenPoint(350, 593));
  near(first.rotation, startRotation + 90);
  send(element, "pointerup", screenPoint(350, 593));
  for (let i = 0; i < 15; i++) { context.selectPhoto(second.id); context.selectPhoto(third.id); }
  context.selectPhoto(first.id);
  assert.ok(first.order > second.order && first.order > third.order);
  assert.equal(element.style["--photo-order"], String(first.order));
  assert.equal(element.style["--photo-image-aspect"], "0.65");
});

test("mobile frame geometry wraps portrait, square and landscape images", () => {
  for (const aspect of [.45, .75, 1, 1.6, 2.8]) {
    const frame = geometry.frameSize(160, aspect, 8, 2, 18);
    near(frame.imageWidth / frame.imageHeight, aspect);
    near(frame.height - frame.imageHeight - frame.imageTop, 20);
    near(frame.imageTop, 10);
  }
});

test("the closing page paints the same asymmetric mobile frame around the image", () => {
  const { drawPhotos } = require("../outputs/closing-renderer");
  for (const aspect of [.45, 1, 2.8]) {
    const image = { naturalWidth: aspect * 100, naturalHeight: 100 };
    const frame = geometry.frameSize(160, aspect, 8, 2, 18);
    let fill, drawn;
    const ctx = {
      save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, translate() {}, rotate() {},
      fillRect(...args) { fill = args; }, strokeRect() {},
      drawImage(_image, ...args) { drawn = args; },
    };
    drawPhotos(ctx, 400, 560, [{ x: 50, y: 50, width: 40, rotation: 30, order: 1,
      aspect, reviewElement: { querySelector: () => image } }], true);
    near(fill[3], frame.height);
    near(drawn[0], -frame.width / 2 + frame.imageLeft);
    near(drawn[1], -frame.height / 2 + frame.imageTop);
    near(drawn[2], frame.imageWidth);
    near(drawn[3], frame.imageHeight);
  }
});

test("each mobile photo can be manipulated independently with one active touch", () => {
  const { context, send } = makeEditor();
  for (const aspect of [.45, 1, 2.8]) context.createPhoto({ name: "photo.jpg" }, "data:image", aspect);
  for (const photo of context.testPhotos) {
    const element = context.testElements.get(photo.id);
    const x = photo.x * 7, y = photo.y * 9.86;
    const before = photo.x;
    send(element, "pointerdown", screenPoint(x, y), element, 7);
    send(element, "pointermove", screenPoint(x + 30, y), element, 8);
    near(photo.x, before);
    send(element, "pointermove", screenPoint(x + 7, y), element, 7);
    near(photo.x, before + 1);
    send(element, "pointercancel", screenPoint(x + 7, y), element, 7);
    const centerX = photo.x * 7, centerY = photo.y * 9.86;
    const resize = { closest: (s) => s === ".photo-resize-handle" ? {} : null };
    const initialWidth = photo.width;
    const w = element.offsetWidth * 2, h = element.offsetHeight * 2;
    const a = photo.rotation * Math.PI / 180;
    const dx = -.1 * (w * Math.cos(a) - h * Math.sin(a)) / 2;
    const dy = -.1 * (w * Math.sin(a) + h * Math.cos(a)) / 2;
    send(element, "pointerdown", screenPoint(centerX, centerY), resize, 7);
    send(element, "pointermove", screenPoint(centerX + dx, centerY + dy), element, 7);
    near(photo.width, initialWidth * .9);
    send(element, "pointerup", screenPoint(centerX, centerY), element, 7);
    const rotate = { closest: (s) => s === ".photo-rotate-handle" ? {} : null };
    const initialRotation = photo.rotation;
    send(element, "pointerdown", screenPoint(centerX + 50, centerY), rotate, 7);
    send(element, "pointermove", screenPoint(centerX, centerY + 50), element, 7);
    near(photo.rotation, initialRotation + 90);
    send(element, "pointerup", screenPoint(centerX, centerY), element, 7);
    assert.equal(photo.reviewElement.style.transform, element.style.transform);
    assert.equal(photo.reviewElement.style.width, element.style.width);
  }
});
