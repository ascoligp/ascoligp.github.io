const assert = require("node:assert/strict");
for (const name of ["track", "field", "vehicle", "engine", "body"]) require("../src/simulation/" + name + ".js");
const tr = AP.trackFrom(require("../public/geo/track.json"));
const { bit, arms, shafts, parts, effects, margin, names } = AP.breakage, dt = 1 / 90;
const has = (mask, ...list) => list.every((name) => mask & bit[name]);
const list = (mask) => names.filter((name) => mask & bit[name]).join(" ") || "nothing";

// Which parts a contact breaks. The normal points into the car.
const corner = [0.99, 0.3, -2.3], tailCorner = [0.99, 0.3, 2.3], slant = [-0.92, 0, 0.39];
assert.equal(parts(corner, slant, 4), 0);
assert.equal(parts(corner, slant, 8), bit.endplateR);
assert.equal(parts(corner, slant, 13), bit.endplateR | bit.wingR | bit.floorR);
assert(has(parts(corner, slant, 25), "wingR", "armRF") && !(parts(corner, slant, 25) & (bit.wingL | bit.armLF | shafts)));
const headOn = parts(corner, [-0.17, 0, 0.99], 20);
assert(has(headOn, "nose", "wingL", "wingR", "endplateL", "endplateR") && !(headOn & (arms | bit.rearWing)));
assert(has(parts(corner, [-0.17, 0, 0.99], 39), "armLF", "armRF"));
assert(has(parts(tailCorner, [-1, 0, 0], 17.5), "armRR", "shaftR") && !(parts(tailCorner, [-1, 0, 0], 17.5) & bit.rearWing));
assert.equal(parts(tailCorner, [0, 0, -1], 13), bit.rearWing);
// Mirror image.
assert.equal(parts([-0.99, 0.3, -2.3], [0.92, 0, 0.39], 8), bit.endplateL);
// Another car shares the energy and breaks only what it covers. An offset nose-to-tail hit takes one side.
const offset = (speed) => parts([0.8, 0.3, -2.65], [0, 0, 1], speed, 0.24);
assert.equal(offset(8), 0);
assert.equal(offset(20), bit.endplateR | bit.wingR);
// Side by side, a rival alongside the rear wheel leaves the front one alone.
const flank = parts([1, 0.3, 1.5], [-1, 0, 0], 30, 1.1);
assert(has(flank, "armRR", "shaftR") && !(flank & (bit.armRF | bit.endplateR | bit.rearWing)));
// Drive shafts break only with realistic damage, where every part is also weaker.
for (let speed = 1; speed < 90; speed++) for (const point of [corner, tailCorner]) for (const n of [slant, [-1, 0, 0], [0, 0, 1], [0, 0, -1]]) {
  const some = parts(point, n, speed, Infinity, 0.5), all = parts(point, n, speed);
  assert(!(some & shafts) && !(some & ~all) && !parts(point, n, speed, Infinity, 0));
}
for (const bad of [NaN, -3, 0]) assert.equal(parts(corner, slant, bad), 0);
assert.equal(parts(corner, [0, 1, 0], 50), 0);

