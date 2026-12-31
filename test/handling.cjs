// Fixed 90 Hz manoeuvres, no traffic or random weather. LAB_SOURCE can
// point to the previous release to print its throttle-only baseline.
const assert = require("node:assert/strict");
const root = process.env.LAB_SOURCE || require("node:path").resolve(__dirname, "../src");
for (const name of ["track","field","vehicle","engine"]) {
  const file = root + "/simulation/" + name + ".js";
  if (name !== "vehicle" || require("node:fs").existsSync(file)) require(file);
}
const tr = AP.trackFrom(require("../public/geo/track.json"));
const dt = 1/90;
function road(assist, v, weather=0) {
  const r = new AP.Session(tr,{assist,weather,mode:0});
  Object.assign(r.player,{s:0,pit:-1,outLap:0,v,lat:0});
  return r;
}
for (const assist of [0,1,2]) {
  const run = new AP.Session(tr,{assist,weather:0,mode:0,gearbox:0});
  let hits=0, sum=0, samples=0;
  for (let i=0; i<240*90; i++) {
    const previous = run.lastImpact;
    run.step(dt,{go:true});
    hits += previous !== run.lastImpact;
    const p = run.player;
    assert(Number.isFinite(p.v+p.yaw+p.yawRate+p.lat+p.s));
    if (p.pit<0) {
      sum += p.lat*p.lat;
      samples++;
      const q = run.sample;
      assert(Math.abs(p.lat)<=q.w+AP.runoff(AP.mod(p.s,tr.L),Math.sign(p.lat)));
    }
  }
  console.log("Gas 240s", assist, hits, "hits", run.lapTimes.map(t=>t.toFixed(2)),
    run.penalty, "penalty", Math.sqrt(sum/samples).toFixed(2), "m RMS");
  if (AP.vehicle) {
    if (!assist) assert(!hits && run.lapTimes.length===1 && run.lastValid);
    else assert(hits>0 && !run.lapTimes.length);
  }
}
if (process.env.LAB_SOURCE && !AP.vehicle) return;
assert(AP.vehicle);

// No road following, even at speed. Small taps leave a bounded tail.
for (const assist of [1,2]) {
  const r = road(assist,62), p = r.player;
  for (let i=0;i<90;i++) r.step(dt,{go:true});
  assert(Math.abs(p.vy)<1e-10);
  assert(Math.abs(p.yawRate)<1e-10);
  const angle = p.yaw + Math.atan2(r.sample.dz,r.sample.dx);
  for (let i=0;i<4;i++) r.step(dt,{right:true});
  const peak=p.steer;
  r.step(dt,{});
  assert(p.steer>0 && p.steer<peak);
  for (let i=0;i<60;i++) r.step(dt,{});
  const turn = p.yaw + Math.atan2(r.sample.dz,r.sample.dx) - angle;
  assert(turn>0 && turn<0.015);
  console.log("High-speed tap",assist,(turn*180/Math.PI).toFixed(3),"deg");
  for (let i=0;i<22;i++) r.step(dt,{left:true});
  const before = p.steer;
  r.step(dt,{right:true});
  assert(p.steer>before && p.steer<0);
}

// A repeatable slalom with identical control changes on physics ticks.
function slalom(fps) {
  const r = road(1,28), p = r.player;
  let n=0, lo=0, hi=0;
  for (let i=0;i<4*fps;i++) r.frame(1/fps, step=>{
    r.step(step,{tilt:0.22*Math.cos(n*dt*Math.PI*2),go:true,throttle:0.32});
    lo=Math.min(lo,p.yawRate);
    hi=Math.max(hi,p.yawRate);
    n++;
  });
  assert(n===360 && lo< -0.1 && hi>0.1 && r.lastImpact<0);
  return [p.s,p.lat,p.v,p.yaw,lo,hi];
}
const reference=slalom(60);
for (const fps of [30,120]) assert.deepEqual(slalom(fps),reference);
console.log("Slalom 30/60/120", reference.map(v=>v.toFixed(3)));
const stall=road(1,0);
stall.frame(0.9, step=>stall.step(step,{go:true}));
assert(stall.t>=0.14 && stall.t<=0.15);
// Stop without holding the pedal long enough to select reverse.
for(let i=0;i<50;i++) stall.step(dt,{stop:true,right:true});
for(let i=0;i<550;i++) stall.step(dt,{});
assert(stall.player.v===0 && Math.abs(stall.player.vy)<0.001 && Math.abs(stall.player.yawRate)<0.001);

