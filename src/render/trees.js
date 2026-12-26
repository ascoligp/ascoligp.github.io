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
    function tree(x, z, type, scale = 1, ground = null, avenue = false) {
      if (!avenue && x > -1204 && x < -1128 && z > -113 && z < -80) return;
      const { d, p } = land.nearest(x, z);
      const h = (8 + 5.2 * rand()) * scale, width = widths[type] * h;
      if (p && p.s > 864 && p.s < 1170 && d < 20 + 12 * AP.smooth((930 - p.s) / 60) && z > p.z) return;
      if (z < -339 && z > -440 && (Math.abs(x + 189) < 13 || Math.abs(x + 134 + 0.2 * (z + 351)) < 9)) return;
      if (x > 297 && x < 397 && Math.abs(z + 20) < 13) return;
      if (p && d < p.w + width * 0.5 + 0.9) return;
      if (cell(x, z).buildings.some(poly => inside(poly, x, z))) return;
      if (osm.water.some(poly => inside(poly, x, z))) return;
      if (p && p.s > 1125 && p.s < 1165 && d < 16) return;
      if (p && p.s > 130 && p.s < 260 && p.w === 3.85 && d < 16) return;
      for (let dx = -12; dx <= 12; dx += 12)
        for (let dz = -12; dz <= 12; dz += 12)
          if (cell(x + dx, z + dz).trees.some(([u, v]) => (x-u)**2 + (z-v)**2 < 16)) return;
      cell(x, z).trees.push([x, z]);
      const y = ground === null || (!avenue && p && d < 30) ? land.high(x, z) - 0.25 : ground;
      const rotation = rand() * Math.PI;
      const shade = 0.84 + rand() * 0.24;
      // Two perpendicular, double-sided cutouts share the same root and pivot.
      for (const angle of [rotation, rotation + Math.PI / 2]) {
        const dx = Math.cos(angle) * width / 2, dz = Math.sin(angle) * width / 2;
        B.quad("tree-" + types[type], [x-dx,y,z-dz], [x+dx,y,z+dz],
          [x+dx,y+h,z+dz], [x-dx,y+h,z-dz], 0xffffff, shade);
      }
    }
    const street = tr.at(2339).y - 0.39;
    for (const x of [-1169, -1177, -1185, -1192]) tree(x, -111.3 + (-1169 - x) * 0.18, 0, 1.18, street, true);
    for (let i = 0; i < 5; i++) tree(-1206 - i * 8, -104 + i * 1.7, 0, 1.36, street - i * 1.44, true);
    for (const [x, z] of osm.trees) tree(x, z, 0);
    for (let z = -73; z < -14; z += 8) {
      tree(-1184, z, 3, 1.15);
      tree(-1174 + rand() * 5, z, 0);
    }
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
  }
  AP.trees = { materials, landscape, paint, inside };
})();
