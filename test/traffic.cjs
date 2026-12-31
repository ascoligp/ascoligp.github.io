const assert = require("node:assert/strict");
for (const k of ["track", "field", "vehicle", "engine"]) require("../src/simulation/" + k + ".js");
const tr = AP.trackFrom(require("../public/geo/track.json"));
assert.equal(AP.teams.length, 6);
for (const t of AP.teams) assert.equal(AP.grid.filter((d) => d.team === t).length, 2);
assert.equal(new Set(AP.grid.map((d) => d.number)).size, 12);
assert.equal(new Set(AP.grid.map((d) => d.team.color)).size, 6);
assert.deepEqual([0, 2, 5].map(i => [AP.teams[i].color, AP.teams[i].accent]), [
  ["#101116", "#e32232"], ["#15a14d", "#101116"], ["#e32232", "#15a14d"]
]);
assert.equal(new Set(AP.grid.map(car => AP.pitRules.stop(car.id))).size, 12);
for (const car of AP.grid) {
  const session = new AP.Session(tr, { mode: 1, car: car.id, assist: 0 });
  const p = session.player;
  assert.equal(session.position, 12);
  Object.assign(p, { s: tr.entry, lat: 0 });
  session.enterPit(p, tr.entry - 1);
  for (let i = 0; i < 2000 && !p.choosing; i++) session.drivePit(p, 1 / 90);
  assert(p.choosing && session.onLimiter && p.v>0 && p.pit<AP.pitRules.stop(p.id));
  for (let i=0;i<2000 && p.v>0;i++) session.drivePit(p,1/90);
  assert.equal(p.pit, AP.pitRules.stop(car.id));
  assert.equal(p.lat, AP.pitRules.offset);
}
assert.equal(new AP.Session(tr, { mode: 0, weather: 0, assist: 0 }).rivals.length, 0);
const race = (weather) => new AP.Session(tr, { mode: 1, weather, assist: 0 });
const grid = () => race(0).order().map(p => p.id).join(",");
assert(new Set(Array.from({ length: 5 }, grid)).size > 1);

// Both player and AI must wait for fast traffic before pulling out.
for (const playerFirst of [true,false]) {
  const pit = new AP.Session(tr,{mode:1,number:71});
  assert.equal(pit.player.number,71);
  const pair=[pit.player,pit.rivals[0]];
  const [leaving,passing]=playerFirst ? pair : pair.reverse();
  const stop=AP.pitRules.stop(leaving.id);
  for (const p of pair) Object.assign(p,{origin:tr.entry,entryLat:0,served:true});
  Object.assign(leaving,{pit:stop,lat:AP.pitRules.offset,v:0});
  Object.assign(passing,{pit:stop-14,lat:-1.32,v:AP.pitRules.limit});
  pit.drivePit(leaving,1/90);
  assert(leaving.waiting && leaving.pit===stop && leaving.v===0);
  passing.pit=stop+9;
  pit.drivePit(leaving,1/90);
  assert(!leaving.waiting && leaving.pit>stop);
}

// Send the full field through the pits at 0.4 second intervals.
// Cycle the order across adjacent stalls and check the whole queue clears.
{
  const session=race(0);
  const cars=[...session.cars].sort((a,b)=>(a.id*5)%12-(b.id*5)%12);
  let exits=0;
  for(let n=0;n<4500 && exits<12;n++) {
    for(const [i,p] of cars.entries()) {
      if(n===i*36) {
        Object.assign(p,{s:tr.entry,v:20,lat:0});
        session.enterPit(p,tr.entry-0.1);
      }
      if(p.pit<0) continue;
      if(p.pit<AP.pitRules.start) assert(!p.choosing);
      session.drivePit(p,1/90);
      if(p.choosing) {
        assert(session.onLimiter && p.pit<AP.pitRules.start+0.2);
        session.chooseTyre(1);
        assert.equal(p.pitTime,0);
      }
      if(p.pit>=AP.pitRules.release) {
        assert.equal(p.pitVisits,1);
        p.pit=-1;
        exits++;
      }
    }
    for(const p of cars) if(p.pit>=0) for(const b of cars) if(b.pit>=0 && b.id>p.id)
      assert(Math.abs(p.pit-b.pit)>=5.33 || Math.abs(p.lat-b.lat)>=2,"Pit overlap");
  }
  assert.equal(exits,12);
}

