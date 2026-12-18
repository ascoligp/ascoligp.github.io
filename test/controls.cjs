const assert = require("node:assert/strict");
const path = require("path"),
  fs = require("fs");
global.window = global;
global.innerWidth = 1420;
global.innerHeight = 820;
global.devicePixelRatio = 1;
const file = (src) =>
  require(path.resolve(__dirname, "..", src.startsWith("src/") ? src : "public/" + src));
global.THREE = file("vendor/three.min.js");
let ctx = new Proxy(
  { createLinearGradient: () => ({ addColorStop() {} }) },
  { get: (t, p) => t[p] || (() => {}) },
);
global.Image = class {
  decode() {
    throw Error('The Canvas fallback should not load the terrain texture');
  }
};
global.fetch = async (f) => ({ ok: true, json: async () => file(f) });
const html = fs.readFileSync("public/index.html", "utf-8");
const els = {},
  events = {};
function el() {
  return {
    hidden: false,
    width: 300,
    height: 180,
    style: {},
    firstElementChild: { style: {} },
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener() {},
    showModal() {
      this.open = true;
    },
    close() {
      this.open = false;
    },
    getContext: (k) => (k === "2d" ? ctx : null),
    setAttribute() {},
    querySelector: () => el(),
  };
}
for (let [, id] of html.matchAll(/id="([^"]+)"/g)) els[id] = el();
global.addEventListener = (e, f) => (events[e] = f);
global.matchMedia = () => ({ matches: false });
global.document = {
  documentElement: {},
  createElement: () => el(),
  activeElement: { tagName: "BODY" },
  getElementById(id) {
    assert(els[id], id);
    return els[id];
  },
  querySelectorAll: () => [],
  querySelector: () => el(),
  fonts: { ready: Promise.resolve() },
  addEventListener: global.addEventListener,
};
let f = null;
global.requestAnimationFrame = (fn) => {
  f = fn;
  return 1;
};
global.cancelAnimationFrame = () => {
  f = null;
};
els.language = { focus() {} };
for (const [, name] of html.matchAll(/<script src="(src\/[^"]+)"/g)) file(name);
const act = (act, kv = {}) => events.click({ target: { closest: () => ({ dataset: { act, ...kv } }) } });
let m = performance.now();
async function ready() {
  for (let i = 0; !f && i < 200; i++) await new Promise((r) => setTimeout(r, 10));
  assert(f, "animation did not start");
}
const frames = (n) => {
  for (let i = 0; i < n; i++) {
    m += 100;
    const next = f;
    f = null;
    if (!next) break;
    next(m);
  }
};
const press = (code) => events.keydown({ code, preventDefault() {} });
(async () => {
  assert.equal(document.documentElement.lang, "it");
  await act("language");
  assert.equal(document.documentElement.lang, "en");
  assert(els.setters.innerHTML.includes("Time trial"));
  await act("guide");
  assert(els.inside.innerHTML.includes("Controls"));
  await act("info");
  assert(els.inside.innerHTML.includes("City geometry"));
  await act("dismiss");
  await act("language");
  assert(els.setters.innerHTML.includes("Prova a tempo"));
  await act("guide");
  assert(els.modal.open);
  await act("dismiss");
  await act("tour");
})().then(async () => {
  await ready();
  frames(3);
  await act("fly");
  frames(6);
  assert(els.trackPos.value > 0);
  await act("menu");
  await act("weather");
  await act("choice", { keyname: "weather", val: 2 });
  await act("start");
  await ready();
  frames(48);
  press("KeyW");
  frames(70);
  console.log("After gas", els.kmh.textContent, els.street.textContent, els.timer.textContent);
  assert(els.kmh.textContent > 0);
  press("KeyC");
  frames(2);
  press("Escape");
  assert(els.modal.open);
  await act("resume");
  press("KeyW");
  frames(2300);
  assert(els.inside.innerHTML.includes("Giro completato"));
  await act("menu");
  await act("language");
  await act("mode");
  assert(els.inside.innerHTML.includes("Vettore"));
  await act("choice", { keyname: "mode", val: 1 });
  await act("start");
  await ready();
  frames(2);
  assert(els.lap.textContent.includes("10/10"));
  press("KeyB");
  frames(1);
  assert(els.hint.textContent.includes("requested"));
  press("KeyW");
  frames(4500);
  assert(els.inside.innerHTML.includes("Finish"));
  assert.equal(els.inside.innerHTML.match(/<li /g).length, 10);
  console.log("Controls, tour, time trial and 10-car race OK");
});
