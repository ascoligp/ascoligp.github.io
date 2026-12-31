// Virtual phone lab. A simulated driver with human reaction time holds a simulated phone
// and drives the real Session. Run: node tools/phone/lab.cjs [--laps 2] [--seeds 4] [--understeer 0|1|2]
const root = process.env.LAB_SOURCE || require("node:path").resolve(__dirname, "../../src");
for (const name of ["simulation/track", "simulation/field", "simulation/vehicle", "simulation/engine", "ui/steer"]) {
  const file = root + "/" + name + ".js";
  if (name !== "simulation/vehicle" || require("node:fs").existsSync(file)) require(file);
}
const { clamp, mod, lerp } = AP;
const tr = AP.trackFrom(require("../../public/geo/track.json"));
const arg = (name, value) => {
  const i = process.argv.indexOf("--" + name);
  return i < 0 ? value : Number(process.argv[i + 1]);
};
const LAPS = arg("laps", 1), SEEDS = arg("seeds", 1), weather = process.argv.includes("--wet") ? 2 : 0;
const understeer = arg("understeer", undefined);
const orientation = require("./pose.cjs");

function random(seed) {
  let a = seed >>> 0;
  const uniform = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = () => Math.sqrt(-2 * Math.log(1 - uniform())) * Math.cos(2 * Math.PI * uniform());
  return { uniform, normal };
}
// Ornstein-Uhlenbeck noise: a value that wanders around zero with the given spread and memory.
function wander(rnd, sigma, tau) {
  let x = sigma * rnd.normal();
  return (dt) => (x += (-x / tau) * dt + sigma * Math.sqrt((2 * dt) / tau) * rnd.normal());
}

// Predict the position at the end of the reaction delay using current
// velocity and yaw rate. No future state of the simulation is available.
function pursuit(run, line, human, digital) {
  const p = run.player, q = run.sample, pit = p.pit >= 0;
  const path = pit ? tr.pit : tr;
  const v = p.v, delay = human.delay + human.lag;
  const heading = Math.atan2(q.dz,q.dx) + p.yaw;
  const mid = heading + p.yawRate*delay/2 + p.slide;
  const x = q.x - p.lat*q.dz + v*delay*Math.cos(mid);
  const z = q.z + p.lat*q.dx + v*delay*Math.sin(mid);
  const a = path.at(q.s + v*delay + clamp(v*human.preview, 7, 45));
  const lat = pit ? 0 : line[a.i]*human.line;
  const tx = a.x - lat*a.dz - x, tz = a.z + lat*a.dx - z;
  const angle = Math.atan2(tz, tx) - heading - p.yawRate*delay;
  const k = 2*Math.sin(angle)/Math.max(4,Math.hypot(tx,tz));
  if (!run.cfg.assist) return AP.vehicle ? clamp((lat-p.lane)*0.45,-1,1) : (lat-p.lat)*0.12;
  // An analog input asks for a curvature, a key for a rack angle.
  if (AP.vehicle?.analogRange && (!digital || run.cfg.assist === 2))
    return k/AP.vehicle.analogRange(v,run.grip(p)*(1-AP.vehicle.car.wetLoss*run.water));
  if (AP.vehicle) return Math.atan(AP.vehicle.wheelbase*k)/AP.vehicle.steeringRange(v);
  // Pre-overhaul rack commanded curvature directly.
  const peak = (17.5+Math.min(11,0.005*v*v))*run.grip(p)*(1-0.28*run.water);
  return k/Math.min(0.145, peak/Math.max(1,v*v));
}

// Reaction time and hand lag in seconds, seconds of road the driver looks ahead, share of the
// racing line used, hand error, and share of the speed limit the driver dares.
const HUMAN = { delay: 0.16, lag: 0.06, preview: 0.65, line: 0.35, noise: 0.03, margin: arg("pace", 0.84) };

