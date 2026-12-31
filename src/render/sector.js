// First sector. East X and south Z in metres, as in geo/osm.json.
// OSM outline IDs are indices into the shipped, race-trimmed extract.
(function () {
  "use strict";
  const { at, adj, tex } = AP.geometry;
  const { clamp, lerp, smooth } = AP;
  const { arch, bridge } = AP.landmarks;
  // Trimmed survey outlines by Via Carducci, Via Ariosto and the lower road.
  const descent = [718, 723, 732, 753, 755, 769, 770];
  const buildings = new Set([...AP.centro.buildings, ...AP.arringo.buildings, ...descent, 564, 614, 636, 642, 675, 691, 702, 725, 748, 791, 792, 798, 854, 870, 1073, 1083]);
  // The packed faces have no outline IDs. Test their centroids in the
  // corresponding blocks, including the cornices outside the wall lines.
  function replaced(x, z, osm) {
    if (x < -90 && AP.centro.replaced(osm,x,z)) return true;
    // Remove the apartment shells exported for the stadium stands.
    if ((x>170 && x<182 && z>140 && z<169) ||
        (x>187 && x<255 && z>159 && z<181) ||
        (x>256 && x<276 && z>82 && z<177)) return true;
    if (x < 119 || x > 447 || z < -231 || z > 145) return false;
    if (osm && x > 221 && x < 270 && z > -155 && z < -47 && descent.some(id => {
      const poly = osm.buildings[id][2];
      if (AP.trees.inside(poly, x, z)) return true;
      return poly.some(([a,b],i) => {
        const [u,v] = poly[(i+1)%poly.length], dx=u-a, dz=v-b;
        const t = clamp(((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz || 1),0,1);
        return (a+t*dx-x)**2 + (b+t*dz-z)**2 < 1.65**2;
      });
    })) return true;
    return (x > 183 && x < 251 && z > 37 && z < 62) ||
      (x > 169 && x < 180 && z > 52 && z < 103) ||
      (x > 120 && x < 156 && z > 108 && z < 139) ||
      (x > 292 && x < 344 && z > 69 && z < 144) ||
      (x > 275 && x < 291 && z > 4 && z < 21) ||
      (x > 392 && z > -130 && z < -75) ||
      (x > 266.6 && x < 283.1 && z > -50.2 && z < -31) ||
      (x > 214 && x < 266.6 && z > -57.7 && z < -29.8) ||
      (x > 179 && x < 213 && z < -20 && z > -37.5 && (x > 185 || z > -29.3)) ||
      (x > 172 && x < 232 && z > -230 && z < -141 && z < 0.62 * (x - 224) - 141);
  }

  // Keep the original pins separate from facade anchors. Only the generic
  // label is painted. Entries are [OSM node, category, X, Z, facade X, Z, heading, width].
  const shops = [
    ...AP.centro.shops,
    ...AP.arringo.shops,
    [682395288, "KEBAB", 15.3, 11.3, 15, 7.24, -1.61, 4.2],
    [1869409253, "MODA", 27.2, 10.9, 27, 6.78, -1.61, 4.3],
    [639620111, "GASTRONOMIA", 36.2, 10.5, 35, 6.47, -1.61, 5.2],
    [672555230, "PIZZERIA", 120.6, -20.8, 120, -23.1, 1.57, 6.6],
    [10239308118, "BANCA", 226.8, -30.7, 226, -30.24, 1.55, 5.4],
    [11449813999, "PROFUMERIA", 233.6, -30.7, 233.6, -30.4, 1.55, 5.8],
    [682395287, "BARBIERE", 244.2, -32.4, 244, -30.56, 1.55, 5.6],
    [682391533, "BAR", 277.9, -35, 276.9, -34.86, 0.89, 4.3],
    [682387262, "TRATTORIA", 283.1, 13.9, 282.9, 4.9, -1.63, 8],
    [4552352371, "BAR", -226.4, -325.9, -228, -330, -1.59, 4.7],
    [5045525297, "RISTORANTE", -254.8, -327.3, -252, -329.65, -1.59, 6.4],
    [4454831591, "ANIMALI", 428.2, -205.2, 424, -198.4, 1.57, 11],
  ];
  const labels = [...new Set([...shops.map(s => s[1]), "TRIBUNALE", "TEATRO", "MOLINO", "MARKET", "CECCO D'ASCOLI", "CAMPO SQUARCIA", "P"])];
  function materials(mk) {
    AP.arringo.materials(mk);
    AP.centro.materials(mk);
    mk("quintana",tex(512,1024,quintana,false));
    mk("seating",tex(64,48,c=>{
      c.fillStyle="#435356";
      c.fillRect(0,0,64,48);
      c.fillStyle="#a9b5b2";
      c.fillRect(3,2,58,43);
      c.fillStyle="#829693";
      c.fillRect(6,5,52,36);
      c.fillStyle="#687879";
      c.fillRect(10,31,44,10);
    }));
    mk("shopSigns", tex(768, 96 * labels.length, c => {
      c.scale(0.75,0.75);
      labels.forEach((s, i) => {
        const y = i * 128;
        c.fillStyle = ["#5e2821", "#244541", "#1f3549", "#8c3424"][i % 4];
        c.fillRect(0, y, 1024, 128);
        c.strokeStyle = "#dec18c";
        c.lineWidth = 3;
        c.strokeRect(9, y + 8, 1006, 112);
        c.fillStyle = "#ffefcd";
        c.textAlign = "center";
        c.font = "bold 84px Georgia, serif";
        c.fillText(s.split("").join(" "), 512, y + 93, 944);
      });
    }, false));
    mk("river", tex(512, 512, (c, w, h) => {
      c.fillStyle = "#367776";
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 6500; i++) {
        const x = AP.geometry.rand() * w, y = AP.geometry.rand() * h;
        c.fillStyle = i % 3 ? "#103f492b" : "#c5e0cc40";
        c.fillRect(x, y, 2 + AP.geometry.rand() * 18, 0.5 + AP.geometry.rand() * 1.5);
      }
    }));
  }
  function grade(X, Z, H, water, osm, nearest) {
    // Rasterize the distance to the banks in a narrow band. Scanline
    // crossings also fill wide reaches where no edge is close to the bed.
    const n = X.length, shore = new Float32Array(H.length).fill(40);
    for (const poly of osm.water) {
      for (let j = 0; j < Z.length; j++) {
        const z = Z[j], crossings = [];
        for (let k = 0; k < poly.length; k++) {
          const [x, y] = poly[k], [u, v] = poly[(k + 1) % poly.length];
          if ((y > z) !== (v > z)) crossings.push(x + (z - y) * (u - x) / (v - y));
          if (z < Math.min(y, v) - 40 || z > Math.max(y, v) + 40) continue;
          const dx = u - x, dz = v - y;
          for (let i = 0; i < n && X[i] <= Math.max(x, u) + 40; i++) {
            if (X[i] < Math.min(x, u) - 40) continue;
            const t = clamp(((X[i] - x) * dx + (z - y) * dz) / (dx * dx + dz * dz || 1), 0, 1);
            const d = Math.hypot(X[i] - x - t * dx, z - y - t * dz);
            shore[j * n + i] = Math.min(shore[j * n + i], d);
          }
        }
        crossings.sort((a, b) => a - b);
        for (let k = 1; k < crossings.length; k += 2)
          for (let i = 0; i < n; i++)
            if (X[i] >= crossings[k-1] && X[i] <= crossings[k]) shore[j * n + i] = 0;
      }
    }
    for (let j = 0; j < Z.length; j++) for (let i = 0; i < n; i++) {
      const index = j * n + i, r = shore[index], x = X[i], z = Z[j];
      if (r < 40) {
        const { p, d } = nearest(x, z);
        let verge = 1;
        if (p && p.s > 485 && p.s < 1480) {
          const setback = lerp(9.5, 2.4, smooth((p.s-1100)/42));
          verge = smooth((d - p.w - setback) / 6);
        }
        const bed = water - 2.4;
        const rise = smooth((r - 3) / 28);
        const bank = lerp(bed, Math.max(water + 2, H[index]), rise);
        H[index] = lerp(H[index], bank, Math.max(smooth((2.3 - r) / 2.3), verge));
      }
      // Level the arena, transition to the scarp under the fort, and
      // preserve the narrow terrace of the former mill above Via Tufilla.
      const arena = Math.hypot(x-219,Math.max(0,Math.abs(z-109.5)-25));
      if (arena<49) H[index]=lerp(H[index],147.99,smooth((49-arena)/8));
      if (x > 275 && x < 350 && z > 58 && z < 153)
        H[index] = lerp(H[index], 139.3, smooth(Math.min(x - 275, 350 - x, z - 58, 153 - z) / 15));
    }
  }
  function groundTexture(c, osm) {
    const path = (line, width, color) => {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.beginPath();
      for (const [x, z] of line) c.lineTo(x, z);
      c.stroke();
    };
    for (const poly of osm.water) {
      path(poly, 32, "#31492e85");
      path(poly, 9, "#536042");
      path(poly, 3, "#817e65");
    }
    // Paved squares and enclosed gardens. Keep the warm tint of the
    // limestone between the detailed street meshes and in the cloisters.
    for (const [x,z,w,h,fill] of [
      [-695,-370,72,88,"#b8aa96"],[-676,-332,19,19,"#867b5d"],
      [-660,-433,69,55,"#cebea6"],[-784,-184,90,64,"#bfa992"],
      [-781,-174,28,30,"#8d885d"],[-885,-232,47,47,"#ccbaa2"],
      [-1186,-149,33,33,"#576542"],[-1178,-83,85,72,"#656639"]
    ]) {
      c.fillStyle=fill;
      c.fillRect(x,z,w,h);
    }
    // The excavation is a terraced lawn, not a continuation of the
    // pale satellite roof pixels. Keep the street network over this base.
    c.fillStyle="#778050";
    c.beginPath();
    for (const [x,z] of [[-1110,-38],[-1068,-13],[-1020,-3],[-985,22],
      [-1006,60],[-1069,64],[-1116,31]]) c.lineTo(x,z);
    c.fill();
    c.fillStyle="#b3a78a";
    c.beginPath();
    c.arc(-1038,5,21,0,Math.PI);
    c.fill();
    path([[-1114,-46],[-1099,-25],[-1079,-10],[-1067,11],[-1050,18]],3,"#cabc9c");
    path([[-1086,-14],[-1096,18],[-1094,46],[-1052,58],[-1006,55]],2.6,"#c1ae92");
    c.fillStyle="#b7ad9e";
    c.fillRect(-681,33,83,56);
    c.fillRect(-495,4,43,22);
    c.fillStyle="#697453";
    c.fillRect(-349,82,125,44);
    c.fillRect(-102,117,166,35);
    path([[-132,91],[-11,113],[36,123],[64,123],[107,111]],21,"#a3998e");
    // Paved commercial frontage above the wooded Castellano escarpment.
    c.fillStyle = "#aba69b";
    c.fillRect(350,-264,104,101);
    c.fillRect(390,-155,66,100);
    for (let i=0;i<11;i++) path([[390+i*3,-147],[390+i*3,-142]],0.6,"#eee9d9");
    c.fillStyle = "#a9a197";
    c.fillRect(138,-57,75,20);
    c.fillRect(182,-206,48,53);
    c.fillRect(213,-55,52,35);
    c.fillStyle = "#697657";
    c.fillRect(42,-105,55,59);
    c.fillRect(58,8,90,42);
    c.fillRect(207,-1,50,31);
    c.fillStyle="#748158";
    c.fillRect(162,122,103,63);
    c.fillStyle="#b6ad98";
    c.fillRect(-219,-332,42,29);
    c.save();
    c.lineCap="round";
    path([[218,82],[220,137]],106,"#737e54");
    path([[175,54],[194,38],[220,33],[246,41],[254,67],[255,144],
      [246,164],[222,177],[194,166],[185,146],[182,58],[175,54]],7,"#b6ad98");
    c.restore();
    for (const [w, kind, line] of osm.roads) {
      if (!line.some(([x,z]) => x > -1260 && x < 560 && z > -580 && z < 185)) continue;
      if (w >= 4) path(line,w,"#8d8982");
    }
    for (const [w, kind, line] of osm.roads) {
      if (!line.some(([x,z]) => x > -1260 && x < 600 && z > -580 && z < 180)) continue;
      if (kind === "footway" || kind === "path") path(line, 2.2, "#c7b89a");
    }
    for (const [, , poly] of osm.buildings) {
      if (poly[0][0] < -1260 || poly[0][0] > 570 || poly[0][1] > 180 || poly[0][1] < -590) continue;
      path([...poly, poly[0]], 5, "#312e322c");
      path([...poly, poly[0]], 2, "#25252b4a");
    }
  }
  function rivers(B, osm, level) {
    for (const poly of osm.water) {
      const shape = poly.map(p => new THREE.Vector2(...p));
      const triangles = THREE.ShapeUtils.triangulateShape(shape, []).flat();
      B.push("river", poly.map(([x,z]) => [x,level,z]), 0xffffff, 1,
        poly.flatMap(([x,z]) => [(x + z * 0.4) / 24, (z - x * 0.4) / 18]), triangles);
    }
  }

  const limestone = 0xfff5e5, bronze = 0x374940, dark = 0x302f2e, tile = 0xf6d8cb;
  const point = (x, y, z, angle = 0) => ({ x, y, z, dx: Math.cos(angle), dz: Math.sin(angle) });
  const turn = (p, angle) => point(p.x, p.y, p.z, Math.atan2(p.dz, p.dx) + angle);
  // Painted in metres in the same frame as the field. The two tangents
  // cross at the Moor. One shared surface avoids coplanar sand at the X.
  function quintana(c,w,h) {
    c.scale(w/80,h/128);
    c.translate(40,64);
    for(let i=-16;i<16;i++) {
      c.fillStyle=i%2 ? "#839647" : "#899e4f";
      c.fillRect(-40,i*4,80,4);
    }
    const r=22, d=31, a=Math.asin(r/d);
    c.beginPath();
    c.arc(0,-d,r,Math.PI-a,2*Math.PI+a);
    c.arc(0,d,r,Math.PI+a,-a,true);
    c.closePath();
    function stroke(width,color) {
      c.lineWidth=width;
      c.strokeStyle=color;
      c.stroke();
    }
    stroke(7.1,"#73583555");
    stroke(6.5,"#fcf1d8");
    c.setLineDash([1.13,1.13]);
    stroke(6.5,"#b73427");
    c.setLineDash([]);
    stroke(5.58,"#b9986a");
    stroke(5.25,"#e2ca9c");
    stroke(3.6,"#dac093");
    // Hoof marks and turf, independent of the city's vegetation seed.
    let seed=1932;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    for(let j=0;j<32000;j++) {
      c.fillStyle=j%2 ? "#fffecc26" : "#34291725";
      c.fillRect(random()*80-40,random()*128-64,0.12+random()*0.22,0.16);
    }
  }

  function squarcia(B,{block,ring,triangle}) {
    const {box,quad,push}=B;
    const steel=0x465059, concrete=0xdedbcf, rail=0xf5eddc;
    const pitch=point(219,148.12,109.5,-0.024);
    // Straight sides and two semicircular ends. A stone apron closes
    // the space below the rails where the ground falls towards the fort.
    const rim=[];
    for(const s of [-1,1]) {
      for(let j=0;j<=32;j++) {
        const a=j*Math.PI/32;
        rim.push([s*35*Math.cos(a),s*(24+35*Math.sin(a))]);
      }
      for(let j=1;j<16;j++) rim.push([-s*35,s*(24-3*j)]);
    }
    for(let i=0;i<rim.length;i++) {
      const [x,z]=rim[i], [u,v]=rim[(i+1)%rim.length];
      const edge=(x,z,h)=>at(pitch,z,h,x);
      const a=edge(x,z,0),b=edge(u,v,0);
      push("quintana",[at(pitch),a,b],0xffffff,1,
        [0.5,0.5,0.5+x/80,0.5-z/128,0.5+u/80,0.5-v/128],[0,1,2]);
      quad("stone",a,b,edge(u,v,-4),edge(x,z,-4),0xc7b99b,0.8,0.6,1);
      const post=adj(pitch,z,0,x);
      box(post,0.11,1.05,0.11,rail);
      if(z>58 && Math.abs(x+u)<12) continue;
      for(const h of [0.46,0.9])
        quad("plain",edge(x,z,h),edge(u,v,h),edge(u,v,h+0.12),edge(x,z,h+0.12),rail);
    }
    // Pivot, armour, shield and the scoring target of the Quintana.
    ring(pitch,0,0.64,0.46,0.55,dark,"plain",8);
    ring(pitch,0.46,0.105,2.1,0.105,bronze,"plain",6);
    ring(pitch,1.72,0.24,0.72,0.4,0x56372e,"plain",8);
    ring(pitch,2.44,0.23,0.4,0.16,bronze,"plain",8);
    block(pitch,0,2.2,0,1.36,0.16,0.21,bronze,"plain");
    block(pitch,0.59,1.72,0,0.13,0.82,0.7,0xa1341d,"plain");
    block(pitch,0.59,1.96,0,0.15,0.32,0.32,rail,"plain");

    function pennant(p,index) {
      const team=AP.teams[index%AP.teams.length];
      box(p,0.069,4.35,0.069,steel);
      for(const [side,color] of [[-1,team.color],[1,team.accent]]) {
        triangle(at(p,0,4.21,0.05),at(p,side*0.65,4.21,0.05),at(p,0,1.38,0.26),
          parseInt(color.slice(1),16),"plain");
      }
    }
    // Build radial and straight bays with the same stepped section.
    // The treads and risers are strips, not thousands of seat meshes.
    function bay(left,right,rows,aisle,base=0.76,masonry=false) {
      const a=(d,y)=>at(left,0,y,-d), b=(d,y)=>at(right,0,y,-d);
      const length=Math.hypot(left.x-right.x,left.z-right.z);
      const run=0.82, rise=0.47, depth=rows*run, top=base+rows*rise;
      for(let j=0;j<rows;j++) {
        const y=base+(j+1)*rise, d=j*run;
        quad("plain",a(d,y),b(d,y),b(d+run,y),a(d+run,y),aisle?0xe2c383:concrete);
        quad("plain",a(d,y),b(d,y),b(d,j?y-rise:0),a(d,j?y-rise:0),aisle?0xb1976c:0x9a9992);
        if(!aisle) quad("seating",a(d+0.42,y),b(d+0.42,y),b(d+0.62,y+0.36),
          a(d+0.62,y+0.36),0xffffff,1,Math.round(length/0.49),1);
      }
      const back=masonry?top:0;
      quad("stone",a(depth,-6),b(depth,-6),b(depth,back),a(depth,back),concrete,0.8,length/5,2);
      if(masonry) quad("stone",a(0,-6),b(0,-6),b(0,0),a(0,0),concrete);
      quad("grille",a(depth,back),b(depth,back),b(depth,top+1.24),a(depth,top+1.24),steel,1,length,2);
      quad("plain",a(depth,top+1.18),b(depth,top+1.18),b(depth,top+1.27),a(depth,top+1.27),steel);
      box(adj(left,0,-0.1,-depth),0.14,top+1.37,0.14,steel);
      quad("plain",a(0,base),b(0,base),b(depth,top-0.1),a(depth,top-0.1),0x595b59);
      if(aisle) {
        for(const m of [a,b]) quad("plain",m(0,0),m(depth,0),m(depth,top),m(0,base+rise),0xa7a498);
      }
    }
    // Covered west grandstand between the two steel wings. Prato is
    // on the east straight. The long axis follows Via Giovanni Pascoli.
    const west=adj(pitch,11,0,-38.5);
    for(const [p,width,n,rows,base] of [[west,39,5,11,1.75],
      [adj(west,-42),44,6,9,0.8],[adj(west,33),25,3,9,0.8],
      [turn(adj(pitch,8,0,38.5),Math.PI),76,10,12,0.75]]) {
      for(let j=0;j<n;j++) {
        const start=j*width/n-width/2, end=start+width/n;
        bay(adj(p,start),adj(p,start+1.12),rows,true,base);
        bay(adj(p,start+1.12),adj(p,end),rows,false,base);
        if(j%2===0) pennant(adj(p,end,base+0.47*rows,-rows*0.82),j/2);
      }
      block(p,0,-5,-rows*0.41,width,5.08,rows*0.82,concrete);
    }
    block(west,0,0,-5,39,2.05,8,0xb5b3aa);
    for(let j=-3;j<=3;j++) {
      block(west,j*6.28,0,-8.2,0.54,10.64,0.94,concrete);
      block(west,j*6.28,10.18,-2.36,0.4,0.56,14.18,concrete);
    }
    block(west,0,10.74,-2.36,40.5,0.37,14.85,0xf0ebdc,"plain");
    block(west,0,10.49,5.03,40.5,0.68,0.18,0x929b99,"plain");
    block(west,0,7.44,-8.05,16,2.54,2.88,concrete);
    for(let j=-4;j<=4;j++) block(west,j*1.72,8.05,-6.59,1.57,1.56,0.09,0x344953,"plain");

    // North hemicycle and split south steps with the procession gate.
    for(const s of [-1,1]) {
      const end=adj(pitch,s*30);
      const radial=a=>adj(turn(end,-s*Math.PI/2+a),0,0,-34);
      for(let i=-8;i<8;i++) {
        if(s===1 && (i===-1 || i===0)) continue;
        const a=i*0.128;
        bay(radial(a),radial(a+0.026),8,true,0.76,true);
        bay(radial(a+0.026),radial(a+0.128),8,false,0.76,true);
        if(i%2===0) pennant(adj(radial(a),0,4.52,-6.56),(i+8)/2);
      }
    }
    const entrance=adj(pitch,66);
    block(entrance,0,-6,0,10,6.1,8,0xded9cb);
    for(const s of [-1,1]) {
      block(entrance,0,0,s*4.25,4,7.46,2.01,rail,"plain");
      for(const k of [-1,1]) block(entrance,-2.04,0.29,s*4.25+0.39*k,0.12,6.24,0.77,
        k<0?0xf9bb27:0xc52c28,"plain");
    }
    for(const [x,z] of [[-46,-51],[-46,44],[45,-26],[45,43]]) {
      const p=turn(adj(pitch,z,0,x),x>0?Math.PI:0);
      ring(p,-2,0.24,20.2,0.14,steel,"plain",6);
      block(p,0,18.2,0,5.12,2.2,0.39,steel,"plain");
      for(let j=-2;j<=2;j++) for(let i=0;i<2;i++)
        block(p,0.99*j,18.36+i,0.21,0.86,0.84,0.09,0xefe9ce,"plain");
    }
  }

  // OSM 10288200051. Cordivani's seated bronze on the stone bench.
  function rozzi(B,land,{block,triangle}) {
    const p=point(145.6,land.high(145.6,9.8)+0.15,9.8,-Math.PI/2-0.05);
    block(p,0,-1.2,0.3,4.6,1.2,2.52,0xd4c3a4,"lastricato");
    block(p,0,0,0,3.54,0.52,0.66,0xe3be8c,"travertine");
    block(p,0,0.52,0,3.62,0.06,0.7,0xf5d9ae,"travertine");
    block(p,0,-0.5,-0.85,4.4,1.93,0.75,0x697f49,"lawn");
    p.rx=p.dz; p.rz=-p.dx;
    const suit=0x5b5048, coat=0x766553, skin=0x87725c, hair=0x473e35, socks=0xa53727;
    // Tapered bronze sections in bench-local coordinates, baked into
    // the static city batch. Depth can vary independently of width.
    function cast(from,to,r,t,color,depth=1) {
      const a=new THREE.Vector3(...from), b=new THREE.Vector3(...to);
      const axis=b.clone().sub(a).normalize();
      const u=axis.clone().cross(Math.abs(axis.z)<0.9 ? new THREE.Vector3(0,0,1) : new THREE.Vector3(0,1,0)).normalize();
      const v=axis.clone().cross(u).multiplyScalar(depth);
      function vertex(c,i,radius) {
        const angle=i*Math.PI/4;
        const q=c.clone().addScaledVector(u,radius*Math.cos(angle)).addScaledVector(v,radius*Math.sin(angle));
        return at(p,q.x,q.y,q.z);
      }
      for(let j=0;j<8;j++) {
        const x=vertex(b,j,t), y=vertex(b,j+1,t);
        B.quad("plain",vertex(a,j,r),vertex(a,j+1,r),y,x,color,0.78+0.29*Math.sin(j*Math.PI/4));
        triangle(x,y,at(p,...to),color,"plain");
      }
    }
    const ankle=[-0.11,0.115,0.72], knee=[-0.13,0.64,0.62], raised=[0.255,0.87,0.49];
    cast([0,0.65,0.06],[0,0.94,0.12],0.223,0.19,suit,0.71);
    cast([0,0.87,0.11],[0,1.275,0.17],0.205,0.281,coat,0.6);
    cast([0,1.275,0.17],[0,1.36,0.19],0.28,0.1,coat,0.6);
    cast([-0.095,0.689,0.04],knee,0.133,0.105,suit);
    cast(knee,[-0.112,0.335,0.68],0.107,0.082,suit);
    cast([-0.112,0.344,0.68],ankle,0.062,0.046,socks);
    cast([-0.103,0.074,0.665],[-0.166,0.058,0.93],0.074,0.056,hair);
    cast([0.11,0.68,0.05],raised,0.134,0.12,suit);
    cast(raised,[0.103,0.82,0.61],0.11,0.094,suit);
    cast([0.12,0.83,0.61],[-0.264,0.735,0.7],0.077,0.057,socks);
    cast([-0.246,0.74,0.64],[-0.396,0.805,0.834],0.084,0.054,hair);
    for(const s of [-1,1]) {
      const elbow=[s*0.367,1.008,0.23], hand=s<0 ? [-0.217,0.792,0.679] : [0.193,0.986,0.51];
      cast([s*0.197,1.246,0.16],elbow,0.101,0.084,coat);
      cast(elbow,hand,0.087,0.058,coat);
      cast(hand,[hand[0]+s*0.042,hand[1]-0.077,hand[2]+0.066],0.063,0.046,skin);
      triangle(at(p,s*0.157,1.31,0.287),at(p,s*0.038,1,0.27),at(p,s*0.043,1.26,0.35),suit,"plain");
    }
    cast([0,1.32,0.21],[0,1.48,0.233],0.081,0.076,suit);
    cast([0,1.371,0.266],[0,1.53,0.246],0.064,0.12,skin,1.14);
    cast([0,1.53,0.246],[0,1.645,0.216],0.12,0.106,skin,1.13);
    cast([0,1.616,0.218],[0.012,1.683,0.21],0.133,0.089,hair,1.16);
    cast([0,1.55,0.367],[0,1.484,0.394],0.012,0.024,skin);
    for(const s of [-1,1]) {
      cast([s*0.021,1.55,0.38],[s*0.082,1.555,0.341],0.01,0.007,hair);
      cast([s*0.112,1.626,0.234],[s*0.114,1.509,0.201],0.036,0.012,hair);
    }
    cast([-0.038,1.45,0.362],[0.031,1.448,0.362],0.006,0.005,hair);
  }

  function build(B, land, osm, tr) {
    const { box, quad, push } = B;
    const block = (p, x, y, z, w, h, d, color = limestone, mat = "stone") =>
      box(adj(p, x, y, z), w, h, d, color, mat);
    const panel = (p, x, y, z, w, h, color) =>
      quad("plain", at(p,x-w/2,y,z), at(p,x+w/2,y,z), at(p,x+w/2,y+h,z), at(p,x-w/2,y+h,z), color);
    const triangle = (a,b,c, color, material = "stone", light = 1) =>
      push(material, [a,b,c], color, light, [0,0,2,0,1,1], [0,1,2]);
    function sign(p, label, w, h) {
      const row = labels.indexOf(label);
      const u = 1 - (row + 0.99) / labels.length, v = 1 - (row + 0.01) / labels.length;
      block(p,0,-0.05,0,w+0.12,h+0.1,0.28,0x443832,"plain");
      // Local right as seen from the positive forward axis is -r.
      push("shopSigns", [at(p,w/2,0,0.16),at(p,-w/2,0,0.16),at(p,-w/2,h,0.16),at(p,w/2,h,0.16)],
        0xffffff,1,[0,u,1,u,1,v,0,v],[0,1,2,0,2,3]);
    }
    function hip(p, w, depth, h, color = tile) {
      const outline = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([r,f]) => {
        const q = adj(p,r*(w/2+0.22),0,f*(depth/2+0.22));
        return [q.x,q.z];
      });
      AP.city.hipRoof(B,outline,p.y+h,color);
    }
    function gable(p, w, depth, h, rise, color = limestone) {
      for (const s of [-1,1]) {
        const d = s * depth/2;
        triangle(at(p,-w/2,h,d),at(p,w/2,h,d),at(p,0,h+rise,d),color);
        const edge = s * (w/2 + 0.28), half = depth/2 + 0.27;
        quad("coppi",at(p,edge,h,-half),at(p,edge,h,half),at(p,0,h+rise,half),at(p,0,h+rise,-half),
          tile, s > 0 ? 1 : 0.71, depth/4,w/8);
      }
    }
    function ring(p, y, r, h, top, col, mat = "stone", n = 16) {
      const edge = (i, radius, height) => at(p,Math.cos(i*2*Math.PI/n)*radius,height,Math.sin(i*2*Math.PI/n)*radius);
      for (let i=0;i<n;i++) {
        const a = edge(i,top,y+h), b = edge(i+1,top,y+h);
        quad(mat,edge(i,r,y),edge(i+1,r,y),b,a,col,0.8+0.2*Math.cos(i*2*Math.PI/n),r/n,h/5);
        if (top) triangle(a,b,at(p,0,y+h),col,mat);
      }
    }
    function windowArch(p, r, h, glass = 0x343737) {
      panel(p,0,0,0,2*r,h,glass);
      const edge = (i,w) => at(p,w*Math.cos(i*Math.PI/12),h+w*Math.sin(i*Math.PI/12));
      for (let i=0;i<12;i++) {
        triangle(edge(i,r),edge(i+1,r),at(p,0,h),glass,"plain");
        quad("stone",edge(i,r),edge(i+1,r),edge(i+1,r+0.22),edge(i,r+0.22),limestone,0.78+0.1*(i%3));
      }
      for (const s of [-1,1]) block(p,s*(r+0.11),0,0,0.22,h,0.22);
      block(p,0,-0.18,0,r*2+0.74,0.18,0.44);
    }
    function cross(p) {
      block(p,0,0,0,0.12,1.8,0.12,bronze,"plain");
      block(p,0,1.16,0,1.05,0.12,0.12,bronze,"plain");
    }
    function facade(p, width, rows, cols, floor, glass, balcony = false) {
      const step = width/cols;
      for (let i=0;i<cols;i++) for (let j=0;j<rows;j++) {
        const x = step*(i-(cols-1)/2), y = j*floor, w = Math.min(1.95,step*0.52);
        panel(p,x,y,0,w+0.32,2.24,0xd7c9b8);
        panel(p,x,y+0.1,0.025,w,2, AP.geometry.pane((i+3*j)%4 ? glass : 0x585954,adj(p,x,y+0.1)));
        panel(p,x,y+0.1,0.05,0.075,2,0xb6b0a7);
        block(p,x,y-0.1,0,w+0.55,0.14,0.38,0xe8dac7,"plain");
        if (!balcony || i%3 === 0) continue;
        block(p,x,y-0.2,0.53,step,0.2,1.19,limestone,"plain");
        block(p,x,y+0.03,1.1,step,0.64,0.07,0x756f69,"plain");
        block(p,x,y+0.88,1.1,step,0.065,0.08,dark,"plain");
        for (const dx of [-0.46,0,0.46]) block(p,x+step*dx,y,1.1,0.05,0.9,0.06,dark,"plain");
      }
    }
    rivers(B, osm, land.waterLevel);
    // Santa Maria del Carmine: two orders, central arched light, green
    // portal, niches and the double stair on the east front.
    const carmine = point(195.6,147.2,-28.9,-0.065);
    block(carmine,0,-6,0,13.4,24,31.4);
    gable(carmine,13.4,31.4,18,2.9);
    const front = adj(carmine,0,0,15.78);
    block(front,0,-4,0,13.85,24.3,0.62);
    triangle(at(front,-7.2,20.3,0.34),at(front,7.2,20.3,0.34),at(front,0,23.1,0.34),limestone);
    for (const s of [-1,1]) {
      const end = at(front,s*7.28,20.4,0.53);
      quad("stone",end,at(front,0,23.2,0.53),at(front,0,22.72,0.53),at(front,s*6.66,20.18,0.53),0xfffdf4);
      windowArch(adj(front,s*4.49,3.8,0.35),0.63,3.25,0x958976);
      for (const x of [2.67,5.87,6.53]) {
        block(front,s*x,0,0.48,0.6,19.92,0.39);
        for (const y of [0.2,1,9.3,11.15,19.6])
          block(front,s*x,y,0.49,0.86,0.34,0.7);
      }
      for (let i=0;i<9;i++) {
        const height = 1.65-i*0.18;
        block(front,s*(2.08+i*0.42),-1,2.04,0.43,1+height,2.76);
        block(front,s*(2.08+i*0.42),height,3.32,0.18,0.85,0.19);
        block(front,s*(2.08+i*0.42),height+0.8,3.32,0.45,0.15,0.35);
      }
    }
    block(front,0,-1,2,3.76,2.65,2.9);
    for (const [y,w,h] of [[9.75,14,0.37],[10.53,14.55,0.52],[19.95,14.52,0.47]])
      block(front,0,y,0.5,w,h,0.94);
    windowArch(adj(front,0,12.35,0.45),1.61,4.35);
    block(front,0,12.3,0.54,0.1,6,0.14,bronze,"plain");
    block(front,0,1.65,0.36,3.4,5.55,0.23,0x476953,"plain");
    for (const s of [-1,1]) {
      block(front,s*1.94,1.65,0.51,0.44,5.64,0.55);
      for (const y of [2,4.55]) panel(front,s*0.82,y,0.5,1.3,2.18,0x39534a);
    }
    block(front,0,7.29,0.53,4.9,0.43,0.8);
    triangle(at(front,-2.49,7.7,0.76),at(front,2.49,7.7,0.76),at(front,0,8.52,0.76),limestone);
    cross(adj(front,0,23.1));
    const flank = turn(adj(carmine,6.81),Math.PI/2);
    for (let x=-12;x<=12;x+=4.8) windowArch(adj(flank,x,11.72),0.99,3.85);
    for (const h of [2.2,11.3,17.74]) block(flank,0,h,0,31.6,0.22,0.36);
    const bell = adj(carmine,3.72,0,-14.15);
    block(bell,0,-4,0,4.64,28,4.64);
    for (let i=0;i<4;i++) windowArch(adj(turn(bell,i*Math.PI/2),0,19.62,2.36),1,2.3);
    block(bell,0,23.96,0,5.17,0.36,5.17);
    gable(bell,5,5,24.32,0.95);

    // Matteotti apartments, recessed balconies and grey hipped roof.
    const flats = point(241.5,145.5,-39.55,Math.PI/2-0.018);
    block(flats,0,-16,0,45,43,16,0xf5cdb6,"plain");
    for (let j=1;j<=7;j++) block(flats,0,j*3.22+3.99,0,45.46,0.29,16.54,limestone);
    for (let j=-7;j<=7;j++) block(flats,j*3,0,8.14,0.21,26.8,0.44);
    facade(adj(flats,0,4.72,8.3),45,7,15,3.19,0x303743,true);
    facade(turn(adj(flats,0,4.72,-8.25),Math.PI),45,7,15,3.19,0x303743,true);
    for(const s of [-1,1]) {
      block(flats,s*15,-14,-2,9,16,11,0xe3c7b1);
      facade(turn(adj(flats,s*15,-5,-8.39),Math.PI),9,2,3,3.5,dark);
    }
    for (const s of [-1,1]) facade(turn(adj(flats,s*22.6,3.92),s*Math.PI/2),16,7,5,3.22,0x424148,true);
    for (let i=-6;i<=6;i++) panel(flats,i*3.3,-2,8.26,2.88,5.8,0x353639);
    for (const s of [-1,1]) {
      const a = at(flats,s*22.8,27,-8.32), b = at(flats,s*22.8,27,8.32);
      triangle(a,b,at(flats,s*15,30),0x6a6770,"plain");
      quad("plain",at(flats,-22.8,27,s*8.32),at(flats,22.8,27,s*8.32),
        at(flats,15,30),at(flats,-15,30),s===1?0x575560:0x736e73);
    }
    const bar = point(274.4,141,-38.1,-0.68);
    block(bar,-3.3,-10,0,14,21,6.9);
    hip(adj(bar,-3.3),14,6.9,11);
    facade(turn(adj(bar,-3.3,1,-3.52),Math.PI),14,3,4,3.2,0x464049);
    facade(turn(adj(bar,3.78,4.9),Math.PI/2),6.8,2,2,3.2,0x465059);
    facade(adj(bar,-3.3,3.8,3.56),14,2,4,3.2,0x465059);
    const trattoria = point(282.9,140,11.95,-1.63);
    block(trattoria,0,-5,0,12.2,11,13.25,0xffebdc);
    hip(trattoria,12.2,13.25,6);
    block(trattoria,0,2.68,-3,19,0.3,10,0x387187,"plain");

    // The survey clips these houses against both hairpins. Keep level
    // storeys on masonry plinths, with a higher entrance on the uphill side.
    function house(id, top, base, stucco, shutters, outline) {
      const poly = outline || osm.buildings[id][2];
      const side = THREE.ShapeUtils.isClockWise(poly.map(q => new THREE.Vector2(...q))) ? -1 : 1;
      for (let i=0;i<poly.length;i++) {
        const [x,z] = poly[i], [u,v] = poly[(i+1)%poly.length];
        const w = Math.hypot(u-x,v-z);
        const p = point((x+u)/2,top,(z+v)/2,Math.atan2(side*(x-u),side*(v-z)));
        const shade = 0.81 + 0.16*p.dx - 0.08*p.dz;
        function wall(low, high, color, mat) {
          quad(mat,[x,low,z],[u,low,v],[u,high,v],[x,high,z],color,shade,w/5,(high-low)/5);
        }
        wall(112,base,0xb6ab9a,"rubble");
        wall(base,top,stucco,"intonaco");
        block(p,0,-0.26,0,w+0.12,0.25,0.46,0x765844,"plain");
        block(p,0,-0.54,0,w,0.28,0.21);
        block(p,0,base-top,0,w,0.23,0.26);
        if (w<2.1) continue;
        const bays = Math.max(1,Math.floor(w/2.95));
        for (let y=-3.04;y>base-top;y-=3.26) {
          for (let j=0;j<bays;j++) {
            const r = w*((j+0.5)/bays-0.5);
            panel(p,r,y-0.11,0.04,1.22,1.92,0xffe6ce);
            panel(p,r,y,0.06,0.97,1.72,0x343338);
            panel(p,r,y,0.08,0.055,1.72,0xb99d84);
            const closed = (i+j+id+Math.round(y))%5===0;
            for (const s of [-1,1])
              panel(p,r+s*(closed?0.25:0.73),y,0.1,0.46,1.72,shutters);
            block(p,r,y-0.18,0.12,1.37,0.16,0.32);
            if (j===0 && w>7 && y-3.26>base-top) {
              block(p,r,y-0.28,0.32,2.38,0.16,0.81);
              for (let k=-4;k<=4;k++) block(p,r+k*0.26,y-0.12,0.69,0.04,0.94,0.05,dark,"plain");
              block(p,r,y+0.82,0.69,2.19,0.06,0.07,dark,"plain");
            }
          }
        }
      }
      if (id===769) AP.city.hipRoof(B,poly,top,0x93808a,null,"plain");
      else AP.city.hipRoof(B,poly,top,id%2 ? 0xf0cac0 : 0xe9a89a,null,"coppi",!outline && osm.roofs[id]);
    }
    const corners = (id,indices) => indices.map(i => osm.buildings[id][2][i]);
    house(770,147.2,136.4,0xffe5cb,0x434943,corners(770,[0,1,5,6]));
    house(753,144.8,134.3,0xe8b6a1,0x494134,corners(753,[0,1,3,4]));
    house(718,146,135,0xf6e3d6,0x465947);
    house(723,142.3,132,0xefdacd,0x514139,corners(723,[0,1,2,6]));
    house(732,139,131.4,0xf7dfc7,0x40473f,corners(732,[0,1,7,8]));
    house(755,132,125,0xdac0ac,0x464947,corners(755,[0,2,3,4]));
    // Recess the ochre house's front corners from the arc of the barriers.
    house(769,141.2,128,0xf3b480,0x593733,[[249.7,-132.6],[256,-136],[264,-127.6],[255.2,-125.2]]);

    // Tapered stone buttresses under the upper road. The lower branch
    // turns back behind them, so shorten the feet towards the apex.
    for (let s=328; s<=392; s+=5.8) {
      const p=tr.at(s), q=adj(p,p.w+1.1,-0.12);
      const depth=Math.min(3.1,(405-s)*0.092);
      const a=at(q,0,0,-0.43), b=at(q,0,0,0.43);
      const c=at(q,depth,-11,0.53), d=at(q,depth,-11,-0.53);
      quad("rubble",a,b,c,d,0xc0ad98,0.88,0.33,3);
      for (const side of [-1,1]) {
        const e=at(q,0,-11,side*0.53);
        quad("rubble",side<0?a:b,side<0?d:c,e,at(q,-0.25,0,side*0.43),
          0xb9a797,side<0?0.72:0.91,2.7,0.9);
      }
    }
    for (const [start,end] of [[333,347],[361,374],[384,405],[537,574]]) {
      for (let s=start; s<end; s++) {
        const edge = t => { const p=tr.at(t); return adj(p,-p.w-1.36); };
        const a=edge(s), b=edge(s+1);
        quad("rubble",at(a,0,-7),at(b,0,-7),at(b,0,1.48),at(a,0,1.48),0xbdae9d,0.95,0.3,2.3);
        block(a,0,1.46,0.5,0.41,0.16,1.13,0xd1c4b8);
      }
    }

    squarcia(B,{block,ring,triangle});
    // Fort curtains use the actual irregular outline and battered bases.
    const keep = point(309,139.4,111.4);
    const plan = osm.buildings[870][2];
    for (let i=0;i<plan.length;i++) {
      const [x,z]=plan[i], [u,v]=plan[(i+1)%plan.length], d=Math.hypot(u-x,v-z);
      const wall = point((x+u)/2,keep.y,(z+v)/2,Math.atan2(x-u,v-z));
      block(wall,0,-21,0,d+0.45,32,1.8,0xd8c6b3);
      block(wall,0,10.43,0,d+0.65,0.71,2.13);
      block(wall,0,2.05,0,d+0.5,0.24,2.02);
      for(let slit=-d/2+1.5;slit<d/2;slit+=3.8)
        for(const s of [-1,1]) panel(wall,slit,7.26,s*0.93,0.37,1.44,dark);
    }
    const rampart = plan.map(([x,z])=>new THREE.Vector2(x,z));
    push("stone",plan.map(([x,z])=>[x,149.1,z]),0xb2a594,1,plan.flatMap(p=>p.map(x=>x/5)),
      THREE.ShapeUtils.triangulateShape(rampart,[]).flat());
    ring(keep,-10,10.3,25,10,limestone,"stone",12);
    ring(keep,14.75,10.52,0.52,10.52,limestone,"stone",12);
    ring(keep,15.28,10.7,3.8,1.3,0xe2c1ae,"coppi",12);
    ring(keep,19.1,1.3,0.45,1.3,limestone,"stone",12);
    for(let i=0;i<12;i++)
      windowArch(adj(turn(keep,(i+0.5)*Math.PI/6),0,11.44,9.79),0.48,1.41);
    const wing = point(321.4,139.4,113,-0.5);
    block(wing,0,-9,0,29,25.8,11.7);
    gable(turn(wing,Math.PI/2),11.7,29,16.8,2);
    for (const side of [-1,1]) {
      for (let row=0;row<3;row++) for(let i=-3;i<=3;i++)
        panel(wing,i*3.65,4.52+row*4.8,side*5.91,0.74,1.39,dark);
    }
    // Ponte di Cecco, two unequal vaults between rocky approaches.
    const cecco = point(343.9,137.6,122.1,-1.035);
    bridge(B,cecco,9,52,4.5,-0.37,[[22.8,7.25,-8.7],[39,3.63,-5.7]]);
    for (const [a,b] of [[-8,9],[52,67]]) block(cecco,(a+b)/2,-25,0,b-a,25,4.5,0xc8b9a1);

    // Romanesque churches. The tall nave has its own ridge above the
    // side aisles. The spire of Intervineas is built by landmarks.js.
    function basilica(p, width, length) {
      const w=width/2, half=length/2;
      block(p,0,-9,0,width,17.4,length);
      block(p,0,8.4,0,width*0.58,4.78,length);
      gable(p,width*0.58,length,13.18,2.45);
      for(const s of [-1,1]) {
        quad("coppi",at(p,s*w,8.4,-half),at(p,s*w,8.4,half),at(p,s*w*0.56,10.4,half),
          at(p,s*w*0.56,10.4,-half),tile,s===1?1:0.79,length/4,1.5);
        for(const end of [-half,half])
          triangle(at(p,s*w,8.4,end),at(p,s*w*0.56,8.4,end),at(p,s*w*0.56,10.4,end),limestone);
        const flank=turn(adj(p,s*w),s*Math.PI/2);
        for(let x=-half+3;x<half;x+=5.2) windowArch(adj(flank,x,5,0.06),0.38,1.3);
      }
      const face=adj(p,0,0,half+0.1);
      windowArch(adj(face,0,0),1.42,3.68,0x584536);
      block(face,0,8.12,0,width+0.3,0.3,0.49);
      windowArch(adj(face,0,9.7),0.88,1.72);
      const apse=adj(p,0,0,-half+2.8);
      ring(apse,-13,6.8,24,6.8,limestone,"stone",8);
      ring(apse,11,7.05,2.2,0,tile,"coppi",8);
    }
    const intervineas=point(-424.6,tr.tufilla.deck-0.2,-337.3,Math.PI+0.22);
    basilica(intervineas,18.1,33.5);
    // The house attached to the apse shares two edges with the church.
    // Rebuild its whole perimeter, including the re-entrant corner above
    // the river. Culling individual faces here left a hole up to the eave.
    const houseRing=osm.buildings[218][2], base=tr.tufilla.deck-0.18, eave=base+11.46;
    for(let i=0;i<houseRing.length;i++) {
      const [x,z]=houseRing[i], [u,v]=houseRing[(i+1)%houseRing.length];
      const width=Math.hypot(u-x,v-z);
      const wall=point((x+u)/2,base,(z+v)/2,Math.atan2(v-z,u-x)+Math.PI/2);
      const light=0.81+0.12*wall.dx-0.09*wall.dz;
      for(const [lo,hi,mat,unit] of [[land.waterLevel-3,base+1.23,"rubble",4],[base+1.23,eave,"stone",6]])
        quad(mat,[x,lo,z],[u,lo,v],[u,hi,v],[x,hi,z],limestone,light,width/unit,(hi-lo)/unit);
      block(wall,0,11.21,0,width+0.08,0.25,0.34,0x76513b,"plain");
      quad("plain",at(wall,-width/2,11.21),at(wall,width/2,11.21),
        at(wall,width/2,11.21,0.17),at(wall,-width/2,11.21,0.17),0x503b2e);
      block(wall,0,1.18,0,width,0.2,0.24);
      if(width<2.6 || i>=4 && i<=7) continue;
      const bays=Math.max(1,Math.floor(width/3.3));
      for(let j=0;j<bays;j++) {
        const a=width*((j+0.5)/bays-0.5);
        for(const y of [2.54,7.23]) windowArch(adj(wall,a,y,0.04),0.57,1.66,0x302d2c);
      }
    }
    AP.city.hipRoof(B,houseRing,eave,tile,null,"coppi",osm.roofs[218]);
    const door=turn(adj(intervineas,-9.17,0,4.2),-Math.PI/2);
    windowArch(door,1.16,2.87,0x513224);
    for (const side of [-1,1]) {
      block(door,side*1.41,0,0.06,0.36,2.99,0.33);
      block(door,side*1.41,2.86,0.1,0.56,0.22,0.46);
      for(let j=0;j<3;j++) panel(door,side*0.56,0.19+j*0.84,0.05,0.89,0.69,0x39251d);
    }
    block(door,0,2.7,0.12,2.49,0.16,0.21);
    // Santi Pietro e Paolo, Campo Parignano. Plain rectangular nave,
    // circular west light, three lancets and a separate domed sacristy.
    const parish = point(217,land.high(217,-531),-530,Math.PI);
    block(parish,0,-6,0,16,19,40.5);
    gable(parish,16,40.5,13,2.4);
    windowArch(adj(parish,0,0,20.36),1.43,3.34,0x4c4033);
    const eye = (i,r) => at(parish,Math.cos(i*Math.PI/12)*r,9+Math.sin(i*Math.PI/12)*r,20.39);
    for (let i=0;i<24;i++) {
      triangle(eye(i,1.52),eye(i+1,1.52),at(parish,0,9,20.39),dark,"plain");
      quad("stone",eye(i,1.52),eye(i+1,1.52),eye(i+1,1.79),eye(i,1.79),limestone);
    }
    for (const f of [-5,3,11]) windowArch(turn(adj(parish,8.1,6.6,f),Math.PI/2),0.44,2.33);
    const chapel = adj(parish,10.8,0,-18);
    ring(chapel,-7,6.12,17,6.12,limestone);
    ring(chapel,10,6.29,2.8,5.25,tile,"coppi");
    ring(chapel,12.8,5.25,2.2,2.93,tile,"coppi");
    ring(chapel,15,2.93,0.63,0.44,tile,"coppi");
    cross(adj(chapel,0,15.6));
    ring(adj(parish,2,0,-23),-6,5.1,16,5.1,limestone);
    ring(adj(parish,2,0,-23),10,5.3,2,0,tile,"coppi");

    // Industrial courtyard on the inside of the descent. Ochre mill,
    // ashlar base, stair tower, silos and the long window bays.
    const mill = point(202.5,122.9,-187,-0.82);
    function factory(p,w,d,h,rows,tint) {
      block(p,0,-12,0,w,h+12,d,tint,"plain");
      block(p,0,-7,0,w+0.3,11,d+0.26,0xb9a890);
      block(p,0,h,0,w+0.58,0.37,d+0.58,0x777474,"plain");
      for (let i=0;i<4;i++) {
        const width=i%2 ? d:w;
        const front=adj(turn(p,i*Math.PI/2),0,4.74,(i%2?w:d)/2+0.08);
        facade(front,width,rows,Math.max(1,Math.floor(width/3.76)),(h-5.8)/rows,0x373837);
        for(let j=0;j<=rows;j++) block(front,0,j*(h-5.8)/rows-0.52,0,width+0.3,0.21,0.39);
      }
    }
    factory(mill,31,34,19,4,0xe5a272);
    factory(adj(mill,-7,0,-21),52,10,23,5,0xe9aa7c);
    factory(adj(mill,-15,0,-21),7,11,30,6,0xe7a475);
    factory(adj(mill,24,0,-12),14,23,13,2,0xedc4a4);
    block(mill,0,19.1,0,21,0.56,25,0xbdb9b2,"plain");
    for(let i=-3;i<=3;i++) block(mill,i*2.7,19.62,0,1.13,0.46,18,0x96a2a4,"plain");
    sign(adj(mill,0,2.9,17.45),"MOLINO",8,0.96);
    // Lower service court and stone gallery on the Via Ariosto bend.
    const yard = point(232.3,122.4,-159.3,-0.461);
    block(yard,0,-4,0,23,12,11,0xc7b19f);
    block(yard,0,8,0,23.41,0.42,11.44,0x9e9a93,"plain");
    // Accessible service terrace and pitched stair enclosure.
    block(yard,0,8.42,5.47,23.4,0.64,0.27);
    const office=adj(yard,6.6,8.42,-1);
    block(office,0,0,0,8.5,3.8,6,0xe8c5a5);
    hip(office,8.5,6,3.8);
    facade(adj(office,0,0.86,3.06),8.5,1,3,3.2,dark);
    for (let i=-3;i<=3;i++) {
      windowArch(adj(yard,i*3.1,3.47,5.59),0.7,2.24,0x574e46);
      block(yard,i*3.1-1.42,0,5.57,0.36,8.24,0.33);
    }

    for(let i=-3;i<=3;i++)
      block(yard,i*3.1,-0.1,5.59,1.58,2.52,0.1,0x645f59,"plain");

    // The railway side of the Castellano: low sheds, loading bays, glazed
    // storefronts, photovoltaic rows and the service roads behind them.
    const market=point(413,land.high(413,-110),-109,Math.PI/2);
    block(market,0,-12,0,38,19,37,0xeee9da,"plain");
    block(market,0,7,0,39,0.38,38,0xcac9c1,"plain");
    for (let j=-2;j<=2;j++) for(let i=-5;i<=5;i++)
      block(market,i*2.85,7.41,j*5,2.74,0.15,3.8,0x46525b,"plain");
    sign(adj(market,0,4.4,18.75),"MARKET",12,1.63);
    for(let i=-4;i<=4;i++) panel(market,i*3.94,0.22,18.56,3.7,3.4,0x3c5057);
    function shed(x,z,width,depth,roof) {
      const o=point(x,land.high(x,z),z,Math.PI/2);
      block(o,0,-9,0,width,16,depth,0xe2d6c6,"plain");
      block(o,0,7,0,width+0.9,0.57,depth+0.7,roof,"plain");
      for(let i=0;i<width/5-1;i++)
        for(const s of [-1,1]) panel(o,4-width/2+i*5,-1,s*(depth/2+0.04),3.7,6,0x545e5d);
      for(let i=-width/2+4;i<width/2;i+=8)
        block(o,i,7.6,0,1.66,0.34,depth*0.73,0xc0caca,"plain");
    }
    shed(417,-215,56,32,0xc4c2b9);
    shed(369,-223,24,28,0x924943);
    shed(393,-249,58,14,0xb7b6af);
    shed(380,-178,37,14,0xd4cdc1);
    // River-facing residential fronts and rooftop clerestories of the
    // school across Ponte Nuovo.
    for(const id of [405,423,452,458,494,513,533,554,579,617,627,649,670]) {
      const [h,,poly]=osm.buildings[id];
      let edge=null, widest=0;
      const south=Math.max(...poly.map(v=>v[1]));
      for(let i=0;i<poly.length;i++) {
        const [x,z]=poly[i], [u,v]=poly[(i+1)%poly.length];
        if(Math.abs(x-u)>widest && (z+v)/2>south-3) {
          widest=Math.abs(x-u);
          edge=point((x+u)/2,land.streetLevel((x+u)/2,south), (z+v)/2+0.42,Math.PI/2+Math.atan((v-z)/(u-x)));
        }
      }
      if (!edge || widest<8) continue;
      facade(adj(edge,0,2.7),widest,Math.floor((h-2)/3.35),Math.floor(widest/3.5),3.32,0x454947,id!==494);
      if (id===494) {
        for (let i=-2;i<=2;i++)
          block(edge,i*7.75,h+0.4,-20,5.3,1.52,32,0x747f85,"plain");
      }
    }

    // Stepped pedestals, bronze cloaks and heads. Cecco faces the avenue.
    function monument(x,z,scale,cecco=false) {
      const p=point(x,land.high(x,z)-0.07,z,-Math.PI/2);
      for(const [w,y,h] of [[4,-0.65,0.95],[3.3,0.3,0.36],[2.5,0.66,0.35],[2,1.01,3.6],[2.54,4.61,0.31],[2.84,4.92,0.22]])
        block(p,0,y*scale,0,w*scale,h*scale,w*scale);
      if (cecco) sign(adj(p,0,3.47,1.02),"CECCO D'ASCOLI",1.82,0.36);
      const statue=adj(p,0,5.14*scale);
      for (const [y,r,h,t] of [[0,0.9,0.24,0.9],[0.24,0.67,2.55,0.51],[2.79,0.51,0.53,0.62],
        [3.32,0.62,0.25,0.27],[3.57,0.31,0.53,0.37],[4.1,0.37,0.23,0.16]])
        ring(statue,y*scale,r*scale,h*scale,t*scale,bronze,"plain",10);
      block(statue,0,2.7*scale,0.53*scale,1.22*scale,0.32*scale,0.47*scale,bronze,"plain");
    }
    monument(246.9,7.8,1,true);
    monument(105.3,30.8,0.92);
    rozzi(B,land,{block,triangle});
    // Paved paths and benches in the public gardens. Sample each end
    // separately so short ribbons remain seated on the sloping lawn.
    function path(nodes, width) {
      for(let i=1;i<nodes.length;i++) {
        const [x,z]=nodes[i-1], [u,v]=nodes[i], d=Math.hypot(u-x,v-z);
        const n=Math.ceil(d/2);
        const edge=(t,w)=>{
          const a=lerp(x,u,t)+(z-v)*w/d,b=lerp(z,v,t)+(u-x)*w/d;
          return [a,land.high(a,b)+0.13,b];
        };
        for(let j=0;j<n;j++)
          quad("lastricato",edge(j/n,-width/2),edge(j/n,width/2),edge((j+1)/n,width/2),edge((j+1)/n,-width/2),
            0xf6e5c4,1,width/5,d/n/5);
      }
    }
    path([[46,16],[82,32],[105,31],[135,25],[156,5]],3.8);
    path([[65,7],[82,32],[122,53],[144,37],[105,31],[96,5]],2.8);
    for (let i=0;i<5;i++) {
      const x=75+i*15,z=17+4*Math.sin(i);
      const bench=point(x,land.high(x,z),z,Math.PI/2);
      for(const y of [0.43,0.79]) block(bench,0,y,y===0.43?0:-0.23,2,0.15,y===0.43?0.56:0.1,0x73432a,"plain");
      for(const s of [-1,1]) block(bench,s*0.81,-0.2,0,0.1,0.65,0.38,dark,"plain");
    }
    AP.centro.build(B,land,osm,tr,{point,turn,block,panel,triangle,hip,gable,ring,windowArch,cross,facade,sign});
    for (const [id,label,,,x,z,angle,w] of shops) {
      const base = id===4454831591 ? land.high(417,-215) : land.streetLevel(x,z);
      const p=point(x,base,z,angle);
      sign(adj(p,0,3.52),label,w,Math.min(1.16,w*0.17));
      if (["BAR","PIZZERIA","TRATTORIA","GASTRONOMIA"].includes(label) && id!==6621456063 && (x>-310 || id===637949783)) {
        const color=label==="TRATTORIA"?0x367988:0x9b4435;
        for(let i=0;i<9;i++) {
          const a=w*(i/9-0.5),b=a+w/9;
          quad("plain",at(p,a,3.45),at(p,b,3.45),at(p,b,2.96,1.72),at(p,a,2.96,1.72),i%2?0xf9dfb9:color);
        }
        block(p,0,2.74,1.72,w,0.24,0.08,color,"plain");
      }
    }
  }
  // Bake the sun view once before adding moving cars. Only a depth lookup
  // runs while driving. Alpha-tested crowns keep their irregular silhouettes.
  // The sun does not move, so its shadows are drawn once. A wide map covers the
  // city. A finer one follows the lap, turned to the narrowest strip that holds it.
  function sunlight(renderer, scene, sky, tr) {
    if (!renderer.capabilities?.isWebGL2) return;
    const T = THREE, limit = renderer.capabilities.maxTextureSize || 2048;
    const wide = new T.OrthographicCamera(-800,800,1020,-1020,1,1700);
    wide.position.set(130,974,-405);
    wide.lookAt(-320,134,-165);
    wide.updateMatrixWorld();
    const strip = lapStrip(wide,[...tr.nodes,...tr.pit.nodes],60);
    const depth = new Map(), originals = new Map();
    sky.visible = false;
    scene.traverse(mesh => {
      if (!mesh.isMesh || mesh === sky) return;
      const m = mesh.material, cutout = m.alphaTest ? m.map : null;
      originals.set(mesh, m);
      if (!depth.has(cutout)) depth.set(cutout, new T.MeshDepthMaterial({
        side: T.DoubleSide, map: cutout, alphaTest: cutout ? m.alphaTest : 0, colorWrite: false
      }));
      mesh.material = depth.get(cutout);
    });
    function bake(camera, width, height) {
      // The GPU compares and blends four texels per sample. 16 bits over
      // 1.7 km resolve 3 cm, and the unused colour takes a single byte.
      const depthTexture = new T.DepthTexture(width,height,T.UnsignedShortType);
      depthTexture.compareFunction = T.LessEqualCompare;
      depthTexture.minFilter = depthTexture.magFilter = T.LinearFilter;
      const target = new T.WebGLRenderTarget(width,height,{ depthTexture, format: T.RedFormat,
        minFilter: T.NearestFilter, magFilter: T.NearestFilter });
      renderer.setRenderTarget(target);
      renderer.render(scene,camera);
      return {
        map: { value: depthTexture },
        texel: { value: new T.Vector2(1/width,1/height) },
        matrix: { value: new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse) }
      };
    }
    const city = bake(wide,2048,2048), lap = bake(strip,2048,Math.min(4096,limit));
    renderer.setRenderTarget(null);
    sky.visible = true;
    for (const [mesh, material] of originals) mesh.material = material;
    for (const m of depth.values()) m.dispose();
    const towards = new T.Vector3().setFromMatrixColumn(wide.matrixWorld,2);
    for (const [mesh, m] of originals) if (!m.alphaTest) faceSun(mesh,towards);
    const strength = { value: 0.46 };
    const span = { value: strip.far-strip.near };
    const fine = { lapSun: lap.matrix, lapDepth: lap.map, lapTexel: lap.texel, sunSpan: span, shadeAmount: strength };
    const lookup = `
          float sunShade(highp sampler2DShadow map, highp vec3 p, vec2 texel, float bias) {
            vec2 d = texel*.75;
            float z = p.z - bias;
            return 1. - .25*(texture(map,vec3(p.xy+d,z)) + texture(map,vec3(p.xy-d,z)) +
              texture(map,vec3(p.xy+vec2(d.x,-d.y),z)) + texture(map,vec3(p.xy+vec2(-d.x,d.y),z)));
          }
        `;
    for (const m of new Set(originals.values())) {
      if (m.alphaTest || m.isShaderMaterial) continue;
      const own = m.onBeforeCompile;
      m.onBeforeCompile = shader => {
        own.call(m,shader);
        Object.assign(shader.uniforms, fine, { citySun: city.matrix, cityDepth: city.map, cityTexel: city.texel });
        shader.vertexShader = "uniform mat4 citySun, lapSun; attribute float sunFacing;\nvarying vec3 cityCoord, lapCoord; varying float towardsSun;\n" +
          shader.vertexShader.replace("#include <project_vertex>", `#include <project_vertex>
            towardsSun = sunFacing;
            vec4 sunlit = modelMatrix * vec4(transformed, 1.);
            cityCoord = (citySun * sunlit).xyz * .5 + .5;
            lapCoord = (lapSun * sunlit).xyz * .5 + .5;`);
        shader.fragmentShader = `uniform highp sampler2DShadow cityDepth, lapDepth;
          uniform vec2 cityTexel, lapTexel; uniform float sunSpan; uniform float shadeAmount;
          varying highp vec3 cityCoord, lapCoord; varying float towardsSun;
          float sunEdge(vec2 uv) { return max(abs(uv.x-.5),abs(uv.y-.5)); }
        ` + lookup + shader.fragmentShader.replace("#include <opaque_fragment>", `
            // Every surface is drawn on both sides. The one turned away from
            // the sun needs no map, and a slope climbs across the filter.
            float facing = gl_FrontFacing ? towardsSun : -towardsSun, shade = shadeAmount > 0. ? 1. : 0.;
            if (facing > 0. && shade > 0.) {
              float climb = min(sqrt(1.-min(facing*facing,1.))/facing,5.);
              float fine = 1.-smoothstep(.47,.495,sunEdge(lapCoord.xy));
              float margin = sunEdge(cityCoord.xy), cover = 0.;
              if (fine > 0.) cover = fine*sunShade(lapDepth,lapCoord,lapTexel,(.1+.45*climb)/sunSpan);
              if (fine < 1. && margin < .5)
                cover += (1.-fine)*sunShade(cityDepth,cityCoord,cityTexel,(.1+1.3*climb)/sunSpan);
              shade = mix(1.,cover,smoothstep(0.,.12,facing));
            }
            shade *= 1.-smoothstep(.42,.50,sunEdge(cityCoord.xy));
            outgoingLight *= 1. - shadeAmount * shade * vec3(1.,.94,.76);
            #include <opaque_fragment>`);
      };
    }
    // A car takes the shade of the buildings around it. The sun's light goes and that of the sky
    // stays, as on the road. Cars never leave the finer map, and cast nothing into it.
    const patched = new WeakSet();
    function cover(car) {
      car.traverse(mesh => {
        const m = mesh.material;
        if (!m || m.transparent || m.name === "brake light" || patched.has(m)) return;
        patched.add(m);
        m.onBeforeCompile = shader => {
          Object.assign(shader.uniforms, fine);
          shader.vertexShader = "uniform mat4 lapSun; varying highp vec3 lapCoord;\n" + shader.vertexShader.replace("#include <project_vertex>",
            "#include <project_vertex>\nlapCoord = (lapSun*modelMatrix*vec4(transformed,1.)).xyz*.5+.5;");
          shader.fragmentShader = `uniform highp sampler2DShadow lapDepth; uniform vec2 lapTexel; uniform float sunSpan, shadeAmount;
            varying highp vec3 lapCoord;` + lookup + shader.fragmentShader
            .replace("#include <map_fragment>", `
              float shaded = shadeAmount > 0. ? min(1.9*shadeAmount,1.)*sunShade(lapDepth,lapCoord,lapTexel,.12/sunSpan) : 0.;
              #include <map_fragment>`)
            .replace("#include <lights_fragment_begin>", T.ShaderChunk.lights_fragment_begin.replace(
              /getDirectionalLightInfo\([^;]*;/, "$& directLight.color *= 1.-shaded;"))
            .replace("#include <opaque_fragment>", (m.isMeshPhongMaterial ? "" : "outgoingLight *= 1.-.5*shaded;\n") + "#include <opaque_fragment>");
        };
      });
      return car;
    }
    return { strength, cover, maps: fine, city: { citySun: city.matrix, cityDepth: city.map } };
  }
  // Store the normal of each face, and its cosine with the sun, in its vertices. Working
  // it out per pixel flickers on thin posts and on walls almost along the light.
  function faceSun(mesh, towards) {
    const { index, attributes: { position } } = mesh.geometry, count = index ? index.count : position.count;
    const normals = new Float32Array(position.count*3), facing = new Float32Array(position.count);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    mesh.updateWorldMatrix(true,false);
    for (let i=0;i<count;i+=3) {
      const ids = [i,i+1,i+2].map(j => index ? index.getX(j) : j);
      [a,b,c].forEach((v,j) => v.fromBufferAttribute(position,ids[j]).applyMatrix4(mesh.matrixWorld));
      b.sub(a).cross(c.sub(a));
      for (const j of ids) {
        normals[j*3] += b.x; normals[j*3+1] += b.y; normals[j*3+2] += b.z;
      }
    }
    const sides = new Int8Array(position.count*4);
    for (let j=0;j<facing.length;j++) {
      facing[j] = a.fromArray(normals,j*3).normalize().dot(towards);
      sides.set([a.x*127,a.y*127,a.z*127],j*4);
    }
    mesh.geometry.setAttribute("facing",new THREE.BufferAttribute(sides,4,true));
    mesh.geometry.setAttribute("sunFacing",new THREE.BufferAttribute(facing,1));
  }
  // Roll the sun's camera until the lap, plus a margin in metres, fits the
  // smallest rectangle, with its long side upright.
  function lapStrip(sun, nodes, margin) {
    const points = nodes.map(p => new THREE.Vector3(p.x,p.y,p.z).applyMatrix4(sun.matrixWorldInverse));
    let best;
    for (let degree=0;degree<180;degree++) {
      const roll = degree*Math.PI/180, c = Math.cos(roll), s = Math.sin(roll);
      const xs = points.map(p => p.x*c+p.y*s), ys = points.map(p => p.y*c-p.x*s);
      const left = Math.min(...xs)-margin, right = Math.max(...xs)+margin;
      const bottom = Math.min(...ys)-margin, top = Math.max(...ys)+margin;
      const area = (right-left)*(top-bottom);
      if (right-left<=top-bottom && (!best || area<best.area)) best = { roll, left, right, bottom, top, area };
    }
    const { left, right, bottom, top } = best;
    const camera = Object.assign(sun.clone(), { left, right, bottom, top });
    camera.rotateZ(best.roll);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    return camera;
  }
  AP.sector = { buildings, shops, replaced, grade, materials, groundTexture, build, rivers, sunlight, lapStrip };
})();
