// CT27. Body axes forward/right, positive yaw to the right. SI throughout.
// Forces and inertia are divided by mass (N/kg and kg m²/kg).
if (typeof require==="function") { require("./breakage.js"); require("./chassis.js"); }
(function ({ clamp, lerp, smooth, mod }) {
  const car = {
    front: 1.658, rear: 1.682, height: 0.27, inertia: 2.45,
    grip: 19.8, downforce: 0.0048, drag: 0.0008, rolling: 1.6,
    drive: 13.7, powerFalloff: 0.075, brakes: 30, bias: 0.59,
    frontSlope: 12, rearSlope: 14, // inverse radians, relative to peak
    restitution: 0.09, friction: 0.56, lock: 0.56,
    returnRate: 9.5, reversalRate: 12,
    wetLoss: 0.28, escBrake: 3, halfTrack: 0.8,
    scrub: 0.4, // share of the front track that turns wheel drag into yaw
    halfLength: 2.3, halfWidth: 0.99,
  };
  const wheelbase = car.front + car.rear;
  // Understeer setting: share of the front track that turns wheel drag into yaw.
  // 1 is the real geometry of the car. The stock setting follows car.scrub, or the full track without one.
  const understeer = [0, 0.4, 1].map(scrub => ({ ...car, scrub }));
  const stockUndersteer = understeer.findIndex(x => x.scrub === (car.scrub ?? 1));
  // Steering rates in normalized travel/s. TC reserve controls how much
  // lateral capacity is protected when the driver asks for full power.
  const profiles = [
    { rate: 4, analog: 8, pedal: 7, reserve: 1, stability: 1, abs: true, pilot: true, wetReserve: 0.04 },
    { rate: 4.6, analog: 10, pedal: 11, reserve: 0.92, stability: 0.64, abs: true, wetReserve: 0.12 },
    { rate: 5, analog: 18, pedal: Infinity, reserve: 0, stability: 0, abs: false, wetReserve: 0 },
  ];
  // A key is all or nothing. It asks for a bend the tyres can hold, builds up and
  // unwinds slowly enough for a tap to be a small correction, and the car catches the rear.
  // slip is the largest front slip angle in rad. Without ABS a held brake key eases off
  // by up to ease as the wheels lock, because locked front wheels do not steer.
  const keys = { rate: 2.5, returnRate: 3, reversalRate: 6, feedback: 0.4, slip: 0.14, ease: 0.6 };
  const approach = (x, goal, step) => x + clamp(goal - x, -step, step);
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const steeringRange = v => Math.min(car.lock, 0.021 + 98 / (v*v + 98));
  // Path curvature at full lock of an analog input or a held key, 1/m: what the tyres can hold, up to the tightest bend.
  const analogRange = (v, traction) => Math.min(0.145, 26*traction / Math.max(1, v*v));
  function commands(p, key, profile, traction, dt, cfg) {
    const digital = +!!key.right - +!!key.left;
    const target = clamp(digital + (key.tilt || 0), -1, 1);
    const reversing = target*p.steer < 0;
    // Assistita reads the keys as a lane change, reverse as a plain rack.
    // The help stays on while a released key unwinds, until an analog input takes over.
    if (digital) p.keyed = true;
    else if (key.tilt != null) p.keyed = false;
    const keyed = p.keyed && !profile.pilot && !p.reverse;
    // Settings: 0 leaves the keys as they are, on a plain rack and raw pedals.
    const soft = keyed && cfg.keySteer !== 0, eased = keyed && cfg.keyPedals !== 0;
    const rates = soft ? keys : car;
    const rate = reversing ? rates.reversalRate : !target ? rates.returnRate : digital ?
      (soft ? keys.rate : profile.rate) * (1 - 0.3*smooth(p.v/70)) : profile.analog;
    p.steer = approach(p.steer, target, rate*dt);
    p.pressure = key.stop ? clamp(key.pressure ?? 1, 0, 1) : 0;
    if (eased && !profile.abs) p.pressure *= 1 - keys.ease*smooth(p.lockup/0.3);
    // A phone or a stick asks for a bend, not for a rack angle. Nobody feels the rear
    // step out through a screen: countersteer on the yaw error and ease the throttle.
    p.analog = !digital && key.tilt != null;
    // Expert has no traction or stability control, so it gets the same help, also hands off.
    // Keys have their own, which the driver can turn off.
    const ease = !p.reverse && (p.analog || !profile.stability && !p.keyed);
    // Soften the first few ticks of a digital pedal, but never delay
    // lift-off or a brake input. Expert receives the raw trigger position.
    const gas = (key.go && !key.stop ? clamp(key.throttle ?? 1, 0, 1) : 0) *
      (ease || eased ? 1 - smooth((Math.abs(p.slipR)-0.08)/0.14) : 1);
    p.throttle = Math.min(gas,p.throttle+profile.pedal*dt);
    if (ease || soft) {
      const k = p.steer * analogRange(p.v, traction);
      // Hands off, the car only catches a slide: a bent wheel still pulls to its side.
      const caught = digital ? 1 : Math.max(smooth(Math.abs(p.steer)/0.25), smooth((Math.abs(p.slipR)-0.03)/0.04));
      const feedback = soft ? keys.feedback*caught : 0.4*(profile.stability || 1);
      const request = Math.atan(wheelbase*k) + feedback*(k*p.v - p.yawRate);
      // Keep the front tyres near peak slip on keys and assisted analog inputs.
      const most = soft ? keys.slip : 0.1;
      const travel = Math.atan2(p.vy + car.front*p.yawRate, Math.max(p.v,4));
      p.delta = clamp(clamp(request,travel-most,travel+most),-car.lock,car.lock);
    } else p.delta = steeringRange(p.v) * p.steer;
  }

  // Pure pursuit aims at a movable lane, through the same steering rack
  // as the manual modes. Only the assisted driver reads road curvature.
  function pilot(run, path, p, q, grip, dt) {
    const v = p.v, distance = clamp(0.39*v, 6, 24);
    const goal = path.at(q.s + distance);
    const room = Math.max(0, goal.w - 1.6);
    const slew = Math.min(v*0.52, 7) * (p.analog ? 0.35 : 1);
    p.lane = clamp(p.lane + dt * (p.steer*slew - 0.56*p.lane), -room, room);
    const x = goal.x - goal.dz*p.lane - q.x + q.dz*p.lat;
    const z = goal.z + goal.dx*p.lane - q.z - q.dx*p.lat;
    const bearing = wrap(Math.atan2(z,x) - Math.atan2(q.dz,q.dx) - p.yaw);
    const curvature = 2*Math.sin(bearing) / Math.max(3, Math.hypot(x,z));
    p.delta = clamp(Math.atan(wheelbase*curvature) + 0.012*curvature*v*v/car.grip,
      -car.lock, car.lock);

    // Backward braking envelope includes downstream turns. Scale both
    // corner speed and stopping distance with actual available traction.
    const speeds = p.pit >= 0 ? run.pitSpeed : run.speedLimit;
    const scale = (p.pit>=0 ? 0.94 : 1)*Math.sqrt(grip)*(0.983+0.18*smooth((speeds[q.i]-19)/26));
    const now = speeds[q.i]*scale;
    const ahead = speeds[path.at(q.s + Math.max(3, v*0.24)).i]*scale;
    const brake = Math.max(4, (car.grip + car.downforce*v*v)*grip*(1-car.wetLoss*run.water)
      * Math.sqrt(1 - Math.min(0.93, Math.abs(p.ay)/(car.grip*grip))**2) + 9.81*q.grade);
    let demand = (now-ahead)/0.24 + (v-now)*3;
    // In arcade races, let a closing car lift before the queue reaches
    // a hairpin. A clear adjacent lane remains available for a pass.
    if(run.solid(p) && p.pit<0) for(const b of run.rivals) {
      if(!run.solid(b) || b.pit>=0 || Math.abs(b.lat-p.lat)>2.02) continue;
      const gap=AP.gap(p,b,path.L), closing=v-b.v;
      if(gap<=0 || gap>42 || closing<=0) continue;
      const free=gap-6.25-0.11*v;
      if(free<closing*1.2) demand=Math.max(demand,
        closing*closing/(2*Math.max(0.35,free)) + Math.max(0,closing-free)*1.8);
    }
    const pedal = clamp(demand / brake, 0, 1);
    p.autoBrake = approach(p.autoBrake, pedal, dt*8);
    p.pressure = Math.max(p.pressure, p.autoBrake);
    p.throttle *= p.pressure ? 0 : clamp(-demand/3, 0, 1);
  }

  // Latch reverse after a deliberate hold at rest, even with steering lock.
  function recover(p,key,dt) {
    const stopped = p.v<0.15 && Math.abs(p.vy)<0.25;
    if (p.pressure && !key.go && (stopped || p.heldBrake>0.6)) p.heldBrake=Math.min(1,p.heldBrake+dt);
    else p.heldBrake=0;
    const target = p.heldBrake>0.6 ? 2.5*p.pressure : 0;
    p.reverse=approach(p.reverse,target,dt*(target ? 5 : 10));
    if (p.reverse) p.throttle=0;
  }

  function project(path, p, q, turn, dt) {
    const heading = Math.atan2(q.dz,q.dx) + p.yaw + turn;
    const c = Math.cos(heading), s = Math.sin(heading);
    const x = q.x - p.lat*q.dz + dt*((p.v-p.reverse)*c - p.vy*s);
    const z = q.z + p.lat*q.dx + dt*((p.v-p.reverse)*s + p.vy*c);
    let next = q, distance = q.s;
    for (let i=0; i<6; i++) {
      const along = (x-next.x)*next.dx + (z-next.z)*next.dz;
      if (Math.abs(along)<1e-7) break;
      distance += along / clamp(1-p.lat*next.k,0.35,1.8);
      next = path.at(distance);
    }
    p.lat = (z-next.z)*next.dx - (x-next.x)*next.dz;
    p.yaw = wrap(heading - Math.atan2(next.dz,next.dx));
    return next;
  }

  function wall(run, path, p, q, pit) {
    if (Math.abs(p.lat) < q.w-2.95) return;
    const side = Math.sign(p.lat);
    const width = s => path.wallDistance(s,side);
    // Local wall tangent includes tapers and paved openings.
    const slope = side*(width(q.s+0.5)-width(q.s-0.5))/Math.max(0.4,1-p.lat*q.k);
    const angle = p.yaw - Math.atan(slope);
    const nx = -side*Math.sin(angle), ny = -side*Math.cos(angle);
    const x = -Math.sign(nx)*car.halfLength, y = -Math.sign(ny)*car.halfWidth;
    const extent = -(nx*x + ny*y);
    const edge = width(q.s) - extent*Math.hypot(1,slope);
    if (Math.abs(p.lat)<=edge) return;
    p.lat = side*Math.max(0,edge);
    const arm = x*ny-y*nx;
    const closing = -((p.v-p.reverse)*nx + p.vy*ny + p.yawRate*arm);
    if (closing<=0) return;
    // A deformable stack absorbs more energy and rebounds less than
    // concrete. Keep the hit location on the front face in all cases.
    const soft=!pit && AP.protection(mod(q.s,path.L),side)==="impact";
    const impulse = closing*(1+(soft?0.02:car.restitution))/(1+arm*arm/car.inertia);
    // Include contact rotation and the angular response to the normal impulse.
    const tangent = -(p.v-p.reverse)*ny+p.vy*nx - extent*(p.yawRate+arm*impulse/car.inertia);
    const friction = clamp(-tangent/(1+extent*extent/car.inertia), -car.friction*impulse, car.friction*impulse);
    p.v = Math.max(0,p.v + impulse*nx-friction*ny);
    p.vy += impulse*ny+friction*nx;
    p.yawRate += (arm*impulse-extent*friction)/car.inertia;
    if (closing<0.7) return;
    const transmitted=soft ? 0.78 : 1;
    run.contact(p,[y,0.3,-x],[ny,0,-nx],closing*transmitted);
    p.damage = clamp(p.damage + run.damage*transmitted*Math.max(0,impulse-1)/30,0,1);
    if (run.t-run.lastImpact>0.47) {
      run.lastImpact = run.t;
      run.hit = clamp(closing/8,0.15,1);
    }
  }

  function advance(run,p,dt,key) {
    // A retired car has no drive: it rolls to a stop, and the driver can only steer it and brake harder.
    if (p.retired!=null) key={...key,go:false,stop:true,pressure:key.stop ? key.pressure??1 : 0.3};
    const pit = p.pit>=0, path = pit ? run.tr.pit : run.tr;
    const q = run.sample, profile = p.finish ? profiles[0] : profiles[run.cfg.assist] || profiles[0];
    const grip = run.grip(p);
    commands(p,key,profile,grip*(1-car.wetLoss*run.water),dt,run.cfg);
    if (p.retired==null) recover(p,key,dt);
    const aero=car.downforce*p.v*p.v;
    if (profile.pilot && !p.reverse && p.retired==null) pilot(run,path,p,q,grip*AP.breakage.margin(p.broken,aero/(car.grip+aero)),dt);
    if (p.yellow && p.retired==null) {
      const cap=AP.flags.cautionSpeed(p.yellow,run.speedLimit[q.i]);
      if (p.v>cap) {
        p.throttle=0;
        p.pressure=Math.max(p.pressure,clamp((p.v-cap)*0.12,0,0.62));
      }
    }
    p.brakes = p.pressure>0;
    if (!pit && !p.finish) run.updateDrs(p);
    run.autoGear(p);
    const turn = AP.chassis.integrate(run,p,q,profile,grip,dt,understeer[run.cfg.understeer] || understeer[stockUndersteer]);
    const next = project(path,p,q,turn,dt);
    wall(run,path,p,next,pit);
    return next.s;
  }
  AP.vehicle = { car, wheelbase, stockUndersteer, profiles, steeringRange, analogRange, advance };
})(AP);
