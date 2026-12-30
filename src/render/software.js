// CPU renderer for devices without WebGL. Roads are projected from the same
// elevation profile. The overview uses the local street and building geometry.
(function () {
  const { clamp, lerp, mod } = AP,
    pi = Math.PI;
  window.makeCanvasWorld = (canvas, tr, osm) => {
    const c = canvas.getContext("2d", { alpha: false }),
      city = document.createElement("canvas"),
      sw = 1800,
      sh = 1230;
    city.width = sw;
    city.height = sh;
    const map = city.getContext("2d");
    const trees = [0, 1, 2].map((type) => {
      const sprite = document.createElement("canvas");
      sprite.width = sprite.height = 512;
      AP.trees.paint(sprite.getContext("2d"), type);
      return sprite;
    });
    map.fillStyle = "#67725c";
    map.fillRect(0, 0, sw, sh);
    map.translate(1316, 555);
    function paint(ctx, pts, col, stroke = false, width = 1) {
      if (!pts.length) return;
      ctx.beginPath();
      for (let [x, y] of pts) ctx.lineTo(x, y);
      if (stroke) {
        ctx.lineWidth = width;
        ctx.strokeStyle = col;
        ctx.stroke();
      } else {
        ctx.fillStyle = col;
        ctx.fill();
      }
    }
    for (let p of osm.water) paint(map, p, "#387677");
    for (let p of osm.parks) paint(map, p, "#476834bd");
    for (let [w, t, p] of osm.roads) paint(map, p, "#9b9686", true, w);
    for (let p of osm.plazas) paint(map, p, "#e4d7c2");
    for (let [h, t, p] of osm.buildings)
      if (!AP.landmarks.romanSite(p))
        paint(map, p, AP.landmarks.inTheatre(...p[0]) ? "#e5d3b2" : t === "church" ? "#deb689" : "#b17653b0");
    for (const [, way] of osm.walls)
      if (AP.landmarks.romanWall(way)) paint(map, way, "#cebfa3", true, 2.6);
    paint(map, [[-1187, -99], [-1186, -90]], "#f0e2ca", true, 2.5);
    for (const [a, b, depth] of [
      [[-134, -350], [-118, -429], 5], [[-191, -332], [-187, -436], 13], [[300, -18], [396, -23], 14],
    ]) {
      paint(map, [a, b], "#e9dcbe", true, depth + 2);
      paint(map, [a, b], "#565558", true, depth - 1);
    }
    for (let path of [tr, tr.pit])
      paint(
        map,
        path.nodes.map((p) => [p.x, p.z]),
        path === tr ? "#ff3226" : "#21dcec",
        true,
        8,
      );
    let W, H;
    const polygon = (pts, col) => paint(c, pts, col);
    const box = (x, y, w, h, col) => {
      c.fillStyle = col;
      c.fillRect(x, y, w, h);
    };
    function bird(v) {
      const p = tr.at(v.pos),
        all = v.overview,
        scale = all ? Math.min(W / 1690, H / 775) : (Math.min(W, H) / v.radius) * 0.47;
      box(0, 0, W, H, "#192532");
      c.save();
      c.translate(W / 2, H * 0.45);
      c.scale(scale, scale * (all ? 0.87 : Math.sin(v.elev)));
      c.rotate(v.azimuth);
      c.translate(all ? 418 : -p.x, all ? 138 : -p.z);
      c.drawImage(city, -1316, -555);
      c.fillStyle = "#fff";
      c.beginPath();
      c.arc(p.x, p.z, 9 / scale, 0, 2 * pi);
      c.fill();
      c.restore();
    }
    function car(x, y, w, driver, rot) {
      const { team: { color, accent }, brakes: brake } = driver;
      c.save();
      if (driver.ghost) c.globalAlpha = 0.4;
      c.translate(x, y);
      c.scale(w / 2, w / 2);
      c.rotate(rot);
      c.fillStyle = "#10131ab3";
      c.beginPath();
      c.ellipse(0, 0, 1.22, 0.19, 0, 0, pi * 2);
      c.fill();
      const t=driver.pitTime ? Math.max(0,3-driver.pitTime) : 0;
      if(t) c.translate(0,-0.115*AP.servicePose(driver,0).lift);
      for (let i of [-1, 1]) {
        if(t && AP.tyreChange(t,i<0?0:2).off) continue;
        box(i * 0.65 - 0.14, -1.16, 0.28, 0.39, "#17171b");
        box(i * 0.65 - 0.12, -1.16, 0.025, 0.36, "#555354");
        polygon(
          [
            [0, -0.64],
            [i * 0.65, -1.06],
            [i * 0.69, -1.04],
            [0, -0.55],
          ],
          "#1c1b20",
        );
      }
      polygon(
        [
          [-0.84, -0.36],
          [-0.39, -1.05],
          [-0.17, -1.24],
          [0.17, -1.24],
          [0.39, -1.05],
          [0.84, -0.36],
          [0.54, -0.07],
          [-0.54, -0.07],
        ],
        color,
      );
      box(-0.12, -1.25, 0.24, 0.89, "#191a1c");
      box(-0.07, -1.18, 0.14, 0.67, accent);
      for (let i of [-1, 1]) {
        if(t && AP.tyreChange(t,i<0?1:3).off) continue;
        let x = i * 0.806;
        const g = c.createLinearGradient(x - 0.21, 0, x + 0.21, 0);
        g.addColorStop(0, "#111015");
        g.addColorStop(0.24, "#35353b");
        g.addColorStop(0.8, "#1b1a1e");
        g.addColorStop(1, "#090a0d");
        c.fillStyle = g;
        c.beginPath();
        c.roundRect(x - 0.224, -0.753, 0.448, 0.78, 0.082);
        c.fill();
        box(x - 0.174, -0.67, 0.036, 0.49, AP.tyres[t>1.5 ? driver.pendingTyre : driver.compound]?.color || "#45454b");
        box(x - 0.17, -0.413, 0.35, 0.04, "#26262c");
      }
      box(-0.56, -0.27, 1.12, 0.24, "#15141c");
      c.save();
      c.translate(0, -0.91);
      c.scale(1, 1 - 0.78 * AP.smooth(driver.flap || 0));
      c.translate(0, 0.91);
      box(-0.83, -0.876, 1.66, 0.301, "#11151b");
      box(-0.85, -0.91, 1.7, 0.063, color);

      c.font = "italic 900 .235px Race, sans-serif";
      c.fillStyle = "white";
      c.textAlign = "center";
      if (!driver.ghost) c.fillText(driver.team.name.toUpperCase(), 0, -0.637, 1.45);
      c.restore();
      for (let i of [-1, 1]) box(i * 0.81 - 0.031, -0.918, 0.065, 0.388, accent);
      box(-0.085, -0.36, 0.17, 0.13, brake ? "#ff4a38" : "#a50b0b");
      c.restore();
    }
    // Draw the same bay-fixed crew on devices without WebGL.
    function crew(driver,pose,project,front) {
      const {color,accent}=driver.team;
      const travel=AP.smooth(pose.inbound)*(1-AP.smooth(pose.outbound));
      const bend=AP.smooth((12-pose.distance)/10)*(1-AP.smooth(pose.away/0.46));
      const sway=0.1*Math.sin(travel*24)*Math.sin(Math.PI*travel);
      function person(r,d,kneel,role,tyre) {
        const [x,y,k,depth]=project(tr.pit.at(AP.pitRules.stop(driver.id)+d),
          AP.pitRules.offset+lerp(3.2,r,travel));
        if(depth<1 || depth>80) return;
        c.save();
        c.translate(x,y);
        c.scale(k,k);
        const h=-1.52+0.52*kneel+sway;
        box(-0.15,h+0.2,0.3,-h-0.25,color);
        box(-0.19,-0.13,0.41,0.14,"#161a20");
        box(-0.22,h+0.2,0.44,0.14,accent);
        box(-0.15,h+0.38,0.3,0.1,"#171920");
        box(-0.15,h+0.65,0.3,0.045,"#111318");
        const disc=(a,b,r,tint)=>{
          c.fillStyle=tint;
          c.beginPath();
          c.arc(a,b,r,0,2*pi);
          c.fill();
        };
        disc(0,h,0.194,color);
        disc(0,h-0.078,0.135,accent);
        box(-0.16,h-0.045,0.32,0.09,"#142333");
        if(role==="flag") {
          const raise=AP.smooth(pose.away/0.25);
          c.strokeStyle="#acb3bc";
          c.lineWidth=0.045;
          c.beginPath();
          c.moveTo(0,h+0.37);
          c.lineTo(-1.27+raise,-1.69-raise);
          c.stroke();
          disc(-1.27+raise,-1.69-raise,0.26,pose.go?"#0ac26a":"#ea2823");
        } else if(role==="jack") {
          box(-0.25,-0.11,0.5,0.11,accent);
          box(-0.06,h+0.4,0.12,-h-0.4,"#9ea2a8");
        } else if(role==="carrier") {
          if(tyre!=null) {
            const x=-Math.sign(r)*0.28;
            box(x-0.18,-0.78,0.36,0.72,"#17171b");
            box(x-0.15,-0.75,0.03,0.66,AP.tyres[tyre].color);
          }
        } else if(kneel>0) {
          box(r>0?-0.68:0,-0.46,0.68,0.14,accent);
        }
        c.restore();
      }
      if(front) person(1.9,4.92,0,"flag");
      person((front?1.44:1.26)*(1-AP.smooth(pose.t/0.25)*AP.smooth((3-pose.t)/0.38)),
        front?3.82:-3.82,pose.lift*0.52,"jack");
      for(const side of [-1,1]) {
        const d=front?1.66:-1.68, dir=Math.sign(d);
        const change=AP.tyreChange(pose.t,(side<0?0:2)+(front?0:1));
        person(side*1.52,d+dir*(0.6+0.48*change.remove),bend,"carrier",
          change.removed ? (driver.served?driver.usedCompound??driver.compound:driver.compound) : null);
        person(side*1.52,d-dir*(1.08-0.48*change.fit),bend,"carrier",
          !change.fitted ? (driver.pendingTyre??driver.compound) : null);
        person(side*(1.85+0.36*change.retract),d,bend);
      }
    }
    const cityIndex = tr.nodes.map((p, i) => {
      if (i % 5) return [];
      return [-1, 1].map((side) => {
        const x = p.x - p.dz * side * 15,
          z = p.z + p.dx * side * 15;
        const hit = osm.buildings.find(
          ([h, t, pts]) => Math.abs(pts[0][0] - x) < 16 && Math.abs(pts[0][1] - z) < 16 && !AP.landmarks.romanSite(pts),
        );
        return hit ? (AP.landmarks.inTheatre(...hit[2][0]) ? 1.3 : hit[0]) : 0;
      });
    });
    function render(view, cfg) {
      let scale = Math.min(1.6, 1500 / innerWidth);
      W = Math.round(innerWidth * scale);
      H = Math.round(innerHeight * scale);
      if (W !== canvas.width || H !== canvas.height) {
        canvas.width = W;
        canvas.height = H;
      }
      if (view.type === "tour") return bird(view);
      const r = view.run,
        a = r.player,
        t = r.sample,
        path = a.pit < 0 ? tr : tr.pit,
        base = a.pit < 0 ? a.s : a.pit,
        seat = cfg.camera === 1,
        high = cfg.camera === 2;
      const height = seat ? 1.32 : high ? 5.4 : 2.9,
        tail = seat ? 0.42 : high ? 11.2 : 7.8,
        F = Math.min(H * 1.03, W * 1.02),
        hor = H * (seat ? 0.47 : 0.444),
        wet = r.water > 0.3;
      const tint = (dry, rain) => "rgb(" + dry.map((v, i) => Math.round(v + (rain[i] - v) * r.clouds)).join(",") + ")";
      const sky = c.createLinearGradient(0, 0, 0, H * 0.54);
      sky.addColorStop(0, cfg.weather === 1 ? "#735b90" : tint([73,142,208], [115,132,151]));
      sky.addColorStop(1, cfg.weather === 1 ? "#ffbd88" : tint([226,238,239], [204,208,209]));
      box(0, 0, W, H, sky);
      for (let i = 0; i < 3; i++) {
        let p = [[0, H * 0.6]];
        for (let j = 0; j <= 60; j++) {
          let v = (j / 60) * 4 + Math.atan2(t.dz, t.dx);
          p.push([
            (j * W) / 60,
            H *
              (0.35 +
                0.055 * i +
                0.034 * Math.cos(v * 3 + i) +
                0.022 * Math.sin(v * 7 + i) +
                0.006 * Math.sin(v * 24)),
          ]);
        }
        p.push([W, H * 0.6]);
        polygon(p, ["#829aa2", "#5e7672", "#485d4a"][i]);
      }
      box(0, H * 0.51, W, H * 0.5, "#625f55");
      // Canvas only paints forward road segments. Bound its view at extreme yaw.
      const look = AP.clamp(a.yaw + (seat ? 0 : a.slide*0.35),-0.95,0.95);
      const cs = Math.cos(look), sn = Math.sin(look);
      function project(p, d, h = 0) {
        const x = p.x - t.x - p.dz * d,
          z = p.z - t.z + p.dx * d,
          right = -x*t.dz + z*t.dx - a.lat, forward = x*t.dx + z*t.dz,
          camx = right*cs-forward*sn, camz = forward*cs+right*sn+tail;
        let k = F / Math.max(0.5, camz);
        return [
          W / 2 + camx * k,
          hor + (t.y + height - p.y - h + (camz - tail) * t.grade) * k,
          k,
          camz,
        ];
      }
      let pts = [];
      let ahead = 0;
      for (let i = -Math.floor(tail / 1.82); i < 130; i++) {
        let p = path.at(base + i * 1.8),
          q = project(p, 0);
        if (i > 2 && (p.dx * t.dx + p.dz * t.dz < -0.16 || q[3] < ahead - 0.2)) break;
        ahead = q[3];
        pts.push(p);
      }
      for (let j = pts.length - 1; j > 0; j--) {
        let p = pts[j - 1],
          q = pts[j],
          h = project(p, 0),
          k = project(q, 0),
          turn = Math.floor(p.i / 2) % 2,
          left = project(p, -p.w),
          right = project(p, p.w),
          bl = project(q, -q.w),
          br = project(q, q.w);
        polygon([left, right, br, bl], wet ? "#47505b" : turn ? "#5c5d5f" : "#595a5c");
        for (let side of [-1, 1]) {
          let w = side * p.w,
            b = side * q.w,
            u = project(p, w),
            v = project(q, b);
          polygon([u, v, project(q, b + side * 25), project(p, w + side * 25)], "#888879");
          if (p.i % 5 === 0) {
            let hei = path === tr ? cityIndex[p.i][side === 1 ? 1 : 0] : 8;
            const s = project(p, w + side * 4.9),
              y = s[1],
              x = s[0],
              m = s[2];
            if (hei) {
              const next = path.at(p.s + 5 * path.ds),
                d = w + side * 4.9,
                e = (next.w + 4.9) * side;
              const roof = project(p, d, hei),
                end = project(next, e, hei);
              polygon(
                [s, project(next, e), end, roof],
                ["#d5bb97", "#d6c6b1", "#bba487", "#bf956d"][p.i % 4],
              );
              polygon([roof, end, project(next, e, hei - 0.5), project(p, d, hei - 0.5)], "#90563e");
            } else {
              c.drawImage(trees[p.i % 3], x - 4.5 * m, y - 10 * m, 9 * m, 10 * m);
            }
          }
          const roadS = mod(p.s, tr.L);
          if (path === tr && side < 0 && roadS >= 870 && roadS < tr.tufilla.junction) {
            const rise = tr.tufilla.bankRise;
            polygon([project(p, w - 2), project(q, b - 2), project(q, b - 2, rise(q)), project(p, w - 2, rise(p))], "#b9a284");
          }
          const first=path===tr ? AP.shoulder(roadS,side) : null;
          const last=path===tr ? AP.shoulder(mod(q.s,tr.L),side) : null;
          const outer=w+side*(first?.space||0), end=b+side*(last?.space||0);
          if (first?.space || last?.space) {
            polygon([u,v,project(q,end),project(p,outer)],wet?"#444b52":"#525356");
            if(first.width || last.width)
              polygon([u,v,project(q,b+side*last.width),project(p,w+side*first.width)],
                p.i%2 ? "#cd3030" : "#fff8ec");
          }
          let inset=path===tr ? 0 : 0.18, nextInset=inset;
          if (path===tr && roadS>=3268 && roadS<3325 && !AP.hasBarrier(roadS,side)) {
            inset=AP.arringoKerb(roadS,side).width;
            nextInset=AP.arringoKerb(mod(q.s,tr.L),side).width;
            polygon([u,v,project(q,b-side*nextInset),project(p,w-side*inset)],p.i%2?"#df322a":"#fff7e6");
          }
          const returning = path === tr.pit && p.s >= AP.pitExit.line;
          if (returning && side < 0) polygon([u,v,project(q,b+0.22),project(p,w+0.22)],"#fff");
          if (path === tr ? AP.hasBarrier(roadS,side) && !(side>0 && roadS>tr.entry-4 && roadS<tr.entry+AP.pitRules.fork) && !(side>0 && roadS>=tr.exit-44 && roadS<tr.exit-9)
            : side < 0 ? p.s>=AP.pitRules.divider && !returning : p.s>=10 && p.s < 119 || (p.s > 267 && p.s < path.L-9))
          {
            const type=path===tr ? AP.protection(roadS,side) : "concrete";
            const col=type==="impact" ? (turn?"#de2a23":"#f5f4ed") : type==="rail"?"#969da2":"#c3c4c0";
            polygon([project(p,outer),project(q,end),project(q,end,1.04),project(p,outer,1.04)],col);
            if(type!=="concrete") for(const y of [0.31,0.68])
              polygon([project(p,outer,y),project(q,end,y),project(q,end,y+0.055),project(p,outer,y+0.055)],"#43464b");
          }
          polygon(
            [project(p,w-side*(inset+0.16)),project(p,w-side*inset),
              project(q,b-side*nextInset),project(q,b-side*(nextInset+0.16))],
            "#fffefa",
          );
        }
        // Devices without WebGL use the same straight piers and clear spans.
        if (path===tr) for (const portal of tr.tufilla.passages) {
          const {centre,half,radius:r,spring}=portal;
          const start=mod(p.s,tr.L), end=start+q.s-p.s;
          if (end<centre-half || start>centre+half) continue;
          const a=tr.at(Math.max(centre-half,start)), b=tr.at(Math.min(centre+half,end));
          for (const side of [-r,r])
            polygon([project(a,side),project(b,side),project(b,side,spring),project(a,side,spring)],"#80776c");
          if (start>centre-half) continue;
          const gate=portal===tr.tufilla.gateway;
          const top=gate ? 12 : tr.tufilla.deck-a.y+1, extent=gate ? 6.7 : 12;
          for (const side of [-1,1]) {
            const x=side*r,y=side*extent;
            polygon([project(a,x,-1),project(a,y,-1),project(a,y,top),project(a,x,top)],"#c8bba6");
          }
          const arc=(i,d)=>project(a,d*Math.cos(i*Math.PI/20),spring+d*Math.sin(i*Math.PI/20));
          for(let i=0;i<20;i++) {
            const u=arc(i,r),v=arc(i+1,r);
            polygon([u,v,project(a,r*Math.cos((i+1)*Math.PI/20),top),
              project(a,r*Math.cos(i*Math.PI/20),top)],"#c8bba6");
          }
          // Paint the entire trim last so the next spandrel cannot clip it.
          for(let i=0;i<20;i++)
            polygon([arc(i,r),arc(i+1,r),arc(i+1,r+0.5),arc(i,r+0.5)],i%2?"#ded4c2":"#ece1cf");
        }
        if (path !== tr) {
          const bay = AP.grid.find(d => Math.abs(p.s - AP.pitRules.stop(d.id)) < 4.4);
          if (bay) {
            const delta=p.s-AP.pitRules.stop(bay.id);
            for(const x of [0.83,3.65]) if (Math.abs(delta)>1.9)
              polygon([project(p,x),project(p,x+0.1),project(q,x+0.1),project(q,x)],"#fff");
            if(delta<2.7 && delta+q.s-p.s>=2.7) {
              const a=path.at(AP.pitRules.stop(bay.id)+2.7),b=path.at(a.s+0.16);
              polygon([project(a,1),project(a,3.5),project(b,3.5),project(b,1)],"#ffd131");
            }
          }
        } else {
          for (const line of AP.drsLines) {
            if (mod(line-p.s,tr.L) >= q.s-p.s) continue;
            const a = tr.at(line), b = tr.at(line + 0.36);
            polygon([project(a,-a.w),project(a,a.w),project(b,b.w),project(b,-b.w)],"#fff");
            for (const side of [-1,1]) {
              const [x,y,k] = project(a,side*(a.w+0.83),2.28);
              c.fillStyle="#fff";
              c.fillRect(x-0.74*k,y,k*1.48,k*0.74);
              c.fillStyle="#080808";
              c.font="bold "+(0.55*k)+"px Arial";
              c.fillText("DRS",x-0.59*k,y+0.57*k,1.2*k);
            }
          }
        }
        if (path === tr && p.s < 17 && q.s >= 17) {
          let u = project(q, -q.w, 6),
            v = project(q, q.w, 6),
            w = v[0] - u[0];
          box(u[0], u[1] - k[2] * 2, w, k[2] * 2, "#191f2a");
          c.fillStyle = "white";
          c.font = "italic 900 " + Math.floor(k[2] * 1.6) + "px Race";
          c.textAlign = "center";
          c.fillText("ASCOLI GP", W / 2, u[1] - k[2] * 0.49);
        }
      }
      const crews=path===tr.pit ? r.cars.map(p=>[p,AP.servicePose(p,r.t)]).filter(([,pose])=>pose) : [];
      for(const [p,pose] of crews) crew(p,pose,project,true);
      const replay = r.ghost;
      for (let b of (replay ? [replay] : r.rivals)
        .filter((b) => !b.finish && !b.out)
        .sort((x, y) => AP.gap(a, y, tr.L) - AP.gap(a, x, tr.L)))
        if ((a.pit < 0) === (b.pit < 0) && AP.gap(a, b, tr.L) > 0 && AP.gap(a, b, tr.L) < 140) {
          let [x, y, k, d] = project(r.sampleFor(b), b.lat);
          if (d > 4 && (r.solid(b) || d > tail + 3)) car(x, y, k * 2, b, -b.steer * 0.05);
        }
      if (!seat)
        car(
          W / 2,
          hor + (height * F) / tail,
          Math.min(W * 0.53, (2.12 * F) / tail),
          a,
          -a.steer * 0.06,
        );
      else {
        polygon(
          [
            [W * 0.23, H],
            [W * 0.455, H * 0.74],
            [W * 0.545, H * 0.74],
            [W * 0.77, H],
          ],
          a.team.color,
        );
        for (let s of [-1, 1]) {
          box(W / 2 + W * 0.28 * s - W * 0.06, H * 0.74, W * 0.12, H * 0.22, "#17171d");
        }
      }
      for(const [p,pose] of crews) crew(p,pose,project,false);
    }
    return { software: true, render, scale() {} };
  };
})();
