(function ({ clamp, mod, lerp, smooth, limits, pitRules, drsLines, pitExit, sectors }) {
  const raceLaps = (value) => clamp(Math.round(Number(value) || 3), 1, 12);
  // Dry and standing-water grip relative to the speed profiles in track.js.
  const tyres = [
    { code:"S", color:"#ff4049", life:4, optimum:90, dry:1.074, wet:0.54, drag:0.985 },
    { code:"H", color:"#f2f5fc", life:7, optimum:102, dry:0.986, wet:0.48, drag:1.012 },
    { code:"W", color:"#389cff", life:6, optimum:65, dry:0.79, wet:1.04, drag:1.09 }
  ];
  // Top speed of each gear in km/h, at the limiter. Each top is less than 1 / 0.62 times the one
  // before, so a shift at the limiter lands inside the useful band of the next gear.
  const gearTops = [72, 109, 141, 174, 207, 244, 281, 335];

  // Drive in world coordinates. Project the result back onto the road's
  // local axes so a bend changes relative yaw without steering the car.
  function manualStep(tr, p, q, dt, input, maxTurn, expert) {
    if (p.steer * input <= 0) p.steer = 0;
    p.steer = Math.sign(input) * Math.min(Math.abs(input), Math.abs(p.steer) + dt * 5);
    const distance = p.v * dt;
    // Bicycle model. Steering gives curvature, the front tyres saturate
    // under braking and the rear tyres slide under excess drive torque.
    const desired = p.v*p.steer*Math.min(0.145, maxTurn)*(1-0.8*p.lockup);
    p.yawRate = lerp(p.yawRate, desired*(1+0.38*p.wheelspin), 1-Math.exp(-dt*(expert?12:18)));
    p.slide = lerp(p.slide,-p.yawRate*(0.032+0.17*p.wheelspin),1-Math.exp(-dt*9));
    const turn = dt*p.yawRate;
    const heading = Math.atan2(q.dz, q.dx) + p.yaw;
    const x = q.x - p.lat * q.dz + distance * Math.cos(heading + p.slide + turn / 2);
    const z = q.z + p.lat * q.dx + distance * Math.sin(heading + p.slide + turn / 2);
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
      this.variable = !!cfg.mode && cfg.weather === 3;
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
      // Share of a car written off per 30 m/s lost in an impact: off, partial, realistic.
      this.damage = this.race ? [0, 0.5, 1][cfg.damage] || 0 : 0;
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
          damage: 0, body: null, outLap: 0, choosing: false, compound: 0,
          attack: 0.32 + (car.id * 5 % 12) / 17, defending: false,
          suspension: new Float64Array(4), damper: new Float64Array(4),
          pitch: 0, roll: 0, heave: 0, load: 1, yawRate: 0, slide: 0,
          wheelspin: 0, lockup: 0, abs: false, tc: false,
          heat: 70, scrub: 0, frontSlip: 0, rearSlip: 0,
        });
        car.compound = car === this.player ? (tyres[cfg.compound] ? cfg.compound : +this.wet*2) : this.strategy(car);
      });
      if (!cfg.mode) {
        const p = this.player;
        Object.assign(p,{pit:pitRules.stop(p.id), origin:tr.entry-tr.L, served:true,
          lat:pitRules.offset, entryLat:0, outLap:tr.L});
        this.pitProgress(p);
      }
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
    strategy(p) {
      // More aggressive drivers stay on slicks longer on a damp track.
      const threshold = 0.22 + 0.16*p.attack;
      if (this.water > threshold || (this.rain>0.38 && this.water>0.15)) return 2;
      if (p.compound===2 && this.water>threshold-0.13) return 2;
      const left = this.laps-p.completed-(p.pit>=0 ? 1 : 0);
      if (!this.wear || left<=tyres[0].life) return 0;
      return (p.id+p.pitVisits)%3===0 || left>7 && p.attack>0.7 ? 0 : 1;
    }
    needsStop(p) {
      if (p.s < 0 || p.completed+1>=this.laps) return false;
      const rainChange = (p.compound===2) !== (this.strategy(p)===2);
      const worn = this.tyreAge(p) > tyres[p.compound].life - (p.attack>0.75 ? 1.18 : 0.28);
      return rainChange || worn || p.damage>0.32;
    }
    chooseTyre(id) {
      const p=this.player;
      if (!Number.isInteger(id) || !tyres[id] || (!p.choosing && this.t>0)) return false;
      if (p.choosing) {
        p.pendingTyre=id;
        p.choosing=false;
        p.pitTime=3+5*p.damage;
      } else p.compound=id;
      return true;
    }
    tyreAge(p) { return this.wear ? Math.max(0, (p.s - p.freshAt) / this.tr.L + p.scrub) : 0; }
    grip(p) {
      const tyre=tyres[p.compound], wear=this.tyreAge(p)/tyre.life;
      const surface=lerp(tyre.dry,tyre.wet,smooth(this.water/0.8));
      const thermal=1-0.105*smooth((Math.abs(p.heat-tyre.optimum)-12)/40);
      return surface * thermal * (1-0.15*Math.min(1,wear)**2-0.34*smooth((wear-1)/0.28)) *
        (1-0.16*p.dirty) * (1-0.25*p.damage) * p.load;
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
    drag(p) { return tyres[p.compound].drag * (p.drs === 2 ? 0.45 : 1) * (1 - 0.34 * p.tow) * (1 + 1.2 * p.damage); }
    // Four damped springs in metres. Order matches the left front, left
    // rear, right front and right rear hubs in the car model. The sprung
    // mass settles under downforce, with independent kerb input per tyre.
    suspend(p,q,v0,dt,rate) {
      const ax=clamp((p.v-v0)/dt,-32,20), ay=clamp(rate*p.v,-36,36);
      const y=p.suspension, speed=p.damper;
      const aero=0.0000038*p.v*p.v*(1-0.22*p.wake);
      let unload=0;
      for(let i=0;i<4;i++) {
        const side=i<2 ? -1 : 1, front=i%2===0;
        const x=p.lat+side*0.81+(front ? 1.66 : -1.68)*Math.sin(p.yaw);
        const kerb=p.pit<0 && Math.abs(x)>q.w-0.72 && Math.abs(x)<q.w+1.05 &&
          Math.sign(x)*q.k>0.012 ? 0.024+0.013*Math.sin(5.1*(p.s+(front?1.66:-1.68))) : 0;
        const equilibrium=aero + (front ? -1 : 1)*ax*0.00115 - side*ay*0.001 + kerb;
        speed[i]+=dt*(480*(equilibrium-y[i])-31*speed[i]);
        y[i]=clamp(y[i]+speed[i]*dt,-0.05,0.073);
        unload+=Math.abs(y[i]-aero)*0.45+Math.abs(speed[i])*0.024+kerb*1.35;
      }
      p.heave=-(y[0]+y[1]+y[2]+y[3])/4;
      p.pitch=(y[1]+y[3]-y[0]-y[2])/6.68;
      p.roll=(y[0]+y[1]-y[2]-y[3])/3.24;
      p.load=clamp(1-unload,0.76,1);
      // A single tread temperature per set. Work heats the rubber while
      // water and standing still cool it. Locked tyres scrub faster.
      const moving=Math.min(1,p.v/25), slip=p.wheelspin+p.lockup;
      const work=0.56*Math.abs(ax)+0.91*Math.abs(ay)+slip*52;
      const equilibrium=29+moving*(56-34*this.water+(p.compound===2?18:0)+work);
      p.heat+=dt*(equilibrium-p.heat)*(0.042+0.03*this.water);
      const distance=p.v*dt;
      p.frontSlip+=distance*p.lockup;
      p.rearSlip+=distance*p.wheelspin;
      if (this.wear) p.scrub+=distance/this.tr.L*(1.9*slip+0.024*Math.max(0,p.heat-tyres[p.compound].optimum-12));
    }
    // Exchange equal and opposite impulses, including the yaw moment
    // from a hit offset from the centre of mass.
    impulse(a,b,closing,side,arm) {
      if (closing<=0) return;
      const j=0.57*closing;
      if (!side) {
        a.v=Math.max(0,a.v-j);
        b.v+=j;
      } else {
        a.yaw-=side*Math.min(0.13,j/Math.max(14,a.v));
        b.yaw+=side*Math.min(0.13,j/Math.max(14,b.v));
        const scrub=Math.min(0.16,j*0.014);
        a.v*=1-scrub;
        b.v*=1-scrub;
      }
      for(const car of [a,b]) {
        car.yawRate+=clamp(arm*j*0.044,-0.68,0.68);
        car.damage=clamp(car.damage+this.damage*Math.max(0,j-1.6)/30,0,1);
        if(car===this.player && closing>3) {
          this.hit=clamp(j/9,0.2,1);
          this.lastImpact=this.t;
        }
      }
    }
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
      Object.assign(this.player, { lat: 0, yaw: 0, v: 0, steer: 0, brakes: false, gear: 1, yawRate:0, slide:0 });
      this.penalty += 2;
      this.invalid = true;
    }
    enterPit(p, prev) {
      const { L, entry } = this.tr;
      const origin = Math.floor(prev / L) * L + entry;
      if (prev < 0 || p.completed + 1 >= this.laps || prev >= origin || p.s < origin) return;
      Object.assign(p, { pit: 0, origin, entryLat: p.lat, served: false, pitTime: 0,
        yaw: 0, steer: 0, yawRate:0, slide:0, lockup:0, wheelspin:0, tc:false, abs:false, drs: 0, drsAt: -1, tow: 0, dirty: 0, wake: 0 });
      if (!this.race) {
        p.outLap = origin - entry + 2*L;
        p.nextSector = 0;
        p.splits = [];
        if (p === this.player) { this.trace=[]; this.splitStatus=[]; }
      }
      if (p === this.player) this.pitRequest = false;
    }
    drivePit(p, dt) {
      const { tr } = this, { release, offset, limit } = pitRules;
      const stop = pitRules.stop(p.id);
      if (p.choosing) return;
      if (p.pitTime > 0) {
        p.pitTime = Math.max(0, p.pitTime - dt);
        if (!p.pitTime) {
          p.served = true;
          p.pitVisits++;
          p.freshAt = (p.completed + 1) * tr.L;
          p.compound = p.pendingTyre;
          p.heat=70;
          p.scrub=0;
          p.pendingTyre = null;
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
        if (p === this.player) {
          p.choosing = true;
          p.stoppedAt = this.t;
        } else {
          p.pendingTyre = this.strategy(p);
          p.pitTime = 3 + 5*p.damage;
        }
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
      const gas = key.go ? clamp(key.throttle ?? 1,0,1) : 0, brake = +!!key.stop, keys = +!!key.right - +!!key.left,
        inp = clamp(keys + (key.tilt || 0), -1, 1), analog = !keys && key.tilt != null;
      const prev = p.s;
      const manual = assist > 0, expert = assist === 2;
      const lim = (pit ? this.pitSpeed : this.speedLimit)[q.i] * Math.sqrt(grip);
      const target = lim * (1.01+0.12*smooth((lim-23)/33));
      p.brakes = !!brake || (!manual && p.v > target + 0.65);
      if (!pit) this.updateDrs(p);
      this.autoGear(p);
      // Combined grip budget: a tyre spending most of its force on
      // cornering has less left for braking or putting power down.
      const speed2=p.v*p.v, rear=1+clamp(p.pitch*6,-0.1,0.1);
      const lateral=manual ? Math.abs(p.yawRate*p.v) : Math.abs(q.k)*speed2;
      const limit=(17.5+Math.min(11,speed2*0.005))*boost;
      const traction=Math.sqrt(1-clamp(lateral/limit,0,0.94)**2);
      const drive=gas*(13.7-0.075*p.v)*this.band(p);
      const capacity=(10.8+speed2*0.004)*boost*rear*traction;
      const braking=(19.4+Math.min(7,speed2*0.0025))*boost*traction*(1-0.16*(p.wake-p.dirty));
      const pressure=p.brakes ? 26*(brake ? clamp(key.pressure ?? 1,0,1) : 1) : 0;
      const spin=p.brakes ? 0 : clamp((drive-capacity)/10,0,1);
      const skid=p.v<3 ? 0 : clamp((pressure-braking)/15,0,1);
      p.tc=!expert && spin>0.01;
      p.abs=!expert && skid>0.01;
      p.wheelspin=lerp(p.wheelspin,expert ? spin : 0,1-Math.exp(-dt*12));
      p.lockup=lerp(p.lockup,expert ? skid : 0,1-Math.exp(-dt*16));
      const acc=Math.min(drive,capacity)*(1-0.34*p.wheelspin)-1.6-0.0008*this.drag(p)*speed2-
        9*q.grade-(gas ? 0 : this.engineBrake(p));
      const stop=Math.min(pressure,braking)*(1-0.28*p.lockup);
      p.v=clamp(p.v+dt*(p.brakes ? -stop : acc),0,88);
      const used=p.brakes ? stop/Math.max(1,limit) : Math.max(0,acc)/Math.max(1,limit);
      const kmax=Math.min(0.235,limit*Math.sqrt(1-Math.min(0.86,used)**2)/Math.max(1,speed2));
      let next;
      if (manual) {
        next = manualStep(path, p, q, dt, inp, kmax, expert);
      } else {
        p.steer = lerp(p.steer, inp, 1 - Math.exp(-dt * (analog ? 20 : 8.6)));
        const turn = q.k * (0.71+0.24*smooth((24-p.v)/10)) +
          p.steer * Math.min(0.145, 33 / Math.max(1, p.v ** 2)) -
          (!inp ? 0.005 * p.lat : 0);
        const range = Math.max(kmax,0.98*Math.abs(q.k));
        const rate = p.v * clamp(turn,-range,range) - p.yaw * 3.9 + p.yawRate;
        p.yawRate*=Math.exp(-dt*5);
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
          lateral + this.impact(clamp(0.992 - 0.53*Math.sin(a) - 0.32*Math.sin(a)**2,0.17,0.99)));
        p.yaw = -side * clamp(0.125*a,0.015,0.24);
        p.yawRate = -side * Math.min(0.6,lateral*0.014);
        p.slide = 0;
      }
      if (!pit && this.pitRequest) this.enterPit(p, prev);
      this.checkMerge(p);
    }
    recordFrame(elapsed) {
      if (this.cfg.mode || this.invalid || this.player.outLap) return;
      const p = this.player, a = this.trace, ms = Math.round(elapsed * 1000);
      if (a.length && ms - a.at(-1)[0] < 100) return;
      a.push([ms, Math.round(mod(p.s, this.tr.L) * 100), Math.round(p.lat * 100), Math.round(p.yaw * 1000)]);
    }
    get ghost() {
      const a = this.replay?.frames, ms = (this.time - this.lapStart) * 1000;
      if (this.player.outLap || !a || a.length < 2 || ms > a.at(-1)[0]) return null;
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
      // In-laps and out-laps never supply splits, best times or ghost frames.
      if (p.outLap) {
        if (p.pit >= 0 || p.s < p.outLap) return;
        p.s = p.completed*this.tr.L + (p.s-p.outLap);
        p.drsAt = p.s;
        p.outLap = 0;
        p.served = false;
        p.lapStart = time;
        if (me) { this.invalid=false; this.cutUntil=-1; }
        return;
      }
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
      const p = this.player, prevSpeed=p.v;
      if (this.onLimiter) this.drivePit(p, dt);
      else {
        const exiting = p.pit >= 0;
        this.driveRoad(p, dt, key);
        if (exiting) this.pitProgress(p);
        p.travel += dt * p.v;
      }
      this.autoGear(p);
      if (this.rivals.length) AP.advance(this, dt);
      const sample=this.sample;
      this.suspend(p,sample,prevSpeed,dt,this.cfg.assist>0 ? p.yawRate : sample.k*p.v+p.steer*0.4);
      for (const car of this.cars)
        car.flap = clamp(car.flap + dt * (car.drs === 2 ? 4 : -7), 0, 1);
      for (const car of this.cars) if (car.body && car.body.awake) AP.body.step(car.body, dt);
      this.timing(p);
      // A trailing rival can still beat the player's corrected finish time.
      while (p.finish > this.t && this.rivals.some((r) => !r.finish)) {
        const step = Math.min(1 / 90, p.finish - this.t);
        this.t += step;
        if (this.variable) this.weatherStep(step);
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
        if (this.variable) this.weatherStep(1/90);
        AP.advance(this, 1 / 90);
      }
      this.position = this.order().indexOf(this.player) + 1;
    }
  }
  Object.assign(AP, { tyres, raceLaps, gearTops, Session });
})(AP);
