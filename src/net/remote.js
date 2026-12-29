// The other players of a multiplayer race. A state is old by the time it arrives, so each car is carried to
// the present along the track (distance, offset, yaw) and follows the bends while the next packet is on its way.
// Each browser resolves the contacts of its own car only: the other view moves the other car.
(function ({ clamp, mod, runoff, sectors, pitRules }) {
  const AHEAD = 0.5, // longest extrapolation at full speed, seconds; after that the speed dies away
    FADE = 0.4, // time constant of that decay, seconds
    PUSH = 0.25, // the acceleration of a packet is trusted this long, seconds
    DRIFT = 0.18, // lateral speed is trusted this long, seconds
    BLEND = 0.1, // time constant of the correction of a new packet, seconds
    SNAP = 12, // a correction longer than this is not a correction, metres
    BACK = 0.5, // a car shown a little too far ahead gives ground this slowly, m/s: it waits, not reverses
    HOLD = 0.5, // nor does it go back if the true one catches up within this time (0.3 to 5 m of overshoot), seconds
    STALE = 1, // silence after which a car is a ghost, seconds
    SIDE = 0.1, // time in which the own car gives its half of a lateral overlap, seconds
    NUDGE = 0.3, // a car hit from behind takes one push in this time, seconds
    KNOCK = 0.35, // longest push back of the own car in one step, metres
    DEEP = 2.5; // a deeper nose-to-tail overlap comes from a correction, not from a crash, metres

  // Metres of s for each metre of pit lane, as in drivePit.
  const pitScale = (tr) => (tr.L - tr.entry + tr.exit) / tr.pit.L;

  // Where the car of entry e is at race time T. id is its number on the grid, which sets its place in the pits.
  function predict(tr, e, T, id) {
    const age = Math.max(0, T - e.t / 1000), road = e.pit < 0;
    const sin = Math.sin(e.yaw), cos = Math.cos(e.yaw);
    let s = e.s, lat = e.lat, pit = e.pit, v = e.v;
    // The nose does not point where a sliding car goes. Its sideways speed is trusted as long as the drift.
    function move(forward, drift) {
      const along = forward * cos - e.vy * drift * sin;
      lat += (v * sin + e.vy * cos) * drift;
      if (road) s += along / clamp(1 - (lat + e.lat) / 2 * tr.at(s).k, 0.55, 1.65);
      else {
        pit += along;
        s += along * pitScale(tr);
      }
    }
    const speed = (time) => (e.v < 0 ? e.v : Math.max(0, e.v + e.a * Math.min(time, PUSH)));
    const span = Math.min(age, AHEAD), n = Math.ceil(span / 0.05);
    for (let i = 0, h = span / n; i < n; i++) {
      v = speed((i + 0.5) * h);
      move(v * h, clamp(DRIFT - i * h, 0, h));
    }
    if (n) v = speed(span);
    if (age > AHEAD) {
      const left = Math.exp(-(age - AHEAD) / FADE);
      move(v * FADE * (1 - left), 0);
      v *= left;
    }
    if (road) lat = bounded(tr, s, lat);
    else {
      // The stop is a wall in this direction: do not run past the box while the packet that says "stopped" travels.
      const stop = pitRules.stop(id), waits = !e.served && e.pit <= stop, most = waits ? stop : tr.pit.L;
      if (pit > most) {
        s -= (pit - most) * pitScale(tr);
        pit = most;
        if (waits) lat = pitRules.offset;
      }
    }
    const level = clamp(1 - (age - DRIFT) / DRIFT, 0, 1);
    return { s, lat, pit, v, yaw: road ? e.yaw * level : e.yaw };
  }
  function bounded(tr, s, lat) {
    const edge = tr.at(s).w - 1.16 + runoff(mod(s, tr.L), Math.sign(lat));
    return clamp(lat, -edge, edge);
  }

  const state = (car) => (car.net ??= { e: null, heard: 0, es: 0, el: 0, pushed: -1 });
  const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  // cars: [[playerId, entry], ...] of one snapshot. The own entry has no rival and is skipped.
  function receive(session, cars) {
    const { tr } = session, T = session.t;
    for (const [id, e] of cars) {
      const car = session.rivals.find((r) => r.playerId === id);
      if (!car) continue;
      const n = state(car);
      if (n.e && e.t <= n.e.t) continue;
      const p = predict(tr, e, T, car.id);
      if (e.pit >= 0 && car.pit < 0) car.crewReleased = null;
      if (car.pit >= 0 !== e.pit >= 0 || Math.abs(car.s - p.s) > SNAP) {
        Object.assign(car, { s: p.s, lat: p.lat, pit: p.pit, v: p.v, yaw: p.yaw });
        n.es = n.el = 0;
      } else {
        n.es = car.s - p.s;
        n.el = car.lat - p.lat;
      }
      // A stop repairs the car: forget the dents, as drivePit does for a local car.
      if (e.served && !car.served) car.pitVisits++, car.body = null;
      if (!e.damage && car.damage) car.body = null;
      Object.assign(car, { completed: e.completed, damage: e.damage, served: e.served, brakes: e.brakes,
        drs: e.drs, merging: e.merging, compound: e.compound, stale: false,
        broken: e.broken, retired: e.retired ? car.retired ?? T : null,
        pendingTyre: e.pendingTyre ?? (e.pitTime ? e.compound : null) });
      n.e = e;
      n.heard = T;
    }
  }

  function follow(session, car, dt) {
    const { tr, t } = session, n = state(car), e = n.e;
    car.stale = t - n.heard > STALE;
    if (!e) return;
    const p = predict(tr, e, t, car.id), keep = Math.exp(-dt / BLEND);
    n.es *= keep;
    n.el *= keep;
    let s = p.s + n.es;
    if (p.v >= 0 && s < car.s - BACK * dt && n.es < clamp(p.v * HOLD, 0.3, 5)) s = car.s - BACK * dt, n.es = s - p.s;
    const ease = 1 - Math.exp(-dt / 0.08);
    car.s = s;
    car.v = p.v;
    car.pit = p.pit < 0 ? -1 : clamp(p.pit + (s - p.s) / pitScale(tr), 0, tr.pit.L);
    car.lat = p.pit < 0 ? bounded(tr, s, p.lat + n.el) : p.lat + n.el;
    car.yaw = turn(car.yaw + turn(p.yaw - car.yaw) * ease);
    car.vy += (e.vy - car.vy) * ease;
    car.steer += (e.steer - car.steer) * ease;
    car.delta = car.steer * AP.vehicle.car.lock;
    car.travel += dt * p.v;
    if (car.pit >= 0) service(car, e, t);
    const q = session.sampleFor(car);
    session.suspend(car, q, car.v - e.a * dt, dt, q.k * car.v);
    split(session, car);
  }

  // What the pit crew and the other cars in the lane look at.
  function service(car, e, t) {
    const stop = pitRules.stop(car.id);
    // Exactly on its marks, as a local car, once the correction has faded.
    if (!e.v && Math.abs(e.pit - stop) < 0.02 && Math.abs(car.pit - stop) < 0.1) car.pit = stop, car.lat = pitRules.offset;
    // The wheels stay on until the packet that says so.
    car.pitTime = e.pitTime ? Math.max(0.001, e.pitTime - Math.max(0, t - e.t / 1000)) : 0;
    if (car.served && car.pit > stop + 0.01) car.crewReleased ??= t;
  }

  // Sector lines, for the gap and the colours on the display. The official times come from the server.
  function split(session, car) {
    const { tr, t, fastestSectors } = session, n = sectors.length;
    for (;;) {
      const at = car.crossings.length, i = at % n;
      if (car.s < Math.floor(at / n) * tr.L + (sectors[i + 1]?.start ?? tr.L)) return;
      fastestSectors[i] = Math.min(fastestSectors[i], Math.round((t - (car.crossings[at - 1] ?? 0)) * 1000));
      car.crossings.push(t);
    }
  }

  const sideways = (car) => (car.v - (car.reverse || 0)) * Math.sin(car.yaw) + car.vy * Math.cos(car.yaw);
  // Contacts of the own car with the shown cars. In the pits drivePit and driveRoad keep the distance.
  function collide(session, dt) {
    const { tr, t, player: p } = session;
    if (!session.solid(p) || p.pit >= 0) return;
    for (const r of session.rivals) {
      if (!session.solid(r) || r.pit >= 0) continue;
      const d = AP.gap(p, r, tr.L), across = r.lat - p.lat;
      if (Math.abs(d) >= 5.35 || Math.abs(across) >= 2.08) continue;
      if (Math.abs(d) < 1.6 || (Math.abs(across) > 1.3 && Math.abs(d) < 5.05)) {
        // Side by side. Both views need the same answer for two cars in line: the car ids decide.
        const side = Math.sign(across) || (r.id > p.id ? 1 : -1), arm = side * Math.abs(d) / 2;
        const closing = side * (sideways(p) - sideways(r));
        if (d >= 0) session.impulse(p, r, closing, side, -arm);
        else session.impulse(r, p, closing, -side, arm);
        session.contact(p, [side, 0.3, (d >= 0 ? -1 : 1) * Math.abs(d) / 2], [-side, 0, 0], closing,
          2.675 - Math.abs(d) / 2);
        const edge = tr.at(p.s).w - 1.16;
        const give = (2.1 - side * across) / 2 * Math.min(1, dt / SIDE);
        p.lat = clamp(p.lat - side * give, -Math.max(edge, Math.abs(p.lat)), Math.max(edge, Math.abs(p.lat)));
        continue;
      }
      const overlap = 5.36 - Math.abs(d), sound = overlap < DEEP, width = 1.04 - Math.abs(across) / 2;
      if (d > 0) {
        if (sound) {
          session.contact(p, [across / 2, 0.3, -2.65], [0, 0, 1], p.v - r.v, width);
          session.impulse(p, r, p.v - r.v, 0, across / 2);
        }
        p.s -= Math.min(overlap, KNOCK);
        p.v = Math.min(p.v, Math.max(0, r.v));
      } else if (sound) {
        // Hit from behind. The other view lags, so the overlap lasts: one push, not one for each tick.
        const n = state(r), closing = r.v - p.v;
        session.contact(p, [across / 2, 0.3, 2.4], [0, 0, -1], closing, width);
        if (closing > 0 && t - n.pushed > NUDGE) {
          n.pushed = t;
          session.impulse(r, p, closing, 0, -across / 2);
        }
      }
    }
  }

  function advance(session, dt) {
    for (const car of session.rivals) follow(session, car, dt);
    collide(session, dt);
  }
  AP.remoteField = { receive, advance, predict };
})(AP);
