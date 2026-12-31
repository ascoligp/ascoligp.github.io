(function (global) {
  "use strict";
  const T = THREE,
    { clamp, lerp } = AP,
    pi = Math.PI;
  const { rand, pick, add, adj, tex } = AP.geometry;
  // Join the city to the BACK of the upper promenade. Measure inland
  // from the surveyed road, never from the river or the old DEM hollows.
  function joinCentre(X,Z,H,tr,high,nearest) {
    const { deck }=tr.tufilla;
    // Parallel sections into town cannot cross on the two tight bends.
    // In this frame u is constant along each section and decreases along
    // the whole road. Use the local tangent to preserve the bank width.
    const skew=0.48, sections=[];
    for (let s=1330;s>=510;s-=4) {
      const p=tr.at(s), a=tr.at(s-14), b=tr.at(s+14);
      const dx=a.x-b.x, dz=a.z-b.z;
      const scale=(dx+skew*dz)/Math.hypot(dx,dz);
      sections.push({u:p.x+skew*p.z,z:p.z,scale,s});
    }
    for (let j=0;j<Z.length;j++) {
      const z=Z[j];
      if (z< -348 || z>0) continue;
      let next=1;
      for (let i=0;i<X.length;i++) {
        const x=X[i], u=x+skew*z;
        if (u<sections[0].u) continue;
        while (next<sections.length && u>sections[next].u) next++;
        if (next===sections.length) break;
        const a=sections[next-1], b=sections[next], t=(u-a.u)/(b.u-a.u);
        const s=lerp(a.s,b.s,t), scale=lerp(a.scale,b.scale,t);
        const d=(z-lerp(a.z,b.z,t))*scale;
        // The eastern hollow extends farther inland than on Bartolomei.
        const start=25-2*AP.smooth((s-1090)/50);
        const end=116-53*AP.smooth((s-810)/175)-12*AP.smooth((s-1120)/130);
        if (d<start-2 || d>=end) continue;
        // Inside a bend the other leg can still be close to this cell.
        const margin=nearest(x,z).d;
        if (margin<=22) continue;
        const run=(end-d)/scale;
        const top=high(x-skew*run,z+run);
        const level=lerp(deck,Math.max(deck,top),Math.max(0,d-start)/(end-start));
        const weight=AP.smooth((s-515)/57)*AP.smooth((1328-s)/55)*
          AP.smooth(Math.min(d-start+2,margin-22)/2)*AP.smooth((end-d)/7);
        const index=j*X.length+i;
        H[index]=lerp(H[index],Math.max(H[index],level),weight);
      }
    }
  }

  // The DEM climbs over rooftops just outside Piazza Santa Maria
  // Intervineas. Grade the Corso as far as Via Cino del Duca. The axis
  // follows the OSM junctions, with Z increasing towards the centre.
  function gradeCorso(X,Z,H,tr,osm,surface) {
    const axis=osm.roads.filter(r=>r[3]==="Corso Trento e Trieste" ||
      r[3]==="Piazza Santa Maria Intervineas").flatMap(r=>r[2]).filter(([,z])=>z<0).sort((a,b)=>a[1]-b[1]);
    const start=-308, [endX,end]=axis.at(-1);
    const grade=AP.climb(start,end,28,tr.tufilla.deck-0.34,surface(endX,end));
    for(let j=0;j<Z.length;j++) {
      const z=Z[j];
      if(z<=start || z>=end) continue;
      const k=axis.findIndex(p=>p[1]>=z);
      const [x0,z0]=axis[k-1], [x1,z1]=axis[k];
      const centre=lerp(x0,x1,(z-z0)/(z1-z0)), y=grade(z);
      const along=AP.smooth(Math.min((z-start)/10,(end-z)/26));
      for(let i=0;i<X.length;i++) {
        const d=Math.abs(X[i]-centre);
        if(d>=90) continue;
        // Keep both pavements on the same cross section, blending the
        // side streets and courtyards back into the existing hillside.
        const index=j*X.length+i;
        H[index]=lerp(H[index],y,along*AP.smooth((90-d)/80));
      }
    }
  }

  // Survey datum of the ground storey in city.bin (including its 8 m
  // foundation). The shared edges of adjoining plots must move together.
  // Choose one rise per block, even where the back is uphill of the door.
  function foundations(osm,tr,high,previous,nearest) {
    const lifts=new Map();
    function block(ids,datum,level) {
      const corners=ids.flatMap(id=>osm.buildings[id][2]);
      const low=Math.min(...corners.map(([x,z])=>high(x,z)));
      const rise=(level ?? low)-datum;
      for(const id of ids) lifts.set(id,rise);
    }
    // Change of the street along a facade, compared with the survey.
    // Keep every door clear of the pavement.
    function frontage(ids) {
      const near=ids.flatMap(id=>osm.buildings[id][2]).map(([x,z])=>nearest(x,z))
        .filter(({p,d})=>p && d<p.w+5).map(({p})=>p.shift);
      return Math.max(...near);
    }
    // Deeper lots already had tall downhill basements. Preserve their
    // exposed height relative to the lowest corner of each footprint.
    for (const [id,datum] of previous) block([id],datum);
    // Packed basements at the north end of the Corso predate the DEM
    // hollow. Use their own survey datum so the balconies clear the walk.
    for(const [id,datum] of [[144,136.69],[146,140.47],[151,145.38],[154,135.82],[159,149.61]])
      block([id],datum);
    // The fronts on Lungotronto Bartolomei and up to Via Cairoli open
    // straight onto the road. Terraced plots move as a single block.
    for (const ids of [[181],[186,195],[201,206],[217],[226],
      [198,202],[236],[245],[269,273],[287],[293],[336],[352,368],[367],[308],[275],[254]])
      block(ids,0,frontage(ids));
    // The plots beside Porta Tufilla face the level upper street.
    for (const [id,datum] of [[234,128.88],[246,128.41],[251,128.41]])
      block([id],datum,tr.tufilla.deck-0.28);
    block([297,309],128.35);
    block([435],127.51);
    block([535,543],123.79);
    block([659,677],130.93);
    block([632],132.86);
    block([237],156.38);
    block([266],156.66);
    block([314],155.78);
    block([406],157.83);
    block([451,486],155.26);
    // The villa stands above the curved retaining wall on De Gasperi.
    block([540],152.32,high(121,76));
    return lifts;
  }

  function landBuilder(map, osm, sat, sc, tr) {
    let X = map.x,
      Z = map.z,
      H = map.h.slice(),
      n = X.length,
      k = Z.length;
    // The sampled water surface under Ponte Nuovo at chainage 1090.
    // Elevations baked into the DEM also include buildings and bridge decks.
    const waterLevel = 110.32;
    const nearby = new Map();
    for (let p of tr.nodes.concat(tr.pit.nodes)) {
      const key = Math.floor(p.x / 25) * 65536 + Math.floor(p.z / 25);
      if (!nearby.has(key)) nearby.set(key, []);
      nearby.get(key).push(p);
    }
    function nearest(x, z) {
      const a = Math.floor(x / 25) * 65536 + Math.floor(z / 25);
      let d = 1e7,
        q = null;
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          let list = nearby.get(a + i * 65536 + j);
          if (!list) continue;
          for (let p of list) {
            let e = (p.x - x) ** 2 + (p.z - z) ** 2;
            if (e < d) {
              d = e;
              q = p;
            }
          }
        }
      return { p: q, d: Math.sqrt(d) };
    }
    function idx(xs, v) {
      let a = 0,
        b = xs.length - 1;
      while (b - a > 1) {
        let j = (a + b) >> 1;
        if (xs[j] < v) a = j;
        else b = j;
      }
      return a;
    }
    function high(x, z) {
      let a = idx(X, x),
        b = idx(Z, z),
        u = clamp((x - X[a]) / (X[a + 1] - X[a]), 0, 1),
        v = clamp((z - Z[b]) / (Z[b + 1] - Z[b]), 0, 1),
        i = b * n + a;
      return lerp(lerp(H[i], H[i + 1], u), lerp(H[i + n], H[i + n + 1], u), v);
    }
    // The old bridge meets a lower street on the opposite bank.
    for (let j = 0; j < k; j++) for (let i = 0; i < n; i++) {
      const x = X[i], z = Z[j], index = j * n + i;
      if (z < -410 && z > -478) {
        const across = Math.abs(x + 134 + (z + 350) * 0.204);
        const limit = tr.at(tr.tufilla.oldBridge).y - 1 + Math.max(0, -z - 430) * 0.36;
        H[index] = lerp(H[index], Math.min(H[index], limit), AP.smooth((22 - across) / 11));
      }
    }
    // Clip every cell touched by a road strip. At the hairpins the same
    // cell can border two streets several metres apart in elevation.
    for (const p of tr.nodes.concat(tr.pit.nodes)) {
      const col = idx(X, p.x), row = idx(Z, p.z);
      for (let j = row - 2; j <= row + 3; j++) for (let i = col - 2; i <= col + 3; i++) {
        const dx = X[i] - p.x, dz = Z[j] - p.z;
        const along = dx * p.dx + dz * p.dz, across = dz * p.dx - dx * p.dz;
        if (Math.abs(along) > 10 || Math.abs(across) > p.w + 10) continue;
        const index = j * n + i;
        H[index] = Math.min(H[index], p.y + p.grade * along - 0.75);
      }
    }
    // Resample only the corridor below the upper street. Keep its change
    // of grade out of the triangles carrying the racing surface.
    function refine(axis, low, high) {
      return axis.flatMap((x, i) => x >= low && x <= high && i + 1 < axis.length
        ? [x, lerp(x, axis[i + 1], 0.5)] : [x]);
    }
    const east = refine(X, -510, 504), south = refine(Z, -526, 190);
    const climb = tr.nodes.filter(p=>p.s>tr.tufilla.town[0] && p.s<tr.tufilla.town[1]);
    const heights = [];
    for (const z of south) for (const x of east) {
      let y = high(x, z);
      if (x >= -240 && x <= 328 && z >= -390 && z <= -64) {
        const { p, d } = nearest(x, z);
        if (p && p.s > 492 && p.s < 1120) {
          const right = (z - p.z) * p.dx > (x - p.x) * p.dz;
          const r = Math.max(0, d - p.w);
          const taper = AP.smooth((p.s - 492) / 30) * AP.smooth((1120 - p.s) / 35);
          if (right) {
            // Shallow verge beside the road, then roll down to the river.
            const blend = AP.smooth((22 - r) / 13);
            y = lerp(y, p.y - 0.15 - r * 0.06, taper * blend);
          } else {
            const rise = AP.smooth((r - 5.7) / 8.5);
            const bank = lerp(p.y - 0.4, tr.tufilla.deck, rise);
            y = lerp(y, bank, taper * AP.smooth((31 - r) / 10));
          }
        }
      }
      if (x>-450 && x<-225 && z>-385 && z<-275) {
        const {p,d}=nearest(x,z);
        if (p && p.s>1100 && p.s<1348) {
          const left=(z-p.z)*p.dx < (x-p.x)*p.dz;
          const weight=AP.smooth((p.s-1100)/28)*AP.smooth((1348-p.s)/20);
          const level=left ? lerp(p.y-0.65,tr.tufilla.deck-0.26,AP.smooth((d-p.w-5)/7)) : p.y-0.65;
          y=lerp(y,level,weight*AP.smooth(((left?32:16)-d)/9));
        }
      }
      // Up to Via Cairoli the streets and plots follow the eased climb.
      // Fade beyond the paving, which blends into the ground 28 m away.
      if (x>-700 && x<-430 && z>-460 && z<-260) {
        let d=1e7, shift=0;
        for (const p of climb) {
          const e=Math.hypot(p.x-x,p.z-z);
          if (e<d) { d=e; shift=p.shift; }
        }
        y+=shift*AP.smooth((52-d)/22);
      }
      heights.push(y);
    }
    const secondRow=[141,152,178,180,188,196,242,265,278,291,296,335,383,431,
      516,557,578,604,622,625,630,634,683,684,686];
    // Blocks along Corso Trento e Trieste with the same datum as the
    // original terrain. The first row by the square is handled separately.
    secondRow.push(5,8,10,11,19,20,27,28,29,33,41,46,50,54,60,65,73,
      76,77,86,88,89,102,103,105,112,115,116,117,119,126,127,128);
    const previous=secondRow.map(id=>[id,Math.min(...osm.buildings[id][2].map(
      ([x,z])=>surface(x,z)))]);
    joinCentre(east,south,heights,tr,high,nearest);
    gradeCorso(east,south,heights,tr,osm,surface);
    // A single platform for the roundabout and all three exits.
    // Fade back into the inland slope beyond the south kerb.
    for(let j=0;j<south.length;j++) {
      const z=south[j];
      if(z< -331 || z> -292) continue;
      for(let i=0;i<east.length;i++) {
        const x=east[i], index=j*east.length+i;
        const t=AP.smooth(Math.min(x+216,-169-x,z+328,-292-z)/10);
        if(t) heights[index]=lerp(heights[index],tr.tufilla.deck+0.18,t);
      }
    }
    const terrace=AP.arringo.terrace(tr.pit);
    for(let j=0;j<south.length;j++) {
      const z=south[j];
      if (z<12 || z>124) continue;
      for(let i=0;i<east.length;i++) {
        const x=east[i], index=j*east.length+i;
        if (x> -163 && x<148) heights[index]=terrace.grade(x,z,heights[index]);
      }
    }
    X = east;
    Z = south;
    H = heights;
    n = X.length;
    k = Z.length;
    AP.sector.grade(X, Z, H, waterLevel, osm, nearest);
    const terrainTex = tex(
      3072,
      3072,
      (c, w, h) => {
        c.drawImage(sat, 0, 0, w, h);
        c.save();
        c.scale(w / (X[n - 1] - X[0]), h / (Z[k - 1] - Z[0]));
        c.translate(-X[0], -Z[0]);
        function path(poly) {
          c.beginPath();
          for (let point of poly) c.lineTo(...point);
        }
        for (let a of osm.parks) {
          path(a);
          c.fillStyle = pick(["#5776329a", "#526d3298", "#638344ac"]);
          c.fill();
        }
        for (let a of osm.plazas) {
          path(a);
          c.fillStyle = "#d6c6a9";
          c.fill();
        }
        for (let [wid, type, line] of osm.roads) {
          path(line);
          c.lineWidth = wid;
          c.strokeStyle = wid > 3 ? "#968f84" : "#b2a898";
          c.stroke();
        }
        for (let a of osm.water) {
          path(a);
          c.fillStyle = "#797c64";
          c.lineWidth = 7;
          c.strokeStyle = "#72854b";
          c.stroke();
          c.fill();
        }
        AP.sector.groundTexture(c, osm);
        c.restore();
      },
      false,
    );
    const geo = new T.BufferGeometry(),
      pos = [],
      uv = [],
      ind = [];
    for (let j = 0; j < k; j++)
      for (let i = 0; i < n; i++) {
        const p = j * n + i;
        pos.push(X[i], H[p], Z[j]);
        uv.push((X[i] - X[0]) / (X[n - 1] - X[0]), 1 - (Z[j] - Z[0]) / (Z[k - 1] - Z[0]));
        if (i < n - 1 && j < k - 1) ind.push(p, p + n, p + 1, p + 1, p + n, p + n + 1);
      }
    geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    geo.setIndex(ind);
    geo.computeVertexNormals();
    let mesh = new T.Mesh(geo, new T.MeshLambertMaterial({ map: terrainTex, side: T.DoubleSide }));
    sc.add(mesh);
    // Sample the same diagonal used by the terrain index buffer.
    function surface(x, z) {
      const X=east, Z=south, H=heights, n=X.length;
      const i = idx(X, x),
        j = idx(Z, z),
        u = (x - X[i]) / (X[i + 1] - X[i]),
        v = (z - Z[j]) / (Z[j + 1] - Z[j]),
        a = j * n + i;
      const h =
        u + v <= 1
          ? H[a] * (1 - u - v) + H[a + 1] * u + H[a + n] * v
          : H[a + n + 1] * (u + v - 1) + H[a + n] * (1 - u) + H[a + 1] * (1 - v);
      return h;
    }
    const promenade=AP.landmarks.promenade(tr,osm);
    const ground=(x,z)=>Math.max(surface(x,z),promenade.level(x,z));
    function streetLevel(x, z) {
      const h = ground(x, z), q = nearest(x, z);
      // Project the unmodified OSM street polygons onto the upper
      // square instead of the racing line under Ponte Nuovo.
      if(x>=-220 && x<=-119 && z>=-337 && z< -295) {
        const {y}=promenade.section(x);
        const pad=y+0.26;
        return Math.max(pad,h+0.08);
      }
      if (!q.p || terrace.upper(x,z)) return terrace.streetLevel(x,z,h+0.09);
      const t = clamp((q.d - q.p.w - 5) / 19, 0, 1);
      const grade = q.p.grade * ((x - q.p.x) * q.p.dx + (z - q.p.z) * q.p.dz);
      return terrace.streetLevel(x,z,lerp(q.p.y + grade - 0.25, h + 0.09, t * t * (3 - 2 * t)));
    }
    return { high: ground, nearest, streetLevel, waterLevel, terrace, promenade, lifts:foundations(osm,tr,ground,previous,nearest) };
  }
  function neighbourhood(B, land, osm) {
    const palette = {
      piazza: ["lastricato", 0xffffff, 8],
      via: ["strada", 0xffffff, 5],
      vicolo: ["stone", 0xd1c9be, 4],
      bordo: ["stone", 0xe8e5de, 6],
    };
    for (const [kind, vertices, indices] of osm.surfaces) {
      const [mat, tint, size] = palette[kind];
      const p = vertices.map(([x,z]) => {
        let y = land.streetLevel(x,z);
        // At the acute corner two adjacent grades meet under the kerb.
        if (x > -623 && x < -612 && z > -386 && z < -375)
          y -= 0.65 * AP.smooth(Math.min(x+623,-612-x,z+386,-375-z)/3);
        return [x,y,z];
      });
      // Cancel shared edges after clipping, leaving only exposed margins.
      const border = new Map();
      for (let i = 0; i < indices.length; i += 3) {
        const pts = [p[indices[i]], p[indices[i + 1]], p[indices[i + 2]]];
        // Exclude the flat road polygons now carried on the three bridge decks.
        const x = (pts[0][0] + pts[1][0] + pts[2][0]) / 3;
        const z = (pts[0][2] + pts[1][2] + pts[2][2]) / 3;
        // The separate curved deck carries Bartolomei up to the
        // service lane. Keep the two OSM half-rings and Via Tasso.
        if(x> -290 && x< -119 && z< -330.9 && z> -340) continue;
        if (x > -1208 && x < -1130 && z > -112 && z < -80) continue;
        // Triangles draped over neighbouring hairpins bridge the height
        // difference. Replace these with verges following each road edge.
        if (x > -300 && x < 320 && z < -30 && z > -380) {
          const { p, d } = land.nearest(x, z);
          if (p && p.s > 305 && p.s < 1170 && d < p.w + 7) continue;
        }
        if (x > 278 && x < 290 && z < -20 && z > -29) continue;
        if (z < -352 && z > -436 && (Math.abs(x + 191 + (z + 347) * 0.045) < 10 ||
          Math.abs(x + 134 + (z + 351) * 0.2) < 6)) continue;
        if (x > 300 && x < 396 && Math.abs(z + 18 + (x - 300) * 0.052) < 10) continue;
        for (let j=0;j<3;j++) {
          const a=indices[i+j], b=indices[i+(j+1)%3];
          const key=Math.min(a,b)*p.length + Math.max(a,b);
          if (!border.delete(key)) border.set(key,[p[a],p[b]]);
        }
        B.push(
          mat,
          pts,
          tint,
          0.95,
          pts.flatMap(([x, y, z]) => [x / size, z / size]),
          [0, 1, 2],
        );
      }
      for (const [a,b] of border.values()) {
        const length = Math.hypot(a[0]-b[0], a[2]-b[2]);
        // Sample inside long edges as well. A street can span a dip
        // even when both end vertices lie directly on the terrain.
        let depth = 0;
        const steps = Math.max(1, Math.ceil(length/2));
        for (let j=0;j<=steps;j++) {
          const t=j/steps;
          depth = Math.max(depth, lerp(a[1],b[1],t) -
            land.high(lerp(a[0],b[0],t),lerp(a[2],b[2],t)));
        }
        if (depth < 0.12) continue;
        const down = [0,-depth-1,0];
        B.quad("stone",add(a,down),add(b,down),b,a,0xbfb5a4,0.84,length/5,(depth+1)/5);
      }
    }
    // Piazza Arringo. One oval basin per site, also when city.bin is present.
    for (const [x,z] of [[-371.1,43.13],[-323.29,42.33]]) {
      const y = land.streetLevel(x,z);
      const edge = (i,r,h) => [x+Math.cos(i*pi/16)*r, y+h, z+Math.sin(i*pi/16)*r*0.73];
      function profile(rows, color, mat="travertine") {
        for (let j=1;j<rows.length;j++) {
          const [a,b]=rows[j-1], [c,d]=rows[j];
          for (let i=0;i<32;i++)
            B.quad(mat,edge(i,a,b),edge(i+1,a,b),edge(i+1,c,d),edge(i,c,d),
              color,b===d ? 1 : 0.79+0.19*Math.sin(i*pi/16),0.14,0.22);
        }
      }
      profile([[3.68,-1],[3.68,0.23],[3.35,0.23],[3.35,0.39],[2.84,0.39],
        [2.84,0.52],[2.71,0.6],[2.98,0.73],[3.04,0.92],[2.93,1.08],[3.05,1.15],
        [3.05,1.22],[2.76,1.22],[2.76,1.09]],0xf8ecd9);
      profile([[2.76,1.1],[0,1.1]],0x529294,"plain");
      profile([[0.55,1.08],[0.55,1.32],[0.37,1.42],[0.32,3.06],[0.46,3.16],
        [0.85,3.32],[1,3.56],[1,3.63],[0.14,3.63],[0.14,3.92],[0.04,4.43],[0,4.45]],0xb59c77);
      for (const dir of [-1,1]) seaHorse(B,x,y+1.1,z,dir);
    }
  }

  // The Paci bronzes face away from the stem. Sweep elliptical sections
  // along each profile (length, height, radius, optional width, lateral offset).
  function seaHorse(B,x,y,z,dir) {
    const patina=0x465b55, bronze=0x344542;
    function sweep(path, tint=patina, sides=6) {
      let last;
      for (let j=0;j<path.length;j++) {
        const [u,v,r,w=r,side=0]=path[j];
        const a=path[j-1] || path[j], b=path[j+1] || path[j];
        const angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
        const row=[];
        for (let i=0;i<sides;i++) {
          const t=2*pi*i/sides, h=r*Math.cos(t);
          row.push([x+dir*(u-h*Math.sin(angle)),y+v+h*Math.cos(angle),z+side+w*Math.sin(t)]);
        }
        if (last) for (let i=0;i<sides;i++) {
          const k=(i+1)%sides;
          B.quad("plain",last[i],last[k],row[k],row[i],tint,0.76+0.28*Math.cos(angle)*Math.cos(2*pi*(i+0.5)/sides));
        }
        last=row;
      }
    }
    sweep([[0.79,0.36,0.04],[0.88,0.23,0.065],[1.04,0.25,0.08],[1.1,0.43,0.1],
      [0.95,0.55,0.12],[0.73,0.48,0.13],[0.69,0.23,0.15],[0.9,0.13,0.18],
      [1.24,0.28,0.22],[1.57,0.25,0.32],[1.93,0.28,0.36],[2.07,0.49,0.27],
      [1.97,0.76,0.2],[1.98,0.96,0.16],[2.1,1.08,0.15],[2.28,1,0.125],
      [2.43,0.87,0.088],[2.49,0.84,0.09],[2.54,0.84,0.01]],patina,10);
    sweep([[1.63,0.52,0.01],[1.8,0.72,0.1],[1.78,0.98,0.1],[1.9,1.16,0.09],[2.12,1.2,0.01]],bronze);
    for (const s of [-1,1]) {
      const l=s*0.19;
      sweep([[2.01,0.23,0.13,0.13,l],[2.32,0.46,0.085,0.08,l],[2.4,0.45,0.075,0.08,l],
        [2.56,0.21,0.05,0.05,l],[2.68,0.17,0.04,0.045,l],[2.78,0.12,0.068,0.06,l]],bronze);
      sweep([[2.08,1.13,0.06,0.05,l*0.4],[2.03,1.34,0.005,0.005,l*0.62]],bronze);
      sweep([[2.2,1.04,0.01,0.01,l*0.7],[2.23,1.04,0.038,0.026,l*0.7],[2.27,1.04,0.005,0.005,l*0.7]],0x202925);
      sweep([[0.82,0.29,0.04],[0.75,0.46,0.1,0.11,l*0.48],[0.6,0.66,0.01,0.02,l]],bronze);
    }
  }
  function hipRoof(B, poly, top, tint, land, material = "coppi", skeleton) {
    const [x0,z0] = poly[0];
    if (material === "coppi" && skeleton) {
      tint = [0xfff6f1,0xeee5df,0xffdac7,0xf4eeea,0xebe8e3][Math.abs(Math.round(x0+z0))%5];
    }
    // All planes share the same pitch. Limit ridge height on broad buildings.
    const draw = (points, pitch, a, b) => {
      const dx=b[0]-a[0], dz=b[1]-a[1], length=Math.hypot(dx,dz);
      if (points.length<3 || length<0.0001) return;
      const shape = points.map(([x,z]) => new T.Vector2(x,z));
      // Earcut returns CCW triangles in XY. On the XZ ground plane
      // that winding faces down. Keep the UVs attached to their vertices.
      const indices = T.ShapeUtils.triangulateShape(shape,[]).flat().reverse();
      if (!indices.length) return;
      const vertices = points.map(([x,z,d]) => [x,top+pitch*d,z]);
      if (land) for (const vertex of vertices) AP.model.fit(vertex, land);
      // Align rows of pantiles with this eave. Shared ridges use the
      // identical skeleton vertex on both sides, including reflex valleys.
      const uv = points.flatMap(([x,z,d]) => [((x-a[0])*dx+(z-a[1])*dz)/(4*length),d/4]);
      const dir = Math.sign(T.ShapeUtils.area(shape));
      const light = 0.88 + dir*pitch*(dz*0.76-dx*0.4)/length;
      B.push(material,vertices,tint,light,uv,indices);
    };
    if (skeleton) {
      const [nodes,faces] = skeleton;
      const vertices = poly.map(([x,z]) => [x,z,0]);
      let max = 0;
      for (const [x,z,d] of nodes) {
        vertices.push([x/1000,z/1000,d/1000]);
        max = Math.max(max,d/1000);
      }
      const pitch = Math.min(0.31,2.7/max);
      if (material === "coppi" && max > 3 && Math.round(x0-z0)%3 === 0) {
        const [x,z] = nodes.find(n => n[2]/1000 === max);
        const ridge = [x/1000,top+max*pitch,z/1000];
        if (land) AP.model.fit(ridge,land);
        const p = {x:ridge[0],y:ridge[1]-0.45,z:ridge[2],dx:1,dz:0};
        B.box(p,0.68,1.43,0.84,0xebd2b6,"stone");
        B.box({...p,y:p.y+1.43},0.81,0.12,0.95,0x84584a);
        B.box({...p,y:p.y+1.55},0.33,0.4,0.39,0xad7054);
      }
      for (const face of faces) {
        const points = face.map(i => vertices[i]);
        draw(points,pitch,points[points.length-1],points[0]);
      }
      return;
    }
    // Bespoke convex additions have no split events. Their straight
    // skeleton is the lower envelope of the inward-moving edge planes.
    const shape = poly.map(p => new T.Vector2(...p));
    const winding = T.ShapeUtils.isClockWise(shape) ? -1 : 1;
    const edges = poly.map(([x,z],i) => {
      const [u,v] = poly[(i+1)%poly.length];
      const dx=u-x, dz=v-z, length=Math.hypot(dx,dz);
      return ([a,b]) => winding*((b-z)*dx-(a-x)*dz)/length;
    });
    const panels = [];
    let max = 0;
    for (const edge of edges) {
      let panel = poly;
      for (const other of edges) {
        if (other === edge) continue;
        const clipped = [];
        for (let i=0;i<panel.length;i++) {
          const a=panel[i], b=panel[(i+1)%panel.length];
          const u=edge(a)-other(a), v=edge(b)-other(b);
          if (u<=0) clipped.push(a);
          if (u*v<0) clipped.push(a.map((x,j)=>lerp(x,b[j],u/(u-v))));
        }
        panel = clipped;
      }
      panels.push(panel.map(p => {
        const d=Math.max(0,edge(p));
        max=Math.max(max,d);
        return [...p,d];
      }));
    }
    panels.forEach((face,i) => draw(face,Math.min(0.31,2.7/max),poly[i],poly[(i+1)%poly.length]));
  }
  // model: the city of geo/city.bin, when it was loaded. Its buildings stand in place of
  // the extruded outlines, and its landmarks in place of the ones it lists under omit.
  function city(B, land, osm, tr, model, flat = new Map()) {
    const modelled = new Set(model ? model.buildings : []);
    const { high, nearest } = land,
      { quad, box, push } = B;
    function tower(p, s, h, plain = false) {
      const col = 0xefe3c9;
      box(p, s, h, s, col, "stone", 0.96);
      for (let i = 0; i < 4; i++) {
        const a = (i * pi) / 2,
          L = { ...p, dx: Math.cos(a), dz: Math.sin(a) };
        if (!plain)
          for (let j = -2; j <= 2; j++)
            box(adj(L, j * s * 0.21, h + 0.4, -s * 0.465), s * 0.12, 0.97, 0.56, col);
      }
      box(adj(p, 0, h - s * 0.79), s * 1.07, 0.42, s * 1.07, col);
      box(adj(p, 0, h - 0.05), s * 1.12, 0.51, s * 1.12, col);
    }
    for (const [index, [height, kind, poly, name]] of osm.buildings.entries()) {
      if (poly.length === 4 && poly.every(([x, z]) => AP.landmarks.inTheatre(x, z))) {
        AP.landmarks.theatreWall(B, land, poly);
        continue;
      }
      if (AP.sector.buildings.has(index) || poly.length < 3 || name === "Porta Tufilla" || AP.landmarks.romanSite(poly)) continue;
      if (modelled.has(index)) {
        if (flat.has(index)) {
          const tiles = [0xffe6da, 0xe5b696, 0xeec9b1, 0xe5d2c8, 0xffd0ac, 0xe2ba9e];
          hipRoof(B, poly, flat.get(index), tiles[index % tiles.length], land, "coppi", osm.roofs[index]);
        }
        continue;
      }
      const x = poly.reduce((s, p) => s + p[0], 0) / poly.length,
        z = poly.reduce((s, p) => s + p[1], 0) / poly.length,
        y = high(x, z),
        p = { x, y, z, dx: 1, dz: 0 };
      const dist = nearest(x, z);
      if (name === "Torre campanaria") {
        // Recover two metres of the old five-metre setback at Intervineas.
        AP.landmarks.campanile(B, { ...p, y: land.streetLevel(x,z+2), z:z+2 });
        continue;
      }
      if (kind === "tower" && dist.d > 17) {
        tower(
          { ...p, y: y - 3 },
          Math.min(
            11,
            Math.max(5, Math.sqrt(Math.abs(T.ShapeUtils.area(poly.map((q) => new T.Vector2(...q)))))),
          ),
          height + 3,
        );
        continue;
      }
      if ((kind === "church" || kind === "castle") && height >= 16 && dist.d > 16)
        tower({ ...p, y: y + height - 2 }, 6.6, 6 + rand() * 9, kind !== "castle");
      const wall = kind === "church" ? 4 : Math.floor(rand() * 4),
        wallMat = "wall" + wall,
        baseColor = pick([0xfffee9, 0xfffcf8, 0xeedbc9, 0xf5ebdd, 0xfff9f0]);
      const near = dist.d < 48;
      let points = [],
        top = y + height,
        base = y - 5;
      for (let [u, v] of poly) {
        let hg = high(u, v);
        base = Math.min(base, hg - 2);
        if (near) top = Math.max(top, hg + height * 0.65);
        points.push([u, v]);
      }
      let shape = points.map((q) => new T.Vector2(q[0], q[1]));
      hipRoof(B, points, top, pick([0xffe6da, 0xe5b696, 0xeec9b1, 0xe5d2c8, 0xffd0ac, 0xe2ba9e]), null, "coppi", osm.roofs[index]);
      for (let j = 0; j < points.length; j++) {
        const [u, v] = points[j],
          [a, b] = points[(j + 1) % points.length],
          len = Math.hypot(u - a, v - b);
        if (len < 0.2) continue;
        const shade = 0.56 + 0.39 * clamp((0.55 * (a - u) + 0.82 * (b - v)) / len, -0.22, 1);
        const p1 = [u, base, v],
          p2 = [a, base, b],
          p3 = [a, top, b],
          p4 = [u, top, v],
          U = Math.max(0.5, Math.round(len / 3.85) / 2);
        quad(
          len > 2 ? wallMat : "stone",
          p1,
          p2,
          p3,
          p4,
          baseColor,
          shade,
          U,
          Math.round((top - base) / 3.7) / 2,
        );
        if (near && len > 2) {
          let perp = [((b - v) / len) * 0.28, 0, ((u - a) / len) * 0.28];
          if (T.ShapeUtils.isClockWise(shape)) perp = perp.map((v) => -v);
          quad(
            "plain",
            add(p4, [0, -0.55, 0]),
            add(p3, [0, -0.55, 0]),
            add(p3, perp),
            add(p4, perp),
            0x6c4a34,
            0.7,
          );
          quad("plain", p4, p3, add(p3, perp), add(p4, perp), 0xbb6a48, 0.85);
        }
      }
    }
    for (let [h, way] of osm.walls)
      for (let i = 1; i < way.length; i++) {
        if (AP.landmarks.romanWall(way)) break;
        const [x, z] = way[i - 1],
          [u, v] = way[i];
        if (nearest((x + u) / 2, (z + v) / 2).d < 9 || nearest(x, z).d < 9 || nearest(u, v).d < 9) continue;
        let y = high(x, z),
          Y = high(u, v);
        quad(
          "stone",
          [x, y - 2, z],
          [u, Y - 2, v],
          [u, Y + h, v],
          [x, y + h, z],
          0xf1dfc7,
          0.77,
          Math.hypot(x - u, z - v) / 8,
          h / 7,
        );
      }
    AP.landmarks.streetLights(B, tr, land, osm);
    AP.landmarks.gate(B, tr);
    AP.landmarks.romana(B, land, tr, osm);
    AP.landmarks.bridges(B, tr, land, model ? model.omit : []);
    AP.sector.build(B, land, osm, tr);
  }

  AP.city = { landBuilder, neighbourhood, city, hipRoof, landscape: AP.trees.landscape };
})(globalThis);
