const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

test("ink switches mounted stamp images without changing their sources", () => {
  let requests = 0;
  let decodes = 0;
  function image() {
    const classes = new Set();
    return {
      style: {},
      set src(value) { requests++; this.url = value; },
      classList: { toggle: (name, active) => active ? classes.add(name) : classes.delete(name) },
      active: () => classes.has("is-ink-active"),
      setAttribute() {},
      cloneNode: () => image(),
      decode: () => { decodes++; return Promise.resolve(); },
    };
  }
  const stamps = ["christchurch", "queenstown", "methven", "mt-hutt"].map((name) => {
    const images = [image()];
    return {
      dataset: { stampName: name }, images,
      querySelector: () => images[0],
      append: (item) => images.push(item),
    };
  });
  const context = vm.createContext({
    document: { querySelectorAll: () => stamps },
    inkStampVariants: new Map([
      ["#171615", "black"], ["#a44b4b", "dark-red"],
      ["#365a77", "dark-blue"], ["#38614f", "dark-green"],
    ]),
  });
  const source = fs.readFileSync("outputs/app.js", "utf8");
  vm.runInContext(source.slice(source.indexOf("function stampTintFilter"), source.indexOf("function pagePoint")), context);
  context.prepareStampPickerImages();
  assert.equal(requests, 16);
  assert.equal(decodes, 16);
  for (const [color, variant] of context.inkStampVariants) {
    context.updateNoteInk({ style: { getPropertyValue: () => color } });
    for (const stamp of stamps) {
      const active = stamp.images.filter((item) => item.active());
      assert.equal(active.length, 1);
      assert.equal(active[0].url, `assets/stamps/${stamp.dataset.stampName}-${variant}.png`);
    }
  }
  assert.equal(requests, 16);
});
