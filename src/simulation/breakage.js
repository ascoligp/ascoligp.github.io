// Parts of the car that break in an impact, and what the car loses with them. One bit per part in `car.broken`.
// body.js shows how the bodywork bends. This file decides what snaps, and chassis.js applies the result to the forces.
// Closing speeds in m/s and car coordinates as in Session.contact: x to the right, y up, z to the rear.
(function ({ clamp }) {
  // Pairs are left then right. The arms follow the wheels of chassis.js: left front, left rear, right front, right rear.
  const names = ["endplateL", "endplateR", "wingL", "wingR", "nose", "rearWing", "armLF", "armLR", "armRF", "armRR",
    "shaftL", "shaftR", "floorL", "floorR", "wheelLF", "wheelLR", "wheelRF", "wheelRR"];
  const bit = Object.fromEntries(names.map((name, i) => [name, 1 << i]));
  const arms = bit.armLF | bit.armLR | bit.armRF | bit.armRR, shafts = bit.shaftL | bit.shaftR,
    wheels = bit.wheelLF | bit.wheelLR | bit.wheelRF | bit.wheelRR;
  // Closing speed against a wall that breaks each part. `any` counts the whole speed, `side` and `end` its
  // component across and along the car.
  const limit = {
    endplate: { any: 6 }, wing: { any: 11 }, nose: { end: 14 }, rearWing: { end: 10 }, floor: { side: 10 },
    frontArm: { side: 15, any: 22 }, rearArm: { side: 14, any: 22 }, shaft: { side: 16, any: 25 },
    // Tethers hold a wheel up to about 15 kJ, the FIA minimum: some 35 m/s for 25 kg.
    wheel: { side: 30, any: 35 },
  };
  const partial = 1.35, // stronger parts with partial damage, and drive shafts and tethers that never break
    shared = 0.6; // two cars share the energy that a wall gives back to one
  // Share of the downforce lost with a part and where it acts, metres ahead of the centre of mass. `drag` is
  // the change in aerodynamic drag, `repair` the seconds that a pit stop takes to replace it.
  const loss = {
    endplateL: { aero: 0.03, x: 2.3, repair: 1 }, endplateR: { aero: 0.03, x: 2.3, repair: 1 },
    wingL: { aero: 0.1, x: 2.3, drag: 0.03, repair: 1 }, wingR: { aero: 0.1, x: 2.3, drag: 0.03, repair: 1 },
    nose: { aero: 0.01, x: 2.3, drag: 0.1, repair: 1 }, rearWing: { aero: 0.3, x: -2.1, drag: -0.2, repair: 3 },
    floorL: { aero: 0.07, x: 0, drag: 0.04, repair: 1 }, floorR: { aero: 0.07, x: 0, drag: 0.04, repair: 1 },
    armLF: { repair: 3 }, armLR: { repair: 3 }, armRF: { repair: 3 }, armRR: { repair: 3 },
    shaftL: { repair: 3 }, shaftR: { repair: 3 },
    wheelLF: { repair: 1 }, wheelLR: { repair: 1 }, wheelRF: { repair: 1 }, wheelRR: { repair: 1 },
  };
  const front = 1.658, base = 3.34; // front axle to the centre of mass and wheelbase, as in vehicle.js

  // Parts that a contact breaks on an intact car. `level` is the damage setting: 0.5 partial, 1 realistic.
  function parts([px, , pz], [nx, , nz], speed, half = Infinity, level = 1) {
    const size = Math.hypot(nx, nz);
    if (!(size > 1e-6) || !(speed > 0) || !(level > 0)) return 0;
    const wall = !Number.isFinite(half);
    const any = shock(speed, half) / (level < 1 ? partial : 1);
    const side = any * Math.abs(nx) / size, end = any * Math.abs(nz) / size;
    const over = (rule) => any > rule.any || side > rule.side || end > rule.end;
    // A flat contact with a wall takes the whole width of the car. The face of another car takes what it covers.
    const flat = end > 0.9 * any, flank = !flat && side > 0.9 * any;
    const covers = (s) => (flat && !wall ? s * px + half > 0.3 : flat || s * px > 0);
    // Stretch of the flank that touches, for the wheels.
    const reaches = (z) => (flank && !wall ? Math.abs(z - pz) < half + 0.36 : z * pz > 0 && Math.abs(pz) > 1.6);
    const ahead = pz < -1.6 && !(flank && !wall), behind = pz > 1.6 && !(flank && !wall);
    let mask = 0;
    for (const [s, name] of [[-1, "L"], [1, "R"]]) {
      if (!covers(s)) continue;
      if (ahead && over(limit.endplate)) mask |= bit["endplate" + name];
      if (ahead && over(limit.wing)) mask |= bit["wing" + name];
      if (over(limit.floor)) mask |= bit["floor" + name];
      if (reaches(-1.66) && over(limit.frontArm)) mask |= bit["arm" + name + "F"];
      if (reaches(1.68) && over(limit.rearArm)) mask |= bit["arm" + name + "R"];
      if (level === 1 && reaches(1.68) && over(limit.shaft)) mask |= bit["shaft" + name];
      for (const [end, z] of [["F", -1.66], ["R", 1.68]])
        if (level === 1 && reaches(z) && over(limit.wheel)) mask |= bit["wheel" + name + end];
    }
    // The front wing hangs from the nose: they go together.
    if (ahead && over(limit.nose)) mask |= bit.nose | bit.wingL | bit.wingR;
    if (behind && over(limit.rearWing)) mask |= bit.rearWing;
    if (mask & bit.wingL) mask |= bit.endplateL;
    if (mask & bit.wingR) mask |= bit.endplateR;
    return mask;
  }
  // Breaks the parts of `car` and returns the ones that were still whole.
  function strike(car, point, normal, speed, half, level) {
    const fresh = parts(point, normal, speed, half, level) & ~(car.broken || 0);
    car.broken = (car.broken || 0) | fresh;
    return fresh;
  }

  // What is left of the car, for each combination of broken parts.
  const cache = new Map();
  function effects(broken = 0) {
    if (cache.has(broken)) return cache.get(broken);
    const e = { lost: [], drag: 1, repair: 0, axle: 0, arm: [0, 1, 2, 3].map((i) => !!(broken & (bit.armLF << i))),
      drive: [1, 1], drs: !(broken & bit.rearWing) };
    let nose = 0, tail = 0;
    for (const name of names) {
      if (!(broken & bit[name])) continue;
      const { aero = 0, x = 0, drag = 0, repair } = loss[name];
      if (aero) e.lost.push({ aero, x });
      nose += 2 * aero * (x + base - front) / base;
      tail += 2 * aero * (front - x) / base;
      e.drag += drag;
      e.repair += repair;
    }
    // Largest share of its downforce that an axle lost.
    e.axle = clamp(Math.max(nose, tail), 0, 1);
    // The differential passes part of the torque to the wheel that still has a shaft.
    const left = !!(broken & bit.shaftL), right = !!(broken & bit.shaftR);
    if (left || right) e.drive = [left ? 0 : right ? 0.6 : 1, right ? 0 : left ? 0.6 : 1];
    cache.set(broken, e);
    return e;
  }
  // Share of the cornering and braking grip left for the assisted driver. `aero` is the share of the load
  // that comes from downforce at this speed.
  function margin(broken, aero) {
    const e = effects(broken);
    return (1 - aero * e.axle) * (e.arm.includes(true) ? 0.55 : 1);
  }
  // Closing speed against a wall with the same energy. `half` is finite for another car, as in Session.contact.
  const shock = (speed, half) => speed * (Number.isFinite(half) ? shared : 1);
  const terminal = (broken) => !!(broken & (arms | shafts));
  AP.breakage = { shock, names, bit, arms, shafts, wheels, parts, strike, effects, margin, terminal };
})(AP);
