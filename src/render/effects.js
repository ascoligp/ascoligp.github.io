// Tyre marks, smoke, spray and the halos of the street lamps. For the eye only: nothing in the
// simulation reads them. Each kind is one draw call from a fixed pool, whatever the field does.
(function (AP) {
  "use strict";
  const T = THREE, { clamp, mod, smooth } = AP;
  const marks = 2400, puffs = 224;
  const near = 130, step = 0.45;
  const hash = (n) => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };
  // A soft, uneven puff, made here so that no image has to be loaded.
  function cloud() {
    const n = 64, data = new Uint8Array(n * n * 4);
    const noise = (x, y) => {
      const i = Math.floor(x), j = Math.floor(y), u = smooth(x - i), v = smooth(y - j), at = (a, b) => hash(a * 7.13 + b * 31.7 + 3);
      return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
    };
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const r = Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) / (n / 2);
      const body = 0.45 + 0.35 * noise(x / 13, y / 13) + 0.3 * noise(x / 6, y / 6);
      data.set([255, 255, 255, 255 * clamp(smooth((1 - r) * 1.25) * body, 0, 1)], (y * n + x) * 4);
    }
    const map = new T.DataTexture(data, n, n);
    map.magFilter = T.LinearFilter;
    map.minFilter = T.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.needsUpdate = true;
    return map;
  }
  // Quads that face the camera, one instance for each entry of the pool.
  function billboards(count, layout, material) {
    const geometry = new T.InstancedBufferGeometry();
    geometry.setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [name, size] of Object.entries(layout))
      geometry.setAttribute(name, new T.InstancedBufferAttribute(new Float32Array(count * size), size).setUsage(T.DynamicDrawUsage));
    geometry.instanceCount = count;
    const mesh = new T.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.visible = false;
    return mesh;
  }

  // `light` is the colour that the weather gives to the city, `sun` the shadow maps of sector.js.
  function makeEffects(scene, tr, light, sun = null) {
    const position = new T.BufferAttribute(new Float32Array(marks * 12), 3).setUsage(T.DynamicDrawUsage);
    const shade = new T.BufferAttribute(new Uint8Array(marks * 16), 4, true).setUsage(T.DynamicDrawUsage);
    const index = new Uint16Array(marks * 6);
    for (let i = 0; i < marks; i++) index.set([0, 1, 3, 0, 3, 2].map((k) => i * 4 + k), i * 6);
    const strips = new T.BufferGeometry();
    strips.setAttribute("position", position);
    strips.setAttribute("color", shade);
    strips.setIndex(new T.BufferAttribute(index, 1));
    strips.setDrawRange(0, 0);
    const rubber = new T.Mesh(strips, new T.MeshBasicMaterial({ color: 0x15161a, vertexColors: true, transparent: true,
      depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    rubber.name = "Tyre marks";
    rubber.frustumCulled = false;

    // The shader moves every puff from where and when it was born, so only new ones are uploaded.
    const now = { value: 0 }, map = { value: cloud() };
    const air = billboards(puffs, { born: 4, drift: 4, shape: 4 }, new T.ShaderMaterial({
      transparent: true, depthWrite: false, fog: true,
      uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.fog), grading: { value: AP.look.grading }, now, map,
        light: { value: light }, ...sun },
      vertexShader: `
        attribute vec4 born, drift, shape;
        uniform float now;
        varying vec2 spot;
        varying float cover, wet, sunny, height;
        #include <fog_pars_vertex>
        ${sun ? "uniform highp sampler2DShadow lapDepth; uniform mat4 lapSun; uniform float shadeAmount;" : ""}
        void main() {
          float age = now-born.w, part = age/drift.w;
          cover = 0.; wet = shape.w; sunny = 1.; height = 0.; spot = position.xy*.5+.5;
          gl_Position = vec4(2.,2.,2.,1.);
          #ifdef USE_FOG
            vFogDepth = 0.;
          #endif
          if (part < 0. || part >= 1.) return;
          vec3 place = born.xyz+drift.xyz*(1.-exp(-2.4*age))/2.4;
          place.y += mix(.55*age,-1.1*age*age,wet);
          ${sun ? `vec3 lit = (lapSun*vec4(place,1.)).xyz*.5+.5;
          sunny = 1.-shadeAmount*(1.-texture(lapDepth,vec3(lit.xy,lit.z-.0004)));` : ""}
          float turn = born.w*37.+shape.x*50., c = cos(turn), s = sin(turn);
          vec4 eye = modelViewMatrix*vec4(place,1.);
          // Thin out in front of the lens: a puff there would cover the whole picture.
          cover = shape.z*(1.-part)*sqrt(1.-part)*smoothstep(0.,.1,part)*smoothstep(1.5,6.,-eye.z);
          vec2 corner = mat2(c,s,-s,c)*position.xy*mix(shape.x,shape.y,sqrt(part));
          eye.xy += corner;
          height = place.y+dot(corner,vec2(viewMatrix[1][0],viewMatrix[1][1]))-born.y;
          #ifdef USE_FOG
            vFogDepth = -eye.z;
          #endif
          gl_Position = projectionMatrix*eye;
        }`,
      fragmentShader: `
        uniform sampler2D map; uniform vec3 light;
        varying vec2 spot;
        varying float cover, wet, sunny, height;
        #include <fog_pars_fragment>
        void main() {
          gl_FragColor = vec4(light*mix(vec3(.62),vec3(.66,.70,.74),wet)*sunny,cover*texture2D(map,spot).a*smoothstep(-.15,.7,height));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    }));
    air.name = "Smoke and spray";
    rubber.renderOrder = 1;
    air.renderOrder = 3;
    scene.add(rubber, air);
    const { born, drift, shape } = air.geometry.attributes;

    let owner = null, clock = 0, mark = 0, laid = 0, puff = 0, alive = -1;
    let trails = new WeakMap();
    const ground = {}, random = Math.random, spread = (n) => (random() * 2 - 1) * n;
    function clear(run) {
      owner = run;
      clock = run ? run.t : 0;
      mark = laid = puff = 0;
      alive = -1;
      trails = new WeakMap();
      strips.setDrawRange(0, 0);
      born.array.fill(-1e4);
      born.needsUpdate = true;
      air.visible = false;
    }
    function emit(x, y, z, vx, vy, vz, life, from, to, opacity, wet) {
      const o = puff * 4;
      born.array.set([x, y, z, clock], o);
      drift.array.set([vx, vy, vz, life], o);
      shape.array.set([from, to, opacity, wet], o);
      born.needsUpdate = drift.needsUpdate = shape.needsUpdate = true;
      puff = (puff + 1) % puffs;
      alive = Math.max(alive, clock + life);
    }
    function stripe(a, b, strength) {
      const put = (p, side, j) => position.setXYZ(mark * 4 + j, p.x + side * p.nx, p.y, p.z + side * p.nz);
      put(a, -1, 0), put(a, 1, 1), put(b, -1, 2), put(b, 1, 3);
      for (let j = 0; j < 4; j++) shade.setXYZW(mark * 4 + j, 1, 1, 1, 0.5 * (j < 2 ? a.strength : strength));
      position.addUpdateRange(mark * 12, 12);
      shade.addUpdateRange(mark * 16, 16);
      position.needsUpdate = shade.needsUpdate = true;
      mark = (mark + 1) % marks;
      laid = Math.min(marks, laid + 1);
      strips.setDrawRange(0, laid * 6);
    }
    // How hard each axle scrubs, 0 to 1. With the driver aids on, a wheel is only ever at the limit.
    // The rivals have no wheels of their own, so their braking and launch stand in.
    function scrub(car, wheel, wheels) {
      if (!wheels) {
        if (wheel.front) return car.brakes && car.ax < -11 && car.v > 9 ? 0.3 : 0;
        return car.ax > 6 && car.v > 0.3 && car.v < 13 ? 0.5 : 0;
      }
      if (!wheel.touching) return 0;
      const side = smooth((Math.abs(wheel.front ? car.slipF : car.slipR) - 0.1) / 0.16);
      const aid = wheel.front ? (car.abs && car.v > 8 ? 0.32 : 0) : car.tc && car.v < 16 ? 0.45 : 0;
      return Math.max(wheel.lock, wheel.spin, car.v > 4 ? side : 0, aid);
    }
    const corners = [-1, 1].flatMap((side) => [true, false].map((front) => {
      const [x, track] = AP.axles[front ? 0 : 1];
      return { front, x, y: side * track };
    }));
    // `run` is the session on screen. Its clock drives everything, so a pause stops the smoke too.
    function update(run) {
      if (run !== owner) clear(run);
      if (!run) return;
      const dt = Math.min(Math.max(0, run.t - clock), 0.15);
      clock = now.value = run.t;
      air.visible = alive > clock;
      if (!dt) return;
      const eye = run.sample, water = run.water || 0;
      const close = [];
      for (const car of run.cars) {
        const path = car.pit >= 0 ? tr.pit : tr, q = path.at(path === tr ? car.s : car.pit);
        const away = Math.hypot(q.x - eye.x, q.z - eye.z);
        if (away < near && !run.gone(car)) close.push({ car, path, q, away });
        else trails.delete(car);
      }
      const share = Math.min(38, (0.95 * puffs) / close.length);
      for (const { car, path, q } of close) {
        const wheels = car === run.player ? run.chassis?.wheels : null, heading = Math.atan2(q.dz, q.dx) + (car.yaw || 0);
        const fx = Math.cos(heading), fz = Math.sin(heading), rx = q.rx ?? -q.dz, rz = q.rz ?? q.dx;
        const speed = car.v - (car.reverse || 0), x = q.x + rx * car.lat, z = q.z + rz * car.lat;
        let trail = trails.get(car);
        if (!trail || trail.path !== path || Math.hypot(trail.x - x, trail.z - z) > 25) trails.set(car, trail = { path, ends: [], due: random() });
        const back = [trail.x === undefined ? 0 : trail.x - x, trail.x === undefined ? 0 : trail.z - z];
        trail.x = x;
        trail.z = z;
        for (let i = 0; i < 4; i++) {
          const wheel = wheels?.[i] || corners[i], hard = scrub(car, wheel, wheels), strength = hard * (1 - 0.85 * smooth(water * 2.5));
          const wx = x + fx * wheel.x - fz * wheel.y, wz = z + fz * wheel.x + fx * wheel.y, last = trail.ends[i];
          if (strength < 0.08) {
            trail.ends[i] = null;
            continue;
          }
          const length = last ? Math.hypot(wx - last.x, wz - last.z) : 0;
          if (!last || length >= step) {
            const y = path.ground(q.i, wx, wz, ground).height + 0.012, half = wheel.front ? 0.14 : 0.18;
            const end = { x: wx, y, z: wz, strength, nx: -fz * half, nz: fx * half };
            if (last) {
              // Square to the way the tyre really slides, which is not where the car points.
              end.nx = (-(wz - last.z) / length) * half;
              end.nz = ((wx - last.x) / length) * half;
              stripe(last, end, strength);
            }
            trail.ends[i] = end;
          }
          if (strength > 0.22 && random() < dt * 34 * strength) {
            const f = random();
            emit(wx + back[0] * f, (last?.y ?? q.y) + 0.12, wz + back[1] * f, fx * speed * 0.22 + spread(0.7), 0.5 + random(),
              fz * speed * 0.22 + spread(0.7), 0.7 + 0.8 * random(), 0.3, 1.1 + 1.3 * strength, 0.1 + 0.42 * strength, 0);
          }
        }
        // Water lifted by the rear tyres and the diffuser.
        const lift = smooth((water - 0.08) / 0.4) * smooth((speed - 9) / 38);
        trail.due += lift * share * dt;
        for (; trail.due >= 1; trail.due--) {
          const f = random(), side = spread(0.85);
          emit(x - 1.9 * fx - fz * side + back[0] * f, q.y + 0.25, z - 1.9 * fz + fx * side + back[1] * f,
            fx * speed * 0.45 + spread(1), 1.6 + 2.2 * random(), fz * speed * 0.45 + spread(1),
            0.55 + 0.45 * random(), 0.35, 1.5 + 1.1 * lift, 0.34 * lift, 1);
        }
      }
      air.visible = alive > clock;
    }
    // One halo for each street lamp and lantern, seen only in the evening.
    function halos(places) {
      if (!places.length) return { set visible(v) {} };
      const mesh = billboards(places.length, { place: 3 }, new T.ShaderMaterial({
        transparent: true, depthWrite: false, blending: T.AdditiveBlending,
        uniforms: { grading: { value: AP.look.grading } },
        vertexShader: `attribute vec3 place; varying vec2 spot; varying float power;
          void main() {
            vec4 eye = modelViewMatrix*vec4(place,1.);
            // Stand in front of the lamp's own glass and fade before the city's chunks do.
            power = smoothstep(420.,160.,-eye.z)*smoothstep(1.,7.,-eye.z);
            eye.xyz *= 1.-min(.6/max(length(eye.xyz),1.),.5);
            eye.xy += position.xy*1.5;
            spot = position.xy;
            gl_Position = projectionMatrix*eye;
          }`,
        fragmentShader: `varying vec2 spot; varying float power;
          void main() {
            float glow = max(1.-length(spot),0.);
            gl_FragColor = vec4(vec3(1.,.6,.26)*power*(.34*glow*glow+.5*pow(glow,7.)),1.);
          }`,
      }));
      mesh.geometry.attributes.place.array.set(places.flat());
      mesh.name = "Lamp halos";
      mesh.renderOrder = 2;
      scene.add(mesh);
      return mesh;
    }
    clear(null);
    return { update, halos, rubber, air, get marks() { return laid; }, alive: () => alive > clock };
  }
  AP.effects = makeEffects;
})(AP);
