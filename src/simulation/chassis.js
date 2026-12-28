// Local tangent frame: forward X, right Y, normal Z. Rebase XY and yaw each
// tick to retain precision on the closed route. The solver retains vertical
// momentum, pitch, roll and all four contact constraints between ticks.
(function (C) {
  "use strict";
  const {clamp,smooth}=AP;
  const mass=798, radius=0.36, stiffness=155000;
  const sag=mass*9.81/(4*stiffness);
  const force=new C.Vec3(), arm=new C.Vec3(), euler=new C.Vec3();
  function create(car) {
    const world=new C.World({gravity:new C.Vec3(0,0,-9.81)});
    world.solver.iterations=12;
    // Normal compliance models tyre + suspension. Our combined-slip law
    // supplies the two tangential forces so Cannon must not add dry friction.
    Object.assign(world.defaultContactMaterial,{friction:0,restitution:0,
      contactEquationStiffness:stiffness,contactEquationRelaxation:3});
    const body=new C.Body({mass,linearDamping:0,angularDamping:0});
    body.position.z=car.height-sag;
    const wheels=[];
    for(const side of [-1,1]) for(const front of [true,false]) {
      const index=wheels.length, bit=1<<index;
      const x=front?car.front:-car.rear, y=side*(front?0.825:0.793);
      const tyre=new C.Sphere(radius), plane=new C.Plane();
      // One local road patch per tyre. A kerb under one corner cannot
      // raise the road under the other three colliders.
      tyre.collisionFilterMask=plane.collisionFilterGroup=bit;
      body.addShape(tyre,new C.Vec3(x,y,radius-car.height));
      const road=new C.Body({mass:0,shape:plane});
      world.addBody(road);
      wheels.push({index,x,y,front,road,tyre,normal:mass*9.81/4,touching:true,spin:0,lock:0});
    }
    body.inertia.set(mass*0.52,mass*1.72,mass*car.inertia);
    body.invInertia.set(1/body.inertia.x,1/body.inertia.y,1/body.inertia.z);
    world.addBody(body);
    return {world,body,wheels};
  }

  function surface(p,q,w,path) {
    if(p.pit>=0) return 0;
    const c=Math.cos(p.yaw), s=Math.sin(p.yaw);
    const along=w.x*c-w.y*s, lateral=w.x*s+w.y*c;
    const at=path.at(q.s+along);
    const offset=p.lat+lateral-0.5*q.k*along*along;
    const edge=at.w-Math.abs(offset);
    const station=AP.mod(at.s,path.L);
    if(station>=3268 && station<3325 && !AP.hasBarrier(station,Math.sign(offset))) {
      const width=0.56+0.71*smooth(Math.min(station-3268,3325-station)/14);
      return 0.145*clamp((width-edge)/(width-0.23),0,1);
    }
    if(edge<0 && AP.runoff(station,Math.sign(offset))) return 0.028;
    return edge<0.73 && Math.sign(offset)*at.k>0.012 ?
      (0.024+0.012*Math.sin(5.1*at.s))*smooth((0.73-edge)/0.28) : 0;
  }

  function integrate(run,p,q,profile,grip,dt,car) {
    const rig=run.chassis ??= create(car);
    const {body,world,wheels}=rig;
    const v=p.v, u=p.vy, r=p.yawRate, speed2=v*v;
    const normal=9.81+car.downforce*speed2*(1-0.12*p.flap)*9.81/car.grip;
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
      w.road.position.z=surface(p,q,w,run.tr);
      w.road.aabbNeedsUpdate=true;
      const speed=Math.max(5,v-w.y*r);
      const delta=w.front ? Math.atan2(Math.tan(p.delta),1-w.y*Math.tan(p.delta)/(car.front+car.rear)) : 0;
      const slip=delta*Math.min(1,(v-p.reverse)/5)-Math.atan2(u+w.x*r,speed);
      if(w.front) p.slipF+=0.5*slip;
      else p.slipR+=0.5*slip;
      w.delta=delta;
      w.side=Math.tanh((w.front?car.frontSlope:car.rearSlope)*slip);
      const fraction=w.normal/(mass*9.81/4);
      w.peak=w.touching ? w.normal/mass*mu*clamp(1-0.038*(fraction-1),0.84,1.04) : 0;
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
        const free=clamp((drive/2-w.traction)/Math.max(0.1,w.peak),0,1);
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
      const fx=(w.front?0:Math.min(drive/2,w.traction)*(1-0.34*w.spin))-
        Math.min(w.brake+(w.front?0:coast/2),w.stop)*(1-0.28*w.lock);
      const fy=w.side*Math.sqrt(Math.max(0,w.peak*w.peak-fx*fx))*
        (w.front?1-w.lock:Math.max(0,1-0.8*AP.lerp(w.spin,axleSpin,0.88)-0.6*w.lock));
      const c=Math.cos(w.delta),s=Math.sin(w.delta);
      w.fx=fx*c-fy*s;
      w.fy=fy*c+fx*s*(1-w.lock);
      force.set(mass*w.fx,mass*w.fy,0);
      arm.set(w.x,w.y,-car.height);
      body.applyForce(force,arm);
    }
    const esc=profile.stability*smooth((Math.abs(p.slipR)-0.04)/0.08)*Math.sign(p.slipR);
    p.esc=Math.abs(esc)>0.05;
    body.torque.z-=mass*car.escBrake*car.halfTrack*esc;
    body.force.x-=mass*(car.rolling+car.drag*run.drag(p)*speed2+9.81*q.grade*Math.cos(p.yaw)+car.escBrake*Math.abs(esc));
    body.force.z-=mass*(normal-9.81);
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
      p.suspension[w.index]=clamp(w.road.position.z-p.heave-w.x*p.pitch-w.y*p.roll,-0.05,0.085);
      spread+=Math.abs(w.normal/(normal*mass)-0.25);
    }
    p.load=clamp(1-0.038*spread,0.87,1);
    return turn;
  }
  AP.chassis={create,integrate};
})(typeof require==="function" ? require("../../public/vendor/cannon-es.min.js") : CANNON);
