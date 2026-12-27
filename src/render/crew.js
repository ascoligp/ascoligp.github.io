// Service is timed by Session. All bays share three instanced meshes.
// Local car axes: +X to the driver's right and -Z towards the nose.
(function (T) {
  function pitCrew(scene) {
    const material=new T.MeshLambertMaterial();
    function pool(shape,capacity) {
      const mesh=new T.InstancedMesh(shape,material,12*4*capacity);
      mesh.name="Pit crew";
      mesh.count=0;
      mesh.frustumCulled=false;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      scene.add(mesh);
      return mesh;
    }
    const ball=pool(new T.SphereGeometry(1,10,7),14);
    const tube=pool(new T.CylinderGeometry(1,1,1,10),14);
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
    function mechanic(p,side,z,t) {
      const suit=p.team.color, trim=p.team.accent;
      const crouch=AP.smooth(t/0.55)*AP.smooth((3-t)/0.55);
      const pull=AP.smooth((t-0.8)/0.43)*AP.smooth((2.26-t)/0.48);
      const hub=side*(0.81+pull*0.52), height=0.43+0.08*pull;
      const hip=side*(1.94-0.14*crouch), shoulder=hip-side*(0.08+0.28*crouch-0.18*pull);
      const y=0.91-0.44*crouch, chest=y+0.48-0.14*crouch;
      const reach=AP.lerp(hip-side*0.39,hub+side*0.32,crouch);
      const hand=AP.lerp(y+0.04,height,crouch);
      limb(suit,0.187,hip,y,z,shoulder,chest,z);
      shape(ball,suit,hip,y,z,0.18,0.14,0.21);
      shape(ball,trim,shoulder,chest,z,0.18,0.14,0.253);
      const head=shoulder-side*0.075;
      shape(ball,suit,head,chest+0.24,z,0.163,0.182,0.157);
      shape(ball,trim,head,chest+0.315,z,0.157,0.114,0.153);
      shape(ball,visor,head-side*0.074,chest+0.24,z,0.113,0.084,0.158);
      for(const k of [-1,1]) {
        const leg=z+k*0.14, arm=z+k*0.22;
        const knee=hip-side*(0.08+0.31*crouch);
        const ky=0.49-crouch*(k>0?0.34:0.1);
        const ankle=hip+side*k*0.18*crouch;
        limb(suit,0.105,hip,y,leg,knee,ky,leg);
        limb(suit,0.083,knee,ky,leg,ankle,0.11,leg);
        shape(ball,trim,knee,ky,leg,0.107,0.1,0.1);
        shape(ball,rubber,ankle-side*0.05,0.075,leg,0.161,0.081,0.097);
        const elbow=shoulder+side*(0.08-0.12*crouch);
        limb(suit,0.078,shoulder,chest,arm,elbow,chest-0.245,arm);
        limb(trim,0.065,elbow,chest-0.245,arm,reach,hand,z+k*0.08);
        shape(ball,rubber,reach,hand,z+k*0.08,0.078,0.079,0.069);
      }
      limb(alloy,0.058,reach+side*0.07,hand,z,reach-side*0.19,hand,z);
      limb(rubber,0.042,reach,hand,z,reach+side*0.03,hand-0.15,z);
      if (pull>0) {
        const stripe=AP.tyres[t<1.53?p.compound:p.pendingTyre].color;
        shape(wheel,rubber,hub,height,z,0.36,0.38,0.36);
        shape(wheel,stripe,hub,height,z,0.314,0.39,0.314);
        shape(wheel,rubber,hub,height,z,0.291,0.395,0.291);
        shape(wheel,alloy,hub,height,z,0.209,0.4,0.209);
        shape(wheel,rubber,hub,height,z,0.16,0.41,0.16);
      }
    }
    return run=>{
      for(const m of pools) m.count=0;
      if (run) for (const p of run.cars) {
        if (!(p.pitTime>0 && p.pitTime<=3)) continue;
        const q=run.sampleFor(p);
        frame.position.set(...AP.geometry.at(q,p.lat));
        frame.rotation.set(Math.atan(q.grade),Math.atan2(-q.dx,-q.dz),0,"YXZ");
        frame.updateMatrix();
        for(const z of [-1.658,1.682]) for (const side of [-1,1])
          mechanic(p,side,z,3-p.pitTime);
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
