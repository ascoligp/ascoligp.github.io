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
  function churches(B,tr,{point,turn,block,panel,ring,windowArch,portal,pediment,oculus}) {
    const pale=0xfffaf0, shade=0xb3a99a, iron=0x46534c;
    const ashlar=(p,x,y,f,w,h,d,col=pale)=>block(p,x,y,f,w,h,d,col,"travertine");
    const wall=point(-232.5,157.4,20.63+setback,-pi/2-Math.atan(0.095));
    const bay=4.2, span=9*bay;
    ashlar(wall,1.35,-0.6,-0.2,span+2.7,13.63,0.5,0xe4ddcf);
    for(let i=-4;i<=2;i++) {
      const x=i*bay;
      AP.landmarks.arch(B,adj(wall,0,0,0.16),x,10.45,1.77,12.88,0.36,0.19,"travertine");
      if(i%2===0) {
        const slit=adj(wall,x,7.3,0.07);
        windowArch(slit,0.37,3.04,0x353639);
        for(let j=1;j<5;j++) panel(slit,0,j*0.63,0.02,0.74,0.04,iron);
      }
    }
    for(let i=0;i<=7;i++) {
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
      if(y>12) ashlar(wall,1.2,y,0,span+3.09,h,d*2,col);
      else {
        // Stop the string courses at the door reveal.
        ashlar(wall,-2.8,y,0,32.88,h,d*2,col);
        ashlar(wall,19.36,y,0,3.8,h,d*2,col);
      }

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

    // The last two arcade bays give way to a broad, flat portal bay.
    // In the aerial view its centre is about 11 m past the Baptistery.
    const musa=adj(wall,15.55,-0.04);
    for(const side of [-1,1]) {
      const strip=adj(musa,side*4.04);
      ashlar(strip,0,0,0.09,0.74,12.65,0.35);
      for(let j=-2;j<=2;j++) {
        ashlar(strip,j*0.14,1.52,0.27,0.093,9.3,0.1);
        ashlar(strip,j*0.14,10.82,0.29,0.135,0.26,0.18);
      }
      for(const [h,w] of [[10.66,0.84],[11.09,0.93],[11.26,1.02]])
        ashlar(strip,0,h,0.26,w,0.17,0.31);
    }
    const pipe=adj(wall,21.08,0,0.24);
    ring(pipe,-0.35,0.077,13.3,0.077,iron,"plain",8);

    // Gabled transept beyond the steps, with a round light and two grilles.
    const chapel=point(-204.77,157.24,17.09,-pi/2-Math.atan(0.095));
    ashlar(chapel,0,-0.6,-1.34,13.07,11.06,2.96);
    ashlar(chapel,0,-0.5,-1.34,13.24,0.78,3.23,shade);
    B.push("travertine",[at(chapel,-6.535,10.46,0.14),at(chapel,6.535,10.46,0.14),
      at(chapel,0,12.8,0.14)],pale,0.74,[0,0,2.18,0,1.09,0.39],[0,1,2]);
    for(const side of [-1,1]) {
      const line=(r,h,d)=>at(chapel,side*r,12.8-r*2.34/6.535+h,d);
      B.quad("travertine",line(0,0,0.31),line(6.7,0,0.31),line(6.7,0.18,0.31),line(0,0.18,0.31),pale,0.93,1.1,0.03);
      B.quad("coppi",line(0,0.18,0.31),line(6.7,0.18,0.31),line(6.7,0.18,-3),line(0,0.18,-3),0xffeadb,0.92,1.8,0.82);
      const vent=adj(chapel,side*1.14,0.68,0.16);
      panel(vent,0,0,0,1.42,1.04,0x231f1e);
      for(let j=-3;j<=3;j++) {
        panel(vent,j*0.17,0,0.02,0.033,1.04,iron);
        panel(vent,0,0.51+j*0.14,0.025,1.42,0.032,iron);
      }
    }
    oculus(adj(chapel,0,7.88,0.16),1.27,16);

    // Level paving under the free-standing stairs and the widened exit.
    for(const p of tr.nodes) if(p.s>3294 && p.s<3325) {
      const q=tr.point(p.i+1);
      for(const side of [-1,1]) B.quad("lastricato",
        at(p,side*p.w,-0.07),at(q,side*q.w,-0.07),at(q,side*(q.w+8),-0.07),
        at(p,side*(p.w+8),-0.07),0xe6d9c6,0.9,tr.ds/8,1,p.s/8);
    }

    // Porta della Musa. Square timber coffers surround the pedestrian leaf.
    const rise=1.28, door=adj(musa,0,rise);
    panel(door,0,0,0.14,2.54,3.96,0x271814);
    for(let i=0;i<6;i++) for(let j=0;j<9;j++) {
      if(i>0 && i<5 && j<6) continue;
      const x=(i-2.5)*0.41,y=j*0.437;
      block(door,x,y,0.16,0.39,0.42,0.06,0x69412a,"plain");
      panel(door,x,y+0.052,0.195,0.29,0.32,0x362017);
      panel(door,x,y+0.078,0.2,0.24,0.265,0x573220);
    }
    block(door,0,0,0.19,1.52,2.53,0.1,0x412519,"plain");
    panel(door,0,0.035,0.245,1.38,2.39,0x69391f);
    ring(adj(door,0.5,0.98,0.27),0,0.04,0.18,0.04,0xb28449,"plain",8);
    for(const side of [-1,1]) {
      const jamb=adj(door,side*1.54);
      ashlar(jamb,0,0,0.19,0.58,4.35,0.5);
      for(let j=-1;j<=1;j++) ashlar(jamb,j*0.145,0.23,0.44,0.095,3.29,0.11);
      for(const [y,h,w] of [[0,0.25,0.65],[3.52,0.09,0.62],[3.61,0.25,0.68],[3.86,0.12,0.76]])
        ashlar(jamb,0,y,0.32,w,h,0.47);
      for(let j=0;j<8;j++) {
        const bud=adj(jamb,side*0.34,0.23+j*0.47,0.31);
        ring(bud,0,0.055,0.13,0.135,shade,"travertine",6);
        ring(bud,0.13,0.135,0.17,0.035,pale,"travertine",6);
      }
    }
    for(const [y,w,h,d] of [[3.94,3.72,0.11,0.54],[4.05,3.64,0.33,0.43],[4.38,3.96,0.1,0.57],[4.48,4.16,0.1,0.67]])
      ashlar(door,0,y,d/2,w,h,d);

    // Rounded stone mouldings, a pale tympanum and a carved outer band.
    const arc=(i,r,f)=>at(door,r*Math.cos(i*pi/32),4.58+r*Math.sin(i*pi/32),f);
    const moulding=[[1.24,0.16],[1.3,0.38],[1.39,0.41],[1.44,0.33],
      [1.51,0.47],[1.77,0.47],[1.86,0.59],[1.98,0.59],[1.98,0.04]];
    for(let i=0;i<32;i++) {
      B.push("plain",[arc(i,1.24,0.16),arc(i+1,1.24,0.16),arc(0,0,0.16)],
        0xe7ded1,0.84,[0,0,1,0,0,1],[0,1,2]);
      for(let j=1;j<moulding.length;j++) {
        const a=moulding[j-1], b=moulding[j];
        B.quad("travertine",arc(i,...a),arc(i+1,...a),arc(i+1,...b),arc(i,...b),
          pale,[0,0.59,1,0.54,0.9,0.58,0.95,1,0.55][j],0.032,0.024);
      }
      const bud=arc(i+0.5,1.64,0.48);
      ring(point(...bud),-0.08,0.053,0.15,0.11,pale,"travertine",6);
    }

    // Leaded bifora, central shaft and circular tracery above the keystone.
    const light=adj(musa,0,8.05,0.075);
    for(const side of [-1,1]) {
      const pane=adj(light,side*0.47);
      windowArch(pane,0.404,2.15,0x344452);
      for(let j=1;j<=9;j++) panel(pane,0,j*0.235,0.01,0.81,0.018,0x161e23);
      for(const x of [-0.2,0,0.2]) panel(pane,x,0,0.012,0.018,2.21,0x161e23);
    }
    ring(adj(light,0,0,0.17),0,0.106,2.03,0.082,pale,"travertine",10);
    for(const y of [0,1.02,2.03]) ring(adj(light,0,0,0.17),y,0.136,0.1,0.151,pale,"travertine",10);
    oculus(adj(light,0,2.77,0.085),0.29,6);
    AP.landmarks.arch(B,adj(musa,0,0,0.19),0,10.36,1.53,12.69,0.29,0.105,"travertine");
    for(const side of [-1,1]) ashlar(musa,side*1.77,8.02,0.19,0.48,2.34,0.29);

    // Two straight flights parallel to the wall. Neither the treads nor the
    // balustrade follow the racing line. All dimensions are local metres.
    const landing=2.18, run=2.24, depth=1.56, rail=depth-0.135;
    ashlar(musa,0,-0.38,depth/2,2*landing,rise+0.38,depth,0xd7cbb7);
    function railSpan(a,b,low,high,count) {
      const edge=(x,y,d)=>at(musa,x,y,rail+d);
      for(const [base,top,w,col] of [[0,0.14,0.109,shade],[0.83,0.94,0.13,pale]]) {
        const line=(h,d)=>[edge(a,low+h,d),edge(b,high+h,d)];
        const [u,v]=line(base,w), [r,s]=line(top,w), [m,n]=line(top,-w), [f,g]=line(base,-w);
        B.quad("travertine",u,v,s,r,col,0.8,Math.abs(b-a)/6,0.02);
        B.quad("travertine",f,g,n,m,col,0.7,Math.abs(b-a)/6,0.02);
        B.quad("travertine",r,s,n,m,col,1,Math.abs(b-a)/6,0.04);
        B.quad("plain",u,v,g,f,shade,0.63);
      }
      for(let i=0;i<count;i++) {
        const t=(i+0.5)/count;
        const spindle=adj(musa,AP.lerp(a,b,t),AP.lerp(low,high,t),rail);
        const profile=[[0.08,0.074],[0.22,0.093],[0.43,0.045],[0.59,0.092],[0.76,0.052],[0.89,0.076]];
        for(let j=1;j<profile.length;j++) {
          const [y,r]=profile[j-1], [top,r2]=profile[j];
          ring(spindle,y,r,top-y,r2,pale,"travertine",6);
        }
      }
    }
    railSpan(-landing,landing,rise,rise,17);
    for(const side of [-1,1]) {
      for(let i=0;i<8;i++) {
        const x=side*(landing+run*(i+0.5)/8), h=rise*(8-i)/8;
        ashlar(musa,x,-0.38,0.71,run/8,h+0.334,1.42,0xd7cbb7);
        ashlar(musa,x+side*0.015,h-0.046,0.71,run/8+0.03,0.046,1.42);
      }
      const a=side*landing, b=side*(landing+run);
      const base=(x,y)=>at(musa,x,y,depth-0.03);
      B.quad("travertine",base(a,-0.38),base(b,-0.38),base(b,0.1),base(a,rise+0.1),shade,0.84,run/6,rise/6);
      railSpan(a,b,rise,0,8);
      for(const [x,y] of [[a,rise],[b,0]]) {
        ashlar(musa,x,-0.28,rail,0.24,y+1.23,0.262);
        ashlar(musa,x,y+0.95,rail,0.3,0.075,0.27,shade);
      }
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

  function materials(mk) {
    // Keep the fine ironwork in a cutout, shared by the bays and gate leaves.
    mk("corsoIron",AP.geometry.tex(768,512,(c,w,h)=>{
      c.strokeStyle=c.fillStyle="#22312c";
      const line=(x,y,u,v,t)=>{
        c.lineWidth=t;
        c.beginPath(); c.moveTo(x,y); c.lineTo(u,v); c.stroke();
      };
      for(let x=0;x<=w;x+=32) {
        const y=49-28*Math.sin(pi*x/w);
        line(x,y,x,h,5);
        c.beginPath(); c.moveTo(x,y-18); c.lineTo(x-7,y);
        c.lineTo(x,y+9); c.lineTo(x+7,y); c.fill();
        for(const v of [102,428]) for(const s of [-1,1]) {
          c.beginPath(); c.arc(x+16,v+s*13,13,0,2*pi); c.lineWidth=4; c.stroke();
        }
      }
      for(const y of [71,133,396,460,504]) line(0,y,w,y,7);
      for(let x=0;x<w;x+=192) for(const s of [-1,1]) {
        c.beginPath(); c.moveTo(x+96,268);
        c.bezierCurveTo(x+96+s*90,262,x+96+s*115,149,x+96+s*60,160);
        c.bezierCurveTo(x+96+s*30,168,x+96+s*58,213,x+96+s*74,184);
        c.lineWidth=6; c.stroke();
        line(x+96,268,x+96+s*19,290,5);
        line(x+96+s*19,290,x+96,320,5);
      }
    },false),{alphaTest:0.31});

    mk("lawn",AP.geometry.tex(128,128,c=>{
      c.fillStyle="#697f43";
      c.fillRect(0,0,128,128);
      // Local seed keeps the rest of the city planting deterministic.
      let seed=139;
      for(let i=0;i<4700;i++) {
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        c.fillStyle=i%2 ? "#29412471" : "#c2ba6345";
        c.fillRect(seed&127,(seed>>8)&127,1+(seed>>16&3),1+(seed>>20&3));
      }
    }));
    // Eight bands of glazed tile, one selected per riser.
    mk("leopardi",AP.geometry.tex(256,512,c=>{
      const glaze=["#204a82","#d69239","#1f8883","#b54c32","#4c729d"];
      for(let j=0;j<8;j++) for(let i=0;i<4;i++) {
        c.save(); c.translate(32+i*64,32+j*64);
        c.fillStyle="#ddcfb3"; c.fillRect(-32,-32,64,64);
        c.fillStyle=j%3 ? "#fff7e2" : glaze[j%5]; c.fillRect(-30,-30,60,60);
        c.fillStyle=j%3 ? glaze[j%5] : "#fff3d4";
        for(let k=0;k<4;k++) {
          c.rotate(pi/2);
          c.beginPath(); c.moveTo(0,0);
          c.quadraticCurveTo(-22,-14,0,-29); c.quadraticCurveTo(22,-14,0,0); c.fill();
          c.fillRect(19,19,10,10);
        }
        c.fillStyle=glaze[(j+1)%5]; c.rotate(pi/4); c.fillRect(-9,-9,18,18);
        c.restore();
      }
    }));
  }

  function chamber(B,{point,turn,block,ring,pediment,triangle}) {
    const p=point(-90.56,157.26,-3.63,pi/2-0.0447);
    const cream=0xfffaeb, iron=0x293832;
    const stone=(x,y,f,w,h,d,col=cream)=>block(p,x,y,f,w,h,d,col,"travertine");
    const grille=(q,w,h)=>B.quad("corsoIron",at(q,-w/2),at(q,w/2),at(q,w/2,h),at(q,-w/2,h));
    block(p,0,-2,-9,3.8,2,20.8,0xeadcc6,"lastricato");
    AP.landmarks.arch(B,p,0,3.24,1.48,5.17,1.08,0.38,"travertine");
    // Wrought-iron fanlight under the vaulted soffit.
    const spoke=(a,r)=>at(p,r*Math.cos(a),3.24+r*Math.sin(a),0.17);
    for(let j=0;j<18;j++) {
      const t=pi*j/18, u=pi*(j+1)/18;
      B.quad("plain",spoke(t,1.15),spoke(u,1.15),spoke(u,1.2),spoke(t,1.2),iron);
      B.quad("plain",spoke(t,1.15),spoke(t+0.03,1.15),spoke(u,1.49),spoke(u-0.03,1.49),iron);
    }
    for(const s of [-1,1]) {
      stone(s*2.08,-2,0,1.2,7.17,1.08);
      block(p,s*4.3,-2,0,3.25,6.86,0.65,0xfffaec,"intonaco");
      stone(s*4.3,-1,0,3.26,1.46,0.8);
      stone(s*4.3,4.78,0,3.42,0.22,0.9);
      const shaft=adj(p,s*2.04,0,0.57);
      ring(shaft,0,0.44,0.49,0.33,cream);
      ring(shaft,0.49,0.32,3.92,0.27,cream);
      for(let j=0;j<7;j++) stone(s*2.04,0.67+j*0.52,0.5,1.03,0.32,0.92);
      for(const x of [2.91,5.73]) for(let j=0;j<11;j++)
        stone(s*x,j*0.427,0.32,j%2?0.46:0.67,0.402,0.17);
      ring(shaft,4.34,0.28,0.26,0.45,cream);
      stone(s*2.04,4.59,0.6,0.95,0.19,0.97);
      for(const dx of [-0.31,0.31]) stone(s*2.04+dx,4.34,1,0.19,0.26,0.19);
      grille(turn(adj(p,s*1.38,0,-0.79),s*1.51),1.51,3.25);
      const span=((s>0?21.4:25.04)-6)/3;
      for(let j=0;j<=3;j++) {
        const x=s*(6+j*span);
        if(j<3) {
          const mid=x+s*span/2;
          stone(mid,-2,0,span,2.52,0.52);
          stone(mid,0.52,0,span,0.15,0.67);
          grille(adj(p,mid,0.67),span-0.62,3.86);
          for(const y of [0.71,3.99]) block(p,mid,y,0,span,0.055,0.09,iron,"plain");
        }
        if(j===3) continue;
        stone(x,-1,0,0.69,5.52,0.72);
        for(let k=0;k<10;k++) stone(x,0.49+0.4*k,0,0.76,0.365,0.79);
        stone(x,4.49,0,0.96,0.18,0.99);
        const urn=adj(p,x);
        ring(urn,4.66,0.18,0.34,0.39,cream,"stone",10);
        ring(urn,5,0.39,0.14,0.23,cream,"stone",10);
      }
    }
    stone(-4.3,2.25,0.39,1.28,0.6,0.1,0xcbc4b8);
    for(const x of [-2,0,2]) {
      stone(x,4.78,0.79,0.4,0.34,0.75);
      stone(x,5.04,0.92,0.52,0.21,1);
    }
    stone(0,5.17,0.48,5.56,0.32,2.04);
    stone(0,5.49,0,5.18,1.42,0.72);
    for(let i=-9;i<=9;i++) {
      const q=adj(p,i*0.28,0,1.26);
      ring(q,5.49,0.115,0.35,0.064,cream,"stone",6);
      ring(q,5.84,0.064,0.24,0.11,cream,"stone",6);
    }
    stone(0,6.08,1.26,5.58,0.16,0.39);
    stone(0,6.24,0.45,1.64,0.99,0.61);
    for(const s of [-1,1]) {
      triangle(at(p,s*0.38,7.14,0.79),at(p,s*0.32,6.59,0.79),at(p,0,6.38,0.79),0xb59d80);
      triangle(at(p,s*0.38,7.14,0.79),at(p,0,6.38,0.79),at(p,0,7.14,0.79),0xb59d80);
      stone(s*0.17,6.74,0.81,0.14,0.25,0.07);
    }
    pediment(adj(p,0,7.33,0.6),2.27,0.61);
  }

  // Scalinata Leopardi reaches the same upper street as the gardens.
  const stairFoot=156.16, stairRise=0.15, stairCount=52;
  const landingLevel=stairFoot+stairRise*stairCount;
  // Surveyed bends of Via Vecchi, with intermediate levels estimated
  // from the stair landing, the fall of Via Dante and the eastern junction.
  const vecchi=[
    [-167,30.73,156.98],[-142.6,38.46,159.1],[-113.1,47.8,159.65],[-90.1,56.9,160.05],
    [-71.1,63.2,160.4],[-52.8,60.9,161.5],[-22,55.3,163.5],
    [-9,53,landingLevel],[7,53.5,landingLevel],[25.3,55.5,landingLevel],
    [42.9,58.1,163.2],[87.6,60.5,159.6],[119,62,155.7],[148,62,149.5],
  ];
  function terrace(pit) {
    // At a given easting the two streets enclose a single section.
    // Store it once per terrain column, including the curved east wall.
    const edge=[];
    for(let s=119;s<=456;s++) {
      const p=pit.at(s);
      edge.push([p.x,p.z,p.y,s,p.dx]);
    }
    function sample(line,x) {
      let i=1;
      while(i<line.length-1 && line[i][0]<x) i++;
      const a=line[i-1], b=line[i];
      const f=AP.clamp((x-a[0])/(b[0]-a[0]),0,1);
      return a.map((v,k)=>AP.lerp(v,b[k],f));
    }
    const columns=new Map();
    function section(x) {
      if(!columns.has(x)) {
        const [,street,height]=sample(vecchi,x);
        const [,lane,base,s,dx]=sample(edge,x);
        // Keep the side street at Via San Germano open to the lower lane.
        const garden=AP.smooth((s-185)/18)*AP.smooth((291-s)/18)+
          AP.smooth((s-365)/20)*AP.smooth((450-s)/20);
        const lip=base+Math.min(3.45,Math.max(0,height-base-0.45))*garden;
        columns.set(x,{street,height,lane,base,dx,lip});
      }
      return columns.get(x);
    }
    function grade(x,z,y) {
      const {street,height,lane,base,dx,lip}=section(x);
      const d=(lane-z)*dx;
      if(d<9) return y;
      const north=AP.smooth((z-12)/25);
      const fade=AP.smooth((x+162)/42)*AP.smooth((148-x)/17);
      const t=AP.clamp((z-street-4)/Math.max(1,lane-street-4-16/dx),0,1);
      const bed=AP.lerp(height-0.09,lip-0.16,t);
      const level=AP.lerp(base-0.48,bed,AP.smooth((d-9)/7));
      const ground=AP.lerp(y,level,north*fade);
      // The first ramp is narrow. Its side streets and the pit apron
      // must stay below it even where the DEM grid straddles the corner.
      if(x>=-110) return ground;
      const weight=AP.smooth((-110-x)/10)*AP.smooth((x+163)/9)*AP.smooth((11-Math.abs(z-street))/6);
      return AP.lerp(ground,height-0.16,weight);
    }
    const upper=(x,z)=>x> -145 && x<143 && z>=28 && z<124 && z<section(x).lane-12;
    function streetLevel(x,z,y) {
      if(x< -167 || x> -109 || z<24 || z>56) return y;
      const {height,street}=section(x);
      const ramp=AP.smooth((x+167)/1.5)*AP.smooth((-109-x)/7);
      return AP.lerp(y,height,ramp*AP.smooth((7-Math.abs(z-street))/3));
    }
    return {grade,upper,section,streetLevel};
  }

  function leopardi(B,{point,block,ring}) {
    // OSM 54990921 runs south between the corner buildings. Preserve a
    // service passage on the east and reconnect the top to Via Vecchi.
    const p=point(2.42,stairFoot,7.06,Math.atan2(17.5,0.6));
    const cream=0xfff7e5, rise=stairRise, landing=1.04, tread=(Math.hypot(17.5,0.6)-3*landing)/stairCount;
    const half=1.46;
    block(p,0,-2,1.1,4,2,2.21,cream,"lastricato");
    function flight(a,b,y,h) {
      for(const s of [-1,1]) {
        const v=(x,t,d=0)=>at(p,s*x,(t?h:y)+d,t?b:a);
        for(const x of [half,half+0.31])
          B.quad("travertine",at(p,s*x,-2,a),at(p,s*x,-2,b),v(x,1,0.7),v(x,0,0.7),0xe7d9c0,0.89,(b-a)/4,2);
        B.quad("travertine",v(half,0,0.7),v(half,1,0.7),v(half+0.31,1,0.7),v(half+0.31,0,0.7),cream);
        B.quad("plain",v(half,0,0.7),v(half,1,0.7),v(half,1,0.75),v(half,0,0.75),0x554d47);
        block(p,s*(half+0.15),-2,a,0.4,y+2.86,0.36,cream,"travertine");
        block(p,s*(half+0.15),y+0.86,a,0.48,0.085,0.44,cream);
      }
    }
    let f=0, y=0;
    for(let j=0;j<stairCount;j++) {
      if(j%13===0) {
        if(j) {
          flight(f,f+landing,y,y);
          block(p,0,y-0.16,f+landing/2,2*half,0.16,landing,cream,"lastricato");
          f+=landing;
        }
        flight(f,f+13*tread,y,y+13*rise);
      }
      const row=j%8;
      B.push("leopardi",[at(p,-half,y,f),at(p,half,y,f),at(p,half,y+rise,f),at(p,-half,y+rise,f)],
        0xffffff,1,[0,(row+0.02)/8,4,(row+0.02)/8,4,(row+0.98)/8,0,(row+0.98)/8],[0,1,2,0,2,3]);
      y+=rise;
      B.quad("travertine",at(p,-half,y,f),at(p,half,y,f),at(p,half,y,f+tread),at(p,-half,y,f+tread),cream,1,1,0.11);
      f+=tread;
    }
    // Side terrace on the west, open balustrade above its retaining wall.
    block(p,3.44,-2,8.52,3.32,5.91,3.14,cream,"travertine");
    block(p,3.44,4.69,7,3.37,0.13,0.31,cream);
    for(let k=0;k<11;k++) {
      const q=adj(p,1.92+k*0.305,3.91,7);
      ring(q,0,0.095,0.35,0.05,cream,"stone",6);
      ring(q,0.35,0.05,0.43,0.101,cream,"stone",6);
    }
    // The existing street surface takes over at z=38, level with the walk.
    let prev=[at(p,-1.77,y,f),at(p,1.77,y,f)];
    for(const [x,z] of [[3.09,26],[4.4,31.3],[6.48,38]]) {
      const next=[[x+1.77,landingLevel,z],[x-1.77,landingLevel,z]];
      B.quad("lastricato",...prev,next[1],next[0],cream,1,1,(z-prev[0][2])/3);
      for(const i of [0,1]) {
        const low=([x,,z])=>[x,154,z];
        B.quad("travertine",low(prev[i]),low(next[i]),next[i],prev[i],0xdbceb6,0.86,2,2);
      }
      prev=next;
    }
  }

  // From the Via Dante turn to the west stand of the Campo dei Giochi.
  // Local right is positive on the pit centreline. Use real wall edges
  // for the buildings and sample the slope for each run of pavement.
  function avenue(B,land,osm,tr,kit) {
    const {point,turn,block,panel,ring,sign,windowArch,oculus,portal,cross,gable,facade}=kit;
    const metal=0x343b3c, glass=0x35414a, cream=0xfff1d8, stone=0xefe3cd;
    const pit=tr.pit;
    function edge(id,i,y) {
      const poly=osm.buildings[id][2], [x,z]=poly[i], [u,v]=poly[(i+1)%poly.length];
      const p=point((x+u)/2,y,(z+v)/2,Math.atan2(v-z,u-x)+pi/2);
      p.width=Math.hypot(u-x,v-z);
      return p;
    }
    // Shaded loggias, railings and retractable striped awnings.
    function balcony(p,w,awning) {
      block(p,0,-0.16,0.42,w,0.16,1.08,cream,"plain");
      B.quad("plain",at(p,-w/2,-0.16,0),at(p,w/2,-0.16,0),
        at(p,w/2,-0.16,0.96),at(p,-w/2,-0.16,0.96),0x897565);
      B.quad("grille",at(p,-w/2,0,0.9),at(p,w/2,0,0.9),
        at(p,w/2,0.87,0.9),at(p,-w/2,0.87,0.9),metal,1,w);
      block(p,0,0.87,0.9,w,0.065,0.08,metal,"plain");
      for(const s of [-1,1]) {
        block(p,s*w/2,0.87,0.45,0.06,0.065,0.94,metal,"plain");
        block(p,s*w/2,0,0.9,0.06,0.9,0.06,metal,"plain");
      }
      if(awning) for(let j=0;j<9;j++) {
        const a=w*(j/9-0.5), b=a+w/9;
        B.quad("plain",at(p,a,2.38),at(p,b,2.38),at(p,b,1.69,1.07),at(p,a,1.69,1.07),
          j%2 ? 0xb49769 : 0xf5ebca);
      }
    }
    const dante=edge(147,3,155);
    block(dante,0,-2.5,0.12,dante.width,18.55,0.38,0xffdb94,"intonaco");
    for(let i=0;i<11;i++) {
      const x=(i-5)*3.84, base=pit.at(70-x).y-155;
      panel(dante,x,base,0.34,3.38,3.74-base,AP.geometry.pane(glass,adj(dante,x,base)));
      panel(dante,x,base,0.37,0.11,3.74-base,metal);
      block(dante,x,3.73,0.53,3.56,0.16,0.56,cream,"plain");
      for(let j=0;j<4;j++) {
        const y=4.18+j*2.9;
        panel(dante,x,y,0.34,1.68,2.19,cream);
        panel(dante,x,y,0.36,1.39,2.04,AP.geometry.pane(glass,adj(dante,x,y)));
        panel(dante,x,y+1.55,0.38,1.39,0.49,0x76513b);
        if((i+j)%3) balcony(adj(dante,x,y,0.38),2.52,(i+j)%4===1);
      }
    }
    block(dante,0,15.92,0.31,dante.width+0.28,0.28,0.92,cream);
    const corner=edge(147,0,155);
    facade(adj(corner,0,4.24,0.12),corner.width-0.7,4,6,2.9,glass);
    for(let i=-2;i<=2;i++) panel(corner,i*3.93,-1.23,0.12,3.54,4.8,glass);
    for(const y of [3.71,15.92]) block(corner,0,y,0.17,corner.width,0.22,0.58,cream);
    // Via Vecchi. The plinth follows the climb but windows, balconies
    // and shutter boxes stay horizontal in each bay.
    const sideWalls=[edge(149,1,157),edge(147,2,157)];
    for(const [side,p] of sideWalls.entries()) {
      const n=side ? 5 : 7;
      const bay=p.width/n;
      for(let j=0;j<n;j++) {
        const q=adj(p,(j-(n-1)/2)*bay);
        const base=land.terrace.section(q.x).height-q.y;
        block(q,0,-2,0.07,bay,5.3,0.19,side?0xf9db99:cream,"travertine");
        if(base<1.6) panel(q,0,base+0.38,0.19,1.81,1.64-base,glass);
        for(let i=0;i<3;i++) {
          const y=3.56+i*3.13;
          panel(q,0,y,0.06,1.66,2.14,cream);
          panel(q,0,y+0.09,0.09,1.46,1.92,glass);
          panel(q,0,y+1.06,0.13,1.49,0.99,0x76513b);
          if(j%3===1 || j===n-1) balcony(adj(q,0,y+0.13,0.13),2.72,(j+i)%3===0);
        }
      }
      for(const y of [3.3,6.43,9.56,12.69]) block(p,0,y,0.14,p.width,0.13,0.33,cream);
    }
    // Red no-entry sign on the yellow corner, facing Via Dante.
    const disc=adj(dante,21.33,4.78,0.89);
    block(disc,0,-0.05,-0.39,0.09,0.09,0.83,metal,"plain");
    const rim=i=>at(disc,0.39*Math.cos(i*pi/10),0.39*Math.sin(i*pi/10));
    for(let i=0;i<20;i++) B.push("plain",[at(disc),rim(i),rim(i+1)],0xc93225,1,[0,0,0,0,0,0],[0,1,2]);
    panel(disc,0,-0.07,0.016,0.59,0.14,0xffffff);
    const palace=edge(107,14,155);
    for(const x of [-4,0,4]) {
      windowArch(adj(palace,x,4.28,0.14),0.56,1.56);
      if(x) windowArch(adj(palace,x,0.75,0.14),0.54,1.58);
    }
    portal(adj(palace,0,-0.36,0.12),2.02,2.66);
    block(palace,0,3.56,0.13,palace.width,0.13,0.33,cream);
    for(const i of [0,1,2]) {
      const w=edge(353,i,158.1);
      facade(adj(w,0,0.57,0.08),w.width-0.4,3,4,3,glass);
      for(let j=0;j<4;j++) block(w,0,j*3,0.11,w.width,0.31,0.34,cream);
    }
    const north=edge(353,2,158.1);
    for(const j of [0,1,2]) balcony(adj(north,-4.1,j*3+0.46,0.26),4.4,false);
    // Parking pavilion and poster frames facing the end of Via Dante.
    const parking=edge(150,3,153.3);
    block(parking,0,-2,0.5,11.44,5.45,2,cream,"intonaco");
    block(parking,0,3.45,0.65,11.86,0.27,2.59,stone);
    for(let i=-2;i<=2;i++) panel(parking,i*2.11,-0.1,1.53,1.84,3.26,glass);
    sign(adj(parking,0,2.57,1.63),"P",1.14,1.08);
    for(let j=0;j<6;j++) {
      const f=adj(parking,6.52+j*1.52,0,1.4);
      block(f,0,-5,0,1.54,8.17,0.21,metal,"plain");
      panel(f,0,0.47,0.12,1.39,2.48,cream);
      panel(f,0,1.28,0.14,1.32,1.51,[0x85352c,0x476471,0xd18d37][j%3]);
      for(let i=0;i<3;i++) panel(f,0,0.73+i*0.16,0.14,1.03,0.05,metal);
    }
    // Opposite the apartment terraces, the former seminary looks
    // through the cedars onto San Vittore.
    const college=edge(532,9,155.55);
    facade(adj(college,0,4.32,0.13),college.width-0.9,2,13,3.55,glass);
    for(let i=-6;i<=6;i++) windowArch(adj(college,i*4.04,0.44,0.14),0.79,2.25);
    for(const y of [0,3.76,10.96,11.47]) block(college,0,y,0.13,college.width+0.24,0.24,0.54,cream);
    for(const i of [0,1,2]) {
      const villa=edge(540,i,152.32+land.lifts.get(540));
      facade(adj(villa,0,0.53,0.12),villa.width-0.18,2,3,3.38,0x51382b);
      block(villa,0,6.85,0,villa.width+0.68,0.24,0.86,cream);
    }
    // West front of San Vittore. Its truncated campanile is on the
    // viewer's left, with a square loggia open through to the sky.
    const church=point(138.7,154.12,123.44,pi+0.097);
    const ashlar=(p,x,y,f,w,h,d)=>block(p,x,y,f,w,h,d,0xfffaf3,"travertine");
    ashlar(church,0,-8,0,18,19.74,28.6);
    gable(church,18,28.6,11.74,3.22);
    const face=adj(church,0,0,14.31);
    block(face,0,-6.03,3.54,19.5,6,7.23,stone,"lastricato");
    for(const s of [-1,1]) {
      block(face,6.1*s,-0.04,5.88,6.37,0.52,1.36,stone);
      block(face,6.1*s,0.48,5.88,6.49,0.09,1.48,cream);
      block(face,6.1*s,0.57,5.88,6.07,0.69,1.23,0x597346,"plain");
    }
    ashlar(face,0,-3,0,18.18,3.48,0.21);
    ashlar(face,0,7.61,0,18.12,0.18,0.31);
    portal(adj(face,0,0.46,0.12),2.64,3.46);
    oculus(adj(face,0,10.37,0.08),1.49,14);
    for(let j=0;j<4;j++) ashlar(face,0,0.12*j,0.92-0.21*j,4.5-0.12*j,0.12,1.47-0.3*j);
    const tower=adj(face,8.67,0,-2.44);
    ashlar(tower,0,-7,0,5.31,20.86,5.38);
    for(const s of [-1,1]) ashlar(tower,2.22*s,13.86,0,0.87,2.79,5.38);
    block(tower,0,16.65,0,5.84,0.22,5.86,0x674832,"plain");
    gable(tower,5.37,5.54,16.87,0.57);
    cross(adj(tower,0,17.44));
    for(const s of [-1,1]) {
      const side=turn(adj(church,s*9.04),s*pi/2);
      for(let j=-2;j<=2;j++) {
        windowArch(adj(side,5*j,7.43,0.04),0.46,1.8);
        ashlar(side,5*j+2.35,-4,0,0.48,15.69,0.49);
      }
      ashlar(side,0,11.4,0,28.8,0.32,0.6);
    }
    // Continuous ribbons follow the grade, even on the downhill curve.
    function verge(side,start,end,r,h,rail=false) {
      const pos=(s,d,y)=>at(pit.at(s),side*d,y);
      for(let s=start;s<end;s+=3) {
        const t=Math.min(end,s+3);
        const strip=(mat,a,b,u,v,tint,repeat=1)=>
          B.quad(mat,pos(s,a,u),pos(t,a,u),pos(t,b,v),pos(s,b,v),tint,1,(t-s)/repeat,Math.hypot(a-b,u-v)/repeat);
        strip("lastricato",4.03,r+0.38,0,0,stone,3);
        strip("stone",r+0.38,r+0.38,0,-7,stone,5);
        if(!h) continue;
        strip("travertine",r,r,-4,h,stone,4);
        strip("stone",r-0.07,r+0.48,h,h,cream,2);
        strip("stone",r+0.48,r+0.48,h,-4,stone,5);
        strip("plain",r-0.07,r-0.07,h-0.15,h,0xd5ccbc);
        if(rail) {
          strip("grille",r+0.18,r+0.18,h,h+1.54,metal,1.6);
          strip("plain",r+0.18,r+0.18,h+1.45,h+1.55,metal);
          block(pit.at(s),side*(r+0.18),h,0,0.095,1.63,0.095,metal,"plain");
        }
      }
      if(h) for(const s of [start,end])
        block(pit.at(s),side*(r+0.2),-4,0,0.58,4+h,0.18,cream);
    }
    // The DEM grid is coarser than the pavement. Join the coping to the
    // first full row of lawn with a planted strip and close both returns.
    function garden(start,end,r) {
      function section(s) {
        const p=pit.at(s);
        const top=land.terrace.section(adj(p,-r).x).lip;
        const h=Math.max(0.52,top-p.y);
        const back=adj(p,-18);
        return {
          foot:at(p,-r,-2), lip:at(p,-r,h), cap:at(p,-r-0.44,h),
          soil:at(p,-r-0.44,h-0.13), back:at(back,0,land.high(back.x,back.z)-back.y-0.02),
          rail:at(p,-r-0.21,h), head:at(p,-r-0.21,h+1.08),
          coping:at(p,-r+0.07,h-0.17), edge:at(p,-r+0.07,h),
          hedge:at(p,-r-0.81,h+0.56), inner:at(p,-r-1.6,h+0.49),
          root:at(p,-r-1.6,h-0.19), p,h
        };
      }
      function post({p,h}) {
        block(p,-r-0.21,h,0,0.085,1.14,0.085,metal,"plain");
      }
      let a=section(start);
      for(let s=start;s<end;s+=3) {
        const b=section(Math.min(end,s+3));
        post(a);
        B.quad("travertine",a.foot,b.foot,b.lip,a.lip,stone,0.95,0.75,(a.h+2)/4);
        B.quad("stone",a.coping,b.coping,b.edge,a.edge,cream,1,1,0.09);
        B.quad("stone",a.edge,b.edge,b.cap,a.cap,cream,1,1,0.18);
        B.quad("stone",a.cap,b.cap,b.soil,a.soil,stone,1,1,0.08);
        B.quad("grille",a.rail,b.rail,b.head,a.head,metal,1,2);
        B.quad("lawn",a.soil,b.soil,b.back,a.back,0xe2e1cd,1,0.78,3);
        B.quad("lawn",a.soil,b.soil,b.hedge,a.hedge,0x829e77,1,1,0.33);
        B.quad("lawn",a.hedge,b.hedge,b.inner,a.inner,0xc0cf9f,1,1,0.29);
        B.quad("lawn",a.inner,b.inner,b.root,a.root,0x748665,1,1,0.33);
        if(s===start || s+3>=end) {
          const e=s===start ? a : b;
          const down=([x,,z])=>[x,e.foot[1],z];
          B.quad("stone",e.foot,down(e.cap),e.cap,e.lip,stone,0.91,0.15,1);
          B.quad("travertine",down(e.soil),down(e.back),e.back,e.soil,stone,0.91,3,1);
          B.quad("lawn",e.soil,e.hedge,e.inner,e.root,0x829e77);
        }
        a=b;
      }
      post(a);
    }
    verge(-1,46,99,7,0);
    verge(1,63,118,6.8,0);
    verge(-1,119,189,6.3,0);
    verge(-1,189,273,6,0);
    garden(189,273,6);
    verge(-1,273,331,5.7,0);
    verge(1,271,315,6.1,0.83,true);
    verge(1,315,400,7.8,0);
    verge(-1,333,382,6.2,0);
    verge(-1,382,435,5.27,0);
    garden(382,435,5.27);
    verge(1,400,465,6.3,2.09,true);
    verge(1,465,471,6.3,0.76,true);
    verge(1,471,481,6.3,0);
    verge(1,481,487,6.3,0.76,true);
    const gate=turn(adj(pit.at(476),6.51),-pi/2);
    for(const side of [-1,1]) {
      block(gate,side*5,-1,0,0.81,5.17,0.81,cream,"travertine");
      block(gate,side*5,4.17,0,1.02,0.22,1.02,cream);
      ring(adj(gate,side*5),4.39,0.4,0.58,0.15,cream);
    }
    block(gate,0,-2,-3.3,9.3,1.98,7,stone,"lastricato");
    for(let j=-5;j<=5;j++) block(gate,j*0.84,0.02,0,0.82,2.7,0.12,0x964e31,"plain");
    B.quad("grille",at(gate,-4.6,2.72),at(gate,4.6,2.72),at(gate,4.6,3.8),at(gate,-4.6,3.8),metal,1,6);
    for(const h of [0.07,2.68,3.8]) block(gate,0,h,0,9.32,0.09,0.18,metal,"plain");
    sign(adj(gate,0,1.15,0.12),"CAMPO SQUARCIA",6.2,0.91);
    // Two suspended lanterns on a bent steel mast. Sweep a hexagonal
    // section through the bend instead of stacking upright cylinders.
    function lamp(s,side) {
      const p=pit.at(s), x=side*5.02;
      const path=[[0,-1.7],[0,0],[0.12,1.86],[0.48,3.61],[1.06,5.2],[1.81,6.57],[2.6,7.59]];
      function vertex(i,j) {
        const [u,h]=path[i], a=j*pi/3, r=0.094-0.006*i;
        return at(p,x-side*u+r*Math.cos(a),h,r*Math.sin(a));
      }
      for(let i=1;i<path.length;i++) for(let j=0;j<6;j++)
        B.quad("plain",vertex(i-1,j),vertex(i-1,j+1),vertex(i,j+1),vertex(i,j),metal,0.8+0.16*Math.sin(j));
      for(const [u,y] of [[2.74,7.11],[-0.22,4.27]]) {
        const shade=adj(p,x-side*u,y);
        block(shade,side*(u>0?0.31:-0.48),0,0,1.21,0.075,0.08,metal,"plain");
        ring(shade,-0.36,0.04,0.36,0.04,metal,"plain",6);
        ring(shade,-0.56,0.41,0.24,0.14,metal,"plain",8);
        ring(shade,-0.62,0.31,0.06,0.36,AP.geometry.lit(0xffedc4),"plain",8);
      }
    }
    for(const s of [58,82,125,155,185,215,245,273,327,353,379,404,429,453,481]) lamp(s,-1);
    for(const s of [103,289,342,368,396,419,444,464]) lamp(s,1);
  }

  function build(B,land,osm,tr,kit) {
    avenue(B,land,osm,tr,kit);
    churches(B,tr,kit);
    chamber(B,kit);
    leopardi(B,kit);
    const {point,turn,block,panel,hip,gable,ring,windowArch,cross,facade,sign,portal,oculus,pediment}=kit;
    const stone=0xfff1de, trim=0xfffbef, grey=0xb6a48e, bronze=0x48605a, glass=0x353942;
    const ground=(x,z,a=0)=>point(x,land.streetLevel(x,z),z,a);

    // Close the private garden against both wings of the house on the
    // left of Via Dino Angelini. The entrance is recessed between piers.
    const garden=point(-1113.5,158.94,-74.9,pi/2+0.696);
    const pier=(x,y,f,w,h,d,col=trim)=>block(garden,x,y,f,w,h,d,col,"travertine");
    const gate=-1.52;
    for(const [a,b] of [[-11.25,gate-0.85],[gate+0.85,11.38]]) {
      const x=(a+b)/2;
      block(garden,x,-3,-0.17,b-a,5.39,0.38,0xe5d6bd,"intonaco");
      pier(x,-1,0,b-a,1.36,0.28,grey);
      pier(x,2.39,-0.17,b-a,0.15,0.51);
      for(let k=a+0.47;k<b-0.36;k+=0.89) {
        const i=Math.round((k+12)*1.12);
        if(i%5===1) continue;
        panel(garden,k,0.5,0.04,0.81,1.63,0xe5dfcf);
        panel(garden,k,0.92,0.05,0.71,1.12,[0x548695,0xa75548,0xb7a864,0x627384][i%4]);
        for(let l=0;l<3;l++) panel(garden,k,0.59+l*0.09,0.06,0.54,0.025,0x555151);
      }
    }
    for(const x of [-11.25,-6.8,gate-1,gate+1,4.6,8.1,11.38]) {
      pier(x,-1,-0.11,0.33,4.5,0.43);
      pier(x,3.5,-0.11,0.46,0.12,0.53,grey);
    }
    for(const [x,z,len,angle] of [[-1122.15,-83.58,3.28,0],[-1105.68,-67.69,3.34,pi/2]]) {
      const end=point(x,158.94,z,angle);
      block(end,0,-3,0,len,5.4,0.42,0xe5d6bd,"intonaco");
      block(end,0,2.4,0,len,0.15,0.5,trim,"travertine");
    }
    block(garden,gate,-2,-0.25,1.73,4.52,0.13,0x243431,"plain");
    for(let j=-5;j<=5;j++) panel(garden,gate+0.14*j,0,-0.17,0.018,2.41,0x526158);
    pier(gate,2.49,-0.12,2.24,0.19,0.42);
    pier(gate,-1,0,1.75,1.07,0.74,grey);
    for(const x of [gate-1,gate+1]) {
      const pot=adj(garden,x,3.61,-0.11);
      ring(pot,0,0.11,0.22,0.2,0xbc8866,"plain",10);
      ring(pot,0.22,0.21,0.1,0.21,stone,"travertine",10);
    }
    for(let i=0;i<5;i++) {
      const y=2.58+i*0.19;
      block(garden,0,y,-0.14,22.58,0.034,0.036,0x3c4538,"plain");
    }
    // Raised strips in the old survey crossed the tree at Santa Croce.
    // Replace the unsupported slab with a low, solid garden edge.
    const verge=point(-995.48,157.83,-13.93,-pi/2+0.138);
    block(verge,0,-4,0,9.38,4.79,0.43,0xd2c1a4,"stone");
    block(verge,0,0.79,0,9.52,0.14,0.57,trim,"travertine");
    for(const side of [-1,1]) {
      block(verge,side*4.52,-4,-1.92,0.34,4.79,3.82,stone,"stone");
      block(verge,side*4.52,0.79,-2.01,0.46,0.14,3.48,trim,"travertine");
    }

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
    frontage(398,3,4,158.17,5);
    const fountain=ground(79.9,109.2);
    fountain.y=land.high(fountain.x,fountain.z)+0.04;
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
  AP.arringo={terrace,setback,buildings,shops,build,materials};
})();
