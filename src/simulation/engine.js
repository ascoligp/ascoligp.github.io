(function ({ clamp, mod, lerp, limits }) {
  class Session {
    constructor(tr, cfg) {
      this.tr = tr;
      this.cfg = { ...cfg };
      this.wet = cfg.weather === 2;
      this.speedLimit = limits(tr, this.wet);
      this.laps = cfg.mode === 0 ? 1 : 3;
      this.t = 0;
      this.player = {
        s: 0,
        v: 0,
        lat: cfg.mode ? 1.45 : 0,
        yaw: 0,
        steer: 0,
        travel: 0,
        pit: -1,
        done: false,
        brakes: false,
      };
      Object.assign(this.player, AP.grid.at(-1), cfg.mode ? {} : { s: 0, lat: 0 });
      this.rivals = cfg.mode ? AP.opponents() : [];
      this.line = cfg.mode ? AP.racingLine(tr) : [];
      this.penalty = 0;
      this.lastImpact = -10;
      this.pitRequest = false;
      this.pitTime = 0;
      this.pitserved = false;
      this.lapTimes = [];
      this.lapStart = 0;
      this.position = this.rivals.length + 1;
      this.hit = 0;
      this.pitVisits = 0;
    }
    get finished() {
      return this.player.done;
    }
    get lap() {
      return Math.min(this.laps, Math.max(1, 1 + Math.floor(this.player.s / this.tr.L)));
    }
    get sample() {
      const p = this.player;
      return p.pit < 0 ? this.tr.at(p.s) : this.tr.pit.at(p.pit);
    }
    get time() {
      return this.t + this.penalty;
    }
    impact(f = 0.56) {
      if (this.t - this.lastImpact > 0.47) {
        this.player.v *= f;
        this.lastImpact = this.t;
        this.hit = 1;
      }
    }
    resetRoad() {
      const p = this.player;
      p.lat = 0;
      p.yaw = 0;
      p.v = 0;
      p.steer = 0;
      this.penalty += 2;
    }
    step(dt, key) {
      if (this.finished) return;
      const tr = this.tr,
        p = this.player,
        L = tr.L,
        prev = p.s;
      this.t += dt;
      this.hit = Math.max(0, this.hit - 3 * dt);
      let boost = this.wet ? 0.72 : 1;
      const gas = key.go ? 1 : 0,
        brake = key.stop ? 1 : 0,
        inp = (key.right ? 1 : 0) - (key.left ? 1 : 0);
      let cur = this.sample;
      const inPit = p.pit >= 0;
      let lim = inPit ? 16.5 : this.speedLimit[cur.i],
        assist = this.cfg.assist;
      let target = assist === 0 ? lim * 0.95 : assist === 1 ? lim * 1.21 + 1 : 99;
      let stopping = brake || p.v > target + 0.65 || (inPit && p.v > 16.5);
      const acc =
        gas * (12.8 - 0.075 * p.v) * boost - 1.6 - 0.0008 * p.v * p.v - 9 * cur.grade * (p.v > 1 ? 1 : 0);
      p.v = clamp(p.v + dt * (stopping ? -21 * boost : acc), 0, 88);
      p.brakes = !!stopping;
      if (inPit) {
        if (p.pit > 157 && !this.pitserved) {
          if (!this.pitTime) this.pitTime = 3.0;
          this.pitTime = Math.max(0, this.pitTime - dt);
          p.v = 0;
          if (this.pitTime <= 0) {
            this.pitserved = true;
            this.pitVisits++;
          }
        } else p.v = clamp(p.v + dt * 9, 0, 16.5);
        p.yaw = 0;
        p.lat *= Math.exp(-dt * 5);
        p.pit += p.v * dt;
        const frac = Math.min(1, p.pit / tr.pit.L);
        p.s = this.pitOrigin + frac * (L - tr.entry + tr.exit);
        if (p.pit >= tr.pit.L) {
          p.pit = -1;
          this.pitRequest = false;
          p.lat = 1.6;
        }
      } else {
        p.steer = lerp(p.steer, inp, 1 - Math.exp(-dt * 8.6));
        const kmax = Math.min(0.235, (25 * boost) / Math.max(1, p.v * p.v));
        const curve = cur.k;
        const g = assist === 0 ? 0.955 : assist === 1 ? 0.71 : 0;
        let turn = clamp(
          curve * g +
            p.steer * Math.min(0.145, 33 / Math.max(1, p.v * p.v)) +
            (assist === 0 && !inp ? -0.0065 * p.lat : 0),
          -kmax,
          kmax,
        );
        const drag = assist === 0 ? 5.7 : assist === 1 ? 3.9 : 2.6;
        const denom = clamp(1 - p.lat * cur.k, 0.63, 1.55);
        const progress = (p.v * Math.cos(p.yaw)) / denom;
        p.yaw = clamp(p.yaw + dt * (p.v * turn - progress * curve - p.yaw * drag), -0.78, 0.78);
        p.lat += dt * p.v * Math.sin(p.yaw);
        p.s += progress * dt;
        let bound = cur.w - 1.16;
        if (Math.abs(p.lat) > bound) {
          let f = Math.sign(p.lat);
          p.lat = f * (bound - 0.09);
          if (p.yaw * f > 0) {
            this.impact(assist === 0 ? 0.75 : 0.54);
            p.yaw = -0.095 * f;
          }
        }
        if (this.pitRequest && mod(prev, L) < tr.entry && mod(p.s, L) >= tr.entry && this.lap < this.laps) {
          p.pit = 0;
          this.pitOrigin = p.s - mod(p.s, L) + tr.entry;
          this.pitserved = false;
          this.pitTime = 0;
          p.lat *= 0.6;
          p.yaw = 0;
        }
      }
      p.travel += dt * p.v;
      if (this.rivals.length) AP.advance(this, dt);
      this.position = 1 + this.rivals.filter((r) => r.finish || r.s > p.s).length;
      if (p.s >= L * (this.lapTimes.length + 1)) {
        this.lapTimes.push(this.time - this.lapStart);
        this.lapStart = this.time;
        this.pitRequest = false;
        if (this.lapTimes.length === this.laps) p.done = true;
      }
    }
  }
  AP.Session = Session;
})(AP);
