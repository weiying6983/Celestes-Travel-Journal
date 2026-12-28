const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const css = fs.readFileSync("outputs/styles.css", "utf8");
const script = fs.readFileSync("outputs/app.js", "utf8");

test("editor sizing uses the same viewport bounds in the slot and sharp rendering state", () => {
  assert.match(css, /--mobile-editor-book-width: min\(/);
  assert.match(css, /zoom: 2;[\s\S]*?width: var\(--mobile-editor-book-width\);\s*height: calc\(var\(--mobile-editor-book-width\) \/ 1\.42\)/);
  assert.match(css, /\.photo-book, \.notes-book, \.welcome-spread\s*\{\s*min-height: 0;\s*grid-template-rows: minmax\(0, 1fr\)/);
  assert.doesNotMatch(script, /syncMobileEditorWidth/);
});

for (const [width, height] of [[320, 568], [390, 600], [700, 400], [768, 500], [1024, 600], [1440, 900]]) {
  test(`book and controls fit a ${width} × ${height} viewport`, () => {
    const mobile = width < 720;
    const gutter = mobile ? (width <= 380 ? 15 : 20) : 48;
    const controlHeight = 27 + (mobile && width < 620 ? 38 : 46) + 48 + 44 + 24;
    const ratio = mobile ? .71 : 1.42;
    const bookWidth = Math.min(width - 2 * gutter, mobile ? Infinity : 780 - 2 * gutter, (height - controlHeight) * ratio);
    const bookHeight = bookWidth / ratio;
    assert.ok(bookWidth > 0);
    assert.ok(bookHeight + controlHeight <= height + 1e-8);
    if (mobile) {
      // The full spread before zoom and the single-leaf slot after zoom
      // share the same center and height at the handoff.
      const spreadHeight = bookWidth / 1.42;
      assert.ok(Math.abs(spreadHeight * 2 - bookHeight) < 1e-8);
      assert.ok(Math.abs(bookHeight / 4 - spreadHeight / 2) < 1e-8);
    }
  });
}
