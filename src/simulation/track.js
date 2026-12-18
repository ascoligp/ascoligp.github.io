(function (global) {
  const clamp = (v, l, h) => Math.max(l, Math.min(h, v)),
    lerp = (a, b, t) => a + (b - a) * t,
    mod = (a, n) => ((a % n) + n) % n;
  function trackFrom(data) {
    function makePath(points, L, loop) {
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
        let w = loop ? 4.7 : 3.85;
        if (loop) {
          let widths = [
            [0, 6.6],
            [215, 6.6],
            [270, 5.6],
            [286, 4.62],
            [291, 3.8],
            [296, 3.8],
            [304, 4.48],
            [385, 4.4],
            [510, 4.4],
            [620, 5.15],
            [1080, 5.15],
            [1138, 4.05],
            [1210, 4.2],
            [1320, 4.6],
            [1380, 4.15],
            [1500, 4.4],
            [1560, 4.05],
            [1800, 4.1],
            [1900, 4.45],
            [2250, 4.6],
            [2300, 5.15],
            [2450, 4.9],
            [2630, 4.7],
            [2900, 4.5],
            [2980, 5.25],
            [3020, 4.35],
            [3060, 4.35],
            [3100, 5.65],
            [3190, 5.55],
            [3228, 4.25],
            [3240, 3.32],
            [3253, 3.12],
            [3262, 3.12],
            [3275, 4.44],
            [3310, 5.15],
            [3380, 6.6],
            [L, 6.6],
          ];
          const j = widths.findIndex((v) => v[0] >= s);
          if (j > 0) {
            let a = widths[j - 1],
              b = widths[j];
            w = lerp(a[1], b[1], (s - a[0]) / (b[0] - a[0]));
          } else w = 6.6;
        }
        return { x, z, y, dx: dx / l, dz: dz / l, grade: (b[2] - a[2]) / l, w, s, i };
      });
      function point(j) {
        return nodes[idx(j)];
      }
      nodes.forEach((v, i) => {
        let a = point(i - 2),
          b = point(i + 2);
        v.k = Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz) / (4 * ds);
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
      return { nodes, at, L, n, ds, point };
    }
    const path = makePath(data.points, data.length, true),
      pit = makePath(data.pit, data.pitLength, false);
    function street(s) {
      let name = "Corso Vittorio Emanuele";
      s = mod(s, path.L);
      for (let n of data.names) if (n[0] <= s) name = n[1];
      return name;
    }
    return { ...path, pit, entry: data.entry, exit: data.exit, street, names: data.names };
  }
  function limits(tr, wet) {
    const g = wet ? 0.69 : 1,
      N = tr.n;
    const cap = tr.nodes.map((p, i) => {
      const k = Math.max(...[-2, -1, 0, 1, 2].map((j) => Math.abs(tr.point(i + j).k)));
      return Math.min(87, Math.sqrt((18.8 * g) / Math.max(k, 0.0001)) + 0.6);
    });
    for (let i = 2 * N - 1; i >= 0; i--)
      cap[i % N] = Math.min(cap[i % N], Math.sqrt(cap[(i + 1) % N] ** 2 + 2 * tr.ds * 13.2 * g));
    return cap;
  }
  // The gate piers and the two church walls take the place of race barriers.
  function hasBarrier(s, side) {
    if (s >= 1142 && s <= 1152) return false;
    return side < 0 ? s < 3237 || s > 3263 : s < 3228 || s > 3295;
  }
  global.AP = { trackFrom, limits, mod, clamp, lerp, hasBarrier };
})(globalThis);
