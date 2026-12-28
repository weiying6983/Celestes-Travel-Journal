const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const { server } = require("../server");

test("the heading font is bundled with its license and no external font dependency", () => {
  const css = fs.readFileSync("outputs/styles.css", "utf8");
  const html = fs.readFileSync("outputs/index.html", "utf8");
  const license = fs.readFileSync("outputs/assets/fonts/Preahvihear-OFL.txt", "utf8");
  assert.match(license, /SIL Open Font License/);
  assert.doesNotMatch(html, /fonts\.(googleapis|gstatic)\.com/);
  for (const [, path] of css.matchAll(/url\("([^"]+\.woff2)"\)/g)) {
    const bytes = fs.readFileSync(`outputs/${path}`);
    assert.equal(bytes.toString("ascii", 0, 4), "wOF2");
  }
  assert.match(css, /--note-font-family: "Journal Bradley Hand", "Bradley Hand"/);
  assert.match(css, /--ui-font-family: "Journal Avenir Next", "Avenir Next"/);
  assert.doesNotMatch(css, /--display-font-family:\s*var\(--display-font-family\)/);
});

test("the production server serves the bundled fonts with the correct MIME type", async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    for (const name of ["preahvihear-latin-400.woff2", "preahvihear-khmer-400.woff2"]) {
      const response = await new Promise((resolve, reject) => {
        http.get(`http://127.0.0.1:${server.address().port}/assets/fonts/${name}`, resolve).on("error", reject);
      });
      assert.equal(response.statusCode, 200);
      assert.equal(response.headers["content-type"], "font/woff2");
      response.resume();
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
