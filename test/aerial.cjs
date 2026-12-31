// The television helicopter and drones: the model file, their places over the circuit and a lap of flight.
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const at = (f) => path.resolve(__dirname, "..", f), json = (f) => JSON.parse(fs.readFileSync(at("public/geo/" + f)));
global.THREE = require(at("public/vendor/three.min.js"));
for (const f of ["simulation/track", "render/model", "render/aerial"]) require(at("src/" + f + ".js"));
const tr = AP.trackFrom(json("track.json")), { buildings } = json("osm.json"), { posts, cruise, flight, parse } = AP.aerial;
(async () => {
  const packed = fs.readFileSync(at("public/assets/tv-aircraft.bin"));
  assert(packed.length < 400000, "Aircraft file too large for the page");
  const models = parse(await AP.model.inflate(packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.length)));
  for (const [name, faces, rotors, length] of [["helicopter", 3000, 2, 10.4], ["drone", 1000, 6, 1.3]]) {
    const m = models[name];
    assert(m.triangles <= faces && m.rotors.length === rotors && m.index.every((i) => i < m.vertices));
    assert(m.position.every(Number.isFinite) && m.jpeg[0] === 0xff && m.jpeg[1] === 0xd8 && m.jpeg.at(-2) === 0xff);
    let long = [1e9, -1e9], low = 1e9;
    for (let i = 0; i < m.position.length; i += 3) {
      long = [Math.min(long[0], m.position[i + 2]), Math.max(long[1], m.position[i + 2])];
      low = Math.min(low, m.position[i + 1]);
    }
    assert(Math.abs(long[1] - long[0] - length) < 0.2 && Math.abs(low) < 0.05, name + " has the wrong size");
  }
  // One of each: a scene without a GPU still gets the four aircraft.
  const scene = new THREE.Scene(), update = AP.aerial(scene, tr, models), camera = new THREE.PerspectiveCamera();
  const craft = scene.getObjectByName("TV helicopter"), drones = scene.getObjectByName("TV drones");
  assert.equal(drones.count, 3);
  const start = tr.at(0);
  camera.position.set(start.x, start.y + 2.7, start.z);
  update({}, 0, camera.position, camera, 700);
  assert(craft.visible && Math.abs(craft.position.y - tr.at(posts[0]).y - 30) < 1);
  camera.position.x += 5000;
  update({}, 0, camera.position, camera, 700);
  assert(!craft.visible && !drones.visible);
  // No drone waits inside a building, rotors included.
  assert.equal(cruise.length, posts.length);
  const air = flight(tr), place = new THREE.Vector3();
  const inside = (poly, x, z) => poly.reduce((odd, [a, b], i) => {
    const [c, d] = poly.at(i - 1);
    return b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a ? !odd : odd;
  }, false);
  for (const post of posts) for (const o of air.flyers.slice(1)) {
    air.station(o, post - 100, place);
    for (let a = 0; a < 6; a++) {
      const x = place.x + 1.2 * Math.cos(a), z = place.z + 1.2 * Math.sin(a);
      assert(!buildings.some(([, , poly]) => inside(poly, x, z)), "Drone " + o.id + " in a building at " + post);
    }
  }
  // A lap at racing pace: smooth flight, always above the road, and in place for the two long straights.
  const eye = new THREE.Vector3(), before = new THREE.Vector3(), met = new Set(), dt = 1 / 60;
  for (let s = -60; s < 2 * tr.L; s += 35 * dt) {
    const p = tr.at(s), [lead] = air.flyers;
    before.copy(lead.position);
    air.step(dt, s, eye.set(p.x, p.y, p.z));
    if (s > -60) assert(before.distanceTo(lead.position) < 70 * dt, "The helicopter jumps at " + s);
    for (const o of air.flyers) {
      assert([...o.position, o.yaw, o.pitch, o.roll].every(Number.isFinite));
      assert(Math.abs(o.pitch) < 0.5 && Math.abs(o.roll) < 0.5);
      const h = tr.at(posts[air.post(s)]).y;
      assert(o.position.y > Math.min(h, 122) + 12, "Aircraft " + o.id + " too low at " + s);
    }
    if (air.station(lead, s, place).distanceTo(lead.position) < 5) met.add(air.post(s));
  }
  assert(met.has(0) && met.has(3) && met.has(4), "The helicopter arrives too late: " + [...met]);
  console.log("TV aircraft OK", Object.values(models).map((m) => m.name + " " + m.triangles).join(", "), packed.length + " bytes");
})();
