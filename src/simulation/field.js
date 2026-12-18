// Fictional teams. Both renderers, the grid and standings share these entries.
(function ({ mod, clamp }) {
  const teams = [
    ["Ascoli", "#eb1815", [27, 28]],
    ["Tronto", "#2777ff", [11, 12]],
    ["Sibilla", "#ffbc16", [31, 32]],
    ["Castellano", "#03c6a9", [41, 42]],
    ["Vettore", "#bc74ff", [51, 52]],
  ].map(([name, color, numbers]) => ({ name, color, numbers }));
  const profiles = [
    // team, seat, curve pace, acceleration, preferred overtaking side
    [1, 0, 0.974, 1.01, 1],
    [2, 0, 0.988, 1.02, -1],
    [4, 1, 0.936, 1.01, 1],
    [0, 1, 0.965, 1.05, -1],
    [3, 0, 0.982, 1, 1],
    [2, 1, 0.927, 0.98, -1],
    [4, 0, 0.958, 1.04, -1],
    [3, 1, 0.942, 1, 1],
    [1, 1, 0.956, 0.99, -1],
    [0, 0, 1, 1, 1],
  ];
  const grid = profiles.map(([t, seat, pace, power, preference], i) => ({
    team: teams[t],
    number: teams[t].numbers[seat],
    pace,
    power,
    preference,
    s: -4 - i * 9,
    lat: i % 2 ? 1.75 : -1.75,
  }));
  function opponents() {
    return grid
      .slice(0, -1)
      .map((driver, i) => ({
        ...driver,
        v: 0,
        travel: 0,
        finish: null,
        brakes: false,
        steer: 0,
        yaw: 0,
        reaction: 0.08 + ((i * 7) % 5) * 0.045,
        commit: 0,
        lane: 0,
        passing: false,
        stepping: 0,
      }));
  }
  // Signed distance to a neighbouring car, including a car across the lap line.
  const gap = (a, b, L) => mod(b.s - a.s + L / 2, L) - L / 2;
  // Keep the outside on entry, then aim for the apex. All samples are in metres.
  function racingLine(track) {
    return track.nodes.map((q) => {
      const at = (d) => track.point(q.i + Math.round(d / track.ds)).k;
      const near = at(-5) + 2 * at(0) + at(5);
      const next = at(16) + at(23) + at(31);
      return (q.w - 1.6) * clamp(0.64 * Math.tanh(near * 7) - 0.52 * Math.tanh(next * 9), -0.75, 0.75);
    });
  }
  function plan(r, session, dt, cars) {
    const { tr, t, speedLimit, wet } = session;
    const q = tr.at(r.s),
      bound = q.w - 1.2;
    let lane = session.line[q.i],
      target = speedLimit[q.i] * r.pace;
    // Limit turn-in speed in advance even when crossing the start line.
    const sight = clamp(r.v * 0.85, 14, 55);
    const approach = [0, 0.35, 0.7, 1].some((v) => Math.abs(tr.at(r.s + v * sight).k) > 0.032);
    const nearby = [];
    for (const other of cars) {
      if (other === r) continue;
      const d = gap(r, other, tr.L);
      if (d > -18 && d < 94) nearby.push({ other, d });
    }
    nearby.sort((a, b) => a.d - b.d);
    const lead = nearby.find(({ other, d }) => d > 0 && Math.abs(other.lat - r.lat) < 2.45);
    r.commit = Math.max(0, r.commit - dt);
    if (t < 1.6) lane = r.lat;
    if (
      lead &&
      t > 1 &&
      lead.d < Math.max(14, 0.79 * r.v) &&
      (!approach || lead.other.v < 4) &&
      (r.v > lead.other.v + 0.5 || target > lead.other.v + 1) &&
      !r.commit
    ) {
      // Commit to one side to avoid repeatedly swapping lanes behind traffic.
      const options = [r.preference, -r.preference].map((side) => side * Math.min(2.42, bound - 0.16));
      const choice = options.find(
        (x) =>
          Math.abs(x - lead.other.lat) > 2.38 &&
          !nearby.some(({ other, d }) => d > -8 && d < lead.d + 7 && Math.abs(x - other.lat) < 2.24),
      );
      if (choice !== undefined) {
        r.lane = choice;
        r.commit = 1.6;
      }
    }
    r.passing = r.commit > 0;
    if (r.passing) lane = r.lane;
    // Reserve clearance around a stopped car, even when both lanes have queued.
    // At crawling speed the lateral controller may still clear a blocked nose.
    const obstacle = nearby.find(({ d, other }) => d >= 0 && d < 30 && other.v < 3);
    const escape = obstacle && t > 1;
    if (escape) {
      const parked = obstacle.other.lat;
      const side = r.lat < parked ? -1 : 1;
      const candidate = parked + side * 2.65;
      lane = Math.abs(candidate) < bound ? candidate : parked - side * 2.65;
      r.commit = 0;
    }
    let left = -bound,
      right = bound;
    for (const { other, d } of nearby) {
      const lateral = r.lat - other.lat;
      if (Math.abs(d) < 7.4 && (!escape || d >= 0)) {
        if (lateral > 0) left = Math.max(left, other.lat + 2.25);
        else right = Math.min(right, other.lat - 2.25);
      }
      if (d <= 0 || Math.abs(lateral) > (escape ? 2.16 : 2.25)) continue;
      // Brake to the leader's speed within the available distance.
      const margin = 6.1 + r.v * (wet ? 0.19 : 0.12);
      const safe = Math.sqrt(other.v ** 2 + 2 * (wet ? 11 : 16) * Math.max(0, d - margin));
      target = Math.min(target, safe, d < margin ? Math.max(0, other.v + (d - margin) * 1.6) : Infinity);
      if (d > 10 && d < 32 && !approach) target = Math.min(safe, target * 1.012);
    }
    lane = clamp(left <= right ? clamp(lane, left, right) : r.lat, -bound, bound);
    const rate = clamp((lane - r.lat) * 2.65, -3.9, 3.9) * Math.min(1, Math.max(escape ? 2.5 : 0, r.v) / 6);
    const engine = (11.2 - 0.064 * r.v - 0.00075 * r.v * r.v) * r.power * (wet ? 0.75 : 1) - q.grade * 9;
    const dv = clamp(target - r.v, -dt * (wet ? 16 : 22), dt * Math.max(0, engine));
    r.stepping = dt * rate;
    r.nextV = t < r.reaction ? 0 : clamp(r.v + dv, 0, 86);
    r.brakes = dv < -0.03;
    r.steer = clamp(q.k * 12 + rate * 0.09, -1, 1);
    r.yaw = Math.atan2(rate, Math.max(14, r.v));
  }
  function advance(session, dt) {
    const { tr, player: p, rivals } = session;
    const active = rivals.filter((r) => !r.finish);
    if (!active.length) return;
    const cars = p.pit < 0 ? [...active, p] : active;
    // Plan against the same snapshot, then integrate and resolve contacts.
    for (const r of active) plan(r, session, dt, cars);
    for (const r of active) {
      r.v = r.nextV;
      r.s += dt * r.v;
      r.travel += dt * r.v;
      const edge = tr.at(r.s).w - 1.16;
      r.lat = clamp(r.lat + r.stepping, -edge, edge);
    }
    for (let pass = 0; pass < 3; pass++) {
      let changed = false;
      for (let i = 0; i < cars.length; i++)
        for (let j = i + 1; j < cars.length; j++) {
          const a = cars[i],
            b = cars[j],
            d = gap(a, b, tr.L);
          if (Math.abs(d) >= 5.35 || Math.abs(a.lat - b.lat) >= 2.08) continue;
          changed = true;
          const front = d >= 0 ? b : a,
            back = front === a ? b : a;
          if (Math.abs(front.lat - back.lat) > 1.3 && Math.abs(d) < 5.05) {
            const sign = Math.sign(front.lat - back.lat);
            const edge = tr.at(front.s).w - 1.16;
            front.lat = clamp(back.lat + sign * 2.1, -edge, edge);
            const rearEdge = tr.at(back.s).w - 1.16;
            back.lat = clamp(front.lat - sign * 2.1, -rearEdge, rearEdge);
            if (Math.abs(front.lat - back.lat) >= 2.08) continue;
          }
          back.s -= 5.36 - Math.abs(d);
          if (back === p && back.v - front.v > 4) session.impact(0.85);
          back.v = Math.min(back.v, front.v * 0.985);
        }
      if (!changed) break;
    }
    for (const r of active) if (r.s >= session.laps * tr.L) r.finish = session.t;
  }
  Object.assign(AP, { teams, grid, opponents, racingLine, advance, gap });
})(AP);
