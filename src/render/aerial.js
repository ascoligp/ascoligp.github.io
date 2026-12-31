// The television helicopter and its three drones, modelled by tools/blender/aircraft.py. They hover over the next
// straight ahead of the player and turn their cameras on the car. For the eye only: nothing in the simulation reads them.
(function (AP) {
  "use strict";
  const T = THREE, { clamp, mod, smooth } = AP;
  // Where they wait, as distances along the lap: the straights with the longest clear view of the sky.
  const posts = [100, 640, 1120, 2260, 2880];
  // They leave a post when the car is this close, with the aircraft already above the top of the picture.
  const leave = 60;
  // Metres from the post along the road, across it and above it, and beside the helicopter on the way to the next one.
  // `turn` is the angle between the nose and the car.
  const crew = [
    { along: 0, across: 0, height: 30, beside: [0, 0, 0], speed: 55, thrust: 12, turn: 0.75, rate: 1.1 },
    { along: -52, across: 0.8, height: 16, beside: [13, -5, 5], speed: 58, thrust: 15, turn: 0, rate: 2.2 },
    { along: -24, across: -1.2, height: 20, beside: [-14, -4, 1], speed: 58, thrust: 15, turn: 0, rate: 2.2 },
    { along: 6, across: 1.5, height: 15, beside: [4, -7, 15], speed: 58, thrust: 15, turn: 0, rate: 2.2 },
  ];
  // Height above sea level that clears every roof and tower on the way to each post.
  const cruise = [204, 184, 174, 193, 199];
  // The model of a heavy camera drone is 1.8 m across. The largest ones reach 2.3 m.
  const droneScale = 1.3;

  async function load(url) {
    const response = await fetch(url);
    if (!response.ok) throw Error(url);
    return parse(await AP.model.inflate(await response.arrayBuffer()));
  }
  function parse(buffer) {
    const view = new DataView(buffer);
    if (view.getUint32(0, true) !== 0x56544741 || view.getUint32(4, true) !== 1) throw Error("Unknown aircraft file");
    const length = view.getUint32(8, true);
    const { meshes } = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 12, length)));
    let offset = 12 + length;
    const take = (Type, n) => {
      const part = new Type(buffer, offset, n);
      offset += Math.ceil(part.byteLength / 4) * 4;
      return part;
    };
    for (const mesh of meshes) {
      const { vertices: n, middle, size } = mesh;
      mesh.position = Float32Array.from(take(Int16Array, n * 3), (v, i) => middle[i % 3] + (v / 32767) * size);
      const normal = take(Int8Array, n * 4);
      mesh.normal = new Int8Array(n * 3).map((_, i) => normal[Math.floor(i / 3) * 4 + (i % 3)]);
      mesh.uv = take(Uint16Array, n * 2);
      mesh.index = take(Uint16Array, mesh.triangles * 3);
      mesh.jpeg = take(Uint8Array, mesh.image);
    }
    return Object.fromEntries(meshes.map((mesh) => [mesh.name, mesh]));
  }

  function shape(mesh, scale = 1) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.BufferAttribute(mesh.position, 3));
    g.setAttribute("normal", new T.BufferAttribute(mesh.normal, 3, true));
    g.setAttribute("uv", new T.BufferAttribute(mesh.uv, 2, true));
    g.setIndex(new T.BufferAttribute(mesh.index, 1));
    return g.scale(scale, scale, scale);
  }
  function paint(mesh) {
    const material = new T.MeshPhongMaterial({ specular: 0x4a4d52, shininess: 70 });
    if (typeof Image === "undefined") return material;
    const image = new Image(), url = URL.createObjectURL(new Blob([mesh.jpeg], { type: "image/jpeg" }));
    image.onload = () => {
      const map = new T.Texture(image);
      map.colorSpace = T.SRGBColorSpace;
      map.anisotropy = 4;
      map.needsUpdate = true;
      material.map = map;
      material.needsUpdate = true;
      URL.revokeObjectURL(url);
    };
    image.onerror = () => URL.revokeObjectURL(url);
    image.src = url;
    return material;
  }

  // Blades in motion: a see-through disc, denser behind each blade. `haze` is the opacity between them.
  function discs(rotors, scale, haze, dense, centred) {
    const position = [], color = [], index = [], around = 48, rows = [0, 0.05, 0.12, 0.84, 0.88, 0.93, 0.97, 1];
    for (const [centre, radius, axis, blades] of rotors) {
      const first = position.length / 3;
      for (const r of rows) for (let i = 0; i < around; i++) {
        const a = (i / around) * 2 * Math.PI, u = Math.cos(a) * r * radius, v = Math.sin(a) * r * radius;
        const [x, y, z] = centred ? [0, 0, 0] : centre;
        const p = axis === "y" ? [x + u, y + 0.035 * r * radius, z + v] : [x, y + u, z + v];
        position.push(...p.map((k) => k * scale));
        const trail = (1 - mod((a * blades) / (2 * Math.PI), 1)) ** 5;
        const hub = r < 0.1 ? 0.85 : 0, tip = r === 1 ? 0.25 : 1;
        // red between two white bands towards the tip, as on the blades
        const [red, other] = r === 0.93 ? [0.5, 0.03] : r === 0.88 || r === 0.97 ? [0.55, 0.55] : [0.035, 0.037];
        color.push(red, other, other, Math.max(hub, (haze + dense * trail) * tip));
      }
      for (let k = 0; k < rows.length - 1; k++) for (let i = 0; i < around; i++) {
        const a = first + k * around + i, b = first + k * around + ((i + 1) % around);
        index.push(a, b, a + around, b, b + around, a + around);
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(color, 4));
    g.setIndex(index);
    return g;
  }

  // Flight of the four aircraft, without anything to draw. `s` is the distance of the car along the lap and
  // `eye` its place in the world.
  function flight(tr) {
    const goal = new T.Vector3(), way = new T.Vector3(), push = new T.Vector3();
    const flyers = crew.map((role, id) => ({ ...role, id, position: new T.Vector3(), velocity: new T.Vector3(),
      lean: new T.Vector3(), yaw: 0, pitch: 0, roll: 0, spin: 0 }));
    let settled = false, clock = 0;
    const post = (s) => {
      s = mod(s, tr.L);
      return Math.max(0, posts.findIndex((p) => p - s > leave));
    };
    function station(o, s, out) {
      const p = tr.at(mod(posts[post(s)] + o.along, tr.L));
      return out.set(p.x - p.dz * o.across, p.y + o.height, p.z + p.dx * o.across);
    }
    function step(dt, s, eye, jump = false) {
      clock += dt;
      jump = jump || !settled;
      settled = true;
      for (const o of flyers) {
        station(o, s, goal);
        const hover = goal.y;
        if (jump) o.position.copy(goal), o.velocity.set(0, 0, 0), o.lean.set(0, 0, 0);
        way.copy(goal).sub(o.position).setY(0);
        const far = way.length();
        // Up first, then across, and down only over the new post.
        const travel = smooth((far - 4) / (o.id ? 14 : 28)), high = cruise[post(s)] + o.beside[1];
        const height = hover + (high - hover) * travel;
        const clear = travel < 1 ? 1 : smooth((o.position.y - high + 14) / 10);
        // Beside the helicopter on the long legs.
        way.x += o.beside[0] * travel;
        way.z += o.beside[2] * travel;
        const reach = way.length();
        if (reach > 1e-4) way.multiplyScalar(Math.min(o.speed * clear, Math.sqrt(1.1 * o.thrust * reach), reach * 1.6) / reach);
        const climb = height - o.position.y;
        way.y = Math.sign(climb) * Math.min(Math.abs(climb) * 1.4, climb > 0 ? 17 : 13);
        push.copy(way).sub(o.velocity);
        const most = o.thrust * dt, need = push.length();
        if (need > most) push.multiplyScalar(most / need);
        o.velocity.add(push);
        o.position.addScaledVector(o.velocity, dt);
        // Lean into the acceleration and against the drag.
        push.multiplyScalar(dt > 0 ? 1 / dt : 0).addScaledVector(o.velocity, 0.055).setY(0);
        o.lean.lerp(push, 1 - Math.exp(-3.5 * dt));
        const pace = Math.hypot(o.velocity.x, o.velocity.z), t = clock + o.id * 7.3;
        let aim = Math.atan2(o.position.x - eye.x, o.position.z - eye.z) + o.turn;
        if (o.id === 0 && pace > 9) aim = Math.atan2(-o.velocity.x, -o.velocity.z);
        const off = Math.atan2(Math.sin(aim - o.yaw), Math.cos(aim - o.yaw));
        o.yaw += jump ? off : clamp(off * 1.8, -o.rate, o.rate) * dt;
        const sin = Math.sin(o.yaw), cos = Math.cos(o.yaw);
        o.pitch = clamp((o.lean.x * sin + o.lean.z * cos) / 9.81, -0.42, 0.42) + 0.014 * Math.sin(t * 0.9);
        o.roll = clamp((o.lean.z * sin - o.lean.x * cos) / 9.81, -0.42, 0.42) + 0.018 * Math.sin(t * 0.7 + 1);
        // The air is never still.
        o.sway = [0.35 * Math.sin(t * 0.53), 0.3 * Math.sin(t * 0.81), 0.35 * Math.cos(t * 0.47)];
      }
      return flyers;
    }
    return { step, station, post, flyers };
  }

  function build(scene, models) {
    const { helicopter, drone } = models, craft = new T.Group();
    craft.name = "TV helicopter";
    const blur = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide });
    craft.add(new T.Mesh(shape(helicopter), paint(helicopter)));
    const rotors = helicopter.rotors.map((rotor, i) => {
      const mesh = new T.Mesh(discs([rotor], 1, i ? 0.2 : 0.13, i ? 0.3 : 0.5, true), blur);
      mesh.position.set(...rotor[0]);
      mesh.renderOrder = 2;
      craft.add(mesh);
      return mesh;
    });
    // Beacons on the fin and under the belly.
    const beacon = new T.Mesh(new T.OctahedronGeometry(0.11, 1), new T.MeshBasicMaterial({ color: 0xff2a14 }));
    beacon.position.set(0, 3.02, 7.4);
    const strobe = new T.Mesh(beacon.geometry, new T.MeshBasicMaterial({ color: 0xffffff }));
    strobe.position.set(0, 0.5, 0.4);
    craft.add(beacon, strobe);
    const drones = [
      new T.InstancedMesh(shape(drone, droneScale), paint(drone), crew.length - 1),
      new T.InstancedMesh(discs(drone.rotors, droneScale, 0.26, 0.12, false), blur, crew.length - 1),
    ];
    drones.forEach((mesh, i) => {
      mesh.name = i ? "TV drone propellers" : "TV drones";
      mesh.frustumCulled = false; // three of them, never far apart from the post
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.renderOrder = 2 * i;
    });
    scene.add(craft, ...drones);
    return { craft, rotors, beacon, strobe, drones };
  }

  AP.aerial = function (scene, tr, models = null) {
    const air = flight(tr), pose = new T.Object3D();
    let parts = models && build(scene, models), last = null, subject = null, from = 0;
    if (!models) load("assets/tv-aircraft.bin").then((m) => (parts = build(scene, m)), () => {
      // The race goes on without television.
    });
    // `subject` is the session or the tour: a new one finds the aircraft already in place.
    return function update(owner, s, eye, camera, sight) {
      const now = performance.now(), dt = clamp((now - (last ?? now)) / 1000, 0, 0.1);
      const moved = Math.abs(mod(s - from + tr.L / 2, tr.L) - tr.L / 2) > 150;
      last = now;
      from = s;
      const flyers = air.step(dt, s, eye, owner !== subject || moved);
      subject = owner;
      if (!parts) return;
      const { craft, rotors, beacon, strobe, drones } = parts;
      flyers.forEach((o, i) => {
        const target = i ? pose : craft;
        target.position.set(o.position.x + o.sway[0], o.position.y + o.sway[1], o.position.z + o.sway[2]);
        target.rotation.set(-o.pitch, o.yaw, o.roll, "YXZ");
        if (!i) return;
        pose.updateMatrix();
        for (const mesh of drones) mesh.setMatrixAt(i - 1, pose.matrix), (mesh.instanceMatrix.needsUpdate = true);
      });
      craft.visible = camera.position.distanceToSquared(craft.position) < sight ** 2;
      for (const mesh of drones) mesh.visible = craft.visible;
      // Slower than the real thing: at the true speed the blades would seem to stand still or turn backwards.
      const t = now / 1000;
      rotors[0].rotation.y = -t * 17;
      rotors[1].rotation.x = t * 31;
      beacon.visible = mod(t, 1.1) < 0.16;
      strobe.visible = mod(t + 0.5, 1.1) < 0.07;
    };
  };
  Object.assign(AP.aerial, { load, parse, flight, posts, cruise, crew });
})(AP);
