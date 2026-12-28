// Service is timed by Session. All bays share instanced tools and animated suits.
// Local car axes: +X to the driver's right and -Z towards the nose.
(function (T) {
  // Front and back patterns in millimetres on the unposed suit.
  function uniform(c,team,index) {
    c.save();
    c.translate(index%3*256,Math.floor(index/3)*256);
    c.scale(0.25,0.25);
    const paint=team.color, trim=team.accent, black="#13161c", white="#f6f7f9";
    const panel=(col,x,y,w,h)=>{c.fillStyle=col;c.fillRect(x,y,w,h);};
    for(let back=0;back<2;back++) {
      c.save();
      c.translate(256+512*back,0);
      c.scale(0.26*1024/1000,0.53*1024/1000);
      panel(black,-960,0,1920,1880);
      // Fireproof panels, contrast yoke and piping at the belt and cuffs.
      panel(paint,-215,330,430,1320);
      panel(paint,-675,262,1350,266);
      panel(trim,-675,270,1350,42);
      panel(black,-675,485,1350,54);
      for(const side of [-1,1]) {
        c.save();
        c.scale(side,1);
        panel(trim,174,496,50,1090);
        panel(black,154,510,30,783);
        panel(white,149,510,6,800);
        panel(trim,434,280,228,228);
        panel(black,558,303,125,208);
        panel(white,611,315,10,170);
        panel(trim,668,299,14,192);
        panel(white,760,337,11,120);
        panel(black,34,1265,125,167);
        panel(trim,36,1426,156,26);
        panel(white,40,1464,152,8);
        panel(black,30,1560,207,54);
        panel(trim,41,1694,181,14);
        panel(white,50,1709,179,8);
        c.restore();
      }
      panel(black,-242,830,484,76);
      panel(trim,-242,835,484,10);
      panel(white,-232,898,464,5);
      // A two-tone chevron across the chest and shoulder blades.
      for(const side of [-1,1]) {
        c.save();
        c.scale(side,1);
        c.translate(0,535);
        c.rotate(-0.31);
        panel(black,-12,-46,259,112);
        panel(trim,-9,-30,244,56);
        panel(white,-4,36,224,8);
        c.restore();
      }
      if(!back) {
        panel(black,-7,394,14,442);
        panel("#c6c6c3",-3,394,6,442);
      }
      for(let i=0;i<1820;i+=9) panel("#00000013",-925,i,1850,1.8);
      // Helmet shell, brow, reflective smoked visor and chin bar.
      panel(black,-128,35,256,351);
      panel(paint,-126,40,252,282);
      panel(trim,-36,40,72,280);
      panel(white,-23,42,8,246);
      panel(black,-120,139,240,94);
      if(!back) {
        const glass=c.createLinearGradient(0,142,0,222);
        glass.addColorStop(0,"#101724");glass.addColorStop(0.26,"#386688");
        glass.addColorStop(0.34,"#92acbd");glass.addColorStop(0.4,"#1d3347");
        glass.addColorStop(1,"#070b13");
        panel(glass,-99,142,198,81);
        panel(black,-46,260,92,16);
      }
      panel(trim,-120,300,240,12);
      c.restore();
    }
    c.restore();
  }

  // Pack each frame once. Three bands hold the high/low bytes of the
  // millimetre coordinates and smooth normals. Nearest sampling preserves
  // byte carries even on mobile GPUs with low precision texture filters.
  function motionMap(vertices,frames,poses,triangles) {
    const stride=vertices*frames*4, pixels=new Uint8Array(3*stride);
    const g=new T.BufferGeometry();
    g.setIndex(triangles);
    const coords=new Float32Array(vertices*3);
    g.setAttribute("position",new T.BufferAttribute(coords,3));
    for(let f=0;f<frames;f++) {
      coords.set(poses.subarray(f*coords.length,(f+1)*coords.length));
      g.computeVertexNormals();
      const normals=g.attributes.normal.array;
      for(let v=0;v<vertices;v++) for(let k=0;k<3;k++) {
        const i=(f*vertices+v)*4+k;
        const mm=coords[v*3+k]+2048;
        pixels[i]=mm>>8;
        pixels[i+stride]=mm&255;
        pixels[i+2*stride]=Math.round(127.5*(1+normals[v*3+k]));
      }
    }
    const map=new T.DataTexture(pixels,vertices,frames*3);
    map.needsUpdate=true;
    return map;
  }

  function suitMaterial(motion,frames,renderer) {
    const cloth=AP.geometry.tex(768,512,c=>AP.teams.forEach((team,i)=>uniform(c,team,i)),false);
    cloth.flipY=false;
    renderer?.initTexture?.(cloth);
    renderer?.initTexture?.(motion);
    const material=new T.MeshLambertMaterial({map:cloth,side:T.DoubleSide});
    material.onBeforeCompile=shader=>{
      shader.uniforms.motion={value:motion};
      shader.vertexShader=`
        uniform highp sampler2D motion;
        attribute float column;
        attribute vec4 action;
        attribute vec2 tile;
        void samplePose(float f,out vec3 p,out vec3 n) {
          vec2 tc=vec2(column,(f+0.5)/${3*frames}.0);
          vec2 band=vec2(0.,1./3.);
          vec3 hi=texture2D(motion,tc).xyz;
          vec3 lo=texture2D(motion,tc+band).xyz;
          p=(hi*65280.+lo*255.-2048.)*.001;
          n=texture2D(motion,tc+2.*band).xyz*2.-1.;
        }
        void blendPose(float f,float weight,inout vec3 p,inout vec3 n) {
          vec3 b,m;
          samplePose(f,b,m);
          p=mix(p,b,weight);
          n=mix(n,m,weight);
        }
        void sequence(float f,out vec3 p,out vec3 n) {
          samplePose(floor(f),p,n);
          if(fract(f)>0.) blendPose(ceil(f),fract(f),p,n);
        }
      `+shader.vertexShader
        .replace("#include <uv_vertex>","#include <uv_vertex>\n vMapUv=(vMapUv+tile)/vec2(3.,2.);")
        .replace("#include <beginnormal_vertex>",`
          vec3 suitPoint,objectNormal;
          sequence(action.x,suitPoint,objectNormal);
          if(action.w>0.) blendPose(45.,action.w,suitPoint,objectNormal);
          if(action.z>0.) {
            vec3 walkPoint,walkNormal;
            sequence(action.y,walkPoint,walkNormal);
            suitPoint=mix(suitPoint,walkPoint,action.z);
            objectNormal=mix(objectNormal,walkNormal,action.z);
          }
        `)
        .replace("#include <begin_vertex>","vec3 transformed=suitPoint;");
    };
    return material;
  }

  // Collapse nearby vertices for distant bays. Test both a walk and a
  // kneeling pose to keep hands and legs free to move independently.
  function coarseIndex(poses,vertices,triangles) {
    const cells=new Map(),index=[];
    const remap=new Uint16Array(vertices);
    for(let i=0;i<vertices;i++) {
      let key=0;
      for(const frame of [0,19]) for(let k=0;k<3;k++)
        key=key*32+Math.round(poses[(vertices*frame+i)*3+k]/155)+10;
      if(!cells.has(key)) cells.set(key,i);
      remap[i]=cells.get(key);
    }
    for(let i=0;i<triangles.length;i+=3) {
      const a=remap[triangles[i]],b=remap[triangles[i+1]],c=remap[triangles[i+2]];
      if(a!==b && a!==c && c!==b) index.push(a,b,c);
    }
    return index;
  }

  function pitCrew(scene,renderer,camera) {
    const material=new T.MeshLambertMaterial();
    function pool(shape,capacity,coloured=true) {
      const mesh=new T.InstancedMesh(shape,material,12*15*capacity);
      mesh.name="Pit crew";
      mesh.count=0;
      mesh.visible=false;
      mesh.frustumCulled=false;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      if(coloured) {
        mesh.setColorAt(0,new T.Color());
        mesh.instanceColor.setUsage(T.DynamicDrawUsage);
      }
      scene.add(mesh);
      return mesh;
    }
    const ball=pool(new T.SphereGeometry(1,10,7),3);
    const tube=pool(new T.CylinderGeometry(1,1,1,10),5);
    const wheel=pool(new T.CylinderGeometry(1,1,1,18).rotateZ(Math.PI/2),5);
    const shade=pool(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),2);
    shade.name="Pit contact shadows";
    shade.material=new T.MeshBasicMaterial({transparent:true,depthWrite:false,
      map:AP.geometry.tex(64,64,c=>{
        const falloff=c.createRadialGradient(32,32,1,32,32,32);
        falloff.addColorStop(0,"#080c15ad");
        falloff.addColorStop(0.52,"#080c155f");
        falloff.addColorStop(1,"#080c1500");
        c.fillStyle=falloff;
        c.fillRect(0,0,64,64);
      },false)});
    const pools=[ball,tube,wheel,shade];
    const frame=new T.Object3D(), part=new T.Object3D(), matrix=new T.Matrix4();
    const up=new T.Vector3(0,1,0), dir=new T.Vector3(), tint=new T.Color();
    const rubber=0x171820, alloy=0x959ca1;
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
    const {vertices,faces,frames,data}=AP.pitSuit;
    const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
    const triangles=new T.BufferAttribute(new Uint16Array(bytes.buffer,0,3*faces),1);
    const poses=new Int16Array(bytes.buffer,6*faces,frames*vertices*3);
    const uv=new T.BufferAttribute(new Uint16Array(bytes.buffer,bytes.length-4*vertices),2,true);
    const fabric=suitMaterial(motionMap(vertices,frames,poses,triangles),frames,renderer);
    const columns=new T.BufferAttribute(Float32Array.from({length:vertices},(_,i)=>(i+0.5)/vertices),1);
    const rest=new T.BufferAttribute(Float32Array.from(poses.subarray(0,vertices*3),v=>v*0.001),3);
    function batch(index) {
      const g=new T.BufferGeometry();
      g.setIndex(index);
      g.setAttribute("position",rest);
      g.setAttribute("uv",uv);
      g.setAttribute("column",columns);
      const m=pool(g,1,false);
      m.name="Pit suit";
      m.material=fabric;
      for(const [name,size] of [["action",4],["tile",2]]) {
        const values=new Float32Array(m.instanceMatrix.count*size);
        g.setAttribute(name,new T.InstancedBufferAttribute(values,size).setUsage(T.DynamicDrawUsage));
      }
      return m;
    }
    const near=batch(triangles),far=batch(coarseIndex(poses,vertices,triangles.array));
    // Compile the three distinct programs during loading, before the first stop.
    for(const m of [near,ball,shade]) renderer?.compile?.(m,camera,scene);
    pools.push(near,far);
    function upload(attr,count) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0,count*attr.itemSize);
      attr.needsUpdate=true;
    }
    let suit,slot;
    // 27..30 two-handed tyre grip, 31..43 walk with tyre, 44..46 gun clear.
    function dress(x,z,yaw,pose,travel,outbound,distance,carry=false,withdraw=0) {
      const walk=(carry?31:0)+12*(((outbound?1-travel:travel)*distance/1.53)%1);
      const moving=AP.smooth(Math.min(travel,1-travel)*8);
      const step=outbound ? Math.PI/2 : -Math.PI/2;
      const angle=yaw+Math.atan2(Math.sin(step-yaw),Math.cos(step-yaw))*moving;
      part.position.set(x,-0.035,z);
      part.rotation.set(0,angle,0);
      part.scale.setScalar(1);
      part.updateMatrix();
      const i=suit.count++,attr=suit.geometry.attributes;
      suit.setMatrixAt(i,matrix.multiplyMatrices(frame.matrix,part.matrix));
      attr.tile.setXY(i,slot%3,Math.floor(slot/3));
      if(moving===1) attr.action.setXYZW(i,walk,0,0,0);
      else attr.action.setXYZW(i,pose,walk,moving,withdraw);
      if(suit===near) shape(shade,0xffffff,x,-0.026,z,1.08,1,0.93);
      return angle;
    }
    function looseTyre(x,y,z,rear,compound) {
      const w=rear ? 0.406 : 0.332;
      if(suit===near) shape(shade,0xffffff,x,-0.025,z,0.87,1,0.83);
      const ring=(color,r,d)=>shape(wheel,color,x,y,z,w+d,r,r);
      ring(rubber,0.36,0);
      if(suit===far) return ring(0x50555e,0.22,0.012);
      ring(AP.tyres[compound].color,0.312,0.008);
      ring(rubber,0.29,0.012);
      ring(0x50555e,0.227,0.017);
      ring(0x191b21,0.199,0.023);
      ring(alloy,0.066,0.028);
      ring(0x0b0c0f,0.038,0.031);
    }
    function corner(p,side,z,index,pose) {
      const {t,away,inbound,outbound,lift,distance}=pose;
      const {removed,fitted,remove,fit,retract,clear,gun}=AP.tyreChange(t,index);
      const rear=z>0, dir=rear?1:-1, track=AP.axles[index%2][1];
      const approach=AP.smooth((4-distance)/4);
      const ready=AP.smooth((12-distance)/10);
      // Stand back from the diagonal entry, and make space ahead before release.
      const retreat=side<0 && !rear ? 0.51*AP.smooth(away/0.4) : 0;
      const lane=side<0 && rear ? 1.48*(1-approach) : 0;
      const travel=AP.smooth(inbound)*(1-AP.smooth(outbound));
      const crouch=ready*(1-AP.smooth(away/0.6));
      const x=AP.lerp(3.42,side*(1.79+0.46*retract+retreat+0.23*clear),travel);
      const gz=z-lane+dir*0.17*(1-travel);
      const arm=13+6*crouch+lift;
      const action=Math.max(retract,clear*crouch);
      dress(x,gz,-side*Math.PI/2,arm,travel,outbound,3.42-side*1.79,false,action);
      if(suit===near && travel>0.86) {
        const recoil=0.017*gun*Math.sin(t*89);
        const handle=x-side*(0.34+0.21*crouch-0.25*action+recoil);
        const height=AP.lerp(0.98,0.325+0.115*lift,crouch)+0.26*action;
        limb(alloy,0.041,handle, height,gz,handle-side*0.23,height,gz);
        limb(rubber,0.102,handle+side*0.09,height,gz,handle-side*0.115,height,gz);
        limb(p.team.accent,0.082,handle-side*0.113,height,gz,handle-side*0.142,height,gz);
        limb(rubber,0.045,handle,height,gz,handle+side*0.03,height-0.15,gz);
        shape(ball,clear>0.9?0x39e587:0xe9a530,handle+side*0.097,height,gz,0.02,0.035,0.035);
      }
      // A used wheel and its replacement are separate objects. The old
      // wheel slides off the hub before the fresh one crosses the axle.
      for(const fresh of [false,true]) {
        const sign=fresh?-dir:dir;
        const held=fresh ? !fitted : removed;
        const delay=fresh?0.12:0.03;
        const walk=AP.smooth((inbound-delay)/(1-delay))*(1-AP.smooth((outbound-delay)/(1-delay)));
        const work=fresh ? AP.smooth((t-0.81)/0.42)*(1-AP.smooth((t-2.03)/0.56))
          : ready*(1-AP.smooth((t-1.42)/0.57));
        const lean=work*walk;
        const step=fresh?1-fit:remove;
        const shift=AP.smooth((step-0.24)/0.76);
        const extra=0.29*(1-work);
        const r=track+0.43*AP.smooth(step/0.4)+extra;
        const dz=sign*(0.94*shift+0.12*(1-work));
        const px=AP.lerp(3.42,side*(r+0.39+retreat),walk);
        const pz=z+dz+sign*(0.56-0.49*shift)-lane;
        const yaw=Math.atan2(-side*0.39,-sign*(0.56-0.49*shift));
        const turn=dress(px,pz,yaw,27+3*lean,walk,outbound,3.42-side*1.65,held);
        if(!held) continue;
        const wx=AP.lerp(px+0.4*Math.sin(turn),side*r,lean);
        const wz=AP.lerp(pz+0.4*Math.cos(turn),z+dz,lean);
        const wy=AP.lerp(0.74,0.325+0.115*lift,lean);
        const compound=fresh ? (p.pendingTyre??p.compound) : (p.served?p.usedCompound??p.compound:p.compound);
        looseTyre(wx,wy,wz,rear,compound);
      }
    }
    function jack(p,pose,front) {
      const {t,inbound,outbound,lift,distance}=pose;
      const travel=AP.smooth(inbound)*(1-AP.smooth(outbound));
      const dir=front?-1:1;
      const approach=front ? AP.smooth((13-distance)/8) : AP.smooth((1-distance)/1)*AP.smooth(t/0.26);
      const engage=approach*(1-AP.smooth((t-2.61)/0.37));
      const x=AP.lerp(3.48,(front?1.44:1.26)*(1-engage),travel);
      const z=dir*(4.04-0.22*engage);
      dress(x,z,front?0:-Math.PI,22+2*lift,travel,outbound,3.48);
      const handY=0.95-0.58*lift, handZ=z-dir*0.4;
      const pad=handZ-dir*(0.53+engage*(front?0.33:0.47));
      limb(rubber,0.092,x-0.26,0.08,pad,x+0.26,0.08,pad);
      limb(p.team.accent,0.065,x,0.08,pad,x,0.08+0.115*lift,pad-dir*0.27);
      for(const side of [-1,1]) {
        const r=x+side*0.16;
        limb(alloy,0.029,r,0.08,pad,r,handY,handZ);
      }
      limb(rubber,0.043,x-0.29,handY,handZ,x+0.29,handY,handZ);
    }
    function marshal(p,pose) {
      const {inbound,outbound,go,away}=pose;
      const travel=AP.smooth(inbound)*(1-AP.smooth(outbound));
      const x=AP.lerp(3.32,1.9,travel), z=-4.92;
      const raise=go?AP.smooth(away/0.24):0;
      dress(x,z,0,25+raise,travel,outbound,1.42);
      const handY=1.12+raise*0.22, handZ=z+0.28;
      const angle=0.32+raise*1.04;
      const end=x-1.86*Math.cos(angle), top=handY+1.86*Math.sin(angle);
      limb(alloy,0.036,x+0.23,handY-0.075,handZ,end,top,handZ);
      shape(ball,0xf5f2e7,end,top,handZ,0.31,0.31,0.045);
      shape(ball,go?0x0ae67c:0xed2420,end,top,handZ,0.269,0.269,0.062);
      if(!go) limb(0xffffff,0.044,end-0.18,top,handZ+0.065,end+0.18,top,handZ+0.065);
    }
    const visible=new T.Frustum(),bay=new T.Sphere(new T.Vector3(),7);
    return run=>{
      for(const m of pools) m.count=0;
      let eye;
      if (run) for (const p of run.cars) {
        const pose=AP.servicePose(p,run.t);
        if(!pose) continue;
        const q=run.tr.pit.at(AP.pitRules.stop(p.id));
        if(!eye) {
          eye=camera?.position || run.sample;
          if(camera) {
            camera.updateMatrixWorld();
            visible.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
          }
        }
        frame.position.set(...AP.geometry.at(q,AP.pitRules.offset));
        const distanceSq=(frame.position.x-eye.x)**2+(frame.position.z-eye.z)**2;
        if(distanceSq>80**2) continue;
        bay.center.copy(frame.position).y+=1;
        if(camera && !visible.intersectsSphere(bay)) continue;
        suit=distanceSq<34**2 ? near : far;
        slot=AP.teams.indexOf(p.team);
        frame.rotation.set(Math.atan(q.grade),Math.atan2(-q.dx,-q.dz),0,"YXZ");
        frame.updateMatrix();
        for(let i=0;i<4;i++) corner(p,i<2?-1:1,-AP.axles[i%2][0],i,pose);
        jack(p,pose,true);
        jack(p,pose,false);
        marshal(p,pose);
      }
      for(const m of pools) {
        m.visible=m.count>0;
        if(!m.visible) continue;
        upload(m.instanceMatrix,m.count);
        if(m.instanceColor) upload(m.instanceColor,m.count);
        else {
          upload(m.geometry.attributes.action,m.count);
          upload(m.geometry.attributes.tile,m.count);
        }
      }
    };
  }
  AP.pitCrew=pitCrew;
})(THREE);
