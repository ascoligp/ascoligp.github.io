(function ({ clamp, mod, lerp, smooth, limits, pitRules, drsLines, pitExit, sectors }) {
  const raceLaps = (value) => clamp(Math.round(Number(value) || 3), 1, 12);
  // Top speed of each gear in km/h, at the limiter. Each top is less than 1 / 0.62 times the one
  // before, so a shift at the limiter lands inside the useful band of the next gear.
  const gearTops = [72, 109, 141, 174, 207, 244, 281, 335];

  // Drive in world coordinates. Project the result back onto the road's
  // local axes so a bend changes relative yaw without steering the car.
  function manualStep(tr, p, q, dt, input, maxTurn) {
    if (p.steer * input <= 0) p.steer = 0;
    p.steer = Math.sign(input) * Math.min(Math.abs(input), Math.abs(p.steer) + dt * 5);
    const distance = p.v * dt;
    const turn = distance * p.steer * Math.min(0.145, maxTurn);
    const heading = Math.atan2(q.dz, q.dx) + p.yaw;
    const x = q.x - p.lat * q.dz + distance * Math.cos(heading + turn / 2);
    const z = q.z + p.lat * q.dx + distance * Math.sin(heading + turn / 2);
    let next = q, distanceAlong = q.s;
    for (let i = 0; i < 5; i++) {
      const along = (x - next.x) * next.dx + (z - next.z) * next.dz;
      if (Math.abs(along) < 1e-7) break;
      distanceAlong += along / clamp(1 - p.lat * next.k, 0.5, 1.65);
      next = tr.at(distanceAlong);
    }
    p.lat = (z - next.z) * next.dx - (x - next.x) * next.dz;
    const relative = heading + turn - Math.atan2(next.dz, next.dx);
    p.yaw = Math.atan2(Math.sin(relative), Math.cos(relative));
    return distanceAlong;
  }

  class Session {
    constructor(tr, cfg, order = null) {
      this.tr = tr;
      this.cfg = { ...cfg };
      this.qualifying = !!(cfg.mode && cfg.qualifying && !order);
      this.race = !!cfg.mode && !this.qualifying;
      this.variable = this.race && cfg.weather === 3;
      this.wet = cfg.weather === 2 || (this.variable && Math.random() < 0.3);
      this.rain = this.clouds = this.water = +this.wet;
      this.speedLimit = limits(tr, this.wet);
      this.pitSpeed = limits(tr.pit, this.wet, this.speedLimit[tr.at(tr.exit).i]);
      if (this.variable) {
        this.front = 12 + Math.random() * 32;
        this.waterStep = this.water * 100;
        this.profiles = [false, true].map(wet => {
          const road = limits(tr, wet);
          return [road, limits(tr.pit, wet, road[tr.at(tr.exit).i])];
        });
      }
      this.wear = this.race && !!cfg.wear;
      // Share of a car written off per 30 m/s lost in an impact: off, light, moderate, realistic.
      this.damage = this.race ? [0, 0.35, 0.7, 1][cfg.damage] || 0 : 0;
      this.laps = this.race ? raceLaps(cfg.laps) : Infinity;
      this.t = 0;
      const driver = AP.grid[cfg.car] || AP.grid[0];
      this.player = {
        ...driver, v: 0, yaw: 0, steer: 0, travel: 0, brakes: false, gear: 1,
      };
      this.rivals = cfg.mode ? AP.opponents(driver.id) : [];
      if (this.race && !order) {
        for (let i = this.rivals.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [this.rivals[i], this.rivals[j]] = [this.rivals[j], this.rivals[i]];
        }
      }
      this.cars = [...this.rivals, this.player];
      this.cars.forEach((car, i) => {
        const slot = AP.grid[order ? order.indexOf(car.id) : i];
        Object.assign(car, {
          s: cfg.mode ? slot.s : 0, lat: cfg.mode ? slot.lat : 0,
          pit: -1, pitTime: 0, served: false, pitVisits: 0, freshAt: 0, merging: false,
          drs: 0, flap: 0, drsAt: -1, tow: 0, wake: 0, dirty: 0,
          lapStart: 0, completed: 0, best: Infinity, finish: null,
          crossings: [], splits: [], nextSector: 0,
          damage: 0, body: null,
        });
      });
      this.line = cfg.mode ? AP.racingLine(tr) : [];
      this.gapUntil = 0;
      this.fastestSectors = sectors.map(() => Infinity);
      this.personalSectors = sectors.map(() => Infinity);
      this.splitStatus = [];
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
      return (1 - 0.16 * Math.min(1, age / 5) ** 2 - 0.55 * smooth((age - 5) / 0.22)) * (1 - 0.16 * p.dirty) * (1 - 0.25 * p.damage);
    }
    // Seconds to the nearest car ahead on the road.
    gapAhead(p) {
      let d = Infinity;
      for (const b of this.cars) {
        const g = b === p || b.finish || b.pit >= 0 ? 0 : AP.gap(p, b, this.tr.L);
        if (g > 0 && g < d) d = g;
      }
      return d / Math.max(p.v, 1);
    }
    // Slipstream and dirty air from the strongest wake among the cars ahead. A wake is full in line, fades
    // to nothing at a half-width of 2.2 m + 1.5% of the gap and decays to nothing by 120 m. p.tow (35 m)
    // cuts drag. p.wake (18 m) is lost downforce, so it grows with the square of the speed; p.dirty is
    // its share in a bend.
    updateAero(p) {
      let tow = 0, wake = 0;
      for (const b of this.cars) {
        const d = b === p || b.finish || b.pit >= 0 ? 0 : AP.gap(p, b, this.tr.L);
        if (d <= 0 || d >= 120) continue;
        const f = (1 - smooth((Math.abs(b.lat - p.lat) - 0.5) / (1.7 + 0.015 * d))) * (1 - smooth((d - 80) / 40));
        tow = Math.max(tow, f * Math.exp(-d / 35));
        wake = Math.max(wake, f * Math.exp(-d / 18));
      }
      const corner = clamp((Math.abs(this.tr.at(p.s).k) - 0.004) / 0.008, 0, 1);
      p.tow = p.pit < 0 ? tow : 0;
      p.wake = p.pit < 0 ? wake * Math.min(1.3, (p.v / 70) ** 2) : 0;
      p.dirty = p.wake * corner;
    }
    // p.drs: 0 closed, 1 available, 2 open. A dry zone is free outside races. In a race it
    // needs a completed lap and a car less than a second ahead on entering the zone.
    updateDrs(p) {
      this.updateAero(p);
      // Only a new activation line grants DRS. Crossing the lap line or
      // rolling off the throttle does not close an already open flap.
      if (p.drsAt >= 0 && p.s >= p.drsAt && p.pit < 0 &&
          drsLines.some(s => s > mod(p.drsAt,this.tr.L) && s <= mod(p.s,this.tr.L))) {
        p.drs = +(!this.race || (p.completed > 0 && this.gapAhead(p) < 1));
      }
      p.drsAt = p.s;
      if (p.brakes || this.wet || p.pit >= 0) p.drs = 0;
      else if (p.drs && p !== this.player) p.drs = 2;
    }
    toggleDrs() {
      const p = this.player;
      if (p.drs && !p.brakes && p.pit < 0) p.drs = 3 - p.drs;
      return p.drs;
    }
    get onLimiter() { return this.player.pit >= 0 && this.player.pit < pitRules.release; }
    autoGear(p) {
      if (this.cfg.gearbox && !this.onLimiter) return;
      const kmh = Math.round(p.v * 3.6);
      p.gear = 1;
      while (p.gear < 8 && kmh >= gearTops[p.gear - 1]) p.gear++;
    }
    // Revs for the rev lights and the engine sound, from 0 at idle to 1 at the limiter of the gear.
    revs(p = this.player) {
      const kmh = Math.round(p.v * 3.6), top = gearTops[p.gear - 1], low = gearTops[p.gear - 2] || 0;
      return clamp(kmh < low ? 0.56 * kmh / low : p.gear > 1 ? 0.56 + 0.44 * (kmh - low) / (top - low)
        : 0.12 + 0.88 * kmh / top, 0, 1);
    }
    // Sequential gearbox: +1 up, -1 down. A downshift that takes the revs more than 2% over the limiter is refused.
    shift(direction) {
      const p = this.player, gear = p.gear + direction;
      if (!this.cfg.gearbox || this.onLimiter || gear < 1 || gear > 8 ||
        (direction < 0 && p.v * 3.6 > 1.02 * gearTops[gear - 1])) return false;
      p.gear = gear;
      return true;
    }
    // Share of the drive left in a sequential gear: all of it from 62% of the top of the gear to the
    // limiter, about a third near idle, none at the limiter. First gear pulls away on the clutch.
    band(p) {
      if (!this.cfg.gearbox) return 1;
      const r = p.v * 3.6 / gearTops[p.gear - 1];
      return r >= 1 ? 0 : p.gear === 1 ? 1 : 0.35 + 0.65 * smooth((r - 0.25) / 0.37);
    }
    // Engine braking with the throttle closed, from 0.4 m/s² near idle to 3 m/s² at the limiter.
    engineBrake(p) {
      return 0.4 + 2.6 * Math.min(1, p.v * 3.6 / gearTops[p.gear - 1]) ** 2;
    }
    // Share of the aerodynamic drag that is left with the flap open and in the tow. Damage adds up to 120%.
    drag(p) { return (p.drs === 2 ? 0.45 : 1) * (1 - 0.34 * p.tow) * (1 + 1.2 * p.damage); }
    // Returns the speed that the impact removes.
    impact(f = 0.56) {
      if (this.t - this.lastImpact > 0.47) {
        const p = this.player, lost = p.v * (1 - f);
        p.damage = Math.min(1, p.damage + this.damage * p.v * (1 - f) / 30);
        p.v *= f;
        this.lastImpact = this.t;
        this.hit = 1;
        return lost;
      }
      return 0;
    }
    // Contact event for the body shell of body.js, in car coordinates: x to the right, y up, z to the rear.
    // The normal points into the car. `half` is the half-width of the face of another car. The simulation
    // runs without body.js: a contact then leaves no shape.
    contact(p, point, normal, speed, half) {
      if (this.damage && AP.body) AP.body.hit(p, point, normal, speed, half);
    }
    resetRoad() {
      if (this.player.pit >= 0) return;
      Object.assign(this.player, { lat: 0, yaw: 0, v: 0, steer: 0, brakes: false, gear: 1 });
      this.penalty += 2;
      this.invalid = true;
    }
    enterPit(p, prev) {
      const { L, entry } = this.tr;
      const origin = Math.floor(prev / L) * L + entry;
      if (!this.race || prev < 0 || p.completed + 1 >= this.laps || prev >= origin || p.s < origin) return;
      Object.assign(p, { pit: 0, origin, entryLat: p.lat, served: false, pitTime: 0,
        yaw: 0, steer: 0, drs: 0, drsAt: -1, tow: 0, dirty: 0, wake: 0 });
      if (p === this.player) this.pitRequest = false;
    }
    drivePit(p, dt) {
      const { tr } = this, { release, offset, limit } = pitRules;
      const stop = pitRules.stop(p.id);
      if (p.pitTime > 0) {
        p.pitTime = Math.max(0, p.pitTime - dt);
        if (!p.pitTime) {
          p.served = true;
          p.pitVisits++;
          p.freshAt = (p.completed + 1) * tr.L;
          p.damage = 0;
          p.body = null;
        }
        return;
      }
      const target = p.pit >= release ? Math.min(37, this.pitSpeed[tr.pit.at(p.pit).i])
        : p.served ? limit : Math.min(limit, Math.sqrt(23 * Math.max(0, stop - p.pit)));
      p.brakes = p.v > target;
      p.v = Math.min(target, p.v + dt * 10);
      p.pit = Math.min(tr.pit.L, p.pit + dt * p.v);
      if (p.pit >= stop - 0.01 && !p.served) {
        p.pit = stop;
        p.v = 0;
        p.pitTime = 3 + 5 * p.damage;
        p.brakes = true;
      }
      p.travel += dt * p.v;
      const old = p.lat;
      p.lat = p.entryLat * (1 - smooth(p.pit / 30)) +
        offset * smooth(1 - Math.abs(p.pit - stop) / 15);
      p.yaw = Math.atan2(p.lat - old, Math.max(0.01, dt * p.v));
      this.pitProgress(p);
    }
    pitProgress(p) {
      const { tr } = this;
      p.pit = Math.min(tr.pit.L, p.pit);
      p.s = p.origin + (p.pit / tr.pit.L) * (tr.L - tr.entry + tr.exit);
      if (p.pit >= tr.pit.L) {
        p.pit = -1;
        p.lat += pitExit.offset;
        p.drsAt = p.s;
        p.merging = true;
        p.clearAt = p.s + 15;
      }
    }
    driveRoad(p, dt, key) {
      const q = this.sample, assist = this.cfg.assist, grip = this.grip(p);
      const pit = p.pit >= 0, path = pit ? this.tr.pit : this.tr;
      const boost = (1 - 0.28 * this.water) * grip;
      // key.tilt is the analog steering of a phone, sensor or strip, from -1 to 1. It is smooth already, so it
      // skips most of the lag that turns a key press into a steering movement.
      const gas = +!!key.go, brake = +!!key.stop, keys = +!!key.right - +!!key.left,
        inp = clamp(keys + (key.tilt || 0), -1, 1), analog = !keys && key.tilt != null;
      const prev = p.s;
      const manual = assist === 2;
      const lim = (pit ? this.pitSpeed : this.speedLimit)[q.i] * Math.sqrt(grip);
      const target = assist === 0 ? lim * 1.04 : lim * 1.21 + 1;
      p.brakes = !!brake || (!manual && p.v > target + 0.65);
      if (!pit) this.updateDrs(p);
      this.autoGear(p);
      const acc = gas * (13.7 - 0.075 * p.v) * boost * this.band(p) - 1.6 - 0.0008 * this.drag(p) * p.v ** 2 -
        9 * q.grade - (gas ? 0 : this.engineBrake(p));
      // The lost downforce of the wake also cuts braking on a straight; in a bend grip holds that share.
      // Rivals keep their own braking controller in field.js.
      const stop = 23 * boost * (1 - 0.16 * (p.wake - p.dirty));
      p.v = clamp(p.v + dt * (p.brakes ? -stop : acc), 0, 88);
      const kmax = Math.min(0.235, (25 * boost) / Math.max(1, p.v ** 2));
      let next;
      if (manual) {
        next = manualStep(path, p, q, dt, inp, kmax);
      } else {
        p.steer = lerp(p.steer, inp, 1 - Math.exp(-dt * (analog ? 20 : 8.6)));
        const turn = q.k * (assist ? 0.71 : 0.955) +
          p.steer * Math.min(0.145, 33 / Math.max(1, p.v ** 2)) -
          (!assist && !inp ? 0.0065 * p.lat : 0);
        const rate = p.v * clamp(turn, -kmax, kmax) - p.yaw * (assist ? 3.9 : 5.7);
        const progress = p.v * Math.cos(p.yaw) / clamp(1 - p.lat * q.k, 0.55, 1.65);
        p.yaw = clamp(p.yaw + dt * (rate - progress * q.k), -1.15, 1.15);
        p.lat += dt * p.v * Math.sin(p.yaw);
        next = q.s + progress * dt;
      }
      if (pit) p.pit = Math.max(pitRules.release, next);
      else p.s = next;
      const side = Math.sign(p.lat), extra = pit ? 0 : AP.runoff(mod(next,this.tr.L),side);
      const bound = path.at(next).w - 1.16;
      // The solid line guides the exit without a wall impact. Allow
      // steering while keeping both axles clear of the paint on the left.
      if (pit && next >= pitExit.line) {
        const room = Math.max(0,bound-0.09-1.76*Math.abs(Math.sin(p.yaw)));
        if (p.lat < -room || (!room && p.yaw < 0)) {
          p.yaw = Math.max(0,p.yaw);
          p.lat = Math.max(p.lat,-room);
        }
      }
      const contact = Math.abs(p.lat) > bound + extra;
      if (contact) p.lat = side * (bound + extra - 0.04);
      if (extra && prev > (this.cutUntil ?? -1) && AP.offTrack(path,p)) {
        this.penalty += 3;
        this.invalid = true;
        this.lastCut = this.t;
        this.cutUntil = prev + 40;
      }
      if (contact && p.yaw * p.v * side > 0) {
        const a = Math.abs(p.yaw), lateral = p.v * Math.sin(a);
        this.contact(p, [side * 0.99, 0.3, -2.3], [-side * Math.cos(a), 0, Math.sin(a)],
          lateral + this.impact(assist === 0 ? 0.75 : 0.54));
        p.yaw = -0.095 * side;
      }
      if (!pit && this.pitRequest) this.enterPit(p, prev);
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
    sectorColor(i) {
      const status = this.splitStatus[i];
      if (!status) return AP.sectorColors.neutral;
      // Another car can take the outright best after the player's crossing.
      if (Math.round(this.player.splits[i] * 1000) === this.fastestSectors[i]) return AP.sectorColors.fastest;
      return AP.sectorColors[status];
    }
    timing(p) {
      const me = p === this.player, time = me ? this.time : this.t;
      const line = (p.completed + 1) * this.tr.L;
      while (p.nextSector < sectors.length) {
        const i = p.nextSector, end = sectors[i + 1]?.start;
        if (p.s < (end ? p.completed * this.tr.L + end : line)) return;
        const index = (this.race ? p.completed * sectors.length : 0) + i;
        if (!i) {
          p.splits = [];
          if (me) this.splitStatus = [];
        }
        const split = time - (i ? p.crossings[index - 1] : p.lapStart);
        p.splits.push(split);
        if (!me || !this.invalid) {
          const ms = Math.round(split * 1000);
          this.fastestSectors[i] = Math.min(this.fastestSectors[i], ms);
          if (me) {
            const best = this.personalSectors[i];
            this.splitStatus[i] = !Number.isFinite(best) || ms === best ? "neutral" :
              ms < best ? "personal" : "slower";
            this.personalSectors[i] = Math.min(best, ms);
          }
        }
        p.crossings[index] = time;
        p.nextSector++;
        if (me && this.race) {
          // Compare clocks at the same line on the same lap, even across a pit stop.
          const previous = Math.max(...this.rivals.map(r => r.crossings[index] ?? -Infinity));
          this.sectorGap = this.t - previous;
          this.gapUntil = Number.isFinite(previous) ? this.t + 5 : 0;
        }
      }
      p.nextSector = 0;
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
    weatherStep(dt) {
      if (this.t >= this.front) {
        this.startFront = this.t;
        this.duration = 26 + Math.random() * 22;
        this.from = this.rain;
        this.to = this.rain > 0 ? 0 : 0.45 + Math.random() * 0.55;
        this.front += this.duration + 50 + Math.random() * 90;
      }
      if (this.startFront == null) return;
      // Cloud cover precedes the shower and lingers after it. Standing
      // water dissipates much more slowly than it accumulates.
      const t = (this.t - this.startFront) / this.duration;
      this.clouds = this.to ? smooth(t / 0.65) : 1 - smooth((t - 0.35) / 0.65);
      this.rain = lerp(this.from, this.to, smooth((t - (this.to ? 0.35 : 0)) / 0.65));
      this.water += (this.rain - this.water) * (1 - Math.exp(-dt / (this.rain > this.water ? 9 : 48)));
      this.wet = this.rain > 0.1 || this.water > 0.22;
      const step = Math.round(this.water * 100);
      if (step === this.waterStep) return;
      this.waterStep = step;
      for (const [j, speeds] of [this.speedLimit, this.pitSpeed].entries())
        for (let i = 0; i < speeds.length; i++)
          speeds[i] = lerp(this.profiles[0][j][i], this.profiles[1][j][i], step / 100);
    }
    step(dt, key) {
      if (this.finished) return;
      if (this.qualifying) dt = Math.min(dt, 600 - this.t);
      this.t += dt;
      if (this.variable) this.weatherStep(dt);
      this.hit = Math.max(0, this.hit - 3 * dt);
      const p = this.player;
      if (this.onLimiter) this.drivePit(p, dt);
      else {
        const exiting = p.pit >= 0;
        this.driveRoad(p, dt, key);
        if (exiting) this.pitProgress(p);
        p.travel += dt * p.v;
      }
      this.autoGear(p);
      if (this.rivals.length) AP.advance(this, dt);
      for (const car of this.cars)
        car.flap = clamp(car.flap + dt * (car.drs === 2 ? 4 : -7), 0, 1);
      for (const car of this.cars) if (car.body && car.body.awake) AP.body.step(car.body, dt);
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
    // Run the remaining field to the flag for actual gaps. Keep a stalled
    // car from blocking classification indefinitely.
    classify() {
      if (!this.player.finish) return;
      const deadline = this.t + 240 * this.laps;
      while (this.rivals.some(r => !r.finish) && this.t < deadline) {
        this.t += 1 / 90;
        AP.advance(this, 1 / 90);
      }
      this.position = this.order().indexOf(this.player) + 1;
    }
  }
  Object.assign(AP, { raceLaps, gearTops, Session });
})(AP);
