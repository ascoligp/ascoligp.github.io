// Virtual keyboard driver: every input is on or off, as on a PC keyboard.
// It sees the road with a 0.2 s delay and holds or releases a key for at least 0.09 s.
// Run: node tools/keyboard.cjs [--seconds 100] [--seeds 4] [--understeer 0|1|2] [--steer 0|1] [--pedals 0|1] [--wet]
// Set LAB_SOURCE to the src folder of another checkout to compare two versions.
const root = process.env.LAB_SOURCE || require("node:path").resolve(__dirname, "../src");
for (const name of ["track", "field", "vehicle", "engine"]) require(root + "/simulation/" + name + ".js");
const { clamp } = AP, dt = 1/90, DELAY = 18;
const tr = AP.trackFrom(require("../public/geo/track.json")), line = AP.racingLine(tr);
const arg = (name, value) => {
  const i = process.argv.indexOf("--" + name);
  return i < 0 ? value : Number(process.argv[i + 1]);
};
const SECONDS = arg("seconds", 100), SEEDS = arg("seeds", 4), understeer = arg("understeer", 0);
const keySteer = arg("steer", 1), keyPedals = arg("pedals", 1);
const weather = process.argv.includes("--wet") ? 2 : 0;
const random = (a) => () => {
  a = (a + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

function drive(assist, pace, seed) {
  const rnd = random(seed*7919 + assist*31), seen = [];
  const run = new AP.Session(tr, { mode: 0, weather, assist, gearbox: 0, understeer, keySteer, keyPedals }), p = run.player;
  Object.assign(p, { s: 300 + (seed*tr.L/7)%tr.L*0.02, pit: -1, outLap: 0, v: 15, lat: 0 });
  const out = { km: 0, hits: 0, spins: 0, resets: 0 };
  let side = 0, pedal = 1, sideUntil = 0, pedalUntil = 0, last = run.lastImpact, spun = false, stopped = 0;
  for (let t = 0; t < SECONDS; t += dt) {
    const q = run.sample, heading = Math.atan2(q.dz, q.dx) + p.yaw;
    seen.push({ x: q.x - p.lat*q.dz, z: q.z + p.lat*q.dx, heading, course: heading + p.slide, rate: p.yawRate, v: p.v, s: q.s });
    const e = seen.length > DELAY ? seen.shift() : seen[0];
    const aim = tr.at(e.s + e.v*0.2 + clamp(e.v*0.75, 7, 42)), lat = line[aim.i]*0.35;
    const course = e.course + e.rate*0.1;
    const x = aim.x - lat*aim.dz - e.x - Math.cos(course)*e.v*0.2, z = aim.z + lat*aim.dx - e.z - Math.sin(course)*e.v*0.2;
    const turn = Math.atan2(z, x) - e.heading - e.rate*0.2;
    const angle = Math.atan2(Math.sin(turn), Math.cos(turn)) + (rnd() - 0.5)*0.02;
    // Turn faster or slower than now?
    const want = e.v*2*Math.sin(angle)/Math.max(5, Math.hypot(x, z)), gap = want - e.rate;
    if (t >= sideUntil) {
      const next = Math.abs(want) < 0.06 && Math.abs(gap) < 0.1 ? 0 : gap > 0.1 && want > -0.05 ? 1 :
        gap < -0.1 && want < 0.05 ? -1 : Math.abs(gap) > 0.35 ? Math.sign(gap) : 0;
      if (next !== side) { side = next; sideUntil = t + 0.09 + 0.06*rnd(); }
    }
    const limit = run.speedLimit[tr.at(e.s + e.v*0.45).i]*Math.sqrt(run.grip(p))*pace;
    if (t >= pedalUntil) {
      const next = e.v > limit + 1.5 ? -1 : e.v > limit ? 0 : 1;
      if (next !== pedal) { pedal = next; pedalUntil = t + 0.1 + 0.06*rnd(); }
    }
    run.step(dt, { left: side < 0, right: side > 0, go: pedal > 0, stop: pedal < 0 });
    out.km += p.v*dt/1000;
    if (run.lastImpact !== last) { last = run.lastImpact; out.hits++; }
    if (Math.abs(p.slide) > 0.7 && p.v > 3) { if (!spun) out.spins++; spun = true; }
    else if (Math.abs(p.slide) < 0.2) spun = false;
    stopped = p.v < 2 ? stopped + dt : 0;
    if (stopped > 1.5) {
      out.resets++; stopped = 0;
      Object.assign(p, { lat: 0, yaw: 0, vy: 0, yawRate: 0, v: 8, steer: 0, slide: 0, reverse: 0, heldBrake: 0, damage: 0 });
    }
  }
  return out;
}

console.log("mode       pace  hits/km  spins/km  stuck/km  average km/h");
for (const assist of [1, 2]) for (const pace of [0.85, 0.95]) {
  const sum = { km: 0, hits: 0, spins: 0, resets: 0 };
  for (let seed = 1; seed <= SEEDS; seed++) {
    const r = drive(assist, pace, seed);
    for (const k in sum) sum[k] += r[k];
  }
  const per = (k) => (sum[k]/sum.km).toFixed(2).padStart(8);
  console.log(["", "Sport  ", "Esperta"][assist], pace.toFixed(2).padStart(7), per("hits"), per("spins"), " " + per("resets"),
    (sum.km*3600/SECONDS/SEEDS).toFixed(0).padStart(9));
}
