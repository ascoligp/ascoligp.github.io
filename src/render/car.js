/* Cento Torri 27 — local units in metres; front is -Z. Independent geometry,
   shared materials. All rigid parts of a finish are batched into one mesh. */
(() => {
  "use strict";
  const T = THREE,
    P = Math.PI,
    TAU = 2 * P,
    V = T.Vector3;
  const carbon = 0x151820,
    ebony = 0x090b0f,
    silver = 0x878b92,
    white = 0xfffaf0,
    green = 0x009963,
    rosso = 0xf51b1d;
  const bodyMat = new T.MeshPhongMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    specular: 0x575360,
    shininess: 54,
  });
  const rubberMat = new T.MeshPhongMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    specular: 0x191a1c,
    shininess: 16,
  });
  const basicMat = new T.MeshPhongMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    shininess: 27,
    specular: 0x363840,
  });
  const cache = new Map();
  function texture(id, w, h, paint) {
    if (cache.has(id)) return cache.get(id);
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    paint(g, w, h);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    cache.set(id, t);
    return t;
  }
  function contact() {
    return texture("shadow", 256, 512, (g, w, h) => {
      function blot(x, y, rx, ry, opacity) {
        g.save();
        g.translate(x, y);
        g.scale(rx, ry);
        const grad = g.createRadialGradient(0, 0, 0, 0, 0, 1);
        grad.addColorStop(0, "rgba(9,8,12," + opacity + ")");
        grad.addColorStop(0.52, "rgba(9,8,12," + opacity * 0.76 + ")");
        grad.addColorStop(1, "rgba(9,8,12,0)");
        g.fillStyle = grad;
        g.fillRect(-1, -1, 2, 2);
        g.restore();
      }
      blot(128, 260, 119, 255, 0.55);
      blot(128, 278, 98, 213, 0.84);
      for (const x of [57, 199]) for (const y of [114, 402]) blot(x, y, 35, 46, 0.93);
      blot(128, 49, 116, 43, 0.65);
      blot(128, 426, 108, 49, 0.55);
    });
  }
  function wingArt(name, paint, accent) {
    return texture("wing" + name, 1024, 176, (g, w, h) => {
      g.fillStyle = "#101217";
      g.fillRect(0, 0, w, h);
      g.strokeStyle = "#191c21";
      g.lineWidth = 2;
      for (let j = -h; j < w; j += 8) {
        g.beginPath();
        g.moveTo(j, 0);
        g.lineTo(j + h, h);
        g.stroke();
      }
      g.fillStyle = paint;
      g.fillRect(0, 0, w, 8);
      g.save();
      g.transform(1, 0, -0.17, 1, 16, 0);
      g.font = "italic 1000 138px Arial, sans-serif";
      g.textAlign = "center";
      g.fillStyle = "#fffaf1";
      g.fillText(name.toUpperCase(), 510, 138, 725);
      [accent, paint, accent].forEach((c, i) => {
        g.fillStyle = c;
        g.fillRect(56 + i * 22, 49, 18, 80);
        g.fillRect(w - 117 + i * 22, 49, 18, 80);
      });
      g.restore();
    });
  }
  function badge(number) {
    return texture("badge" + number, 256, 224, (g, w, h) => {
      g.fillStyle = "#fff";
      g.textAlign = "center";
      g.font = "italic 900 196px Arial,sans-serif";
      g.strokeStyle = "#15191d";
      g.lineWidth = 12;
      g.strokeText(String(number), 120, 177, 228);
      g.fillText(String(number), 120, 177, 228);
    });
  }
  function make(paint, lite, number = 27, second = "#101116", name = "Ascoli") {
    const body = new T.Group();
    body.name = "CT27 • " + name + " " + number;
    const C = new T.Color(paint);
    const accent = new T.Color(second);
    const batches = new Map(),
      tmp = new T.Color();
    const hd = !lite,
      steps = lite ? 10 : 20;
    function put(geo, col, group = body, mat = bodyMat) {
      if (lite && mat !== light) mat = basicMat;
      let key = group.id + "/" + mat.id,
        b = batches.get(key);
      if (!b) {
        b = { pos: [], norm: [], rgb: [], idx: [], group, mat };
        batches.set(key, b);
      }
      const base = b.pos.length / 3,
        a = geo.attributes.position;
      if (!geo.attributes.normal) geo.computeVertexNormals();
      const n = geo.attributes.normal;
      tmp.set(col);
      for (let i = 0; i < a.count; i++) {
        b.pos.push(a.getX(i), a.getY(i), a.getZ(i));
        b.norm.push(n.getX(i), n.getY(i), n.getZ(i));
        b.rgb.push(tmp.r, tmp.g, tmp.b);
      }
      if (geo.index) for (const e of geo.index.array) b.idx.push(base + e);
      else for (let j = 0; j < a.count; j++) b.idx.push(base + j);
      geo.dispose();
    }
    function finish() {
      for (const b of batches.values()) {
        let g = new T.BufferGeometry();
        g.setAttribute("position", new T.Float32BufferAttribute(b.pos, 3));
        g.setAttribute("normal", new T.Float32BufferAttribute(b.norm, 3));
        g.setAttribute("color", new T.Float32BufferAttribute(b.rgb, 3));
        g.setIndex(b.idx);
        g.computeBoundingSphere();
        const m = new T.Mesh(g, b.mat);
        m.castShadow = !lite;
        m.receiveShadow = true;
        b.group.add(m);
      }
    }
    function box(x, y, z, w, h, d, c, rx = 0, ry = 0, rz = 0, parent = body, material = bodyMat) {
      let a = new T.BoxGeometry(w, h, d);
      if (rx || ry || rz) a.rotateX(rx).rotateY(ry).rotateZ(rz);
      put(a.translate(x, y, z), c, parent, material);
    }
    function rod(a, b, r, c, segments = hd ? 7 : 4, rb = r, group = body) {
      const A = new V(...a),
        B = new V(...b),
        v = B.clone().sub(A);
      const q = new T.Quaternion().setFromUnitVectors(new V(0, 1, 0), v.clone().normalize());
      const center = A.lerp(B, 0.5);
      let g = new T.CylinderGeometry(rb, r, v.length(), segments, 1, true);
      g.applyQuaternion(q).translate(center.x, center.y, center.z);
      put(g, c, group);
    }
    function oval(x, y, z, a, b, c, color, seg = steps, h = hd ? 10 : 5) {
      put(new T.SphereGeometry(1, seg, h).scale(a, b, c).translate(x, y, z), color);
    }
    // Rings are oriented counterclockwise looking forward. Vertices are shared
    // within each skin for smooth normals, but not across carbon/paint seams.
    function skin(rows, col, closed = true, parent = body, mat = bodyMat, reverse = false) {
      const w = rows[0].length,
        ids = [],
        p = rows.flat(2);
      for (let i = 0; i + 1 < rows.length; i++)
        for (let j = 0; j < w - (closed ? 0 : 1); j++) {
          let a = i * w + j,
            b = i * w + ((j + 1) % w);
          if (!reverse) ids.push(a, b, b + w, a, b + w, a + w);
          else ids.push(a, b + w, b, a, a + w, b + w);
        }
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(p, 3));
      g.setIndex(ids);
      put(g, col, parent, mat);
    }
    function shell(stations, col, n = steps, power = 0.72) {
      function f(a) {
        return Math.sign(a) * Math.pow(Math.abs(a), power);
      }
      skin(
        stations.map(([z, w, b, t, x = 0]) =>
          Array.from({ length: n }, (_, i) => {
            let a = (TAU * i) / n;
            return [x + w * f(Math.cos(a)), (t + b) / 2 + (t - b) * 0.5 * f(Math.sin(a)), z];
          }),
        ),
        col,
      );
    }
    function decal(width, height, x, y, z, rx, map, cutout = false) {
      const m = new T.Mesh(
        new T.PlaneGeometry(width, height),
        new T.MeshBasicMaterial({ map, alphaTest: cutout ? 0.45 : 0 }),
      );
      m.rotation.x = rx;
      m.position.set(x, y, z);
      body.add(m);
    }
    const light = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, color: 0x740400 });
    const shadow = new T.Mesh(
      new T.PlaneGeometry(2.98, 5.95),
      new T.MeshBasicMaterial({
        map: contact(),
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    shadow.rotation.x = -P / 2;
    shadow.position.y = 0.024;
    shadow.renderOrder = 1;
    body.add(shadow);
    // Flat bottom and tapered venturi tunnels.
    shell(
      [
        [-1.28, 0.25, 0.085, 0.125],
        [-1.13, 0.77, 0.07, 0.11],
        [-0.81, 0.875, 0.062, 0.105],
        [0.65, 0.85, 0.063, 0.106],
        [1.16, 0.65, 0.065, 0.121],
        [1.42, 0.552, 0.075, 0.135],
        [1.86, 0.52, 0.085, 0.146],
        [2.18, 0.53, 0.17, 0.252],
        [2.27, 0.53, 0.21, 0.272],
      ],
      carbon,
      8,
      0.28,
    );
    shell(
      [
        [-2.65, 0.099, 0.149, 0.174],
        [-2.6, 0.141, 0.129, 0.207],
        [-2.34, 0.148, 0.166, 0.316],
        [-1.95, 0.158, 0.23, 0.448],
        [-1.52, 0.177, 0.308, 0.526],
        [-1.14, 0.238, 0.286, 0.587],
        [-0.74, 0.292, 0.179, 0.618],
        [-0.51, 0.321, 0.111, 0.648],
        [0.32, 0.37, 0.11, 0.63],
        [0.87, 0.338, 0.11, 0.532],
        [1.49, 0.187, 0.134, 0.41],
        [2.04, 0.135, 0.196, 0.347],
        [2.13, 0.083, 0.237, 0.32],
      ],
      C,
      steps,
      0.65,
    );
    // Under-nose keel and crash box.
    shell(
      [
        [-2.65, 0.094, 0.133, 0.16],
        [-2.48, 0.138, 0.136, 0.196],
        [-1.48, 0.145, 0.27, 0.325],
        [-1.23, 0.193, 0.139, 0.321],
        [-0.54, 0.259, 0.095, 0.266],
      ],
      carbon,
      8,
    );
    // Engine cover, airbox and fin.
    shell(
      [
        [0.149, 0.182, 0.507, 0.718],
        [0.259, 0.179, 0.487, 1.005],
        [0.347, 0.177, 0.454, 1.098],
        [0.46, 0.174, 0.412, 1.09],
        [0.638, 0.166, 0.365, 1.041],
        [0.931, 0.148, 0.314, 0.901],
        [1.384, 0.131, 0.263, 0.672],
        [1.864, 0.111, 0.224, 0.49],
        [2.051, 0.095, 0.273, 0.43],
      ],
      C,
      hd ? 16 : 8,
    );
    shell(
      [
        [0.21, 0.117, 0.914, 1.074],
        [0.25, 0.134, 0.909, 1.114],
        [0.34, 0.146, 0.871, 1.116],
        [0.59, 0.099, 0.818, 1.047],
      ],
      carbon,
      hd ? 16 : 8,
    );
    oval(0, 0.993, 0.211, 0.108, 0.073, 0.018, ebony, hd ? 12 : 6, 5);
    skin(
      [
        [
          [-0.012, 1.09, 0.493],
          [0.012, 1.09, 0.493],
          [0.012, 0.788, 0.493],
          [-0.012, 0.788, 0.493],
        ],
        [
          [-0.012, 1.014, 0.91],
          [0.012, 1.014, 0.91],
          [0.012, 0.639, 0.91],
          [-0.012, 0.639, 0.91],
        ],
        [
          [-0.01, 0.908, 1.47],
          [0.01, 0.908, 1.47],
          [0.01, 0.505, 1.47],
          [-0.01, 0.505, 1.47],
        ],
        [
          [-0.006, 0.488, 1.804],
          [0.006, 0.488, 1.804],
          [0.006, 0.394, 1.804],
          [-0.006, 0.394, 1.804],
        ],
      ],
      accent,
    );
    box(0, 1.126, 0.42, 0.248, 0.041, 0.087, carbon);
    box(0, 1.154, 0.42, 0.103, 0.015, 0.071, 0xfee642);
    if (hd) {
      for (const [k, c] of [
        [-1, green],
        [0, white],
        [1, rosso],
      ]) {
        let stations = [
          [-2.642, 0.176],
          [-2.6, 0.21],
          [-2.34, 0.32],
          [-1.95, 0.452],
          [-1.81, 0.482],
        ];
        skin(
          stations.map(([z, y]) => [
            [k * 0.032 - 0.016, y, z],
            [k * 0.032 + 0.016, y, z],
          ]),
          c,
          false,
        );
      }
      decal(0.224, 0.244, 0, 0.526, -1.58, -P / 2 - 0.2, badge(number), true);
    }
    // Driver seat, visor, roll protection, mirrors.
    oval(0, 0.631, -0.086, 0.283, 0.097, 0.491, ebony);
    oval(0, 0.735, -0.045, 0.159, 0.116, 0.173, carbon, 12, 6);
    oval(0, 0.839, -0.095, 0.148, 0.157, 0.16, white);
    oval(0, 0.848, -0.166, 0.15, 0.082, 0.132, 0x0c1929);
    if (hd) {
      oval(0, 0.853, -0.174, 0.143, 0.044, 0.131, 0x284666, 16, 7);
      oval(0, 0.907, -0.084, 0.146, 0.07, 0.143, C, 16, 7);
      oval(0, 0.943, -0.091, 0.119, 0.054, 0.124, carbon, 16, 7);
      rod([-0.135, 0.935, -0.067], [0.135, 0.935, -0.067], 0.015, white);
      rod([0, 0.66, -0.583], [0, 0.934, -0.409], 0.031, carbon, 10, 0.023);
      let old;
      for (let i = 0; i <= 24; i++) {
        const a = (i / 24) * P,
          pt = [Math.cos(a) * 0.292, 0.918 + 0.072 * Math.sin(a), 0.188 - 0.61 * Math.sin(a)];
        if (old) rod(old, pt, 0.025, carbon, 8);
        old = pt;
      }
    }
    // Tyres are built from true cross sections, including rounded shoulders.
    const rolls = [],
      steering = [];
    function wheel(x, z, rear, side) {
      const axle = new T.Group(),
        spin = new T.Group();
      body.add(axle);
      axle.position.set(x, 0.36, z);
      axle.add(spin);
      rolls.push(spin);
      if (!rear) steering.push(axle);
      const h = rear ? 0.203 : 0.166,
        K = lite ? 12 : 30;
      function lathe(profile, col, mat = bodyMat, group = spin, n = K) {
        // Rotation around local X. Each profile is ordered left to right.
        skin(
          profile.map(([u, r]) =>
            Array.from({ length: n }, (_, j) => {
              let a = (j * TAU) / n;
              return [u, Math.cos(a) * r, Math.sin(a) * r];
            }),
          ),
          col,
          true,
          group,
          mat,
        );
      }
      const profile = hd
        ? [
            [-h - 0.001, 0.226],
            [-h - 0.009, 0.261],
            [-h - 0.009, 0.308],
            [-h + 0.001, 0.338],
            [-h + 0.016, 0.353],
            [-h + 0.037, 0.359],
            [-h + 0.065, 0.36],
            [h - 0.065, 0.36],
            [h - 0.037, 0.359],
            [h - 0.016, 0.353],
            [h - 0.001, 0.338],
            [h + 0.009, 0.308],
            [h + 0.009, 0.261],
            [h + 0.001, 0.226],
          ]
        : [
            [-h, 0.217],
            [-h, 0.322],
            [-h + 0.031, 0.36],
            [h - 0.031, 0.36],
            [h, 0.322],
            [h, 0.217],
          ];
      lathe(profile, 0x202126, rubberMat);
      lathe(
        [
          [-h, 0.00005],
          [-h, 0.231],
          [h, 0.231],
          [h, 0.00005],
        ],
        0x11151c,
      );
      const f = side * (h + 0.011);
      function ring(r, t, c, d = 0) {
        let a = f + side * d;
        lathe(
          [
            [a, r - t],
            [a, r + t],
          ],
          c,
          bodyMat,
          spin,
          hd ? 28 : 12,
        );
      }
      ring(0.296, 0.011, 0xffcb25);
      if (hd) {
        ring(0.309, 0.002, 0xf5b818);
        ring(0.252, 0.002, 0x575355);
        ring(0.226, 0.006, 0x53545b);
        ring(0.211, 0.003, 0x939296);
        ring(0.178, 0.005, 0x25272a);
        ring(0.058, 0.006, 0x646a77);
        for (let i = 0; i < 9; i++) {
          let a = (i * TAU) / 9;
          rod(
            [side * (h + 0.007), Math.cos(a) * 0.044, Math.sin(a) * 0.044],
            [side * (h + 0.001), Math.cos(a + 0.13) * 0.198, Math.sin(a + 0.13) * 0.198],
            0.012,
            0x333943,
            5,
            0.008,
            spin,
          );
        }
        rod([side * h, 0, 0], [side * (h + 0.024), 0, 0], 0.052, 0x46464b, 12, 0.037, spin);
        lathe(
          [
            [side * (h + 0.024), 0.032],
            [side * (h + 0.025), 0.0001],
          ],
          side < 0 ? 0x233d67 : 0xae3625,
          bodyMat,
          spin,
          9,
        );
        // Faint semigloss shoulder stripes and tyre manufacturing seam.
        for (let lip of [-1, 1])
          lathe(
            [
              [lip * (h - 0.035), 0.3598],
              [lip * (h - 0.027), 0.358],
            ],
            0x2c2d31,
            rubberMat,
            spin,
            26,
          );
        lathe(
          [
            [-0.003, 0.3603],
            [0.003, 0.3603],
          ],
          0x27282b,
          rubberMat,
          spin,
          26,
        );
        for (let i = 0; i < 4; i++) {
          const a = (i * P) / 2 + 0.1;
          const rows = [0.27, 0.287].map((r) =>
            Array.from({ length: 6 }, (_, j) => [
              f,
              Math.cos(a + 0.051 * j) * r,
              Math.sin(a + 0.051 * j) * r,
            ]),
          );
          skin(rows, 0xe4b02c, false, spin);
        }
      }
    }
    for (const s of [-1, 1]) {
      wheel(s * 0.825, -1.658, false, s);
      wheel(s * 0.793, 1.682, true, s);
      // Overcut pods taper into the beam wing.
      shell(
        [
          [-0.776, 0.205, 0.382, 0.467, s * 0.514],
          [-0.698, 0.275, 0.304, 0.548, s * 0.507],
          [-0.53, 0.295, 0.221, 0.576, s * 0.516],
          [-0.127, 0.31, 0.16, 0.572, s * 0.521],
          [0.267, 0.32, 0.151, 0.541, s * 0.479],
          [0.665, 0.294, 0.133, 0.449, s * 0.424],
          [1.007, 0.215, 0.131, 0.361, s * 0.351],
          [1.297, 0.14, 0.121, 0.256, s * 0.284],
          [1.66, 0.102, 0.127, 0.247, s * 0.212],
        ],
        C,
        hd ? 14 : 8,
      );
      oval(s * 0.525, 0.444, -0.722, 0.24, 0.085, 0.065, ebony, hd ? 12 : 6, 5);
      rod([s * 0.294, 0.578, -0.448], [s * 0.611, 0.727, -0.564], 0.017, carbon);
      box(s * 0.65, 0.748, -0.56, 0.224, 0.075, 0.086, C, 0, -s * 0.1);
      if (hd) {
        box(s * 0.662, 0.75, -0.514, 0.173, 0.051, 0.003, silver, 0, -s * 0.1);
        rod([s * 0.286, 0.883, 0.201], [s * 0.246, 0.662, 0.272], 0.035, carbon);
        rod([s * 0.282, 0.919, 0.204], [s * 0.239, 0.693, -0.064], 0.021, carbon);
        box(s * 0.843, 0.118, -0.079, 0.023, 0.077, 1.51, carbon, 0, -s * 0.026);
        box(s * 0.844, 0.162, -0.081, 0.018, 0.012, 1.49, C, 0, -s * 0.026);
        for (let i = 0; i < 9; i++)
          box(
            s * (0.55 - i * 0.016),
            0.563 - i * 0.009,
            0.091 + i * 0.071,
            0.152,
            0.013,
            0.028,
            carbon,
            0.101,
            s * 0.6,
            -0.084 * s,
          );
        skin(
          [
            [-0.67, 0.76, 0.477],
            [-0.51, 0.813, 0.462],
            [-0.127, 0.834, 0.426],
            [0.267, 0.8, 0.39],
            [0.665, 0.723, 0.328],
            [1.007, 0.568, 0.272],
            [1.298, 0.422, 0.206],
          ].map(([z, x, y]) => [
            [s * x, y, z],
            [s * (x - 0.01), y + 0.027, z],
          ]),
          white,
          false,
        );
      }
      // Pull rods and A arms.
      for (const rear of [false, true]) {
        const z = rear ? 1.682 : -1.658,
          dx = rear ? 0.596 : 0.676;
        for (const y of [0.22, 0.439]) {
          const x = rear ? 0.127 : 0.161,
            off = y < 0.3 ? -0.034 : 0.003;
          rod([s * x, y + (rear ? 0.003 : 0.08), z - 0.39], [s * dx, y + off, z], 0.021, carbon);
          rod([s * x, y + (rear ? 0.017 : 0.09), z + 0.326], [s * dx, y + off, z + 0.031], 0.021, carbon);
        }
        rod([s * 0.16, 0.531, z + 0.22], [s * dx, 0.218, z], 0.018, 0x303133);
        if (hd) rod([s * 0.153, 0.344, z - 0.127], [s * dx, 0.368, z - 0.14], 0.016, 0x3b3d42);
        if (rear) rod([0.04 * s, 0.356, 1.682], [s * 0.61, 0.358, 1.682], 0.034, ebony);
      }
      // Stacked wing elements, end plates, and tyre deflectors.
      for (let k = 0; k < (hd ? 4 : 2); k++) {
        const y = 0.068 + k * 0.056,
          z = -2.676 + k * 0.113;
        const rows = [
          [0.05, 0, 0],
          [0.213, 0.004, 0.012],
          [0.415, 0.016, 0.03],
          [0.66, 0.047, 0.061],
          [0.81, 0.041, 0.084],
          [0.98, 0.004, 0.097],
        ].map(([u, dy, dz]) => {
          const x = s * u,
            b = y + dy * (1 + k * 0.32),
            d = z + dz;
          return [
            [x, b, d],
            [x, b + 0.015, d - 0.012],
            [x, b + 0.061, d + 0.125],
            [x, b + 0.047, d + 0.129],
          ];
        });
        skin(rows, k === (hd ? 3 : 1) ? accent : carbon, true, body, bodyMat, s < 0);
      }
      box(s * 0.98, 0.176, -2.36, 0.027, 0.207, 0.506, carbon, -0.14, 0, 0.017 * s);
      box(s * 0.989, 0.29, -2.362, 0.03, 0.021, 0.5, C, -0.14);
      if (hd) {
        box(s * 0.506, 0.058, -2.583, 0.959, 0.019, 0.053, C, 0, -0.086 * s);
        box(s * 0.449, 0.16, -2.402, 0.014, 0.206, 0.366, carbon, -0.334, -s * 0.19);
        box(s * 0.672, 0.372, -1.68, 0.016, 0.125, 0.51, carbon, -0.008);
      }
      box(s * 0.094, 0.663, 2.053, 0.034, 0.657, 0.121, carbon, 0.41);
      // Curved edges supporting the top plane.
      const end = [
        [0.435, 0.644, 2.061],
        [0.532, 0.681, 2.056],
        [0.591, 0.751, 2.041],
        [0.609, 0.857, 2.028],
        [0.609, 1.048, 2.006],
      ];
      skin(
        end.map(([x, y, z]) => [
          [s * (x - 0.014), y, z],
          [s * (x + 0.014), y, z],
          [s * (x + 0.014), y, z + 0.416],
          [s * (x - 0.014), y, z + 0.416],
        ]),
        accent,
        true,
        body,
        bodyMat,
        s < 0,
      );
      box(s * 0.604, 0.946, 2.434, 0.022, 0.198, 0.02, white, 0, 0, 0, body, light);
      if (hd) {
        box(s * 0.61, 1.051, 2.216, 0.028, 0.018, 0.418, C, 0.007);
        box(s * 0.591, 0.773, 2.351, 0.042, 0.044, 0.155, carbon, -0.23);
      }
    }
    // Upper plane, curved mainplane and beam assembly.
    skin(
      [
        [-0.589, 0.812],
        [-0.542, 0.731],
        [-0.445, 0.709],
        [0, 0.706],
        [0.445, 0.709],
        [0.542, 0.731],
        [0.589, 0.812],
      ].map(([x, y]) => [
        [x, y, 1.982],
        [x, y + 0.04, 1.968],
        [x, y + 0.135, 2.232],
        [x, y + 0.122, 2.309],
      ]),
      carbon,
      true,
    );
    box(0, 0.937, 2.315, 1.17, 0.239, 0.04, carbon, -0.655);
    box(0, 1.04, 2.253, 1.175, 0.027, 0.047, C, -0.26);
    if (hd) decal(1.151, 0.225, 0, 0.952, 2.335, -0.655, wingArt(name, paint, second));
    else
      decal(
        1.151,
        0.225,
        0,
        0.952,
        2.335,
        -0.655,
        texture("driver" + number, 512, 100, (ctx, w, h) => {
          ctx.fillStyle = "#101217";
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = paint;
          ctx.fillRect(0, 0, 126, h);
          ctx.fillStyle = second;
          ctx.fillRect(w - 126, 0, 126, h);
          ctx.fillStyle = "white";
          ctx.textAlign = "center";
          ctx.font = "italic 900 98px Arial";
          ctx.fillText(String(number), 250, 86);
        }),
      );
    box(0, 0.454, 2.235, 1.034, 0.046, 0.386, carbon, -0.277);
    box(0, 0.33, 2.226, 1.08, 0.034, 0.278, carbon, -0.164);
    box(0, 0.243, 2.117, 0.23, 0.227, 0.294, ebony);
    box(0, 0.344, 2.285, 0.143, 0.213, 0.072, ebony);
    if (hd) {
      rod([0, 0.521, 1.902], [0, 0.556, 2.221], 0.084, 0x47474a, 16, 0.077);
      rod([0, 0.556, 2.22], [0, 0.557, 2.225], 0.068, ebony, 16, 0.069);
      const mouth = new T.CircleGeometry(0.069, 18);
      put(mouth.translate(0, 0.557, 2.226), ebony);
      for (let x = -2; x <= 2; x++)
        for (let y = 0; y < 6; y++)
          box(0.023 * x, 0.282 + y * 0.026, 2.323, 0.017, 0.02, 0.007, white, 0, 0, 0, body, light);
      for (let x = -4; x <= 4; x++)
        box(x * 0.129, 0.149, 2.121, 0.019, 0.18, 0.376, carbon, -0.194, -x * 0.018);
    } else box(0, 0.346, 2.324, 0.11, 0.151, 0.012, white, 0, 0, 0, body, light);
    finish();
    body.userData.drive = (steer, wheelRadians, braking) => {
      for (const m of steering) m.rotation.y = steer;
      for (const m of rolls) m.rotation.x = -wheelRadians;
      if (braking) light.color.setRGB(3.2, 0.075, 0.026);
      else light.color.setRGB(0.37, 0.001, 0.0006);
    };
    return body;
  }
  window.makeCar = (d = AP.grid[0]) => make(d.team.color, false, d.number, d.team.accent, d.team.name);
  window.makeRival = (d) => make(d.team.color, true, d.number, d.team.accent, d.team.name);
})();
