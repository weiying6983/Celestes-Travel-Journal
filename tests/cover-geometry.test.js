const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { coverHandoff } = require("../outputs/closing-renderer");

test("turning leaves and the submitted cover share the same proportional artwork", () => {
  const css = fs.readFileSync("outputs/styles.css", "utf8");
  const script = fs.readFileSync("outputs/submission.js", "utf8");
  assert.match(script, /cover\.append\(cleanClone\(success\.querySelector\("\.closed-cover-art"\)\)\)/);
  assert.match(css, /\.closing-cover-half\s*\{[^}]*inset:\s*0;/);
  assert.match(css, /\.closed-cover-art\s*\{[^}]*inset:\s*-2% -3%;[^}]*width:\s*106%;[^}]*height:\s*104%;/);
});

for (const [name, bounds, size] of [
  ["mobile", { left: 20, top: 170, width: 334, height: 236 }, { width: 183.7, height: 258.7 }],
  ["desktop", { left: 60, top: 120, width: 744, height: 524 }, { width: 340, height: 478.9 }],
]) {
  test(name + " cover bleed follows the leaf through the final scale", () => {
    const angle = -.2 * Math.PI / 180;
    const c = Math.cos(angle), s = Math.sin(angle);
    const target = {
      left: 100 - (size.width * c + size.height * Math.abs(s)) / 2,
      top: 200 - (size.height * c + size.width * Math.abs(s)) / 2,
      width: size.width * c + size.height * Math.abs(s),
      height: size.height * c + size.width * Math.abs(s),
    };
    const { scaleX, scaleY } = coverHandoff(bounds, target, size);
    // Both surfaces use the same artwork box, including its overhang.
    assert(Math.abs(bounds.width / 2 * 1.06 * scaleX - size.width * 1.06) < 1e-8);
    assert(Math.abs(bounds.height * 1.04 * scaleY - size.height * 1.04) < 1e-8);
    assert(Math.abs(bounds.width / 2 * .03 * scaleX - size.width * .03) < 1e-8);
    assert(Math.abs(bounds.height * .02 * scaleY - size.height * .02) < 1e-8);
  });
}
