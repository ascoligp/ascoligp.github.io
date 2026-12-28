// The other players of a multiplayer race. A state is old by the time it arrives, so each car is carried to
// the present along the track (distance, offset, yaw) and follows the bends while the next packet is on its way.
// Each browser resolves the contacts of its own car only: the other view moves the other car.
(function ({ clamp, mod, runoff }) {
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
    KNOCK = 0.35, // longest push back of the own car in one step, metres
    DEEP = 2.5; // a deeper nose-to-tail overlap comes from a correction, not from a crash, metres

  // Metres of s for each metre of pit lane, as in drivePit.
  const pitScale = (tr) => (tr.L - tr.entry + tr.exit) / tr.pit.L;

  // Where the car of entry e is at race time T.
  function predict(tr, e, T) {
    const age = Math.max(0, T - e.t / 1000), road = e.pit < 0;
    const sin = Math.sin(e.yaw), cos = Math.cos(e.yaw);
    let s = e.s, lat = e.lat, pit = e.pit, v = e.v;
    function move(distance, drift) {
      if (road) {
        const q = tr.at(s);
        s += distance * cos / clamp(1 - lat * q.k, 0.55, 1.65);
        lat += drift * sin;
      } else {
        pit += distance;
        s += distance * pitScale(tr);
      }
    }
    const span = Math.min(age, AHEAD), n = Math.ceil(span / 0.05);
    for (let i = 0, h = span / n; i < n; i++) {
      v = Math.max(0, e.v + e.a * Math.min((i + 0.5) * h, PUSH));
      move(v * h, v * clamp(DRIFT - i * h, 0, h));
    }
    if (n) v = Math.max(0, e.v + e.a * Math.min(span, PUSH));
    if (age > AHEAD) {
      const left = Math.exp(-(age - AHEAD) / FADE);
      move(v * FADE * (1 - left), 0);
      v *= left;
    }
    if (road) lat = bounded(tr, s, lat);
    else {
      // The stop is a wall in this direction: do not run past the box while the packet that says "stopped" travels.
      const stop = AP.pitRules.stop, most = !e.served && e.pit <= stop ? stop : tr.pit.L;
      if (pit > most) s -= (pit - most) * pitScale(tr), pit = most;
    }
    const level = clamp(1 - (age - DRIFT) / DRIFT, 0, 1);
    return { s, lat, pit, v, yaw: road ? e.yaw * level : e.yaw };
  }
  function bounded(tr, s, lat) {
    const edge = tr.at(s).w - 1.16 + runoff(mod(s, tr.L), Math.sign(lat));
    return clamp(lat, -edge, edge);
  }

  const state = (car) => (car.net ??= { e: null, heard: 0, es: 0, el: 0 });

  // cars: [[playerId, entry], ...] of one snapshot. The own entry has no rival and is skipped.
  function receive(session, cars) {
    const { tr } = session, T = session.t;
    for (const [id, e] of cars) {
      const car = session.rivals.find((r) => r.playerId === id);
      if (!car) continue;
      const n = state(car);
      if (n.e && e.t <= n.e.t) continue;
      const p = predict(tr, e, T);
      if (car.pit >= 0 !== e.pit >= 0 || Math.abs(car.s - p.s) > SNAP) {
        Object.assign(car, { s: p.s, lat: p.lat, pit: p.pit, v: p.v, yaw: p.yaw });
        n.es = n.el = 0;
      } else {
        n.es = car.s - p.s;
        n.el = car.lat - p.lat;
      }
      // A stop repairs the car: forget the dents, as drivePit does for a local car.
      if ((e.served && !car.served) || (!e.damage && car.damage)) car.body = null;
      Object.assign(car, { completed: e.completed, damage: e.damage, served: e.served, brakes: e.brakes,
        drs: e.drs, merging: e.merging, stale: false });
      n.e = e;
      n.heard = T;
    }
  }

  function follow(session, car, dt) {
    const { tr, t } = session, n = state(car), e = n.e;
    car.stale = t - n.heard > STALE;
    if (!e) return;
    const p = predict(tr, e, t), keep = Math.exp(-dt / BLEND);
    n.es *= keep;
    n.el *= keep;
    let s = p.s + n.es;
    if (s < car.s - BACK * dt && n.es < clamp(p.v * HOLD, 0.3, 5)) s = car.s - BACK * dt, n.es = s - p.s;
    const ease = 1 - Math.exp(-dt / 0.08);
    car.s = s;
    car.v = p.v;
    car.pit = p.pit < 0 ? -1 : clamp(p.pit + (s - p.s) / pitScale(tr), 0, tr.pit.L);
    car.lat = p.pit < 0 ? bounded(tr, s, p.lat + n.el) : p.lat + n.el;
    car.yaw += (p.yaw - car.yaw) * ease;
    car.steer += (e.steer - car.steer) * ease;
    car.travel += dt * p.v;
  }

  // Contacts of the own car with the shown cars.
  function collide(session, dt) {
    const { tr, player: p } = session;
    if (!session.solid(p)) return;
    for (const r of session.rivals) {
      if (!session.solid(r)) continue;
      const d = AP.gap(p, r, tr.L), across = r.lat - p.lat;
      if (Math.abs(d) >= 5.35 || Math.abs(across) >= 2.08) continue;
      if (Math.abs(d) < 1.6 || (Math.abs(across) > 1.3 && Math.abs(d) < 5.05)) {
        // Side by side. Both views need the same answer for two cars in line: the car ids decide.
        const side = Math.sign(across) || (r.id > p.id ? 1 : -1);
        const closing = side * (p.v * Math.sin(p.yaw) - r.v * Math.sin(r.yaw));
        session.contact(p, [side, 0.3, (d >= 0 ? -1 : 1) * Math.abs(d) / 2], [-side, 0, 0], closing,
          2.675 - Math.abs(d) / 2);
        const edge = tr.at(p.s).w - 1.16;
        const give = (2.1 - side * across) / 2 * Math.min(1, dt / SIDE);
        p.lat = clamp(p.lat - side * give, -Math.max(edge, Math.abs(p.lat)), Math.max(edge, Math.abs(p.lat)));
        // Steering into the other car does not carry this one through it.
        if (side * p.yaw > 0) p.yaw *= Math.exp(-dt * 25);
        continue;
      }
      const overlap = 5.36 - Math.abs(d), sound = overlap < DEEP, width = 1.04 - Math.abs(across) / 2;
      if (d > 0) {
        const closing = p.v - r.v;
        if (sound) session.contact(p, [across / 2, 0.3, -2.65], [0, 0, 1], closing, width);
        p.s -= Math.min(overlap, KNOCK);
        if (sound && closing > 4) session.impact(0.85);
        p.v = Math.min(p.v, r.v * 0.985);
      } else if (sound) {
        // Hit from behind: the car behind gives way, this one only takes the dent.
        session.contact(p, [across / 2, 0.3, 2.4], [0, 0, -1], r.v - p.v, width);
      }
    }
  }

  function advance(session, dt) {
    for (const car of session.rivals) follow(session, car, dt);
    collide(session, dt);
  }
  AP.remoteField = { receive, advance, predict };
})(AP);
