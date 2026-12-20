(function ({ clamp, mod, lerp, smooth, limits, pitRules }) {
  const raceLaps = (value) => clamp(Math.round(Number(value) || 3), 1, 12);

  // Single-track model. Resolve the two axle forces in the car's local frame.
  // Digital pedals ramp in to let the driver trail brake and modulate wheelspin.
  function expert(p, dt, gas, brake, input, q, grip) {
    const v = p.v, speed = Math.max(6, v), wheelbase = 3.35;
    p.throttle = lerp(p.throttle, gas, 1 - Math.exp(-dt * (gas ? 5 : 12)));
    p.pressure = lerp(p.pressure, brake, 1 - Math.exp(-dt * 10));
    p.steer = lerp(p.steer, input, 1 - Math.exp(-dt * 6));
    const lock = clamp(105 / (speed * speed) + 0.045, 0.055, 0.53);
    const frontSlip = p.steer * lock - Math.atan2(p.sideSpeed + 1.8 * p.spin, speed);
    const rearSlip = -Math.atan2(p.sideSpeed - 1.55 * p.spin, speed);
    const load = (16 + 0.0048 * v * v) * grip;
    const front = load * clamp(1.55 / wheelbase - p.accel * 0.005, 0.34, 0.62);
    const rear = load - front;
    const brakes = p.pressure * 28;
    const drive = p.throttle * Math.min(13, 660 / speed);
    const fx = -Math.min(0.58 * brakes, front * 0.97);
    const rx = clamp(drive - 0.42 * brakes, -rear * 0.97, rear * 0.98);
    const lateral = (angle, limit, longitudinal) =>
      Math.sqrt(Math.max(0, limit ** 2 - longitudinal ** 2)) * Math.tanh(12 * angle);
    const fy = lateral(frontSlip, front, fx), ry = lateral(rearSlip, rear, rx);
    p.accel = fx + rx - 0.48 - 0.00115 * v * v - 9.81 * q.grade - Math.abs(fy * p.steer * lock);
    p.v = clamp(v + dt * p.accel, 0, 88);
    p.brakes = p.pressure > 0.08;
    const dynamic = smooth((p.v - 4) / 5);
    const yawRate = p.spin + dt * ((1.8 * fy - 1.55 * ry) / 1.85 - 0.48 * p.spin);
    p.spin = lerp(p.v * Math.tan(p.steer * lock) / wheelbase, clamp(yawRate, -2, 2), dynamic);
    p.sideSpeed = dynamic * clamp(p.sideSpeed + dt * (fy + ry - v * p.spin), -0.5 * p.v, 0.5 * p.v);
    return p.spin;
  }

  class Session {
    constructor(tr, cfg, order = null) {
      this.tr = tr;
      this.cfg = { ...cfg };
      this.wet = cfg.weather === 2;
      this.speedLimit = limits(tr, this.wet);
      this.qualifying = !!(cfg.mode && cfg.qualifying && !order);
      this.race = !!cfg.mode && !this.qualifying;
      this.wear = this.race && !!cfg.wear;
      this.laps = this.race ? raceLaps(cfg.laps) : Infinity;
      this.t = 0;
      const driver = AP.grid[cfg.car] || AP.grid[0];
      this.player = {
        ...driver, v: 0, yaw: 0, steer: 0, travel: 0, brakes: false,
        throttle: 0, pressure: 0, spin: 0, sideSpeed: 0, accel: 0,
      };
      this.rivals = cfg.mode ? AP.opponents(driver.id) : [];
      this.cars = [...this.rivals, this.player];
      this.cars.forEach((car, i) => {
        const slot = AP.grid[order ? order.indexOf(car.id) : i];
        Object.assign(car, {
          s: cfg.mode ? slot.s : 0, lat: cfg.mode ? slot.lat : 0,
          pit: -1, pitTime: 0, served: false, pitVisits: 0, freshAt: 0, merging: false,
          lapStart: 0, completed: 0, best: Infinity, finish: null,
        });
      });
      this.line = cfg.mode ? AP.racingLine(tr) : [];
      this.penalty = 0;
      this.lastImpact = this.lastCut = -10;
      this.pitRequest = false;
      this.lapTimes = [];
      this.hit = 0;
      this.position = this.order().indexOf(this.player) + 1;
      this.trace = [];
      this.replay = null;
      this.recordFrame(0);
    }
    get finished() {
      return this.qualifying ? this.t >= 600 : !!this.player.finish;
    }
    get lap() { return Math.min(this.laps, this.player.completed + 1); }
    get lapStart() { return this.player.lapStart; }
    get pitTime() { return this.player.pitTime; }
    get pitVisits() { return this.player.pitVisits; }
    get sample() { return this.sampleFor(this.player); }
    sampleFor(p) { return p.pit < 0 ? this.tr.at(p.s) : this.tr.pit.at(p.pit); }
    get time() { return this.player.finish ?? this.t + this.penalty; }
    order() {
      return this.cars.slice().sort((a, b) => {
        if (this.qualifying) return a.best - b.best || b.s - a.s;
        if (a.finish || b.finish) return (a.finish || Infinity) - (b.finish || Infinity);
        return b.s - a.s;
      });
    }
    solid(p) { return this.race && !p.finish && p.pit < 0 && !p.merging; }
    checkMerge(p) {
      if (p.merging && p.s > p.clearAt && !this.cars.some((b) =>
        b !== p && !b.finish && b.pit < 0 && Math.abs(AP.gap(p, b, this.tr.L)) < 8 &&
        Math.abs(p.lat - b.lat) < 2.5)) p.merging = false;
    }
    tyreAge(p) { return this.wear ? Math.max(0, (p.s - p.freshAt) / this.tr.L) : 0; }
    grip(p) {
      const age = this.tyreAge(p);
      return 1 - 0.16 * Math.min(1, age / 5) ** 2 - 0.55 * smooth((age - 5) / 0.22);
    }
    impact(f = 0.56) {
      if (this.t - this.lastImpact > 0.47) {
        this.player.v *= f;
        this.lastImpact = this.t;
        this.hit = 1;
      }
    }
    resetRoad() {
      if (this.player.pit >= 0) return;
      Object.assign(this.player, { lat: 0, yaw: 0, v: 0, steer: 0, sideSpeed: 0, spin: 0,
        throttle: 0, pressure: 0, accel: 0 });
      this.penalty += 2;
      this.invalid = true;
    }
    enterPit(p, prev) {
      const { L, entry } = this.tr;
      const origin = Math.floor(prev / L) * L + entry;
      if (!this.race || prev < 0 || p.completed + 1 >= this.laps || prev >= origin || p.s < origin) return;
      Object.assign(p, { pit: 0, origin, entryLat: p.lat, served: false, pitTime: 0,
        yaw: 0, steer: 0, spin: 0, sideSpeed: 0, accel: 0, throttle: 0, pressure: 0 });
      if (p === this.player) this.pitRequest = false;
    }
    drivePit(p, dt) {
      const { tr } = this, { stop, release, offset, limit } = pitRules;
      if (p.pitTime > 0) {
        p.pitTime = Math.max(0, p.pitTime - dt);
        if (!p.pitTime) {
          p.served = true;
          p.pitVisits++;
          p.freshAt = (p.completed + 1) * tr.L;
        }
        return;
      }
      const target = p.pit >= release ? Math.min(37, this.speedLimit[tr.at(tr.exit).i])
        : p.served ? limit : Math.min(limit, Math.sqrt(23 * Math.max(0, stop - p.pit)));
      p.brakes = p.v > target;
      p.v = Math.min(target, p.v + dt * 10);
      p.pit = Math.min(tr.pit.L, p.pit + dt * p.v);
      if (p.pit >= stop - 0.01 && !p.served) {
        p.pit = stop;
        p.v = 0;
        p.pitTime = 3;
        p.brakes = true;
      }
      p.travel += dt * p.v;
      const old = p.lat;
      p.lat = p.entryLat * (1 - smooth(p.pit / 20)) +
        offset * smooth(1 - Math.abs(p.pit - stop) / 22);
      p.yaw = Math.atan2(p.lat - old, Math.max(0.01, dt * p.v));
      p.s = p.origin + (p.pit / tr.pit.L) * (tr.L - tr.entry + tr.exit);
      if (p.pit >= tr.pit.L) {
        p.pit = -1;
        p.merging = true;
        p.clearAt = p.s + 15;
      }
    }
    driveRoad(p, dt, key) {
      const q = this.sample, assist = this.cfg.assist, grip = this.grip(p);
      const boost = (this.wet ? 0.72 : 1) * grip;
      const gas = +!!key.go, brake = +!!key.stop, inp = +!!key.right - +!!key.left;
      const prev = p.s;
      let rate;
      if (assist === 2) rate = expert(p, dt, gas, brake, inp, q, boost);
      else {
        const lim = this.speedLimit[q.i] * Math.sqrt(grip);
        const target = assist === 0 ? lim * 1.04 : lim * 1.21 + 1;
        p.brakes = !!brake || p.v > target + 0.65;
        const acc = gas * (13.7 - 0.075 * p.v) * boost - 1.6 - 0.0008 * p.v ** 2 - 9 * q.grade;
        p.v = clamp(p.v + dt * (p.brakes ? -23 * boost : acc), 0, 88);
        p.steer = lerp(p.steer, inp, 1 - Math.exp(-dt * 8.6));
        const kmax = Math.min(0.235, (25 * boost) / Math.max(1, p.v ** 2));
        const turn = q.k * (assist ? 0.71 : 0.955) +
          p.steer * Math.min(0.145, 33 / Math.max(1, p.v ** 2)) -
          (!assist && !inp ? 0.0065 * p.lat : 0);
        rate = p.v * clamp(turn, -kmax, kmax) - p.yaw * (assist ? 3.9 : 5.7);
      }
      const progress = (p.v * Math.cos(p.yaw) - p.sideSpeed * Math.sin(p.yaw)) /
        clamp(1 - p.lat * q.k, 0.55, 1.65);
      p.yaw = clamp(p.yaw + dt * (rate - progress * q.k), -1.15, 1.15);
      p.lat += dt * (p.v * Math.sin(p.yaw) + p.sideSpeed * Math.cos(p.yaw));
      p.s += progress * dt;
      const side = Math.sign(p.lat), extra = AP.runoff(mod(prev, this.tr.L), side);
      const bound = q.w - 1.16;
      if (extra && Math.abs(p.lat) > q.w + 0.12 && prev > (this.cutUntil ?? -1)) {
        this.penalty += 3;
        this.invalid = true;
        this.lastCut = this.t;
        this.cutUntil = prev + 40;
      }
      if (Math.abs(p.lat) > bound + extra) {
        p.lat = side * (bound + extra - 0.04);
        if ((p.yaw * p.v + p.sideSpeed) * side > 0) {
          if (!extra) this.impact(assist === 0 ? 0.75 : 0.54);
          p.yaw = extra ? 0 : -0.095 * side;
          p.spin = p.sideSpeed = 0;
        }
      }
      if (this.pitRequest) this.enterPit(p, prev);
      this.checkMerge(p);
    }
    recordFrame(elapsed) {
      if (this.cfg.mode || this.invalid) return;
      const p = this.player, a = this.trace, ms = Math.round(elapsed * 1000);
      if (a.length && ms - a.at(-1)[0] < 100) return;
      a.push([ms, Math.round(mod(p.s, this.tr.L) * 100), Math.round(p.lat * 100), Math.round(p.yaw * 1000)]);
    }
    get ghost() {
      const a = this.replay?.frames, ms = (this.time - this.lapStart) * 1000;
      if (!a || a.length < 2 || ms > a.at(-1)[0]) return null;
      let l = 0, h = a.length - 1;
      while (h > l + 1) {
        const i = (h + l) >> 1;
        if (a[i][0] <= ms) l = i;
        else h = i;
      }
      const f = (ms - a[l][0]) / Math.max(1, a[h][0] - a[l][0]);
      const value = (i) => lerp(a[l][i], a[h][i], f);
      return { s: value(1) / 100, lat: value(2) / 100, yaw: value(3) / 1000, travel: value(1) / 100,
        steer: 0, pit: -1, ghost: true, team: { color: "#78f7ff", accent: "#fff" }, number: "" };
    }
    timing(p) {
      if (p.s < (p.completed + 1) * this.tr.L) return;
      const me = p === this.player, time = me ? this.time : this.t;
      const elapsed = time - p.lapStart;
      p.completed++;
      p.lapStart = time;
      if (!me || !this.invalid) p.best = Math.min(p.best, elapsed);
      if (p.completed === this.laps) p.finish = time;
      if (!me) return;
      this.lapTimes.push(elapsed);
      this.pitRequest = false;
      this.lastValid = !this.invalid;
      if (!this.cfg.mode && !this.invalid && elapsed < (this.replay?.time ?? Infinity)) {
        this.trace.push([Math.round(elapsed * 1000), Math.round(this.tr.L * 100),
          Math.round(p.lat * 100), Math.round(p.yaw * 1000)]);
        this.replay = { time: elapsed, frames: this.trace };
      }
      this.trace = [];
      this.invalid = false;
    }
    step(dt, key) {
      if (this.finished) return;
      if (this.qualifying) dt = Math.min(dt, 600 - this.t);
      this.t += dt;
      this.hit = Math.max(0, this.hit - 3 * dt);
      const p = this.player;
      if (p.pit >= 0) this.drivePit(p, dt);
      else {
        this.driveRoad(p, dt, key);
        p.travel += dt * p.v;
      }
      if (this.rivals.length) AP.advance(this, dt);
      this.timing(p);
      // A trailing rival can still beat the player's corrected finish time.
      while (p.finish > this.t && this.rivals.some((r) => !r.finish)) {
        const step = Math.min(1 / 90, p.finish - this.t);
        this.t += step;
        AP.advance(this, step);
      }
      this.recordFrame(this.time - this.lapStart);
      this.position = this.rivals.length ? this.order().indexOf(p) + 1 : 1;
    }
  }
  Object.assign(AP, { raceLaps, Session });
})(AP);
