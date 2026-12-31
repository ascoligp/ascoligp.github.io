(function (global) {
  const clamp = (v, l, h) => Math.max(l, Math.min(h, v)),
    lerp = (a, b, t) => a + (b - a) * t,
    mod = (a, n) => ((a % n) + n) % n;
  function smooth(x) {
    x = clamp(x, 0, 1);
    return x * x * (3 - 2 * x);
  }
  // Survey stations in metres, side (-1 left), extra pavement to the
  // face of the wall, and optional lengths of the two transitions.
  const openings = [
    [272,307,-1,2.95,12,8], [257,287,1,3.8,14,12],
    [380,424,1,1.22], [454,494,-1,1.26], [462,489,1,4.2,13,13],
    [515,540,-1,0.95], [603,626,-1,1.32],
    // The closed leg of Lungotronto is the paved escape at the merge.
    [1165,1188,-1,3.55,12,11], [1184,1201,1,1.28],
    [1314,1340,1,3.04], [1338,1349,-1,1.22], [1355,1369,1,0.87,8,6],
    [1369,1390,-1,0.91], [1428,1449,-1,0.92], [1490,1527,-1,0.88],
    [1541,1565,-1,0.78], [1568,1597,1,2.7], [1647,1675,1,2.85],
    [1658,1697,-1,3.8,13,16], [1697,1722,-1,0.74],
    [1826,1842,-1,1.55], [1835,1870,1,3.13,11,10],
    [1842,1864,-1,4.2,11,11],
    [2323,2352,-1,1.34,8,8], [2330,2379,1,3.7,19,17],
    [3010,3049,-1,2.55,17,16], [3153,3260,1,3.35,28,34],
    [3296,3309,-1,0.68],
  ];
  function runoff(s, side) {
    for (const [a,b,dir,extra,entry,exit] of openings) {
      if (side!==dir || s<=a || s>=b) continue;
      // Set the wall back before the kerb starts. Large openings need
      // longer lead-ins to avoid presenting a head-on barrier to a car.
      const ramp=Math.min(8+extra*1.6,(b-a)/2);
      const room=extra*smooth(Math.min((s-a)/(entry||ramp),(b-s)/(exit||ramp)));
      // At the two hairpin exits the road width starts shrinking at
      // the apex. Round the wall across that change of slope.
      if (a===1835 || a===272) {
        const [pivot,slope]=a===1835 ? [1851,0.2] : [295,0.108];
        const d=Math.max(0,3-Math.abs(s-pivot));
        return room-slope*d*d/12;
      }
      return room;
    }
    return 0;
  }
  // Apex kerbs mount the pavement. Flatter exit kerbs leave room to
  // unwind the steering. The remaining paved spaces stay flush.
  const kerbs = [
    [278,303,-1,1.08,0.055], [385,421,1,0.91,0.045],
    [458,491,-1,0.94,0.045], [477,487,1,0.96,0.022],
    [516,539,-1,0.74,0.035], [604,625,-1,0.85,0.032],
    [1166,1184,-1,1.06,0.05], [1184,1201,1,0.96,0.04],
    [1316,1339,1,1.12,0.055], [1338,1349,-1,0.86,0.04],
    [1356,1368,1,0.63,0.034], [1370,1390,-1,0.78,0.04],
    [1429,1448,-1,0.75,0.028], [1495,1526,-1,0.72,0.035],
    [1543,1564,-1,0.72,0.04], [1569,1595,1,1.05,0.05],
    [1648,1674,1,1.06,0.052], [1664,1684,-1,1.32,0.024],
    [1699,1720,-1,0.65,0.036], [1826,1842,-1,0.94,0.042],
    [1842,1863,1,1.15,0.055], [2324,2352,-1,1.06,0.05],
    [2346,2371,1,1.34,0.024],
  ];
  function shoulder(s,side) {
    const space=runoff(s,side);
    if(space>0) for(const [a,b,dir,w,h] of kerbs) {
      if(side!==dir || s<=a || s>=b) continue;
      // Keep a paved strip behind the outer bevel. Nose and tail fade
      // independently of the wall, with a shallower ramp on corner exit.
      const apron=Math.min(0.42,0.16+0.12*w);
      const taper=smooth(Math.min((s-a)/5,(b-s)/6));
      const width=Math.min(Math.max(0,space-apron),w*taper);
      return {space,width,height:h*width/w};
    }
    return {space,width:0,height:0};
  }
  // Share the bevel cross section between the wheel contacts and mesh.
  const bevel=[[0,0],[0.55,1],[0.78,1],[1,0]];
  function protection(s,side) {
    const outside=side>0 ?
      (s>=266 && s<310 || s>=456 && s<498 || s>=1160 && s<1184 ||
       s>=1541 && s<1563 || s>=1696 && s<1722 || s>=2318 && s<2360 || s>=3232 && s<3267) :
      (s>=389 && s<424 || s>=1185 && s<1204 || s>=1348 && s<1372 ||
       s>=1652 && s<1680 || s>=1842 && s<1870);
    if(outside) return "impact";
    if(s>=310 && s<560 || s>=1140 && s<1640 || s>=1680 && s<1825 ||
       s>=2378 && s<2490 || s>=2900 && s<3135) return "rail";
    return "concrete";
  }
  // Tyre centres and half widths from the CT27 model, metres. Forward
  // distances are positive here. The footprint is 14 cm long.
  const axles = [[1.658,0.825,0.166],[-1.682,0.793,0.203]];
  function limit(q,side) {
    // At the Baptistery the large temporary kerb sits inside the
    // masonry corridor, with the line at its foot.
    if(q.s>=3268 && q.s<3325 && !hasBarrier(q.s,side))
      return q.w-arringoKerb(q.s,side).width;
    return q.w;
  }
  function offTrack(path, car) {
    const p = path.at(car.s);
    if (Math.abs(car.lat) < limit(p,Math.sign(car.lat))-1) return false;
    const c=Math.cos(car.yaw), s=Math.sin(car.yaw);
    const x=p.x-p.dz*car.lat, z=p.z+p.dx*car.lat;
    const fx=p.dx*c-p.dz*s, fz=p.dz*c+p.dx*s;
    // Test a triangle in the contact patch's local coordinates on all
    // five separating axes. A shared point on the limit still counts.
    function touches(a,b,d,width) {
      if (Math.min(a[0],b[0],d[0])>width || Math.max(a[0],b[0],d[0]) < -width ||
          Math.min(a[1],b[1],d[1])>0.07 || Math.max(a[1],b[1],d[1]) < -0.07) return false;
      function split(u,v,w) {
        const nx=v[1]-u[1], ny=u[0]-v[0], r=Math.abs(nx)*width+Math.abs(ny)*0.07;
        const t=u[0]*nx+u[1]*ny, h=w[0]*nx+w[1]*ny;
        return Math.min(t,h)>r || Math.max(t,h)<-r;
      }
      return !(split(a,b,d)||split(b,d,a)||split(d,a,b));
    }
    for (const [forward,offset,width] of axles) for (const side of [-1,1]) {
      const wx=x+fx*forward-fz*side*offset, wz=z+fz*forward+fx*side*offset;
      const steer=forward>0 ? car.delta ?? (car.steer||0)*0.3 : 0;
      const dx=fx*Math.cos(steer)-fz*Math.sin(steer), dz=fz*Math.cos(steer)+fx*Math.sin(steer);
      const local=(q,k) => {
        const r=limit(q,k)*k;
        const u=q.x-q.dz*r-wx, v=q.z+q.dx*r-wz;
        return [v*dx-u*dz,u*dx+v*dz];
      };
      // Look beyond the wheelbase on tight hairpins, where the inner
      // edge is substantially shorter than the centreline.
      let a,b;
      for(let j=p.i-6;j<=p.i+7;j++) {
        const q=path.point(j), u=local(q,-1), v=local(q,1);
        if (a && (touches(a,b,v,width)||touches(a,v,u,width))) return false;
        a=u; b=v;
      }
    }
    return true;
  }
  // End the separator at the first disjoint road edges. Paint only the
  // left edge of the pit approach, clear of the full entry envelope.
  const pitRules = {
    fork: 21, divider: 24, paintFrom: 18,
    guide: s => lerp(-2.28,-3.65,smooth((s-18)/6)),
    start: 52, stop: (id) => 127 + id * 12, offset: 2.25, release: 310, limit: 60 / 3.6 };
  const drsLines = [2500, 3368];
  // Pit distances are measured from the cathedral. At the end of the
  // solid line the car is still on the right of Corso Vittorio Emanuele.
  const pitExit = { start: 480, line: 545, parallel: 552, join: 260, offset: 4.12, width: 2.25 };
  const sectors = [{ start: 0 }, { start: 1200 }, { start: 2340 }];
  const sectorColors = { neutral: "#dce3ed", slower: "#ffda32", personal: "#39e88d", fastest: "#b566ff" };
  // Taper the bevel into the white line at both ends of the step guard.
  // Leave the full-height kerb on the opposite apex.
  function arringoKerb(s,side) {
    const end=side>0 ? Math.max(3297-s,s-3312) : Infinity;
    const t=smooth(Math.min(s-3269,3324-s,end)/4.5);
    const width=0.56+0.71*smooth(Math.min(s-3268,3325-s)/14);
    return {width:lerp(0.24,width,t),height:lerp(0.018,0.145,t)};
  }
  // Straight, constant-width bores. No guardrail between the stone piers.
  const crossing=1084.5, gate=1147.4;
  const underpass={centre:crossing,half:6.5,radius:5.00,spring:5.25};
  const gateway={centre:gate,half:2.6,radius:3.98,spring:4.4};
  const passages=[underpass,gateway];
  function trackFrom(data) {
    const approach = 520, junction = 1186;
    function elevation(s) {
      const u = s * data.points.length / data.length, i = Math.floor(u);
      return lerp(data.points[i][2], data.points[i + 1][2], u - i);
    }
    const bankEnd=1328, deck=elevation(bankEnd), floor=elevation(1200)-9.6;
    // Height gained at a steady grade g, eased in and out of the grades
    // of the road at both ends.
    function climb(a, b, ease, y, top, ga=0, gb=0) {
      const g=(top-y-(ga+gb)*ease/2)/(b-a-ease);
      return s => {
        const t=s-a, q=b-s;
        if (t<ease) return y+ga*t+(g-ga)*t*t/(2*ease);
        if (q<ease) return top-gb*q-(g-gb)*q*q/(2*ease);
        return y+(ga+g)*ease/2+g*(t-ease);
      };
    }
    const slope = s => (elevation(s+4)-elevation(s-4))/8;
    // From the underpass to Corso Mazzini the grade never exceeds 8.4%.
    // The first ramp carries on along Lungotronto Bartolomei. The second
    // runs from Largo del Cremore to Via Clementi, up to 2.7 m above and
    // 1.7 m below the survey. The corner at Via Cairoli is shorter than
    // its stations, so the steady grade stays at 7.6%.
    const landing=1278, town=[1350,1655];
    const ramp=climb(crossing,landing,24,floor,deck);
    const uphill=climb(...town,40,...town.map(elevation),...town.map(slope));
    // The upper street comes down from Ponte Nuovo to meet the race road
    // at the right-hander.
    const lane=climb(crossing+underpass.half+2,junction,14,deck,ramp(junction));
    // Keep the survey ties at Matteotti and Intervineas. Between them
    // the hairpins lose the height, leaving a gentle fall towards the arch.
    function profile(s, y) {
      if (s > town[0] && s < town[1]) return uphill(s);
      if (s < 270 || s > bankEnd) return y;
      if (s >= landing) return deck;
      if (s < approach) {
        const t = (s - 270) / (approach - 270);
        return lerp(elevation(270), floor + 0.9, smooth(t)) -
          (approach - 270) * t * (1 - t) * (0.084 * (1 - t) - 0.003 * t);
      }
      if (s <= crossing) return floor + 0.9 * (1 - smooth((s - approach) / (crossing - approach)));
      return ramp(s);
    }
    function upper(s) {
      if (s <= crossing+underpass.half+2) return deck;
      return s < junction ? lane(s) : s < landing ? ramp(s) : deck;
    }
    const tufilla = {
      crossing, approach, junction, bankEnd, deck, floor, oldBridge: 1027, radius:underpass.radius, spring:underpass.spring,
      underpass, gateway, passages,
      landing, town, upper,
      bankRise(p) {
        return (upper(p.s) - p.y) * smooth((p.s - 492) / 32);
      },
    };
    // Smooth only the affected stretches, keeping the surveyed joins and timing distances.
    function reshape(points, length, loop) {
      const ds = length / (points.length - (loop ? 0 : 1));
      const transitions=[[1553,22,2.65],[1659,21,3.25],[1710,24,3.7],[2338,32,1.55]];
      return points.map(([x, z, y], i) => {
        const s = i * ds;
        if (loop) y = profile(s, y);
        if (loop && s > 246 && s < 305) {
          // A ten metre radius sweeps through 120 degrees in Piazza Matteotti.
          if (s < 282) {
            const t = smooth((s - 246) / 36);
            x += 0.35 * t;
            z = lerp(z, -15, t);
          } else {
            const a = (s - 282) / 10;
            const t = smooth((s - 301) / 4);
            x = lerp(282 + 10 * Math.sin(a), x, t);
            z = lerp(-25 + 10 * Math.cos(a), z, t);
          }
        }
        // Straighten the surveyed centreline between the jambs. Include
        // one tangent sample at each end and ease back onto the climb.
        if (loop) for (const {centre,half} of passages) {
          const weight=smooth((half+ds+10-Math.abs(s-centre))/10);
          if (!weight) continue;
          const a=Math.floor((centre-half-ds)/ds), b=Math.ceil((centre+half+ds)/ds);
          const fraction=(i-a)/(b-a);
          x=lerp(x,lerp(points[a][0],points[b][0],fraction),weight);
          z=lerp(z,lerp(points[a][1],points[b][1],fraction),weight);
        }
        // Blend the turn-in and exit at the two square junctions, the
        // Clementi dogleg and the hairpin in Piazza Cecco. A symmetric
        // filter keeps the straights tangent and preserves stationing.
        if (loop) for(const [centre,span,sigma] of transitions) {
          const weight=smooth((span-Math.abs(s-centre))/11);
          if(!weight) continue;
          let dx=0,dz=0,sum=0;
          for(let j=-6;j<=6;j++) {
            const gain=Math.exp(-0.5*(j*ds/sigma)**2);
            dx+=gain*(points[i+j][0]-x);
            dz+=gain*(points[i+j][1]-z);
            sum+=gain;
          }
          x+=weight*dx/sum;
          z+=weight*dz/sum;
        }
        // Tuck the right-hander into Piazza Sant’Agostino before the original
        // corner of the building at the entrance to Corso Mazzini.
        if (loop && s > 1822 && s < 1886) {
          x -= 2.2 * smooth((s - 1822) / 21) * smooth((1886 - s) / 29);
          x -= 0.35 * Math.exp(-(((s - 1850) / 6) ** 2));
          z -= 2.9 * smooth((s - 1822) / 23) * smooth((1874 - s) / 13);
        }
        // Follow the north wall of the Duomo, then turn around the Musa
        // steps just after clearing the south-east corner of the Baptistery.
        if (loop && s > 3241 && s < 3327) {
          z -= 0.32*smooth((s-3241)/28)*smooth((3327-s)/12);
          z -= 0.94*smooth((s-3296)/11)*smooth((3325-s)/15);
        }
        if (!loop && (s < 45 || (s > 72 && s < 120) || s > 480)) {
          // Two tangent curves along the cathedral and onto Viale De Gasperi.
          const entry = s < 45, bend = s < 120;
          const t = entry ? s / 45 : bend ? (s - 72) / 48 : (s - pitExit.start) / (pitExit.parallel - pitExit.start), u = 1 - t;
          const bezier = (a, b, c, d) => u ** 3 * a + 3 * t * u * u * b + 3 * t * t * u * c + t ** 3 * d;
          if (entry) {
            x = bezier(points[0][0], -185.6, -170.75, -171.866);
            z = bezier(points[0][1], 10.41, 21.65, 31.069);
          } else if (bend) {
            x = bezier(-175.28, -178.65, -174.4, -153.059);
            z = bezier(57.85, 83, 83.18, 87.119);
          } else {
            const station = pitExit.join - (length - s);
            const first = path.at(pitExit.join - (length - pitExit.parallel));
            const apron = 8.72;
            if (s < pitExit.parallel) {
              x = bezier(170.15,188,first.x-19,first.x-first.dz*apron);
              z = bezier(41.04,20,first.z+apron+0.9,first.z+first.dx*apron);
              y = lerp(y,path.at(x).y,smooth((s-512)/30));
            } else {
              const p = path.at(station);
              const shift = lerp(apron,pitExit.offset,smooth((s-pitExit.parallel)/(length-pitExit.parallel-5)));
              x = p.x-p.dz*shift;
              z = p.z+p.dx*shift;
              y = p.y;
            }
          }
        }
        return [x, z, y];
      });
    }
    function makePath(points, L, loop) {
      points = reshape(points, L, loop);
      const n = points.length,
        ds = L / (n - (loop ? 0 : 1)),
        idx = (i) => (loop ? mod(i, n) : clamp(i, 0, n - 1)),
        raw = (i) => points[idx(i)];
      const nodes = points.map(([x, z, y], i) => {
        let a = raw(i - 1),
          b = raw(i + 1),
          dx = b[0] - a[0],
          dz = b[1] - a[1],
          l = Math.hypot(dx, dz),
          s = i * ds;
        let w = loop ? 4.7 : lerp(3.85,pitExit.width,smooth((s-490)/52));
        if (loop) {
          let widths = [
            [0, 6.6],
            [215, 6.6],
            [270, 6.4],
            [289, 6.35],
            [295, 6.2],
            [308, 4.48],
            [385, 4.4],
            [510, 4.4],
            [620, 5.15],
            [1060, 5.15],
            [1076, underpass.radius],
            [1094, underpass.radius],
            [1130, 4.2],
            [1143, gateway.radius],
            [1152, gateway.radius],
            [1160, 4.17],
            [1175, 5.2],
            [1186, 4.2],
            [1210, 4.2],
            [1320, 4.6],
            [1380, 4.15],
            [1500, 4.4],
            [1560, 4.05],
            [1800, 4.1],
            [1811, 4.14],
            [1826, 4.65],
            [1842, 6.35],
            [1851, 6.35],
            [1862, 4.15],
            [1869, 3.9],
            [1876, 4.4],
            [1900, 4.45],
            [2250, 4.6],
            [2280, 5.08],
            [2300, 5.62],
            [2312, 6.15],
            [2339, 5.85],
            [2368, 6.15],
            [2380, 5.05],
            [2490, 4.9],
            [2670, 4.7],
            [2940, 4.5],
            [3020, 5.25],
            [3060, 4.35],
            [3100, 4.35],
            [3110, 4.82],
            [3140, 5.65],
            [3230, 5.55],
            [3254, 4.35],
            [3269, 3.18],
            [3283, 2.96],
            [3294, 2.89],
            [3299, 2.85],
            [3301, 2.91],
            [3304, 4.14],
            [3309, 3.8],
            [3315, 3.76],
            [3319, 4.14],
            [3327, 4.68],
            [3350, 5.15],
            [3420, 6.6],
            [L, 6.6],
          ];
          const j = widths.findIndex((v) => v[0] >= s);
          if (j > 0) {
            let a = widths[j - 1],
              b = widths[j];
            w = lerp(a[1], b[1], (s - a[0]) / (b[0] - a[0]));
          } else w = 6.6;
        }
        // The packed city already follows the former dip under Ponte Nuovo.
        const dip = smooth((s - 1010) / (crossing - 1010)) * smooth((junction - s) / (junction - crossing));
        const lowering = loop && s > 270 && s < bankEnd ?
          data.points[i][2] - (elevation(crossing) - floor) * dip - y : 0;
        // Change from the surveyed street, followed by its buildings.
        const shift = loop && s >= junction && s < town[1] ? y - data.points[i][2] : 0;
        return { x, z, y, dx: dx / l, dz: dz / l, grade: (b[2] - a[2]) / l, w, s, i, lowering, shift };
      });
      function point(j) {
        return nodes[idx(j)];
      }
      nodes.forEach((v, i) => {
        let a = point(i - 2),
          b = point(i + 2);
        if(loop) v.edges=[shoulder(v.s,-1),shoulder(v.s,1)];
        // The timing stations stay fixed. After easing a corner their
        // physical separation changes, so measure curvature along the arc.
        let span=4*ds;
        if(loop) {
          span=0;
          for(let j=i-2;j<i+2;j++) {
            const u=point(j), w=point(j+1);
            span+=Math.hypot(w.x-u.x,w.z-u.z);
          }
        }
        v.k = Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz) / span;
        v.w = Math.min(v.w, Math.max(3.75, 0.9 / (Math.abs(v.k) + 0.0001)));
      });
      function at(s) {
        const u = (loop ? mod(s, L) : clamp(s, 0, L)) / ds,
          i = Math.floor(u),
          t = u - i,
          a = point(i),
          b = point(i + 1);
        const x = lerp(a.dx, b.dx, t),
          z = lerp(a.dz, b.dz, t),
          q = Math.hypot(x, z);
        return {
          x: lerp(a.x, b.x, t),
          z: lerp(a.z, b.z, t),
          y: lerp(a.y, b.y, t),
          dx: x / q,
          dz: z / q,
          k: lerp(a.k, b.k, t),
          grade: lerp(a.grade, b.grade, t),
          w: lerp(a.w, b.w, t),
          s,
          i: idx(i),
        };
      }
      // Interpolate the actual barrier vertices, including the last
      // tapered segment where the painted edge and wall meet.
      function wallDistance(s,side) {
        const u=(loop ? mod(s,L) : clamp(s,0,L))/ds, i=Math.floor(u);
        const a=point(i),b=point(i+1),k=side>0?1:0;
        return lerp(a.w+(loop?a.edges[k].space:0),b.w+(loop?b.edges[k].space:0),u-i);
      }
      // Cubic elevation across successive cross sections. On a bank of
      // switchbacks the inner edge is shorter than the outer edge. Scale
      // the end derivatives by the actual length at each tyre, so both
      // strips meet with a common grade all the way across the road.
      function roadY(a,b,t,r) {
        const rise=b.y-a.y;
        if(!rise) return a.y;
        const dx=b.x-a.x, dz=b.z-a.z, turn=a.dx*b.dz-a.dz*b.dx;
        const tangent=(p,span)=>clamp(p.grade*(span-r*turn)/Math.max(0.18,1-r*p.k)/rise,0,2);
        const m=tangent(a,dx*a.dx+dz*a.dz), n=tangent(b,dx*b.dx+dz*b.dz);
        return a.y+rise*t*(t*(3-2*t)+(1-t)*(m*(1-t)-n*t));
      }
      // Stay on the current branch at the Ponte Nuovo crossing.
      const pavement=loop ? 0 : -0.035;
      function ground(i,x,z,out) {
        let a=point(i), b=point(i+1);
        for(let step=0;step<7;step++) {
          if((x-a.x)*a.dx+(z-a.z)*a.dz < -1e-8 && (loop || i>0)) {
            b=a; a=point(--i);
          } else if((x-b.x)*b.dx+(z-b.z)*b.dz > 1e-8 && (loop || i<n-2)) {
            a=b; i++; b=point(i+1);
          } else break;
        }
        const da=(x-a.x)*a.dx+(z-a.z)*a.dz, db=(b.x-x)*b.dx+(b.z-z)*b.dz;
        const u=clamp(da/Math.max(1e-6,da+db),0,1);
        const r=lerp((z-a.z)*a.dx-(x-a.x)*a.dz,(z-b.z)*b.dx-(x-b.x)*b.dz,u);
        const base=roadY(a,b,u,r)+pavement;
        const side=Math.sign(r), edge=lerp(a.w,b.w,u)-Math.abs(r);
        let lip=0;
        out.debris=0;
        if(loop && edge<1.4) {
          const s=a.s;
          if(s>=3268 && s<3325 && !hasBarrier(s,side)) {
            const start=arringoKerb(s,side), end=arringoKerb(b.s,side);
            const width=lerp(start.width,end.width,u);
            if(edge<width) lip=lerp(0.015,lerp(start.height,end.height,u),clamp((width-edge)/(width-0.23),0,1));
          } else if(edge<0) {
            const i=side>0?1:0, first=a.edges[i], last=b.edges[i];
            const width=lerp(first.width,last.width,u);
            if(-edge<width) {
              const t=-edge/width;
              lip=lerp(first.height,last.height,u)*Math.min(t/bevel[1][0],1,(1-t)/(1-bevel[2][0]));
            }
            // Dust and rubber debris build up beyond the painted edge.
            out.debris=smooth((-edge-width)/0.55);
          }
        }
        out.base=base;
        out.height=base+lip;
        return out;
      }
      return { nodes, at, L, n, ds, point, ground, pavement, roadY, wallDistance };
    }
    const path = makePath(data.points, data.length, true),
      // Resample the extra distance at the original pit spacing so the
      // numbered boxes and limiter remain at their surveyed locations.
      spacing = data.pitLength / (data.pit.length-1),
      extended = data.pit.concat(Array(6).fill(data.pit.at(-1))),
      pit = makePath(extended, spacing*(extended.length-1), false);
    // The pit mesh is recessed to avoid coplanar asphalt at the junctions.
    // Once the two routes overlap, sample the actual main road under each
    // wheel, including the front axle beyond the final pit cross section.
    const pitGround = pit.ground;
    pit.ground = (i,x,z,out) => {
      const remaining = pit.L - i*pit.ds;
      if (remaining > 34) return pitGround(i,x,z,out);
      const index = Math.floor((pitExit.join-remaining)/path.ds);
      path.ground(index,x,z,out);
      const q = path.point(index);
      const distance = pitExit.join-q.s-(x-q.x)*q.dx-(z-q.z)*q.dz;
      if (distance > 8) {
        const main = out.base;
        pitGround(i,x,z,out);
        out.height = out.base = lerp(main,out.base,smooth((distance-8)/21));
      }
      return out;
    };
    function street(s) {
      let name = "Corso Vittorio Emanuele";
      s = mod(s, path.L);
      for (let n of data.names) if (n[0] <= s) name = n[1];
      return name;
    }
    return { ...path, pit, tufilla, entry: data.entry, exit: pitExit.join, street, names: data.names };
  }
  function limits(tr, wet, exitSpeed) {
    const g = wet ? 0.69 : 1,
      N = tr.n;
    const cap = tr.nodes.map((p, i) => {
      const k = Math.max(...[-2, -1, 0, 1, 2].map((j) => Math.abs(tr.point(i + j).k)));
      // Leave a braking margin where the inside tyres can climb a kerb.
      const tight = (wet ? 0.2 : 1)*smooth((k-0.032)/0.035);
      return Math.min(87, Math.sqrt(((18.8-1.6*tight) * g) / Math.max(k, 0.0001)) + 0.6);
    });
    if (exitSpeed != null) cap[N - 1] = Math.min(cap[N - 1], exitSpeed);
    for (let i = exitSpeed == null ? 2 * N - 1 : N - 2; i >= 0; i--)
      cap[i % N] = Math.min(cap[i % N], Math.sqrt(cap[(i + 1) % N] ** 2 + 2 * tr.ds * 13.2 * g));
    return cap;
  }
  // The stone walls themselves are the collision boundary.
  function hasBarrier(s,side) {
    if (s>=3268 && s<3325) return side>0 && s>=3297 && s<3311;
    return Math.abs(s-crossing)>underpass.half && Math.abs(s-gate)>gateway.half;
  }
  global.AP = { trackFrom, arringoKerb, shoulder, bevel, protection, axles, limits, mod, clamp, lerp, smooth, runoff, offTrack, pitRules, hasBarrier, sectors, sectorColors, drsLines, pitExit };
})(globalThis);
