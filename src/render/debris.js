// Pieces of a broken car on the road. For the eye only: they touch the road and the barriers, never a car, and
// nothing in the simulation reads them. Large pieces are rigid boxes or wheels, carbon shards are points that spin.
(function (AP) {
  "use strict";
  const T = THREE, { clamp, mod } = AP;
  // Shared budget for the entire field, including pile-ups.
  const pieces = 8, shards = 24, tick = 1 / 60, chipTick = 1 / 30;
  const stay = 30, chipStay = 2.5, fade = 0.6;
  function makeDebris(scene, tr) {
    const width = (path, q, side) => q.w + (path === tr.pit ? 0 : AP.runoff(mod(q.s, path.L), side));
    const splinter = new T.BufferGeometry();
    splinter.setAttribute("position", new T.Float32BufferAttribute(
      [-0.5, 0, -0.32, 0.5, 0.06, -0.12, 0.1, 0, 0.5, -0.3, -0.05, 0.22], 3));
    splinter.setIndex([0, 1, 2, 0, 2, 3]);
    splinter.computeVertexNormals();
    const cloud = new T.InstancedMesh(splinter, new T.MeshBasicMaterial({ side: T.DoubleSide }), shards);
    cloud.name = "Carbon shards";
    cloud.frustumCulled = false;
    cloud.visible = false;
    cloud.instanceMatrix.setUsage(T.DynamicDrawUsage);
    cloud.count = 0;
    cloud.setColorAt(0, new T.Color()); // makes the colour attribute
    scene.add(cloud);
    let big = [], small = [], clock = null, owner = null, rest = 0, chipRest = 0;
    const hit = {}, r = new T.Vector3(), a = new T.Vector3(), u = new T.Vector3(), f = new T.Vector3(),
      up = new T.Vector3(0, 1, 0), dq = new T.Quaternion(), m = new T.Matrix4(), tint = new T.Color(), size = new T.Vector3();
    const axis = new T.Vector3(), down = new T.Vector3();
    const spread = (n) => (Math.random() * 2 - 1) * n;
    // Keep the station of a body along its path, so that the road below it is never the one of a bridge.
    function locate(o) {
      let q = o.path.at(o.s);
      o.s += (o.pos.x - q.x) * q.dx + (o.pos.z - q.z) * q.dz;
      return o.path.at(o.s);
    }
    // The barriers send a piece back onto the road.
    function fence(o, reach) {
      const q = locate(o), lat = (o.pos.z - q.z) * q.dx - (o.pos.x - q.x) * q.dz, side = Math.sign(lat);
      const out = Math.abs(lat) - Math.max(0.5, width(o.path, q, side) - reach);
      if (out > 0) {
        const nx = -q.dz * side, nz = q.dx * side, v = o.vel.x * nx + o.vel.z * nz;
        o.pos.x -= out * nx;
        o.pos.z -= out * nz;
        if (v > 0) o.vel.x -= 1.45 * v * nx, o.vel.z -= 1.45 * v * nz;
      }
      return q;
    }
    const floor = (o, q, x, z) => o.path.ground(q.i, x, z, hit).height;
    // Impulse at a point r of a rigid body that is in the road: a corner of a box, or the bottom of a rim. Mass 1 and the same inertia about every axis.
    function touch(o, q) {
      const deep = floor(o, q, o.pos.x + r.x, o.pos.z + r.z) - o.pos.y - r.y;
      if (deep <= 0) return 0;
      u.copy(o.spin).cross(r).add(o.vel);
      if (u.y < 0) {
        const lever = (r.x * r.x + r.z * r.z) / o.inertia;
        const push = (-u.y * (u.y < -1 ? 1 + o.bounce : 1)) / (1 + lever);
        const slip = Math.hypot(u.x, u.z), drag = slip > 1e-6 ?
          Math.min(o.friction * push, slip / (1 + r.lengthSq() / o.inertia)) / slip : 0;
        f.set(-drag * u.x, push, -drag * u.z);
        o.vel.add(f);
        o.spin.addScaledVector(a.copy(r).cross(f), 1 / o.inertia);
      }
      return deep;
    }
    function move(o) {
      if (o.asleep) return;
      o.vel.y -= 9.81 * tick;
      // Air drag, for panels of a few kilos and for a wheel.
      o.vel.multiplyScalar(1 - (o.wheel ? 0.001 : 0.006) * o.vel.length() * tick);
      o.pos.addScaledVector(o.vel, tick);
      const w = o.spin.length();
      if (w > 1e-6) o.quat.premultiply(dq.setFromAxisAngle(a.copy(o.spin).divideScalar(w), w * tick)).normalize();
      const q = fence(o, o.reach);
      let deep = 0, flat = 0;
      if (o.wheel) {
        axis.set(1, 0, 0).applyQuaternion(o.quat);
        flat = Math.abs(axis.y) ** 4;
        down.set(0, -1, 0).addScaledVector(axis, axis.y);
        if (down.lengthSq() < 1e-6) down.set(1, 0, 0);
        down.normalize().multiplyScalar(o.half[1]);
        for (const s of [-1, 1]) r.copy(down).addScaledVector(axis, s * o.half[0]), deep = Math.max(deep, touch(o, q));
      } else for (let i = 0; i < 8; i++) {
        r.set(i & 1 ? o.half[0] : -o.half[0], i & 2 ? o.half[1] : -o.half[1], i & 4 ? o.half[2] : -o.half[2]).applyQuaternion(o.quat);
        deep = Math.max(deep, touch(o, q));
      }
      o.pos.y += 0.6 * deep;
      if (deep) {
        o.vel.multiplyScalar(0.997);
        // Rolling resistance of a wheel with a torn tyre and bits of suspension, and the scrub of one that lies on its face.
        const turn = o.spin.length();
        o.spin.multiplyScalar(o.wheel ? Math.max(0, 1 - ((18 + 25 * flat) * tick) / Math.max(turn, 1e-6)) : 0.986);
      }
      o.still = deep && o.vel.lengthSq() < 0.05 && o.spin.lengthSq() < 0.15 ? o.still + tick : 0;
      if (o.still > 0.4) o.asleep = true;
    }
    function fly(o) {
      if (o.asleep) return;
      o.vel.y -= 9.81 * chipTick;
      o.vel.multiplyScalar(1 - 0.01 * o.vel.length() * chipTick); // splinters lose more speed to the air
      o.pos.addScaledVector(o.vel, chipTick);
      o.angle += o.rate * chipTick;
      const q = fence(o, 0.05), y = floor(o, q, o.pos.x, o.pos.z) + 0.012;
      if (o.pos.y > y) return;
      o.pos.y = y;
      // A bounce takes a share of the speed, sliding takes it at a steady rate.
      const bounce = o.vel.y < -0.6, flat = Math.hypot(o.vel.x, o.vel.z), keep = bounce ? 0.88 : Math.max(0, 1 - 4.5 * chipTick / Math.max(flat, 1e-6));
      o.vel.set(o.vel.x * keep, bounce ? -0.38 * o.vel.y : 0, o.vel.z * keep);
      o.rate *= bounce ? 0.8 : 0.89;
      if (o.vel.lengthSq() < 0.02) o.asleep = true, o.axis.lerp(up, 0.9).normalize();
    }
    function remove(o) {
      scene.remove(o.group);
      o.group.traverse((x) => x.geometry?.dispose());
    }
    const common = (car, pos, path) => ({ path, s: path === tr.pit ? car.pit : car.s, pos, born: clock, still: 0, asleep: false });
    // Speed of the car over the ground, in world axes.
    function speed(car, q) {
      // The rivals of a single-player race do not slide or reverse.
      const h = Math.atan2(q.dz, q.dx) + car.yaw, v = car.v - (car.reverse || 0), slip = car.vy || 0;
      return new T.Vector3(v * Math.cos(h) - slip * Math.sin(h), 0, v * Math.sin(h) + slip * Math.cos(h));
    }
    // `piece` comes from userData.crack of car.js: a group about its own centre, in the frame of the car mesh.
    // `hit` is `broke` of the session. The car lost speed in the impact and the piece did not, and the carbon gives
    // back part of the energy that it took to break: both grow with the closing speed.
    function drop(piece, car, mesh, hit) {
      const path = car.pit >= 0 ? tr.pit : tr, q = path.at(path === tr.pit ? car.pit : car.s), base = speed(car, q);
      mesh.updateMatrix();
      const centre = piece.centre.clone(), out = centre.clone().applyQuaternion(mesh.quaternion).setY(0).normalize();
      const pos = centre.clone().applyMatrix4(mesh.matrix), punch = clamp(hit?.speed ?? 8, 6, 40);
      const away = new T.Vector3(...(hit?.normal ?? [0, 0, 1])).applyQuaternion(mesh.quaternion).setY(0).normalize();
      const track = base.clone().addScaledVector(away, -base.dot(away)), square = track.length() < 6;
      // A square hit has no direction along the obstacle: the parts squeeze out to their own side.
      if (square) track.set(-away.z, 0, away.x).multiplyScalar(Math.sign(out.z * away.x - out.x * away.z) || 1);
      track.normalize();
      // Off the obstacle, on along the road, outwards and up. `wild` spreads the light parts more than the heavy ones.
      const thrown = (scale, wild) => base.clone().multiplyScalar(scale)
        .addScaledVector(away, punch * (0.12 + 0.4 * Math.random()))
        .addScaledVector(track, punch * (square ? 0.25 + 0.4 * Math.random() : 0.1 + 0.35 * Math.random()))
        .addScaledVector(out, 1 + 0.1 * punch * Math.random())
        .add(new T.Vector3(spread(1), 0, spread(1)).multiplyScalar(punch * wild));
      if (piece.group) {
        const [x, y, z] = piece.half, o = { ...common(car, pos, path), ...piece, quat: mesh.quaternion.clone(),
          reach: Math.min(0.6, Math.hypot(x, z)), inertia: Math.max(0.012, (x * x + y * y + z * z) * 0.5),
          bounce: piece.wheel ? 0.45 : 0.22, friction: piece.wheel ? 0.7 : 0.42 };
        o.vel = thrown(1, piece.wheel ? 0.08 : 0.16).setY(1 + punch * (0.1 + 0.16 * Math.random()));
        o.spin = new T.Vector3(spread(1), spread(0.8), spread(1)).multiplyScalar(4 + 0.9 * punch);
        if (piece.wheel) o.spin.multiplyScalar(0.2).add(up.clone().cross(base).divideScalar(y));
        scene.add(o.group);
        big.push(o);
        if (big.length > pieces) remove(big.shift());
      }
      for (let i = 0, n = Math.min(shards - small.length, piece.shards); i < n; i++) {
        const o = { ...common(car, pos.clone(), path), angle: spread(3), rate: spread(26) };
        o.pos.x += spread(0.3), o.pos.z += spread(0.3), o.pos.y += spread(0.12);
        o.vel = thrown(0.55 + 0.5 * Math.random(), 0.32).setY(0.8 + punch * (0.05 + 0.3 * Math.random()));
        o.axis = new T.Vector3(spread(1), spread(1), spread(1)).normalize();
        const long = 0.04 + 0.16 * Math.random() ** 2;
        o.size = [long * 1.6, long, long];
        o.color = Math.random() < 0.3 ? car.team.color : Math.random() < 0.5 ? 0x15181f : 0x2a2e37;
        small.push(o);
      }
    }
    // `run` is the session on screen. Its clock moves the pieces, so a pause stops them.
    function update(run) {
      if (run !== owner) {
        big.forEach(remove);
        big = [];
        small = [];
        owner = run;
        clock = run ? run.t : null;
        rest = chipRest = 0;
        cloud.visible = false;
        cloud.count = 0;
      }
      if (!run) return;
      const elapsed = Math.min(Math.max(0, run.t - clock), 0.1);
      clock = run.t;
      if (!big.length && !small.length) return;
      const eye = run.sample;
      const far = o => eye && (o.pos.x-eye.x)**2 + (o.pos.z-eye.z)**2 > 130**2;
      if (big.length) {
        rest += elapsed;
        for (; rest >= tick; rest -= tick) for (const o of big) move(o);
        for (let i = big.length-1; i >= 0; i--) {
          const o = big[i], life = stay + fade - clock + o.born;
          if (life <= 0 || far(o)) {
            remove(o);
            big.splice(i, 1);
            continue;
          }
          o.group.position.copy(o.pos);
          o.group.quaternion.copy(o.quat);
          o.group.scale.setScalar(Math.min(1, life / fade));
        }
      }
      if (!small.length) return;
      chipRest += elapsed;
      if (chipRest < chipTick && cloud.count === small.length) return;
      for (; chipRest >= chipTick; chipRest -= chipTick) for (const o of small) fly(o);
      // One instanced draw. Colours change only on a spawn or removal.
      const oldCount = cloud.count;
      let count = 0, changed = oldCount !== small.length;
      for (const o of small) {
        const life = chipStay + fade - clock + o.born;
        if (life <= 0 || far(o)) {
          changed = true;
          continue;
        }
        m.compose(o.pos, dq.setFromAxisAngle(o.axis, o.angle), size.fromArray(o.size).multiplyScalar(Math.min(1, life / fade)));
        cloud.setMatrixAt(count, m);
        if (changed) cloud.setColorAt(count, tint.set(o.color));
        small[count++] = o;
      }
      small.length = cloud.count = count;
      cloud.visible = count > 0;
      if (count) cloud.instanceMatrix.needsUpdate = true;
      if (changed && count) cloud.instanceColor.needsUpdate = true;
    }
    return { drop, update, get pieces() { return big; }, get shards() { return small; } };
  }
  AP.debris = makeDebris;
})(AP);