// The gap uses the previous passage at this line, independent of car speeds.
const clock = race(0), driver = clock.player;
const { neutral, slower, personal, fastest } = AP.sectorColors;
const colors = () => AP.sectors.map((_, i) => clock.sectorColor(i));
assert.deepEqual(colors(), [neutral, neutral, neutral]);
function pass(p, s, t) {
  p.s = s;
  clock.t = t;
  clock.timing(p);
}
pass(clock.rivals[2], 1200, 29);
pass(clock.rivals[1], 1200, 31.25);
pass(driver, 1199, 32);
assert.equal(clock.gapUntil, 0);
pass(driver, 1200, 33);
assert.equal(clock.sectorGap, 1.75);
assert.equal(clock.gapUntil, 38);
pass(driver, 2340, 65);
assert.equal(clock.gapUntil, 0);
pass(driver, tr.L, 96);
assert.deepEqual(driver.splits, [33, 32, 31]);
// A first valid split has no slower time to beat: green, or purple when it leads the session.
assert.deepEqual(colors(), [personal, fastest, fastest]);
pass(driver, tr.L + 1200, 128);
assert.deepEqual(driver.splits, [32]);
assert.deepEqual(colors(), [personal, neutral, neutral]);
pass(driver, tr.L + 2340, 161);
pass(driver, tr.L * 2, 191);
assert.deepEqual(colors(), [personal, slower, fastest]);
// A later passage takes the outright best. The player's improvement stays green.
pass(clock.rivals[1], 2340, 165);
pass(clock.rivals[1], tr.L, 193);
assert.deepEqual(colors(), [personal, slower, personal]);
clock.invalid = true;
pass(driver, tr.L * 2 + 1200, 211);
assert.deepEqual(colors(), [neutral, neutral, neutral]);
assert.equal(clock.fastestSectors[0], 29000);