// One session with one input device. Returns the measurements of the flying laps.
function drive(device, assist, seed, human = HUMAN) {
  const rnd = random(seed * 7919 + assist * 104729 + 17);
  const run = new AP.Session(tr, { mode: 0, weather, assist, gearbox: +(assist===2), understeer });
  const line = AP.racingLine(tr), p = run.player, key = {};
  const input = device.create(rnd, key, p);
  const queue = [];
  let hand = 0, basePenalty = 0, t = 0, impacts = 0, lastImpact = run.lastImpact, err = 0, work = 0, n = 0;
  let reversals = 0, lastSign = 0, lastSteer = 0, extreme = 0, metres = 0;
  const dt = 1 / 90, limit = 230 * (LAPS + 1);
  while (run.lapTimes.length < LAPS && t < limit) {
    const q = run.sample;
    const want = pursuit(run, line, human, device===buttons);
    const pit = p.pit >= 0, path = pit ? tr.pit : tr;
    const profile = pit ? run.pitSpeed : run.speedLimit;
    const cap = profile[path.at(q.s + p.v*0.39).i]*Math.sqrt(run.grip(p))*human.margin;
    const go = assist === 0 || p.v < cap;
    queue.push({ t, u: clamp(want,-1,1), go, stop: !go && p.v>cap+1,
      throttle: assist===2 ? clamp(0.69+0.006*p.v-0.22*Math.abs(want)-0.25*run.water,0.25,1) : 1,
      pressure: clamp((p.v-cap)*0.2,0.24,assist===2 ? 0.64-0.2*run.water : 1) });
    while (queue.length > 1 && queue[1].t <= t - human.delay) queue.shift();
    const seen = queue[0].t <= t - human.delay ? queue[0] : { u: 0, go: true, stop: false };
    hand = lerp(hand, seen.u * (1 + human.noise * rnd.normal()), 1 - Math.exp(-dt / human.lag));
    key.go = seen.go;
    key.stop = seen.stop;
    key.pressure = seen.pressure;
    key.throttle = seen.throttle;
    if (assist===2 && !run.onLimiter) {
      if (run.revs()>0.98) run.shift(1);
      else if (p.gear>1 && p.v*3.6 < AP.gearTops[p.gear-2]*0.92) run.shift(-1);
    }
    const timed = !p.outLap;
    if (!timed) basePenalty = run.penalty;
    input(t, dt, clamp(hand, -1, 1), key);
    run.step(dt, key);
    t += dt;
    if (run.lastImpact !== lastImpact) {
      lastImpact = run.lastImpact;
      if (timed) impacts++;
    }
    if (timed) {
      err += (p.lat - line[q.i] * human.line) ** 2;
      work += Math.abs(p.steer - lastSteer);
      // Count meaningful reversals of the normalized rack, ignoring tremor.
      const change = p.steer-extreme;
      if (Math.abs(change)>0.05 || change*lastSign>0) {
        if (change*lastSign<0) reversals++;
        lastSign = Math.sign(change);
        extreme = p.steer;
      }
      metres += p.v * dt;
      n++;
    }
    lastSteer = p.steer;

  }
  const laps = run.lapTimes;
  return {
    done: laps.length === LAPS,
    lap: laps.length ? laps.reduce((a, b) => a + b, 0) / laps.length : NaN,
    impacts: impacts / Math.max(1, laps.length),
    penalty: (run.penalty-basePenalty) / Math.max(1, laps.length),
    error: Math.sqrt(err / Math.max(1, n)),
    work: (work / Math.max(1, metres)) * 1000,
    reversals: (reversals / Math.max(1, metres)) * 1000,
  };
}

// Digital steering buttons with taps of at least 55 ms.
const buttons = {
  name: "buttons",
  create(rnd, key, p) {
    let next = 0, debt = 0;
    return (t, dt, u) => {
      // Integrate the actual rack response, not the binary key state.
      debt = clamp(debt + (u - p.steer)*dt, -0.07, 0.07);
      if (t < next) return;
      next = t + 0.055;
      const ask = u + debt*6;
      key.left = ask < -0.06 && p.steer > ask;
      key.right = ask > 0.06 && p.steer < ask;
    };
  },
};
// The wanted steering with no device in between: the best a driver with this reaction time can do.
const ideal = { name: "ideal analog", create: (rnd, key) => (t, dt, u) => (key.tilt = u) };

