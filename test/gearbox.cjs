const assert = require("node:assert/strict");
for (const name of ["track", "field", "vehicle", "engine"]) require("../src/simulation/" + name + ".js");
// Isolate on-track dynamics from the initial out lap.
function onRoad(cfg) {
  const run = new AP.Session(tr,cfg);
  Object.assign(run.player,{pit:-1,lat:0,s:0,outLap:0});
  return run;
}
const tr = AP.trackFrom(require("../public/geo/track.json"));
const top = (gear) => AP.gearTops[gear - 1] / 3.6;

// The limiter: first gear with the throttle held stays under the top of first gear. Shifted at the
// limiter, the sequential car keeps up with the automatic one for the 6 s to the first braking point.
const launch = (gearbox, shift) => {
  const session = onRoad({ mode: 0, assist: 0, weather: 0, gearbox });
  let fastest = 0;
  for (let i = 0; i < 540; i++) {
    if (shift && session.player.v >= top(session.player.gear)) session.shift(1);
    session.step(1 / 90, { go: true });
    fastest = Math.max(fastest, session.player.v);
  }
  return { v: session.player.v, fastest };
};
const automatic = launch(0).v;
assert(launch(1, false).fastest <= top(1) + 0.15);
assert(launch(1, true).v > 0.999 * automatic);

// Over-rev protection: a downshift at speed is refused and keeps the gear.
const box = onRoad({ mode: 0, assist: 2, weather: 0, gearbox: 1 });
Object.assign(box.player, { s: 2510, v: 200 / 3.6, gear: 5 });
assert.equal(box.shift(-1), false);
assert.equal(box.player.gear, 5);
box.player.v = 150 / 3.6;
assert.equal(box.shift(-1), true);
assert.equal(box.player.gear, 4);

// Engine braking: coasting from 200 km/h, a low gear slows the car more than a high gear, and both
// more than the rolling resistance and drag alone (the coasting of the car without engine braking).
const coast = (gear) => {
  const session = onRoad({ mode: 0, assist: 2, weather: 0, gearbox: 1 });
  Object.assign(session.player, { s: 2510, v: 200 / 3.6, gear });
  const q = session.sample, v = session.player.v;
  session.step(1 / 90, {});
  return { lost: (v - session.player.v) * 90, base: 1.6 + 0.0008 * v ** 2 + 9 * q.grade };
};
const [low, high] = [coast(5), coast(8)];
assert(low.lost > high.lost + 0.5);
assert(high.lost > high.base + 0.4);
console.log("Gears, limiter, over-rev protection and engine braking OK");
