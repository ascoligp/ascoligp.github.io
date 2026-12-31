(function (global) {
  "use strict";
  const T = THREE,
    { clamp, lerp, mod } = AP,
    V = T.Vector3,
    pi = Math.PI;
  const { at, adj } = AP.geometry;
  function roads(B, tr, sc) {
    const { quad, box, push } = B;
    function stripe(p, q, l1, r1, l2, r2, h, col, m = "plain", u = 1, v = 1, v0 = 0, light = 1) {
      const points = [at(p, l1, h), at(p, r1, h), at(q, r2, h), at(q, l2, h)];
      push(m, points, col, light, [0, v0, u, v0, u, v0 + v, 0, v0 + v], [0, 1, 2, 0, 2, 3]);
    }
    // Keep the rear edge of the barrier from folding across tight apexes.
    const cap = p => Math.abs(p.k) > 0.12 ? 0.1 : 0.34;
    // Use segment midpoints at the two stone passages, including the
    // adjacent fence posts. The rest of the circuit uses survey stations.
    const wallStation=s=>s>1070 && s<1160 ? s+tr.ds/2 : s;
    function fenced(s,side) {
      if(!AP.hasBarrier(wallStation(s),side) || side>0 && (s>tr.entry-4 && s<tr.entry+AP.pitRules.fork ||
         s>=tr.exit-44 && s<tr.exit-9)) return false;
      return AP.protection(s,side)==="impact" || s<245 || s>tr.L-120 ||
        s>510 && s<1140 || s>2490 && s<2890 || s>1840 && s<2320;
    }
    function fencePost(p,r,side) {
      const post=adj(p,r+0.12*side,1.01);
      box(post,0.082,2.56,0.082,0x444c50);
      if(p.i%12===0) box(adj(post,0,1.88),0.106,0.35,0.11,0xff7615);
    }
    function paintRoad(path, pit = false) {
      const count = path.n - (pit ? 1 : 0);
      const kerbLength = [0,0];
      for (let i = 0; i < count; i++) {
        const p = path.point(i),
          q = path.point(i + 1),
          s = p.s,
          t = q.s;
        let aw = p.w,
          bw = q.w;
        const bridgeDistance=Math.abs(s-tr.tufilla.crossing);
        const shade = pit ? 0.9 : bridgeDistance<9 ? lerp(0.35,0.99,AP.smooth((bridgeDistance-4)/5))
          : s > 1250 && s < 2300 ? 0.86 : 0.99;
        const h = path.pavement;
        // A single diagonal across a steep bend creates a ridge on the
        // racing line. Sample the suspension surface for the interior too.
        const bend=Math.abs(p.dx*q.dz-p.dz*q.dx)*Math.abs(q.y-p.y);
        const cols=clamp(Math.ceil(bend*aw/0.009),1,12);
        const rows=cols>1 || Math.abs(q.grade-p.grade)>0.003 ? 3 : 1;
        const points=[], uv=[], indices=[];
        for(let j=0;j<=rows;j++) {
          const u=j/rows;
          for(let k=0;k<=cols;k++) {
            const v=k/cols, side=2*v-1, r=side*lerp(aw,bw,u);
            const x=lerp(p.x-p.dz*side*aw,q.x-q.dz*side*bw,u);
            const z=lerp(p.z+p.dx*side*aw,q.z+q.dx*side*bw,u);
            const a=points.length, b=a+cols+1;
            points.push([x,path.roadY(p,q,u,r)+h,z]);
            uv.push(v,(s+u*path.ds)/13);
            if(j<rows && k<cols) indices.push(a,a+1,b+1,a,b+1,b);
          }
        }
        // Off the lap, whole tiles below zero tell look.js to leave out the racing line.
        if(pit) for(let k=1;k<uv.length;k+=2) uv[k]-=1000;
        push("tarmac",points,0xffffff,shade,uv,indices);
        for (let side of [-1, 1]) {
          let a = aw * side,
            b = bw * side;
          let open = pit
            ? s < (side<0 ? AP.pitRules.divider : 10) || (side < 0 ? s >= AP.pitExit.line : s > path.L - 9)
            : side === 1 &&
              ((s > tr.entry - 4 && s < tr.entry + AP.pitRules.fork) || (s >= tr.exit - 44 && s < tr.exit - 9));
          if (pit && side < 0 && s >= AP.pitExit.line) {
            // Continue over the main asphalt until the driver is free to merge.
            stripe(p,q,a,a+0.22,b,b+0.22,0.066,0xffffff);
          }
          const k=side>0?1:0;
          const first=p.edges?.[k],last=q.edges?.[k];
          const runA=first?.space||0,runB=last?.space||0;
          const outer = a+side*runA, end = b+side*runB;
          if ((runA || runB) && !(s>=3268 && s<3325)) {
            // The verge continues at road level, even under the kerb.
            // Keep the texture scale constant through both tapers.
            const v=s/13-1000, u=(s+path.ds)/13-1000;
            push("tarmac",[at(p,a),at(p,outer),at(q,end),at(q,b)],0xf2eee6,shade,
              [0.1,v,0.1+runA/12,v,0.1+runB/12,u,0.1,u],[0,1,2,0,2,3]);
            if (first.width || last.width) {
              // Measure paint along the kerb, not along the much longer
              // centreline of a hairpin. Cut only where a colour changes.
              if (!first.width) kerbLength[k]=0;
              const lip=(v,e,[r,y])=>at(v,side*(v.w+e.width*r),0.003+e.height*y);
              const left=AP.bevel.map(r=>lip(p,first,r)), right=AP.bevel.map(r=>lip(q,last,r));
              const length=Math.hypot(right[1][0]-left[1][0],right[1][2]-left[1][2]);
              const pitch=1.5, start=kerbLength[k], finish=start+length;
              let row=left;
              for(let n=Math.floor(start/pitch); n*pitch<finish; n++) {
                const f=((n+1)*pitch-start)/length;
                const next=f>=1 ? right : left.map((v,j)=>v.map((x,l)=>lerp(x,right[j][l],f)));
                for(let j=1;j<row.length;j++)
                  quad("plain",row[j-1],next[j-1],next[j],row[j],
                    n%2 ? 0xf6f3e8 : 0xcd2920,[0,0.94,1,0.74][j]);
                row=next;
              }
              kerbLength[k]=finish;
            }
            // Diagonal hatching along the wall leaves the re-entry side clear.
            if (Math.min(runA,runB)>2.35 && first.height<0.03 && i%2===0) {
              const start=outer-0.24*side, finish=end-side*Math.min(runB-1.42,1.65);
              stripe(p,q,start,start-side*0.19,finish,finish-side*0.19,0.012,0xf5ecd1);
            }
          }
          if (!open) {
            // Wide, bevelled kerbing at Arringo. Keep the two lines of
            // stone unobstructed, with protection only against the steps.
            if (!pit && s>=3268 && s<3325 && !AP.hasBarrier(s,side)) {
              const lip=(v,r,y)=>at(v,side*(v.w-r),y);
              const red=i%2 ? 0xd52d27 : 0xfff9ed;
              const {width,height:y}=AP.arringoKerb(s,side);
              const {width:next,height:z}=AP.arringoKerb(t,side);
              quad("plain",lip(p,width,0.015),lip(q,next,0.015),lip(q,0.23,z),lip(p,0.23,y),red);
              const backA=-0.16-runA, backB=-0.16-runB;
              quad("plain",lip(p,0.23,y),lip(q,0.23,z),lip(q,backB,z),lip(p,backA,y),red,0.76);
              quad("plain",lip(p,backA,y),lip(q,backB,z),lip(q,backB,-0.5),lip(p,backA,-0.5),red,0.64);
              stripe(p,q,a-side*width,a-side*(width+0.13),b-side*next,b-side*(next+0.13),0.018,0xfffcf4);
              stripe(p,q,a,a+side*2,b,b+side*2,-0.04,0xd3cabb,"lastricato",0.31,0.28);
              continue;
            }
            // The outer edge of the white line is the timing limit.
            // Leave no artificial raised strip down the straights.
            if(pit) stripe(p,q,a,a-side*0.45,b,b-side*0.45,h+0.018,0x666364);
            const inset=pit?0.18:0;
            stripe(p,q,a-inset*side,a-(inset+0.16)*side,
              b-inset*side,b-(inset+0.16)*side,h+(pit?0.024:0.009),0xf5f2e4);

            if (pit && side<0 && s>=110 && s<278) {
              // Close the ground between the service road and the facades.
              const u=a-6, v=b-6;
              stripe(p,q,a,u,b,v,-0.13,0xe8e1d6,"lastricato",1,path.ds/6,s/6);
              quad("stone",at(p,u,-8),at(q,v,-8),at(q,v,-0.13),at(p,u,-0.13),0xbfb5a4);
            }
            if (!pit && s > 266 && s < 1460) {
              // A continuous stone shoulder and fascia, using the exact
              // tarmac vertices on both sides of every segment.
              const edge = (v) => side * (v.w + Math.max(AP.runoff(v.s,side),
                side < 0 && v.s > 870 && v.s < 1170 ? 2.35 : 1.15));
              const u = edge(p), v = edge(q);
              stripe(p, q, a, u, b, v, -0.035, 0xefe7d5, "stone", 0.3, path.ds / 5, s / 5);
              quad("stone", at(p, u, -25), at(q, v, -25), at(q, v, -0.035), at(p, u, -0.035),
                0xe7d5b5, 0.85, path.ds / 5, 5, s / 5);
            } else {
              quad("plain", at(p, outer, h), at(q, end, h), at(q, end, -16), at(p, outer, -16), 0x6b655a);
            }
            if (!pit && !AP.hasBarrier(wallStation(s), side)) continue;
            a = outer; b = end;
            const type=pit?"concrete":AP.protection(s,side);
            const ad=!pit && type==="concrete" && (s<245 || s>tr.L-120 ||
              (s>1910 && s<2200) || (s>560 && s<970) || (s>2490 && s<2890));
            const faceCol=type==="impact" && Math.floor(i/2)%2 ? 0xe42922 : 0xffffff;
            if (!pit || side < 0 || s < 119 || s > 267) {
              const front=[at(p,a,-0.08),at(q,b,-0.08),at(q,b,1.04),at(p,a,1.04)];
              const light=side<0 ? 0.84 : 0.99;
              if(ad) {
                quad(Math.floor(i/16)%2 ? "wallAd" : "redAd",...front,faceCol,light,-side/4,1,-side*i/4);
              } else {
                const row=type==="impact"?0:type==="rail"?1:2;
                const y=(row+0.02)/3, top=(row+0.98)/3;
                const u=i/2, v=u+0.5;
                push("barriers",front,faceCol,light,[u,y,v,y,v,top,u,top],[0,1,2,0,2,3]);
              }
              // Adjacent materials share the rear top vertex at a joint.
              const back=v=>side*(!pit && AP.protection(v.s,side)==="rail"?0.15:cap(v));
              quad("plain",front[3],front[2],at(q,b+back(q),1.04),at(p,a+back(p),1.04),
                type==="impact"?faceCol:type==="rail"?0x9ca6aa:0xd9d8d1);
              // The two ends and back of the short guard are visible from the steps.
              if (!pit && side>0 && s>=3268 && s<3325) {
                const endFace=(v,r)=>quad("plain",at(v,r,-0.18),at(v,r+cap(v),-0.18),
                  at(v,r+cap(v),1.04),at(v,r,1.04),faceCol,0.69);
                if(!AP.hasBarrier(path.point(i-1).s,side)) endFace(p,a);
                if(!AP.hasBarrier(t,side)) endFace(q,b);
                quad("plain",at(p,a+cap(p),-0.18),at(q,b+cap(q),-0.18),
                  at(q,b+cap(q),1.04),at(p,a+cap(p),1.04),faceCol,0.72);
              }
              // The pit lane looks onto the back of the advertising boards.
              if (ad && side > 0 && s < 245) {
                const u = a + cap(p), v = b + cap(q);
                quad("plain",at(p,u,-0.36),at(q,v,-0.36),at(q,v,1.04),at(p,u,1.04),0xbcbec1);
              }
              if (!pit && fenced(s,side)) {
                quad(
                  "mesh",
                  at(p, a, 1.03),
                  at(q, b, 1.03),
                  at(q, b + 0.28 * side, 3.55),
                  at(p, a + 0.28 * side, 3.55),
                  0xffffff,
                  1,
                  0.75,
                  1,
                  i*0.75,
                );
                if(i%3===0 || !fenced(path.point(i-1).s,side)) fencePost(p,a,side);
                if(!fenced(t,side)) fencePost(q,b,side);
              }
            }
          }
        }
      }
    }
    for (const { s, lat } of AP.grid) {
      const p = tr.at(s + 2.9),
        q = tr.at(s + 3.1);
      stripe(p, q, lat - 1.42, lat + 1.42, lat - 1.42, lat + 1.42, 0.022, 0xf5f2e7);
      for (let d of [1, -1])
        stripe(
          p,
          tr.at(s + 1.4),
          lat + d * 1.42,
          lat + d * 1.32,
          lat + d * 1.42,
          lat + d * 1.32,
          0.024,
          0xf1eddd,
        );
    }
    paintRoad(tr);
    paintRoad(tr.pit, true);
    // Place distance boards behind the wall on the approach side,
    // clear of the pit merge and the gate at Porta Tufilla.
    for(const [turn,side,count] of [[282,-1,3],[1171,1,2],[1325,1,1],[1706,1,1],
      [1844,-1,1],[2327,1,3],[3293,-1,3]]) {
      for(let j=0;j<count;j++) {
        const p=tr.at(turn-50*(j+1)), r=side*(tr.wallDistance(p.s,side)+0.13);
        const base=adj(p,r,1.03);
        box(base,0.07,1.06,0.08,0x43484d);
        // Keep the full face above a car, with the pole behind the wall.
        const panel=adj(base,-side*0.47,1.04);
        const v=(j+0.02)/3, top=(j+0.98)/3;
        push("braking",[at(panel,-0.65),at(panel,0.65),at(panel,0.65,0.65),at(panel,-0.65,0.65)],
          0xffffff,1,[0,v,1,v,1,top,0,top],[0,1,2,0,2,3]);
      }
    }
    for (const s of AP.drsLines) {
      const p = tr.at(s);
      stripe(tr.at(s-0.18), tr.at(s+0.18), -p.w,p.w,-p.w,p.w,0.038,0xffffff);
      for (const side of [-1,1]) {
        const r = side*(p.w+0.83);
        box(adj(p,r,-1.2),0.09,3.54,0.09,0x353639);
        box(adj(p,r,1.52),1.52,0.78,0.08,0x252525);
        quad("drs",at(p,r-0.74,1.54,-0.05),at(p,r+0.74,1.54,-0.05),
          at(p,r+0.74,2.28,-0.05),at(p,r-0.74,2.28,-0.05));
      }
    }
    function gate(s) {
      const p = tr.at(s);
      for (let side of [-1, 1]) box(adj(p, (p.w + 0.3) * side, -1.2), 0.55, 7.15, 0.85, 0x222934);
      box(adj(p, 0, 5.74), p.w * 2 + 1.25, 2.04, 0.93, 0x20232b);
      quad(
        "gantry",
        at(p, -p.w - 0.54, 5.8, -0.48),
        at(p, p.w + 0.54, 5.8, -0.48),
        at(p, p.w + 0.54, 7.84, -0.48),
        at(p, -p.w - 0.54, 7.84, -0.48),
      );
      box(adj(p, 0, 4.87), 3.7, 0.93, 0.34, 0x17181c);
      let lamps = [];
      for (let j = -2; j <= 2; j++) {
        let bulb = new T.Mesh(
          new T.SphereGeometry(0.23, 10, 7),
          new T.MeshBasicMaterial({ color: 0x410a0a }),
        );
        bulb.position.set(...at(p, j * 0.67, 5.33, -0.25));
        lamps.push(bulb);
        sc.add(bulb);
      }
      return lamps;
    }
    let lights = gate(17);
    stripe(tr.at(-0.58), tr.at(0.58), -6.5, 6.5, -6.5, 6.5, 0.034, 0xffffff, "check", 11, 1);
    // The white lead-in splits into two walls at the point where the
    // sampled driveable widths no longer overlap.
    const fork=tr.point(tr.at(tr.entry+AP.pitRules.fork).i+1);
    const branch=tr.pit.point(tr.pit.at(AP.pitRules.divider).i+1);
    const nose=adj(fork,fork.w+0.18);
    const end=adj(branch,-branch.w-0.18);
    for(let i=0;i<5;i++) {
      const a=i/5, b=(i+1)/5;
      const edge=(t,h)=>[lerp(nose.x,end.x,t),lerp(nose.y,end.y,t)+h,lerp(nose.z,end.z,t)];
      quad("plain",edge(a,-0.12),edge(b,-0.12),edge(b,1.08),edge(a,1.08),i%2 ? 0x181b1e : 0xffca24);
    }
    const line=AP.pitRules.guide;
    for(let i=AP.pitRules.paintFrom;i<branch.s;i++) {
      const p=tr.pit.at(i), q=tr.pit.at(Math.min(branch.s,i+1));
      stripe(p,q,line(i),line(i)+0.15,line(q.s),line(q.s)+0.15,0.063,0xf5f2e8);
    }
    const { start, release, offset } = AP.pitRules;
    const mark = (s, t, l, r, color, h = 0.01) =>
      stripe(tr.pit.at(s), tr.pit.at(t), l, r, l, r, h, color);
    mark(start-0.23,start+0.23,-3.85,3.85,0xf2f1e8);
    const speed=tr.pit.at(start);
    for(const side of [-1,1]) {
      const r=side*4.14;
      box(adj(speed,r,-0.8),0.1,3.26,0.1,0x353639);
      quad("pitStart",at(speed,r-0.65,1.39),at(speed,r+0.65,1.39),
        at(speed,r+0.65,2.69),at(speed,r-0.65,2.69));
    }
    for (let i=119;i<267;i+=2) {
      mark(i,i+2,0.24,0.39,0xf4f3ea);
      mark(i,i+2,0.42,0.5,0xf4f3ea);
      if (i%10===1) mark(i,i+0.56,0.52,0.82,0xe9b339);
    }
    for (const { id, team } of AP.grid) {
      const stop = AP.pitRules.stop(id), p = tr.pit.at(stop - 6), q = tr.pit.at(stop + 6);
      // Recessed garages follow the local slope. The slab and lighting
      // valance span each individual bay, above the pit crew apron.
      const centre = tr.pit.at(stop);
      box(adj(centre, 9.18, -6.5), 7.8, 11.6, 12.12, 0x434956);
      box(adj(centre, 8.47, 5.09), 9.5, 0.31, 12.16, 0xc3c6c6);
      box(adj(centre, 4.77, 3.08), 1.26, 0.19, 11.96, team.color);
      box(adj(centre, 4.33, 2.98), 0.12, 0.1, 10.9, 0xfff6df);
      for (const f of [-5.84,5.84]) {
        box(adj(centre,4.86,-0.52,f),1.4,5.75,0.27,0xd7d8d6);
        box(adj(centre,4.1,-0.18,f),0.15,3.37,0.27,team.accent);
      }
      for(let j=0;j<3;j++)
        box(adj(centre,8.1+1.3*j,5.4,2.1),1.1,0.47,2.9,0x939fa1);
      box(adj(centre,7.46,5.41,-2.14),0.79,0.64,3.59,0x596268);
      stripe(p,q,3.76,5.42,3.76,5.42,-0.04,0xb7b8b7,"strada");
      quad("garage", at(q, 5.21, -0.1), at(p, 5.21, -0.1), at(p, 5.21, 3.2), at(q, 5.21, 3.2));
      quad("bay" + id, at(q, 4.31, 3.2), at(p, 4.31, 3.2), at(p, 4.31, 5.1), at(q, 4.31, 5.1));
      // White corner brackets, four tyre guides, jack cross and stop line.
      for(const side of [-1,1]) {
        const x=offset+side*1.41;
        for(const dir of [-1,1]) {
          const end=stop+dir*3.47, axle=stop+dir*1.67;
          mark(end-0.06,end+0.06,x,x-side*0.85,0xfffdf4);
          mark(end,end-dir*1.28,x-0.055,x+0.055,0xfffdf4);
          mark(axle-0.44,axle+0.44,x-side*0.32,x-side*0.22,0xffc635);
          mark(axle+0.36,axle+0.45,x-side*0.8,x-side*0.22,0xffc635);
        }
        mark(stop-0.54,stop+0.54,x-0.09,x+0.09,team.accent);
        box(adj(centre,4.52,3.08,side*3.93),0.09,0.12,1.36,0xe1f6ff);
      }
      mark(stop+2.64,stop+2.79,offset-1.08,offset+1.08,0xfffdf4);
      mark(stop+2.79,stop+3.46,offset-0.07,offset+0.07,0xfffdf4);
      mark(stop-3.23,stop-3.12,offset-0.48,offset+0.48,0xffc635);
      mark(stop-3.55,stop-2.86,offset-0.06,offset+0.06,0xffc635);
    }
    mark(release - 0.22, release + 0.22, -3.8, 3.8, 0x76ed94);
    const sign = tr.pit.at(release);
    box(adj(sign, 4.8), 0.12, 2.8, 0.12, 0x23252a);
    quad("pitEnd", at(sign, 4, 1.55), at(sign, 5.6, 1.55), at(sign, 5.6, 2.64), at(sign, 4, 2.64));
    function flag(s, side) {
      const p = tr.at(s),
        r = side * (p.w + 0.8);
      box(adj(p, r, -0.5), 0.09, 7.1, 0.09, 0x777e84);
      for (let j = 0; j < 3; j++) {
        let x = j * 0.8,
          off = 0.18 * Math.sin(j * 2.3),
          end = 0.18 * Math.sin((j + 1) * 2.3);
        quad(
          "plain",
          at(p, r + off, 4.9, x),
          at(p, r + end, 4.96, x + 0.81),
          at(p, r + end, 6.6, x + 0.81),
          at(p, r + off, 6.5, x),
          [0x008453, 0xfffcf4, 0xe02820][j],
        );
      }
    }
    for (let s = 4; s < 211; s += 19.5) flag(s, -1);
    for (let s of [
      872, 1062, 1210, 1325, 1470, 1490, 1520, 1910, 2055, 2283, 2448, 2670, 2860, 3015, 3130,
      3420, 3470, 3500,
    ])
      if (AP.hasBarrier(s, 1) && !AP.runoff(s,1)) flag(s, 1);
    for (let [s, dir] of [
      [292, -1],
      [405, 1],
      [477, -1],
      [1188, 1],
      [1354, 1],
      [1551, -1],
      [1659, 1],
      [1708, -1],
      [1850, 1],
      [2307, -1],
      [2337, -1],
    ]) {
      for (let j = -1; j < 2; j++) {
        const p = tr.at(s + 1 + j * 3.4),
          r = -dir * (p.w + AP.runoff(p.s,-dir) + 0.63);
        const l = adj(p, r, 1.12);
        box(adj(l,0,-1.7), 0.12, 3.23, 0.1, 0x444751);
        let a = adj(l, 0.11 * dir, 0.12, -0.97),
          b = adj(l, 0.11 * dir, 0.12, 0.97);
        quad("chev", at(a), at(b), at(b, 0, 1.6), at(a, 0, 1.6), 0xffffff, 1, 1, 1);
      }
    }
    return lights;
  }
  AP.roads = roads;
})(globalThis);
