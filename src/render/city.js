(function (global) {
  "use strict";
  const T = THREE,
    { clamp, lerp } = AP,
    pi = Math.PI;
  const { rand, pick, add, adj, tex } = AP.geometry;
  function landBuilder(map, osm, sat, sc, tr) {
    let X = map.x,
      Z = map.z,
      H = map.h.slice(),
      n = X.length,
      k = Z.length;
    // The coarse DEM includes the decks. Lower the two river channels beneath them.
    for (let j = 0; j < k; j++) for (let i = 0; i < n; i++) {
      const x = X[i], z = Z[j], index = j * n + i;
      const tronto = AP.smooth((46 - Math.abs(z + 390)) / 30) * AP.smooth((132 - Math.abs(x + 160)) / 56);
      const castellano = AP.smooth((51 - Math.abs(x - 347 - 0.18 * (z + 20))) / 34) *
        AP.smooth((125 - Math.abs(z + 20)) / 70);
      H[index] -= 16 * tronto + 23 * castellano;
    }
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
    // Follow both river polygons round the confluence. Feather the cut into
    // the banks and leave the bridge decks at their own surveyed heights.
    const bed = tr.tufilla.floor - 10;
    for (let j = 0; j < k; j++) for (let i = 0; i < n; i++) {
      const x = X[i], z = Z[j], index = j * n + i;
      const blend = AP.smooth(Math.min(x + 350, 412 - x, z + 510, -z - 40) / 75);
      if (blend) {
        let bank = 36;
        for (const poly of osm.water) {
          if (AP.trees.inside(poly, x, z)) { bank = 0; break; }
          for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) {
            const [u, v] = poly[a], dx = poly[b][0] - u, dz = poly[b][1] - v;
            const t = clamp(((x - u) * dx + (z - v) * dz) / (dx * dx + dz * dz || 1), 0, 1);
            bank = Math.min(bank, Math.hypot(x - u - dx * t, z - v - dz * t));
          }
        }
        const cut = blend * AP.smooth((36 - bank) / 28);
        H[index] = lerp(H[index], Math.min(H[index], bed), cut);
        // The narrow bridge now leaves at road level. Cut the opposite
        // bank below its landing, then blend up to the far street.
        if (z < -410 && z > -478) {
          const across = Math.abs(x + 134 + (z + 350) * 0.204);
          const limit = tr.at(tr.tufilla.oldBridge).y - 1 + Math.max(0, -z - 430) * 0.36;
          H[index] = lerp(H[index], Math.min(H[index], limit), AP.smooth((22 - across) / 11));
        }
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
    const east = refine(X, -240, 328), south = refine(Z, -392, -64);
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
            y = lerp(y, p.y - 0.18 - r * 0.075, taper * blend);
          } else {
            const rise = AP.smooth((r - 5.7) / 8.5);
            const bank = lerp(p.y - 0.4, tr.tufilla.deck, rise);
            y = lerp(y, bank, taper * AP.smooth((31 - r) / 10));
          }
        }
      }
      heights.push(y);
    }
    X = east;
    Z = south;
    H = heights;
    n = X.length;
    k = Z.length;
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
      const grade = q.p.grade * ((x - q.p.x) * q.p.dx + (z - q.p.z) * q.p.dz);
      return lerp(q.p.y + grade - 0.25, h + 0.09, t * t * (3 - 2 * t));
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
        // Exclude the flat road polygons now carried on the three bridge decks.
        const x = (pts[0][0] + pts[1][0] + pts[2][0]) / 3;
        const z = (pts[0][2] + pts[1][2] + pts[2][2]) / 3;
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
  function hipRoof(B, poly, top, tint, land) {
    const shape = poly.map(p => new T.Vector2(...p));
    const winding = T.ShapeUtils.isClockWise(shape) ? -1 : 1;
    const edges = poly.map(([x, z], i) => {
      const [u, v] = poly[(i + 1) % poly.length];
      const dx = u - x, dz = v - z, len = Math.hypot(dx, dz) || 1;
      return ([a, b], segment = false) => {
        if (!segment) return winding * ((b - z) * dx - (a - x) * dz) / len;
        const t = clamp(((a - x) * dx + (b - z) * dz) / (len * len), 0, 1);
        return Math.hypot(a - x - t * dx, b - z - t * dz);
      };
    });
    const face = (points, height) => {
      if (points.length < 3) return;
      const vertices = points.map(p => [p[0], top + height(p), p[1]]);
      if (land) for (const vertex of vertices) AP.model.fit(vertex, land);
      const [a, b, c] = vertices;
      const normal = THREE.Triangle.getNormal(new T.Vector3(...a), new T.Vector3(...b),
        new T.Vector3(...c), new T.Vector3());
      const light = 0.88 + Math.sign(normal.y) * (normal.x * 0.42 + normal.z * 0.2);
      const indices = [];
      for (let i = 2; i < points.length; i++) indices.push(0, i - 1, i);
      B.push("tile", vertices, tint, light, points.flatMap(([x, z]) => [x / 4, z / 4]), indices);
    };
    // On convex footprints intersect the roof planes along their bisectors.
    // A long block gets a continuous ridge, a square gets a single peak.
    if (edges.every(edge => poly.every(p => edge(p) >= -0.001))) {
      const pitch = Math.min(0.31, 4.8 / Math.sqrt(Math.abs(T.ShapeUtils.area(shape)) || 1));
      for (const edge of edges) {
        let panel = poly;
        for (const other of edges) {
          if (other === edge) continue;
          const clipped = [];
          for (let i = 0; i < panel.length; i++) {
            const a = panel[i], b = panel[(i + 1) % panel.length];
            const u = edge(a) - other(a), v = edge(b) - other(b);
            if (u <= 0) clipped.push(a);
            if (u * v < 0) clipped.push(a.map((x, j) => lerp(x, b[j], u / (u - v))));
          }
          panel = clipped;
        }
        face(panel, p => pitch * edge(p));
      }
    } else {
      // Join shared diagonal midpoints inside irregular courtyards. The
      // height field vanishes along every outside edge, including recesses.
      const rise = p => Math.min(2.4, ...edges.map(e => 0.31 * e(p, true)));
      for (const tri of T.ShapeUtils.triangulateShape(shape, [])) {
        const pts = tri.map(i => poly[i]);
        const center = [0, 1].map(i => (pts[0][i] + pts[1][i] + pts[2][i]) / 3);
        for (let i = 0; i < 3; i++) {
          const a = pts[i], b = pts[(i + 1) % 3], m = a.map((v, j) => (v + b[j]) / 2);
          face([a, m, center], rise);
          face([m, b, center], rise);
        }
      }
    }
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
      if (poly.length < 3 || name === "Porta Tufilla" || AP.landmarks.romanSite(poly)) continue;
      if (modelled.has(index)) {
        if (flat.has(index)) hipRoof(B, poly, flat.get(index), 0xeec9b1, land);
        continue;
      }
      const x = poly.reduce((s, p) => s + p[0], 0) / poly.length,
        z = poly.reduce((s, p) => s + p[1], 0) / poly.length,
        y = high(x, z),
        p = { x, y, z, dx: 1, dz: 0 };
      const dist = nearest(x, z);
      if (name === "Torre campanaria") {
        AP.landmarks.campanile(B, { ...p, y: land.streetLevel(x, z) });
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
      hipRoof(B, points, top, pick([0xffe6da, 0xe5b696, 0xeec9b1, 0xe5d2c8, 0xffd0ac, 0xe2ba9e]));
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
    AP.landmarks.gate(B, tr);
    AP.landmarks.romana(B, land, tr, osm);
    AP.landmarks.bridges(B, tr, land, model ? model.omit : []);
    const sand = 0xe6d6b7;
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

  AP.city = { landBuilder, neighbourhood, city, hipRoof, landscape: AP.trees.landscape };
})(globalThis);
