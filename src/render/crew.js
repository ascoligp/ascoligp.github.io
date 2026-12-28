// Service is timed by Session. All bays share instanced tools and a pool of animated suits.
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
    const ball=pool(new T.SphereGeometry(1,10,7),3);
    const tube=pool(new T.CylinderGeometry(1,1,1,10),5);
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
    // Racer poses share topology. Interpolate only the mechanics in use.
    // 0..12 walk, 13..19 kneel, 20 lift, 21 pull, 22..24 jack, 25..26 paddle.
    const {vertices,faces,data}=AP.pitSuit;
    const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
    const triangles=new T.BufferAttribute(new Uint16Array(bytes.buffer,0,3*faces),1);
    const poses=new Int16Array(bytes.buffer,6*faces,27*vertices*3);
    const colors=bytes.subarray(bytes.length-vertices);
    const cloth=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
    const suits=[];
    let active=0;
    function dress(p,x,z,yaw,pose,travel,outbound,distance) {
      let suit=suits[active];
      if(!suit) {
        const g=new T.BufferGeometry();
        g.setIndex(triangles);
        for(const name of ["position","color"])
          g.setAttribute(name,new T.BufferAttribute(new Float32Array(vertices*3),3).setUsage(T.DynamicDrawUsage));
        suit=new T.Mesh(g,cloth);
        suit.name="Pit suit";
        suit.frustumCulled=suit.matrixAutoUpdate=false;
        suits.push(suit);
        scene.add(suit);
      }
      active++;
      const {color,position}=suit.geometry.attributes;
      if(suit.userData.team!==p.team) {
        const palette=[p.team.color,p.team.accent,rubber].map(c=>new T.Color(c));
        for(let i=0;i<vertices;i++) palette[colors[i]].toArray(color.array,3*i);
        color.needsUpdate=true;
        suit.userData.team=p.team;
      }
      const walk=12*((travel*distance/1.53)%1);
      const moving=AP.smooth(Math.min(travel,1-travel)*7);
      const step=outbound ? Math.PI/2 : -Math.PI/2;
      const angle=yaw+Math.atan2(Math.sin(step-yaw),Math.cos(step-yaw))*moving;
      part.position.set(x,-0.035,z);
      part.rotation.set(0,angle,0);
      part.scale.setScalar(1);
      part.updateMatrix();
      suit.matrix.multiplyMatrices(frame.matrix,part.matrix);
      suit.matrixWorldNeedsUpdate=true;
      const n=vertices*3, a=Math.floor(pose)*n,b=Math.ceil(pose)*n,c=Math.floor(walk)*n;
      const t=pose%1,u=walk%1;
      for(let j=0;j<n;j++) {
        const ready=AP.lerp(poses[a+j],poses[b+j],t);
        const stride=AP.lerp(poses[c+j],poses[c+n+j],u);
        position.array[j]=0.001*AP.lerp(ready,stride,moving);
      }
      position.needsUpdate=true;
      suit.geometry.computeVertexNormals();
      suit.visible=true;
    }
    function mechanic(p,side,z,pose) {
      const {t,away,inbound,outbound,lift,distance,pull,swap}=pose;
      const travel=AP.smooth(inbound)*(1-AP.smooth(outbound));
      const crouch=AP.smooth((2-distance)/2)*AP.smooth(t/0.55)*(1-AP.smooth(away/0.56));
      const hub=side*(0.81+pull*0.52), height=0.43+0.115*lift-0.12*pull;
      const wheelZ=z+side*0.37*swap;
      const recoil=0.018*Math.sin(t*82)*(AP.smooth((t-0.48)/0.08)*AP.smooth((0.82-t)/0.08)
        +AP.smooth((t-2.23)/0.08)*AP.smooth((2.56-t)/0.08));
      if(side<0 && z>0) z-=1.55*(1-AP.smooth((2-distance)/2));
      z+=side*0.52*(1-travel);
      const clear=side<0 && z<0 ? 0.67*AP.smooth(away/0.43) : 0;
      const hip=AP.lerp(3.28,side*(1.94-0.14*crouch+clear+0.18*pull),travel);
      const gripZ=z+side*0.32*swap;
      dress(p,hip,gripZ,-side*Math.PI/2,13+6*crouch+lift+pull,travel,outbound,3.28-side*1.94);
      const reach=AP.lerp(hip-side*0.35,hub+side*(0.32+recoil),crouch);
      const hand=AP.lerp(1.02,height,crouch);
      if(travel>0.93) {
        limb(alloy,0.058,reach+side*0.07,hand,gripZ,reach-side*0.19,hand,gripZ);
        limb(rubber,0.042,reach,hand,gripZ,reach+side*0.03,hand-0.15,gripZ);
        shape(ball,p.team.accent,reach,hand,gripZ,0.103,0.077,0.082);
      }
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
      const trim=p.team.accent;
      const travel=AP.smooth(inbound)*(1-AP.smooth(outbound));
      const reach=AP.smooth(t/0.44)*(1-AP.smooth(away/0.64));
      const x=AP.lerp(3.32,jack ? 1.15*(1-reach) : 1.71,travel);
      const z=jack ? 3.81 : -3.48;
      const raise=go?AP.smooth(away/0.25):0;
      dress(p,x,z,jack?-Math.PI:0,jack ? 22+2*lift : 25+raise,travel,outbound,jack?2.17:1.61);
      const handY=jack ? 0.98-0.58*lift : 1.16+raise*0.22;
      const handZ=z+(jack?-0.4:0.28);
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
      active=0;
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
      for(let i=active;i<suits.length;i++) suits[i].visible=false;
      for(const m of pools) {
        m.visible=m.count>0;
        if(!m.visible) continue;
        m.instanceMatrix.needsUpdate=m.instanceColor.needsUpdate=true;
      }
    };
  }
  AP.pitCrew=pitCrew;
})(THREE);
