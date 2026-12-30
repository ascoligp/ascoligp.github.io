// Two cars per sestiere. A car keeps its identity when qualifying changes its grid slot.
(function ({ mod, clamp }) {
  const teams = [
    ["Porta Tufilla", "#101116", "#e32232", 27],
    ["Borgo Solestà", "#ffcb16", "#134cba", 11],
    ["Porta Maggiore", "#15a14d", "#101116", 31],
    ["Piazzarola", "#f7f5ea", "#d81930", 41],
    ["Porta Romana", "#154cbd", "#eb1c30", 51],
    ["Sant’Emidio", "#e32232", "#15a14d", 61],
  ].map(([name, color, accent, n]) => ({ name, color, accent, numbers: [n, n + 1] }));
  const grid = teams.flatMap((team, t) => team.numbers.map((number, seat) => {
    const id = t * 2 + seat;
    return {
      id, team, number,
      pace: 0.977 + ((id * 7) % 12) * 0.0065,
      power: 1.055 + ((id * 5) % 11) * 0.007,
      preference: seat ? -1 : 1,
      s: -4 - id * 9,
      lat: seat ? 1.75 : -1.75,
    };
  }));
  function opponents(playerId = 0) {
    return grid.filter((d) => d.id !== playerId)
      .map((driver, i) => ({
        ...driver, v: 0, travel: 0, finish: null, brakes: false, steer: 0, yaw: 0,
        reaction: 0.055 + ((i * 7) % 5) * 0.026,
        commit: 0, lane: 0, passing: false, stepping: 0, lateralSpeed: 0, ax: 0, ay: 0,
      }));
  }
  // Signed distance to a neighbouring car, including a car across the lap line.
  const gap = (a, b, L) => mod(b.s - a.s + L / 2, L) - L / 2;
  // Keep the outside on entry, then aim for the apex. All samples are in metres.
  function racingLine(track) {
    const raw = track.nodes.map((q) => {
      const at = (d) => track.point(q.i + Math.round(d / track.ds)).k;
      const near = at(-5) + 2 * at(0) + at(5);
      const next = at(16) + at(23) + at(31);
      return (q.w - 1.6) * clamp(0.64 * Math.tanh(near * 7) - 0.52 * Math.tanh(next * 9), -0.75, 0.75);
    });
    // Smooth both the entry and the exit across the timing line.
    return raw.map((_, i) => {
      let sum = 0;
      for (let j=-5; j<=5; j++) sum += raw[mod(i+j,raw.length)]*(6-Math.abs(j));
      return sum/36;
    });
  }
  function plan(r, session, dt, cars) {
    const { tr, t, speedLimit, water } = session;
    const q = tr.at(r.s),
      bound = q.w - 1.2;
    session.updateDrs(r);
    const car = AP.vehicle.car, loss = AP.breakage.effects(r.broken);
    const load = car.downforce*r.v*r.v;
    const grip = session.grip(r)*AP.breakage.margin(r.broken,load/(car.grip+load));
    const look = clamp(0.28*r.v, 2, 14), preview = tr.at(r.s + look);
    // Interpolate the braking curve instead of jumping to a new speed
    // every road sample. Start squeezing the pedal before turn-in.
    const sample = (values, at) => AP.lerp(values[at.i], values[(at.i+1)%tr.n], mod(at.s,tr.L)/tr.ds-at.i);
    let lane = sample(session.line,preview);
    const limit = sample(speedLimit,q);
    const scale = r.pace * Math.sqrt(grip);
    let target = limit * scale;
    const touring = session.qualifying && (r.inLap || r.outLap);
    if (r.yellow) target=Math.min(target,AP.flags.cautionSpeed(r.yellow,limit));
    if (touring) target *= 0.93;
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
    // Cover one inside line before turn-in. Never move across a car
    // already alongside. A committed pass takes priority over defence.
    const threat=nearby.find(({d,other})=>d < -7.5 && d > -17 && other.v>r.v+0.6);
    r.defending=!!(!touring && !r.yellow && !r.blue && threat && approach && r.attack>0.49 && !r.commit &&
      !nearby.some(({d})=>Math.abs(d)<7.5));
    if (r.defending) lane=Math.sign(tr.at(r.s+sight).k)*bound*0.54;
    r.commit = Math.max(0, r.commit - dt);
    if (t < 1.6) lane = r.lat;
    if (
      lead && !r.yellow && !r.blue &&
      t > 1 &&
      lead.d < Math.max(14, (0.78+0.5*r.attack) * r.v) &&
      (!approach || lead.other.v < 4) &&
      (r.v > lead.other.v + 0.5 || target > lead.other.v + 1) &&
      !r.commit
    ) {
      // Commit to one side to avoid repeatedly swapping lanes behind traffic.
      const options = [r.preference, -r.preference].map((side) => side * Math.min(2.72, bound - 0.16));
      const choice = options.find(
        (x) =>
          Math.abs(x - lead.other.lat) > 2.38 &&
          !nearby.some(({ other, d }) => d > -8 && d < lead.d + 7 && Math.abs(x - other.lat) < 2.24),
      );
      if (choice !== undefined) {
        r.lane = choice;
        r.commit = 1.03+0.61*r.attack;
      }
    }
    r.passing = r.commit > 0;
    if (r.passing) lane = r.lane;
    if (r.blue && !approach && Math.abs(q.k)<0.012) {
      r.commit=0;
      r.passing=false;
      lane=(r.lat<0 ? -1 : 1)*bound*0.82;
      target=Math.min(target,Math.max(10,r.blue.v*0.81));
    }
    if (r.yellow) for (const {other,d} of nearby) {
      if (d>0 && other.v>5 && other.retired==null && !(other.cautionUntil>t))
        target=Math.min(target,other.v+Math.max(0,d-7)*0.7);
    }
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
    // A retired car rolls to the edge of the road, off the racing line of the next stretch, and stops there.
    // It rolls on past another car in its place and out of the narrow approach to the pits.
    if (r.retired != null) {
      if (!r.park) {
        let sum = 0;
        for (let d = 0; d < 240; d += 10) sum += session.line[tr.at(r.s + d).i];
        r.park = sum > 0 ? -1 : 1;
      }
      lane = r.park * bound;
      target = bound > 2.2 && Math.abs(r.lat - lane) < 0.3 ? 0 : Math.min(target, 7);
      r.commit = 0;
      r.passing = r.defending = false;
    }
    let left = -bound,
      right = bound;
    for (const { other, d } of nearby) {
      const lateral = r.lat - other.lat;
      // Reserve side-by-side space before the noses overlap so both
      // drivers can unwind the wheel without crossing the other line.
      const catching = Math.sign(d)*(r.v-other.v);
      const beside = Math.abs(lateral)>1.85 && Math.abs(d)<9.2+clamp(catching*0.68,0,9);
      if ((beside || Math.abs(d)<6.4 && Math.abs(lateral)>1.3) && (!escape || d >= 0)) {
        if (lateral > 0) left = Math.max(left, other.lat + 2.5);
        else right = Math.min(right, other.lat - 2.5);
      }
      // Anticipate a car cutting back into our lane. Use the previous
      // tick's velocity for everyone, independent of planning order.
      const relative = r.lateralSpeed - (other === session.player ?
        other.v*Math.sin(other.yaw) + other.vy*Math.cos(other.yaw) : other.lateralSpeed);
      const closing = Math.max(0, r.v-other.v);
      const nextGap = Math.abs(lateral + relative*0.21);
      if (d <= 0 || (Math.abs(lateral) > (escape ? 2.16 : 2.25) &&
        (nextGap > 2.05 || d > 12+closing*0.7))) continue;
      // Brake to the leader's speed within the available distance.
      const margin = 6.15 + r.v * (0.095 + 0.06 * water) + 0.16*closing;
      const safe = Math.sqrt(other.v ** 2 + 2 * (14 - 5 * water) * grip * Math.max(0, d - margin));
      target = Math.min(target, safe, d < margin ? Math.max(0, other.v + (d - margin) * 1.6) : Infinity);
    }
    // Leave the return lane free beside the monument before Matteotti.
    const approachExit = mod(r.s,tr.L);
    if (approachExit > 193 && approachExit < tr.exit+5) right = Math.min(right,0.42);
    lane = clamp(left <= right ? clamp(lane, left, right) : r.lat, -bound, bound);
    // Reduced tyre model for the field. Keep the same rubber, aero,
    // weather and slope as the player without eleven extra rigid worlds.
    const v = r.v, v2 = v*v;
    const peak = (car.grip + car.downforce*v2*(1-0.12*r.flap))*grip*(1-car.wetLoss*water);
    const bend = q.k*v2;
    const agility = 4.6*Math.sqrt(grip*(1-0.28*water));
    const goal = clamp((lane-r.lat)*2.8+r.yawRate*2,-agility,agility)*
      Math.min(1,Math.max(escape ? 2.5 : 0,v)/6);
    // A lane change costs lateral grip in addition to following the bend.
    const room = clamp(peak-Math.abs(bend), 3.2, 11);
    const unwind = goal*r.lateralSpeed<=0 || Math.abs(goal)<Math.abs(r.lateralSpeed);
    const slew = unwind ? Math.min(peak,14) : room;
    const lateral = clamp((goal-r.lateralSpeed)*10,-slew,slew);
    const rate = r.lateralSpeed + lateral*dt;
    r.ay = bend + lateral;
    r.yawRate *= Math.exp(-dt*5);
    const spare = Math.sqrt(Math.max(0,peak*peak-r.ay*r.ay));
    const resistance = car.rolling + car.drag*session.drag(r)*loss.drag*v2 + q.grade*9.81;
    const engine = (car.drive-car.powerFalloff*v)*r.power*(loss.drive[0]+loss.drive[1])/2;
    const drive = Math.min(engine,0.59*spare)-resistance;
    const braking = r.retired!=null ? 8 : Math.max(2,Math.min(car.brakes,spare)+resistance);
    const feed = Math.min(0,(sample(speedLimit,preview)-limit)*scale*v/look);
    const demand = (target-v)*4.5 + feed;
    // Filter the driver, not collision impulses. Preserve immediate
    // emergency braking when closing on a queue.
    const urgent = lead && lead.d < 9 + Math.max(0,v-lead.other.v)*0.7;
    const goalAx = clamp(demand,-braking,drive);
    r.ax = urgent && goalAx<r.ax ? goalAx : AP.lerp(r.ax,goalAx,1-Math.exp(-dt*16));
    r.stepping = dt*rate;
    r.nextV = t < r.reaction ? 0 : clamp(v + dt*clamp(r.ax,-braking,drive),0,86);
    if (r.retired!=null && target===0 && r.nextV<0.25) r.nextV=0;
    r.brakes = r.ax+resistance < (r.brakes ? -0.3 : -1.5);
    if (r.brakes) r.drs = 0;
    r.delta = clamp(Math.atan(AP.vehicle.wheelbase*r.ay/Math.max(36,v2)), -car.lock, car.lock);
    r.steer = clamp(r.delta/AP.vehicle.steeringRange(v),-1,1);
    r.yaw = Math.atan2(rate,Math.max(14,v));
  }
  function advance(session, dt) {
    const { tr, player: p, rivals } = session;
    const active = rivals.filter((r) => !r.finish && !r.out);
    if (!active.length) return;
    const running = active.filter((r) => r.pit < 0);
    const cars = [...running, p].filter((r) => r.pit<0 && session.solid(r));
    // Lateral speed of a car, for the closing speed of a side contact.
    const drift = (r) => (r === p ? r.v * Math.sin(r.yaw) + r.vy * Math.cos(r.yaw) : r.lateralSpeed);
    // Plan against the same snapshot, then integrate and resolve contacts.
    for (const r of running) plan(r, session, dt, session.solid(r) ? cars : []);
    for (const r of active) {
      const v0=r.v;
      if (r.pit >= 0) {
        r.passing = r.defending = false;
        r.ax = r.ay = r.lateralSpeed = r.commit = 0;
        session.drivePit(r, dt);
        session.suspend(r,session.sampleFor(r),v0,dt,0);
        continue;
      }
      const prev = r.s;
      r.v = r.nextV;
      r.s += dt * r.v;
      r.travel += dt * r.v;
      const edge = tr.at(r.s).w - 1.16;
      r.lat = clamp(r.lat + r.stepping, -edge, edge);
      r.lateralSpeed = Math.abs(r.lat)>=edge ? 0 : r.stepping/dt;
      session.suspend(r,tr.at(r.s),v0,dt,r.ay/Math.max(1,r.v));
      if (prev<tr.entry+r.completed*tr.L && r.s>=tr.entry+r.completed*tr.L && session.needsStop(r)) session.enterPit(r,prev);
      session.checkMerge(r);
      // The marshals take a stopped car away after ten seconds, once the player does not see it go, or after thirty.
      if (r.retired == null || r.v) r.stopped = null;
      else {
        r.stopped ??= session.t;
        const d = gap(r, p, tr.L), still = session.t - r.stopped;
        if (still > 30 || (still > 10 && (d > 25 || d < -290))) r.out = true;
      }
    }
    // When three cars squeeze into a two-car gap, moving the middle car
    // sideways can recreate the previous contact. Settle the queue nose-to-tail.
    for (let pass = 0; pass < 3 + cars.length; pass++) {
      let changed = false;
      for (let i = 0; i < cars.length; i++)
        for (let j = i + 1; j < cars.length; j++) {
          const a = cars[i],
            b = cars[j],
            d = gap(a, b, tr.L);
          if (a.pit >= 0 || b.pit >= 0 || Math.abs(d) >= 5.35 || Math.abs(a.lat - b.lat) >= 2.08) continue;
          changed = true;
          const front = d >= 0 ? b : a,
            back = front === a ? b : a;
          if (pass < 3 && Math.abs(front.lat - back.lat) > 1.3 && Math.abs(d) < 5.05) {
            const sign = Math.sign(front.lat - back.lat);
            // Each car takes the flank of the other along the length that they share.
            const closing = sign * (drift(back) - drift(front)), shared = 2.675 - Math.abs(d) / 2;
            if (!pass && closing>0) {
              session.impulse(back,front,closing,sign,-sign*Math.abs(d)/2);
              // The player receives the impulse in body space. Resolve its
              // counterpart in track coordinates for the reduced model.
              if (back!==p) back.lateralSpeed -= sign*closing*0.57;
              if (front!==p) front.lateralSpeed += sign*closing*0.57;
            }
            session.contact(back, [sign, 0.3, -Math.abs(d) / 2], [-sign, 0, 0], closing, shared);
            session.contact(front, [-sign, 0.3, Math.abs(d) / 2], [sign, 0, 0], closing, shared);
            const edge = tr.at(front.s).w - 1.16;
            front.lat = clamp(back.lat + sign * 2.1, -edge, edge);
            const rearEdge = tr.at(back.s).w - 1.16;
            back.lat = clamp(front.lat - sign * 2.1, -rearEdge, rearEdge);
            if (Math.abs(front.lat - back.lat) >= 2.08) continue;
          }
          back.s -= 5.36 - Math.abs(d);
          // Nose to tail: the nose of the rear car meets the tail of the front car across the width that they share.
          const across = front.lat - back.lat, width = 1.04 - Math.abs(across) / 2;
          session.contact(back, [across / 2, 0.3, -2.65], [0, 0, 1], back.v - front.v, width);
          session.contact(front, [-across / 2, 0.3, 2.4], [0, 0, -1], back.v - front.v, width);
          session.impulse(back,front,back.v-front.v,0,across/2);
        }
      if (!changed) break;
    }
    for (const r of active) session.timing(r);
  }
  const raceNumber = value => clamp(Math.round(Number(value)||1),1,99);
  Object.assign(AP, { raceNumber, teams, grid, opponents, racingLine, advance, gap });
})(AP);
