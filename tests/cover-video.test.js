const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function setup(playback) {
  let frame;
  const classes = new Set();
  const coverImage = { classList: {
    add: (...names) => names.forEach((name) => classes.add(name)),
    remove: (...names) => names.forEach((name) => classes.delete(name)),
  } };
  const coverVideo = {
    paused: false, readyState: 2, play: () => playback,
    requestVideoFrameCallback: (callback) => { frame = callback; },
  };
  const source = fs.readFileSync("outputs/submission.js", "utf8");
  const start = source.indexOf("  function playClosedCover()");
  const end = source.indexOf('  coverVideo.addEventListener("error"', start);
  const context = vm.createContext({ coverImage, coverVideo, Promise, window: {} });
  vm.runInContext(source.slice(start, end), context);
  return { context, coverVideo, frame: () => frame?.(), playing: () => classes.has("is-playing") };
}

test("the still stays visible until a playing video frame is available", async () => {
  const state = setup(Promise.resolve());
  state.context.playClosedCover();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(state.playing(), false);
  state.frame();
  assert.equal(state.playing(), true);
});

test("blocked playback keeps the poster visible", async () => {
  const state = setup(Promise.reject(new Error("Autoplay blocked")));
  state.context.playClosedCover();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(state.playing(), false);
});

test("the submitted cover has local video and poster assets with inline muted looping playback", () => {
  const html = fs.readFileSync("outputs/index.html", "utf8");
  assert.match(html, /<video[^>]*src="assets\/cover-video\.mp4"[^>]*preload="auto"[^>]*muted[^>]*playsinline[^>]*loop/);
  assert.ok(fs.statSync("outputs/assets/cover-video.mp4").size > 1000);
  assert.equal(fs.readFileSync("outputs/assets/cover-poster.jpg")[0], 0xff);
  assert.ok(html.includes('src="assets/cover-poster.jpg"'));
});