// Handling at 60 m/s on Via Dino Angelini, with the same steering input.
const drive = (broken, key, v = 60, ticks = 45, assist = 2) => {
  const session = new AP.Session(tr, { mode: 1, assist, laps: 3, damage: 2, weather: 0 });
  for (const r of session.rivals) r.s = 1200;
  const p = session.player;
  Object.assign(p, { s: 2510, v, lat: 0, broken });
  for (let i = 0; i < ticks; i++) session.step(dt, key);
  assert([p.v, p.vy, p.yawRate, p.lat].every(Number.isFinite));
  const [lf, lr, rf, rr] = session.chassis.wheels.map((w) => w.normal);
  return { p, front: lf + rf, rear: lr + rr };
};
const whole = drive(0, {}), noFront = drive(bit.wingL | bit.wingR | bit.endplateL | bit.endplateR, {}), noRear = drive(bit.rearWing, {});
assert(noFront.front < 0.85 * whole.front && Math.abs(noFront.rear / whole.rear - 1) < 0.12);
assert(noRear.rear < 0.85 * whole.rear && noRear.front > whole.front);
// Without the front wing the car turns less. A folded wheel pulls to its own side off the brakes, and to the other
// side on the brakes, where the sound wheel does the work. Sport: Expert countersteers by itself.
const turn = (broken) => drive(broken, { right: true }, 60, 30).p.yawRate;
assert(turn(bit.wingL | bit.wingR) < 0.95 * turn(0));
const pull = (broken, key = {}) => drive(broken, key, 40, 30, 1).p.yawRate;
assert(pull(bit.armRF) > pull(0) + 0.01 && pull(bit.armLF) < pull(0) - 0.01);
assert(pull(bit.armRF, { stop: true }) < -0.05 && pull(bit.armLF, { stop: true }) > 0.05);
// One shaft leaves some drive, none leaves a car that only slows down.
const pushed = (broken) => drive(broken, { go: true }, 20, 60).p.v;
assert(pushed(0) > pushed(bit.shaftL) + 1 && pushed(bit.shaftL) > pushed(shafts) + 1 && pushed(shafts) < 20);
// No DRS without the rear wing.
const flap = new AP.Session(tr, { mode: 1, assist: 2, laps: 3, damage: 2, weather: 0 });
Object.assign(flap.player, { drs: 2, broken: bit.rearWing });
flap.updateDrs(flap.player);
assert.equal(flap.player.drs, 0);
assert(margin(0, 0.4) === 1 && margin(bit.wingL, 0.4) < 1 && effects(0).drag === 1);

// Into the wall. Off: nothing breaks. Partial: the car can still race. Realistic: a broken arm ends the race.
const crash = (damage, v = 65, yaw = 0.4) => {
  const session = new AP.Session(tr, { mode: 1, damage, assist: 2, laps: 3, weather: 0 });
  for (const r of session.rivals) r.s = 1200;
  Object.assign(session.player, { s: 2600, v, lat: tr.at(2600).w - 1.3, yaw });
  for (let i = 0; i < 270; i++) session.step(dt, {});
  return session;
};
assert.equal(crash(0).player.broken, 0);
const [some, all] = [1, 2].map((damage) => crash(damage));
assert(some.player.broken & bit.wingR && !(some.player.broken & shafts) && some.player.retired === null);
assert(all.player.broken & arms && all.player.retired !== null);
assert.equal(crash(2, 35).player.retired, null);
// The retired car has no drive, cannot be reset or call at the pits, and its race ends once it stops.
const p = all.player;
all.resetRoad();
assert.equal(all.penalty, 0);
all.enterPit(p, tr.entry - 1);
assert(p.pit < 0);
let ticks = 0;
for (; ticks < 1800 && !all.finished; ticks++) all.step(dt, { go: true });
assert(all.finished && p.out && !p.finish && !all.solid(p) && p.reverse === 0);
all.classify();
assert(all.rivals.every((r) => r.finish) && all.position === 12);

// In a room the own car retires too, and a hit that breaks something goes out at once. The others report their own.
const room = new AP.Session(tr, { mode: 1, damage: 2, laps: 3, weather: 0 }), sent = [];
room.net = { onHit: (...hit) => sent.push(hit) };
room.contact(room.player, corner, slant, 5);
room.contact(room.player, corner, slant, 8);
room.contact(room.player, corner, slant, 8.5);
assert.equal(sent.length, 2);
room.contact(room.player, tailCorner, [-1, 0, 0], 30);
assert(room.player.broken & shafts && room.player.retired === room.t && sent.length === 3);
room.contact(room.rivals[0], tailCorner, [-1, 0, 0], 30);
assert(!room.rivals[0].broken && sent.length === 3);

