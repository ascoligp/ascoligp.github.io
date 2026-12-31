const assert = require("node:assert/strict");
for (const name of ["track", "field", "vehicle", "engine"]) require("../src/simulation/" + name + ".js");
// Isolate on-track dynamics from the initial out lap.
function onRoad(cfg) {
  const run = new AP.Session(tr,cfg);
  Object.assign(run.player,{pit:-1,lat:0,s:0,outLap:0});
  return run;
}
const tr = AP.trackFrom(require("../public/geo/track.json"));
assert.equal(tr.L, 3525.89);
assert(tr.at(2339).x < -1155 && tr.at(2318).w > 6);
for (const p of tr.nodes)
  assert(Math.hypot(p.x + 1136, p.z + 96.5) > p.w + 4);
assert(tr.at(380).grade < -0.09);
for (let s = 520; s <= 1084; s++)
  assert(Math.abs(tr.at(s).y - tr.at(1080).y) < 1);
for (const p of tr.pit.nodes) if (p.s < 120) assert(Math.abs(p.k) < 0.07);
assert.equal(tr.at(1147).w,3.98);
assert.equal(tr.at(1085).w,5);
const {junction,deck,bankEnd}=tr.tufilla;
assert(Math.abs(tr.at(junction).y-deck)<0.01);
for(let s=junction+1;s<bankEnd-1;s++) assert(Math.abs(tr.at(s).y-deck)<0.001);
assert(deck-tr.at(1085).y>13);
// The short lower ramp ends at the junction. The climb after
// Intervineas keeps the tighter grade and curvature limits.
for(let s=1085;s<=1860;s++) {
  const rise=tr.at(s+1).y-tr.at(s).y;
  const limit=s<junction ? 0.168 : 0.0836;
  assert(rise>-0.001 && rise<limit,"Slope at "+s);
  assert(tr.at(s).grade<limit,"Grade at "+s);
  const bend=tr.at(s+4).y-2*tr.at(s).y+tr.at(s-4).y;
  assert(Math.abs(bend)<(s<junction+5 ? 0.18 : 0.06),"Crest at "+s);
}
// The line clears the Baptistery before using the space beside the new landing.
for(let s=3294;s<=3319;s+=0.25) assert(tr.at(s).w>=2.85);
assert(tr.at(3305).w>4 && tr.at(3311).w>3.7);
assert(tr.at(3301).k < -0.02 && tr.at(3311).k > 0.02);
for (const side of [-1, 1]) {
  assert(!AP.hasBarrier(1147, side) && !AP.hasBarrier(3290, side));
  assert.equal(AP.hasBarrier(3304,side),side===1);
  assert(AP.hasBarrier(1130, side) && AP.hasBarrier(1160, side));
}
// At both portals the straight road edge is the wall all the way
// through the barrel, without a guardrail or a hidden change of width.
for (const {centre,half,radius:r} of tr.tufilla.passages) {
  const axis=tr.at(centre);
  for(const side of [-1,1]) {
    assert(AP.hasBarrier(centre+side*(half+1),side));
    for(let d=-half;d<=half;d+=0.1) {
      const q=tr.at(centre+d);
      assert(!AP.hasBarrier(q.s,side));
      assert(Math.abs(tr.wallDistance(q.s,side)-r)<0.001);
      assert(Math.abs((q.x-axis.x)*axis.dz-(q.z-axis.z)*axis.dx)<0.001);
    }
  }
}
assert(tr.street(0) === "Corso Vittorio Emanuele");
assert(tr.street(325) === "Via Porta Tufilla");
assert.deepEqual([2320, 2540, 3020, 3065, 3140, 3440].map(tr.street), [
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
  const a = tr.at(main), b = tr.pit.at(pit);
  if (pit) { a.x -= a.dz*AP.pitExit.offset; a.z += a.dx*AP.pitExit.offset; }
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
// Random fronts apply to qualifying and races. Force a dry start to verify
// the sequence of cloud, rain, lost grip and delayed drying.
for (const cfg of [{ mode: 0 }, { mode: 1, qualifying: true }]) {
  const session = new AP.Session(tr, { ...cfg, weather: 3 });
  assert.equal(session.variable,!!cfg.mode);
}
const change = new AP.Session(tr, { mode: 1, weather: 3, assist: 0 });
change.rain = change.clouds = change.water = 0;
assert(change.front>=110 && change.front<=370);
change.front = 1;
const weatherAt = t => { change.t = t; change.weatherStep(1); };
weatherAt(1);
assert(change.duration>=45 && change.front-change.duration>=261);
weatherAt(1 + change.duration / 4);
assert(change.clouds > 0 && !change.rain);
weatherAt(1 + change.duration);
assert(change.wet && change.water > 0 && change.water < change.rain);
const bend = tr.at(2339).i;
assert(change.speedLimit[bend] < change.profiles[0][0][bend]);
assert(change.speedLimit[bend] > change.profiles[1][0][bend]);
for (let i = 0; i < 50; i++) weatherAt(change.t + 1);
weatherAt(change.front);
weatherAt(change.startFront + change.duration);
assert.equal(change.rain, 0);
assert(change.water > 0.22 && change.wet);
for (const weather of [0, 1, 2, 3])
  for (const mode of [0, 1]) {
    const run = new AP.Session(tr, { mode, weather, assist: 0 });
    run.pitRequest = !!mode;
    let n = 0,
      stopped = 0;
    while (!run.finished && run.lapTimes.length < 3 && n++ < 100000) {
      run.step(1 / 90, { go: true });
      if (run.player.choosing) run.chooseTyre(run.wet ? 2 : 1);
      if (run.pitTime > 0 && run.player.v === 0) stopped++;
      assert(Number.isFinite(run.sample.x + run.sample.z + run.time + run.player.v));
    }
    assert.equal(run.finished, !!mode);
    assert.equal(run.lapTimes.length, 3);
    if (!mode) {
      assert(run.replay.frames.length > 200 && run.ghost);
      assert.equal(run.replay.time, Math.min(...run.lapTimes));
      assert.equal(run.lap, 4);
    }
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
  let s = onRoad({ mode: 0, weather: 0, assist });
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


// The widened apex and the paved inside edge share a single cut event per corner.
for (const [s, side, width] of [[293, -1, 6], [1175, -1, 5], [1850, 1, 6], [2339, -1, 5.2]]) {
  const q = tr.at(s);
  assert(q.w >= width && AP.hasBarrier(s, side) && AP.hasBarrier(s, -side));
  assert(AP.runoff(s, side) > 1.3);
}
// The two original facade edges must meet at the surveyed Corso Mazzini corner.
assert(osm.buildings.some(([, , pts]) => pts.some(([x, z]) => x === -685.2 && z === -124.3)));
for (let s = 1840; s <= 1867; s++) assert(AP.hasBarrier(s, 1));
assert(AP.runoff(1850, 1) > 3);
// During the race the closed part of Bartolomei has room to escape,
// with the timing limit still at the white line.
assert(AP.runoff(1177,-1)>3.5);
assert(AP.offTrack(tr,{s:1177,lat:-tr.at(1177).w-2,yaw:0}));
assert.equal(new AP.Session(tr, { mode: 1, laps: 99 }).laps, 12);
assert.equal(new AP.Session(tr, { mode: 1, laps: -1 }).laps, 1);
const cut = onRoad({ mode: 0, assist: 0 });
// A wheel can still touch the inside white line with the centre of
// the car beyond it. Both yaw directions must keep that lap valid.
for (const [s,side] of [[292,-1],[1326,1],[1580,1],[1660,1],[1850,1]]) {
  const edge = tr.at(s).w;
  assert(!AP.offTrack(tr,{s,lat:side*(edge+0.9),yaw:0}));
  for (const yaw of [-0.5,0.5]) assert(!AP.offTrack(tr,{s,lat:side*(edge+1.3),yaw}));
  assert(AP.offTrack(tr,{s,lat:side*(edge+AP.runoff(s,side)-1.17),yaw:0}));
}
// On a straight, at 0.994 m beyond the edge only the last two mm of
// the inboard rear tyre overlap the road. Move another 4 mm and all
// four contact patches are clear, on either side.
const pointOnStraight = i => ({x:i*2,z:0,dx:1,dz:0,w:5,i});
const testRoad = {at:()=>pointOnStraight(0),point:pointOnStraight};
for (const side of [-1,1]) {
  assert(!AP.offTrack(testRoad,{s:0,lat:side*5.994,yaw:0}));
  assert(AP.offTrack(testRoad,{s:0,lat:side*5.998,yaw:0}));
  assert(!AP.offTrack(testRoad,{s:0,lat:side*6.75,yaw:side*Math.PI/2}));
  assert(AP.offTrack(testRoad,{s:0,lat:side*6.76,yaw:side*Math.PI/2}));
}
// The inner barrier must never double back on itself at tight turns.
for (const p of tr.nodes) for (const side of [-1,1]) {
  if (!AP.runoff(p.s,side)) continue;
  const q = tr.point(p.i+1);
  const a = side*(p.w+AP.runoff(p.s,side)), b = side*(q.w+AP.runoff(q.s,side));
  assert((q.x-p.x-q.dz*b+p.dz*a)*p.dx + (q.z-p.z+q.dx*b-p.dx*a)*p.dz > 0, "Fold at " + p.s);
}
Object.assign(cut.player, { s: 292, lat: -6.65, v: 10 });
cut.step(1/90,{});
assert.equal(cut.penalty,0);
assert(!cut.invalid);
Object.assign(cut.player, { s: 292, lat: -7.94, v: 10 });
for (let i = 0; i < 10; i++) cut.step(1 / 90, {});
assert.equal(cut.penalty, 0);
assert.equal(cut.hit, 0);
cut.player.s = tr.L;
cut.step(1 / 90, {});
assert(!cut.lastValid && !cut.replay);
assert(Math.abs(tr.at(293).k) < 0.11);
const end = tr.pit.at(tr.pit.L), join = tr.at(tr.exit);
assert(end.dx * join.dx + end.dz * join.dz > 0.999);
for (let i = 0; i < 12; i++) {
  const session = new AP.Session(tr, { mode: 1, car: i, laps: 1, assist: 0 });
  assert.equal(session.player.id, i);
  assert.equal(new Set(session.cars.map((r) => r.number)).size, 12);
  assert.equal(new Set(session.cars.map((r) => r.s)).size, 12);
  assert.equal(session.laps, 1);
}
const dry = onRoad({ mode: 0, assist: 2, weather: 0 });
const rain = onRoad({ mode: 0, assist: 2, weather: 2 });
for (const session of [dry, rain]) {
  session.player.v = 40;
  for (let i = 0; i < 35; i++) session.step(1 / 90, { right: true, stop: true });
  assert(session.player.yaw > 0 && session.player.lat > 0 && session.player.brakes);
  const heading = () => Math.atan2(session.sample.dz, session.sample.dx) + session.player.yaw;
  const angle = heading();
  for (let i = 0; i < 10; i++) session.step(1 / 90, {});
  // A released key unwinds in about a third of a second.
  assert(session.player.steer > 0 && session.player.steer < 0.7);
  // A finite yaw relaxation replaces instant grip when releasing steering.
  assert(Math.abs(heading() - angle) < 0.1);
  // The loaded rear axle takes another tenth to settle after lockup.
  for (let i = 0; i < 10; i++) session.step(1 / 90, {});
  assert(Math.abs(session.player.yawRate) < 0.2);
}
assert(dry.player.v < rain.player.v);
// Tilt steering is analog: part of the lock, on the side of the tilt.
const tilted = (key) => {
  const session = onRoad({ mode: 0, assist: 2, weather: 0 });
  session.player.v = 40;
  for (let i = 0; i < 35; i++) session.step(1 / 90, key);
  return session.player.yaw;
};
const lock = tilted({ tilt: 1 });
assert(tilted({ tilt: 0.6 }) > 0.4 * lock && tilted({ tilt: 0.6 }) < lock);
assert(tilted({ tilt: -0.6 }) < -0.4 * lock);

// Enter the first left at speed without touching the steering. The road
// bends away, but the car continues in a straight line until contact.
const manual = onRoad({ mode: 0, assist: 2 });
Object.assign(manual.player, { s: 281, v: 42 });
const start = manual.sample;
for (let i = 0; i < 17; i++) {
  manual.step(1 / 90, { go: true });
  const q = manual.sample, p = manual.player;
  const dx = q.x - p.lat * q.dz - start.x, dz = q.z + p.lat * q.dx - start.z;
  assert(Math.abs(start.dx * dz - start.dz * dx) < 0.001);
  assert(!p.brakes && !manual.hit);
}
assert(manual.player.lat > 1 && manual.player.v > 42);

// DRS: only in a dry zone, and in a race only from a completed lap with a car less than a second ahead.
const drsAt = (cfg, ahead, completed = 0) => {
  const session = onRoad({ assist: 2, weather: 0, laps: 3, ...cfg });
  for (const r of session.rivals) r.s = 1200;
  if (ahead) session.rivals[0].s = 2500 + ahead;
  Object.assign(session.player, { s: 2480, v: 60, lat: 0, completed });
  while (session.player.s < 2540) session.step(1 / 90, { go: true });
  return session;
};
assert.equal(drsAt({ mode: 0 }).player.drs, 1);
assert.equal(drsAt({ mode: 0, weather: 2 }).toggleDrs(), 0);
assert.equal(drsAt({ mode: 1 }, 30, 0).player.drs, 0);
assert.equal(drsAt({ mode: 1 }, 30, 1).player.drs, 1);
assert.equal(drsAt({ mode: 1 }, 150, 1).player.drs, 0);
// Lifting on the straight leaves DRS open. Only a new line grants another activation.
const shut = drsAt({ mode: 0 }), flap = drsAt({ mode: 0 });
assert.equal(flap.toggleDrs(), 2);
flap.step(1 / 90, { go: true });
shut.step(1 / 90, { go: true });
assert(flap.player.flap > 0 && flap.player.flap < 1);
for (let i = 0; i < 270; i++) for (const session of [shut, flap]) session.step(1 / 90, { go: true });
assert(flap.player.s < 2898 && flap.player.v > shut.player.v + 1);
assert.equal(flap.player.flap, 1);
flap.player.s = 2940;
flap.step(1/90,{});
assert.equal(flap.player.drs,2);
flap.step(1 / 90, { stop: true });
assert(flap.player.flap > 0 && flap.player.flap < 1);
assert.equal(flap.player.drs, 0);
flap.step(1 / 90, {});
assert.equal(flap.toggleDrs(), 0);

// The first zone ends before the steps, even on a slow approach without braking.
for (const lap of [0,1]) {
  const slow = onRoad({mode:0,assist:1,weather:0});
  Object.assign(slow.player,{s:lap*tr.L+3289.9,v:12,drs:2,flap:1});
  for(let i=0;i<20;i++) slow.step(1/90,{});
  assert(!slow.player.brakes && !slow.player.flap && !slow.toggleDrs());
}

// The second activation survives the timing line, including a lap change.
flap.player.s = AP.drsLines[1] + 1;
flap.updateDrs(flap.player);
assert.equal(flap.toggleDrs(),2);
flap.player.s = tr.L + 3;
flap.updateDrs(flap.player);
assert.equal(flap.player.drs,2);
flap.wet = true;
flap.updateDrs(flap.player);
assert.equal(flap.player.drs,0);

// Aerodynamics: the player follows a rival 10 m ahead, or drives alone without `lat`.
const behind = (s, v, lat, steps) => {
  const session = new AP.Session(tr, { mode: 1, assist: 2, weather: 0, laps: 3 });
  for (const r of session.rivals) r.s = 1200;
  if (lat !== undefined) Object.assign(session.rivals[0], { s: s + 10, v, lat, reaction: 0 });
  Object.assign(session.player, { s, v, lat: 0 });
  for (let i = 0; i < steps; i++) session.step(1 / 90, { go: true });
  return session;
};
// The tow adds speed on Via Dino Angelini. A car 3 m to the side gives no tow.
const alone = behind(2500, 60, undefined, 135).player.v;
assert(behind(2500, 60, 0, 135).player.v > alone + 0.8);
assert.equal(behind(2500, 60, 3, 135).player.v, alone);
// Dirty air costs a little grip in the fast bend at 818 m, none on the straight.
const grip = (s, lat) => { const session = behind(s, 40, lat, 1); return session.grip(session.player); };
assert(grip(818, 0) < grip(818) && grip(818, 0) > 0.9 * grip(818));
// The wake also changes spring compression slightly on a straight.
assert(Math.abs(grip(2640,0)-grip(2640))<0.001);
// The wake fades gradually to the side: 1.2 m off line gives part of the tow.
const tow = (lat) => behind(2500, 60, lat, 1).player.tow;
assert(tow(1.2) > 0 && tow(1.2) < tow(0));
// Dirty air is lost downforce: the same bend and gap cost more grip at 70 m/s than at 40 m/s.
const dirty = (v) => {
  const [wake, free] = [0, undefined].map((lat) => behind(818, v, lat, 1));
  return 1 - wake.grip(wake.player) / free.grip(free.player);
};
assert(dirty(70) > 1.5 * dirty(40));
// The wake also cuts braking on Via Dino Angelini: the car behind loses less speed in one second.
const braking = (lat) => {
  const session = behind(2500, 70, lat, 0);
  for (let i = 0; i < 90; i++) session.step(1 / 90, { stop: true });
  return session.player.v;
};
assert(braking(0) > braking() + 0.5);
// Damage: a wall leaves none when off, and more at each level.
const crash = (cfg) => {
  const session = onRoad({ assist: 2, laps: 3, ...cfg });
  for (const r of session.rivals) r.s = 1200;
  Object.assign(session.player, { s: 281, v: 42, lat: 0 });
  for (let i = 0; i < 300 && !session.hit; i++) session.step(1 / 90, { go: true });
  assert(session.hit);
  return session.player.damage;
};
assert.equal(crash({ mode: 0, damage: 0 }), 0);
assert(crash({ mode: 0, damage: 2 }) > 0);
const hurt = [0, 1, 2].map((damage) => crash({ mode: 1, damage }));
assert(hurt[0] === 0 && hurt[1] > 0 && hurt[1] < hurt[2]);
// A damaged car loses more speed coasting (drag) and less under braking (grip).
const straight = (damage, key) => {
  const session = new AP.Session(tr, { mode: 1, assist: 2, laps: 3, damage: 2 });
  for (const r of session.rivals) r.s = 1200;
  Object.assign(session.player, { s: 2510, v: 60, lat: 0, damage });
  for (let i = 0; i < 90; i++) session.step(1 / 90, key);
  return session.player.v;
};
assert(straight(0.6, {}) < straight(0, {}) - 1);
assert(straight(0.6, { stop: true }) > straight(0, { stop: true }) + 1);
// The pit stop repairs the car and takes longer than for an intact one.
const service = (damage) => {
  const session = new AP.Session(tr, { mode: 1, assist: 0, laps: 3, damage: 2 });
  for (const r of session.rivals) r.s = 1200;
  Object.assign(session.player, { s: tr.entry - 30, v: 20, lat: 0, damage });
  session.pitRequest = true;
  let stopped = 0;
  for (let i = 0; i < 9000 && !session.player.served; i++) {
    session.step(1 / 90, { go: true });
    if (session.player.choosing) session.chooseTyre(0);
    if (session.pitTime > 0) stopped++;
  }
  assert(session.player.served && session.player.damage === 0);
  return stopped;
};
assert(service(0.5) > service(0) + 90);

// At the new paved escapes a CT27 can cross the white line completely
// without touching the outside wall. Returning to the road re-arms timing.
for(const [s,side] of [[274,1],[475,1],[1675,-1],[1852,-1],[2353,1],[3030,-1],[3199,1]]) {
  const run=onRoad({mode:0,assist:1,weather:0});
  const p=run.player;
  Object.assign(p,{s,lat:side*(tr.at(s).w+1.35),v:10});
  for(let i=0;i<3;i++) run.step(1/90,{});
  assert(run.invalid && run.offCourse && run.penalty===0 && !run.hit,"Paved escape at "+s);
  p.lat=0;
  run.step(1/90,{});
  assert(!run.offCourse && run.invalid && run.penalty===0);
}
const excursion=onRoad({mode:0,assist:1,weather:0});
for(const s of [3179,3193,3210,3220,3228]) {
  Object.assign(excursion.player,{s,lat:tr.at(s).w+1.25,v:15,yaw:0});
  excursion.step(1/90,{});
  assert(excursion.offCourse && excursion.penalty===0);
}
for(const p of tr.nodes) for(const side of [-1,1]) {
  const q=tr.point(p.i+1);
  const mid=(p.w+q.w+AP.runoff(p.s,side)+AP.runoff(q.s,side))/2;
  assert(Math.abs(tr.wallDistance(p.s+tr.ds/2,side)-mid)<1e-8);
}

// Compare the same stretch against a known 20 m/s legal pace.
const judged = onRoad({mode:1,assist:1,weather:0});
judged.speedLimit.fill(20);
function depart(speed, overtake=false) {
  const p=judged.player;
  Object.assign(p,{s:270,v:speed});
  const rival=judged.rivals[0];
  Object.assign(rival,{s:overtake?274:0,v:12});
  for(let i=1;i<=90;i++) {
    const prev=p.s;
    p.s+=speed/90;
    rival.s+=rival.v/90;
    judged.judgeLimits(p,prev,1/90,i<90);
  }
  assert(judged.invalid && !judged.offCourse);
}
depart(12);
assert(!judged.penalty && !judged.warnings);
depart(22);
depart(22);
assert(!judged.penalty && judged.warnings===2);
depart(22);
assert.equal(judged.penalty,5);
depart(27);
assert.equal(judged.penalty,7);
depart(34);
assert.equal(judged.penalty,12);
depart(20,true);
assert(judged.cutResult.passed && judged.penalty===17);
