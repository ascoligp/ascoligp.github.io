// CT27. Body axes forward/right, positive yaw to the right. SI throughout.
// Forces and inertia are divided by mass (N/kg and kg m²/kg).
(function ({ clamp, lerp, smooth, mod, pitExit }) {
  const car = {
    front: 1.658, rear: 1.682, height: 0.27, inertia: 2.45,
    grip: 19.8, downforce: 0.0048, drag: 0.0008, rolling: 1.6,
    drive: 13.7, powerFalloff: 0.075, brakes: 30, bias: 0.59,
    frontSlope: 12, rearSlope: 14, // inverse radians, relative to peak
    restitution: 0.09, friction: 0.56, lock: 0.56,
    returnRate: 9.5, reversalRate: 12, analogRate: 13,
    wetLoss: 0.28, escBrake: 3, halfTrack: 0.8,
    halfLength: 2.3, halfWidth: 0.99,
  };
  const wheelbase = car.front + car.rear;
  // Steering rates in normalized travel/s. TC reserve controls how much
  // lateral capacity is protected when the driver asks for full power.
  const profiles = [
    { rate: 4, reserve: 1, stability: 1, abs: true, pilot: true, wetReserve: 0.04 },
    { rate: 4.6, reserve: 0.92, stability: 0.64, abs: true, wetReserve: 0.12 },
    { rate: 5, reserve: 0, stability: 0, abs: false, wetReserve: 0 },
  ];
  const approach = (x, goal, step) => x + clamp(goal - x, -step, step);
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const steeringRange = v => Math.min(car.lock, 0.021 + 98 / (v*v + 98));
  function commands(p, key, profile, dt) {
    const digital = +!!key.right - +!!key.left;
    const target = clamp(digital + (key.tilt || 0), -1, 1);
    const reversing = target*p.steer < 0;
    const rate = reversing ? car.reversalRate : !target ? car.returnRate : digital ?
      profile.rate * (1 - 0.3*smooth(p.v/70)) : car.analogRate;
    p.steer = approach(p.steer, target, rate*dt);
    p.pressure = key.stop ? clamp(key.pressure ?? 1, 0, 1) : 0;
    p.throttle = key.go && !key.stop ? clamp(key.throttle ?? 1, 0, 1) : 0;
    p.delta = steeringRange(p.v) * p.steer;
  }

  // Pure pursuit aims at a movable lane, through the same steering rack
  // as the manual modes. Only the assisted driver reads road curvature.
  function pilot(run, path, p, q, grip, dt) {
    const v = p.v, distance = clamp(0.39*v, 6, 24);
    const goal = path.at(q.s + distance);
    const room = Math.max(0, goal.w - 1.6);
    p.lane = clamp(p.lane + dt * (p.steer * Math.min(v*0.52, 7) - 0.32*p.lane), -room, room);
    const x = goal.x - goal.dz*p.lane - q.x + q.dz*p.lat;
    const z = goal.z + goal.dx*p.lane - q.z - q.dx*p.lat;
    const bearing = wrap(Math.atan2(z,x) - Math.atan2(q.dz,q.dx) - p.yaw);
    const curvature = 2*Math.sin(bearing) / Math.max(3, Math.hypot(x,z));
    p.delta = clamp(Math.atan(wheelbase*curvature) + 0.012*curvature*v*v/car.grip,
      -car.lock, car.lock);

    // Backward braking envelope includes downstream turns. Scale both
    // corner speed and stopping distance with actual available traction.
    const speeds = p.pit >= 0 ? run.pitSpeed : run.speedLimit;
    const scale = Math.sqrt(grip)*(1.025+0.14*smooth((speeds[q.i]-19)/26));
    const now = speeds[q.i]*scale;
    const ahead = speeds[path.at(q.s + Math.max(3, v*0.24)).i]*scale;
    const brake = Math.max(4, (car.grip + car.downforce*v*v)*grip*(1-car.wetLoss*run.water)
      * Math.sqrt(1 - Math.min(0.93, Math.abs(p.ay)/(car.grip*grip))**2) + 9.81*q.grade);
    const demand = (now-ahead)/0.24 + (v-now)*3;
    const pedal = clamp(demand / brake, 0, 1);
    p.autoBrake = approach(p.autoBrake, pedal, dt*8);
    p.pressure = Math.max(p.pressure, p.autoBrake);
    p.throttle *= p.pressure ? 0 : clamp(-demand/3, 0, 1);
  }

  // Back away from a wall at walking pace. Only a deliberate brake hold
  // at rest engages reverse. The same tyres, yaw and barriers still apply.
  function recover(p,q,key,dt) {
    const facing = Math.sign(p.lat)*Math.sin(p.yaw)>0.25 && Math.abs(p.lat)>q.w-3;
    const stopped = p.v<0.15 && Math.abs(p.vy)<0.25 && Math.abs(p.yawRate)<0.25;
    if (key.stop && !key.go && ((facing && stopped) || p.reverse)) p.heldBrake+=dt;
    else p.heldBrake=0;
    const target = p.heldBrake>0.6 && p.heldBrake<2.1 ? 2.5*p.pressure : 0;
    p.reverse=approach(p.reverse,target,dt*(target ? 5 : 10));
    if (p.reverse) p.throttle=0;
  }

  // Rotate each axle's slip into its own wheel frame. A friction circle
  // shares capacity between drive/braking and lateral force.
  function integrate(run, p, q, profile, grip, dt) {
    const v = p.v, u = p.vy, r = p.yawRate, speed2 = v*v;
    const load = car.grip + car.downforce*speed2*(1-0.12*p.flap);
    const peak = load * grip * (1 - car.wetLoss*run.water);
    const transfer = clamp(p.ax * car.height / wheelbase, -2.4, 1.6);
    const front = peak * (car.rear/wheelbase - transfer/load), rear = peak-front;
    const speed = Math.max(v, 5);
    const a = p.delta * Math.min(1,(v-p.reverse)/5) - Math.atan2(u + car.front*r, speed);
    const b = -Math.atan2(u - car.rear*r, speed);
    const fy = Math.tanh(car.frontSlope*a), ry = Math.tanh(car.rearSlope*b);
    const coast = !p.throttle && !p.pressure ? Math.min(v/dt,run.engineBrake(p)) : 0;
    const drive = p.throttle * (car.drive - car.powerFalloff*v) * run.band(p);
    const brake = Math.min(car.brakes*p.pressure,v/dt);
    const wake = 1 - 0.16*(p.wake-p.dirty);
    const available = (limit, y, reserve) => limit*Math.sqrt(1-reserve*y*y);
    const fMax = available(front, fy, profile.abs ? 0.76 : 0)*wake;
    const rMax = available(rear, ry, profile.abs ? 0.95 : 0)*wake;
    // Even without TC a sliding driven tyre still exerts a side force.
    const traction = available(rear, ry, 0.32 + 0.68*profile.reserve) *
      (1-(0.035+profile.wetReserve*run.water)*profile.reserve*smooth(Math.abs(ry)*4));
    const fBrake = brake*car.bias, rBrake = brake-fBrake;
    const skid = v < 3 ? 0 : clamp(Math.max(fBrake/fMax, rBrake/rMax)-1, 0, 1);
    const spin = clamp((drive-traction)/rear, 0, 1);
    p.abs = profile.abs && skid>0.005;
    p.tc = !!profile.reserve && drive>traction;
    p.lockup = lerp(p.lockup, profile.abs ? 0 : skid, 1-Math.exp(-dt*16));
    p.wheelspin = lerp(p.wheelspin, profile.reserve ? 0 : spin, 1-Math.exp(-dt*12));
    const lock = 1-0.28*p.lockup;
    const fx = -Math.min(fBrake,fMax)*lock;
    const rx = Math.min(drive,traction)*(1-0.34*p.wheelspin) -
      Math.min(rBrake+coast,rMax)*lock;
    const frontY = fy*Math.sqrt(Math.max(0,front*front-fx*fx))*(1-p.lockup);
    const rearY = ry*Math.sqrt(Math.max(0,rear*rear-rx*rx))*(1-0.8*p.wheelspin-0.6*p.lockup);
    const c = Math.cos(p.delta), s = Math.sin(p.delta);
    // Locked tyres slide along the velocity vector instead of following the rack.
    const lateral = frontY*c + fx*s*(1-p.lockup);
    // Stability control applies an outside brake moment only on excess
    // rear slip. It never uses the road heading or the racing line.
    const esc = profile.stability * smooth((Math.abs(b)-0.04)/0.08) * Math.sign(b);
    p.esc = Math.abs(esc)>0.05;
    p.ax = fx*c - frontY*s + rx - car.rolling - car.drag*run.drag(p)*speed2
      - 9.81*q.grade*Math.cos(p.yaw) - car.escBrake*Math.abs(esc);
    p.ay = lateral + rearY;
    p.yawRate += dt*(car.front*lateral - car.rear*rearY - car.escBrake*car.halfTrack*esc)/car.inertia;
    // Integrate momentum in inertial axes, then rotate back to body axes.
    const turn = dt*(r+p.yawRate)*0.5;
    const vx = v + p.ax*dt, vy = u + p.ay*dt;
    p.v = clamp(vx*Math.cos(turn)+vy*Math.sin(turn),0,88);
    p.vy = vy*Math.cos(turn)-(vx-p.reverse)*Math.sin(turn);
    p.slide = Math.atan2(p.vy, Math.max(p.v, 1));
    p.slipF = a;
    p.slipR = b;
    return turn;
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
    const width = s => path.at(s).w + (pit ? 0 : AP.runoff(mod(s,path.L),side));
    // Local wall tangent includes tapers and paved openings.
    const slope = side*(width(q.s+0.5)-width(q.s-0.5))/Math.max(0.4,1-p.lat*q.k);
    const angle = p.yaw - Math.atan(slope);
    const nx = -side*Math.sin(angle), ny = -side*Math.cos(angle);
    const x = -Math.sign(nx)*car.halfLength, y = -Math.sign(ny)*car.halfWidth;
    const extent = -(nx*x + ny*y);
    const line = pit && side<0 && q.s>=pitExit.line;
    const edge = width(q.s) - (line ? Math.max(extent,1.25+1.76*Math.abs(Math.sin(p.yaw))) :
      extent*Math.hypot(1,slope));
    if (Math.abs(p.lat)<=edge) return;
    p.lat = side*Math.max(0,edge);
    if (p.reverse && nx>0) {
      p.reverse=0;
      p.heldBrake=0;
    }
    const arm = x*ny-y*nx;
    const closing = -(p.v*nx + p.vy*ny + p.yawRate*arm);
    if (closing<=0) return;
    const impulse = closing*(1+car.restitution)/(1+arm*arm/car.inertia);
    // Include contact rotation and the angular response to the normal impulse.
    const tangent = -p.v*ny+p.vy*nx - extent*(p.yawRate+arm*impulse/car.inertia);
    const friction = line ? 0 : clamp(-tangent/(1+extent*extent/car.inertia), -car.friction*impulse, car.friction*impulse);
    p.v = Math.max(0,p.v + impulse*nx-friction*ny);
    p.vy += impulse*ny+friction*nx;
    p.yawRate += (arm*impulse-extent*friction)/car.inertia;
    if (line || closing<0.7) return;
    run.contact(p,[y,0.3,-x],[ny,0,-nx],closing);
    p.damage = clamp(p.damage + run.damage*Math.max(0,impulse-1)/30,0,1);
    if (run.t-run.lastImpact>0.47) {
      run.lastImpact = run.t;
      run.hit = clamp(closing/8,0.15,1);
    }
  }

  function advance(run,p,dt,key) {
    const pit = p.pit>=0, path = pit ? run.tr.pit : run.tr;
    const q = run.sample, profile = profiles[run.cfg.assist] || profiles[0];
    commands(p,key,profile,dt);
    recover(p,q,key,dt);
    const grip = run.grip(p);
    if (profile.pilot) pilot(run,path,p,q,grip,dt);
    p.brakes = p.pressure>0;
    if (!pit) run.updateDrs(p);
    run.autoGear(p);
    const turn = integrate(run,p,q,profile,grip,dt);
    const next = project(path,p,q,turn,dt);
    wall(run,path,p,next,pit);
    return next.s;
  }
  AP.vehicle = { car, wheelbase, profiles, steeringRange, advance };
})(AP);
