const assert = require("node:assert/strict");
const path = require("path");
const file = (src) => require(path.resolve(__dirname, "..", src));
global.window = global;
global.THREE = file("public/vendor/three.min.js");
for (const m of ["track", "field", "breakage", "vehicle", "engine", "body"]) file("src/simulation/" + m + ".js");
file("src/ui/bench.js");
const tr = AP.trackFrom(file("public/geo/track.json"));
const { bench } = AP;

// The same grid every time, without leaving a predictable Math.random behind.
const random = Math.random, field = () => bench.session(tr).cars.map((p) => [p.id, p.number, p.s]);
assert.deepEqual(field(), field());
assert.equal(Math.random, random);

const steady = bench.pace([...Array(198).fill(10), 100, 100]);
assert(Math.abs(steady.fps - 1000 / 10.9) < 1e-9 && steady.low === 10 && steady.p95 === 10 && steady.hitches === 2);
assert(steady.start > steady.end);

// A pretend GPU with a known cost per option, on a 60 Hz display.
const price = { now: 8, bare: 6, even: 7.2, clean: 7, road: 7.5, flat: 7.8, half: 5, native: 20, rain: 10, dry: 9 };
function host(ratio, stopAt = Infinity) {
  let clock = 0, current = {}, frames = 0, pending = 0;
  const seen = [];
  const world = {
    tune(v = {}) { current = v; return v.native ? ratio : v.half ? 0.5 : 1; },
    render(view, cfg) { seen.push(view.run.player.s); pending = price[current.id || "now"]; clock += 1; assert.equal(cfg.weather, current.weather || 0); assert.equal(view.run.wet, !!current.weather); },
    follow() {},
    renderer: {
      domElement: { width: 640, height: 360 }, info: { render: { calls: 190, triangles: 500000 } },
      getContext: () => ({ readPixels() { clock += pending - 1; pending = 0; } }),
    },
  };
  return { tr, world, seen, get left() { return current; }, now: () => clock, hud() {}, progress(v) { assert(v >= 0 && v <= 1 + 1e-9); },
    active: () => frames < stopAt, async frame() { frames++; pending = 0; return clock = (Math.floor(clock * 0.06 + 1e-6) + 1) / 0.06; } };
}
(async () => {
  const device = host(2), result = await bench.measure(device);
  assert(Math.abs(result.hertz - 60) < 0.1 && Math.abs(result.lap.fps - 60) < 0.1);
  assert.deepEqual(result.variants.map((v) => v.id), Object.keys(price));
  for (const v of result.variants) assert(Math.abs(v.ms - price[v.id]) < 1e-6 && v.spread < 1e-6 && Math.abs(v.submit - 1) < 1e-6, v.id);
  assert.deepEqual(device.left, {}, "The game keeps a benchmark option");
  assert(Math.max(...device.seen) > 600, "The car does not drive itself");
  assert.deepEqual((await bench.measure(host(1))).variants.map((v) => v.id), Object.keys(price).filter((id) => id !== "native"));
  // Leaving at any stage gives no result and restores the graphics.
  for (const stop of [20, 500, 1890]) {
    const left = host(2, stop);
    assert.equal(await bench.measure(left), null);
    assert.deepEqual(left.left, {});
  }
  const text = bench.report(result, { gpu: "Test GPU", screen: "640×360 @1", browser: "Test" }, (it) => it);
  assert(text.includes("Test GPU") && text.includes("Grafica attuale: 8.00 ms ±0.00") && text.includes("60 Hz") && text.split("\n").length === 16);
  console.log("Benchmark lap, options and summary OK");
})().catch((e) => { console.error(e); process.exit(1); });