// END 60 lifts the speed limit. Brakes, steering and gears stay on
// autopilot until the very end of the white line, in every driving mode.
for (const assist of [0,1,2]) for (const weather of [0,2]) {
  const exit = new AP.Session(tr, { mode: 0, assist, weather, gearbox: 1 });
  const m=exit.player, counts=new Set(), footprint=AP.chassis.footprint();
  Object.assign(m,{pit:AP.pitRules.release-0.1,lat:0,v:AP.pitRules.limit});
  let peak=0, y, pitch;
  for(let i=0;i<1800 && exit.pitPilot;i++) {
    assert(!exit.shift(1));
    exit.step(1/90,{left:true,stop:true});
    assert(!exit.onLimiter && m.steer===0 && !exit.hit);
    peak=Math.max(peak,m.v);
    if(exit.exitCountdown) counts.add(exit.exitCountdown);
    if(m.pit>tr.pit.L-5 || m.pit<0) {
      const road=AP.chassis.sample(m.pit<0?tr:tr.pit,exit.sample,m,footprint);
      if(y!==undefined) {
        assert(Math.abs(road.y-y-m.v/90*Math.sin(pitch))<0.003);
        assert(Math.abs(road.pitch-pitch)<0.002);
      }
      y=road.y; pitch=road.pitch;
    }
  }
  assert.deepEqual([...counts],[3,2,1]);
  assert(peak>37 && m.pit===-1 && m.merging && m.lat===AP.pitExit.offset);
  assert(m.s>=tr.exit && m.s<tr.exit+0.5 && exit.shift(1));
  assert.equal(exit.penalty,0);
}
assert(Math.abs(AP.gap({ s: tr.L - 2 }, { s: 3 }, tr.L) - 5) < 0.001);
for (const wet of [0, 2]) {
  let s = race(wet),
    passing = false,
    braking = false,
    order = false;
  assert.equal(s.position, 12);
  // Sample every physics tick. Sampling at 10 Hz hides brake chatter
  // and instantaneous lateral velocity changes between road nodes.
  const previous = s.rivals.map(()=>({brakes:false, speed:0}));
  let brakeStarts=0, jumps=0;
  const timeout = wet ? 405 : 380;
  for (let i = 0; i < timeout * 90 && !s.finished; i++) {
    s.step(1 / 90, { go: true });
    for (let j=0; j<s.rivals.length; j++) {
      const r=s.rivals[j], last=previous[j];
      if (r.pit>=0 || r.finish) continue;
      assert(Number.isFinite(r.ax+r.ay+r.delta+r.lateralSpeed));
      if (r.brakes && !last.brakes) brakeStarts++;
      if (Math.abs(r.lateralSpeed-last.speed)>1) jumps++;
      last.brakes=r.brakes;
      last.speed=r.lateralSpeed;
    }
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
  // Allow for emergency stops and side impacts across the whole field.
  assert(brakeStarts < 2200 && jumps < 100, JSON.stringify({wet,brakeStarts,jumps}));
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
assert(quali.cars.every(p => p.outLap && p.pit===AP.pitRules.stop(p.id)));
let traffic=false;
for (let i = 0; i < 781 * 90 && !quali.finished; i++) {
  if (quali.player.completed===1 && quali.player.pit<0 && !quali.pitVisits) quali.pitRequest=true;
  quali.step(1 / 90, {go:true});
  if (quali.player.choosing) quali.chooseTyre(0);
  if (quali.cars.every(p=>p.pit<0 && quali.solid(p))) traffic=true;
}
assert(traffic && quali.t>=600 && quali.t<781);
assert(quali.finished && quali.cars.every((r) => Number.isFinite(r.best) && r.pitVisits>=1 && r.completed>=2));
assert(quali.player.lapStart>=600 || quali.player.finish===600);
console.log("Qualifying",quali.lapTimes.map(x=>x.toFixed(2)),quali.pitVisits,"stop(s)");
// A soft set can still post a legal time past its peak, even at the flag.
const late=new AP.Session(tr,cfg), car=late.player;
late.rivals.length=0;
late.cars=[car];
Object.assign(car,{s:tr.L,pit:-1,outLap:0});
late.t=492;
late.invalid=true;
late.timing(car);
assert.equal(car.best,Infinity);
assert(!car.inLap && !late.pitRequest && late.treadGrip(car)===1);
car.s=2*tr.L-1;
late.t=600;
assert(late.treadGrip(car)<1);
late.qualifyingFlag();
assert(!late.finished);
late.t=602;
car.s=2*tr.L;
late.timing(car);
late.qualifyingFlag();
assert(late.finished && car.best===110);
for(const [compound,laps] of [[0,1],[1,2],[2,3]]) {
  car.compound=compound;
  car.s=laps*tr.L;
  assert.equal(late.treadGrip(car),1);
  car.s+=tr.L/2;
  assert(late.treadGrip(car)<0.95);
}
const order = quali.order().map((r) => r.id);
const numbers = Object.fromEntries(quali.cars.map(p=>[p.id,p.number]));
assert.equal(quali.player.number,1);
assert.equal(new Set(Object.values(numbers)).size,12);
const longRace = new AP.Session(tr, cfg, order, numbers);
for (const p of longRace.cars) assert.equal(p.number,numbers[p.id]);
assert(longRace.wear && longRace.race);
for (const [i, id] of order.entries()) assert.equal(longRace.order()[i].id, id);
let stopped = 0, released = false;
for (let i = 0; i < 800 * 90 && !longRace.finished; i++) {
  const p = longRace.player;
  if (longRace.lap === 5 && p.pit < 0) longRace.pitRequest = true;
  longRace.step(1 / 90, { go: true });
  if (p.choosing) longRace.chooseTyre(0);
  if (p.pitTime > 0) {
    stopped++;
    assert.equal(p.pit, AP.pitRules.stop(p.id));
    assert.equal(p.lat, AP.pitRules.offset);
    assert.equal(p.v, 0);
  }
  if (longRace.onLimiter) assert(p.v <= AP.pitRules.limit);
  if (p.pit > AP.pitRules.release && p.v > 25) released = true;
  if (i % 18 === 0) {
    for (const r of longRace.cars) {
      if (r.pit >= 0) assert(longRace.solid(r));
      else if (r.merging) assert(!longRace.solid(r));
      assert(Number.isFinite(longRace.sampleFor(r).x + r.lat + r.s));
    }
  }
}
assert(longRace.finished && stopped >= 269 && released);
longRace.classify();
assert(longRace.cars.every(r=>r.finish && !r.merging));
assert(longRace.rivals.some(r=>r.pitVisits>0) && longRace.rivals.some(r=>!r.pitVisits));
console.log("Qualifying and 6 laps with split strategies OK");

// A rival just behind the line wins on corrected time when the player cut a corner.
const penaltyRace = new AP.Session(tr, { mode: 1, laps: 1, assist: 0 });
penaltyRace.penalty = 3;
Object.assign(penaltyRace.player, { s: tr.L - 0.1, v: 40 });
Object.assign(penaltyRace.rivals[0], { s: tr.L - 22, v: 35, reaction: 0 });
penaltyRace.step(1 / 90, { go: true });
assert(penaltyRace.finished && penaltyRace.position === 2);
assert.equal(penaltyRace.time, 3 + 1 / 90);
penaltyRace.classify();
assert(penaltyRace.order().every(d => d.finish > 0));
assert.equal(penaltyRace.position, 2);

// Sweep both sides of the body past the left-hand entry guide from the
// two extreme approaches as well as a centred request.
for (const lat of [-3.4,0,3.4]) {
  const pit=race(0), p=pit.player, {paintFrom,divider,guide}=AP.pitRules;
  Object.assign(p,{s:tr.entry,v:35,lat});
  pit.enterPit(p,tr.entry-0.01);
  let samples=0;
  for (let n=0;n<400 && p.pit<32;n++) {
    pit.drivePit(p,1/90);
    const q=pit.sample, c=Math.cos(p.yaw), s=Math.sin(p.yaw);
    for(const x of [-2.4,0,2.4]) for(const y of [-0.99,0.99]) {
      const along=x*c-y*s, across=p.lat+x*s+y*c;
      const X=q.x-q.dz*across+q.dx*along, Z=q.z+q.dx*across+q.dz*along;
      for(let d=paintFrom;d<=divider+1;d+=0.1) {
        const a=tr.pit.at(d), dx=X-a.x, dz=Z-a.z;
        if(Math.abs(dx*a.dx+dz*a.dz)>0.08) continue;
        const offset=dz*a.dx-dx*a.dz;
        assert(offset>guide(d)+0.15 && offset<a.w);
        samples++;
      }
    }
  }
  assert(samples>100);
}

// The post-flag animation consumes real time without restarting timing.
for(const assist of [0,1,2]) {
  const session=new AP.Session(tr,{mode:1,laps:1,assist,gearbox:+(assist===2)});
  const p=session.player;
  Object.assign(p,{s:tr.L-0.1,v:58,lat:0});
  session.step(1/90,{go:true});
  assert(session.finished);
  const flag=session.time, line=p.s;
  for(let i=1;i<=192;i++) assert.equal(session.coolDown(1/60),i===192);
  assert(p.s>line+90 && p.v>0 && p.v<58 && p.completed===1);
  assert.equal(session.time,flag);
  assert.equal(session.lapTimes.length,1);
}
