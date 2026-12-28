// Service is timed by Session. All bays share three instanced meshes.
// Local car axes: +X to the driver's right and -Z towards the nose.
(function (T) {
  function pitCrew(scene) {
    const material=new T.MeshLambertMaterial();
    function pool(shape,capacity) {
      const mesh=new T.InstancedMesh(shape,material,12*6*capacity);
      mesh.name="Pit crew";
      mesh.count=0;
      mesh.frustumCulled=false;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      scene.add(mesh);
      return mesh;
    }
    const ball=pool(new T.SphereGeometry(1,10,7),22);
    const tube=pool(new T.CylinderGeometry(1,1,1,10),19);
    const wheel=pool(new T.CylinderGeometry(1,1,1,20).rotateZ(Math.PI/2),5);
    const pools=[ball,tube,wheel];
    const frame=new T.Object3D(), part=new T.Object3D(), matrix=new T.Matrix4();
    const up=new T.Vector3(0,1,0), dir=new T.Vector3(), tint=new T.Color();
    const rubber=0x171820, visor=0x152535, alloy=0x959ca1;
    function put(mesh,color) {
      part.updateMatrix();
      mesh.setMatrixAt(mesh.count,matrix.multiplyMatrices(frame.matrix,part.matrix));
      mesh.setColorAt(mesh.count++,tint.set(color));
    }
    function shape(mesh,col,x,y,z,w,h,d) {
      part.position.set(x,y,z);
      part.scale.set(w,h,d);
      part.rotation.set(0,0,0);
      put(mesh,col);
    }
    function limb(col,r,x,y,z,a,b,c) {
      dir.set(a-x,b-y,c-z);
      part.position.set((x+a)/2,(y+b)/2,(z+c)/2);
      part.scale.set(r,dir.length(),r);
      part.quaternion.setFromUnitVectors(up,dir.normalize());
      put(tube,col);
    }
    // A fitted fire suit, neck seal and two-tone full-face helmet.
    function uniform(suit,trim,x,y,z,dx,dz,tilt) {
      shape(ball,rubber,x,y+0.12,z,0.135,0.09,0.135);
      const h=y+0.28-tilt*0.04, a=x+dx*(0.035+0.05*tilt), b=z+dz*(0.035+0.05*tilt);
      shape(ball,suit,a,h,b,0.172,0.188,0.172);
      shape(ball,trim,a,h+0.074,b,0.163,0.124,0.163);
      shape(ball,visor,a+dx*0.079,h-0.018*tilt,b+dz*0.079,dx?0.121:0.169,0.092,dx?0.169:0.121);
      shape(ball,0x7495ad,a+dx*0.18,h+0.031-0.018*tilt,b+dz*0.18,dx?0.012:0.082,0.012,dx?0.082:0.012);
      shape(ball,suit,a+dx*0.087,h-0.099,b+dz*0.087,0.11,0.067,0.11);
      for(const k of [-1,1]) shape(ball,alloy,a+k*dz*0.167,h,b+k*dx*0.167,0.027,0.027,0.027);
    }
    function mechanic(p,side,z,pose) {
      const {t,away,inbound,outbound,lift,distance}=pose;
      const travel=AP.smooth(inbound)*(1-AP.smooth(outbound));
      const walking=Math.sin(Math.PI*travel);
      const stride=Math.sin(9*Math.PI*travel)*walking;
      const suit=p.team.color, trim=p.team.accent;
      const crouch=AP.smooth((2-distance)/2)*AP.smooth(t/0.48)*(1-AP.smooth(away/0.46));
      const {pull,swap}=pose;
      const hub=side*(0.81+pull*0.52), height=0.43+0.115*lift-0.12*pull;
      const wheelZ=z+side*0.37*swap;
      const recoil=0.018*Math.sin(t*82)*(AP.smooth((t-0.48)/0.08)*AP.smooth((0.82-t)/0.08)
        +AP.smooth((t-2.23)/0.08)*AP.smooth((2.56-t)/0.08));
      // Stage the left rear gunner clear of the diagonal approach.
      if (side<0 && z>0) z-=1.55*(1-AP.smooth((2-distance)/2));
      z+=side*0.52*(1-travel);
      const clear=side<0 && z<0 ? 0.67*AP.smooth(away/0.43) : 0;
      const hip=AP.lerp(3.28,side*(1.94-0.14*crouch+clear),travel);
      const shoulder=hip-side*(0.08+0.28*crouch-0.18*pull);
      const y=0.91-0.44*crouch+0.055*Math.abs(stride), chest=y+0.48-0.14*crouch;
      const reach=AP.lerp(hip-side*0.39,hub+side*(0.32+recoil),crouch);
      const hand=AP.lerp(y+0.04,height,crouch);
      limb(suit,0.187,hip,y,z,shoulder,chest,z);
      shape(ball,suit,hip,y,z,0.18,0.14,0.21);
      shape(ball,trim,shoulder,chest,z,0.18,0.14,0.253);
      shape(ball,rubber,hip,y+0.06,z,0.195,0.049,0.212);
      uniform(suit,trim,shoulder,chest,z+0.08*side*swap,-side,0,crouch);
      const gripZ=z+side*0.32*swap;
      for(const k of [-1,1]) {
        const leg=z+k*0.14, arm=z+k*0.22;
        const knee=hip-side*(0.08+0.31*crouch)+k*stride*0.16;
        const ky=0.49-crouch*(k>0?0.34:0.1);
        const ankle=hip+side*k*0.18*crouch+k*stride*0.32;
        const foot=0.125*Math.max(0,k*stride);
        limb(suit,0.105,hip,y,leg,knee,ky,leg);
        limb(suit,0.083,knee,ky,leg,ankle,0.11+foot,leg);
        shape(ball,trim,knee,ky,leg,0.107,0.1,0.1);
        shape(ball,rubber,ankle-side*0.05,0.075+foot,leg,0.161,0.081,0.097);
        const elbow=shoulder+side*(0.08-0.12*crouch)-k*stride*0.18;
        limb(suit,0.078,shoulder,chest,arm,elbow,chest-0.245,arm);
        limb(trim,0.065,elbow,chest-0.245,arm,reach,hand,gripZ+k*(0.08+0.12*pull));
        shape(ball,rubber,reach,hand,gripZ+k*(0.08+0.12*pull),0.078,0.079,0.069);
      }
      limb(alloy,0.058,reach+side*0.07,hand,gripZ,reach-side*0.19,hand,gripZ);
      limb(rubber,0.042,reach,hand,gripZ,reach+side*0.03,hand-0.15,gripZ);
      if (pull>0) {
        const stripe=AP.tyres[t<1.53?p.compound:p.pendingTyre].color;
        shape(wheel,rubber,hub,height,wheelZ,0.36,0.38,0.36);
        shape(wheel,stripe,hub,height,wheelZ,0.314,0.39,0.314);
        shape(wheel,rubber,hub,height,wheelZ,0.291,0.395,0.291);
        shape(wheel,alloy,hub,height,wheelZ,0.209,0.4,0.209);
        shape(wheel,rubber,hub,height,wheelZ,0.16,0.41,0.16);
      }
    }
    // A front marshal with the release paddle and a rear jack operator.
    function specialist(p,pose,jack) {
      const {t,go,away,inbound,outbound,lift}=pose;
      const suit=p.team.color, trim=p.team.accent;
      const travel=AP.smooth(inbound)*(1-AP.smooth(outbound));
      const stride=Math.sin(8*Math.PI*travel)*Math.sin(Math.PI*travel);
      const reach=AP.smooth(t/0.44)*(1-AP.smooth(away/0.64));
      const x=AP.lerp(3.32,jack ? 1.15*(1-reach) : 1.71,travel);
      const z=jack ? 3.81 : -3.48;
      const crouch=jack ? 0.18*reach+0.36*lift : 0;
      const y=0.92-crouch+0.06*Math.abs(stride);
      const chest=y+0.47-0.2*crouch;
      const lean=jack ? -0.42*crouch : 0;
      limb(suit,0.19,x,y,z,x,chest,z+lean);
      shape(ball,trim,x,chest,z+lean,0.25,0.14,0.18);
      shape(ball,rubber,x,y+0.06,z,0.214,0.05,0.195);
      uniform(suit,trim,x,chest,z+lean,0,jack?-1:1,crouch);
      const raise=go?AP.smooth(away/0.25):0;
      const handY=jack ? 0.98-0.58*lift : 1.16+raise*0.22;
      const handZ=z+(jack?-0.4:0.28);
      for(const k of [-1,1]) {
        const a=x+k*0.149, foot=a+k*stride*0.26;
        const kneeZ=z-0.47*crouch;
        limb(suit,0.105,a,y,z,a,0.45,kneeZ);
        const step=0.12*Math.max(0,k*stride);
        limb(suit,0.092,a,0.45,kneeZ,foot,0.1+step,z);
        shape(ball,rubber,foot,0.078+step,z,0.11,0.08,0.174);
        shape(ball,trim,a,0.45,kneeZ,0.11,0.095,0.11);
        const elbow=a+k*0.1;
        limb(suit,0.085,a,chest,z+lean,elbow,chest-0.21,handZ);
        limb(trim,0.07,elbow,chest-0.21,handZ,a,handY,handZ);
        shape(ball,rubber,a,handY,handZ,0.095,0.078,0.078);
      }
      if(jack) {
        const pad=handZ-0.34-reach*0.66;
        limb(rubber,0.092,x-0.26,0.1,pad,x+0.26,0.1,pad);
        limb(trim,0.075,x,0.12,pad,x,0.12+0.115*lift,pad-0.27);
        limb(alloy,0.045,x,0.13,pad,x,handY,handZ);
        limb(trim,0.049,x-0.29,handY,handZ,x+0.29,handY,handZ);
      } else {
        const angle=0.32+raise*1.04;
        const end=x-1.6*Math.cos(angle), top=handY+1.6*Math.sin(angle);
        limb(alloy,0.036,x+0.23,handY-0.075,handZ,end,top,handZ);
        shape(ball,0xf5f2e7,end,top,handZ,0.31,0.31,0.045);
        shape(ball,go?0x0ae67c:0xed2420,end,top,handZ,0.269,0.269,0.062);
        if(!go) limb(0xffffff,0.044,end-0.18,top,handZ+0.065,end+0.18,top,handZ+0.065);
      }
    }
    return run=>{
      for(const m of pools) m.count=0;
      if (run) for (const p of run.cars) {
        const pose=AP.servicePose(p,run.t);
        if(!pose) continue;
        const q=run.tr.pit.at(AP.pitRules.stop(p.id));
        frame.position.set(...AP.geometry.at(q,AP.pitRules.offset));
        frame.rotation.set(Math.atan(q.grade),Math.atan2(-q.dx,-q.dz),0,"YXZ");
        frame.updateMatrix();
        for(const z of [-1.658,1.682]) for (const side of [-1,1])
          mechanic(p,side,z,pose);
        specialist(p,pose,true);
        specialist(p,pose,false);
      }
      for(const m of pools) {
        m.visible=m.count>0;
        if(!m.visible) continue;
        m.instanceMatrix.needsUpdate=m.instanceColor.needsUpdate=true;
      }
    };
  }
  AP.pitCrew=pitCrew;
})(THREE);
