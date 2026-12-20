const assert = require("node:assert/strict");
for (const k of ["track", "field", "engine"]) require("../src/simulation/" + k + ".js");
const tr = AP.trackFrom(require("../public/geo/track.json"));
assert.equal(AP.teams.length, 6);
for (const t of AP.teams) assert.equal(AP.grid.filter((d) => d.team === t).length, 2);
assert.equal(new Set(AP.grid.map((d) => d.number)).size, 12);
assert.equal(new Set(AP.grid.map((d) => d.team.color)).size, 6);
assert.equal(new AP.Session(tr, { mode: 0, weather: 0, assist: 0 }).rivals.length, 0);
const race = (weather) => new AP.Session(tr, { mode: 1, weather, assist: 0 });
assert(Math.abs(AP.gap({ s: tr.L - 2 }, { s: 3 }, tr.L) - 5) < 0.001);
for (const wet of [0, 2]) {
  let s = race(wet),
    passing = false,
    braking = false,
    order = false;
  assert.equal(s.position, 12);
  for (let i = 0; i < 380 * 90 && !s.finished; i++) {
    s.step(1 / 90, { go: true });
    if (i % 9) continue;
    const cars = [...s.rivals.filter((r) => !r.finish), s.player];
    for (const [j, a] of cars.entries()) {
      assert(Number.isFinite(a.s + a.v + a.lat));
      if (a !== s.player) {
        assert(Math.abs(a.lat) < tr.at(a.s).w - 1);
        passing ||= a.passing;
        braking ||= a.brakes;
      }
      for (const b of cars.slice(j + 1)) {
        assert(Math.abs(AP.gap(a, b, tr.L)) >= 5.2 || Math.abs(a.lat - b.lat) >= 2, "overlap");
      }
    }
    order ||= s.rivals.some((r, i) => i && r.s > s.rivals[i - 1].s);
  }
  assert(s.finished && passing && braking && order);
  assert.equal(s.position, 1 + s.rivals.filter((d) => d.finish).length);
  console.log("Race finished", wet ? "wet" : "dry", s.position, "of 12");
}
// A stopped player must be passed, including when lapped at the timing line.
const stale = race(0);
stale.player.s = 0;
stale.player.lat = 0;
for (let i = 0; i < 420 * 90 && !stale.rivals.every((d) => d.finish); i++) stale.step(1 / 90, {});
console.log("Classified after lapping stationary player", stale.rivals.filter((r) => r.finish).length);
assert(stale.rivals.every((r) => r.finish));


// The qualifying clock ignores penalties. Every driver's best valid lap sets a slot.
const cfg = { mode: 1, assist: 0, weather: 0, qualifying: true, wear: true, car: 7, laps: 6 };
const quali = new AP.Session(tr, cfg);
assert(!quali.wear && quali.qualifying);
for (let i = 0; i <= 600 * 90 && !quali.finished; i++) quali.step(1 / 90, { go: true });
assert.equal(quali.t, 600);
assert(quali.finished && quali.cars.every((r) => Number.isFinite(r.best) && !r.pitVisits));
const order = quali.order().map((r) => r.id);
const longRace = new AP.Session(tr, cfg, order);
assert(longRace.wear && longRace.race);
for (const [i, id] of order.entries()) assert.equal(longRace.order()[i].id, id);
let stopped = 0, released = false;
for (let i = 0; i < 800 * 90 && !longRace.finished; i++) {
  const p = longRace.player;
  if (longRace.lap === 5 && p.pit < 0) longRace.pitRequest = true;
  longRace.step(1 / 90, { go: true });
  if (p.pitTime > 0) {
    stopped++;
    assert.equal(p.pit, AP.pitRules.stop);
    assert.equal(p.lat, AP.pitRules.offset);
    assert.equal(p.v, 0);
  }
  if (p.pit > 0 && p.pit < AP.pitRules.release) assert(p.v <= AP.pitRules.limit);
  if (p.pit > AP.pitRules.release && p.v > 25) released = true;
  if (i % 18 === 0) {
    for (const r of longRace.cars) {
      if (r.pit >= 0 || r.merging) assert(!longRace.solid(r));
      assert(Number.isFinite(longRace.sampleFor(r).x + r.lat + r.s));
    }
  }
}
assert(longRace.finished && stopped >= 269 && released);
assert(longRace.cars.every((r) => r.pitVisits === 1 && longRace.tyreAge(r) < 1.2 && !r.merging));
console.log("Qualifying, 6 laps and 12 tyre changes OK");

// A rival just behind the line wins on corrected time when the player cut a corner.
const penaltyRace = new AP.Session(tr, { mode: 1, laps: 1, assist: 0 });
penaltyRace.penalty = 3;
Object.assign(penaltyRace.player, { s: tr.L - 0.1, v: 40 });
Object.assign(penaltyRace.rivals[0], { s: tr.L - 22, v: 35, reaction: 0 });
penaltyRace.step(1 / 90, { go: true });
assert(penaltyRace.finished && penaltyRace.position === 2);
assert.equal(penaltyRace.time, 3 + 1 / 90);