function trail(weather) {
  const r=road(1,44,weather), p=r.player;
  let abs=false;
  for(let i=0;i<50;i++) {
    r.step(dt,{tilt:0.3,stop:true,pressure:1-i/70});
    abs ||= p.abs;
  }
  assert(abs && p.yaw>0 && p.lat>0 && !p.lockup && !r.hit);
  console.log("Trail braking",weather,p.v.toFixed(2),"m/s",p.lat.toFixed(2),"m");
  return p.v;
}
assert(trail(0)<trail(2));
for (const assist of [1,2]) {
  const r=road(assist,28), p=r.player;
  Object.assign(p,{vy:-3,yawRate:0.6});
  let esc=false;
  for(let i=0;i<45;i++) {
    r.step(dt,{tilt:i<18 ? -0.3 : 0});
    esc ||= p.esc;
  }
  assert.equal(esc,assist===1);
  assert(Math.abs(p.vy)<0.1 && Math.abs(p.yawRate)<0.02 && !r.hit);
  console.log("Countersteer",assist,p.vy.toFixed(3),"m/s",p.yawRate.toFixed(3),"rad/s");
}
// Mirror-image contacts at identical initial energy. The impulse
// changes velocities and rotation rate, never the pose angle itself.
for (const side of [-1,1]) {
  const r=road(1,40), p=r.player;
  Object.assign(p,{s:2600,lat:side*(tr.at(2600).w-1.3),yaw:side*0.4});
  const heading = () => p.yaw+Math.atan2(r.sample.dz,r.sample.dx);
  const h=heading();
  r.step(dt,{});
  assert(r.hit && Math.abs(heading()-h)<1e-6 && p.yawRate*side<0);
  assert(p.v**2+p.vy**2+AP.vehicle.car.inertia*p.yawRate**2<40**2);
  console.log("Wall",side,p.v.toFixed(2),"m/s",p.yawRate.toFixed(2),"rad/s");
}

// Matteotti: the simulated driver must slow progressively, negotiate the
// ten-metre radius and release the brake without a barrier correction.
const hairpin = road(0,0);
let partial=0, peakError=0, ticks=0;
for(let i=0;i<1400 && hairpin.player.s<310;i++) {
  hairpin.step(dt,{go:true});
  const p=hairpin.player;
  if(p.pressure>0 && p.pressure<1) partial++;
  if(p.s>=275 && p.s<310) {
    ticks++;
    peakError=Math.max(peakError,Math.abs(p.lat));
  }
}
assert(hairpin.player.s>=310 && partial>15 && !hairpin.penalty && hairpin.lastImpact<0);
assert(peakError<1);
console.log("Matteotti", (ticks*dt).toFixed(2),"s",peakError.toFixed(2),"m peak error");

// The understeer setting: a full key under braking turns tighter at each lower level.
const braking = understeer => {
  const r=new AP.Session(tr,{assist:1,weather:0,mode:0,understeer}), p=r.player;
  Object.assign(p,{s:0,pit:-1,outLap:0,v:50,lat:0});
  for(let i=0;i<40;i++) r.step(dt,{stop:true,right:true});
  assert(r.lastImpact<0 && Math.abs(p.slide)<0.15);
  return p.v/p.yawRate;
};
const radii=[0,1,2].map(braking);
assert(radii[0]<radii[1]*0.95 && radii[1]<radii[2]*0.92);
assert.equal(braking(undefined),radii[AP.vehicle.stockUndersteer]);
console.log("Understeer levels, radius (m)",radii.map(x=>x.toFixed(0)).join(" "));

// Full power after a turn: in Sport TC and stability braking arrest
// the slide. Expert has neither: the car countersteers and eases the throttle instead.
const slide = assist => {
  const r=road(assist,30);
  r.player.s=30;
  for(let i=0;i<70;i++) r.step(dt,{go:true,right:i<30});
  assert(r.lastImpact<0);
  return Math.abs(r.player.slide);
};
const sport=slide(1), expert=slide(2);
assert(sport<0.08 && expert<0.25);
console.log("Power slide (rad)",sport.toFixed(3),expert.toFixed(3));

// Open asphalt, so a barrier cannot end the manoeuvre. Sport forgives a turn that
// is released in time, but a key held at full lock takes the car round.
const open={L:1e9,at:s=>({s,i:0,x:s,z:0,dx:1,dz:0,y:0,grade:0,k:0,w:1e8}),
  ground:(i,x,z,hit)=>Object.assign(hit,{base:0,height:0,debris:0}),wallDistance:()=>1e8};
