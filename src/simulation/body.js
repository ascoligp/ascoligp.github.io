// Node-beam body shell. The cars still move in track coordinates: this structure only takes the contact events
// of engine.js and field.js and keeps the shape they leave. It is not a soft-body model of the vehicle dynamics.
// Car coordinates in metres, as in render/car.js: x to the right, y up, z to the rear.
(function ({ clamp, smooth }) {
  const tick = 1 / 180, // step of the solver, whatever the frame rate
    reach = 0.6, // longest travel of a contact plane and of a node, metres
    scuff = 2, // closing speed that leaves the body alone, m/s
    crush = 0.011, // travel of the plane per m/s of closing speed
    press = 0.05, release = 0.15, // seconds for the plane to push in and to retreat
    linger = 0.45; // a contact absorbs further hits at the same place for this long
  // Stiffness per relaxation pass, yield strain and, for the parts that snap, the plastic strain that breaks a beam.
  const parts = {
    cell: [1, 0.08], nose: [1, 0.05], wing: [0.6, 0.03, 0.5], floor: [0.8, 0.04], pod: [0.8, 0.05],
    engine: [1, 0.08], tail: [0.7, 0.04, 0.6], tyre: [1, 0.3], arm: [0.9, 0.04, 0.45],
  };
  // Part, x, y and z of the nodes on the bodywork of render/car.js. A node off the centre line has a mirror image.
  // The survival cell with the halo and the roll hoop is rigid and fixed to the car.
  const layout = [
    ["cell", 0.21, 0.33, -1.14], ["cell", 0, 0.58, -1.14], ["cell", 0.32, 0.25, -0.45], ["cell", 0.36, 0.3, 0.32],
    ["cell", 0, 0.62, -0.74], ["cell", 0, 0.97, -0.42], ["cell", 0.29, 0.92, 0.19], ["cell", 0, 1.05, 0.35],
    ["nose", 0, 0.16, -2.65], ["nose", 0.13, 0.2, -2.3], ["nose", 0, 0.31, -2.3],
    ["nose", 0.16, 0.3, -1.75], ["nose", 0, 0.49, -1.75],
    // Front wing: leading and trailing edge of the elements, then the endplate.
    ["wing", 0.42, 0.09, -2.64], ["wing", 0.42, 0.3, -2.2],
    ["wing", 0.98, 0.09, -2.6], ["wing", 0.98, 0.1, -2.12], ["wing", 0.98, 0.29, -2.36],
    ["floor", 0.77, 0.09, -1.13], ["floor", 0.875, 0.085, -0.1], ["floor", 0.65, 0.09, 1.16], ["floor", 0.53, 0.2, 2.25],
    ["pod", 0.72, 0.5, -0.72], ["pod", 0.82, 0.45, -0.1], ["pod", 0.72, 0.4, 0.67],
    // Engine cover, then the gearbox where the rear suspension is mounted.
    ["engine", 0, 0.9, 0.93], ["engine", 0, 0.67, 1.4], ["engine", 0.13, 0.22, 1.3], ["engine", 0.13, 0.46, 2],
    // Rear crash structure, wing mount, beam wing and the endplates of the rear wing.
    ["tail", 0, 0.3, 2.3], ["tail", 0, 0.72, 2.1],
    ["tail", 0.52, 0.5, 2.25], ["tail", 0.61, 1.04, 2.02], ["tail", 0.61, 1, 2.43],
  ];
  const part = [], xyz = [];
  const add = (name, x, y, z) => part.push(name) && xyz.push(x, y, z) / 3 - 1;
  for (const [name, x, y, z] of layout) {
    add(name, x, y, z);
    if (x) add(name, -x, y, z);
  }
  const chassis = part.map((_, i) => i);
  // A wheel is a tetrahedron: hub on the upright, outer face, front or rear of the tread and its top.
  const wheels = [];
  for (const [x, z, half, tread] of [[0.825, -1.658, 0.166, -0.34], [0.793, 1.682, 0.203, 0.34]])
    for (const s of [-1, 1])
      wheels.push({
        hub: add("tyre", s * (x - half), 0.36, z), face: add("tyre", s * (x + half), 0.36, z),
        edge: add("tyre", s * x, 0.36, z + tread), top: add("tyre", s * x, 0.7, z),
      });
  const count = part.length, rest = Float64Array.from(xyz), tyres = wheels.flatMap(Object.values);
  const free = Uint8Array.from(part, (name) => +(name !== "cell"));
  // The bodywork follows every node but the tread and the face of a wheel.
  const skin = Uint8Array.from(part, (name, i) => +(name !== "tyre" || wheels.some((w) => w.hub === i)));
  const low = Float64Array.from(part, (name) => (name === "tyre" ? 0.36 : 0.03));
  const span = (a, b) => Math.hypot(xyz[3 * a] - xyz[3 * b], xyz[3 * a + 1] - xyz[3 * b + 1], xyz[3 * a + 2] - xyz[3 * b + 2]);
  const nearest = (i, n, pool) => pool.filter((j) => j !== i).sort((a, b) => span(i, a) - span(i, b)).slice(0, n);
  const ends = [], spec = [], seen = new Set();
  function beam(a, b, kind) {
    const key = Math.min(a, b) * count + Math.max(a, b);
    if (seen.has(key) || !(free[a] || free[b])) return;
    seen.add(key);
    const p = parts[kind || part[a]], q = parts[kind || part[b]];
    ends.push(a, b);
    spec.push(span(a, b), Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.min(p[2] || 9, q[2] || 9));
  }
  // Each node of the chassis is braced to its six nearest neighbours and tied to the two nearest nodes of the cell.
  const cell = chassis.filter((i) => !free[i]);
  for (const i of chassis) if (free[i]) for (const j of [...nearest(i, 6, chassis), ...nearest(i, 2, cell)]) beam(i, j);
  // Suspension arms run from the wheel to the cell, the nose or the engine.
  const mounts = chassis.filter((i) => ["cell", "nose", "engine"].includes(part[i]));
  for (const w of wheels) {
    const nodes = Object.values(w);
    nodes.forEach((a, i) => nodes.slice(i + 1).forEach((b) => beam(a, b)));
    for (const node of nodes) for (const j of nearest(node, 3, mounts)) beam(node, j, "arm");
  }
  const beams = ends.length / 2;

  function make() {
    return {
      pos: Float64Array.from(rest), prev: Float64Array.from(rest),
      // Rest length of each beam: plastic strain changes it for good.
      len: Float64Array.from({ length: beams }, (_, i) => spec[4 * i]), broken: new Uint8Array(beams),
      contacts: [], awake: false, quiet: 0, idle: 0, clock: 0, stamp: 0,
    };
  }
  // A contact is a plane that pushes into the structure and retreats. `point` is on the car, `normal` points
  // into it and `speed` is the closing speed. `half` limits the plane to a strip of that half-width around the
  // point, the face of another car. The body of a car is made on its first contact.
  function hit(car, point, normal, speed, half = Infinity) {
    let [nx, ny, nz] = normal, depth = Math.min(reach, crush * (speed - scuff));
    const [cx, cy, cz] = point, size = Math.hypot(nx, ny, nz);
    if (!(depth > 0) || !(size > 1e-6) || !Number.isFinite(size + cx + cy + cz) || !(half > 0)) return;
    nx /= size, ny /= size, nz /= size;
    const body = car.body || make(), flat = Math.hypot(nx, nz);
    for (const c of body.contacts)
      if (c.nx * nx + c.ny * ny + c.nz * nz > 0.8 && Math.hypot(c.cx - cx, c.cy - cy, c.cz - cz) < 1) {
        if (c.t < press) c.depth = Math.min(c.room, Math.max(c.depth, depth));
        return;
      }
    // The plane starts at the outermost node of the strip and stops short of the survival cell.
    const mask = new Uint8Array(count), p = body.pos;
    let start = Infinity, stop = Infinity;
    for (let i = 0; i < count; i++) {
      const across = flat > 1e-6 ? ((p[3 * i] - cx) * nz - (p[3 * i + 2] - cz) * nx) / flat : 0;
      if (Math.abs(across) > half) continue;
      const d = p[3 * i] * nx + p[3 * i + 1] * ny + p[3 * i + 2] * nz;
      if (free[i]) start = Math.min(start, d), mask[i] = 1;
      else stop = Math.min(stop, d - 0.04);
    }
    depth = Math.min(depth, stop - start);
    if (!(depth > 0.002)) return;
    body.contacts.push({ nx, ny, nz, cx, cy, cz, start, depth, room: stop - start, mask, t: 0 });
    body.awake = true;
    body.quiet = 0;
    car.body = body;
  }
  function solve(body) {
    const { pos, prev, len, broken, contacts } = body;
    for (let i = 0; i < 3 * count; i++) {
      const v = free[(i / 3) | 0] ? (pos[i] - prev[i]) * 0.6 : 0;
      prev[i] = pos[i];
      pos[i] += v;
    }
    for (const c of contacts) {
      c.t += tick;
      c.at = c.start + c.depth * (c.t < press ? smooth(c.t / press) : 1 - smooth((c.t - press) / release));
    }
    for (let pass = 0; pass < 4; pass++) {
      for (let i = 0; i < beams; i++) {
        if (broken[i]) continue;
        const a = 3 * ends[2 * i], b = 3 * ends[2 * i + 1], wa = free[a / 3], wb = free[b / 3];
        const x = pos[b] - pos[a], y = pos[b + 1] - pos[a + 1], z = pos[b + 2] - pos[a + 2], d = Math.sqrt(x * x + y * y + z * z);
        if (!(d > 1e-9)) continue;
        // A beam pushes back with no more than its yield strain, so the weak parts crumple against the strong ones.
        const most = spec[4 * i + 2] * len[i], f = (spec[4 * i + 1] * clamp(d - len[i], -most, most)) / d / (wa + wb);
        pos[a] += wa * f * x, pos[a + 1] += wa * f * y, pos[a + 2] += wa * f * z;
        pos[b] -= wb * f * x, pos[b + 1] -= wb * f * y, pos[b + 2] -= wb * f * z;
      }
      // A node behind a plane goes back onto it and does not slide along it. The road is a plane as well.
      for (const c of contacts) {
        if (c.t >= press + release) continue;
        for (let i = 0; i < 3 * count; i += 3) {
          if (!c.mask[i / 3] || pos[i] * c.nx + pos[i + 1] * c.ny + pos[i + 2] * c.nz >= c.at) continue;
          const d = c.at - prev[i] * c.nx - prev[i + 1] * c.ny - prev[i + 2] * c.nz;
          pos[i] = prev[i] + d * c.nx, pos[i + 1] = prev[i + 1] + d * c.ny, pos[i + 2] = prev[i + 2] + d * c.nz;
        }
      }
      for (let i = 0; i < count; i++) if (pos[3 * i + 1] < low[i]) pos[3 * i + 1] = low[i];
      // A wheel stands on the road: the lower end of its axle stays at the height of the hub.
      for (let w = 0; w < tyres.length; w += 4) {
        const lift = Math.min(pos[3 * tyres[w] + 1], pos[3 * tyres[w + 1] + 1]) - 0.36;
        if (lift > 0) for (let i = w; i < w + 4; i++) pos[3 * tyres[i] + 1] -= lift;
      }
    }
    // Strain beyond the yield point moves the rest length. A beam keeps 30% to 150% of its first length.
    for (let i = 0; i < beams; i++) {
      if (broken[i]) continue;
      const a = 3 * ends[2 * i], b = 3 * ends[2 * i + 1], first = spec[4 * i], limit = spec[4 * i + 2];
      const d = Math.hypot(pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]), strain = d / len[i] - 1;
      if (Math.abs(strain) > limit) {
        len[i] = Math.min(1.5 * first, Math.max(0.3 * first, d / (1 + Math.sign(strain) * limit)));
        if (Math.abs(len[i] / first - 1) > spec[4 * i + 3]) broken[i] = 1;
      }
    }
    // No node leaves its place by more than `reach`. A value that is not finite goes back to that place.
    let motion = 0;
    for (let i = 0; i < 3 * count; i += 3) {
      const x = pos[i] - rest[i], y = pos[i + 1] - rest[i + 1], z = pos[i + 2] - rest[i + 2], d = Math.hypot(x, y, z);
      if (!(d <= reach)) {
        const f = d < Infinity ? reach / d : 0;
        pos[i] = prev[i] = f ? rest[i] + f * x : rest[i];
        pos[i + 1] = prev[i + 1] = f ? rest[i + 1] + f * y : rest[i + 1];
        pos[i + 2] = prev[i + 2] = f ? rest[i + 2] + f * z : rest[i + 2];
      }
      motion = Math.max(motion, Math.abs(pos[i] - prev[i]), Math.abs(pos[i + 1] - prev[i + 1]), Math.abs(pos[i + 2] - prev[i + 2]));
    }
    // Sleep when the motion is negligible, and two seconds after the last contact at the latest: a part that
    // hangs on a few beams can creep for a long time.
    while (contacts.length && contacts[0].t >= linger) contacts.shift();
    body.quiet = contacts.length || motion > 5e-5 ? 0 : body.quiet + tick;
    body.idle = contacts.length ? 0 : body.idle + tick;
    if (body.quiet > 0.25 || body.idle > 2) {
      body.awake = false;
      prev.set(pos);
    }
  }
  // Advance an awake body. `stamp` tells the renderer that the shape changed.
  function step(body, dt) {
    if (!body.awake || !(dt > 0)) return;
    body.clock = Math.min(body.clock + dt, 4 * tick);
    for (; body.clock >= tick && body.awake; body.clock -= tick) solve(body);
    body.stamp++;
  }
  AP.body = { rest, skin, wheels, reach, make, hit, step };
})(AP);
