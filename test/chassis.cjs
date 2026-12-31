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

// Both diagonals articulate through the downhill hairpins and the climb
// to Porta Tufilla. Check solver contacts, not just wheel transforms.
const lap=race(0);
Object.assign(lap.player,{s:205,v:40});
let extension=0,compression=0, largestStep=0;
const previous=new Map();
for(let i=0;i<6500 && lap.player.s<1400;i++) {
  lap.step(dt,{go:true});
  const {wheels,body,world}=lap.chassis;
  assert.equal(world.contacts.length,4,"Missing tyre contact at "+lap.player.s);
  for(const w of wheels) {
    assert(w.touching && w.gap===0 && w.normal>0);
    const stroke=body.shapeOffsets[w.index].z-(w.tyre.radius-AP.vehicle.car.height);
    largestStep=Math.max(largestStep,Math.abs(stroke-(previous.get(w)??stroke)));
    previous.set(w,stroke);
    extension=Math.min(extension,stroke);
    compression=Math.max(compression,stroke);
  }
}
assert(lap.player.s>=1400 && extension< -0.015 && compression>0.015);
assert(largestStep<0.003,"Abrupt suspension motion across the downhill asphalt");
console.log("Loaded suspension travel and peak step (mm)",extension*1000,compression*1000,largestStep*1000);

// Move just the right front onto the bevel at the Duomo. The loaded
// spring compresses while the diagonal pair reacts through the chassis.
const kerb=new AP.Session(tr,{mode:0,assist:1,weather:0});
Object.assign(kerb.player,{pit:-1,s:3277,lat:0,outLap:0});
for(let i=0;i<60;i++) kerb.step(dt,{});
kerb.player.lat=kerb.sample.w-1.9;
for(let i=0;i<3;i++) kerb.step(dt,{});
const corners=kerb.chassis.wheels, raised=corners[2];
assert.deepEqual(kerb.chassis.ground.hits.map(h=>h.height>h.base),[false,false,true,false]);
assert(raised.travel>0.004 && raised.normal>corners[0].normal && corners[0].travel<0);
kerb.player.lat=0;
for(let i=0;i<120;i++) kerb.step(dt,{});
assert(corners.every(w=>w.touching && Math.abs(w.travel)<0.001 && Math.abs(w.speed)<0.005));

// The right bevel ramps down into the short guard, while the opposite
// apex stays raised. Measure ground independently at each road station.
function shoulder(s,side) {
  const p=tr.at(s), r=side*(p.w-0.18), hit={};
  tr.ground(p.i,p.x-r*p.dz,p.z+r*p.dx,hit);
  return hit.height-hit.base;
}
assert(shoulder(3296.9,1)<0.035 && shoulder(3312,1)<0.035);
assert(shoulder(3297,-1)>0.14 && shoulder(3317,1)>0.14);

// The road stays level up to the white line. Wheel-height samples follow
// both ramps and the crown of the same kerb section used to build the mesh.
function atEdge(p,side,d) {
  const r=side*(p.w+d),hit={};
  tr.ground(p.i,p.x-r*p.dz,p.z+r*p.dx,hit);
  return hit;
}
for(const [station,side] of [[292,-1],[406,1],[1326,1],[1659,1],[1673,-1],[2358,1]]) {
  const p=tr.point(tr.at(station).i), edge=p.edges[side>0?1:0];
  assert(edge.width>0 && edge.width<=edge.space);
  for(const [u,height] of [[0,0],[0.275,0.5],[0.66,1],[0.89,0.5],[1,0]]) {
    const hit=atEdge(p,side,u*edge.width);
    assert(Math.abs(hit.height-hit.base-height*edge.height)<0.0001);
  }
}
const straight=tr.point(tr.at(3200).i);
assert.equal(shoulder(3200,1),0);
assert.equal(atEdge(straight,1,1.3).debris,1);
assert.equal(atEdge(straight,1,-0.01).debris,0);

// Ordinary kerbs have an asphalt strip before the wall. Neither the
// kerb nor the barrier should turn into the lane at a panel joint.
for (const p of tr.nodes) for (const side of [-1,1]) {
  const edge=p.edges[side>0?1:0];
  if (edge.width<=0) continue;
  assert(edge.space-edge.width>=0.23);
  const atWall=q=>{
    const d=side*tr.wallDistance(q.s,side);
    return [q.x-q.dz*d,q.z+q.dx*d];
  };
  const [a,b,c]=[-1,0,1].map(offset=>atWall(tr.point(p.i+offset)));
  const u=[b[0]-a[0],b[1]-a[1]], v=[c[0]-b[0],c[1]-b[1]];
  assert((u[0]*v[0]+u[1]*v[1])/(Math.hypot(...u)*Math.hypot(...v))>Math.cos(25*Math.PI/180),
    "Sharp panel joint at "+p.s);
}