function rotation(assist,kmh,seconds,key) {
  const r=road(assist,kmh/3.6), p=r.player;
  Object.assign(r,{tr:open,updateDrs(){}});
  p.heat=90;
  let peak=0;
  for(let i=0;i<seconds/dt;i++) {
    r.sample=open.at(p.s);
    p.s=AP.vehicle.advance(r,p,dt,key(i*dt));
    if(Math.hypot(p.v,p.vy)>8) peak=Math.max(peak,Math.abs(p.slide));
  }
  return [peak,Math.abs(p.slide)];
}
for(const kmh of [60,80,110,150,200]) {
  const [caught,settled]=rotation(1,kmh,4,t=>({go:true,right:t<1}));
  assert(caught<0.25 && settled<0.05,"Sport must recover a released turn at "+kmh);
  assert(rotation(1,kmh,4,()=>({go:true,tilt:0.6}))[0]<0.1);
  assert(rotation(1,kmh,4,()=>({go:true,tilt:1}))[0]<0.15,"Phone steering stays assisted at "+kmh);
}
const spun=rotation(1,200,4,()=>({right:true}))[0], power=rotation(1,150,4,()=>({go:true,right:true}))[0];
assert(spun>1.2 && power>1.2);
console.log("Full lock held (rad)",spun.toFixed(2),"lifting at 200 km/h",power.toFixed(2),"on power at 150 km/h");

// A stationary car can back away from the wall without a reset.
const trapped=road(1,0);
Object.assign(trapped.player,{s:2600,lat:2.4,yaw:Math.PI/2});
for(let i=0;i<45;i++) trapped.step(dt,{stop:true});
assert(!trapped.player.reverse);
for(let i=0;i<110;i++) trapped.step(dt,{stop:true,left:true});
assert(trapped.player.reverse>0 && trapped.player.lat<1 && !trapped.penalty);
for(let i=0;i<30;i++) trapped.step(dt,{});
assert.equal(trapped.player.reverse,0);

// A continuous press keeps backing up well past the old 2.1 s timeout.
for(const assist of [0,1,2]) {
  const r=road(assist,0);
  r.player.s=2600;
  for(let i=0;i<600;i++) r.step(dt,{stop:true});
  assert(r.player.reverse>2 && r.player.s<2587);
  for(let i=0;i<30;i++) r.step(dt,{});
  assert(!r.player.reverse && !r.player.heldBrake);
}

// Already steering at a shallow angle to either wall, before pressing brake.
for (const assist of [0,1,2]) for (const side of [-1,1]) {
  const r=road(assist,0), p=r.player;
  Object.assign(p,{s:2600,lat:side*3.25,yaw:side*0.15,steer:side});
  for(let i=0;i<120;i++) r.step(dt,{stop:true,tilt:side});
  assert(p.reverse>2 && p.s<2599 && p.delta*side>0.5);
  for(let i=0;i<30;i++) r.step(dt,{go:true,tilt:side});
  assert(!p.reverse && !p.heldBrake);
}

// Piazza Arringo. The assisted driver brakes before the narrow passage.
// In manual modes a full-throttle pursuit of the bend runs into the steps.
for (const assist of [0,1,2]) {
  const r=road(assist,46), p=r.player;
  Object.assign(p,{s:3220,drs:2,drsAt:3220,flap:1});
  let braking=0;
  for(let i=0;i<540 && p.s<3327 && r.lastImpact<0;i++) {
    const q=r.sample, d=Math.max(6,p.v*0.36), a=tr.at(p.s+d);
    const bearing=Math.atan2(a.z-q.z-q.dx*p.lat,a.x-q.x+q.dz*p.lat)-p.yaw-Math.atan2(q.dz,q.dx);
    const tilt=Math.atan(2*AP.vehicle.wheelbase*Math.sin(bearing)/d)/AP.vehicle.steeringRange(p.v);
    r.step(dt,{go:true,tilt:assist ? tilt : 0});
    if (p.brakes && !braking) {
      braking=p.s;
      assert(!p.drs);
    }
  }
  assert(!p.drs && !p.flap);
  if (!assist) assert(braking>3220 && braking<3280 && p.s>=3327 && r.lastImpact<0);
  else assert(!braking && r.lastImpact>0 && p.lat>0 && p.s>3299 && p.s<3309);
}
