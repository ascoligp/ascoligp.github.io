// Loose pieces of a broken car: they leave with the energy of the hit and settle between the barriers.
const assert = require("node:assert/strict");
global.THREE = require("../public/vendor/three.min.js");
for (const name of ["simulation/track", "simulation/field", "simulation/vehicle", "simulation/engine", "render/debris"]) require("../src/" + name + ".js");
const tr = AP.trackFrom(require("../public/geo/track.json")), V = THREE.Vector3;
// The same scatter on every run.
let seed = 7;
Math.random = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
// The car runs straight at 40 m/s and stays the same: only the hit changes.
const scatter = (speed, normal) => {
  const run = { t: 0 }, scene = new THREE.Scene(), debris = AP.debris(scene, tr), q = tr.at(2600);
  const car = { s: 2600, lat: 0, yaw: 0, v: 40, vy: 0, pit: -1, team: { color: "#e32232" } }, mesh = new THREE.Object3D();
  mesh.position.set(q.x, q.y, q.z);
  mesh.rotation.y = Math.atan2(-q.dx, -q.dz);
  debris.update(run);
  for (let i = 0; i < 20; i++) debris.drop({ group: new THREE.Group(), centre: new V(i % 2 ? 0.5 : -0.5, 0.15, -2.4),
    half: i % 5 ? [0.45, 0.1, 0.2] : [0.18, 0.36, 0.36], wheel: i % 5 === 0, shards: 10 }, car, mesh, { speed, normal });
  assert.equal(debris.pieces.length, 8);
  assert.equal(debris.shards.length, 24);
  const base = new V(q.dx, 0, q.dz).multiplyScalar(40), all = [...debris.pieces, ...debris.shards];
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  const loose = mean(all.map((o) => o.vel.distanceTo(base)));
  let top = 0, rolling = 0;
  for (let i = 1; i <= 1800; i++) {
    run.t = i / 60;
    debris.update(run);
    for (const o of all) {
      assert(Number.isFinite(o.pos.lengthSq() + o.vel.lengthSq()));
      top = Math.max(top, o.pos.y - tr.at(o.s).y);
    }
    if (i === 90) for (const o of debris.shards) {
      const q = tr.at(o.s);
      assert(Math.abs((o.pos.z-q.z)*q.dx-(o.pos.x-q.x)*q.dz) <= q.w+1);
    }
    if (i === 90) rolling = mean(debris.shards.map((o) => o.vel.length()));
  }
  assert.equal(debris.shards.length, 0);
  // Large parts come to rest. Chips disappear while still sliding.
  for (const o of debris.pieces) {
    const p = tr.at(o.s), lat = (o.pos.z - p.z) * p.dx - (o.pos.x - p.x) * p.dz;
    assert(o.asleep && Math.abs(lat) < p.w + 1 && Math.abs(o.pos.y - p.y) < 0.8, "piece at rest " + lat + " " + (o.pos.y - p.y));
  }
  // A loose wheel rolls on, but not half a kilometre away.
  assert(all.every((o) => Math.abs(o.s - 2600) < 400), "a piece went too far");
  return { loose, top, rolling };
};
for (const normal of [[-0.92, 0, 0.39], [0, 0, 1], [-1, 0, 0]]) {
  const soft = scatter(8, normal), hard = scatter(25, normal);
  assert(hard.loose > 1.6 * soft.loose && hard.loose > 9 && hard.top > soft.top && hard.top < 8);
  // Shards still slide 1.5 s after the hit: friction takes a steady rate, not a share at every tick.
  assert(hard.rolling > 5);
  console.log("Hit", normal.join(), "· pieces leave at", soft.loose.toFixed(1), "and", hard.loose.toFixed(1),
    "m/s from the car · up to", hard.top.toFixed(1), "m · shards at 1.5 s", hard.rolling.toFixed(1), "m/s");
}
