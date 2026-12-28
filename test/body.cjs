const assert = require("node:assert/strict");
for (const name of ["track", "field", "vehicle", "engine", "body"]) require("../src/simulation/" + name + ".js");
const tr = AP.trackFrom(require("../public/geo/track.json"));
const { rest, reach } = AP.body;
// Largest distance in metres between a node and its place on an intact car, among the nodes that `where` picks.
const moved = (body, where = () => true) => {
  let most = 0;
  for (let i = 0; i < rest.length; i += 3)
    if (where(rest[i], rest[i + 1], rest[i + 2]))
      most = Math.max(most, Math.hypot(body.pos[i] - rest[i], body.pos[i + 1] - rest[i + 1], body.pos[i + 2] - rest[i + 2]));
  return most;
};
const cell = (x, y, z) => Math.abs(x) < 0.4 && z > -1.2 && z < 0.4;
const nose = (x, y, z) => z < -2.2, tail = (x, y, z) => z > 1.9;
const settle = (session, key) => { for (let i = 0; i < 180; i++) session.step(1 / 90, key); };

// A wall on the right at a closing speed near 18 m/s crumples the right front corner for good. The left side
// and the survival cell keep their shape, and a faster hit leaves more.
const wall = (v) => {
  const session = new AP.Session(tr, { mode: 1, damage: 2, assist: 2, weather: 0 });
  Object.assign(session.player, { s: 2600, v, lat: tr.at(2600).w - 1.3, yaw: 0.4 });
  for (let i = 0; i < 9 && !session.hit; i++) session.step(1 / 90, {});
  assert(session.hit && session.player.body.awake);
  // Isolate this corner from subsequent hits as the car spins across the road.
  for (let i=0;i<180;i++) AP.body.step(session.player.body,1/90);
  return session.player.body;
};
const hit = wall(47), harder = wall(65);
assert(hit.pos.every(Number.isFinite) && !hit.awake && !harder.awake);
assert(moved(hit, (x, y, z) => x > 0.4 && z < -1.5) > 0.05);
assert(moved(hit, (x) => x < -0.4) < 0.02);
assert.equal(moved(hit, cell), 0);
assert(moved(harder) > moved(hit) + 0.05 && moved(harder) <= reach + 1e-9);
// Both cars deform only when damage is enabled.
const intact = new AP.Session(tr, { mode: 1, damage: 0 });
for (const car of intact.cars) {
  intact.contact(car, [0.99, 0.3, -2.3], [-1, 0, 0.2], 40);
  assert.equal(car.body, null);
}
const shunt = new AP.Session(tr, { mode: 1, damage: 2, assist: 2, laps: 3 });
for (const r of shunt.rivals) r.s = 1200;
const [front] = shunt.rivals, rear = shunt.player;
Object.assign(front, { s: 2505.4, v: 20, lat: 0, reaction: 0 });
Object.assign(rear, { s: 2500, v: 45, lat: 0 });
settle(shunt, {});
assert(moved(rear.body, nose) > 0.05 && moved(rear.body, tail) < 0.01);
assert(moved(front.body, tail) > 0.05 && moved(front.body, nose) < 0.01);
console.log("Body shell", rest.length / 3, "nodes · wall", moved(hit).toFixed(2), "m, harder", moved(harder).toFixed(2),
  "m · shunt", moved(rear.body).toFixed(2), "and", moved(front.body).toFixed(2), "m");

// A light contact springs back and a scuff makes no body. A pit service takes the body away again.
const tap = {}, scuff = {};
AP.body.hit(tap, [0, 0.3, -2.65], [0, 0, 1], 3.5, 1.04);
AP.body.hit(scuff, [0, 0.3, -2.65], [0, 0, 1], 1.5, 1.04);
let pressed = 0;
for (let i = 0; i < 180; i++) {
  AP.body.step(tap.body, 1 / 90);
  pressed = Math.max(pressed, moved(tap.body));
}
assert(pressed > 0.01 && moved(tap.body) < 0.001 && !tap.body.awake && !scuff.body);
const service = new AP.Session(tr, { mode: 1, assist: 0, laps: 3 });
for (const r of service.rivals) r.s = 1200;
Object.assign(service.player, { s: tr.entry - 30, v: 20, lat: 0 });
AP.body.hit(service.player, [0, 0.3, -2.65], [0, 0, 1], 40, 1.04);
service.pitRequest = true;
for (let i = 0; i < 9000 && !service.player.served; i++) {
  service.step(1 / 90, { go: true });
  if (service.player.choosing) service.chooseTyre(1);
}
assert(service.player.served && service.player.body === null);
console.log("Light contact springs back from", pressed.toFixed(3), "m · pit stop repairs the body");
