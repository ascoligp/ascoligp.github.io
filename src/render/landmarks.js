(function () {
  "use strict";
  const { at, adj } = AP.geometry;
  const stone = 0xe9dfca;

  // A through arch with a vaulted soffit. The surrounding piers are separate
  // so several openings can share columns, as in the loggia over Porta Tufilla.
  function arch(B, p, x, spring, radius, top, depth, trim, material="stone") {
    const n = radius > 2 ? 24 : 12;
    const point = (angle, r, face) => at(p, x + Math.cos(angle) * r, spring + Math.sin(angle) * r, face);
    for (let i = 0; i < n; i++) {
      const a = i * Math.PI / n, b = (i + 1) * Math.PI / n;
      for (const sign of [-1, 1]) {
        const d = sign * depth / 2;
        const u = point(a, radius, d), v = point(b, radius, d);
        const left = radius * Math.cos(a) / 6, right = radius * Math.cos(b) / 6;
        B.push(material, [u, v, [v[0], p.y + top, v[2]], [u[0], p.y + top, u[2]]], stone, 0.9,
          [left, (u[1] - p.y) / 6, right, (v[1] - p.y) / 6, right, top / 6, left, top / 6],
          [0, 1, 2, 0, 2, 3]);
        const f = d + sign * 0.035;
        B.quad(material, point(a + 0.004, radius, f), point(b - 0.004, radius, f),
          point(b - 0.004, radius + trim, f), point(a + 0.004, radius + trim, f),
          0xfff3db, 0.82 + (i % 3) * 0.06, 0.17, 0.2);
      }
      B.quad(material, point(a, radius, -depth / 2), point(b, radius, -depth / 2),
        point(b, radius, depth / 2), point(a, radius, depth / 2), 0x938776, 0.63,
        Math.PI * radius / (6 * n), depth / 6);
    }
  }

  function gate(B, tr) {
    const {centre,radius:r,half,spring}=tr.tufilla.gateway;
    const g = tr.at(centre), span = 13.4, depth = 2*half;
    const block = (x, y, w, h, d = depth, col = stone) =>
      B.box(adj(g, x, y), w, h, d, col, "stone");
    const pier = span / 2 - r;
    for (const side of [-1, 1]) {
      block(side * (r + pier / 2), -2, pier, 11.5);
      for (let j = 0; j < 8; j++)
        block(side * (r + 0.23), j * 0.55, 0.46, 0.53, depth + 0.09, 0xfff3db);
    }
    arch(B, g, 0, spring, r, 9.5, depth, 0.48);
    block(0, 9.5, span, 2.6);
    block(0, 11.9, span + 0.24, 0.24, depth + 0.22);
    for (const face of [-1, 1]) {
      for (let i = -4; i <= 4; i++)
        B.box(adj(g, i * 0.96, 9.62, face * 2.77), 0.43, 0.59, 0.47, 0xb7aa92, "stone");
      B.box(adj(g, 0, 10.2, face * 2.77), 8.8, 0.24, 0.55, stone, "stone");
    }
    for (const x of [-2.9, 0, 2.9]) arch(B, g, x, 14.8, 1.22, 16.65, depth, 0.16);
    for (const sign of [-1, 1]) {
      block(sign * 5.41, 12.1, 2.58, 4.55);
      block(sign * 1.45, 12.1, 0.46, 4.55);
      for (const y of [12.13, 14.62]) block(sign * 1.45, y, 0.68, 0.18, depth + 0.1);
      const z = sign * 2.6;
      B.push("stone", [at(g, -6.7, 16.65, z), at(g, 6.7, 16.65, z), at(g, 0, 18.5, z)],
        0xc98e72, 0.88, [0, 0, 2, 0, 1, 0.6], [0, 1, 2]);
      B.quad("coppi", at(g, sign * 7.05, 16.59, -2.95), at(g, sign * 7.05, 16.59, 2.95),
        at(g, 0, 18.53, 2.95), at(g, 0, 18.53, -2.95), 0xffffff, sign > 0 ? 1 : 0.8, 2, 2);
    }
    block(0, 16.42, 13.8, 0.23, 5.6, 0xc69b79);
  }

  function campanile(B, p) {
    const size = 4.2;
    const band = (y, height, width = size) => B.box(adj(p, 0, y), width, height, width, stone, "stone");
    band(-3, 14.8);
    // Four thin walls enclose a hollow belfry. Paired lower windows and the
    // single upper opening are cut all the way through each wall.
    for (const [base, count, rise] of [[11.8, 2, 1.65], [15.1, 2, 1.65], [18.4, 1, 1.9]]) {
      band(base, 0.2, 4.36);
      const top = base + (count === 1 ? 3.55 : 3.3);
      const radius = count === 1 ? 0.93 : 0.45;
      for (let i = 0; i < 4; i++) {
        const angle = i * Math.PI / 2;
        const face = adj({ ...p, dx: Math.cos(angle), dz: Math.sin(angle) }, 0, 0, 1.88);
        const edge = count === 1 ? radius : 1.02;
        for (const side of [-1, 1])
          B.box(adj(face, side * (2.1 + edge) / 2, base), 2.1 - edge, top - base, 0.44, stone, "stone");
        if (count === 2) {
          B.box(adj(face, 0, base), 0.24, top - base, 0.44, stone, "stone");
          B.box(adj(face, 0, base + rise - 0.12), 0.36, 0.14, 0.54, 0xf6ebd0);
        }
        for (const x of count === 1 ? [0] : [-0.57, 0.57])
          arch(B, face, x, base + rise, radius, top, 0.44, 0.12);
      }
    }
    B.box(adj(p, 0, 20.95), 0.24, 0.23, 3.96, 0x504439);
    for (let i = 0; i < 16; i++) {
      const ring = (k, r, y) => at(p, r * Math.cos(k * Math.PI / 8), y, r * Math.sin(k * Math.PI / 8));
      for (const [y, a, b, h] of [[19.2, 0.69, 0.49, 0.32], [19.52, 0.49, 0.31, 1.46]])
        B.quad("plain", ring(i, a, y), ring(i + 1, a, y), ring(i + 1, b, y + h),
          ring(i, b, y + h), 0x526755, 0.72 + Math.sin(i * Math.PI / 8) * 0.28);
    }
    band(21.95, 0.3, 4.55);
    for (let i = 0; i < 4; i++) {
      const face = { ...p, dx: Math.cos(i * Math.PI / 2), dz: Math.sin(i * Math.PI / 2) };
      B.push("coppi", [at(face, -1.65, 22.25, 1.65), at(face, 1.65, 22.25, 1.65), at(face, 0, 26.6)],
        0xcd9f78, 0.63 + i * 0.1, [0, 0, 1, 0, 0.5, 1.4], [0, 1, 2]);
    }
    B.box(adj(p, 0, 26.45), 0.08, 1.1, 0.08, 0x3e403f);
  }
  // Local X follows the deck. Masonry between the openings runs down to the banks.
  function bridge(B, p, start, end, depth, top, openings) {
    const center = (start + end) / 2, length = end - start;
    let last = start;
    for (const [x, radius, spring] of openings) {
      const edge = x - radius;
      B.box(adj(p, (last + edge) / 2, -35), edge - last, top + 35, depth, stone, "stone");
      arch(B, p, x, spring, radius, top, depth, radius > 8 ? 0.85 : 0.52);
      last = x + radius;
    }
    B.box(adj(p, (last + end) / 2, -35), end - last, top + 35, depth, stone, "stone");
    B.box(adj(p, center, top), length, 0.32, depth + 0.52, 0xfff0d7, "stone");
    B.box(adj(p, center, top + 0.32), length, 0.05, depth - 0.55, 0x68676a);
    for (const side of [-1, 1]) {
      const edge = side * (depth / 2 - 0.12);
      B.box(adj(p, center, top + 0.32, edge), length, 0.91, 0.44, stone, "stone");
      B.box(adj(p, center, top + 1.23, edge), length, 0.14, 0.59, 0xfff3df);
      for (let x = start + 2; x < end; x += 8)
        B.box(adj(p, x, top + 0.32, edge), 0.6, 1.18, 0.65, stone, "stone");
    }
  }

  // Match the sections with freestanding lamps in the survey. Use the
  // current shoulder elevation and sink the plinth into the actual mesh.
  function streetLights(B, tr, land, osm) {
    const iron = 0x343737;
    for (const [start,end] of [[0,1326],[1550,1551],[2378,2980],[3308,3511]]) {
      for (let s=start;s<end;s+=28.8) for (const side of [-1,1]) {
        if ((s===2378 && side>0) || (s===3308 && side>0) || AP.runoff(s,side) || !AP.hasBarrier(s,side) || Math.abs(s-tr.tufilla.crossing)<11 ||
          Math.abs(s-tr.tufilla.oldBridge)<5 || (s>1120 && s<1167)) continue;
        const p=tr.at(s), q=adj(p,side*(p.w+0.85));
        const {p:near,d}=land.nearest(q.x,q.z);
        if (!near || d<near.w+0.69 || tr.pit.nodes.some(v => Math.hypot(v.x-q.x,v.z-q.z)<v.w+1)) continue;
        if (osm.buildings.some(([, ,poly]) => AP.trees.inside(poly,q.x,q.z))) continue;
        const ground=land.high(q.x,q.z), pavement=land.streetLevel(q.x,q.z);
        const base=Math.min(ground,pavement,p.y)-0.62;
        const level=s>266 && s<1460 ? p.y-0.04 : Math.max(ground,pavement);
        const pole={...q,y:level};
        B.box({...pole,y:base},0.35,level-base+0.31,0.35,0x81796b,"stone");
        B.box(pole,0.14,6.21,0.14,iron);
        B.box(adj(pole,-0.52*side,6.08),1.16,0.13,0.16,iron);
        B.box(adj(pole,-side,5.98),0.56,0.19,0.4,iron);
        B.box(adj(pole,-side,5.79),0.46,0.21,0.34,AP.geometry.lit(0xf4efe4));
      }
    }
  }
  function maggioreDetails(B, land) {
    // Measured centreline between the two kerbs of the surveyed deck.
    const deck = (s,r=0,h=0) => {
      const t=s/89;
      return adj({x:303.98+89.38*t,z:-15.98-6.21*t,y:141+0.23*t,
        dx:0.9976,dz:-0.0693},r,h);
    };
    const iron = 0x413f3a;
    for (const side of [-1,1]) {
      for (const s of [10,31,57,83]) {
        const p = deck(s,side*6.28,0.07);
        B.box(p,0.28,0.62,0.28,iron);
        B.box(adj(p,0,0.6),0.105,3.54,0.105,iron);
        B.box(adj(p,0,3.28),0.16,0.1,1.34,iron);
        for (const f of [-0.56,0,0.56]) {
          const y=f===0 ? 4.1 : 3.36;
          B.box(adj(p,0,y-0.05,f),0.35,0.09,0.35,iron);
          B.box(adj(p,0,y,f),0.28,0.44,0.28,AP.geometry.lit(0xffefd1));
          B.box(adj(p,0,y+0.44,f),0.4,0.11,0.4,iron);
          B.box(adj(p,0,y+0.55,f),0.16,0.08,0.16,iron);
        }
      }
      const line = (s,r) => at(deck(s,side*r,0.045));
      B.quad("plain",line(4,4.14),line(85,4.14),line(85,4.26),line(4,4.26),0xebe4d5);
      // Carry the projecting moulding back into the arch masonry.
      B.box(deck(46.5,side*6.86,-0.51),1.25,0.33,75,0xfff0d7,"stone");
    }
    for (let s=7;s<=80;s+=6) B.box(deck(s,0,0.042),0.125,0.015,3,0xe9e5d7);
    // Carry the east landing into the OSM road towards Via Genova.
    const verge = (x,r) => {
      const z=-23.7-(x-395.2)*0.044+r;
      return [x,Math.max(141.25,land.high(x,z)+0.15),z];
    };
    for(let x=393;x<477;x+=2) {
      for (const r of [-6.2,6.2]) {
        const a=verge(x,r), b=verge(x+2,r);
        const foot=([x,y,z]) => [x,Math.min(y-0.6,land.high(x,z)-1),z];
        B.quad("stone",foot(a),foot(b),b,a,stone,0.87,0.4,1);
      }
      for (const [a,b] of [[-6.2,-4.55],[-4.55,4.55],[4.55,6.2]]) {
        const walk=a!==-4.55;
        B.quad(walk?"lastricato":"strada",verge(x,a),verge(x+2,a),verge(x+2,b),verge(x,b),
          walk?0xeadfc9:0xe3e1df,1,0.4,(b-a)/5);
      }
    }
  }
  // Road opening of Ponte Nuovo. Keep the full clear span under the
  // barrel. The rusticated courses turn into radial blocks at the head.
  function tufillaPortal(B,p,r,spring,depth,top) {
    const limestone=0xe6e1d8, rim=0xfff9e9, outer=r+1.12;
    for(const face of [-1,1]) {
      const wall=depth/2;
      const stoneAt=(x,y,d)=>at(p,x,y,face*(wall+d));
      const block=(x,y,w,h,d,color=limestone,light=1)=>
        B.box(adj(p,x,y,face*(wall+d/2-0.01)),w,h,d+0.02,color,"travertine",light);
      for(const side of [-1,1]) {
        const extent=side<0 ? 7.6 : 9.7;
        block(side*(r+0.19),-0.6,0.38,spring+0.6,0.26,rim);
        block(side*(r+0.32),-0.6,0.64,1.55,0.32);
        block(side*(r+0.32),0.95,0.64,0.16,0.38,rim);
        block(side*(r+0.57),spring-0.18,1.14,0.18,0.32,rim);
        // Follow the extrados instead of bridging across the opening.
        const edge=y=>Math.sqrt(Math.max(0,outer*outer-Math.max(0,y-spring)**2));
        for(let i=0;i<15;i++) {
          const y=1.12+i*0.78, h=y+0.72;
          const a=edge(y), b=edge(h);
          const A=stoneAt(side*a,y,0.13), D=stoneAt(side*extent,y,0.13);
          B.quad("travertine",A,D,stoneAt(side*extent,h,0.13),stoneAt(side*b,h,0.13),
            limestone,0.81+0.03*(i%3),(extent-a)/6,0.12);
          B.quad("plain",A,D,stoneAt(side*extent,y,0),stoneAt(side*a,y,0),0x554f49,0.72);
        }
      }
      // A recessed archivolt inside the larger wedge stones.
      const polar=(angle,radius,d)=>stoneAt(radius*Math.cos(angle),spring+radius*Math.sin(angle),d);
      for(let i=0;i<25;i++) {
        const a=i*Math.PI/25, b=(i+1)*Math.PI/25;
        const key=i===12, d=key?0.34:0.19, end=outer+(key?0.26:0);
        const ring=(u,v,z,color,light,gap)=>B.quad("travertine",
          polar(a+gap,u,z),polar(b-gap,u,z),polar(b-gap,v,z),polar(a+gap,v,z),color,light,0.14,(v-u)/6);
        ring(r,outer,0.055,0x63594e,0.9,0);
        ring(r,r+0.32,0.26,rim,1,0.001);
        ring(r+0.36,end,d,limestone,0.86+0.05*(i%3),0.004);
        B.quad("travertine",polar(a,r,0.26),polar(b,r,0.26),
          polar(b,r,-0.25),polar(a,r,-0.25),0xb9b5ad,0.62,0.14,0.09);
      }
      block(1.05,top-0.89,17.3,0.23,0.17);
      block(1.05,top-0.66,17.3,0.13,0.29,rim);
      block(1.05,top-0.53,17.3,0.51,0.11,limestone,0.78);
    }
  }

  // The promenade is a separate deck above Via Porta Tufilla. The
  // coarse DEM can be several metres lower at the rear edge. Add the
  // missing upper surface without raising any part of the underpass.
  function promenade(tr,osm) {
    const road=[], sections=[];
    const profile=[[0,0],[0.22,0.065],[2.5,0.09],[16,0.18],[20,-0.38]];
    for(let s=870;s<=1186;s+=2) {
      const p=tr.at(s), setback=12*AP.smooth((930-s)/60);
      const shoulder=Math.max(2.4,AP.runoff(s,-1)+0.23);
      const q=adj(p,-p.w-shoulder-setback,tr.tufilla.bankRise(p));
      road.push(q);
      // End the upper road against the back of the impact barrier.
      // Cross sections stay parallel to the bridge, even as the lower
      // lane turns across the old alignment.
      const {x,y}=q, z=Math.max(-329.8,AP.lerp(q.z+9,-329.4,AP.smooth((s-1152)/18)));
      sections.push(profile.map(([d,h])=>[x,y+h,z+d]));
    }
    // X is strictly decreasing. Parallel edges keep the strips disjoint
    // even at the tight bend. Use the same planes for trees and buildings.
    function section(x) {
      let i=0,j=sections.length-1;
      while(j-i>1) {
        const m=(i+j)>>1;
        if(sections[m][0][0]>x) i=m;
        else j=m;
      }
      const [a,y,b]=sections[i][0], [u,h,v]=sections[j][0];
      const f=AP.clamp((x-a)/(u-a),0,1);
      return {y:AP.lerp(y,h,f),z:AP.lerp(b,v,f)};
    }
    function level(x,z) {
      if(x>sections[0][0][0] || x<sections.at(-1)[0][0] || z< -335 || z> -280) return -Infinity;
      const {y,z:rear}=section(x), d=z-rear;
      if(d< -1e-6) return -Infinity;
      for(let k=1;k<profile.length;k++) {
        const [start,h]=profile[k-1], [end,t]=profile[k];
        if(d<=end) return y+AP.lerp(h,t,(d-start)/(end-start));
      }
      return -Infinity;
    }
    // The survey splits Bartolomei and the square at the service
    // road. Both ways have the same width and share this node.
    const [width,,river]=osm.roads.find(r=>r[3]==="Lungotronto Emidio Bartolomei");
    const link=osm.roads.find(r=>r[3]==="Piazza Giovanni Giacomini" && r[0]===width);
    const line=river.concat(link[2].slice(1));
    function lane(q) {
      const i=line.findIndex(([x])=>x>=q.x);
      if(i<=0) return null;
      const [x,z]=line[i-1], [u,v]=line[i];
      const centre=AP.lerp(z,v,(q.x-x)/(u-x));
      const near=Math.max(q.z+0.12,centre-width/2);
      const far=Math.max(near,centre+width/2);
      return [[q.x,q.y,near],[q.x,q.y,far]];
    }
    return {road,sections,level,lane,section};
  }

  // Piazza Giovanni Giacomini. The two OSM half rings and their
  // approaches are part of osm.surfaces. The median is inside the
  // inner kerb (centreline radius 8.5 m, carriageway width 4.7 m).
  function giacomini(B,land,modern,deck) {
    const x=-192.45,z=-319.75;
    const p={x,y:land.streetLevel(x,z),z,dx:1,dz:0};
    const edge=(i,r,h)=>at(p,r*Math.cos(i*Math.PI/20),h,r*Math.sin(i*Math.PI/20));
    for(let i=0;i<40;i++) {
      const j=i+1;
      B.quad("stone",edge(i,5.87,-0.53),edge(j,5.87,-0.53),edge(j,5.87,0.19),edge(i,5.87,0.19),stone);
      B.quad("travertine",edge(i,5.87,0.19),edge(j,5.87,0.19),edge(j,5.25,0.19),edge(i,5.25,0.19),0xfff3db);
      B.push("lawn",[edge(i,5.25,0.19),edge(j,5.25,0.19),at(p,0,0.34)],
        0x92ac69,1,[i/4,0,j/4,0,0,1],[0,1,2]);
      B.quad("plain",edge(i,6.51,0.028),edge(j,6.51,0.028),edge(j,6.39,0.028),edge(i,6.39,0.028),0xf0edde);
    }
    // Sidewalks across the bridge, centre dashes and the square's
    // entrance. Both decks meet above the arch, independent of the DEM.
    const bridge={...modern,y:deck};
    for(const side of [-1,1]) {
      B.box(adj(bridge,41,0,side*4.86),97,0.13,2.37,stone,"lastricato");
      B.box(adj(bridge,41,0,side*3.47),97,0.025,0.13,0xe9e5db);
    }
    for(let f=0;f<=87;f+=6) B.box(adj(bridge,f,0),2.6,0.024,0.12,0xeae6da);
    // Flare the west turn into the surveyed width of Bartolomei.
    const left=at(bridge,-7.2,0.018,3.68), right=at(bridge,-7.2,0.018,-3.68);
    const a=[-195.2,deck+0.28,-327.2], b=[-189.1,deck+0.28,-327.2];
    B.quad("strada",left,right,b,a,0xffffff,1,1.5,2.4);
    B.quad("strada",[-200,deck+0.022,-336.9],left,a,[-200,deck+0.025,-330.52],0xffffff,1,1,1.32);
    // Paved court and Blue Zone spaces beside the service road.
    const court={x:-207.4,y:deck+0.205,z:-319.5,dx:1,dz:0};
    B.box(adj(court,0,-0.6),22,0.6,8.35,0xd4cbbc,"lastricato");
    for(let i=-3;i<=3;i++)
      B.box(adj(court,i*2.52,0.012),0.1,0.022,4.67,0x55749c);
    for(const [x,z] of [[-204,-329],[-204,-310],[-180,-329]]) {
      const post={...court,x,z,y:land.high(x,z)};
      B.box(adj(post,0,-0.3),0.31,0.88,0.31,0x41413f);
      B.box(post,0.13,5.46,0.13,0x373c40);
      B.box(adj(post,0,5.46),0.68,0.13,0.68,0x303738);
      B.box(adj(post,0,5.24),0.53,0.22,0.53,AP.geometry.lit(0xffefcf));
    }
    for(let j=-3;j<=3;j++) B.box(adj(bridge,-4.7,0.025,j*0.91),2.36,0.012,0.45,0xf5f2e7);
  }

  function bridges(B, tr, land, omit = []) {
    // Ponte Nuovo has a fourth, smaller opening over Via Porta Tufilla.
    const { deck, radius, spring } = tr.tufilla;
    const crossing = tr.at(tr.tufilla.crossing);
    const deckHeight = deck - crossing.y;
    // Normalise the skew basis so a metre across the opening is
    // exactly one metre perpendicular to the road.
    const projection=-0.045*crossing.dz-0.999*crossing.dx;
    const modern = { ...crossing, rx:0.045/projection, rz:-0.999/projection };
    // The stone slab and asphalt add 0.37 m above the arch masonry.
    const depth=2*tr.tufilla.underpass.half;
    bridge(B, modern, -7.6, 90, depth, deckHeight - 0.37,
      [[0, radius, spring], [21, 11, -4], [47, 12.4, -5.4], [73, 11, -4]]);
    tufillaPortal(B,modern,radius,spring,depth,deckHeight-0.37);
    // The old crossing is lower and narrower. Both bearings follow the local OSM ways.
    const street = tr.at(tr.tufilla.oldBridge);
    const old = { ...adj(street, street.w + 1.4), dx: -0.98, dz: -0.2 };
    bridge(B, old, 0, 82, 5.3, -0.37,
      [[14, 10, -11.6], [41, 13.5, -14.9], [68, 10, -11.6]]);
    // Close the wedge between the skew bridge and the outside of the barrier.
    const edge = (s) => at(tr.at(s), street.w, -0.015);
    B.quad("plain", edge(street.s - 2.8), edge(street.s + 2.8),
      at(old, 0, 0, 2.65), at(old, 0, 0, -2.65), 0x68676a);
    const maggiore = { x: 300, z: -18, y: 141, dx: -0.052, dz: -0.999 };
    const ownMaggiore = !omit.includes("maggiore");
    if (!ownMaggiore) maggioreDetails(B,land);
    if (ownMaggiore)
      bridge(B, maggiore, 0, 96, 14, 0.3,
        [[16, 12, -14], [48, 14, -16], [80, 12, -14]]);

    // Ponte Maggiore has a flared west abutment. Close the space from
    // the curved racing shoulder to the straight edge of the bridge deck.
    const strip = t => {
      const p=tr.at(t), a=at(p,p.w+0.99,-0.09);
      const u=(t-282)/22;
      const b=ownMaggiore ? at(maggiore,0,0.65,-7+14*u) :
        [305+u,141.26-0.11*u,-8.99-13.6*u];
      return [a,b];
    };
    for (let s=282;s<304;s++) {
      const [a,b]=strip(s), [c,d]=strip(s+1);
      B.quad("strada",a,c,d,b,0xe3e1df,1,0.25,2.4);
      if (s===282 || s===303) {
        const [u,v]=s===282 ? [a,b]:[c,d];
        const foot = ([x,y,z]) => [x,y-14,z];
        B.quad("stone",foot(u),foot(v),v,u,stone,0.84,2,2.8);
        const corner = s===282 ? [292.15,141.09,-2.4] : [295.5,139.95,-34];
        B.push("lastricato",[u,corner,v],stone,1,[0,0,1.3,1,2.5,0],[0,1,2]);
        B.quad("stone",foot(u),foot(corner),corner,u,stone,0.84,2,2.8);
        B.quad("stone",foot(v),foot(corner),corner,v,stone,0.84,2,2.8);
      }
    }

    // Tie the far abutments into the streets on the opposite banks.
    for (const [p, end, width, height, distance] of [
      [modern, 90, 13, deckHeight, 42], [old, 82, 5.3, 0, 48], [maggiore, 96, 14, 0.67, 16],
    ]) {
      if (p === maggiore && !ownMaggiore) continue;
      const a = adj(p, end, height), b = adj(a, distance);
      b.y = land.streetLevel(b.x, b.z);
      const edge = width / 2;
      B.quad("plain", at(a, 0, 0, -edge), at(a, 0, 0, edge), at(b, 0, 0, edge), at(b, 0, 0, -edge), 0x68676a);
      for (const f of [-edge, edge])
        B.quad("stone", at(a, 0, -16, f), at(b, 0, -16, f), at(b, 0, 0, f), at(a, 0, 0, f),
          stone, 0.9, distance / 6, 2.7);
    }

    giacomini(B,land,modern,deck);
    const {road,sections}=land.promenade;
    for (let i=1;i<road.length;i++) {
      const a=road[i-1], b=road[i], s=a.s;
      B.quad("stone", at(a, 0, -16), at(b, 0, -16), at(b), at(a), stone, 0.88, 0.34, 2.7);
      const endA=sections[i-1][0],endB=sections[i][0];
      const laneA=land.promenade.lane(a), laneB=land.promenade.lane(b);
      if(laneA && laneB) {
        const [u,v]=laneA, [w,t]=laneB;
        B.quad("lastricato",at(a),at(b),w,u,stone,1,0.5,0.54);
        if(u[2]<v[2] || w[2]<t[2]) B.quad("strada",u,w,t,v,0xffffff,1,0.4,1.4);
        B.quad("lastricato",v,t,endB,endA,stone,1,0.5,0.38);
        if(s<1160 && s>1096 && i%3===0) {
          const mid=([x,y,z],v,h)=>[x,y+0.024,(z+v[2])/2+h];
          B.quad("plain",mid(u,v,-0.064),mid(w,t,-0.064),mid(w,t,0.064),mid(u,v,0.064),0xe5e2d7);
        }
      } else {
        B.quad("lastricato",at(a),at(b),endB,endA,0xdfd5c6,1,0.54,2.2);
      }
      const foot=([x,y,z])=>[x,y-16,z];
      B.quad("stone",foot(endA),foot(endB),endB,endA,stone,0.7,0.34,2.7);
      // Sew the pavement to precisely the same vertices as the back
      // edge of the road. Its final strip runs into the uphill terrain.
      const left=sections[i-1], right=sections[i];
      for(let j=1;j<left.length;j++) {
        const width=left[j][2]-left[j-1][2];
        B.quad(j===1 ? "stone":"lastricato",left[j-1],right[j-1],right[j],left[j],
          j===1 ? 0xf6efdc : 0xe0d4c2,1,0.5,width/4);
      }
      if(i===road.length-1) {
        for(let j=1;j<right.length;j++) {
          const u=right[j-1],v=right[j];
          B.quad("stone",u,v,[v[0],v[1]-2,v[2]],[u[0],u[1]-2,u[2]],stone);
        }
      }
      if (s>=1170 || Math.abs(s + 1 - tr.tufilla.crossing) < 7) continue;
      B.quad("stone", at(a), at(b), at(b, 0, 0.94), at(a, 0, 0.94), stone, 1, 0.34, 0.16);
      B.quad("plain", at(a, 0.12, 0.94), at(b, 0.12, 0.94), at(b, -0.6, 0.94), at(a, -0.6, 0.94), stone);
    }
  }
  // The narrow radial footprints south of Via Dino Angelini are the
  // surviving walls of the Roman theatre, tagged as buildings in the survey.
  const inTheatre = (x, z) => x > -1083 && x < -996 && z > 10 && z < 55;
  function theatreWall(B, land, poly) {
    const base = poly.map(([x, z]) => [x, land.high(x, z) - 0.8, z]);
    const top = base.map(([x, y, z]) => [x, y + 2.1, z]);
    const tint = 0xfff5dd;
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const width = Math.hypot(base[i][0] - base[j][0], base[i][2] - base[j][2]);
      B.quad("stone", base[i], base[j], top[j], top[i], tint, 0.82, width / 5, 0.42);
    }
    B.push("stone", top, tint, 1, poly.flatMap(([x, z]) => [x / 5, z / 5]), [0, 1, 2, 0, 2, 3]);
  }
  // Replace only the gate and bastion. The adjoining house remains in
  // its surveyed footprint on the left when approaching from Mazzini.
  const inRomanSite = (x, z) =>
    (x > -1188.45 && x < -1183.75 && z > -99.8 && z < -89.85) ||
    (x > -1211 && x < -1190 && z > -14 && z < 9);
  const romanSite = poly => poly.every(([x, z]) => inRomanSite(x, z));
  function romana(B, land, tr, osm) {
    const level = tr.at(2339).y, top = 168.7 - 0.15; // Eave of OSM footprint 919, including the coping.
    const inner = { x: -1186.1, z: -94.6, y: level - 0.36, dz: -0.1, dx: 0.995 };
    // Porta Gemina. Both openings remain clear through to the pavement.
    for (const side of [-1, 1]) {
      arch(B, inner, 1.96 * side, 3.05, 1.4, 5.37, 2.45, 0.36,"travertine");
      B.box(adj(inner, side * 3.91, -2), 1.1, 7.37, 2.45, stone, "stone");
    }
    for (const x of [-3.91, 0, 3.91]) {
      if (!x) B.box(adj(inner, x, -2), 1.12, 7.37, 2.45, stone, "stone");
      B.box(adj(inner, x, 0), 1.27, 0.48, 2.58, 0xb9ae97, "stone");
      B.box(adj(inner, x, 2.91), 1.38, 0.2, 2.74, stone, "stone");
    }
    // Only the masonry on the house side survives above the arch.
    for(const x of [-3.91,0,3.91]) {
      for(let j=0;j<5;j++)
        B.box(adj(inner,x,0.48+j*0.49),1.14,0.467,2.52,0xebdfcc,"travertine");
      B.box(adj(inner,x,3.11),1.22,0.11,2.61,0xbfae92,"travertine");
    }
    const crown=[5.46,5.51,5.43,5.39,5.52,5.6,5.47,5.52,5.43,6.17,7.46,7.66,7.73,7.51,7.58,7.86,7.85,8.05];
    for(const [i,h] of crown.entries()) {
      const q=adj(inner,-4.25+0.5*i,5.37);
      B.box(q,0.5,h-5.37,2.45,0xe2d6c1,"rubble");
      B.box(adj(q,0,h-5.37),0.51,0.12,2.51,0xcec1aa,"stone");
    }
    // Remains of the city wall opposite the gate. The two battering
    // buttresses broaden at street level. Holes follow the stone courses.
    function curtain(p,length) {
      const pale=0xc6bda8;
      B.box(adj(p,0,-12),length,20.55,2.67,pale,"rubble");
      for(let j=0;j<24;j++) {
        const h=0.46+0.22*Math.cos(j*2.7)+0.13*Math.sin(j);
        B.box(adj(p,(j-11.5)*length/24,8.55),length/24,h,2.67,pale,"rubble");
      }
      for(const s of [-1,1]) {
        const u=s*(length/2-1.08);
        const edge=(x,h,d)=>at(p,u+x,h,d);
        const left=edge(-0.88,-8,3.65),right=edge(0.88,-8,3.65);
        const a=edge(-0.51,9.43,1.66),b=edge(0.51,9.43,1.66);
        B.quad("travertine",left,right,b,a,stone,0.91,0.36,2);
        for(const t of [-1,1])
          B.quad("travertine",t<0?left:right,edge(t*0.88,-8,0.4),edge(t*0.51,9.43,0.4),t<0?a:b,
            stone,t<0?0.68:0.87,0.48,2);
        B.box(adj(p,u,9.43,1),1.07,0.17,1.41,stone,"stone");
      }
      for(const [r,h] of [[-3.1,5.53],[-2,7.08],[-0.41,6.92],[1.68,6.9],[2.61,5.66],[3.57,3.48],[0.65,4.35]]) {
        B.box(adj(p,r,h,1.34),0.27,0.32,0.04,0x443d33);
        B.box(adj(p,r,h-0.09,1.39),0.35,0.09,0.11,pale,"stone");
      }
      for(let j=0;j<20;j++) {
        const x=length*(j/20-0.5), h=0.54+0.46*Math.cos(j*1.9);
        B.box(adj(p,x,8.8-h,1.37),0.49,h,0.16,0x697553,"lawn");
      }
    }
    // Follow the surveyed polygon including the round bastion. The cap
    // stays level across the join even where the ground falls away.
    for (const [, way] of osm.walls) {
      if (!romanWall(way)) continue;
      for (let i = 1; i < way.length; i++) {
        const [x, start] = way[i - 1], [u, v] = way[i];
        const z=i===1 && start> -100 ? -89.6 : start;
        const d = Math.hypot(u - x, v - z);
        if (start< -120 && d>5) {
          curtain({x:(x+u)/2,z:(z+v)/2,y:inner.y,dx:(v-z)/d,dz:(x-u)/d},d);
          continue;
        }
        const p = { x: (x + u) / 2, z: (z + v) / 2, y: top, dx: (u - x) / d, dz: (v - z) / d };
        const h = Math.max(18, top - Math.min(land.high(x, z), land.high(u, v)) + 4);
        B.box(adj(p, 0, -h), 2.2, h, d + 0.52, 0xd5c4a9, "stone", 0.88);
        B.box(adj(p, 0, -1.72), 2.44, 0.29, d + 0.57, stone, "stone");
        B.box(adj(p, 0, -0.23), 2.62, 0.38, d + 0.62, stone, "stone");
      }
    }
    const plaza = { x: -1165, z: -97, y: inner.y, dx: 1, dz: 0 };
    B.quad("lastricato", at(plaza, -15, 0, -37), at(plaza, 17, 0, -37),
      at(plaza, 17, 0, 35), at(plaza, -15, 0, 35), 0xeee2cf, 1, 4, 9);
    // The seven-metre road passes to the right of Porta Gemina and
    // follows the mapped alignment through the gap between the walls.
    const avenue = [[-1163.3, -106.6], [-1181.2, -103.6], [-1203.3, -99], [-1242.3, -90.5]];
    const road = avenue.map(([x, z]) => ({ x, z, y: inner.y + 0.04 - Math.max(0, -x - 1203.3) * 0.18,
      dx: -0.98, dz: 0.199 }));
    // The branch of Largo Porta Romana continues south along the
    // wall. Both OSM arms start at road height, outside the gate.
    const corner=road[2];
    const branch={x:-1202.8,z:-76.4,y:land.streetLevel(-1202.8,-76.4),dx:0,dz:1};
    for(const q of [corner,adj(corner,0,-1.23,6.96)]) {
      const back={...q,dx:0,dz:1};
      const l=at(back,-1.92,-0.025),r=at(back,1.92,-0.025),u=at(branch,-1.92),v=at(branch,1.92);
      B.quad("strada",l,r,v,u,0xffffff,1,0.77,4.55);
      for(const [a,b] of [[l,u],[r,v]])
        B.quad("stone",a,b,[b[0],b[1]-10,b[2]],[a[0],a[1]-10,a[2]],stone,1,4.55,2);
    }
    const apron = { ...road[0], x: -1159.5, z: -105.8 };
    B.quad("strada", at(apron, -3.5), at(apron, 3.5), at(road[0], 3.5), at(road[0], -3.5),
      0xffffff, 1, 1.4, 0.8);
    for (let i = 1; i < road.length; i++) {
      const a = road[i - 1], b = road[i];
      const length = Math.hypot(a.x - b.x, a.z - b.z);
      B.quad("strada", at(a, -3.5), at(a, 3.5), at(b, 3.5), at(b, -3.5), 0xffffff, 1, 1.4, length / 5);
      for (const side of [-1, 1]) {
        const r = 3.5 * side, edge = (side === 1 ? 6.8 : 4.65) * side;
        B.quad("stone", at(a, r), at(a, edge, 0.08), at(b, edge, 0.08), at(b, r), stone, 1, 0.24, length / 5);
        B.quad("stone", at(a, edge, 0.08), at(a, edge, -8), at(b, edge, -8), at(b, edge, 0.08),
          stone, 0.78, 1.5, length / 5);
        if (side > 0 && i===3) {
          B.quad("stone", at(a, edge, 0.08), at(b, edge, 0.08), at(b, edge, 0.98), at(a, edge, 0.98),
            stone, 0.92, length / 6, 0.15);
          B.quad("stone", at(a, edge - 0.36, 0.98), at(b, edge - 0.36, 0.98),
            at(b, edge, 0.98), at(a, edge, 0.98), stone, 1, length / 6, 0.06);
        }
      }
    }
    // Parking entrance opposite Porta Gemina. Leave a real opening
    // in the parapet between the two runs of stone and iron fencing.
    const iron=0x46534d;
    const drive={...plaza,x:-1176.9,z:-109.28,dx:-0.19,dz:-0.982};
    B.box(adj(drive,0,-8,7.8),25,7.93,16.3,0xddd4c6,"lastricato");
    B.box(adj(drive,0,-0.12,8),5.28,0.14,16.4,0xd7d4ca,"strada");
    for(const s of [-1,1]) {
      for(let i=0;i<=3;i++) {
        const q=adj(drive,s*(3.25+3.45*i));
        B.box(adj(q,0,-1),0.56,2.99,0.56,stone,"travertine");
        B.box(adj(q,0,1.99),0.66,0.1,0.66,stone,"stone");
        if(i===0) continue;
        const span=adj(q,-s*1.725);
        B.box(adj(span,0,-1),3.45,1.84,0.42,stone,"stone");
        B.box(adj(span,0,0.84),3.45,0.1,0.54,stone,"travertine");
        B.box(adj(span,0,1.77),3.45,0.07,0.08,iron);
        for(const j of [-1,1])
          B.quad("plain",at(span,-1.5,1.32-j*0.42),at(span,1.5,1.32+j*0.42),
            at(span,1.5,1.38+j*0.42),at(span,-1.5,1.38-j*0.42),iron);
      }
    }
    const lamp=adj(drive,-8.4,0,0.84);
    B.box(adj(lamp,0,-1),0.34,1.85,0.34,iron);
    B.box(lamp,0.13,6.16,0.13,iron);
    B.box(adj(lamp,0,6.12,0.59),0.1,0.09,1.29,iron);
    B.box(adj(lamp,0,5.67,1.2),0.09,0.49,0.09,iron);
    B.box(adj(lamp,0,5.56,1.2),0.54,0.15,0.54,iron);
    B.box(adj(lamp,0,5.4,1.2),0.43,0.16,0.43,AP.geometry.lit(0xf5ebca));
    const cross=adj(drive,8.3,0.94);
    B.box(cross,0.11,3.54,0.11,iron);
    B.box(adj(cross,0,2.87),1.54,0.12,0.11,iron);
    for(const r of [-2.46,2.46]) {
      B.box(adj(drive,r,0,1.1),0.41,1.26,0.51,0x387268);
      B.box(adj(drive,r,1.26,1.1),0.39,3.26,0.088,0xf5ebca);
      for(let j=0;j<4;j++) B.box(adj(drive,r,1.62+0.76*j,1.1),0.4,0.27,0.1,0xb84031);
    }
    B.box(adj(drive,3.9,0,3.1),0.91,2.12,0.7,0x524268);
    B.box(adj(drive,3.9,1.16,2.74),0.66,0.39,0.06,0x252532);
    // Low curb framing the pavement in front of the double arch.
    B.box(adj(inner,-4.24,-0.36,2.85),0.46,0.75,3.86,stone,"travertine");
    B.box(adj(inner,-4.24,0.39,2.85),0.58,0.09,3.92,stone,"stone");
    const island = { ...plaza, x: -1136, z: -96.5 };
    const rim = (angle, radius, h) => at(island, radius * Math.cos(angle), h, radius * Math.sin(angle));
    for (let i = 0; i < 32; i++) {
      const a = i * Math.PI / 16, b = (i + 1) * Math.PI / 16;
      B.quad("stone", rim(a, 3.7, -1), rim(b, 3.7, -1), rim(b, 3.7, 0.52), rim(a, 3.7, 0.52), stone, 0.84);
      B.quad("stone", rim(a, 3.7, 0.52), rim(b, 3.7, 0.52), rim(b, 3.27, 0.52), rim(a, 3.27, 0.52), stone);
      B.push("plain", [rim(a, 3.27, 0.52), rim(b, 3.27, 0.52), at(island, 0, 0.52)],
        0x637b3c, 1, [0, 0, 1, 0, 1, 1], [0, 1, 2]);
    }
    for (const angle of [0.2, 0.2 + Math.PI / 2]) {
      const dx = Math.cos(angle) * 3.94, dz = Math.sin(angle) * 3.94;
      B.quad("tree-plane", at(island, dx, 0.45, dz), at(island, -dx, 0.45, -dz),
        at(island, -dx, 11.9, -dz), at(island, dx, 11.9, dz));
    }
  }
  const romanWall = way => way[0][0] < -1195 && way[0][0] > -1198;
  AP.landmarks = { arch, bridge, gate, campanile, streetLights, promenade, bridges, inTheatre, theatreWall, romana, romanSite, inRomanSite, romanWall };
})();
