// Smoke, marks, spray and lamp halos read the race and never change it. Colour grading and the asphalt map stay in range.
const assert = require("node:assert/strict");
global.window = global;
global.THREE = require("../public/vendor/three.min.js");
for (const name of ["simulation/track", "simulation/field", "simulation/breakage", "simulation/vehicle", "simulation/engine", "simulation/body",
  "render/look", "render/effects"]) require("../src/" + name + ".js");
const tr = AP.trackFrom(require("../public/geo/track.json"));
const seeded = (seed) => () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
const race = (weather) => {
  Math.random = seeded(27);
  return new AP.Session(tr, { mode: 1, weather, assist: 0, car: 0, number: 27, laps: 3, compound: weather, damage: 0 });
};
const make = () => {
  const scene = new THREE.Scene();
  return { scene, effects: AP.effects(scene, tr, new THREE.Color()) };
};
const drive = (run, effects, seconds) => {
  for (let i = 0; i < seconds * 90; i++) {
    run.step(1 / 90, { go: true });
    if (i % 3 === 0) effects?.update(run);
  }
};
const kinds = (effects, run) => {
  const { born, drift, shape } = effects.air.geometry.attributes, count = { smoke: 0, spray: 0 };
  for (let i = 0; i < born.count; i++) if (run.t - born.getW(i) < drift.getW(i)) count[shape.getW(i) ? "spray" : "smoke"]++;
  return count;
};
// Drawing the effects leaves the race exactly as it was.
{
  const { effects } = make(), watched = race(0), plain = race(0);
  Math.random = seeded(5);
  drive(watched, effects, 6);
  Math.random = seeded(5);
  drive(plain, null, 6);
  assert.deepEqual(watched.cars.map((c) => [c.s, c.lat, c.v]), plain.cars.map((c) => [c.s, c.lat, c.v]));
}
{
  const { effects } = make(), run = race(0);
  drive(run, effects, 1.5);
  // The field leaves smoke and rubber on the grid, close to the road and between the walls.
  assert(kinds(effects, run).smoke > 5 && kinds(effects, run).spray === 0);
  assert(effects.marks > 20 && effects.air.visible);
  const p = effects.rubber.geometry.attributes.position;
  for (let i = 0; i < effects.marks * 4; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const near = tr.nodes.reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a));
    assert(Math.abs(y - near.y) < 0.6 && Math.hypot(near.x - x, near.z - z) < near.w + 1.5);
  }
  // A paused race adds nothing. Leaving it clears the road.
  const before = effects.marks;
  for (let i = 0; i < 50; i++) effects.update(run);
  assert.equal(effects.marks, before);
  drive(run, effects, 60);
  assert(effects.marks <= 2400);
  effects.update(null);
  assert(effects.marks === 0 && !effects.air.visible);
}
// On a wet road the cars lift spray, and rubber hardly marks it.
{
  const { effects } = make(), run = race(2);
  drive(run, effects, 7);
  const { spray, smoke } = kinds(effects, run);
  assert(spray > 60 && smoke < spray / 4, JSON.stringify({ spray, smoke }));
}
{
  const { scene, effects } = make();
  effects.halos([]).visible = true;
  const lamps = [];
  for (const x of [0, 0.2, 5]) AP.look.lantern(lamps, x, 1, 1);
  assert.equal(lamps.length, 2);
  assert.equal(effects.halos(lamps).geometry.instanceCount, 2);
  assert.equal(scene.children.length, 3, "One draw call for each kind");
}
// Windows: about a third light up, always the same ones.
{
  const list = Array.from({ length: 4000 }, (_, i) => AP.look.glow(i * 1.7, (i % 5) * 3.1, i * 0.9)), on = list.filter(Boolean).length;
  assert(on > 1000 && on < 1500 && Math.max(...list) < AP.look.lamp);
  assert.deepEqual(list, Array.from({ length: 4000 }, (_, i) => AP.look.glow(i * 1.7, (i % 5) * 3.1, i * 0.9)));
}
// The rubber follows the racing line, and the map closes at the start line.
{
  const map = AP.look.wearMap(tr), { data, width, height } = map.image, line = AP.racingLine(tr);
  const at = (i, j, c) => data[(j * width + i) * 4 + c];
  let on = 0, off = 0, seam = 0, step = 0;
  for (let i = 0; i < width; i++) {
    const k = Math.floor(((i + 0.5) / width) * tr.n), j = Math.round(((line[k] / tr.nodes[k].w + 1) / 2) * height);
    on += at(i, j, 0);
    off += at(i, line[k] > 0 ? 8 : height - 9, 0);
  }
  assert(on > 3 * off, "No rubber on the racing line");
  for (let j = 0; j < height; j++) seam += Math.abs(at(0, j, 1) - at(width - 1, j, 1)), step += Math.abs(at(900, j, 1) - at(901, j, 1));
  assert(seam < 4 * step + height, "The asphalt has a seam at the start line");
}
assert(THREE.ShaderChunk.tonemapping_pars_fragment.includes("uniform vec3 grading"));
const uniform = new THREE.MeshBasicMaterial();
assert.equal(THREE.UniformsUtils.clone(THREE.ShaderLib.basic.uniforms).grading.value, AP.look.grading, "Every material shares one grading");
AP.look.grade(true, 0);
const dusk = AP.look.grading[2];
AP.look.grade(false, 1);
assert(dusk > 0 && AP.look.grading[2] < 0 && uniform.toneMapped);
console.log("Smoke, marks, spray, asphalt and grading OK");