// A phone held as a wheel. `pitch` is the lean back in degrees, `bias` the angle the driver
// holds when they believe the phone is level. `pipeline.start(e)` receives the first sensor
// sample and returns the function that turns each later sample into a steering value. The
// driver knows the static response around the neutral point and turns the phone to the angle
// that gives the wanted steering. On top come 0.3° of tremor, 1.5° of slow drift, 4° of nodding and
// 0.15° of sensor noise.
function tilt(name, pitch, pipeline, bias = 4) {
  return {
    name,
    create(rnd, key) {
      const tremor = wander(rnd, 0.3, 0.05), drift = wander(rnd, 1.5, 8), nod = wander(rnd, 4, 10);
      const offset = bias * (rnd.uniform() < 0.5 ? -1 : 1);
      const pose = (lean, wheel, noise = 0) => orientation(lean, wheel, noise, rnd.normal);
      const probe = pipeline.start(pose(pitch, offset)), zero = probe(pose(pitch, offset), 1);
      // Settled response for each half degree away from the pose at the start.
      const table = [];
      for (let a = 0; a <= 70; a += 0.5) {
        let out = 0;
        for (let i = 0; i < 40; i++) out = probe(pose(pitch, offset + a), 1 / 60);
        table.push(out - zero);
      }
      const angle = (u) => {
        const i = table.findIndex((v) => v >= Math.abs(u) - 1e-6);
        if (i <= 0) return i ? Math.sign(u) * 70 : 0;
        return Math.sign(u) * 0.5 * (i - 1 + (Math.abs(u) - table[i - 1]) / (table[i] - table[i - 1]));
      };
      const read = pipeline.start(pose(pitch, offset));
      let next = 0;
      return (t, dt, u) => {
        const shake = tremor(dt), slow = drift(dt), lean = pitch + nod(dt);
        if (t < next) return;
        next += 1 / 60;
        key.tilt = read(pose(lean, offset + slow + shake + angle(u), 0.15), 1 / 60);
      };
    },
  };
}

// Tilt steering as the game runs it: the hold during the countdown becomes straight ahead.
const fresh = (sensitivity) => ({
  start(e) {
    const t = AP.tilt();
    for (let i = 0; i < 30; i++) t.sample(e.beta, e.gamma, 90, 1 / 60);
    t.centre();
    return (e, dt) => (t.sample(e.beta, e.gamma, 90, dt), t.steer(sensitivity));
  },
});
// The touch strip, 157 px from the centre to either end on a 844 px wide phone. The thumb
// shakes by 1.5 px and the driver misjudges the centre by 8 px.
const strip = {
  name: "strip",
  create(rnd, key) {
    const shake = wander(rnd, 1.5, 0.05), half = 157, miss = 8 * (rnd.uniform() < 0.5 ? -1 : 1);
    const table = [];
    for (let px = 0; px <= half; px++) table.push(AP.strip(px / half));
    const place = (u) => {
      const i = table.findIndex((v) => v >= Math.abs(u) - 1e-6);
      return Math.sign(u) * (i < 0 ? half : i);
    };
    return (t, dt, u) => (key.tilt = AP.strip(clamp(Math.round(miss + shake(dt) + place(u)) / half, -1, 1)));
  },
};
const devices = [ideal, buttons, strip, tilt("tilt, flat 25°", 25, fresh(1)), tilt("tilt, 55°", 55, fresh(1)),
  tilt("tilt, upright 85°", 85, fresh(1)), tilt("tilt, lying 100°", 100, fresh(1)),
  tilt("tilt, 55°, 10° off level", 55, fresh(1), 10), tilt("tilt, 55°, low", 55, fresh(0)), tilt("tilt, 55°, high", 55, fresh(2))];
const names = ["Assistita", "Sport", "Esperta"];
const pad = (v, n) => String(v).padStart(n);
for (const assist of [0, 1, 2]) {
  console.log("\n" + names[assist]);
  console.log("device".padEnd(26) + "  done   lap s  hits/lap  pen s/lap  line m  steer work  reversals/km");
  for (const device of devices) {
    if (process.argv.includes("--quick") && ![0,1,2,4].includes(devices.indexOf(device))) continue;
    const runs = [];
    for (let seed = 1; seed <= SEEDS; seed++) runs.push(drive(device, assist, seed));
    const finished = runs.filter(r=>r.done);
    if (!finished.length) {
      console.log(device.name.padEnd(26) + pad("0/"+SEEDS,6) + "     DNF");
      continue;
    }
    const mean = (k) => finished.reduce((a,r)=>a+r[k],0)/finished.length;
    console.log(device.name.padEnd(26) + pad(runs.filter((r) => r.done).length + "/" + SEEDS, 6) +
      pad(mean("lap").toFixed(1), 8) + pad(mean("impacts").toFixed(1), 10) + pad(mean("penalty").toFixed(1), 11) +
      pad(mean("error").toFixed(2), 8) + pad(mean("work").toFixed(1), 12) + pad(mean("reversals").toFixed(1), 14));
  }
}
