// The old town from the Lungotronto to Piazza Cecco d'Ascoli.
// Coordinates are east / south in the bundled OSM survey.
(function () {
  "use strict";
  const { at, adj } = AP.geometry;
  const pi = Math.PI;
  const buildings = [52,215,218,227,269,273,287,290,312,321,338,352,370,530,573,833,875,919];
  const shops = [
    [4552133933,"MARKET",-448.1,-322.9,-447.84,-317.44,-0.08,4.5],
    [13272828383,"OFFICINA",-585.8,-393.3,-586.18,-393.32,4.54,4.8],
    [6621456063,"GASTRONOMIA",-596.8,-384.1,-598.12,-389.26,4.29,4.1],
    [637948353,"OSTERIA",-611.5,-368.4,-612.91,-369.05,2.79,4.45],
    [6713342463,"RISTORANTE",-613.7,-328.1,-616.01,-328.62,3.47,4.3],
    [6698245217,"CARTOLERIA",-675.7,-264.3,-683.53,-262.99,3.04,4.5],
    [5013014325,"ENOTECA",-681.7,-233.6,-680.85,-233.81,3.09,3.8],
    [1865888790,"RISTORANTE",-693.1,-230.7,-692.58,-231.28,6.24,4.8],
    [672567313,"BAR",-657.1,-135.7,-663.48,-138.12,3.08,4.1],
    [11964712959,"PARRUCCHIERE",-804,-119,-803.37,-120.03,1.5,4.8],
    [672562999,"BAR",-1122.5,-126.8,-1123.25,-123.15,1.87,4.3],
    [12769279917,"RISTORANTE",-1124.1,-100,-1122.93,-97.14,3.29,3.8],
    [1611180910,"MACELLERIA",-1123.5,-90.2,-1124.05,-89.42,3.26,4.4],
  ];

  // Packed geometry includes the same facades, projections and roof caps.
  // Limit removal to the church plots, without deleting the neighbouring blocks.
  const masks = new WeakMap();
  function replaced(osm,x,z) {
    if (!osm || x > -90 || x < -1198 || z > 120 || z < -433) return false;
    if (!masks.has(osm)) masks.set(osm, [...buildings,...AP.arringo.buildings].map(id => {
      const poly=osm.buildings[id][2], xs=poly.map(p=>p[0]), zs=poly.map(p=>p[1]);
      // The old Intervineas eaves project over a metre beyond the wall.
      const margin = id===218 ? 1.55 : 0.95;
      return [poly,Math.min(...xs)-margin,Math.max(...xs)+margin,Math.min(...zs)-margin,Math.max(...zs)+margin,margin];
    }));
    return masks.get(osm).some(([poly,l,r,t,b,margin]) => {
      if(x<l || x>r || z<t || z>b) return false;
      if(AP.trees.inside(poly,x,z)) return true;
      return poly.some(([a,b],i) => {
        const [u,v]=poly[(i+1)%poly.length], dx=u-a, dz=v-b;
        const f=AP.clamp(((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1),0,1);
        return (a+f*dx-x)**2+(b+f*dz-z)**2 < margin**2;
      });
    });
  }

  // One strip for the entire school. The recesses and projecting stone
  // surrounds are geometry, the roller shutters and glazing share a quad.
  function materials(mk) {
    mk("umbertoWindows",AP.geometry.tex(512,256,c=>{
      for(let i=0;i<4;i++) {
        const x=i*128;
        c.fillStyle="#372e29";
        c.fillRect(x,0,128,256);
        const glass=c.createLinearGradient(0,0,0,256);
        glass.addColorStop(0,"#202424");
        glass.addColorStop(0.55,["#3b3d3a","#586260","#968873","#454b4d"][i]);
        glass.addColorStop(1,"#303333");
        c.fillStyle=glass;
        for(const dx of [8,68]) {
          c.fillRect(x+dx,8,52,55);
          c.fillRect(x+dx,71,52,177);
          c.fillStyle="#dfd5ba43";
          c.fillRect(x+dx,71,3,177);
          c.fillRect(x+dx,71,52,2);
          c.fillStyle=glass;
        }
        const drop=[253,16,32,89][i];
        c.fillStyle="#483732";
        c.fillRect(x+3,0,122,drop);
        c.fillStyle="#261e1d";
        for(let y=3;y<drop;y+=5) c.fillRect(x+3,y,122,1);
        c.fillStyle="#18161485";
        c.fillRect(x,0,128,drop>100?22:drop+5);
        c.fillRect(x,0,12,256);
      }
    },false));
  }

  function umberto(B,osm,{point,turn,block,facade,hip,portal}) {
    const level=156.35, brick=0xc27358, stone=0xfff6e5, shade=0xbcb09a;
    const west=[-689.6,-289.3], corner=[-645.9,-289.4], north=[-627.3,-334.3];
    const bearing=([x,z],[u,v])=>Math.atan2(v-z,u-x);
    const width=6.21, depth=4.52;
    const mitre=Math.tan((bearing(west,corner)-bearing(corner,north))/2);

    function windowBay(p,x,y,w,h,variant,frame,depth) {
      const q=adj(p,x,y,0.055), r=w/2;
      const a=(x,y)=>at(q,x,y), b=(x,y)=>at(q,x,y,depth);
      const u=(variant+0.02)/4,v=(variant+0.98)/4;
      B.push("umbertoWindows",[a(-r,0),a(r,0),a(r,h),a(-r,h)],0xffffff,1,
        [u,0,v,0,v,1,u,1],[0,1,2,0,2,3]);
      for(const s of [-1,1]) {
        const inner=s*r, outer=s*(r+frame);
        B.quad("plain",a(inner,0),a(inner,h),b(inner,h),b(inner,0),s>0?0x998870:0x736350);
        B.quad("travertine",b(inner,0),b(inner,h),b(outer,h),b(outer,0),stone,0.95,h/6,frame/6);
        B.quad("plain",b(outer,0),b(outer,h),a(outer,h),a(outer,0),shade);
      }
      B.quad("plain",a(-r,h),a(r,h),b(r,h),b(-r,h),0x554b41);
      B.quad("plain",a(-r,0),a(r,0),b(r,0),b(-r,0),0xe2d6c1);
    }

    // Both wings meet on the same datum despite the climb on Via Marucci.
    // The string courses turn at a shared mitre instead of overlapping.
    function wing(start,end,depth,count,south) {
      const [x,z]=start,[u,v]=end, length=Math.hypot(u-x,v-z);
      const p=point((x+u)/2,level,(z+v)/2,bearing(start,end)+pi/2);
      const body=adj(p,0,0,-depth/2);
      block(body,0,-7,0,length,19.92,depth,stone,"travertine");
      hip(body,length,depth,12.92);
      facade(turn(adj(p,0,1,-depth-0.06),pi),length,3,Math.floor(length/3.3),4.09,0x444642);
      const half=length/2;
      const joint=south?-1:1, span=length-(south?width:0);
      const edge=(s,h,d)=>{
        const extent=s===joint ? half+d*mitre : span-half;
        return at(p,s*extent,h,d);
      };
      const course=(base,top,offset,tint=stone,mat="travertine",repeat=6)=>{
        const a=edge(-1,base,offset), b=edge(1,base,offset);
        const c=edge(1,top,offset), d=edge(-1,top,offset);
        B.quad(mat,a,b,c,d,tint,south?0.94:0.82,span/repeat,(top-base)/repeat);
        B.quad("plain",a,b,edge(1,base,0),edge(-1,base,0),0x857663);
        B.quad("plain",d,c,edge(1,top,0),edge(-1,top,0),tint);
        const s=-joint;
        B.quad("plain",edge(s,base,0),edge(s,top,0),edge(s,top,offset),edge(s,base,offset),shade);
      };
      course(-5,0.62,0.13,0xcdbfae);
      course(4.09,12.66,0.04,brick,"brick",1.82);
      for(const y of [4.08,8.48]) {
        course(y-0.16,y,0.17,0xe5d6be);
        course(y,y+0.4,0.26);
        course(y+0.4,y+0.52,0.39);
      }
      course(11.76,12.13,0.21);
      course(12.13,13.66,0.24);
      course(13.66,13.83,0.34,0xe7d5b9);
      course(13.83,13.92,0.37,0x796c5e,"plain");

      const pitch=span/count;
      for(let j=0;j<count;j++) {
        const x=south ? -half+(j+0.5)*pitch : half-(j+0.5)*pitch;
        windowBay(p,x,1.04,1.47,2.52,0,0.13,0.135);
        block(p,x,0.91,0.11,1.9,0.13,0.41,stone,"travertine");
        block(p,x,3.56,0.09,1.73,0.14,0.24,stone,"travertine");
        const variant=j%7===1 ? 3 : j%3===0 ? 2 : 1;
        windowBay(p,x,5.04,1.39,2.64,variant,0.19,0.2);
        block(p,x,4.87,0.19,2.09,0.17,0.48,stone,"travertine");
        block(p,x,7.68,0.15,1.82,0.24,0.33,stone,"travertine");
        block(p,x,7.92,0.22,2.14,0.15,0.49,stone,"travertine");
        windowBay(p,x,9,1.34,2.76,j%5===3?3:1,0.32,0.155);
      }
    }
    wing(west,corner,11,13,true);
    wing(corner,north,14,17,false);

    // Tower 290 rises from the west end of the school. Its shaft carries
    // three rectangular lights, with the arches confined to the lantern.
    const t=point(-686.44,level,-291.46,pi/2+0.02);
    const height=osm.buildings[290][0], ledge=height-4.64;
    // Give the shaft consistent brick courses even on the narrow faces.
    block(t,0,-3,0,width,3.62,depth,shade,"travertine");
    portal(adj(t,0,0.31,depth/2+0.15),2.52,4.14,false);
    for(let i=0;i<4;i++) {
      const side=turn(t,i*pi/2), w=i%2?depth:width;
      const wall=adj(side,0,0,(i%2?width:depth)/2);
      const bottom=0.62;
      B.quad("brick",at(wall,-w/2,bottom),at(wall,w/2,bottom),at(wall,w/2,ledge),at(wall,-w/2,ledge),
        brick,i===0?0.97:i===1?0.77:0.86,w/1.82,(ledge-bottom)/1.82);
      if(i===0 || i===3) for(const y of [14.96,18.64,22.32]) {
        const r=i?0.39:0.48;
        windowBay(wall,0,y,2*r,1.89,3,0.065,0.055);
        for(const dy of [-0.11,1.89]) block(wall,0,y+dy,0.09,2*r+0.35,0.11,0.25,stone);
      }
    }
    block(t,0,ledge,0,width+0.26,0.23,depth+0.26,stone,"travertine");
    block(t,0,ledge+0.23,0,width+0.5,0.16,depth+0.5,stone);
    const lantern=adj(t,0,ledge+0.39), high=height-ledge-0.72;
    for(let i=0;i<4;i++) {
      const broad=i%2===0, r=broad?1.06:0.55, w=broad?5.16:2.86;
      const face=adj(turn(lantern,i*pi/2),0,0,broad?1.66:2.35);
      const jamb=w/2-r;
      for(const s of [-1,1]) block(face,s*(r+jamb/2),0,0,jamb,high,0.46,stone,"travertine");
      AP.landmarks.arch(B,face,0,high-r-0.65,r,high,0.46,0.15,"travertine");
    }
    // The inset stays in shade even looking up from the car.
    block(lantern,0,0,0,4.26,high,2.78,0x231e1a,"plain");
    B.quad("plain",at(lantern,-2.58,high,-1.89),at(lantern,2.58,high,-1.89),
      at(lantern,2.58,high,1.89),at(lantern,-2.58,high,1.89),0x6a5849);
    block(t,0,height-0.33,0,5.54,0.29,4.13,stone);
    block(t,0,height-0.04,0,5.68,0.12,4.25,0x786456,"plain");
    for(const s of [-1,1]) for(const f of [-1,1])
      block(t,s*2.39,height+0.08,f*1.72,0.23,0.29,0.23,stone);
    block(t,1.87,height+0.08,-1.02,0.058,3.68,0.058,0x423e37,"plain");
  }

  function merli(B,{point,block,panel,turn,hip,windowArch,facade}) {
    // The survey groups the palace and its neighbours into one block (199).
    // Keep that roof and the northern houses, dressing only the corner.
    const ivory=0xfff9ea, stone=0xefe1cd, shutters=0x583f37;
    const square=point(-673.52,157.98,-173.42,pi/2+0.006);
    block(square,0,-3,-9.41,15.85,17.1,18.82,stone,"travertine");
    hip(adj(square,0,0,-9.41),15.43,18.4,14.1);
    // Piazza Sant'Agostino. Paired lights under a common archivolt.
    for(const y of [0.61,4.36,8.52,12.31,13.85])
      block(square,0,y,0,16.01,0.17,0.32,ivory);
    for(let i=-2;i<=2;i++) {
      const x=2.86*i;
      for(const h of [1.01,4.93,9.08]) {
        const pair=i!==-2 && i!==2 && h<9;
        const w=adj(square,x,h,0.045);
        windowArch(w,pair?0.98:0.54,1.52,pair?ivory:shutters);
        if(pair) for(const s of [-1,1]) {
          const q=adj(w,s*0.49,0,0.064);
          windowArch(q,0.402,1.44,shutters);
          if(s>0) block(q,-0.49,0,0.09,0.115,1.5,0.15,ivory,"travertine");
        }
      }
    }
    // Apron beneath the gate, falling away to meet the piazza.
    block(square,0,-2,3.54,16.3,1.98,7.12,stone,"travertine");
    B.quad("lastricato",at(square,-8.15,-0.01),at(square,8.15,-0.01),
      at(square,8.15,-0.01,7.1),at(square,-8.15,-0.01,7.1),ivory,1,4,2);
    B.quad("lastricato",at(square,-8.15,-0.01,7.1),at(square,8.15,-0.01,7.1),
      at(square,8.15,-1.7,14),at(square,-8.15,-1.7,14),ivory,1,4,2);
    // Low courtyard enclosure and gate below the paired windows.
    for(const s of [-1,1]) {
      block(square,s*4.54,-2,2.38,6.42,3.63,0.46,ivory,"travertine");
      block(square,s*4.54,1.63,2.38,6.54,0.14,0.56,stone);
      block(square,s*7.54,-2,1.12,0.43,3.77,2.25,stone);
      block(square,s*1.41,-2,2.38,0.44,4.31,0.54,stone);
    }
    block(square,0,-0.36,2.38,2.42,1.47,0.1,0x37423e,"plain");
    for(let i=-6;i<=6;i++) block(square,i*0.18,1.11,2.38,0.045,1.15,0.05,0x263932,"plain");
    block(square,0,2.1,2.38,2.5,0.06,0.08,0x263932,"plain");
    for(let j=-5;j<=5;j++) {
      const x=j*1.41;
      block(square,x,14.1,-0.23,0.79,0.99,0.59,ivory,"travertine");
      block(square,x,15.09,-0.23,0.86,0.1,0.66,stone);
      for(const dx of [-0.35,0.35]) block(square,x+dx,13.34,0.085,0.28,0.51,0.31,ivory);
    }

    // Via delle Torri. Recessed main door flanked by pilasters and lintels.
    const street=point(-680.93,157.64,-202.55,pi+0.033);
    block(street,0,-3,-3.69,21.5,16.18,7.38,0xeddfcf,"travertine");
    hip(adj(street,0,0,-3.69),21.5,7.38,13.18);
    for(const h of [0.49,4.69,9.05,12.89])
      block(street,0,h,0,21.62,0.23,0.44,ivory);
    facade(adj(street,0,5.57,0.04),20.65,2,7,4.23,0x353639);
    for(let i=-3;i<=3;i++) {
      const x=2.95*i;
      if(i) windowArch(adj(street,x,0.57,0.05),0.72,1.91,shutters);
      block(street,x,7.94,0.12,2.4,0.19,0.43,ivory);
      for(const s of [-1,1]) block(street,x+s*0.89,7.63,0.12,0.21,0.31,0.29,stone);
    }
    windowArch(adj(street,0,0,0.14),1.27,2.91,0x402c23);
    for(const s of [-1,1]) block(street,s*1.56,0,0.17,0.34,4.65,0.34,ivory);

    // Flat-topped 25 m towers with sparse slit windows and putlog holes.
    for(const [x,z] of [[-678.91,-176.73],[-678.54,-189.14]]) {
      const tower=point(x,157.91,z,pi+0.032);
      block(tower,0,-3,0,5.52,27.83,5.52,ivory,"travertine");
      block(tower,0,24.83,0,5.68,0.17,5.68,0xd3c4ae);
      for(let j=0;j<4;j++) {
        const side=adj(turn(tower,j*pi/2),0,0,2.77);
        for(let i=j===0?0:5;i<8;i++) {
          const y=2.1+i*2.83;
          for(const d of [-1.6,1.6]) panel(side,d,y,0,0.15,0.17,0x594e43);
          if(i%3===1) {
            panel(side,0,y-1.11,0,0.6,1.6,0x383430);
            block(side,0,y+0.49,0.06,0.94,0.17,0.28,stone);
            block(side,0,y-1.26,0.06,0.87,0.15,0.26,ivory);
          }
        }
      }
    }
    const house=point(-681.46,157.91,-182.67,pi+0.032);
    block(house,0,-2,-0.25,7.56,14.23,0.58,0xd0bda6,"travertine");
    for(const x of [-1.75,1.75]) {
      windowArch(adj(house,x,0,0.1),1.05,2.15,shutters);
      for(const h of [5,9]) windowArch(adj(house,x,h,0.1),0.58,1.38);
    }
    block(house,0,12.23,0,7.58,0.2,0.63,ivory);
  }

  function sanFrancesco(B,{point,block,turn,gable,ring,windowArch,cross,oculus,pediment}) {
    // Outline 52. Reserve detail for the silhouette visible above Piazza
    // del Popolo: seven apses, ribbed copper dome, lantern and twin spires.
    const p=point(-503.85,160.16,-151.21), stone=0xfff6e8;
    block(p,0,-4,0,25.9,23.1,42.1,stone,"travertine");
    gable(p,25.9,42.1,19.1,4.36);
    const front=turn(adj(p,0,0,-21.12),pi);
    oculus(adj(front,0,13.1),1.77);
    for(const x of [-7,0,7]) windowArch(adj(front,x),x?1.31:1.9,x?3.5:5);
    const square=turn(adj(p,12.99),pi/2);
    for(let i=-3;i<=3;i++) {
      if(i!==1) windowArch(adj(square,i*5.58,5.65),0.92,7.9);
      block(square,i*5.58-2.79,-1,0,0.47,19.27,0.55,stone);
    }
    block(square,0,17.89,0,42.24,0.38,0.78,stone);
    windowArch(adj(square,5.58,0,0.22),2.16,4.7);
    pediment(adj(square,5.58,12.87,0.44),6.8,2.11);
    block(square,5.58,7.28,0.17,6.51,5.37,0.52,stone);
    windowArch(adj(square,5.58,8,0.5),1.34,2.35);
    const dome=adj(p,0,0,24.45);
    block(dome,0,-4,0,24.8,23,17,stone,"travertine");
    for(const [x,z,r] of [[-475.8,-140,7],[-468.6,-143,4.62],[-468.8,-151,6.95],
      [-467.7,-160,4.4],[-469,-163,3.98],[-475,-164.4,4],[-480,-164.1,4.22]]) {
      const a=point(x,p.y,z);
      ring(a,-4,r,22.53,r,stone,"travertine",8);
      ring(a,18.53,r+0.16,0.47,r+0.16,stone,"stone",8);
      ring(a,19,r,1.8,0,0xe6b7a2,"coppi",8);
      for(let j=0;j<8;j++) {
        const face=turn(a,j*pi/4);
        block(face,0,-2,r-0.09,0.4,20.5,0.45,stone);
        const bay=turn(face,pi/8);
        if(bay.dx*(x-dome.x)+bay.dz*(z-dome.z)>0)
          windowArch(adj(bay,0,10.18,r*0.924+0.04),0.56,3.55);
      }
    }
    ring(dome,18.98,9.61,3.62,9.61,stone,"travertine",8);
    ring(dome,22.6,9.86,0.32,9.86,stone,"stone",8);
    const copper=0x618e88;
    const edge=(q,a,dx)=>at(q,dx,22.92+7*Math.sin(a),8.52*Math.cos(a)+0.05);
    for(let i=0;i<6;i++) {
      const t=i*pi/14,u=t+pi/14;
      ring(dome,22.92+7*Math.sin(t),8.52*Math.cos(t),7*(Math.sin(u)-Math.sin(t)),8.52*Math.cos(u),copper,"plain",24);
      for(let j=0;j<12;j++) {
        const q=turn(dome,j*pi/6);
        B.quad("plain",edge(q,t,-0.072),edge(q,t,0.072),edge(q,u,0.072),edge(q,u,-0.072),0x466966);
      }
    }
    ring(dome,29.74,1.96,2.15,1.56,stone,"stone",8);
    ring(dome,31.89,1.79,1.62,0.19,copper,"plain",8);
    cross(adj(dome,0,33.51));
    for(const s of [-1,1]) {
      const t=point(-469.58,p.y,-151.05+s*13.39);
      ring(t,-4,3.04,39.22,3.04,stone,"travertine",6);
      for(const h of [16,21.9,27.8,34.87]) ring(t,h,3.22,0.28,3.22,stone,"stone",6);
      for(let j=0;j<6;j++) {
        const face=turn(t,pi/6+j*pi/3);
        block(face,0,-2,2.96,0.24,37.18,0.29,stone);
        windowArch(adj(turn(face,pi/6),0,29.12,2.68),0.77,3.42,0x292d2d);
      }
      ring(t,35.22,2.68,5.56,0.12,0xbf8467,"coppi",6);
      cross(adj(t,0,40.78));
    }
  }

  function build(B,land,osm,tr,kit) {
    const {point,turn,block,panel,triangle,hip,gable,ring,windowArch,cross,facade,sign}=kit;
    const stone=0xffefda, trim=0xfff8ec, grey=0xb59f8b, glass=0x343737, oak=0x603829;
    function oculus(p,r,spokes=8) {
      const n=spokes*2;
      const v=(i,d,z)=>at(p,r*d*Math.cos(2*pi*i/n),r*d*Math.sin(2*pi*i/n),z);
      for(let i=0;i<n;i++) {
        triangle(v(i,1,0),v(i+1,1,0),at(p),glass,"plain");
        B.quad("stone",v(i,1,0.07),v(i+1,1,0.07),v(i+1,1.23,0.07),v(i,1.23,0.07),trim,i%2?1:0.87);
        if(i%2===0) B.quad("plain",v(i-0.09,1,0.1),v(i+0.09,1,0.1),v(i+0.35,0.11,0.1),v(i-0.35,0.11,0.1),grey);
      }
    }
    function pediment(p,w,h) {
      triangle(at(p,-w/2),at(p,w/2),at(p,0,h),trim);
      triangle(at(p,-w*0.39,0.16,0.02),at(p,w*0.39,0.16,0.02),at(p,0,h*0.8,0.02),grey);
      block(p,0,-0.23,0,w+0.32,0.23,0.46,trim);
    }
    function portal(p,w,h,arch=true) {
      if(arch) windowArch(p,w/2,h,oak);
      else panel(p,0,0,0,w,h,oak);
      for(const s of [-1,1]) {
        block(p,s*(w/2+0.29),0,0,0.4,h+0.08,0.38,trim);
        block(p,s*(w/2+0.29),h,0,0.64,0.22,0.49,trim);
        for(let i=0;i<3;i++) {
          const y=i*h/3+0.12;
          panel(p,s*w/4,y,0.04,w*0.415,h/3-0.24,0x462e23);
          panel(p,s*w/4,y+0.1,0.06,w*0.34,h/3-0.44,oak);
        }
      }
      if(!arch) pediment(adj(p,0,h+0.29,0.2),w+1.4,w*0.38);
    }
    function belfry(p,w,h) {
      block(p,0,-9,0,w,h+9,w,stone);
      block(p,0,h-4,0,w+0.31,0.3,w+0.31,trim);
      for(let i=0;i<4;i++) {
        const q=adj(turn(p,i*pi/2),0,0,w/2-0.37);
        for(const s of [-1,1]) block(q,s*w*0.39,h,0,w*0.22,4.7,0.74);
        AP.landmarks.arch(B,q,0,h+3,w*0.28,h+4.7,0.74,0.19);
        for(let j=6;j<h-4;j+=5) panel(q,0,j,0.4,0.27,1.22,glass);
      }
      block(p,0,h+4.7,0,w+0.57,0.29,w+0.57);
      hip(p,w+0.63,w+0.63,h+5);
    }
    function cloister(p,count,spacing) {
      for(let j=0;j<count;j++) {
        const x=(j-(count-1)/2)*spacing;
        AP.landmarks.arch(B,p,x,2.65,spacing/2-0.23,5.08,0.79,0.15);
        for(const s of [-1,1]) {
          block(p,x+s*(spacing/2-0.115),-4,0,0.23,9.08,0.79,stone);
          block(p,x+s*(spacing/2-0.115),2.49,0,0.44,0.19,1,trim);
        }
      }
      block(p,0,5.08,0,count*spacing+0.24,0.32,1.2,trim);
    }

    // Via Tamburini. The OSM rings for the former churches and today's
    // auditorium overlap. Give them one volume and a six-column portico.
    const hall=point(-517.8,138.6+land.lifts.get(269),-365.37,pi+0.18);
    block(hall,0,-10,0,22,23.5,23,0xf2d5b9,"brick");
    gable(hall,22,23,13.5,2.7);
    const porch=adj(hall,0,0,13.64);
    block(porch,0,-6,0,20.72,6.4,5.5);
    for(let i=-2.5;i<3;i++) {
      const p=adj(porch,i*3.65,0,1.6);
      ring(p,0.34,0.86,0.59,0.86,trim);
      ring(p,0.93,0.6,8.48,0.49,stone);
      ring(p,9.41,0.54,0.46,0.9,trim);
      block(p,0,9.87,0,1.91,0.35,1.91);
    }
    block(porch,0,10.22,0,21.5,1.64,5.3);
    pediment(adj(porch,0,11.86,2.67),21.7,3.6);
    portal(adj(hall,0,0.4,11.53),3.7,5.7,false);

    const riverside = turn(adj(hall,11.06),pi/2);
    for(let i=-2;i<=2;i++) {
      const q=adj(riverside,i*4.44);
      block(q,0,-6,0,0.54,19.5,0.43,stone);
      if (i<2) windowArch(adj(q,2.22,5.64,0.11),0.69,4.18);
    }
    block(riverside,0,1.4,0,23,0.52,0.38,stone);
    block(riverside,0,12.96,0,23.44,0.54,0.62,trim);

    // Piazza Ventidio Basso. The survey already includes the textured
    // Romanesque facade of SS. Vincenzo e Anastasio and its bell tower.
    const onofrio=point(-565.2,143.5+land.lifts.get(352),-416.7,pi/2+0.28);
    block(onofrio,0,-12,0,10.5,25.9,23,stone);
    gable(onofrio,10.5,23,13.9,1.72);
    const small=adj(onofrio,0,0,11.55);
    portal(small,2.36,4.3,false);
    panel(small,0,10,0.05,1.54,2.2,glass);
    cross(adj(small,0,15.55));
    // San Pietro Martire: three polygonal apses facing the square,
    // buttresses, closed Gothic lights and the high travertine plinth.
    const church=point(-663.8,153,-375.9,0.378);
    block(church,0,-12,0,25.9,27.5,55,stone);
    block(church,0,15.5,0,14.4,3.45,55);
    gable(church,14.4,55,18.95,2.1);
    for(const s of [-1,1]) {
      const side=turn(adj(church,s*13),s*pi/2);
      B.quad("coppi",at(church,s*13,15.5,-27.5),at(church,s*13,15.5,27.5),
        at(church,s*7,17,27.5),at(church,s*7,17,-27.5),0xd6c6c1,s===1?0.98:0.78,14,1.6);
      if(s>0) block(side,0,2.2,0,55,0.31,0.47,trim);
      else {
        const centre=2.5*6.37;
        for(const [a,b] of [[-27.5,centre-2.08],[centre+2.08,27.5]])
          block(side,(a+b)/2,2.2,0,b-a,0.31,0.47,trim);
      }
      for(let i=-4;i<=4;i++) {
        block(side,i*6.37,-4,0,0.46,19.55,0.37,stone);
        if(s<0 && i===2) {
          const transom=adj(side,2.5*6.37,9.42,0.03);
          panel(transom,0,0,0,1.96,1.53,glass);
          for(let j=-3;j<=3;j++) panel(transom,j*0.255,0,0.018,0.043,1.53,0x3e4543);
          block(transom,0,-0.14,0,2.22,0.14,0.35,trim);
          continue;
        }
        if(i!==4) windowArch(adj(side,i*6.37+3.18,7.6,0.07),0.81,4.72,0xa39584);
      }
    }
    for(const s of [-1,0,1]) {
      const r=s?3.74:6.14, h=s?13.85:18.9;
      const apse=adj(church,s*9.18,0,27.3);
      ring(apse,-13,r,h+13,r,stone,"stone",8);
      ring(apse,2.3,r+0.23,0.29,r+0.23,trim,"stone",8);
      ring(apse,h-0.35,r+0.19,0.35,r+0.19,grey,"stone",8);
      ring(apse,h,r+0.2,2.4,0,0xe2c4ae,"coppi",8);
      for(let i=-2;i<2;i++) {
        const w=adj(turn(apse,(i+0.5)*pi/4),0,5,r*0.924+0.06);
        for(const x of [-0.52,0.52]) windowArch(adj(w,x),0.35,h-8,glass);
      }
    }
    function steps(face,n,width) {
      const base=-n*0.17;
      block(face,0,base-3,0.24,width,3-base,0.96,trim);
      for(let i=1;i<n;i++) {
        const rise=-i*0.17, depth=0.56+0.32*i;
        block(face,0,base-3,depth,width+i*0.09,3-base+rise-0.15,0.32,grey);
        block(face,0,rise-0.15,depth,width+i*0.09+0.06,0.15,0.36,trim);
      }
    }
    // Via delle Donne. Set the sill from the sloping street, independently
    // of the apse floor. The two plinths flank a short, straight stair.
    const martire=turn(adj(church,-13,0,2.5*6.37),-pi/2);
    const ground=(x,f)=>{
      const p=adj(martire,x,0,f);
      return land.high(p.x,p.z);
    };
    martire.y=ground(-1.6,2.1)+0.06;
    const marble=(x,y,f,w,h,d,col=trim)=>block(martire,x,y,f,w,h,d,col,"travertine");
    const paving=(x,f)=>{
      const h=ground(x,f), level=martire.y-0.032*(f-2.1);
      const blend=AP.smooth(Math.min(6-Math.abs(x),5-f)/2.8);
      return at(martire,x,Math.max(h+0.026,AP.lerp(h+0.026,level,blend))-martire.y,f);
    };
    for(let i=-6;i<6;i++) for(let j=0;j<5;j++) {
      const a=paving(i,j), b=paving(i+1,j), c=paving(i+1,j+1), d=paving(i,j+1);
      B.quad("lastricato",a,b,c,d,0xf2e5d0,0.94,0.15,0.15,i*0.15);
      if(i===-6 || i===5 || j===4) {
        const close=(u,v)=>B.quad("stone",u,v,[v[0],v[1]-0.6,v[2]],[u[0],u[1]-0.6,u[2]],grey);
        if(i===-6) close(a,d);
        if(i===5) close(b,c);
        if(j===4) close(c,d);
      }
    }
    const sill=0.93, oakFrame=0x5c331c;
    for(let j=0;j<6;j++) {
      const y=sill*(6-j)/6, f=0.525+0.29*j;
      marble(0,-0.75,f,2.86,y+0.7,0.29,0xd3cabc);
      marble(0,y-0.05,f+0.014,2.86,0.05,0.318);
    }
    marble(0,-0.5,0.14,2.86,1.43,0.48);
    panel(martire,0,sill,0.04,2.76,4.99,0x2d1d14);
    for(const side of [-1,1]) {
      const x=side*0.674;
      block(martire,x,sill,0.062,1.323,4.93,0.08,oakFrame,"plain");
      for(const y of [sill+0.09,sill+2.55]) {
        panel(martire,x,y,0.11,1.13,2.29,0x9b5b2b);
        panel(martire,x,y+0.048,0.118,1.04,2.19,oakFrame);
        panel(martire,x,y+0.104,0.125,0.94,2.08,0x865028);
        const oval=(i,r)=>at(martire,x+0.392*r*Math.cos(i*pi/12),
          y+1.14+0.867*r*Math.sin(i*pi/12),0.14);
        for(let i=0;i<24;i++) {
          B.quad("plain",oval(i,1),oval(i+1,1),oval(i+1,0.87),oval(i,0.87),0x4c2816);
          B.quad("plain",oval(i,0.87),oval(i+1,0.87),oval(i+1,0.8),oval(i,0.8),0xb4773f);
        }
      }
      marble(side*1.52,sill,0.093,0.31,5.22,0.35);
      marble(side*1.68,sill,0.12,0.07,5.33,0.39);
      marble(side*2.08,1.96,0.09,0.56,4.81,0.37,stone);
      // Layered bases, recessed panels and fluted shafts.
      const centre=side*2.1;
      marble(centre,-1,0.99,1.34,1.94,2.23,0xd4c9b9);
      marble(centre,0.94,0.99,1.39,0.16,2.29);
      marble(centre,1.1,0.85,1.18,0.15,1.91,0xdbcdbb);
      marble(centre,1.25,0.73,0.97,0.87,1.64);
      panel(martire,centre,1.31,1.56,0.75,0.74,0xbfb5a7);
      panel(martire,centre,1.36,1.57,0.64,0.64,stone);
      marble(centre,2.12,0.79,1.15,0.105,1.8,grey);
      marble(centre,2.225,0.79,1.26,0.14,1.96);
      const col=adj(martire,centre,0,1.14);
      for(const [y,r,h,top] of [[2.365,0.46,0.1,0.46],[2.465,0.42,0.12,0.34],
        [6.36,0.31,0.1,0.38],[6.46,0.38,0.07,0.34],[6.53,0.34,0.16,0.46],[6.69,0.46,0.07,0.46]])
        ring(col,y,r,h,top,trim,"travertine",24);
      const flute=(i,y,r)=>{
        const angle=i*pi/20, radius=r-(i%2)*0.024;
        return at(col,radius*Math.cos(angle),y,radius*Math.sin(angle));
      };
      for(let j=0;j<40;j++) B.quad("travertine",flute(j,2.58,0.34),flute(j+1,2.58,0.34),
        flute(j+1,6.36,0.308),flute(j,6.36,0.308),trim,(j%2?0.79:0.94)+0.06*Math.cos(j*pi/20),0.01,0.63);
      marble(centre,6.76,1.14,0.96,0.11,0.94);
    }
    marble(0,5.88,0.09,3.38,0.28,0.36);
    marble(0,6.16,0.12,3.58,0.12,0.44);
    // Coffered soffit, triglyphs and the recessed terracotta tympanum.
    marble(0,6.87,0.79,5.24,0.18,1.92);
    for(let j=-4;j<=4;j++) {
      const x=j*0.45;
      for(const f of [0.55,1.06,1.57]) {
        B.quad("plain",at(martire,x-0.193,6.864,f-0.186),at(martire,x+0.193,6.864,f-0.186),
          at(martire,x+0.193,6.864,f+0.186),at(martire,x-0.193,6.864,f+0.186),0x9b8c76);
        marble(x,6.833,f,0.31,0.036,0.31,stone);
      }
    }
    marble(0,7.05,0.78,5.12,0.42,1.79,stone);
    for(let i=-5;i<=5;i++) for(let j=-1;j<=1;j++)
      marble(i*0.48+j*0.064,7.05,1.697,0.048,0.42,0.081);
    marble(0,7.47,0.82,5.56,0.19,2.04);
    triangle(at(martire,-2.69,7.66,1.64),at(martire,2.69,7.66,1.64),at(martire,0,8.91,1.64),0xb76f51,"travertine");
    for(const side of [-1,1]) {
      const roof=(x,y,d)=>at(martire,side*x,8.91-1.25*x/2.69+y,d);
      B.quad("travertine",roof(0,-0.15,1.84),roof(2.79,-0.15,1.84),
        roof(2.79,0.09,1.84),roof(0,0.09,1.84),trim,0.95,0.5,0.04);
      B.quad("travertine",roof(0,-0.15,1.84),roof(2.79,-0.15,1.84),
        roof(2.79,-0.15,-0.06),roof(0,-0.15,-0.06),grey,0.7,0.5,0.31);
      B.quad("coppi",roof(0,0.09,1.84),roof(2.79,0.09,1.84),
        roof(2.79,0.09,-0.06),roof(0,0.09,-0.06),0xd6c6c1,0.89,0.77,0.48);
    }
    belfry(adj(church,10,0,20),4.5,20.5);
    portal(turn(adj(church,0,0,-27.6),pi),3.6,6);

    // Marucci block. Preserve both streets on the angled OSM corner
    // and leave the centre open to the sky on the Via delle Torri side.
    function wing(x,z,u,v,depth,base,h,rows,wall) {
      const w=Math.hypot(u-x,v-z), angle=Math.atan2(v-z,u-x)+pi/2;
      const front=point((x+u)/2,base,(z+v)/2,angle);
      const body=adj(front,0,0,-depth/2);
      block(body,0,-9,0,w,h+9,depth,wall,"intonaco");
      for(const s of [-1,1]) {
        const f=turn(adj(body,0,0.12,s*(depth/2+0.07)),s===1?0:pi);
        facade(adj(f,0,1.1),w,rows,Math.floor(w/3.29),(h-1.42)/rows,glass);
        for(let i=1;i<=rows;i++) block(f,0,i*(h-0.18)/rows,0,w,0.25,0.37,trim);
      }
      hip(body,w,depth,h+0.19,0xe9d5c4);
    }
    umberto(B,osm,{...kit,portal});
    wing(-627.3,-334.3,-653.2,-345.7,15,155.24,13.58,3,0xf4ddce);
    wing(-654,-344,-686,-344,15,154.84,12.9,3,0xf4ddce);
    wing(-690.7,-369.4,-691.5,-306,13,154.64,13,3,0xdac6b9);
    wing(-678,-305,-650,-305,7,155.52,12.98,3,0xe6d6c6);
    cloister(point(-678,155,-317,0),5,4.14);
    cloister(point(-669,154.8,-347,pi),5,3.8);

    // The separate stone tower beside San Pietro Martire (outline 312).
    {
      const t=point(-652.55,154.84,-344.4,pi/2+0.02), h=osm.buildings[312][0];
      const w=5.17,d=4.32;
      block(t,0,7,0,w,h-7,d,stone,"stone");
      for(const s of [-1,1]) {
        const face=turn(adj(t,0,0,s*(d/2+0.04)),s<0?pi:0);
        const flank=turn(adj(t,s*(w/2+0.04)),s*pi/2);
        for(let base=16.7;base<h-2;base+=4.5) {
          windowArch(adj(face,0,base),0.52,1.65,glass);
          panel(flank,0,base,0,0.39,1.46,glass);
        }
      }
      block(t,0,h-0.65,0,w+0.22,0.27,d+0.22,trim);
      block(t,0,h,0,w+0.48,0.24,d+0.48,grey);
      hip(t,w+0.16,d+0.16,h+0.24);
    }

    // Facade of the Teatro dei Filarmonici, Via delle Torri.
    const theatre=point(-694.62,157.15,-268,-0.047);
    block(theatre,0,-5,-0.25,12.6,17.4,1.35,stone);
    for(const x of [-4,0,4]) {
      windowArch(adj(theatre,x,0,0.49),1.12,2.69,oak);
      windowArch(adj(theatre,x,6.65,0.49),0.84,2.18);
      block(theatre,x,6.41,0.5,2.5,0.19,0.67,trim);
    }
    for(const x of [-6,-2,2,6]) block(theatre,x,0,0.54,0.32,12.24,0.31);
    block(theatre,0,11.94,0.43,13,0.31,0.76,trim);
    sign(adj(theatre,0,4.87,0.69),"TEATRO",6.4,1.04);

    merli(B,kit);
    sanFrancesco(B,{...kit,oculus,pediment});

    // Sant'Agostino and the courtyards behind the long southern flank.
    const ago=point(-724.4,158.4,-136.02,-0.099);
    block(ago,0,-8,0,15.92,24,59.2,stone);
    gable(ago,15.92,59.2,16,2.1);
    const front=adj(ago,0,0,29.67);
    block(front,0,-4,0,16.3,22.58,0.69,stone);
    block(front,0,18.43,0,16.87,0.31,1.02,trim);
    for(const x of [-7.97,-3.39,3.39,7.97]) block(front,x,-1,0.42,0.26,19.5,0.26);
    for(const x of [-5.59,0,5.59]) oculus(adj(front,x,x?10.3:13.6,0.44),x?1:1.75,12);
    portal(adj(front,0,0,0.51),3.34,4.8);
    for (let i=0;i<16;i++) {
      const curve=(j,r)=>at(front,r*Math.cos(j*pi/16),4.98+r*Math.sin(j*pi/16),0.58);
      B.quad("stone",curve(i,2.25),curve(i+1,2.25),curve(i+1,2.62),curve(i,2.62),trim,i%2?1:0.72);
    }
    const south=turn(adj(ago,8.04),pi/2);
    for(let i=-4;i<=4;i++) {
      block(south,i*6.79,-2,0,0.55,17.9,0.44,trim);
      if(i<4) windowArch(adj(south,i*6.79+3.4,9.12,0.04),0.57,4.2);
    }
    block(south,0,1.5,0,59.4,0.35,0.48);
    portal(adj(south,-16.93,0,0.05),2.52,4.3);
    belfry(adj(ago,-5.27,0,-27),5.12,20);
    const clo=point(-765.6,158,-160,1.51);
    for(const s of [-1,1]) {
      cloister(turn(adj(clo,0,0,s*11.7),s<0?pi:0),6,4.04);
      cloister(turn(adj(clo,s*12.2),s*pi/2),6,3.95);
    }
    // Rusticated arch and radial fanlight on the Corso.
    const palace=point(-750.6,158.9,-111.93,-1.647);
    block(palace,0,-2,-0.24,6.5,11.3,1.42);
    portal(adj(palace,0,0,0.55),3.53,4.33);
    for(let j=0;j<14;j++) {
      const v=(i,r)=>at(palace,r*Math.cos(i*pi/14),4.3+r*Math.sin(i*pi/14),0.74);
      B.quad("stone",v(j,1.82),v(j+1,1.82),v(j+1,2.77),v(j,2.77),trim,j%2?0.83:1);
      triangle(v(j,1.72),v(j+1,1.72),at(palace,0,4.3,0.69),glass,"plain");
      triangle(v(j,1.72),v(j+0.1,1.72),at(palace,0,4.3,0.76),grey);
    }
    for(const s of [-1,1]) for(let j=0;j<8;j++)
      block(palace,s*2.39,j*0.54,0.59,1.02,0.52,0.36);

    const thomas=point(-826,156.61,-210.65,pi-0.037);
    block(thomas,0,-7,0,17.85,17.6,36);
    block(thomas,0,10.6,0,10.3,3.91,36);
    gable(thomas,10.3,36,14.51,2.06);
    for(const s of [-1,1]) {
      B.quad("coppi",at(thomas,s*9,10.6,-18),at(thomas,s*9,10.6,18),
        at(thomas,s*5,12,18),at(thomas,s*5,12,-18),0xeacbba,0.92,9,1);
      windowArch(adj(thomas,s*6.68,0,18.06),0.81,3.36,oak);
    }
    portal(adj(thomas,0,0,18.06),2.92,4.3);
    oculus(adj(thomas,0,10.7,18.08),1.64,12);
    belfry(adj(thomas,-10.65,0,14.8),5.1,19.2);

    // Corso Mazzini: two orders of pilasters, volutes and a raised attic.
    const advice=point(-961.35,158.8,-86.34,-pi/2-0.04);
    block(advice,0,-6,0,13.4,21.5,31.1);
    gable(advice,13.4,31.1,15.5,2);
    const end=adj(advice,0,0,15.61);
    for(const x of [-6.25,-2.68,2.68,6.25]) {
      block(end,x,0,0,0.71,8.44,0.45);
      block(end,x,8,0,1.03,0.42,0.62,trim);
    }
    for(const s of [-1,1]) {
      block(end,s*3.93,8.7,0,0.65,6.73,0.44);
      oculus(adj(end,s*5.48,10.1,0.14),0.82,6);
    }
    block(end,0,8.42,0,14,0.41,0.74,trim);
    pediment(adj(end,0,15.56,0.28),9.36,2.11);
    portal(adj(end,0,0,0.12),3.24,4.76,false);
    windowArch(adj(end,0,10.4,0.12),1.06,2.82);
    cross(adj(end,0,17.65));
    // Sant'Andrea, rounded east end and slit windows to the road.
    const andrea=point(-992.5,158.8,-92.68,-0.061);
    block(andrea,0,-7,0,13.12,20.6,21.42,stone);
    gable(andrea,13.12,21.42,13.6,2.33);
    ring(adj(andrea,0,0,10),-7,5.9,17.8,5.9,stone,"stone",12);
    ring(adj(andrea,0,0,10),10.8,6.12,1.68,0,0xdac6ba,"coppi",12);
    for(let i=-2;i<=2;i++) {
      const q=turn(adj(andrea,-6.61,0,i*4.38),-pi/2);
      block(q,0,-1,0,0.51,14.64,0.38,trim);
      if(i!==2) windowArch(adj(q,-2.2,7.52,0.04),0.46,2.54);
    }
    // Arcade and lawn within the historic school block.
    const school=point(-984.8,158.26,-65.7,0);
    block(school,0,-3.1,0,39,3.18,30,0x647849,"plain");
    for(const s of [-1,1]) cloister(turn(adj(school,0,0,s*13.4),s<0?pi:0),8,4.36);

    // Santissimo Crocifisso dell'Icona, at the turn beyond the island.
    const icona=point(-1136.04,159,-51.9,-pi/2);
    block(icona,0,-9,0,18.8,21.3,27.56);
    gable(icona,18.8,27.56,12.3,2.13);
    const drum=adj(icona,0,0,-4.78);
    ring(drum,11.2,7.35,7.69,7.35,stone,"stone",8);
    ring(drum,18.89,7.6,0.38,7.6,trim,"stone",8);
    ring(drum,19.27,7.66,3.25,1.58,0xeccab4,"coppi",8);
    ring(drum,22.52,1.66,2.93,1.66,stone,"stone",8);
    ring(drum,25.45,1.85,1.19,0,0xe6b59b,"coppi",8);
    for(let i=0;i<8;i++) {
      const side=turn(drum,(i+0.5)*pi/4);
      oculus(adj(side,0,16.54,6.86),0.91,6);
      panel(side,0,23.1,1.56,0.53,1.64,glass);
    }
    cross(adj(drum,0,26.64));
    block(icona,-11.8,-6,-3.7,5.2,15.71,13.7);
    hip(adj(icona,-11.8,0,-3.7),5.2,13.7,9.71);
    for(const s of [-1,1]) {
      const wall=turn(adj(icona,s*9.44),s*pi/2);
      for(let j=-1;j<2;j++) windowArch(adj(wall,j*7,7.7,0.04),0.84,2);
    }
    // Piazza Cecco d'Ascoli. A dark door under a shallow stone pediment,
    // a high rectangular light, and two cypresses in raised beds.
    const entrance=adj(icona,0,1.36,13.86);
    const limestone=(x,y,f,w,h,d,col=stone)=>block(entrance,x,y,f,w,h,d,col,"travertine");
    limestone(0,-5,0,18.79,4.96,0.22,0x998874);
    limestone(0,-0.17,0.07,18.82,0.13,0.26,grey);
    limestone(0,10.87,0,18.98,0.15,0.42,0xba9a81);
    panel(entrance,0,0,0.04,2.38,4.32,0x192a29);
    for(let i=-5;i<=5;i++) panel(entrance,0.21*i,0,0.052,0.022,4.32,0x11211f);
    panel(entrance,0,0,0.065,1.21,2.18,0x0e1719);
    panel(entrance,0,0,0.078,1.06,2.08,0x243330);
    for(const side of [-1,1]) {
      for(const [x,w,d,col] of [[1.24,0.11,0.24,trim],[1.41,0.22,0.19,grey],[1.57,0.13,0.33,stone]])
        limestone(side*x,0,d/2,w,4.54,d,col);
      limestone(side*1.44,4.35,0.16,0.55,0.26,0.51);
      const edge=(x,y)=>at(entrance,side*x,5.51-x*0.34+y,0.41);
      B.quad("travertine",edge(0.47,0),edge(1.86,0),edge(1.86,0.14),edge(0.47,0.14),trim,0.75,0.22,0.03);
    }
    limestone(0,4.32,0.06,3.24,0.45,0.37);
    limestone(0,4.77,0.12,3.88,0.16,0.61,trim);
    const crest=adj(entrance,0,0,0.3);
    ring(crest,4.9,0.13,0.56,0.46,grey,"travertine",8);
    ring(crest,5.46,0.46,0.37,0.28,trim,"travertine",8);
    limestone(0,9,0.03,2.53,1.55,0.26);
    panel(entrance,0,9.17,0.17,2.18,1.23,0x414961);
    for(const x of [-0.38,0.38]) panel(entrance,x,9.17,0.19,0.041,1.23,0x353942);
    limestone(0,8.94,0.12,2.75,0.16,0.44);
    limestone(0,-5,1.72,10.9,3.43,3.82,grey);
    steps(entrance,9,3.82);
    for(const side of [-1,1]) {
      const rail=(f,y,r)=>at(entrance,side*(2.25+r),0.38-0.49*(f-0.6)+y,f);
      const a=rail(0.6,0,-0.18), b=rail(3.43,0,-0.18), c=rail(3.43,0,0.18), d=rail(0.6,0,0.18);
      B.quad("travertine",a,b,c,d,trim,0.89,0.51,0.06);
      for(const [u,v] of [[a,b],[b,c],[c,d]]) B.quad("travertine",u,v,[v[0],158.64,v[2]],[u[0],158.64,u[2]],stone,0.69,0.47,0.27);
      const post=adj(entrance,side*2.25,0,0.58);
      ring(post,0,0.16,0.89,0.13,trim,"travertine",8);
      ring(post,0.89,0.078,0.17,0.17,grey,"travertine",8);
      ring(post,1.06,0.17,0.22,0.046,stone,"travertine",8);
      const tree=adj(entrance,side*3.92,-1.16,1.85);
      ring(tree,-2,1.58,2,1.58,stone,"travertine",12);
      ring(tree,0,1.47,0.045,1.47,0x55422e,"plain",12);
      ring(tree,0,0.17,3.5,0.11,0x59402a,"plain",8);
      for(let j=0;j<3;j++) {
        const p=turn(tree,j*pi/3);
        B.quad("tree-cypress",at(p,-2.14),at(p,2.14),at(p,2.14,16.3),at(p,-2.14,16.3),0xffffff,0.89);
      }
    }
    // The survey labels this footprint Auditorium San Leonardo. Restore
    // the unfinished Rainaldi front facing Piazza Cecco d'Ascoli.
    const angelo=point(-1156.32,158.84,-124.14,0.56);
    block(angelo,0,-6,0,12.2,22.26,16.68,0xe6d6c3);
    gable(angelo,12.2,16.68,16.26,1.9);
    const face=adj(angelo,0,0,8.4);
    block(face,0,-3,0,12.2,16.48,0.42,stone);
    block(face,0,13.48,0,12.57,0.42,0.72,trim);
    block(face,0,16,0,12.62,0.32,0.47,grey);
    block(face,0,-1,0.73,6.5,1.18,1.9);
    block(face,0,0.18,0.49,5.92,0.17,1.34);
    block(face,0,0.35,0.41,5.3,0.18,0.98);
    portal(adj(face,0,0.53,0.4),3.12,4.87,false);
    for(const s of [-1,1]) {
      block(face,s*4.38,0,0.42,2,12.76,0.58);
      block(face,s*4.38,-1.7,0.88,2.4,4.41,1.68);
      const column=adj(face,s*4.38,0,1.19);
      for(const [y,r,h,t] of [[2.71,1.2,0.25,1.2],[2.96,1.09,0.29,0.88],
        [3.25,0.86,8.25,0.71],[11.5,0.82,0.18,0.82],[11.68,0.75,0.83,1.08]])
        ring(column,y,r,h,t,trim,"stone",24);
      for(let j=0;j<12;j++) {
        const leaf=adj(turn(column,j*pi/6),0,11.73,0.86);
        ring(leaf,0,0.12,j%2?0.65:0.47,0.22,stone,"stone",6);
      }
      block(column,0,12.52,0,2.26,0.32,2.16);
      block(column,0,12.84,0,2.48,0.64,2.48,trim);
      for(const y of [0.24,2.38,2.6]) block(face,s*4.38,y,0.93,2.68,0.14,1.91);
    }
    const light=adj(face,0,7.17,0.46);
    windowArch(light,1.63,3.54,0x423e3e);
    for(let j=-1;j<=1;j++) block(light,j*0.81,0,0.06,0.09,4.87,0.12,oak,"plain");
    for(let j=1;j<=4;j++) block(light,0,j*0.92,0.07,3.25,0.1,0.13,oak,"plain");
    block(light,0,-0.33,0.47,4.75,0.35,1.42);
    for(let j=-5;j<=5;j++) {
      const rail=adj(light,j*0.39,0,1.06);
      ring(rail,0,0.14,0.41,0.08,stone,"stone",8);
      ring(rail,0.41,0.08,0.44,0.14,trim,"stone",8);
    }
    block(light,0,0.85,1.06,4.67,0.17,0.48);
    block(light,0,5.14,0.12,0.56,0.51,0.47);
    AP.arringo.build(B,land,osm,tr,{...kit,portal,oculus,pediment,cloister});
    // The frontage attached to Porta Gemina is one L-shaped plot. Use
    // the actual wall directions, including the slight skew to the gate.
    const house=osm.buildings[919][2], base=tr.at(2339).y-0.36, height=12.65;
    for(let i=0;i<house.length;i++) {
      const [x,z]=house[i], [u,v]=house[(i+1)%house.length];
      const width=Math.hypot(u-x,v-z);
      const wall=point((x+u)/2,base,(z+v)/2,Math.atan2(u-x,z-v));
      B.quad("travertine",at(wall,-width/2,-12),at(wall,width/2,-12),
        at(wall,width/2,height),at(wall,-width/2,height),0xeee5d3,1,width/5,5);
      block(wall,0,height-0.19,0,width+0.28,0.19,0.53,oak,"plain");
      for(const h of [0.26,4.55,8.48,height-0.42])
        block(wall,0,h,0,width,0.11,0.32,trim);
      const count=Math.round(width/3.35);
      for(let j=0;j<count;j++) {
        const r=width*((j+0.5)/count-0.5), w=adj(wall,r,0,0.06);
        for(const y of [5.12,9.12]) {
          if(y>9) windowArch(adj(w,0,y),0.51,1.43,0x535960);
          else {
            panel(w,0,y,0,1.12,1.93,0x43484d);
            block(w,0,y-0.13,0,1.52,0.13,0.37);
          }
          panel(w,0,y,0.03,0.06,1.91,oak);
        }
        if(i!==5 || Math.abs(w.x+1186)<2) continue;
        const door=j===0 || j===3 || j===8;
        windowArch(adj(w,0,door?0.12:1.9),door?1.03:0.43,door?2.84:1.08,0x303337);
        if(door) {
          for(const side of [-1,1]) {
            panel(w,side*0.51,0.09,0.028,0.98,2.77,side>0?0x674838:0x5b3b2b);
            block(w,side*0.1,1.4,0.06,0.06,0.21,0.09,0xc79954,"plain");
          }
        }
        const rail=door?1:0.39;
        B.quad("grille",at(w,-rail,door?2.89:1.92,0.05),at(w,rail,door?2.89:1.92,0.05),
          at(w,rail,3,0.05),at(w,-rail,3,0.05),0x252329,1,1,1);
        for(let k=-4;k<=4;k++) {
          const offset=k*rail/5;
          block(w,offset,3,0.039,0.026,Math.sqrt(rail*rail-offset*offset),0.04,0x272723,"plain");
        }
      }
    }
    AP.city.hipRoof(B,house,base+height,0xecbd9f,null,"coppi",osm.roofs[919]);
    // Benches, planters and low stone kerbs around the piazzas.
    for(const [x,z,a] of [[-860,-191,0],[-858,-214,0],[-882,-204,pi/2],
      [-635,-393,0.38],[-628,-388,0.38],[-697,-152,1.48]]) {
      const p=point(x,land.streetLevel(x,z),z,a);
      block(p,0,-2,0,0.64,2.52,3.26,stone);
      block(p,0,0.52,0,0.84,0.12,3.48,trim);
      for(const f of [-2.46,2.46]) block(p,0,-2,f,0.27,2.94,0.27,0x645e55,"plain");
    }
  }
  AP.centro={buildings,shops,replaced,build,materials};
})();
