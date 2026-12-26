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
    function paintRoad(path, pit = false) {
      const count = path.n - (pit ? 1 : 0);
      for (let i = 0; i < count; i++) {
        const p = path.point(i),
          q = path.point(i + 1),
          s = p.s,
          t = q.s;
        let aw = p.w,
          bw = q.w;
        const shade = pit ? 0.9 : s > 1077 && s < 1093 ? 0.49 : s > 1250 && s < 2300 ? 0.86 : 0.99;
        const h = pit ? -0.035 : 0;
        stripe(p, q, -aw, aw, -bw, bw, h, 0xffffff, "tarmac", 1, path.ds / 13, s / 13, shade);
        for (let side of [-1, 1]) {
          let a = aw * side,
            b = bw * side;
          let open = pit
            ? s < 48 || (side < 0 ? s >= AP.pitExit.line : s > path.L - 9)
            : side === 1 &&
              ((s > tr.entry - 4 && s < tr.entry + 48) || (s >= tr.exit - 44 && s < tr.exit - 9));
          if (pit && side < 0 && s >= AP.pitExit.line) {
            // Continue over the main asphalt until the driver is free to merge.
            stripe(p,q,a,a+0.22,b,b+0.22,0.066,0xffffff);
          }
          const runA = pit ? 0 : AP.runoff(s, side), runB = pit ? 0 : AP.runoff(t, side);
          const outer = a+side*runA, end = b+side*runB;
          if (runA || runB) {
            stripe(p,q,a,outer,b,end,h,0xd3c4ac,"lastricato");
            stripe(p,q,a,a+side*Math.min(1.05,runA),b,b+side*Math.min(1.05,runB),
              h+0.028,i%2 ? 0xcd3030 : 0xfff8ec);
          }
          const curbing = Math.abs(p.k) > 0.012;
          const curb = curbing && Math.sign(p.k) === side && !pit && !runA && !runB;
          let color = Math.floor(i / 2) % 2 ? 0xe52b29 : 0xe9e9df;
          if (!open) {
            if (!runA && !runB) stripe(
              p,
              q,
              a,
              a - side * (curb ? 0.73 : 0.45),
              b,
              b - side * (curb ? 0.73 : 0.45),
              h + 0.018,
              curb ? color : 0x666364,
            );
            stripe(
              p,
              q,
              a - (runA ? 0 : 0.18) * side,
              a - (runA ? 0.16 : 0.34) * side,
              b - (runB ? 0 : 0.18) * side,
              b - (runB ? 0.16 : 0.34) * side,
              h + 0.024,
              0xf5f2e4,
            );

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
            if (!pit && !AP.hasBarrier(s, side)) continue;
            a = outer; b = end;
            let ad =
              (s < 245 ||
                s > tr.L - 120 ||
                (s > 1910 && s < 2200) ||
                (s > 560 && s < 970) ||
                (s > 2490 && s < 2890)) &&
              !pit;
            let material = ad ? (Math.floor(i / 16) % 2 ? "wallAd" : "redAd") : "plain";
            let faceCol = ad ? 0xffffff : pit ? 0xc2c5c6 : color;
            if (!pit || side < 0 || s < 132 || s > 257) {
              quad(
                material,
                at(p, a, -0.08),
                at(q, b, -0.08),
                at(q, b, 1.04),
                at(p, a, 1.04),
                faceCol,
                side < 0 ? 0.84 : 0.99,
                -side / 4,
                1,
                (-side * i) / 4,
              );
              quad(
                "plain",
                at(p, a, 1.04),
                at(q, b, 1.04),
                at(q, b + cap(q) * side, 1.04),
                at(p, a + cap(p) * side, 1.04),
                ad ? 0xf9f6ec : faceCol,
              );
              // The pit lane looks onto the back of the advertising boards.
              if (ad && side > 0 && s < 245) {
                const u = a + cap(p), v = b + cap(q);
                quad("plain",at(p,u,-0.36),at(q,v,-0.36),at(q,v,1.04),at(p,u,1.04),0xbcbec1);
              }
              if (
                !pit &&
                (s < 245 ||
                  s > tr.L - 120 ||
                  (s > 510 && s < 1140) ||
                  (s > 2490 && s < 2890) ||
                  (s > 1840 && s < 2320))
              ) {
                quad(
                  "mesh",
                  at(p, a, 1.03),
                  at(q, b, 1.03),
                  at(q, b + 0.28 * side, 3.55),
                  at(p, a + 0.28 * side, 3.55),
                  0xffffff,
                  1,
                  0.6,
                  1,
                );
                if (i % 3 === 0) box(adj(p, a + 0.12 * side, 1.01), 0.075, 2.56, 0.075, 0x444c50);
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
    const { release, offset } = AP.pitRules;
    const mark = (s, t, l, r, color, h = 0.01) =>
      stripe(tr.pit.at(s), tr.pit.at(t), l, r, l, r, h, color);
    for (let i=133;i<255;i+=2) mark(i,i+2,0.42,0.55,0xf4f3ea);
    for (const { id, team } of AP.grid) {
      const stop = AP.pitRules.stop(id), p = tr.pit.at(stop - 5), q = tr.pit.at(stop + 5);
      // Recessed garages follow the local slope. The slab and lighting
      // valance span each individual bay, above the pit crew apron.
      const centre = tr.pit.at(stop);
      box(adj(centre, 9.18, -6.5), 7.8, 11.6, 10.12, 0x434956);
      box(adj(centre, 8.47, 5.09), 9.5, 0.31, 10.16, 0xc3c6c6);
      box(adj(centre, 4.77, 3.08), 1.26, 0.19, 9.96, team.color);
      box(adj(centre, 4.33, 2.98), 0.12, 0.1, 8.9, 0xfff6df);
      for (const f of [-4.84,4.84]) {
        box(adj(centre,4.86,-0.52,f),1.4,5.75,0.27,0xd7d8d6);
        box(adj(centre,4.1,-0.18,f),0.15,3.37,0.27,team.accent);
      }
      for(let j=0;j<3;j++)
        box(adj(centre,8.1+1.3*j,5.4,2.1),1.1,0.47,2.9,0x939fa1);
      box(adj(centre,7.46,5.41,-2.14),0.79,0.64,3.59,0x596268);
      stripe(p,q,3.76,5.42,3.76,5.42,-0.04,0xb7b8b7,"strada");
      quad("garage", at(q, 5.21, -0.1), at(p, 5.21, -0.1), at(p, 5.21, 3.2), at(q, 5.21, 3.2));
      quad("bay" + id, at(q, 4.31, 3.2), at(p, 4.31, 3.2), at(p, 4.31, 5.1), at(q, 4.31, 5.1));
      mark(stop - 4.4, stop + 4.4, offset - 1.5, offset + 1.5, team.color, -0.01);
      for (const sign of [-1, 1]) {
        const edge = offset + sign * 1.48, end = stop + sign * 4.4;
        mark(stop - 4.4, stop + 4.4, edge - 0.09, edge + 0.09, team.accent);
        mark(end - 0.12, end + 0.12, offset - 1.55, offset + 1.55, 0xffffff);
      }
      mark(stop + 2.65, stop + 2.85, offset - 0.9, offset + 0.9, 0xffffff);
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
      872, 1080, 1210, 1325, 1470, 1490, 1520, 1910, 2055, 2283, 2448, 2670, 2860, 3015, 3130, 3300,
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
