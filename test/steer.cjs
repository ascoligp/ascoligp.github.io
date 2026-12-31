const assert = require("node:assert/strict");
for (const name of ["track", "field", "vehicle", "engine"]) require("../src/simulation/" + name + ".js");
require("../src/ui/steer.js");
const orientation = require("../tools/phone/pose.cjs");

// The same turn of the phone reads the same, flat, upright or leaning past vertical.
for (const pitch of [25, 55, 85, 100])
  for (const turn of [12, -30]) {
    const e = orientation(pitch, turn);
    assert(Math.abs(AP.wheel(e.beta, e.gamma, 90) - turn) < 0.01, "pitch " + pitch + ", turn " + turn);
  }

// A phone held 9° off level during the countdown drives straight. From there, 26° is full
// lock at medium sensitivity and a smaller angle steers less at low sensitivity than at high.
const sensor = AP.tilt();
const hold = (turn) => {
  const e = orientation(55, turn);
  for (let i = 0; i < 60; i++) sensor.sample(e.beta, e.gamma, 90, 1 / 60);
};
hold(9);
sensor.centre();
assert.equal(sensor.steer(1), 0);
hold(9 + 26);
assert.equal(sensor.steer(1), 1);
hold(9 - 13);
assert(sensor.steer(1) < -0.2 && sensor.steer(1) > -0.6);
assert(sensor.steer(0) > sensor.steer(1) && sensor.steer(1) > sensor.steer(2));

// The strip is at rest under a thumb on its centre and at full lock before either end.
assert.equal(AP.strip(0.05), 0);
assert.equal(AP.strip(-0.75), -1);
assert(AP.strip(0.4) > 0.3 && AP.strip(0.4) < 0.6);
console.log("Tilt and strip steering OK");

const readPad = AP.gamepad(), shifts = [];
const device = { mapping:"standard", axes:[0.05],
  buttons:Array.from({length:8},()=>({pressed:false,value:0})) };
const input = () => readPad(device,{},d=>shifts.push(d));
assert.deepEqual(input(),{});
device.axes[0]=-0.5;
device.buttons[7].value=0.63;
device.buttons[5].pressed=true;
const sample=input();
assert(sample.go && sample.throttle===0.63 && sample.tilt<0);
input();
assert.deepEqual(shifts,[1]);
assert.deepEqual(readPad(null,{},()=>{}),{});
console.log("Gamepad stick, trigger, paddle edge and disconnect OK");
// A trigger with the stick at rest is still an analog input. A held phone keeps steering.
device.axes[0]=0;
assert.equal(readPad(device,{},()=>{}).tilt,0);
assert.equal(readPad(device,{tilt:0.4},()=>{}).tilt,0.4);

// Half a turn of the phone with the throttle button, which is all or nothing: the driver of a
// screen reacts late, so the car itself must catch the rear. Keys get the same help in Expert too.
const tr = AP.trackFrom(require("../public/geo/track.json"));
const { steeringRange, analogRange } = AP.vehicle;
for (const [v, tilt] of [[17, 0.5], [22, 0.75], [28, 1]]) {
  const run = new AP.Session(tr, { mode:0, assist:1 }), p = run.player;
  Object.assign(p, { s:2600, pit:-1, outLap:0, v, lat:-2 });
  let slide = 0, turn = 0;
  for (let i = 0; i < 150 && run.lastImpact < 0; i++) {
    run.step(1/90, { go:true, tilt:i < 45 ? tilt : 0 });
    slide = Math.max(slide, Math.abs(p.slide));
    turn = Math.max(turn, p.yaw);
  }
  // 0.51, 0.77 and 0.74 rad before the car countersteered.
  assert(turn > 0.2 && slide < 0.3, "at " + v + " m/s it slides " + slide.toFixed(2) + " rad");
}
// Even with the rear sliding, Expert must apply exactly the driver's
// steering and throttle for both a stick and the steering strip.
for (const tilt of [0,0.65,-0.65]) {
  const expert = new AP.Session(tr,{mode:0,assist:2}), p = expert.player;
  Object.assign(p,{s:2600,pit:-1,outLap:0,v:25,yawRate:0.6,slipR:0.24});
  expert.step(1/90,{tilt,go:true,throttle:0.9});
  assert.equal(p.delta,steeringRange(25)*p.steer);
  assert.equal(p.throttle,0.9);
}
const keyed = new AP.Session(tr, { mode:0, assist:2 });
Object.assign(keyed.player, { s:2600, pit:-1, outLap:0, v:40 });
keyed.step(1/90, { right:true });
assert(!keyed.player.analog && keyed.player.steer > 0);
// Holding a key never points the front wheels far beyond the grip of the tyres.
for (let i = 0; i < 40; i++) {
  keyed.step(1/90, { right:true });
  const p = keyed.player;
  assert(Math.abs(p.delta) < 0.16 + Math.abs(Math.atan2(p.vy + AP.vehicle.car.front*p.yawRate, p.v)));
}
// An analog input takes the rack back at once.
keyed.step(1/90, { tilt:0 });
assert(!keyed.player.keyed && keyed.player.analog);
assert(analogRange(60,1) < analogRange(20,1) && analogRange(20,0.7) < analogRange(20,1));
console.log("Analog steering holds the rear at full throttle OK");
