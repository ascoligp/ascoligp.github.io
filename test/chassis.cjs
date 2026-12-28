const assert = require("node:assert/strict");
for (const name of ["track","field","vehicle","engine"]) require("../src/simulation/"+name+".js");
const C = require("../public/vendor/cannon-es.min.js");
const tr = AP.trackFrom(require("../public/geo/track.json"));
const dt = 1/90;
function race(assist) {
  const r = new AP.Session(tr,{mode:1,assist,weather:0,laps:1});
  Object.assign(r.player,{s:0,lat:0});
  return r;
}
for(const assist of [0,1,2]) {
  const r=race(assist), p=r.player;
  for(let n=0;n<90;n++) r.step(dt,{});
  const {world,body,wheels}=r.chassis;
  assert(world instanceof C.World && body instanceof C.Body);
  assert.equal(body.shapes.length,4);
  assert(body.shapes.every(s=>s instanceof C.Sphere));
  assert.equal(world.contacts.length,4);
  assert(wheels.every(w=>w.touching && w.normal>0));
  const weight=wheels.reduce((f,w)=>f+w.normal,0);
  assert(Math.abs(weight-body.mass*9.81)<1);
  // A free-falling chassis must not generate drive or cornering forces.
  body.position.z+=0.18;
  r.step(dt,{});
  r.step(dt,{go:true,right:true});
  assert.equal(world.contacts.length,0);
  assert(body.velocity.z<0 && wheels.every(w=>!w.touching && !w.fx && !w.fy));
  for(let n=0;n<120;n++) r.step(dt,{});
  assert(Math.abs(p.heave)<0.001 && wheels.every(w=>w.touching));
  for(let n=0;n<30;n++) r.step(dt,{go:true});
  assert(wheels[1].normal>wheels[0].normal);
}
const turn=race(1);
turn.player.v=31;
for(let n=0;n<16;n++) turn.step(dt,{tilt:0.6});
const [fl,rl,fr,rr]=turn.chassis.wheels;
assert(fl.normal+rl.normal>fr.normal+rr.normal);
assert(fl.delta<fr.delta && !rl.delta && !rr.delta);
console.log("Four wheel contacts, free fall, landing, weight transfer and Ackermann steering OK");
