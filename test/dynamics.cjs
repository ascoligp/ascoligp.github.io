const assert = require("node:assert/strict");
for (const name of ["track","field","vehicle", "engine"]) require("../src/simulation/"+name+".js");
const tr = AP.trackFrom(require("../public/geo/track.json"));
const dt = 1/90;
const solo = new AP.Session(tr,{mode:0, assist:0, car:7});
const p = solo.player;
assert.equal(p.pit,AP.pitRules.stop(7));
assert(p.outLap && !solo.ghost && !solo.trace.length);
assert(solo.chooseTyre(1));
const rollUntil = done => {
  for(let i=0;i<18000 && !done();i++) solo.step(dt,{go:true});
  assert(done());
};
rollUntil(()=>!p.outLap);
assert(!p.served && p.s<1 && p.lapStart>70 && !solo.lapTimes.length);
assert(!solo.chooseTyre(2));
rollUntil(()=>solo.lapTimes.length===1);
const pb = solo.replay;
assert(pb && pb.time<solo.t/1.5);
solo.pitRequest=true;
rollUntil(()=>p.choosing);
assert(!solo.ghost && !solo.trace.length);
assert(solo.onLimiter && p.v>0 && p.pit<AP.pitRules.stop(p.id));
rollUntil(()=>p.v===0);
const stopped = solo.t;
for(let i=0;i<180;i++) solo.step(dt,{go:true});
assert(solo.t-stopped>1.99 && p.choosing && p.v===0 && p.compound===1);
assert(!solo.chooseTyre(3) && solo.chooseTyre(0));
assert(!solo.chooseTyre(1));
rollUntil(()=>p.served);
assert(solo.t-stopped>=4.99 && p.compound===0);
rollUntil(()=>!p.outLap);
assert(solo.replay===pb && p.completed===1 && !p.served && solo.lapTimes.length===1);
rollUntil(()=>p.completed===2);
assert(solo.lapTimes[1]<120);

function road(assist,v=0) {
  const session=new AP.Session(tr,{mode:1,assist,weather:0,laps:8,wear:true});
  Object.assign(session.player,{s:2500,lat:0,v});
  return session;
}
for(const assist of [1,2]) {
  const run=road(assist), a=run.player;
  for(let i=0;i<25;i++) run.step(dt,{go:true});
  assert.equal(a.tc,assist===1);
  assert.equal(a.wheelspin>0,assist===2);
  assert(a.pitch>0 && a.suspension[1]>a.suspension[0]);
  a.v=35;
  for(let i=0;i<20;i++) run.step(dt,{stop:true,right:true});
  assert.equal(a.abs,assist===1);
  assert.equal(a.lockup>0,assist===2);
  assert(a.pitch<0 && a.roll>0 && a.load<1);
  const bend=road(assist,55);
  bend.player.s=280;
  bend.step(dt,{go:true});
  assert(!bend.player.brakes);
}
const assisted=road(0,55);
assisted.player.s=280;
assisted.step(dt,{go:true});
assert(assisted.player.brakes);

const race=road(1), driver=race.player;
const grip = water => AP.tyres.map((_,i)=>{
  race.water=water;
  driver.compound=i;
  return race.grip(driver);
});
const dry=grip(0), soaked=grip(1);
assert(dry[0]>dry[1] && dry[1]>dry[2]);
assert(soaked[2]>soaked[0] && soaked[2]>soaked[1]);
assert(race.rivals.every(bot=>race.strategy(bot)===2));
const bot=race.rivals[0];
Object.assign(bot,{s:tr.entry,lat:0});
assert(race.needsStop(bot));
race.enterPit(bot,tr.entry-1);
for(let i=0;i<3000 && !bot.served;i++) race.drivePit(bot,dt);
assert(bot.served && bot.compound===2);
const [a,b]=race.rivals.slice(1);
a.v=42;
b.v=18;
race.impulse(a,b,24,0,0.6);
assert(Math.abs(a.v+b.v-60)<1e-8 && b.v>a.v && a.yawRate!==0);
console.log("Out laps, timed compound selection, grip, suspension, assists and impacts OK");
