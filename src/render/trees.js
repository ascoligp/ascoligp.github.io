(function () {
  "use strict";
  const { rand, at, tex } = AP.geometry;
  const types = ["plane", "oak", "pine", "cypress"];
  const widths = [0.86, 0.94, 1.03, 0.31];
  const palettes = [
    ["#233422", "#40572b", "#5d7534", "#879944", "#b2b958"],
    ["#1d3024", "#344e28", "#50682d", "#738a3b", "#97a74c"],
    ["#172d23", "#294332", "#425f35", "#65823f", "#90a354"],
    ["#14271e", "#233b29", "#395536", "#517344", "#71834a"],
  ];

  // Paint once per species. Fine branching and irregular leaf clusters leave
  // gaps in the silhouette, including patches of sky inside the crown.
  function paint(c, type) {
    const pine = type === 2, cypress = type === 3, colors = palettes[type];
    const branch = (x, y, u, v, w) => {
      c.lineCap = "round";
      for (const [offset, color, width] of [[0, "#433b31", w], [-w * 0.22, "#80715a", w * 0.28]]) {
        c.strokeStyle = color;
        c.lineWidth = width;
        c.beginPath();
        c.moveTo(x + offset, y);
        c.lineTo(u + offset, v);
        c.stroke();
      }
    };
    const clusters = [];
    function fork(x, y, u, v, width, depth) {
      branch(x, y, u, v, width);
      if (!depth) {
        clusters.push([u, v, 12 + rand() * 20]);
        return;
      }
      for (const side of [-1, 1]) {
        const a = Math.atan2(v - y, u - x) + side * (0.25 + 0.66 * rand());
        const length = (0.42 + rand() * 0.3) * Math.hypot(u - x, v - y);
        fork(u, v, u + length * Math.cos(a), v + length * Math.sin(a), width * 0.56, depth - 1);
      }
    }
    const root = pine ? 249 : 345;
    branch(256, 516, 248, root, cypress ? 28 : 21);
    branch(248, root, 254, 113, 12);
    if (cypress) {
      for (let j = 0; j < 340; j++) {
        const t = rand();
        clusters.push([256 + (rand() - 0.5) * 327 * Math.pow(t, 0.62), 42 + 368 * t, 19 + t * 32]);
      }
    } else {
      for (let j = 0; j < 22; j++) {
        const side = j % 2 ? 1 : -1;
        const y = root - rand() * (pine ? 84 : 145);
        const x = 250 + side * (12 + rand() * 97);
        fork(250, y, x, y - 45 - rand() * 43, 4 + rand() * 6, 3);
      }
    }
    // Fit each branching pattern to a rounded or umbrella-shaped canopy.
    for (const cluster of clusters) {
      const [x, y] = cluster;
      if (!cypress) {
        const a = (x - 256) / 215;
        cluster[0] = Math.min(463, Math.max(49, x));
        cluster[1] = Math.max(49 + 75 * a * a, Math.min(pine ? 140 : 302 - 55 * a * a, y));
      }
    }
    clusters.sort((a, b) => b[1] - a[1]);
    for (const [x, y, radius] of clusters) {
      const base = rand() * 1.15 + (512 - y - 0.23 * x) / 430;
      for (let j = 0; j < 128; j++) {
        const angle = rand() * Math.PI * 2, r = Math.sqrt(rand()) * radius;
        const u = Math.cos(angle) * r, v = Math.sin(angle) * r;
        const light = base - (v + u * 0.38) / radius + rand() * 1.7;
        c.fillStyle = colors[Math.min(4, Math.max(0, Math.floor(light)))];
        c.beginPath();
        c.ellipse(x + u, y + v * (pine ? 0.66 : 1), 2 + rand() * 4.5, 1.3 + rand() * 2,
          angle, 0, Math.PI * 2);
        c.fill();
      }
    }
  }

  function materials(mk) {
    // A separate top view keeps the canopy continuous from the aerial
    // camera. The two upright planes still provide trunks at road height.
    const crown = tex(256, 256, c => {
      for (let i=0;i<110;i++) {
        const a = rand()*2*Math.PI, r = Math.sqrt(rand())*96;
        const x = 128+Math.cos(a)*r, y = 128+Math.sin(a)*r;
        for (let j=0;j<68;j++) {
          const dx = (rand()-0.5)*34, dy = (rand()-0.5)*32;
          c.fillStyle = ["#162f25","#22432e","#385939","#53703b","#779048"][
            clampIndex(2.8+rand()*1.7-r/55-dy/13)];
          c.beginPath();
          c.arc(x+dx,y+dy,2+rand()*6,0,Math.PI*2);
          c.fill();
        }
      }
    }, false);
    mk("canopy", crown, { alphaTest: 0.48, alphaToCoverage: true });
    function clampIndex(x) { return Math.min(4, Math.max(0, Math.floor(x))); }
    types.forEach((name, i) => {
      const map = tex(512, 512, (c) => paint(c, i), false);
      map.name = "tree-" + name;
      mk(map.name, map, { alphaTest: 0.43, alphaToCoverage: true });
    });
  }

  function inside(poly, x, z) {
    let hit = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [a, b] = poly[i], [c, d] = poly[j];
      if ((b > z) !== (d > z) && x < (c - a) * (z - b) / (d - b) + a) hit = !hit;
    }
    return hit;
  }

  // extra: trees the modelled city adds, as [x, z, height of the ground they stand on].
  function landscape(B, land, osm, tr, extra = []) {
    const cells = new Map();
    function cell(x, z) {
      const k = Math.floor(x / 12) * 65536 + Math.floor(z / 12);
      if (!cells.has(k)) cells.set(k, { buildings: [], trees: [] });
      return cells.get(k);
    }
    for (const [, , poly] of osm.buildings) {
      const xs = poly.map(p => p[0]), zs = poly.map(p => p[1]);
      for (let x = Math.min(...xs); x < Math.max(...xs) + 12; x += 12)
        for (let z = Math.min(...zs); z < Math.max(...zs) + 12; z += 12)
          cell(x, z).buildings.push(poly);
    }
    function tree(x, z, type, scale = 1, ground = null, avenue = false, grove = false) {
      // Keep trunks and crowns outside the memorial, portico and garages.
      if ((x+488.1)**2+(z-14.9)**2<26 || (x+1010)**2+(z+5)**2<46) return;
      if (x>-158 && x<8 && z>90+(x+143)*0.185 && z<104+(x+143)*0.185) return;
      if (x > 212 && x < 264 && z < -26 && z > -56) return;
      if (x > 205 && x < 252 && z > -188 && z < -135) return;
      if (x > 66 && x < 148 && z > 0 && z < 44 &&
          (Math.hypot(x-105,z-31)<7 || Math.hypot(x-145,z-10)<6)) return;
      if (Math.hypot(x-219,Math.max(0,Math.abs(z-109.5)-31)) < 46) return;
      if (x>168 && x<185 && z>51 && z<170) return;
      if (x > 339 && x < 404 && Math.abs(z-122-(x-344)*0.593) < 8) return;
      if (x > 303 && x < 470 && z > -265 && z < -160 && !grove) return;
      if (x > 233 && x < 258 && z > -1 && z < 17 && Math.hypot(x-247,z-8)<6) return;
      if (!avenue && x > -1204 && x < -1128 && z > -113 && z < -80) return;
      // Keep the open belfry and west front of San Vittore clear of crowns.
      if (x > -203 && x < -123 && z > -337 && z < -310) return;
      if (x > 118 && x < 158 && z > 101 && z < 140) return;
      const { d, p } = land.nearest(x, z);
      const h = (8 + 5.2 * rand()) * scale, width = widths[type] * h;
      if (p && p.s > 864 && p.s < 1170 && d < 20 + 12 * AP.smooth((930 - p.s) / 60) && z > p.z) return;
      if (z < -339 && z > -440 && (Math.abs(x + 189) < 13 || Math.abs(x + 134 + 0.2 * (z + 351)) < 9)) return;
      if (x > 297 && x < 480 && Math.abs(z + 17 + (x-300)*0.065) < 13) return;
      if (p && d < p.w + AP.runoff(p.s,Math.sign((z-p.z)*p.dx-(x-p.x)*p.dz)) + width * 0.54 + 0.9) return;
      if (cell(x, z).buildings.some(poly => inside(poly, x, z))) return;
      if (osm.water.some(poly => inside(poly, x, z))) return;
      if (p && p.s > 1125 && p.s < 1165 && d < 16) return;
      if (p && p.s > 130 && p.s < 260 && p.w === 3.85 && d < 16) return;
      for (let dx = -12; dx <= 12; dx += 12)
        for (let dz = -12; dz <= 12; dz += 12)
          if (cell(x + dx, z + dz).trees.some(([u, v]) => (x-u)**2 + (z-v)**2 < (grove ? 7 : 16))) return;
      const floor = land.high(x,z)-0.25;
      const y = ground === null || (!avenue && p && d < 30) ? floor : Math.min(floor,ground);
      if (grove && y < land.waterLevel - 0.36) return;
      cell(x,z).trees.push([x,z,y+h,width*0.52]);
      const rotation = rand() * Math.PI;
      const shade = 0.84 + rand() * 0.24;
      // Two perpendicular, double-sided cutouts share the same root and pivot.
      for (const angle of [rotation, rotation + Math.PI / 2]) {
        const dx = Math.cos(angle) * width / 2, dz = Math.sin(angle) * width / 2;
        B.quad("tree-" + types[type], [x-dx,y,z-dz], [x+dx,y,z+dz],
          [x+dx,y+h,z+dz], [x-dx,y+h,z-dz], 0xffffff, shade);
      }
      if (type !== 3 && x > -1220 && x < 520 && z < 200 && z > -550) {
        const tip = (i) => {
          const a = i * Math.PI / 2 + rotation, r = width * 0.55;
          return [x+Math.cos(a)*r,y+h*(i%2 ? 0.82 : 0.73),z+Math.sin(a)*r];
        };
        B.quad("canopy",tip(0),tip(1),tip(2),tip(3),grove ? 0xbbd7cd : 0xf6f7ce,shade);
      }
    }
    const street = tr.at(2339).y - 0.39;
    for (const x of [-1169, -1174, -1187]) tree(x, -121 - (-1169 - x) * 0.26, 0, 1.18, street, true);
    for (let i = 0; i < 5; i++) tree(-1206 - i * 8, -104 + i * 1.7, 0, 1.36, street - i * 1.44, true);
    for(const z of [-8.7,-0.6]) tree(-1022.7,z,3,1.3);
    for(const [x,z] of [[-494,9],[-482,9],[-494,19],[-482,19]]) tree(x,z,1,0.5);
    // Woodland around the cavea, the gardens of the Episcopio, and
    // the opposite side of the pit lane along the Castellano.
    for(let i=0;i<380;i++) {
      const a=rand()*Math.PI, r=55+rand()*39;
      tree(-1038+Math.cos(a)*r,5+Math.sin(a)*r,rand()<0.84?0:3,0.85+rand()*0.72,null,false,true);
    }
    for (let j=0;j<390;j++) {
      const x=-166+rand()*291;
      tree(x,137+rand()*53+0.07*x,j%6===0?3:j%2,0.77+rand()*0.73,null,false,true);
    }
    for(let x=-338;x<-244;x+=8) {
      tree(x,89+rand()*6,3,0.98);
      tree(x,112+rand()*8,0,1.26);
    }
    for(let x=-942;x<-705;x+=8)
      tree(x,52+rand()*18,Math.floor(rand()*2),0.94);
    for (const [x, z] of osm.trees) tree(x, z, 0);
    // On the left of the descent the tree line climbs towards the upper
    // terrace, with a clearing around the mill and the schoolyard.
    for (let s=654;s<868;s+=5.3) {
      const p=tr.at(s);
      for (const r of [12,18,24,30]) {
        const [x,,z]=at(p,-r-rand()*3);
        tree(x,z,rand()<0.5?0:1,0.84+rand()*0.55,null,false,true);
      }
    }
    for (let s=305;s<416;s+=4) {
      const p=tr.at(s);
      const [x,,z]=at(p,p.w+4.5+rand()*2);
      tree(x,z,1,0.43+rand()*0.4,null,false,true);
    }
    for (let z = -73; z < -14; z += 8) {
      tree(-1184, z, 3, 1.15);
      tree(-1174 + rand() * 5, z, 0);
    }
    // Wooded slope below the Icona and the shaded side of the washhouse.
    for (const [cx,cz,rx,rz] of [[-1159,-48,19,29],[-1110,-33,22,17],[-1183,-141,23,16]]) {
      for (let j=0;j<90;j++) {
        const a=rand()*2*Math.PI, d=Math.sqrt(rand());
        tree(cx+rx*d*Math.sin(a),cz+rz*d*Math.cos(a),j%6===0?3:j%2,0.74+rand()*0.8,null,false,true);
      }
    }
    for (const [x,z] of [[-856,-224],[-850,-198],[-879,-218],[-661,-320],[-666,-320],[-873,-193]])
      tree(x,z,0,0.86);
    for (const [x, z, y] of extra) tree(x, z, Math.floor(rand() * 2), 0.8, y - 0.15);
    // Giardini Pubblici, the descent to the Tronto and the riverside promenade.
    for (const [start, end, side, spacing, species] of [
      [16, 215, 1, 13, 2], [310, 408, -1, 11, 3], [492, 1030, 1, 9, 0],
      [550, 940, -1, 18, 1], [1169, 1270, 1, 15, 0], [2350, 2530, 1, 14, 3],
    ]) {
      for (let s = start; s < end; s += spacing) {
        const p = tr.at(s), [x, , z] = at(p, side * (p.w + 6.7 + 2.5 * rand()));
        tree(x, z, species);
      }
    }
    for (const poly of osm.parks) {
      const xs = poly.map(p => p[0]), zs = poly.map(p => p[1]);
      const x0 = Math.min(...xs), z0 = Math.min(...zs);
      const w = Math.max(...xs) - x0, h = Math.max(...zs) - z0;
      for (let i = 0; i < Math.min(1400, w * h / 46); i++) {
        const x = x0 + rand() * w, z = z0 + rand() * h;
        if (inside(poly, x, z)) tree(x, z, Math.floor(rand() * 4), 0.88 + rand() * 0.5);
      }
    }
    for (const poly of osm.water) {
      for (let j = 1; j < poly.length; j++) {
        const [x, z] = poly[j], [u, v] = poly[j-1];
        const steps = Math.ceil(Math.hypot(u - x, v - z) / 8);
        for (let i = 0; i < steps; i++) {
          const t = (i + rand()) / steps;
          tree(x + (u-x) * t + rand()*9-4.5, z + (v-z) * t + rand()*9-4.5, rand() > 0.5 ? 0 : 1);
        }
      }
    }
    // Low shrubs sit on the sloping bank itself, under the crowns. Two
    // intersecting leaf clusters hide bare trunks at shallow camera angles.
    function scrub(x,z) {
      if ((z < -336 && z > -450 && (Math.abs(x + 190) < 11 || Math.abs(x+134+0.2*(z+351))<6)) ||
        (x > 288 && x < 480 && Math.abs(z+17+(x-300)*0.065)<11) ||
        (x > 337 && x < 408 && Math.abs(z-122-(x-344)*0.593)<6)) return;
      const {p,d} = land.nearest(x,z);
      const r = 1.7 + rand()*1.8;
      if (p && d < p.w+r+0.9) return;
      const y = land.high(x,z);
      if (y < land.waterLevel+0.04 || cell(x,z).buildings.some(poly=>inside(poly,x,z))) return;
      const tint = rand()<0.5 ? 0xa2bba3 : 0xd3c58f;
      const a = rand()*Math.PI;
      for (const angle of [a,a+Math.PI/2]) {
        const dx = Math.cos(angle)*r, dz = Math.sin(angle)*r;
        B.quad("canopy",[x-dx,y-r*0.49,z-dz],[x+dx,y-r*0.49,z+dz],
          [x+dx-dz*0.7,y+r*0.95,z+dz+dx*0.7],[x-dx-dz*0.7,y+r*0.95,z-dz+dx*0.7],tint,0.87);
      }
    }
    // Compact greenery on the ledge between the switchbacks and in
    // the uphill gaps between the houses, with room for both carriageways.
    for (let s=325; s<394; s+=2.4) {
      const p = tr.at(s), [x,,z] = at(p,p.w+3.8);
      scrub(x,z);
    }
    for (const [x,z] of [[249,-81],[244,-85],[236,-104],[238,-118],[240,-121],
      [244,-125],[246,-130],[241,-135],[236,-133],[232,-124],[242,-129],[250,-141],
      [264,-120],[270,-125],[275,-113],[273,-106],[269,-97],[272,-100]]) {
      tree(x,z,1,0.72,null,false,true);
      scrub(x,z);
    }
    for (let s=493; s<=553; s+=3.8) {
      const p=tr.at(s), [x,,z]=at(p,p.w+4.5);
      tree(x,z,1,0.76,null,false,true);
      scrub(x,z);
    }
    // Layer both shores. Alternate low growth, dark broad-leaved canopy
    // and taller crowns. Use the same clearance tests as roadside trees.
    for (const poly of osm.water) {
      for (let i=0;i<poly.length;i++) {
        const [x,z]=poly[i], [u,v]=poly[(i+1)%poly.length];
        const length=Math.hypot(u-x,v-z);
        if (!length) continue;
        for (let d=0;d<length;d+=3.8) {
          const t = (d + rand()*3.8)/length;
          const a = x + (u-x)*t, b = z+(v-z)*t;
          if (a < -660 || a > 429 || b > 176 || b < -487) continue;
          for (const side of [-1,1]) {
            for (const row of [4,8,13,18,24,31]) {
              const r = (row+4*rand()-2)*side;
              const X = a+(v-z)*r/length, Z = b-(u-x)*r/length;
              if (X>338 && X<461 && Z<-159 && Z>-270 && row>15) continue;
              if (X>282 && Z>47 && Z<151 && X<345) continue;
              if (X>-308 && X<-110 && Z<-443) continue;
              if (inside(poly,X,Z)) continue;
              if (row <= 13) scrub(X,Z);
              const shrub = row===4 || rand()<0.17;
              tree(X,Z,rand()<0.55 ? 1:0,shrub ? 0.33+rand()*0.32 : 0.97+rand()*0.65,null,false,true);
            }
          }
        }
      }
    }
    // Narrow city-side shelf above both channels. A close double row
    // maintains cover where larger trees would overhang the asphalt.
    for (let s=493;s<1130;s+=2.2) {
      const p=tr.at(s);
      for (const r of [5,8,11]) {
        const [x,,z]=at(p,p.w+r+rand()*1.8);
        scrub(x,z);
      }
    }
    // Reuse the placement grid for the touring camera. Fade the required
    // clearance at the edge of a crown to avoid a jump when orbiting.
    tree(5.18,15.2,1,0.63);
    for (const x of [-104,-96,-85,-76]) tree(x,-18,0,1.06);
    // Shaded walk from the parking pavilion to the Campo Squarcia.
    for(const [side,stations] of [[-1,[194,208,223,242,256,269,342,360,382,399,437,449,464,478]],
      [1,[92,106,291,304,318,346,361,375,392,407,422,437,451,486]]]) {
      for(const s of stations) {
        const [x,,z]=at(tr.pit.at(s),side*(s<270 && s>120 ? 17 : 10.1));
        tree(x,z,s%3,1.12);
      }
    }
    // Outside the arena only, clear of the north gates and pit exit.
    for(const [x,z] of [[193,35],[201,29],[210,25],[222,24],[234,27],
      [255,53],[268,75],[179,166],[193,180],[240,182]]) tree(x,z,0,0.96);
    for (const cell of cells.values()) cell.buildings = null;
    return (x,z) => {
      const ground = land.high(x,z);
      let top = ground;
      const i=Math.floor(x/12), j=Math.floor(z/12);
      for (let a=i-1;a<=i+1;a++) for (let b=j-1;b<=j+1;b++) {
        const c = cells.get(a*65536+b);
        if (!c) continue;
        for (const [u,v,h,r] of c.trees) {
          const d=Math.hypot(u-x,v-z);
          top=Math.max(top,AP.lerp(h,ground,AP.smooth((d-r+1)/4)));
        }
      }
      return top;
    };
  }
  AP.trees = { materials, landscape, paint, inside };
})();
