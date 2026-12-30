const assert = require("node:assert/strict");
for (const name of ["track","field","vehicle","engine"]) require("../src/simulation/"+name+".js");
const tr = AP.trackFrom(require("../public/geo/track.json")), dt=1/90;
function race(qualifying=false) {
  const run=new AP.Session(tr,{mode:1,damage:2,assist:2,weather:0,laps:6,qualifying},qualifying?null:AP.grid.map(p=>p.id));
  run.t=100;
  for (const [i,p] of run.cars.entries())
    Object.assign(p,{pit:-1,lat:0,outLap:0,s:1500+30*i,v:26});
  return run;
}
function review(run) {
  run.t+=0.12;
  AP.flags.review(run);
}
// Yellow wraps through the timing line, closes DRS and restricts passing
// until the entire car clears the incident. Passing the wreck is legal.
{
  const run=race(), p=run.player, [hazard,b]=run.rivals;
  Object.assign(p,{s:tr.L-35,v:56,drs:2});
  Object.assign(hazard,{s:30,v:11,cautionUntil:104});
  b.s=tr.L-19;
  run.step(dt,{go:true});
  assert.equal(run.flag,"yellow");
  assert(p.brakes && p.drs===0 && b.yellow===1 && !b.passing);
  p.s=tr.L-8;
  review(run);
  assert.equal(run.penalty,5);
  review(run);
  assert.equal(run.penalty,5);
  p.s=tr.L+60;
  review(run);
  assert.equal(run.flag,"green");
  run.t+=2.1;
  review(run);
  assert.equal(run.flag,"");
}
{
  const run=race(true), [hazard,b]=run.rivals;
  Object.assign(hazard,{s:500,v:0,cautionUntil:105});
  run.player.s=440; b.s=460;
  review(run);
  assert.equal(run.player.yellow,2);
  assert(run.invalid && b.invalidLap);
  for (const p of [run.player,b]) {
    p.s=tr.L;
    run.timing(p);
    assert.equal(p.best,Infinity);
  }
}
// Only a car about to lap you, or a hot lap behind an out lap, gets blue.
for (const quali of [false,true]) {
  const run=race(quali), p=run.player, b=run.rivals[0];
  Object.assign(p,{s:400,v:26});
  Object.assign(b,{s:375,v:35});
  review(run);
  assert.equal(run.flag,"");
  if (quali) p.outLap=tr.L;
  else b.s+=tr.L;
  review(run);
  assert.equal(run.flag,"blue");
  assert.equal(p.blue,b);
  b.s+=38;
  review(run);
  assert.equal(run.flag,"");
}
for (const quali of [false,true]) {
  const run=race(quali), p=run.player, [wreck,leader]=run.rivals;
  Object.assign(p,{s:2*tr.L+75,completed:2,damage:0.25,broken:AP.breakage.bit.wingR,best:103});
  Object.assign(leader,{s:2*tr.L+100,completed:2});
  Object.assign(wreck,{s:2*tr.L+82,completed:2});
  run.penalty=2;
  run.contact(wreck,[1,0.3,1.5],[-1,0,0],70,2);
  run.step(dt,{});
  assert.equal(run.flag,"red");
  assert(run.red && wreck.out && !run.red.order.includes(wreck));
  assert(run.chooseTyre(1));
  for (let i=0;i<810;i++) run.step(dt,{go:true});
  assert(!run.red && run.flag==="green" && p.v===0);
  assert.equal(p.best,103);
  assert.equal(p.completed,2);
  assert.equal(run.penalty,2);
  assert(!p.damage && !p.broken && p.compound===1);
  if(quali) {
    assert.equal(run.t,100);
    assert(run.cars.every(c=>c===wreck || c.pit===AP.pitRules.stop(c.id) && c.outLap));
  } else {
    assert(Math.abs(run.t-109)<1e-6);
    assert.equal(run.position,2);
    assert.equal(leader.s,2*tr.L+AP.grid[0].s);
    assert.equal(p.s,2*tr.L+AP.grid[1].s);
    assert.equal(new Set(run.cars.filter(c=>!c.out).map(c=>c.s)).size,11);
  }
  for(let i=0;i<90;i++) run.step(dt,{go:true});
  assert(p.v>0);
}
console.log("Yellow, green, blue, qualifying interruption and standing restart OK");
