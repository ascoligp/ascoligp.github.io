const assert = require("node:assert/strict");
for (const name of ["track", "field", "engine"]) require("../src/simulation/" + name + ".js");
const tr = AP.trackFrom(require("../public/geo/track.json"));
assert(tr.L > 3486 && tr.L < 3487);
assert(tr.at(1147).w > 4.05);
assert(tr.at(3261).k < -0.02 && tr.at(3271).k > 0.02);
for (const side of [-1, 1]) {
  assert(!AP.hasBarrier(1147, side) && !AP.hasBarrier(3250, side));
  assert(AP.hasBarrier(1130, side) && AP.hasBarrier(1160, side));
}
assert(tr.street(0) === "Corso Vittorio Emanuele");
assert(tr.street(325) === "Via Porta Tufilla");
assert.deepEqual([2320, 2500, 2980, 3025, 3100, 3400].map(tr.street), [
  "Piazza Cecco d'Ascoli",
  "Via Dino Angelini",
  "Piazza Roma",
  "Via Venti Settembre",
  "Piazza Arringo",
  "Corso Vittorio Emanuele",
]);
for (const [main, pit] of [
  [tr.entry, 0],
  [tr.exit, tr.pit.L],
]) {
  const a = tr.at(main),
    b = tr.pit.at(pit);
  assert(Math.hypot(a.x - b.x, a.z - b.z, a.y - b.y) < 0.2);
}
const osm = require("../public/geo/osm.json");
assert.deepEqual(
  osm.surfaces.map((a) => a[0]),
  ["piazza", "via", "vicolo", "bordo"],
);
for (const [, pts, index] of osm.surfaces) {
  assert(index.length > 0 && index.length % 3 === 0);
  assert(index.every((i) => Number.isInteger(i) && i >= 0 && i < pts.length));
  assert(pts.every((p) => p.every(Number.isFinite)));
}
for (const p of tr.nodes) {
  assert(Number.isFinite(p.k + p.grade + p.y + p.x + p.z));
  assert(Math.abs(p.grade) < 0.18);
}
for (const weather of [0, 1, 2])
  for (const mode of [0, 1]) {
    const run = new AP.Session(tr, { mode, weather, assist: 0 });
    run.pitRequest = !!mode;
    let n = 0,
      stopped = 0;
    while (!run.finished && n++ < 100000) {
      run.step(1 / 90, { go: true });
      if (run.pitTime > 0 && run.player.v === 0) stopped++;
      assert(Number.isFinite(run.sample.x + run.sample.z + run.time + run.player.v));
    }
    assert(run.finished);
    assert.equal(run.lapTimes.length, mode ? 3 : 1);
    assert.equal(run.pitVisits, mode ? 1 : 0);
    if (mode) assert(stopped >= 260);
    console.log(
      "Simulation",
      mode,
      weather,
      run.lapTimes.map((v) => v.toFixed(2)),
      run.pitVisits,
      "pit stop(s)",
    );
  }
for (const assist of [0, 1, 2]) {
  let s = new AP.Session(tr, { mode: 0, weather: 0, assist });
  for (let i = 0; i < 180; i++) s.step(1 / 90, { go: true, right: i > 126 });
  assert(s.player.lat > 0);
  let v = s.player.v;
  for (let i = 0; i < 55; i++) s.step(1 / 90, { stop: true });
  assert(s.player.v < v);
  s.resetRoad();
  assert(s.penalty === 2 && s.player.v === 0);
}
// Test every kerb-side wall segment against the main line and the pit lane.
// Include intermediate points so a long edge cannot cross between two clear corners.
const cells = new Map();
for (const p of tr.nodes.concat(tr.pit.nodes)) {
  const key = Math.floor(p.x / 15) * 1024 + Math.floor(p.z / 15);
  if (!cells.has(key)) cells.set(key, []);
  cells.get(key).push(p);
}
function clearance([x, z], margin) {
  const key = Math.floor(x / 15) * 1024 + Math.floor(z / 15);
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      const pts = cells.get(key + i * 1024 + j);
      if (pts)
        for (const p of pts)
          assert((x - p.x) ** 2 + (z - p.z) ** 2 > (p.w + margin) ** 2, "Ingombro a " + p.s + " m");
    }
}
function checkLine(pts, margin = 1) {
  for (let i = 1; i < pts.length; i++) {
    const [x, z] = pts[i - 1],
      [u, v] = pts[i],
      n = Math.ceil(Math.hypot(u - x, v - z) * 2);
    for (let j = 0; j <= n; j++) clearance([x + ((u - x) * j) / (n || 1), z + ((v - z) * j) / (n || 1)], margin);
  }
}
const churches = new Set(["Battistero di San Giovanni", "Cattedrale di Sant'Emidio"]);
for (const [, , pts, name] of osm.buildings) checkLine([...pts, pts[0]], churches.has(name) ? 0.25 : 1);
assert(osm.buildings.some(([, , pts, name]) => name === "Torre campanaria" && pts[0][1] < -335));
for (const [, pts] of osm.walls) checkLine(pts);
console.log(
  "Verified clearances",
  osm.buildings.length,
  "building footprints and",
  osm.walls.length,
  "walls",
);