// The player runs into a rival. Both lose parts, each on its own side of the contact.
const shunt = (damage, closing) => {
  const session = new AP.Session(tr, { mode: 1, damage, assist: 0, laps: 3, weather: 0 });
  const [rival] = session.rivals, car = session.player;
  for (const r of session.rivals) r.s = -3000;
  Object.assign(rival, { s: 2560, lat: 0, v: 20, reaction: 0 });
  Object.assign(car, { s: 2553, lat: 0, v: 20 + closing });
  for (let i = 0; i < 45; i++) session.step(dt, {});
  return { session, rival, car };
};
assert.equal(shunt(0, 30).rival.broken, 0);
{
  const { session, rival, car } = shunt(1, 30);
  assert(rival.broken === bit.rearWing && car.broken & bit.wingL && car.broken & bit.wingR && !(car.broken & bit.rearWing));
  assert(rival.broke.speed > 10 && rival.broke.normal[2] === -1 && session.broke === car.broke && rival.retired === null);
  // It goes on without the rear wing, slower, and has it replaced at the next stop.
  let slow = 0;
  for (let i = 0; i < 120 * 90 && !rival.pitVisits; i++) {
    session.step(dt, {});
    if (rival.pit < 0) slow = Math.max(slow, rival.v);
  }
  assert(rival.pitVisits === 1 && rival.broken === 0 && slow > 40);
}
// A rival without an arm is slower than a whole one, and one without the front wing is in between.
// Fix the grid so all three runs use the same driver, pace, power and tyre strategy.
const order = AP.grid.map(car => car.id);
const lap = (broken) => {
  const session = new AP.Session(tr, { mode: 1, damage: 1, assist: 0, laps: 3, weather: 0 }, order);
  const [rival] = session.rivals;
  for (const r of [...session.rivals, session.player]) r.s = -3000;
  Object.assign(rival, { s: 300, lat: 0, v: 20, broken, reaction: 0 });
  for (let i = 0; i < 45 * 90; i++) AP.advance(session, dt), session.t += dt;
  return rival.s;
};
const [sound, wingless, folded] = [0, bit.wingL | bit.wingR, bit.armLF].map(lap);
assert(sound > wingless + 20 && wingless > folded + 100);
// With realistic damage two rivals side by side break their suspension. They stop at the edge one after the other,
// are taken away, and the rest of the field gets home. Also in the narrow approach to the pits.
for (const place of [1700, 3250]) {
  const session = new AP.Session(tr, { mode: 1, damage: 2, assist: 0, laps: 2, weather: 0 });
  const pair = session.rivals.slice(0, 2);
  pair.forEach((r, i) => {
    Object.assign(r, { s: place + i, lat: i ? -1.1 : 1.1, v: 30, reaction: 0 });
    session.contact(r, [i ? 1 : -1, 0.3, 1.5], [i ? -1 : 1, 0, 0], 40, 2);
    assert(r.retired !== null && r.broken & arms);
  });
  for (let i = 0; i < 300 * 90 && !session.finished; i++) {
    session.step(dt, { go: true });
    if (i % 45) continue;
    for (const r of pair) if (r.stopped) {
      const edge = tr.at(r.s).w;
      assert(Math.abs(r.lat) > edge - 1.7 && edge > 3.4, "stopped at " + r.s.toFixed(0) + ", " + r.lat.toFixed(1) + " of " + edge.toFixed(1));
    }
  }
  assert(session.finished && !session.player.out && pair.every((r) => r.out && !r.finish && !session.solid(r)));
  session.classify();
  assert(session.order().slice(-2).every((r) => pair.includes(r)) && session.cars.filter((r) => r.finish).length === 10);
  console.log("Two rivals out at", pair.map((r) => r.s.toFixed(0)).join(" and "), "m · player", session.position, "of 12");
}

// With partial damage the assisted driver brings a car with a broken arm or no wing to the pits, where it is repaired.
for (const broken of [bit.wingL | bit.wingR | bit.nose, bit.rearWing, bit.armRF, bit.armLR]) {
  const session = new AP.Session(tr, { mode: 1, damage: 1, assist: 0, laps: 3, weather: 0 });
  for (const r of session.rivals) r.s = -3000;
  const car = session.player;
  Object.assign(car, { s: 200, v: 20, lat: 0, broken });
  session.pitRequest = true;
  let time = 0, hits = 0, last = -10, repair = 0;
  for (; time < 300 * 90 && !car.served; time++) {
    session.step(dt, { go: true });
    if (session.lastImpact !== last) last = session.lastImpact, hits++;
    if (car.choosing) session.chooseTyre(0);
    if (session.pitTime) repair++;
  }
  console.log("Limping with", list(broken), "·", (time / 90).toFixed(1), "s to the pits,", hits, "wall hits");
  assert(car.served && car.broken === 0 && !hits && repair > 3.9 * 90 && repair <= 8 * 90 + 1);
}
console.log("Partial", list(some.player.broken), "· realistic", list(p.broken), "· stopped after", (3 + ticks / 90).toFixed(1), "s");
