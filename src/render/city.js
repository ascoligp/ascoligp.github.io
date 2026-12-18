(function (global) {
  "use strict";
  const T = THREE,
    { clamp, lerp, mod } = AP,
    V = T.Vector3,
    pi = Math.PI;
  const { rand, pick, add, at, adj, tex } = AP.geometry;
  function landBuilder(map, osm, sat, sc, tr) {
    let X = map.x,
      Z = map.z,
      H = map.h,
      n = X.length,
      k = Z.length;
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
          c.fillStyle = "#377778";
          c.lineWidth = 7;
          c.strokeStyle = "#72854b";
          c.stroke();
          c.fill();
        }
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
    let mesh = new T.Mesh(geo, new T.MeshLambertMaterial({ map: terrainTex }));
    sc.add(mesh);
    // Sample the same diagonal used by the terrain index buffer.
    function streetLevel(x, z) {
      const i = idx(X, x),
        j = idx(Z, z),
        u = (x - X[i]) / (X[i + 1] - X[i]),
        v = (z - Z[j]) / (Z[j + 1] - Z[j]),
        a = j * n + i;
      const h =
        u + v <= 1
          ? H[a] * (1 - u - v) + H[a + 1] * u + H[a + n] * v
          : H[a + n + 1] * (u + v - 1) + H[a + n] * (1 - u) + H[a + 1] * (1 - v);
      const q = nearest(x, z);
      if (!q.p) return h + 0.09;
      const t = clamp((q.d - q.p.w - 5) / 19, 0, 1);
      return lerp(q.p.y - 0.13, h + 0.09, t * t * (3 - 2 * t));
    }
    return { high, nearest, streetLevel };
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
      const p = vertices.map(([x, z]) => [x, land.streetLevel(x, z), z]);
      for (let i = 0; i < indices.length; i += 3) {
        const pts = [p[indices[i]], p[indices[i + 1]], p[indices[i + 2]]];
        B.push(
          mat,
          pts,
          tint,
          0.95,
          pts.flatMap(([x, y, z]) => [x / size, z / size]),
          [0, 1, 2],
        );
      }
    }
    // The two fountains on the southern side of Piazza Arringo.
    for (let [x, z] of [
      [-371, 43.2],
      [-323, 42.1],
    ]) {
      const y = land.streetLevel(x, z);
      function rim(r0, h0, r1, h1, tint) {
        const at = (i, r, h) => [x + Math.cos((i * pi) / 16) * r, y + h, z + Math.sin((i * pi) / 16) * r];
        for (let i = 0; i < 32; i++)
          B.quad(
            "plain",
            at(i, r0, h0),
            at(i + 1, r0, h0),
            at(i + 1, r1, h1),
            at(i, r1, h1),
            tint,
            r0 === r1 ? 0.76 + 0.18 * Math.cos((i * pi) / 16) : 1,
          );
      }
      rim(3.1, -1, 3.1, 0.19, 0xc0ad95);
      rim(3.1, 0.19, 2.83, 0.24, 0xf2e5cf);
      rim(2.83, 0.24, 2.83, 0.8, 0xe3d6c1);
      rim(2.94, 0.8, 2.54, 0.8, 0xfdf1d9);
      rim(2.54, 0.8, 2.54, 0.59, 0x928979);
      rim(2.54, 0.62, 0, 0.62, 0x65a7a7);
      rim(0.66, 0.62, 0.34, 1.9, 0x6a8275);
      rim(0.34, 1.9, 1.25, 2.36, 0xbda991);
      rim(1.25, 2.36, 0, 2.36, 0xdedbc3);
      rim(0.19, 2.36, 0.1, 3.2, 0x677a6c);
    }
  }
  function city(B, land, osm, tr) {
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
    for (let [height, kind, poly, name] of osm.buildings) {
      if (poly.length < 3 || name === "Porta Tufilla") continue;
      const x = poly.reduce((s, p) => s + p[0], 0) / poly.length,
        z = poly.reduce((s, p) => s + p[1], 0) / poly.length,
        y = high(x, z),
        p = { x, y, z, dx: 1, dz: 0 };
      const dist = nearest(x, z);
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
      let tri = T.ShapeUtils.triangulateShape(shape, []).flat();
      if (tri.length) {
        const roofColor = pick([0xffe6da, 0xe5b696, 0xeec9b1, 0xe5d2c8, 0xffd0ac, 0xe2ba9e]);
        push(
          "tile",
          points.map(([u, v]) => [u, top, v]),
          roofColor,
          0.88,
          points.flatMap((t) => t.map((u) => u / 4)),
          tri,
        );
      }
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
    // Porta Tufilla: arched road opening, solid upper floor and pitched roof
    const g = tr.at(
      tr.nodes.reduce((a, b) =>
        Math.hypot(b.x + 254.6, b.z + 346.7) < Math.hypot(a.x + 254.6, a.z + 346.7) ? b : a,
      ).s,
    );
    const sand = 0xe6d6b7;
    for (let r of [-6.8, 6.8]) box(adj(g, r, -2), 2.6, 16.9, 6.1, sand, "stone");
    box(adj(g, 0, 9.0), 16.2, 2.1, 6.1, sand, "stone");
    box(adj(g, 0, 10.6), 16.8, 0.47, 6.5, sand);
    box(adj(g, 0, 11.02), 16.1, 3.8, 6, sand, "stone");
    box(adj(g, 0, 14.75), 16.25, 1.1, 6.15, sand, "stone");
    function archAt(x, y, r, top) {
      for (let i = 0; i < 16; i++) {
        const a = (pi * i) / 16,
          b = (pi * (i + 1)) / 16,
          f = x + r * Math.cos(a),
          t = x + r * Math.cos(b),
          l = y + r * Math.sin(a),
          m = y + r * Math.sin(b);
        for (let side of [-3.06, 3.06])
          quad(
            "stone",
            at(g, f, l, side),
            at(g, t, m, side),
            at(g, t, top, side),
            at(g, f, top, side),
            sand,
            0.98,
            0.15,
            0.4,
          );
        quad(
          "plain",
          at(g, f, l, -3.06),
          at(g, t, m, -3.06),
          at(g, t, m, 3.06),
          at(g, f, l, 3.06),
          0x95836e,
        );
      }
    }
    archAt(0, 3.55, 5.5, 9.08);
    for (let j of [-3.55, 3.55])
      quad(
        "tile",
        at(g, -8.6, 15.8, j),
        at(g, 8.6, 15.8, j),
        at(g, 8.6, 17.7),
        at(g, -8.6, 17.7),
        0xffffff,
        0.93,
        5,
        1.4,
      );
    // Monument in the Giardini
    const stat = { x: 105, z: 31, y: high(105, 31), dx: 1, dz: 0 };
    for (let [w, h, y] of [
      [4, 0.6, -0.2],
      [3, 0.7, 0.4],
      [2.2, 3, 1],
      [2.7, 0.32, 4],
    ])
      box(adj(stat, 0, y), w, h, w, sand, "stone");
    box(adj(stat, 0, 4.3), 0.85, 2, 0.61, 0x304137);
    box(adj(stat, 0, 6.3), 0.51, 0.64, 0.5, 0x344c3c);
  }

  function landscape(B, land, osm, sc) {
    const { high, nearest } = land;
    const canopy = [],
      trunks = [],
      C = new T.Color(),
      dummy = new T.Object3D();
    const tree = (x, z, r = 1, forced = false) => {
      const test = nearest(x, z);
      if (test.d < 9.5 || (test.d > 185 && !forced)) return;
      const y = high(x, z),
        h = (6 + rand() * 5.4) * r,
        thin = rand() > 0.79;
      trunks.push([x, y + h * 0.24, z, h * 0.021, h * 0.55, h * 0.021, 0x6a503b]);
      const w = h * (thin ? 0.128 : 0.315),
        c = pick([0x60823d, 0x34582c, 0x61772f, 0x4f7438, 0x678442, 0x48642d, 0x3e6136]);
      canopy.push([x, y + h * 0.76, z, w, h * (thin ? 0.61 : 0.38), w, c]);
      if (!thin && test.d < 60)
        for (let k = 0; k < 4; k++) {
          let a = rand() * 6.28;
          canopy.push([
            x + Math.sin(a) * w * 0.67,
            y + h * (0.6 + rand() * 0.28),
            z + Math.cos(a) * w * 0.67,
            w * 0.76,
            w * 0.84,
            w * 0.77,
            c,
          ]);
        }
    };
    for (let [x, z] of osm.trees) tree(x, z, 1, true);
    function inside(pp, x, z) {
      let ok = false;
      for (let i = 0, j = pp.length - 1; i < pp.length; j = i++) {
        const [a, b] = pp[i],
          [c, d] = pp[j];
        if (b > z != d > z && x < ((c - a) * (z - b)) / (d - b) + a) ok = !ok;
      }
      return ok;
    }
    for (let poly of osm.parks) {
      const u = poly.map((p) => p[0]),
        v = poly.map((p) => p[1]),
        a = Math.min(...u),
        b = Math.max(...u),
        c = Math.min(...v),
        d = Math.max(...v);
      for (let j = 0; j < Math.min(800, ((b - a) * (d - c)) / 76); j++) {
        let x = lerp(a, b, rand()),
          z = lerp(c, d, rand());
        if (inside(poly, x, z)) tree(x, z, 1 + rand() * 0.48);
      }
    }
    for (let x = 45; x < 194; x += 16) tree(x, 13 + rand() * 6, 1.05);
    for (let [poly] of osm.water.map((p) => [p]))
      for (let j = 1; j < poly.length; j++) {
        let [x, z] = poly[j],
          [u, v] = poly[j - 1];
        for (let q = 0; q < Math.hypot(u - x, z - v); q += 12)
          tree(lerp(x, u, rand()), lerp(z, v, rand()), 1.2);
      }
    function inst(geo, list) {
      const mesh = new T.InstancedMesh(geo, new T.MeshLambertMaterial({ flatShading: true }), list.length);
      list.forEach(([x, y, z, a, b, c, k], i) => {
        dummy.position.set(x, y, z);
        dummy.scale.set(a, b, c);
        dummy.rotation.y = rand() * pi * 2;
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        mesh.setColorAt(i, C.set(k).multiplyScalar(0.82 + rand() * 0.32));
      });
      sc.add(mesh);
    }
    inst(new T.DodecahedronGeometry(1, 0), canopy);
    inst(new T.CylinderGeometry(0.67, 1, 1, 5, 1, true), trunks);
  }
  AP.city = { landBuilder, neighbourhood, city, landscape };
})(globalThis);
