const assert = require("node:assert/strict");
for (const k of ["track", "field", "engine"]) require("../src/simulation/" + k + ".js");
const tr = AP.trackFrom(require("../public/geo/track.json"));
assert.equal(AP.teams.length, 5);
for (const t of AP.teams) assert.equal(AP.grid.filter((d) => d.team === t).length, 2);
assert.equal(new Set(AP.grid.map((d) => d.number)).size, 10);
assert.equal(new Set(AP.grid.map((d) => d.team.color)).size, 5);
assert.equal(new AP.Session(tr, { mode: 0, weather: 0, assist: 0 }).rivals.length, 0);
const race = (weather) => new AP.Session(tr, { mode: 1, weather, assist: 0 });
assert(Math.abs(AP.gap({ s: tr.L - 2 }, { s: 3 }, tr.L) - 5) < 0.001);
for (const wet of [0, 2]) {
  let s = race(wet),
    passing = false,
    braking = false,
    order = false;
  assert.equal(s.position, 10);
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
    order ||= s.rivals[1].s > s.rivals[0].s;
  }
  assert(s.finished && passing && braking && order);
  assert.equal(s.position, 1 + s.rivals.filter((d) => d.finish).length);
  console.log("Race finished", wet ? "wet" : "dry", s.position, "of 10");
}
// A stopped player must be passed, including when lapped at the timing line.
const stale = race(0);
stale.player.s = 0;
stale.player.lat = 0;
for (let i = 0; i < 420 * 90 && !stale.rivals.every((d) => d.finish); i++) stale.step(1 / 90, {});
console.log("Classified after lapping stationary player", stale.rivals.filter((r) => r.finish).length);
assert(stale.rivals.every((r) => r.finish));
