if (typeof require==="function") require("./flags.js");
(function ({ clamp, mod, lerp, smooth, limits, pitRules, drsLines, pitExit, sectors }) {
  const raceLaps = (value) => clamp(Math.round(Number(value) || 3), 1, 12);
  // Dry and standing-water grip relative to the speed profiles in track.js.
  const tyres = [
    { code:"S", peak:1, color:"#ff4049", life:4, optimum:90, dry:1.074, wet:0.54, drag:0.985 },
    { code:"H", peak:2, color:"#f2f5fc", life:7, optimum:102, dry:0.986, wet:0.48, drag:1.012 },
    { code:"W", peak:3, color:"#389cff", life:6, optimum:65, dry:0.79, wet:1.04, drag:1.09 }
  ];
  // Top speed of each gear in km/h, at the limiter. Each top is less than 1 / 0.62 times the one
  // before, so a shift at the limiter lands inside the useful band of the next gear.
  const gearTops = [72, 109, 141, 174, 207, 244, 281, 335];

  const motion = () => ({ vy:0, ax:0, ay:0, delta:0, lane:0, slipF:0, slipR:0,
    reverse:0, heldBrake:0, throttle:0, pressure:0, autoBrake:0, esc:false, lockup:0, wheelspin:0, abs:false, tc:false });

  function seeded(seed = 0) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  class Session {
    // net: { players: [{ id, name, car }], you, seed, onHit(point, normal, speed, half) } makes the rivals other
    // players, moved by their own browsers (net/remote.js). order then holds the car ids of the racers only.
    constructor(tr, cfg, order = null, numbers = null, net = null) {
      this.tr = tr;
      this.net = net;
      const me = net?.players.find((x) => x.id === net.you);
      if (net) cfg = { ...cfg, mode: 1, qualifying: false, car: me.car };
      this.cfg = { ...cfg };
      this.hitSent = -10;
      this.hitSpeed = 0;
      this.qualifying = !!(cfg.mode && cfg.qualifying && !order);
      this.race = !!cfg.mode && !this.qualifying;
      this.variable = !!cfg.mode && cfg.weather === 3;
      // The players of a room share the seed, and so the showers.
      this.random = net ? seeded(net.seed) : Math.random;
      this.wet = cfg.weather === 2 || (this.variable && this.random() < 0.3);
      this.rain = this.clouds = this.water = +this.wet;
      this.speedLimit = limits(tr, this.wet);
      this.pitSpeed = limits(tr.pit, this.wet, this.speedLimit[tr.at(tr.exit).i]);
      if (this.variable) {
        this.front = 110 + this.random() * 260;
        this.weatherAt = 0;
        this.waterStep = this.water * 100;
        this.profiles = [false, true].map(wet => {
          const road = limits(tr, wet);
          return [road, limits(tr.pit, wet, road[tr.at(tr.exit).i])];
        });
      }
      this.wear = this.race && !!cfg.wear;
      // Share of a car written off per 30 m/s lost in an impact: off, partial, realistic.
      this.damage = [0, 0.5, 1][cfg.damage] || 0;
      this.laps = this.race ? raceLaps(cfg.laps) : Infinity;
      this.t = 0;
      const driver = AP.grid[cfg.car] || AP.grid[0];
      this.player = {
        ...driver, ...motion(), v: 0, yaw: 0, steer: 0, travel: 0, brakes: false, gear: 1,
      };
      if (net) {
        Object.assign(this.player, { name: me.name, playerId: me.id });
        this.rivals = net.players.filter((x) => x !== me && order.includes(x.car)).map((x) => ({
          ...AP.grid[x.car], ...motion(), v: 0, travel: 0, finish: null, brakes: false, steer: 0, yaw: 0,
          reaction: 0, commit: 0, lane: 0, passing: false, stepping: 0,
          name: x.name, playerId: x.id, stale: false,
        }));
      } else {
        this.rivals = cfg.mode ? AP.opponents(driver.id) : [];
        if (this.race && !order) {
          for (let i = this.rivals.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [this.rivals[i], this.rivals[j]] = [this.rivals[j], this.rivals[i]];
          }
        }
        this.player.number = AP.raceNumber(cfg.number);
        const available = Array.from({length:99},(_,i)=>i+1).filter(n=>n!==this.player.number);
        for (const r of this.rivals) {
          const previous=available.indexOf(numbers?.[r.id]);
          const index=previous<0 ? Math.floor(Math.random()*available.length) : previous;
          r.number=available.splice(index,1)[0];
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
          damage: 0, body: null, broken: 0, broke: null, retired: null, stopped: null, park: 0, out: false, outLap: 0, choosing: false, compound: 0,
          attack: 0.32 + (car.id * 5 % 12) / 17, defending: false,
          suspension: new Float64Array(4), damper: new Float64Array(4),
          pitch: 0, roll: 0, heave: 0, load: 1, yawRate: 0, slide: 0,
          wheelspin: 0, lockup: 0, abs: false, tc: false,
          heat: 70, scrub: 0, frontSlip: 0, rearSlip: 0,
        });
        car.compound = car === this.player ? (tyres[cfg.compound] ? cfg.compound : +this.wet*2) : this.strategy(car);
      });
      if (!this.race) for (const [i,p] of this.cars.entries()) {
        // Stagger the field without holding the player's release.
        p.releaseAt = p === this.player ? 0 : 3 + 4*i + 2*Math.random();
        p.inLap = false;
        Object.assign(p,{pit:pitRules.stop(p.id), origin:tr.entry-tr.L, served:true,
          lat:pitRules.offset, entryLat:0, outLap:tr.L});
        this.pitProgress(p);
      }
      this.line = cfg.mode ? AP.racingLine(tr) : [];
      this.flag="";
      this.nextReview=0;
      this.gapUntil = 0;
      this.fastestSectors = sectors.map(() => Infinity);
      this.personalSectors = sectors.map(() => Infinity);
      this.splitStatus = [];
      this.penalty = 0;
      this.warnings = 0;
      this.offCourse = false;
      this.lastImpact = this.lastCut = -10;
      this.pitRequest = false;
      this.lapTimes = [];
      this.hit = 0;
      this.clock = null;
      this.position = this.order().indexOf(this.player) + 1;
      this.trace = [];
      this.replay = null;
      this.recordFrame(0);
    }
    get finished() {
      return !!this.player.finish || this.player.out;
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
        return (a.retired != null) - (b.retired != null) || b.s - a.s;
      });
    }
    // A car that the others no longer meet: past the flag, off the track after a retirement or silent in a room.
    gone(p) { return !!(p.finish || p.out || p.stale); }
    solid(p) { return !this.gone(p) && (p.pit>=0 || ((this.race || this.qualifying) && !p.merging)); }
    checkMerge(p) {
      if (p.merging && p.s > p.clearAt && !this.cars.some((b) =>
        b !== p && !this.gone(b) && b.pit < 0 && Math.abs(AP.gap(p, b, this.tr.L)) < 8 &&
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
      if (p.retired != null) return false;
      if (this.qualifying) {
        const wrongTyres=(p.compound===2) !== (this.strategy(p)===2);
        return p.inLap || (wrongTyres && this.t+150<600);
      }
      if (p.s < 0 || p.completed+1>=this.laps) return false;
      const rainChange = (p.compound===2) !== (this.strategy(p)===2);
      const worn = this.tyreAge(p) > tyres[p.compound].life - (p.attack>0.75 ? 1.18 : 0.28);
      // A lost endplate or a scraped floor does not pay for a stop.
      const { axle, arm } = AP.breakage.effects(p.broken);
      return rainChange || worn || p.damage>0.32 || axle>0.15 || arm.includes(true);
    }
    stageRestart(order,compound) {
      const {tr}=this;
      this.chassis=null;
      this.invalid=this.offCourse=false;
      this.excursion=null;
      this.splitStatus=[];
      this.gapUntil=this.hit=0;
      this.handOverAt=this.lastCut=-10;
      this.position=order.indexOf(this.player)+1;
      for(const [i,p] of order.entries()) {
        // Keep completed laps, personal bests, penalties and pit history.
        // Delete intermediate timing points from the interrupted lap only.
        p.crossings.length=this.race ? p.completed*sectors.length : 0;
        p.suspension.fill(0);
        p.damper.fill(0);
        const slot=AP.grid[i];
        Object.assign(p,motion(),{
          v:0, steer:0, yaw:0, yawRate:0, slide:0, brakes:false, gear:1,
          s:p.completed*tr.L+slot.s, lat:slot.lat, lateralSpeed:0, commit:0,
          pitch:0, roll:0, heave:0, load:1, tow:0, wake:0, dirty:0,
          yellow:0, blue:null, cautionUntil:0, drsAt:-1, invalidLap:false,
          broken:0, broke:null, damage:0, body:null, nextSector:0, splits:[],
          pit:-1, pitTime:0, waiting:false, served:false, merging:false,
          pendingTyre:null, crewReleased:null, outLap:0, inLap:false,
          freshAt:p.completed*tr.L, heat:70, scrub:0,
          compound:p===this.player ? compound : this.strategy(p)
        });
        if(this.qualifying) {
          Object.assign(p,{pit:pitRules.stop(p.id), origin:tr.entry-tr.L, served:true,
            entryLat:0,lat:pitRules.offset,outLap:tr.L,releaseAt:this.t+(p===this.player?0:3+4*i)});
          this.pitProgress(p);
        }
      }
    }
    chooseTyre(id) {
      if (this.red && !this.red.staged && Number.isInteger(id) && tyres[id]) {
        this.red.compound=id;
        return true;
      }
      const p=this.player;
      if (!Number.isInteger(id) || !tyres[id] || (!p.choosing && this.t>0)) return false;
      if (p.choosing) {
        p.pendingTyre=id;
        p.choosing=false;
        if (p.pit===pitRules.stop(p.id)) this.beginService(p);
      } else p.compound=id;
      return true;
    }
    tyreAge(p) {
      if (this.qualifying) {
        if (p.outLap) return p.served ? 0 : p.ageAtEntry;
        return Math.max(0,(p.s-p.freshAt)/this.tr.L + p.scrub);
      }
      return this.wear ? Math.max(0, (p.s - p.freshAt) / this.tr.L + p.scrub) : 0;
    }
    treadGrip(p) {
      const tyre=tyres[p.compound], age=this.tyreAge(p);
      if (this.qualifying) {
        // The peak is a performance window, never a hard lap limit.
        const over=Math.max(0,age-tyre.peak);
        return 1-0.12*smooth(over/0.55)-0.10*smooth(over/2);
      }
      const wear=age/tyre.life;
      return 1-0.15*Math.min(1,wear)**2-0.34*smooth((wear-1)/0.28);
    }
    grip(p) {
      const tyre=tyres[p.compound];
      const surface=lerp(tyre.dry,tyre.wet,smooth(this.water/0.8));
      const thermal=1-0.105*smooth((Math.abs(p.heat-tyre.optimum)-12)/40);
      return surface * thermal * this.treadGrip(p) *
        (1-0.16*p.dirty) * (1-0.25*p.damage) * p.load;
    }
    // Seconds to the nearest car ahead on the road.
    gapAhead(p) {
      let d = Infinity;
      for (const b of this.cars) {
        const g = b === p || this.gone(b) || b.pit >= 0 ? 0 : AP.gap(p, b, this.tr.L);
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
        const d = b === p || this.gone(b) || b.pit >= 0 ? 0 : AP.gap(p, b, this.tr.L);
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
      // Braking normally shuts the wing before Arringo. A coasting car
      // or a wall contact must not carry DRS past the Musa steps.
      const station = mod(p.s,this.tr.L);
      if (p.yellow || p.brakes || this.wet || p.pit >= 0 || !AP.breakage.effects(p.broken).drs || (station>=3290 && station<drsLines[1])) p.drs = 0;
      else if (p.drs && p !== this.player) p.drs = 2;
    }
    toggleDrs() {
      const p = this.player;
      if (p.drs && !p.brakes && p.pit < 0) p.drs = 3 - p.drs;
      return p.drs;
    }
    get pitPilot() { return this.player.pit >= 0; }
    get onLimiter() { return this.player.pit >= pitRules.start && this.player.pit < pitRules.release; }
    get exitCountdown() {
      const p=this.player, path=this.tr.pit;
      if (p.pit < pitRules.release || p.v < 1 || path.L-p.pit > 130) return 0;
      // Integrate the remaining braking profile, including the exit bend.
      let seconds=0, v=p.v;
      for(let s=p.pit; s<path.L && seconds<=3; s+=path.ds) {
        const ds=Math.min(path.ds,path.L-s);
        const target=this.pitSpeed[Math.floor(s/path.ds)];
        const next=clamp(target,Math.sqrt(Math.max(0,v*v-42*ds)),Math.sqrt(v*v+20*ds));
        seconds+=2*ds/Math.max(1,v+next);
        v=next;
      }
      return seconds<=3 ? Math.ceil(seconds) : 0;
    }
    autoGear(p) {
      if (this.cfg.gearbox && !this.pitPilot && !p.finish) return;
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
      if (this.red || !this.cfg.gearbox || this.pitPilot || gear < 1 || gear > 8 ||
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
      const ax=clamp((p.v-v0)/dt,-32,20), ay=clamp(p===this.player && p.pit<0 ? p.ay : rate*p.v,-36,36);
      if (p!==this.player || this.pitPilot) {
        const frame=AP.chassis.sample(p.pit>=0?this.tr.pit:this.tr,q,p,this.footprint ??= AP.chassis.footprint());
        const y=p.suspension, speed=p.damper;
        const aero=0.0000038*p.v*p.v*(1-0.22*p.wake);
        let unload=0;
        for(let i=0;i<4;i++) {
          const side=i<2 ? -1 : 1, front=i%2===0;
          const kerb=frame.hits[i].rise;
          const equilibrium=aero + (front ? -1 : 1)*ax*0.00115 - side*ay*0.001 - kerb;
          speed[i]+=dt*(480*(equilibrium-y[i])-31*speed[i]);
          y[i]=clamp(y[i]+speed[i]*dt,-0.05,0.073);
          unload+=Math.abs(y[i]-aero)*0.45+Math.abs(speed[i])*0.024+Math.abs(kerb)*1.35;
        }
        p.heave=-(y[0]+y[1]+y[2]+y[3])/4;
        p.pitch=(y[1]+y[3]-y[0]-y[2])/6.68;
        p.roll=(y[0]+y[1]-y[2]-y[3])/3.24;
        p.load=clamp(1-unload,0.76,1);
      }
      // A single tread temperature per set. Work heats the rubber while
      // water and standing still cool it. Locked tyres scrub faster.
      const moving=Math.min(1,p.v/25), slip=p.wheelspin+p.lockup+smooth((Math.abs(p.slide)-0.07)/0.32);
      const work=0.56*Math.abs(ax)+0.91*Math.abs(ay)+slip*52;
      const equilibrium=29+moving*(56-34*this.water+(p.compound===2?18:0)+work);
      p.heat+=dt*(equilibrium-p.heat)*(0.042+0.03*this.water);
      const distance=p.v*dt;
      p.frontSlip+=distance*p.lockup;
      p.rearSlip+=distance*p.wheelspin;
      if (this.qualifying && !p.outLap && p.compound===2)
        p.scrub+=distance/this.tr.L*2*(1-smooth(this.water/0.35));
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
        if (a===this.player) a.vy-=side*j;
        if (b===this.player) b.vy+=side*j;
        const scrub=Math.min(0.16,j*0.014);
        a.v*=1-scrub;
        b.v*=1-scrub;
      }
      for(const car of [a,b]) {
        // The other players work out their own side of a contact.
        if (this.net && car!==this.player) continue;
        car.yawRate+=clamp(arm*j*0.044,-0.68,0.68);
        car.damage=clamp(car.damage+this.damage*Math.max(0,j-1.6)/30,0,1);
        if(car===this.player && closing>3) {
          this.hit=clamp(j/9,0.2,1);
          this.lastImpact=this.t;
        }
      }
    }
    // Contact event for the body shell of body.js, in car coordinates: x to the right, y up, z to the rear.
    // The normal points into the car. `half` is the half-width of the face of another car. The simulation
    // runs without body.js: a contact then leaves no shape.
    // In a multiplayer race only the own car takes contacts here: the others send theirs.
    contact(p, point, normal, speed, half) {
      if (speed>12 && p.pit<0) p.cautionUntil=this.t+4;
      if (!this.damage) return;
      if (this.net && p !== this.player) return;
      const parts = this.snap(p, point, normal, speed, half);
      if (this.net) {
        // At most five a second, and at once for a much harder one or one that broke something.
        if (speed > 2 && (parts || this.t - this.hitSent >= 0.2 || speed > this.hitSpeed + 6)) {
          this.hitSent = this.t;
          this.hitSpeed = speed;
          this.net.onHit?.(point, normal, speed, Number.isFinite(half) ? half : null);
        }
      }
      if (AP.body) AP.body.hit(p, point, normal, speed, half);
    }
    // Parts that break in a contact. With realistic damage a broken suspension arm or drive shaft ends the race
    // of the car. `broke` keeps the direction and the closing speed of the hit: they throw the pieces on the screen.
    snap(p, point, normal, speed, half) {
      const parts = AP.breakage.strike(p, point, normal, speed, half, this.damage);
      if (!parts) return 0;
      p.broke = { t: this.t, parts, normal: [...normal], speed: AP.breakage.shock(speed, half) };
      if (p.retired == null && this.damage === 1 && AP.breakage.terminal(parts)) {
        p.retired = this.t;
        if (p === this.player) this.pitRequest = false;
      }
      return parts;
    }
    // Last break of the own car, for the messages on the display.
    get broke() { return this.player.broke; }
    hitFrom({ id, p, n, v, h }) {
      const car = this.rivals.find((r) => r.playerId === id);
      if (!car || !this.damage || !Array.isArray(p) || !Array.isArray(n)) return;
      // What broke arrives with the state of the car. The hit only says which way the pieces fly.
      car.broke = { t: this.t, parts: 0, normal: n, speed: AP.breakage.shock(v, h ?? Infinity) };
      if (AP.body) AP.body.hit(car, p, n, v, h ?? Infinity);
    }
    receive(cars) { AP.remoteField.receive(this, cars); }
    // Race time on the server clock, set once a frame before frame() or coolDown().
    sync(seconds) {
      if (this.net && Number.isFinite(seconds)) this.clock = Math.max(0, this.clock, seconds);
    }
    // Simulated time owed to this frame. In a room race it is what the server clock is ahead of t, so that
    // whole ticks never drift from it. Beyond the limit (a stalled tab) it is skipped: time cannot be paused.
    owed(rest, seconds) {
      if (this.clock === null) return (rest || 0) + clamp(seconds, 0, 0.15);
      this.t = Math.max(this.t, this.clock - 0.15);
      return this.clock - this.t;
    }
    // Official finish time of any player, from the server.
    result(playerId, finish) {
      const car = this.cars.find((c) => c.playerId === playerId);
      if (car && finish > 0) car.finish = finish;
      this.position = this.order().indexOf(this.player) + 1;
    }
    drop(playerId) {
      this.rivals = this.rivals.filter((r) => r.playerId !== playerId);
      this.cars = [...this.rivals, this.player];
      this.position = this.order().indexOf(this.player) + 1;
    }
    resetRoad() {
      if (this.red || this.pitPilot || this.player.retired != null) return;
      Object.assign(this.player, { ...motion(), lat: 0, yaw: 0, v: 0, steer: 0, brakes: false, gear: 1, yawRate:0, slide:0 });
      this.chassis=null;
      this.offCourse=false;
      this.excursion=null;
      this.penalty += 2;
      this.invalid = true;
    }
    enterPit(p, prev) {
      const { L, entry } = this.tr;
      const origin = Math.floor(prev / L) * L + entry;
      if (prev < 0 || p.retired != null || p.completed + 1 >= this.laps || prev >= origin || p.s < origin) return;
      if (this.qualifying) p.ageAtEntry = this.tyreAge(p);
      Object.assign(p, { ...motion(), pit: 0, origin, entryLat: p.lat, pendingTyre:null, crewReleased:null, waiting:false, served: false, pitTime: 0,
        yaw: 0, steer: 0, yawRate:0, slide:0, lockup:0, wheelspin:0, tc:false, abs:false, drs: 0, drsAt: -1, tow: 0, dirty: 0, wake: 0 });
      if (p!==this.player) p.pendingTyre=this.strategy(p);
      if (!this.race) {
        p.inLap = false;
        p.outLap = origin - entry + 2*L;
        p.nextSector = 0;
        p.splits = [];
        if (p === this.player) { this.trace=[]; this.splitStatus=[]; }
      }
      if (p === this.player) { this.pitRequest = false; this.chassis=null; }
    }
    beginService(p) {
      p.pitTime = 3 + Math.min(5, 5*p.damage + AP.breakage.effects(p.broken).repair);
      p.brakes = true;
    }
    // A car in the fast lane has priority over a car leaving its marks.
    // Reserve room for the whole pull-out, including a closing car behind.
    safeRelease(p) {
      return !this.cars.some(b => {
        if (b===p || this.gone(b) || b.pit<0 || b.lat>1.45) return false;
        const gap=b.pit-p.pit;
        return gap<8 && gap > -6 - 1.15*b.v;
      });
    }
    drivePit(p, dt) {
      if (this.t < p.releaseAt) return;
      const { tr } = this, { start, release, offset, limit } = pitRules;
      const stop = pitRules.stop(p.id);
      if (p.pitTime > 0) {
        p.pitTime = Math.max(0, p.pitTime - dt);
        if (!p.pitTime) {
          p.served = true;
          p.pitVisits++;
          p.freshAt = (p.completed + 1) * tr.L;
          p.usedCompound=p.compound;
          p.compound = p.pendingTyre;
          p.heat=70;
          p.scrub=0;
          p.pendingTyre = null;
          p.damage = 0;
          p.broken = 0;
          p.body = null;
        }
        return;
      }
      if (p.pit === stop) {
        if (p.choosing) return;
        p.waiting = p.served && !this.safeRelease(p);
        if (p.waiting) return;
        if (p.served && p.pitVisits && p.crewReleased==null) p.crewReleased=this.t;
      }
      const lane = -1.32;
      // The approach is automatic but unrestricted until the 60 board.
      // Brake progressively on the separate branch, after the fork.
      const here = tr.pit.at(p.pit);
      let target = p.pit < start ? Math.min(this.pitSpeed[here.i]+3,
        Math.sqrt(limit*limit + 29*(start-p.pit))) :
        p.pit >= release ? this.pitSpeed[here.i] :
        p.served ? limit : Math.min(limit, Math.sqrt(23 * Math.max(0, stop - p.pit)));
      let room = Infinity;
      for (const b of this.cars) {
        if (b===p || this.gone(b) || b.pit<0 || b.pit<p.pit || (b.pit===p.pit && b.id>p.id)) continue;
        // A parked car occupies its own marks, outside the through lane.
        // Adjacent boxes are twelve metres apart. The diagonal clears the
        // next stationary car before their longitudinal envelopes meet.
        if (b.pit===pitRules.stop(b.id) && b.lat===offset) continue;
        if (p.lat>1.45 && p.pit<stop && b.lat< -0.85 && b.pit>=stop) continue;
        room = Math.min(room,Math.max(0,b.pit-p.pit-5.8));
        target = Math.min(target,Math.sqrt(b.v*b.v+24*room),b.v+room*1.6);
      }
      p.brakes = p.v > target;
      p.throttle = clamp((target-p.v)/(10*dt),0,1);
      p.pressure = clamp((p.v-target)/(21*dt),0,1);
      p.v = clamp(target,Math.max(0,p.v-21*dt),p.v+10*dt);
      const oldPit=p.pit, old=p.lat;
      // Project speed onto the pit axis while crossing to the fast lane.
      p.pit += Math.min(room,p.v*dt*Math.cos(p.yaw));
      if (p.pit>=start && p.pit<release) {
        p.v=Math.min(limit,p.v);
        if (p===this.player && !p.served && !p.choosing && p.pendingTyre==null) {
          p.choosing=true;
          p.stoppedAt=this.t;
        }
      }
      if (p.pit >= stop - 0.01 && !p.served) {
        p.pit = stop;
        p.v = 0;
        p.brakes = true;
        if (!p.choosing) this.beginService(p);
      }
      // Symmetric S bend with curvature fading to zero at both ends.
      // Sample the tangent even at walking pace or when held in traffic.
      const line = s => {
        const through = p.entryLat*(1-smooth(s/20)) +
          lane*smooth((s-40)/24)*(1-smooth((s-273)/33));
        const u=clamp(Math.abs(s-stop)/11.6,0,1);
        // Integrate a smooth steering ramp into a short diagonal.
        const ramp=0.36, x=Math.min(u,1-u)/ramp;
        const d=ramp*(x<1 ? x*x*x*(1-x/2) : x-0.5)/(1-ramp);
        return lerp(offset,through,u<0.5 ? d : 1-d);
      };
      p.lat=line(p.pit);
      p.travel+=Math.hypot(p.pit-oldPit,p.lat-old);
      const ahead=line(p.pit+0.5), behind=line(p.pit-0.5);
      p.yaw=Math.atan(ahead-behind);
      p.delta=Math.atan(3.34*4*(ahead+behind-2*p.lat)*Math.cos(p.yaw)**3);
      this.pitProgress(p);
    }
    pitProgress(p) {
      const { tr } = this;
      const overshoot = Math.max(0,p.pit-tr.pit.L);
      p.pit = Math.min(tr.pit.L, p.pit);
      p.s = p.origin + (p.pit / tr.pit.L) * (tr.L - tr.entry + tr.exit);
      if (p.pit >= tr.pit.L) {
        p.pit = -1;
        p.s += overshoot;
        p.lat += pitExit.offset;
        p.yawRate = tr.at(p.s).k*p.v;
        if (p===this.player) {
          this.handOverAt=this.t;
          this.chassis=null;
          p.gear=1;
          while(p.gear < 8 && p.v*3.6 >= gearTops[p.gear-1]) p.gear++;
        }
        p.drsAt = p.s;
        p.merging = true;
        p.clearAt = p.s + 15;
      }
    }
    driveRoad(p, dt, key) {
      const prev = p.s;
      p.s = AP.vehicle.advance(this,p,dt,key);
      this.judgeLimits(p,prev,dt,AP.offTrack(this.tr,p));
      if (this.pitRequest) this.enterPit(p,prev);
      this.checkMerge(p);
    }
    // Estimate legal travel time over the same track distance. Use the
    // weather-adjusted braking envelope and tyre condition, never the dirty
    // shoulder's lower grip. Compare race positions on the same lap only.
    judgeLimits(p,prev,dt,outside) {
      if (!outside && !this.offCourse) return;
      if (!this.offCourse) {
        this.invalid = true;
        this.lastCut = this.t;
        this.cutResult = null;
        if (this.race) this.excursion = {
          gain:0, speed:p.v,
          ahead:this.rivals.filter(b => !this.gone(b) && b.pit<0 && b.s>prev && b.s-prev<80)
        };
      }
      this.offCourse = outside;
      const cut = this.excursion;
      if (!cut) return;
      const pace = this.speedLimit[this.tr.at(prev).i] * Math.sqrt(this.treadGrip(p));
      cut.speed = Math.min(pace,cut.speed+13*dt);
      cut.gain += (p.s-prev)/Math.max(5,cut.speed) - dt;
      if (outside) return;
      this.excursion = null;
      const passed = cut.ahead.some(b => !this.gone(b) && b.pit<0 && b.v>3 && p.s>b.s);
      // A slow exit costs time even if the shortcut itself was quick.
      const gain = cut.gain - Math.max(0,cut.speed-p.v)**2/(26*Math.max(5,cut.speed));
      let seconds = 0;
      if (passed || gain >= 0.6) seconds = 5;
      else if (gain >= 0.2) seconds = 2;
      else if (gain >= 0.04) {
        this.warnings++;
        if (this.warnings % 3 === 0) seconds = 5;
      }
      this.penalty += seconds;
      this.cutResult = {seconds, passed, warning:!seconds && gain>=0.04};
      this.lastCut = this.t;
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
      const turn = (a[h][3]-a[l][3])/1000;
      const yaw = a[l][3]/1000 + f*Math.atan2(Math.sin(turn),Math.cos(turn));
      return { s: value(1) / 100, lat: value(2) / 100, yaw, travel: value(1) / 100,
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
      if (p.retired != null) return;
      const me = p === this.player, time = me ? this.time : this.t;
      const line = (p.completed + 1) * this.tr.L;
      // In-laps and out-laps never supply splits, best times or ghost frames.
      if (p.inLap) return;
      if (p.outLap) {
        if (p.pit >= 0 || p.s < p.outLap) return;
        p.s = p.completed*this.tr.L + (p.s-p.outLap);
        p.drsAt = p.s;
        p.outLap = 0;
        p.invalidLap=false;
        if (this.qualifying) p.freshAt = p.completed*this.tr.L;
        p.served = false;
        p.lapStart = time;
        if (me) { this.invalid=false; this.offCourse=false; }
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
        if (!p.invalidLap && (!me || !this.invalid)) {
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
      if (!p.invalidLap && (!me || !this.invalid)) p.best = Math.min(p.best, elapsed);
      p.invalidLap=false;
      if (p.completed === this.laps) p.finish = time;
      // Only give up a timed lap if another push can start before the flag.
      if (this.qualifying && !me && this.t + 2.15*elapsed + 12 < 600)
        p.inLap = this.tyreAge(p)>=tyres[p.compound].peak || this.strategy(p)!==p.compound;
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
      // Race time skips after a stall in a room race: take the time that passed and the planned fronts.
      if (this.net) dt = this.t - this.weatherAt;
      this.weatherAt = this.t;
      if (this.t >= this.front) {
        this.startFront = this.net ? this.front : this.t;
        this.duration = 45 + this.random() * 35;
        this.from = this.net ? this.to ?? this.rain : this.rain;
        this.to = this.from > 0 ? 0 : 0.45 + this.random() * 0.55;
        this.front = this.startFront + this.duration + 260 + this.random() * 240;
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
    // Consume whole ticks only. The fractional part survives the next paint.
    frame(seconds, tick) {
      this.remainder = this.owed(this.remainder, seconds);
      const dt = 1/90;
      while (this.remainder + 1e-10 >= dt && !this.finished) {
        this.remainder -= dt;
        tick(dt);
      }
    }
    step(dt, key) {
      if (this.finished) return;
      if (this.red) return AP.flags.tickSuspension(this,dt);
      AP.flags.review(this);
      if (this.red) return;
      this.t += dt;
      // Snap the 54,000th fixed tick to the flag despite floating-point drift.
      if (this.qualifying && Math.abs(this.t-600)<1e-7) this.t=600;
      if (this.variable) this.weatherStep(dt);
      this.hit = Math.max(0, this.hit - 3 * dt);
      const p = this.player, prevSpeed=p.v;
      if (this.pitPilot) this.drivePit(p, dt);
      else {
        this.driveRoad(p, dt, key);
        p.travel += dt * (p.v-p.reverse);
      }
      this.autoGear(p);
      if (this.net) AP.remoteField.advance(this, dt);
      else if (this.rivals.length) AP.advance(this, dt);
      const sample=this.sample;
      this.suspend(p,sample,prevSpeed,dt,this.pitPilot ? sample.k*p.v : p.yawRate);
      for (const car of this.cars)
        car.flap = clamp(car.flap + dt * (car.drs === 2 ? 4 : -7), 0, 1);
      for (const car of this.cars) if (car.body && car.body.awake) AP.body.step(car.body, dt);
      this.timing(p);
      if (this.qualifying && p.retired==null && this.t >= 600) {
        this.qualifyingFlag();
        // Once the player is done, resolve only the flying laps still live.
        while (p.finish && this.rivals.some(r => !r.finish && r.retired==null)) {
          this.t += 1/90;
          if (this.variable) this.weatherStep(1/90);
          AP.advance(this,1/90);
          this.qualifyingFlag();
        }
      }
      // The race of a retired car ends once it has stopped.
      if (p.retired != null && !p.finish && this.t - p.retired > 2.5 && (p.v < 0.5 || this.t - p.retired > 15)) p.out = true;
      // A trailing rival can still beat the player's corrected finish time.
      while (!this.net && p.finish > this.t && this.rivals.some((r) => !r.finish && r.retired == null)) {
        const step = Math.min(1 / 90, p.finish - this.t);
        this.t += step;
        if (this.variable) this.weatherStep(step);
        AP.advance(this, step);
      }
      this.recordFrame(this.time - this.lapStart);
      this.position = this.rivals.length ? this.order().indexOf(p) + 1 : 1;
    }
    qualifyingFlag() {
      for (const car of this.cars) {
        if (!car.finish && car.retired==null && (car.outLap || car.inLap || car.lapStart >= 600 || this.t >= 780))
          car.finish = this.t;
      }
    }
    // Keep the flag time and the completed lap immutable. The driver
    // hands over to the assisted rack while the other cars race to the line.
    coolDown(seconds) {
      if (!this.player.finish) return false;
      const p=this.player, dt=1/90;
      this.coolRemainder=this.owed(this.coolRemainder, seconds);
      this.coolTicks ??= 0;
      while (this.coolRemainder+1e-10>=dt && this.coolTicks<288) {
        this.coolRemainder-=dt;
        this.coolTicks++;
        this.t+=dt;
        this.hit=0;
        p.drs=p.flap=0;
        const v=p.v;
        p.s=AP.vehicle.advance(this,p,dt,{go:v<24,throttle:0.35,stop:v>28,pressure:0.24});
        p.travel+=p.v*dt;
        this.suspend(p,this.sample,v,dt,p.yawRate);
        if (this.net) AP.remoteField.advance(this,dt);
        else AP.advance(this,dt);
      }
      return this.coolTicks===288;
    }
    // Run the remaining field to the flag for actual gaps. Keep a stalled
    // car from blocking classification indefinitely.
    classify() {
      if (!this.finished) return;
      const deadline = this.t + 240 * this.laps;
      while (this.rivals.some(r => !r.finish && r.retired == null) && this.t < deadline) {
        this.t += 1 / 90;
        if (this.variable) this.weatherStep(1/90);
        AP.advance(this, 1 / 90);
      }
      this.position = this.order().indexOf(this.player) + 1;
    }
  }
  // Shared choreography in seconds of simulation, fixed to the bay
  // even when the car has already left. No crew for a time-trial spawn.
  function servicePose(p,time) {
    if(p.pit<0 || (p.served && !p.pitVisits)) return null;
    const distance=pitRules.stop(p.id)-p.pit;
    const away=p.crewReleased==null ? 0 : Math.max(0,time-p.crewReleased);
    if(distance>=60 || away>=2.85) return null;
    const inbound=clamp((60-distance)/42,0,1);
    const outbound=clamp((away-0.85)/2,0,1);
    const t=p.served ? 3 : p.pitTime>0 ? Math.max(0,3-p.pitTime) : 0;
    const lift=smooth((t-0.16)/0.38)*smooth((2.72-t)/0.31);
    return {t,lift,away,inbound,outbound,distance,go:p.crewReleased!=null};
  }
  // LF, LR, RF, RR. Use the same hand-off times for the car and crew.
  function tyreChange(t,index) {
    const clock=t-[0.03,0.10,0,0.06][index];
    const removed=clock>=0.68, fitted=clock>=1.98;
    return {
      removed, fitted, off:removed && !fitted,
      remove:smooth((clock-0.68)/0.62),
      fit:smooth((clock-1.30)/0.68),
      retract:smooth((clock-0.53)/0.25)*smooth((2.06-clock)/0.28),
      clear:smooth((clock-2.27)/0.28),
      gun:smooth((clock-0.28)/0.1)*smooth((0.58-clock)/0.1)
        +smooth((clock-1.97)/0.08)*smooth((2.32-clock)/0.09)
    };
  }
  Object.assign(AP, { servicePose, tyreChange, tyres, raceLaps, gearTops, Session });
})(AP);
