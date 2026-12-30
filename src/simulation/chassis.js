// Local tangent frame: forward X, right Y, normal Z. Rebase XY and yaw each
// tick to retain precision on the closed route. The solver retains vertical
// momentum, pitch, roll and all four contact constraints between ticks.
(function (C) {
  "use strict";
  const {clamp,smooth,axles}=AP;
  const mass=798, radius=0.36, stiffness=345000;
  const sag=mass*9.81/(4*stiffness);
  const force=new C.Vec3(), arm=new C.Vec3(), euler=new C.Vec3();
  function create(car) {
    const world=new C.World({gravity:new C.Vec3(0,0,-9.81)});
    world.solver.iterations=12;
    // Contact compliance models the tyre. Our combined-slip law
    // supplies the two tangential forces so Cannon must not add dry friction.
    Object.assign(world.defaultContactMaterial,{friction:0,restitution:0,
      contactEquationStiffness:stiffness,contactEquationRelaxation:3});
    const body=new C.Body({mass,linearDamping:0,angularDamping:0});
    body.position.z=car.height-sag;
    const wheels=[];
    for(const side of [-1,1]) for(const front of [true,false]) {
      const index=wheels.length, bit=1<<index;
      const [x,track]=axles[front?0:1], y=side*track;
      const tyre=new C.Sphere(radius), plane=new C.Plane();
      // One local road patch per tyre. A kerb under one corner cannot
      // raise the road under the other three colliders.
      tyre.collisionFilterMask=plane.collisionFilterGroup=bit;
      body.addShape(tyre,new C.Vec3(x,y,radius-car.height));
      const road=new C.Body({mass:0,shape:plane});
      world.addBody(road);
      wheels.push({index,x,y,front,road,tyre,normal:mass*9.81/4,touching:true,spin:0,lock:0,travel:0,speed:0,gap:0});
    }
    body.inertia.set(mass*0.52,mass*1.72,mass*car.inertia);
    body.invInertia.set(1/body.inertia.x,1/body.inertia.y,1/body.inertia.z);
    world.addBody(body);
    return {world,body,wheels,ground:footprint()};
  }

  // Fit a moving tangent plane to the four tyre patches. Gradients
  // rotate the frame, while road twist and kerbs load individual springs.
  function footprint() {
    return {hits:Array.from({length:4},()=>({}))};
  }
  function sample(path,q,p,frame) {
    const yaw=p.yaw||0, c=Math.cos(yaw), s=Math.sin(yaw);
    const fx=q.dx*c-q.dz*s, fz=q.dz*c+q.dx*s;
    const x=q.x-q.dz*p.lat, z=q.z+q.dx*p.lat;
    const hits=frame.hits, scale=1/Math.hypot(1,q.grade*c);
    for(let i=0;i<4;i++) {
      const axle=axles[i%2], right=(i<2?-1:1)*axle[1];
      const along=axle[0]*scale;
      path.ground(q.i,x+fx*along-fz*right,z+fz*along+fx*right,hits[i]);
    }
    const front=(hits[0].base+hits[2].base)/2, rear=(hits[1].base+hits[3].base)/2;
    const slope=(front-rear)/(axles[0][0]-axles[1][0]);
    const cross=((hits[2].base-hits[0].base)/axles[0][1]+(hits[3].base-hits[1].base)/axles[1][1])/4;
    frame.y=front-slope*axles[0][0];
    frame.pitch=Math.asin(clamp(slope,-0.95,0.95));
    frame.roll=Math.atan(cross);
    for(let i=0;i<4;i++) {
      const plane=(i%2?rear:front)+(i<2?-1:1)*axles[i%2][1]*cross;
      const rise=hits[i].height-plane;
      hits[i].rise=rise;
      hits[i].twist=hits[i].base-plane;
    }
    return frame;
  }

  // Massless upright: Fcontact - preload = k * travel + c * speed.
  // Implicit damping and separate bump/rebound rates at each corner.
  function suspension(w,load,dt) {
    const k=w.front?225000:245000;
    const equilibrium=(load-mass*9.81/4)/k;
    const damping=equilibrium>w.travel ? 7400 : 9300;
    const next=clamp(w.travel+(equilibrium-w.travel)*dt/(dt+damping/k),-0.035,0.055);
    w.speed=(next-w.travel)/dt;
    w.travel=next;
  }

  function integrate(run,p,q,profile,grip,dt,car) {
    const rig=run.chassis ??= create(car);
    const {body,world,wheels}=rig;
    const ground=sample(p.pit>=0?run.tr.pit:run.tr,q,p,rig.ground);
    const v=p.v, u=p.vy, r=p.yawRate, speed2=v*v;
    // Broken parts: lost downforce, folded wheels and drive shafts.
    const broken=AP.breakage.effects(p.broken);
    const aero=car.downforce*speed2*(1-0.12*p.flap)*9.81/car.grip;
    let lift=0;
    for(const part of broken.lost) lift+=aero*part.aero;
    const normal=9.81+aero-lift;
    const mu=car.grip/9.81*grip*(1-car.wetLoss*run.water);
    body.position.x=body.position.y=0;
    body.velocity.set(v-p.reverse,u,body.velocity.z);
    body.angularVelocity.z=r;
    body.quaternion.setFromEuler(p.roll,-p.pitch,0,"YZX");
    body.updateInertiaWorld(true);
    body.aabbNeedsUpdate=true;
    const drive=p.throttle*(car.drive-car.powerFalloff*v)*run.band(p);
    const brake=Math.min(car.brakes*p.pressure,v/dt);
    const coast=!p.throttle && !p.pressure ? Math.min(v/dt,run.engineBrake(p)) : 0;
    let skid=0,spin=0;
    p.slipF=p.slipR=0;
    for(const w of wheels) {
      // Cross-linked suspension lets the two diagonals articulate over
      // twisted pavement without heaving the entire chassis. Bumps and
      // kerbs still act through the spring, as do the travel stops.
      const articulation=ground.hits[w.index].twist;
      w.stroke=clamp(w.travel+articulation,-0.055,0.065);
      body.shapeOffsets[w.index].z=radius-car.height+w.stroke;
      w.road.position.z=ground.hits[w.index].rise;
      w.road.aabbNeedsUpdate=true;
      const speed=Math.max(5,v-w.y*r);
      const delta=w.front ? Math.atan2(Math.tan(p.delta),1-w.y*Math.tan(p.delta)/(car.front+car.rear)) : 0;
      const slip=delta*Math.min(1,(v-p.reverse)/5)-Math.atan2(u+w.x*r,speed);
      if(w.front) p.slipF+=0.5*slip;
      else p.slipR+=0.5*slip;
      w.delta=delta;
      w.side=Math.tanh((w.front?car.frontSlope:car.rearSlope)*slip);
      const fraction=w.normal/(mass*9.81/4);
      // On the unswept asphalt each wheel loses grip independently.
      const surface=1-(0.19+0.12*run.water)*ground.hits[w.index].debris;
      w.peak=w.touching ? w.normal/mass*mu*surface*clamp(1-0.038*(fraction-1),0.84,1.04)*(broken.arm[w.index]?0.35:1) : 0;
      const y2=w.side*w.side;
      const reserve=profile.abs ? (w.front?0.76:0.95) : 0;
      w.stop=w.peak*Math.sqrt(1-reserve*y2)*(1-0.16*(p.wake-p.dirty));
      w.brake=brake*(w.front?car.bias:1-car.bias)/2;
      const excess=v<3 ? 0 : clamp(w.brake/Math.max(0.1,w.stop)-1,0,1);
      skid=Math.max(skid,excess);
      w.lock=AP.lerp(w.lock,profile.abs?0:excess,1-Math.exp(-16*dt));
      if(!w.front) {
        w.traction=w.peak*Math.sqrt(1-(0.32+0.68*profile.reserve)*y2)*
          (1-(0.035+profile.wetReserve*run.water)*profile.reserve*smooth(Math.abs(w.side)*4));
        w.drive=drive/2*broken.drive[w.y<0?0:1];
        const free=clamp((w.drive-w.traction)/Math.max(0.1,w.peak),0,1);
        spin=Math.max(spin,free);
        w.spin=AP.lerp(w.spin,profile.reserve?0:free,1-Math.exp(-12*dt));
      }
    }
    p.abs=profile.abs && skid>0.005;
    p.tc=!!profile.reserve && spin>0;
    // A locking rear differential couples the driven wheels under power.
    const axleSpin=Math.max(wheels[1].spin,wheels[3].spin);
    p.lockup=p.wheelspin=0;
    for(const w of wheels) {
      p.lockup=Math.max(p.lockup,w.lock);
      p.wheelspin=Math.max(p.wheelspin,w.spin);
      // A folded wheel scrapes along the road and pulls the car to its side.
      const scrape=broken.arm[w.index] ? 0.35*w.normal/mass*Math.min(1,v/3) : 0;
      const fx=(w.front?0:Math.min(w.drive,w.traction)*(1-0.34*w.spin))-scrape-
        Math.min(w.brake+(w.front?0:coast/2),w.stop)*(1-0.28*w.lock);
      const fy=w.side*Math.sqrt(Math.max(0,w.peak*w.peak-fx*fx))*
        (w.front?1-w.lock:Math.max(0,1-0.8*AP.lerp(w.spin,axleSpin,0.88)-0.6*w.lock));
      const c=Math.cos(w.delta),s=Math.sin(w.delta);
      w.fx=fx*c-fy*s;
      w.fy=fy*c+fx*s*(1-w.lock);
      force.set(mass*w.fx,mass*w.fy,0);
      // The loaded outside front tyre drags more than the inside one. At the full
      // track width that moment alone cancels the rotation of the car. A folded
      // front wheel keeps the full lever on both sides and pulls the car.
      const lever=w.front && !broken.arm[0] && !broken.arm[2] ? car.scrub : 1;
      arm.set(w.x,w.y*lever,-car.height);
      body.applyForce(force,arm);
    }
    // Stability control catches ordinary slides, then yields to a driver who keeps
    // the rack near full lock into the slide. Easing the steering brings it back.
    // Analog aids and the automatic driver ask for a bend, not for a rack angle.
    const insist=profile.pilot || p.analog || p.steer*p.slipR<=0 ? 0 : smooth((Math.abs(p.steer)-0.75)/0.25);
    const yielded=insist*smooth((Math.abs(p.slipR)-0.12)/0.08);
    const esc=profile.stability*(1-yielded)*smooth((Math.abs(p.slipR)-0.04)/0.08)*Math.sign(p.slipR);
    p.esc=Math.abs(esc)>0.05;
    body.torque.z-=mass*car.escBrake*car.halfTrack*esc;
    body.force.x-=mass*(car.rolling+car.drag*run.drag(p)*broken.drag*speed2+9.81*Math.sin(ground.pitch)+car.escBrake*Math.abs(esc));
    body.force.z-=mass*aero;
    // A lost wing takes its load off the axle under it: no front wing means understeer, no rear wing oversteer.
    for(const part of broken.lost) body.applyForce(force.set(0,0,mass*aero*part.aero),arm.set(part.x,0,0));
    p.ax=body.force.x/mass;
    p.ay=body.force.y/mass;
    world.step(dt);
    body.quaternion.toEuler(euler,"YZX");
    const turn=euler.z, c=Math.cos(turn),s=Math.sin(turn);
    p.yawRate=body.angularVelocity.z;
    p.v=clamp(body.velocity.x*c+body.velocity.y*s+p.reverse,0,88);
    p.vy=body.velocity.y*c-body.velocity.x*s;
    p.slide=Math.atan2(p.vy,Math.max(p.v,1));
    p.heave=body.position.z-car.height+sag;
    p.pitch=-euler.y;
    p.roll=euler.x;
    for(const w of wheels) w.touching=false;
    for(const contact of world.contacts) {
      const w=wheels.find(w=>w.tyre===contact.si || w.tyre===contact.sj);
      w.touching=contact.multiplier>0;
      w.normal=AP.lerp(w.normal,Math.max(0,contact.multiplier),0.42);
    }
    let spread=0;
    for(const w of wheels) {
      if(!w.touching) w.normal=0;
      suspension(w,w.normal,dt);
      body.quaternion.vmult(body.shapeOffsets[w.index],arm);
      w.gap=w.touching ? 0 : Math.max(0,body.position.z+arm.z-radius-w.road.position.z);
      p.suspension[w.index]=w.stroke;
      p.damper[w.index]=w.speed;
      spread+=Math.abs(w.normal/(normal*mass)-0.25);
    }
    p.load=clamp(1-0.038*spread,0.87,1);
    return turn;
  }
  AP.chassis={create,integrate,sample,footprint};
})(typeof require==="function" ? require("../../public/vendor/cannon-es.min.js") : CANNON);
