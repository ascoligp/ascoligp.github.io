// Via Dino Angelini, the civic squares and Viale De Gasperi.
// Shop tuples use sector.js's node / pin / projected facade convention.
(function () {
  "use strict";
  const {at,adj}=AP.geometry;
  const pi=Math.PI;
  const buildings=[599,317,118,30,23,81];
  const shops=[
    [11328472851,"EDICOLA",-1099.6,-36.9,-1098.8,-38.7,-1.16,3.8],
    [637949783,"PIZZERIA",-1063.1,-23.6,-1061.51,-26.91,4.86,5.4],
    [672981530,"POSTE",-958.3,-2.7,-957.91,-9.54,4.85,4.1],
    [7103184561,"RISTORANTE",-869.3,-9.6,-869.01,-9.65,1.71,4.6],
    [13272828382,"ORTOFRUTTA",-811,-1.8,-811.1,-1.55,1.72,4.2],
    [11191741931,"TABACCHI",-758.3,21,-757.1,18.48,4.86,3.5],
    [11182456126,"CAMERE",-747.8,6.7,-747.2,7.77,1.72,3.2],
    [1396602798,"GASTRONOMIA",-739.4,8.3,-738.29,9.05,1.72,5.1],
    [672562130,"MARKET",-706.3,32.7,-704.47,26.4,4.86,4.8],
    [672562128,"BAR",-669.9,21.4,-669.06,19.02,1.71,3.2],
    [11182456129,"OTTICA",-658.2,20.5,-658.2,20.48,1.7,3.6],
    [5638207818,"PASTICCERIA",-598.4,22.9,-598.12,24.3,1.58,4.85],
    [2092920677,"BAR",-562.5,39.7,-562.09,36.03,4.7,3.1],
    [672990802,"FARMACIA",-507.6,41.4,-508.18,37.68,4.72,5],
    [627795339,"LIBRERIA",-473.7,41.7,-474.25,37.82,4.69,5.4],
    [938924475,"MODA",-432.1,26.1,-433.09,25.45,1.58,3.6],
    [6621456065,"FORNO",-387.4,25.5,-387.93,25.7,1.59,3.67],
    [637971061,"BAR",-371,25.9,-370.43,25.46,1.53,3.24],
    [637971065,"OSTERIA",-350.9,23.1,-350.75,24.5,1.49,4.18],
    [6621456064,"PINSERIA",-332.8,22.7,-332.86,23.04,1.49,4.3],
    [673024078,"MUSEO",-288.4,20.2,-288.46,18.1,1.44,4.2],
    [13038167987,"GALLERIA",-149.4,21,-150.04,16.9,4.65,4.3],
    [639620110,"BAR",-71,14.5,-71.15,12.5,4.66,3.2],
    [682402806,"PASTICCERIA",-48.6,-4.9,-48.92,-4.86,1.53,4.9],
    [1081383825,"OSTERIA",-15.1,-8.9,-15.19,-7,1.5,4.7],
    [682403096,"MODA",-158.5,26.4,-163.9,26.7,3.23,4],
    [9443479354,"GELATERIA",-163.2,58.3,-165.27,57.17,3.22,4.6],
    [938142609,"FORNO",-164.1,70.9,-166.43,71.13,3.22,3.8],
  ];

  // Distances in metres along the surveyed north face. Positive depth
  // projects towards the track. Keep the spire and facade on the same fit.
  const setback=1.04;
  function churches(B,tr,{point,turn,block,panel,ring,windowArch,portal,pediment}) {
    const pale=0xfffaf0, shade=0xb3a99a, iron=0x46534c;
    const ashlar=(p,x,y,f,w,h,d,col=pale)=>block(p,x,y,f,w,h,d,col,"travertine");
    const wall=point(-232.5,157.4,20.63+setback,-pi/2-Math.atan(0.095));
    const bay=4.2, span=9*bay;
    ashlar(wall,0,-0.6,-0.2,span,13.63,0.5,0xe4ddcf);
    for(let i=-4;i<=4;i++) {
      const x=i*bay;
      AP.landmarks.arch(B,adj(wall,0,0,0.16),x,10.45,1.77,12.88,0.36,0.19,"travertine");
      if(i%2===0) {
        const slit=adj(wall,x,7.3,0.07);
        windowArch(slit,0.37,3.04,0x353639);
        for(let j=1;j<5;j++) panel(slit,0,j*0.63,0.02,0.74,0.04,iron);
      }
    }
    for(let i=0;i<=9;i++) {
      const x=i*bay-span/2;
      ashlar(wall,x,0,0.09,0.66,12.88,0.49);
      for(const [h,w] of [[10.14,0.8],[10.3,1.02],[10.45,1.15]])
        ashlar(wall,x,h,0.15,w,0.15,0.52);
      if(i===2 || i===6) {
        const pipe=adj(wall,x,0,0.43);
        ring(pipe,0,0.083,12.9,0.083,iron,"plain",8);
        for(let y=1.8;y<12;y+=2.6) ring(pipe,y,0.105,0.065,0.105,0x312f2b,"plain",8);
      }
    }
    for(const [y,h,d,col] of [[-0.8,2.1,0.34,0xd3cabb],[1.3,0.14,0.4,pale],[1.51,0.08,0.36,pale],
      [12.69,0.14,0.46,shade],[12.83,0.24,0.54,pale],[13.07,0.12,0.69,pale]])
      ashlar(wall,0,y,0,span+0.69,h,d*2,col);

    // West front facing Piazza Arringo. Keep the four existing columns.
    const front=point(-251.93,157.7,38.38+setback,pi-Math.atan(0.095));
    ashlar(front,0,-0.5,-0.03,31.9,14.95,0.28);
    portal(adj(front,0,0,0.16),3.7,4.92);
    pediment(adj(front,0,7.36,0.46),8.22,1.98);
    for(const side of [-1,1]) {
      windowArch(adj(front,side*11,0.36,0.18),1.43,2.77,0x897961);
      ashlar(front,side*11,7.04,0.21,3.34,0.22,0.36);
      windowArch(adj(front,side*0.68,9.33,0.16),0.52,1.68);
    }
    for(const y of [11.77,12.12,14.25]) ashlar(front,0,y,0.46,32.42,0.32,1.12);
    for(let i=0;i<4;i++) ashlar(front,0,-0.31+i*0.14,1.08,7.44,0.14,3.21-i*0.71);
    ashlar(front,0,14.55,0.17,32.28,1.22,1.41);
    ashlar(front,0,15.77,0.31,32.54,0.21,1.74);
    ashlar(front,10.86,15.9,-2.61,6.17,3.94,6.29);
    ashlar(front,10.86,19.84,-2.61,6.42,0.26,6.53);
    const tower=point(-247.79,174.38,47.95+setback,pi-Math.atan(0.095));
    ashlar(tower,0,0,0,6.11,16.82,6.11);
    for(let i=0;i<4;i++) {
      const face=adj(turn(tower,i*pi/2),0,0,3.13);
      for(const x of [-1.22,1.22]) windowArch(adj(face,x,10.48),0.86,3.64);
      for(const y of [4.3,9.95,15.77]) ashlar(face,0,y,0,6.64,0.32,0.46);
      panel(face,0,5.83,0,0.43,1.48,iron);
    }

    // The survey has untextured cut faces beyond the portal. Return the
    // plinth around the projecting chapel and dress its gable in stone.
    ashlar(wall,20.18,0,-0.31,2.83,12.9,0.55);
    const chapel=point(-204.77,157.24,17.09,-pi/2-Math.atan(0.095));
    ashlar(chapel,0,-0.6,-1.34,13.07,11.06,2.96);
    ashlar(chapel,0,1.29,-1.34,13.24,0.24,3.23);
    ashlar(chapel,0,10.15,-0.21,13.4,0.36,1.13);
    pediment(adj(chapel,0,10.48,0.18),12.86,2.32);
    for(const x of [-4,0,4]) windowArch(adj(chapel,x,4.4,0.19),0.54,3.3);
    // Paving over the old wider alignment and the side lane.
    for(const p of tr.nodes) if(p.s>3294 && p.s<3325) {
      const q=tr.point(p.i+1);
      for(const side of [-1,1]) B.quad("lastricato",
        at(p,side*p.w,-0.07),at(q,side*q.w,-0.07),at(q,side*(q.w+8),-0.07),
        at(p,side*(p.w+8),-0.07),0xe6d9c6,0.9,tr.ds/8,1,p.s/8);
    }

    // Porta della Musa. Recessed timber leaves, carved jambs, lunette,
    // concentric archivolts and a projecting metal weather hood.
    const door=adj(wall,3*bay,2,0.22);
    ashlar(door,0,0,0,3.24,4.41,0.55);
    panel(door,0,0,0.29,2.4,4.12,0x281e19);
    for(const side of [-1,1]) {
      ashlar(door,side*1.38,0,0.34,0.37,4.13,0.29);
      ashlar(door,side*1.38,0,0.38,0.52,0.53,0.39,shade);
      ashlar(door,side*1.38,3.81,0.37,0.55,0.29,0.41);
      for(let j=0;j<5;j++) {
        const x=side*0.59, y=j*0.79+0.09;
        block(door,x,y,0.32,1.08,0.72,0.07,0x70442c,"plain");
        panel(door,x,y+0.075,0.36,0.89,0.56,0x503225);
      }
      ring(adj(door,side*0.19,1.43,0.41),0,0.05,0.23,0.05,0xb28449,"plain",8);
    }
    for(const [h,w] of [[4.1,3.43],[4.28,3.69]]) ashlar(door,0,h,0.27,w,0.18,0.81);
    const arc=(i,r,f)=>at(door,r*Math.cos(i*pi/24),4.46+r*Math.sin(i*pi/24),f);
    for(let i=0;i<24;i++) {
      B.push("travertine",[arc(i,1.3,0.21),arc(i+1,1.3,0.21),arc(0,0,0.21)],
        shade,0.83,[0,0,0.03,0,0,0.22],[0,1,2]);
      for(const [r,t,f,col] of [[1.27,0.16,0.41,pale],[1.43,0.21,0.52,0xe4d5bb],[1.64,0.12,0.68,iron]]) {
        B.quad("travertine",arc(i,r,f),arc(i+1,r,f),arc(i+1,r+t,f),arc(i,r+t,f),col,0.85+i%3*0.06,0.08,0.06);
        for(const a of [r,r+t]) B.quad("plain",arc(i,a,0),arc(i+1,a,0),arc(i+1,a,f),arc(i,a,f),col,0.6);
      }
    }
    block(door,0,6.17,0.27,0.09,0.76,0.09,iron,"plain");
    block(door,0,6.57,0.27,0.47,0.09,0.09,iron,"plain");

    // Cut each tread against the actual outer barrier edge. Both flights
    // meet the level landing, with no strip of sidewalk behind the wall.
    const edge=tr.nodes.filter(p=>p.s>3296 && p.s<3328).map(p=>adj(p,p.w+0.32));
    const section=x=>{
      const i=edge.findIndex(q=>q.x>=x), a=edge[i-1], b=edge[i];
      const z=AP.lerp(a.z,b.z,(x-a.x)/(b.x-a.x));
      return (y,front)=>[x,wall.y+y,front ? z : wall.z-0.095*(x-wall.x)+0.4];
    };
    const flight=(start,end)=>{
      for(let i=0;i<10;i++) {
        const a=section(AP.lerp(start,end,i/10)), b=section(AP.lerp(start,end,(i+1)/10));
        const y=0.38+i*0.18;
        B.quad("travertine",a(-0.5,true),b(-0.5,true),b(y,true),a(y,true),shade,0.78,0.08,y/6);
        B.quad("travertine",a(y-0.18,false),a(y-0.18,true),a(y,true),a(y,false),pale,0.65,0.5,0.04);
        B.quad("travertine",a(y,false),a(y,true),b(y,true),b(y,false),pale,1,0.5,0.06);
      }
    };
    flight(-225.2,-221.65);
    flight(-214.2,-218.15);
    const left=section(-221.65), right=section(-218.15);
    B.quad("travertine",left(2,false),left(2,true),right(2,true),right(2,false),pale,1,0.52,0.58);
    B.quad("travertine",left(-0.5,true),right(-0.5,true),right(2,true),left(2,true),pale,0.75,0.66,0.42);

    // Carry the stone base past the return flight, up to the pit opening.
    const corners=[-214.2,...edge.filter(p=>p.x>-214.2 && p.s<3325).map(p=>p.x)];
    for(let i=1;i<corners.length;i++) {
      const a=section(corners[i-1]), b=section(corners[i]);
      B.quad("travertine",a(-0.5,true),b(-0.5,true),b(1.13,true),a(1.13,true),shade,0.81,0.3,0.27);
      B.quad("travertine",a(1.13,true),b(1.13,true),b(1.13,false),a(1.13,false),pale,0.92,0.3,0.68);
    }
    for(const x of [corners[0],corners.at(-1)]) {
      const end=section(x);
      B.quad("travertine",end(-0.5,true),end(-0.5,false),end(1.13,false),end(1.13,true),shade,0.83,0.8,0.27);
    }

    // Closed San Giovanni shell. The furnished survey, photo cutouts and
    // interior pillars were removed from city.bin by tools/clean-city.mjs.
    const centre=point(-235.12,157.45,8.86,pi/2-Math.atan(0.078));
    ashlar(centre,0,-1.7,0,11.86,8.55,11.86);
    const roof=turn(centre,pi/8);
    ring(roof,12.28,6.63,0.22,6.68,shade,"travertine",8);
    ring(roof,12.5,6.68,2.24,0.82,0xf2cbb4,"coppi",8);
    ring(roof,14.74,0.91,0.21,0.91,pale,"travertine",8);
    ring(roof,14.95,0.61,1.63,0.61,iron,"plain",8);
    for(let i=0;i<8;i++) {
      const shaft=adj(turn(roof,i*pi/4),0,0,0.68);
      ring(shaft,14.95,0.12,1.65,0.1,pale,"travertine",6);
    }
    ring(roof,16.58,0.96,1.49,0.09,0xb58366,"coppi",8);
    block(centre,0,18,0,0.075,0.82,0.075,iron,"plain");
    block(centre,0,18.48,0,0.49,0.07,0.07,iron,"plain");
    const bapt=point(-234.665,157.45,14.77,pi/2-Math.atan(0.078));
    const west=point(-241.02,157.45,9.35,pi-Math.atan(0.078));
    ashlar(west,0,-0.5,0.04,11.92,7.32,0.28);
    ashlar(west,0,-0.2,0.12,12,0.68,0.35,shade);
    for(let i=0;i<4;i++) ashlar(west,0,0.16*i,0.52,2.54,0.16,1.8-0.34*i);
    portal(adj(west,0,0.64,0.27),1.62,3.13,false);
    windowArch(adj(west,0,5.64,0.25),0.24,0.91);
    ashlar(bapt,0,-0.6,0.03,11.81,7.45,0.26);
    ashlar(bapt,0,-0.6,0.15,11.85,1.92,0.54,0xd6cdbd);
    ashlar(bapt,0,1.32,0.23,11.86,0.13,0.45);
    for(const x of [-5.64,5.64]) ashlar(bapt,x,1.45,0.12,0.54,5.18,0.22);
    ashlar(bapt,0,6.63,0.11,11.91,0.25,0.39);
    for(let i=0;i<4;i++) {
      const base=adj(turn(centre,i*pi/2),0,0,5.93);
      B.quad("coppi",at(base,-6.2,6.85,0.27),at(base,6.2,6.85,0.27),
        at(base,4,7.76,-1.93),at(base,-4,7.76,-1.93),0xffe6ca,0.95,3,0.56);
    }
    for(let i=0;i<8;i++) {
      const face=turn(centre,i*pi/4);
      const drum=adj(face,0,0,5.96);
      ashlar(drum,0,6.76,-0.15,4.99,5.51,0.42,0xe6dece);
      for(const y of [7.62,12.21]) ashlar(drum,0,y,0,5.02,0.16,0.28);
      for(const x of [-1.57,0,1.57]) {
        AP.landmarks.arch(B,adj(drum,0,0,0.08),x,11.02,0.66,12.2,0.24,0.12,"travertine");
        if(!x && !(i%2)) panel(drum,0,8.45,0.07,0.46,1.92,0x393435);
      }
      for(const x of [-2.355,-0.785,0.785,2.355]) {
        const col=adj(drum,x,0,0.11);
        ring(col,7.78,0.13,3.04,0.1,pale,"travertine",8);
        ashlar(col,0,10.82,0,0.36,0.2,0.33);
      }
    }
  }

  function build(B,land,osm,tr,kit) {
    churches(B,tr,kit);
    const {point,turn,block,panel,hip,gable,ring,windowArch,cross,facade,sign,portal,oculus,pediment}=kit;
    const stone=0xfff1de, trim=0xfffbef, grey=0xb6a48e, bronze=0x48605a, glass=0x353942;
    const ground=(x,z,a=0)=>point(x,land.streetLevel(x,z),z,a);

    // Low single nave and a bell gable above the theatre gardens.
    const croce=point(-1009.6,157.35,-4.68,pi-0.09);
    block(croce,0,-6,0,9.35,13.8,18.6,stone);
    gable(croce,9.35,18.6,7.8,2.1);
    const front=adj(croce,0,0,9.38);
    windowArch(adj(front,0,0.12),1.08,2.51,0x523828);
    windowArch(adj(front,0,5.21),0.34,1.82);
    for(const s of [-1,1]) {
      block(front,3.3*s,-1,0,0.45,8.8,0.39);
      const side=turn(adj(croce,4.72*s),s*pi/2);
      for(const x of [-5,0,5]) windowArch(adj(side,x,4.7),0.31,1.34);
      block(side,0,7.42,0,18.66,0.31,0.43,trim);
    }
    const bell=adj(croce,0,9.4,-8.2);
    for(const x of [-1.1,1.1]) block(bell,x,-0.6,0,0.54,3.5,0.8);
    AP.landmarks.arch(B,bell,0,1.84,0.83,2.96,0.8,0.16);
    ring(bell,0.6,0.57,0.79,0.29,bronze,"plain",10);
    gable(bell,2.9,0.94,2.96,0.59);
    cross(adj(bell,0,3.48));

    // The orchestra, surviving curved footings and fragments around the
    // eighteen mapped radial walls follow the slope of Colle dell'Annunziata.
    const polar=(a,r,h)=>{
      const x=-1037.6+Math.cos(a)*r,z=4.8+Math.sin(a)*r;
      return [x,land.high(x,z)+h,z];
    };
    for(let i=0;i<56;i++) {
      const a=i*pi/56,b=a+pi/56;
      B.push("lastricato",[polar(a,0,0.21),polar(a,16,0.21),polar(b,16,0.21)],
        0xd7b994,1,[0,0,4*Math.cos(a),4*Math.sin(a),4*Math.cos(b),4*Math.sin(b)],[0,1,2]);
      for(const r of [17.6,19.4,46.6]) {
        if ((i+Math.round(r))%11<2 || (r>40 && i<6)) continue;
        const h=r>40?0.68:0.39;
        B.quad("stone",polar(a,r,-0.5),polar(b,r,-0.5),polar(b,r,h),polar(a,r,h),grey);
        B.quad("stone",polar(a,r,h),polar(b,r,h),polar(b,r+0.9,h),polar(a,r+0.9,h),stone);
        B.quad("stone",polar(a,r+0.9,h),polar(b,r+0.9,h),polar(b,r+0.9,-0.5),polar(a,r+0.9,-0.5),grey);
      }
    }
    for(let i=0;i<16;i++) {
      const x=-1090+i%4*3.1,z=-7+Math.floor(i/4)*3.1;
      block(point(x,land.high(x,z),z,0.34),0,-1,0,1.45,1.36+i%3*0.17,2,grey);
    }
    const kiosk=ground(-1099.6,-36.9,-1.16);
    block(kiosk,0,-3,0,4.52,6.65,3.74,0x485b4d,"plain");
    panel(kiosk,0,0.88,1.88,3.82,1.87,glass);
    for(let i=-3;i<=3;i++) panel(kiosk,i*0.5,1.04,1.91,0.42,0.61,i%2?stone:0xc9a594);
    hip(kiosk,4.95,4.19,3.65);
    // San Giuliano. The portal faces the side street, with the long
    // south flank visible over the barrier on Via Dino Angelini.
    const julian=point(-836.3,162.44,-12.56,pi-0.033);
    block(julian,0,-6,0,10.05,17.92,24.9);
    gable(julian,10.05,24.9,11.92,2.27);
    const west=adj(julian,0,0,12.54);
    portal(west,2.35,3.41);
    oculus(adj(west,0,8.52,0.06),1.4,12);
    cross(adj(west,0,14.19));
    const flank=turn(adj(julian,-5.1),-pi/2);
    for(let i=-2;i<=2;i++) {
      block(flank,i*6,-1,0,0.51,12.91,0.39,trim);
      if(i<2) windowArch(adj(flank,3+i*6,7.04),0.56,2.31);
    }
    block(flank,0,11.4,0,25.4,0.43,0.61);
    ring(adj(julian,0,0,-12.2),-4,3.64,13.32,3.64,stone,"stone",12);
    ring(adj(julian,0,0,-12.2),9.32,3.95,1.58,0,trim,"coppi",12);

    // The modern courthouse has a recessed court, flat parapets, tall
    // vertical lights and a projecting six-pillar entry.
    const court=point(-640,163.58,54.1,-1.389);
    function office(p,w,d,h) {
      block(p,0,-6,0,w,h+6,d,0xf2ebe1,"intonaco");
      block(p,0,h,0,w+0.53,0.37,d+0.53,0xddd9d2,"plain");
      for(const s of [-1,1]) {
        const f=turn(adj(p,0,0,s*(d/2+0.08)),s<0?pi:0);
        const cols=Math.floor(w/3.47);
        for(let i=0;i<cols;i++) {
          const x=(i-(cols-1)/2)*w/cols;
          panel(f,x,1.04,0,1.82,h-2.36,0x636c74);
          for(let j=1;j<=3;j++) block(f,x,j*h/4,0,1.9,0.42,0.19,trim);
        }
        block(p,0,h+0.37,s*d/2,w,0.52,0.25,trim);
      }
      for(let x=-w/2+5;x<w/2-3;x+=7) {
        block(p,x,h+0.37,0,5.35,0.52,2.79,grey,"plain");
        block(p,x,h+0.89,0,5.47,0.11,2.92,0xbecad1,"plain");
      }
    }
    office(adj(court,0,0,-9),82.8,18,14.8);
    for(const s of [-1,1]) office(turn(adj(court,s*34,0,-30),s*pi/2),30,14.8,13.2);
    office(adj(court,0,0,-39),54,11,10.3);
    block(court,0,-4,2.4,28.6,4.46,6.74);
    for(let i=-2.5;i<3;i++) block(court,i*5.17,0,4.45,1.32,9.94,1.72);
    block(court,0,9.94,2.56,28.2,1.34,5.9,stone);
    sign(adj(court,0,10.08,5.52),"TRIBUNALE",7.45,0.93);

    // Santa Maria della Carita, the side street facing Piazza Roma.
    const carita=point(-539.57,161.55,3.54,-0.01);
    block(carita,0,-6,0,16.75,21.63,36.73);
    gable(carita,16.75,36.73,15.63,2.4);
    const east=adj(carita,0,0,18.48);
    block(east,0,-2,0,17.1,18.05,0.41);
    for(const s of [-1,1]) {
      for(const x of [3.13,8.05]) {
        block(east,s*x,-1,0.28,0.73,14.61,0.55);
        for(const y of [0.6,12.77,13.16]) block(east,s*x,y,0.37,1.08,0.31,0.73,trim);
      }
      portal(adj(east,s*5.56,0,0.32),1.81,3.73,false);
      windowArch(adj(east,s*5.56,8.37,0.24),0.84,2.48);
    }
    portal(adj(east,0,0,0.33),3.12,5.43,false);
    block(east,0,13.62,0.32,17.66,0.65,0.76,trim);
    pediment(adj(east,0,16.22,0.3),16.6,2.64);
    oculus(adj(east,0,10.05,0.28),1.42,12);
    cross(adj(east,0,18.8));
    // Stepped war memorial: bronze figure, shield and staff over the
    // dentilled travertine pedestal. The planting leaves a gap in front.
    const patria=ground(-488.1,14.9,pi/2);
    for(const [w,y,h] of [[6,-2,2.22],[5.4,0.22,0.23],[4.3,0.45,0.51],[3.72,0.96,2.67],
      [4.1,3.63,0.24],[3.5,3.87,0.38],[3.9,4.25,0.2],[2.65,4.45,0.44]])
      block(patria,0,y,0,w,h,w*0.76,stone);
    for(let i=-5;i<=5;i++) block(patria,i*0.31,4.02,1.37,0.19,0.22,0.22);
    panel(patria,0,1.55,1.425,2.41,1.39,grey);
    for(let i=0;i<5;i++) panel(patria,0,1.85+0.19*i,1.45,i%2?1.5:1.9,0.04,bronze);
    ring(patria,4.89,0.86,1.93,0.44,bronze,"plain",12);
    ring(patria,6.82,0.44,0.98,0.65,bronze,"plain");
    ring(patria,7.8,0.45,0.64,0.34,bronze,"plain");
    ring(patria,8.44,0.45,0.35,0.06,bronze,"plain");
    block(patria,-0.89,4.89,0.18,0.08,4.32,0.08,bronze,"plain");
    block(patria,-0.62,7.23,0.13,0.83,0.33,0.33,bronze,"plain");
    block(patria,0.72,6.14,0.34,0.92,1.52,0.31,bronze,"plain");
    for(const s of [-1,1]) block(patria,4.94*s,-0.9,0,0.87,1.59,8.91,0x59683b,"plain");

    // Palazzo dell'Arengo: five deep rusticated arches under the main
    // gallery, alternating stone surrounds and carved window supports.
    const palace=point(-347.42,158.95,54.64,-pi/2-0.018);
    block(palace,0,-6,-12.4,65.65,23.28,18.18,stone);
    block(palace,-22.3,-7,-28,20.52,23.91,16.1,stone);
    hip(adj(palace,-22.3,0,-28),20.52,16.1,16.91);
    hip(adj(palace,0,0,-10.65),66.1,21.71,17.28);
    block(palace,0,6.03,-1.47,66.09,11.25,4.24,stone);
    for(const s of [-1,1]) {
      block(palace,s*24.03,-4,-1.69,17.88,10.03,4.07,stone);
      for(const x of [17.91,23.91,29.91]) {
        windowArch(adj(palace,s*x,1.34,0.46),0.97,2.26,glass);
        for(let i=-2;i<=2;i++) block(palace,s*x+i*0.32,1.35,0.53,0.055,2.78,0.08,bronze,"plain");
      }
    }
    for(let i=-2;i<=2;i++) {
      const bay=adj(palace,i*6.02,0,0.12);
      AP.landmarks.arch(B,bay,0,3.47,2.42,6.08,1.06,0.31);
      windowArch(adj(bay,0,0,-3.38),1.74,2.7,0x4e3a32);
    }
    for(let i=-2.5;i<3;i++) {
      block(palace,i*6.02,-4,-0.12,1.2,10.03,1.51);
      for(let j=0;j<8;j++) block(palace,i*6.02,j*0.43,0.64,1.24,0.39,0.18,stone);
      block(palace,i*6.02,3.24,0.67,1.61,0.21,0.46);
    }
    for(const y of [6.06,11.77,16.8,17.17]) block(palace,0,y,0.58,66.64,0.26,0.86,trim);
    for(let i=-5;i<=5;i++) {
      const pane=adj(palace,i*6.02,0,0.73);
      for(const y of [6.97,12.53]) {
        panel(pane,0,y,0,2.24,3.12,glass);
        panel(pane,0,y,0.02,0.087,3.15,grey);
        panel(pane,0,y+1.91,0.02,2.24,0.085,grey);
        for(const s of [-1,1]) {
          const support=adj(pane,s*1.41,y-0.21);
          ring(support,0,0.46,1.68,0.23,stone,"stone",8);
          ring(support,1.68,0.23,0.89,0.51,trim,"stone",8);
          ring(support,2.57,0.31,0.48,0.23,stone,"stone",8);
          block(support,0,3.05,0,0.85,0.31,0.73);
        }
        block(pane,0,y-0.22,0.04,3.86,0.24,0.72);
        block(pane,0,y+3.18,0.04,3.91,0.28,0.75);
        if(y<10) pediment(adj(pane,0,y+3.57,0.18),3.82,0.87);
      }
    }
    // A second rhythm of tall windows along the bishop's palace.
    const bishop=point(-274.6,158.24,58.9,-pi/2-0.016);
    block(bishop,0,-4,-0.82,48.9,12.78,2.64,stone);
    facade(adj(bishop,0,4.52,0.57),48.75,1,11,3.5,glass);
    for(let i=-5;i<=5;i++) windowArch(adj(bishop,i*4.44,0.35,0.62),0.93,2.12);
    for(const y of [3.95,8.54]) block(bishop,0,y,0.6,49.29,0.38,0.71);

    // Viale De Gasperi. Behind the pits the bus area opens to the
    // plane trees, a fountain and the memorial beside the public garden.
    // Fronts on the actual OSM edges, including the two returns towards
    // Via Dante. Leave the narrowest stretches free of projecting balconies.
    function frontage(id,i,j,y,rows,balcony=false) {
      const [, ,poly]=osm.buildings[id];
      const [x,z]=poly[i], [u,v]=poly[j], width=Math.hypot(u-x,v-z);
      const wall=point((x+u)/2,y,(z+v)/2,Math.atan2(v-z,u-x)+pi/2);
      facade(adj(wall,0,0.88,0.08),width-0.18,rows,Math.max(1,Math.floor(width/3.25)),3.16,glass,balcony);
      block(wall,0,rows*3.16+0.12,0,width,0.24,0.48,trim);
      // Ground the plinth at both ends of a sloping pit-side street.
      const foot=Math.min(y-0.84,land.high(x,z),land.high(u,v))-0.3;
      block(wall,0,foot-y,0,width,y+0.55-foot,0.28,grey);
    }
    frontage(173,10,11,152.83,4);
    frontage(173,11,12,152.83,4);
    frontage(173,12,0,152.83,4);
    frontage(213,0,1,154.15,4);
    frontage(213,1,2,154.15,4,true);
    frontage(213,3,4,154.15,4,true);
    frontage(398,5,0,158.17,5,true);
    frontage(398,0,1,158.17,5);
    frontage(398,1,2,158.17,5);
    frontage(398,2,3,158.17,5);
    const fountain=ground(79.9,109.2);
    ring(fountain,-1,2.55,1.64,2.55,stone);
    ring(fountain,0.64,2.17,0.05,0,0x75b7b2,"plain");
    ring(fountain,0.67,0.46,1.08,0.22,trim);
    ring(fountain,1.75,0.23,0.38,1.17,stone);
    const rosa=ground(143.1,54.8);
    ring(rosa,-1,1.69,1.68,1.69,grey);
    for(let i=0;i<8;i++) {
      const petal=adj(turn(rosa,i*pi/4),0,0.62,0.87);
      ring(petal,0,0.48,1.23,0.31,0x9c5452,"plain",8);
    }
    for(let j=0;j<3;j++) {
      const p=tr.pit.at(326+j*14);
      const shelter=adj(p,9.3);
      shelter.y=land.high(shelter.x,shelter.z);
      for(const x of [-1,1]) for(const f of [-4,0,4])
        block(shelter,x,-0.46,f,0.09,3.84,0.12,bronze,"plain");
      block(shelter,0,3.36,0,2.65,0.21,9.73,0x617b78,"plain");
      block(shelter,0,0.53,0,0.72,0.14,7.62,0x855840,"plain");
      for(const f of [-2,2]) block(shelter,0,-0.5,f,0.48,1.04,0.13,bronze,"plain");
    }
  }
  AP.arringo={setback,buildings,shops,build};
})();
