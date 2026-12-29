// Pieces of a broken car on the road. For the eye only: they touch the road and the barriers, never a car, and
// nothing in the simulation reads them. Large pieces are rigid boxes or wheels, carbon shards are points that spin.
(function (AP) {
  "use strict";
  const T = THREE, { clamp, mod } = AP;
  const pieces = 24, shards = 260, // most on the road at a time: the oldest make room
    tick = 1 / 120, stay = 45, fade = 1.5; // seconds a piece stays, and shrinks before it goes
  function makeDebris(scene, tr) {
    const width = (path, q, side) => q.w + (path === tr.pit ? 0 : AP.runoff(mod(q.s, path.L), side));
    const splinter = new T.BufferGeometry();
    splinter.setAttribute("position", new T.Float32BufferAttribute(
      [-0.5, 0, -0.32, 0.5, 0.06, -0.12, 0.1, 0, 0.5, -0.3, -0.05, 0.22], 3));
    splinter.setIndex([0, 1, 2, 0, 2, 3]);
    splinter.computeVertexNormals();
    const cloud = new T.InstancedMesh(splinter, new T.MeshPhongMaterial({ side: T.DoubleSide, shininess: 40 }), shards);
    cloud.name = "Carbon shards";
    cloud.frustumCulled = false;
    cloud.castShadow = true;
    cloud.count = 0;
    cloud.setColorAt(0, new T.Color()); // makes the colour attribute
    scene.add(cloud);
    let big = [], small = [], clock = null, owner = null, rest = 0;
    const hit = {}, r = new T.Vector3(), a = new T.Vector3(), u = new T.Vector3(), f = new T.Vector3(),
      up = new T.Vector3(0, 1, 0), dq = new T.Quaternion(), m = new T.Matrix4(), tint = new T.Color(), size = new T.Vector3();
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
        if (v > 0) o.vel.x -= 1.35 * v * nx, o.vel.z -= 1.35 * v * nz;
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
      o.pos.addScaledVector(o.vel, tick);
      const w = o.spin.length();
      if (w > 1e-6) o.quat.premultiply(dq.setFromAxisAngle(a.copy(o.spin).divideScalar(w), w * tick)).normalize();
      const q = fence(o, o.reach);
      let deep = 0;
      if (o.wheel) {
        const axis = u.set(1, 0, 0).applyQuaternion(o.quat).clone();
        const down = new T.Vector3(0, -1, 0).addScaledVector(axis, axis.y);
        if (down.lengthSq() < 1e-6) down.set(1, 0, 0);
        down.normalize().multiplyScalar(o.half[1]);
        for (const s of [-1, 1]) r.copy(down).addScaledVector(axis, s * o.half[0]), deep = Math.max(deep, touch(o, q));
      } else for (let i = 0; i < 8; i++) {
        r.set(i & 1 ? o.half[0] : -o.half[0], i & 2 ? o.half[1] : -o.half[1], i & 4 ? o.half[2] : -o.half[2]).applyQuaternion(o.quat);
        deep = Math.max(deep, touch(o, q));
      }
      o.pos.y += 0.6 * deep;
      if (deep) o.spin.multiplyScalar(o.wheel ? 0.9985 : 0.985), o.vel.multiplyScalar(o.wheel ? 0.9985 : 0.998);
      o.still = deep && o.vel.lengthSq() < 0.05 && o.spin.lengthSq() < 0.15 ? o.still + tick : 0;
      if (o.still > 0.4) o.asleep = true;
    }
    function fly(o) {
      if (o.asleep) return;
      o.vel.y -= 9.81 * tick;
      o.vel.multiplyScalar(1 - 0.35 * tick); // light parts lose speed to the air
      o.pos.addScaledVector(o.vel, tick);
      o.angle += o.rate * tick;
      const q = fence(o, 0.05), y = floor(o, q, o.pos.x, o.pos.z) + 0.012;
      if (o.pos.y > y) return;
      o.pos.y = y;
      o.vel.set(o.vel.x * 0.86, Math.abs(o.vel.y) > 0.6 ? -0.3 * o.vel.y : 0, o.vel.z * 0.86);
      o.rate *= 0.7;
      if (o.vel.lengthSq() < 0.02) o.asleep = true, o.axis.lerp(up, 0.9).normalize();
    }
    function remove(o) {
      scene.remove(o.group);
      o.group.traverse((x) => x.geometry?.dispose());
    }
    const common = (car, pos, path) => ({ path, s: path === tr.pit ? car.pit : car.s, pos, born: clock, still: 0, asleep: false });
    // Speed of the car over the ground, in world axes.
    function speed(car, q) {
      const h = Math.atan2(q.dz, q.dx) + car.yaw, v = car.v - (car.reverse || 0);
      return new T.Vector3(v * Math.cos(h) - car.vy * Math.sin(h), 0, v * Math.sin(h) + car.vy * Math.cos(h));
    }
    // `piece` comes from userData.crack of car.js: a group about its own centre, in the frame of the car mesh.
    function drop(piece, car, mesh) {
      const path = car.pit >= 0 ? tr.pit : tr, q = path.at(path === tr.pit ? car.pit : car.s), base = speed(car, q);
      mesh.updateMatrixWorld();
      const centre = piece.centre.clone(), out = centre.clone().applyQuaternion(mesh.quaternion).setY(0).normalize();
      const pos = centre.clone().applyMatrix4(mesh.matrixWorld), pace = Math.min(1, base.length() / 25);
      if (piece.group) {
        const [x, y, z] = piece.half, o = { ...common(car, pos, path), ...piece, quat: mesh.quaternion.clone(),
          reach: Math.min(0.6, Math.hypot(x, z)), inertia: Math.max(0.012, (x * x + y * y + z * z) * 0.5),
          bounce: piece.wheel ? 0.45 : 0.22, friction: piece.wheel ? 0.7 : 0.42 };
        o.vel = base.clone().multiplyScalar(piece.wheel ? 1.05 : 0.72 + 0.3 * Math.random())
          .addScaledVector(out, 1.5 + 2 * Math.random()).setY((piece.wheel ? 2.5 : 1.2) + 2.2 * pace * Math.random());
        o.spin = new T.Vector3(spread(5), spread(4), spread(5)).multiplyScalar(0.3 + pace);
        if (piece.wheel) o.spin.multiplyScalar(0.3).add(up.clone().cross(base).divideScalar(y));
        scene.add(o.group);
        big.push(o);
        if (big.length > pieces) remove(big.shift());
      }
      for (let i = 0; i < piece.shards; i++) {
        const o = { ...common(car, pos.clone(), path), angle: spread(3), rate: spread(26) };
        o.pos.x += spread(0.3), o.pos.z += spread(0.3), o.pos.y += spread(0.12);
        o.vel = base.clone().multiplyScalar(0.35 + 0.75 * Math.random()).addScaledVector(out, 1 + 4 * Math.random());
        o.vel.x += spread(2.5), o.vel.z += spread(2.5), o.vel.y = 0.8 + 4.2 * Math.random();
        o.axis = new T.Vector3(spread(1), spread(1), spread(1)).normalize();
        const long = 0.04 + 0.16 * Math.random() ** 2;
        o.size = [long * 1.6, long, long];
        o.color = Math.random() < 0.3 ? car.team.color : Math.random() < 0.5 ? 0x15181f : 0x2a2e37;
        small.push(o);
      }
      if (small.length > shards) small.splice(0, small.length - shards);
    }
    // `run` is the session on screen. Its clock moves the pieces, so a pause stops them.
    function update(run) {
      if (run !== owner) {
        big.forEach(remove);
        big = [];
        small = [];
        owner = run;
        clock = run ? run.t : null;
        rest = 0;
      }
      if (run) {
        rest = Math.min(rest + Math.max(0, run.t - clock), 0.15);
        clock = run.t;
        for (; rest >= tick; rest -= tick) {
          for (const o of big) move(o);
          for (const o of small) fly(o);
        }
        big = big.filter((o) => clock - o.born < stay + fade || remove(o));
        small = small.filter((o) => clock - o.born < stay + fade);
      }
      const left = (o) => clamp((stay + fade - clock + o.born) / fade, 0.001, 1);
      for (const o of big) {
        o.group.position.copy(o.pos);
        o.group.quaternion.copy(o.quat);
        o.group.scale.setScalar(left(o));
      }
      cloud.count = small.length;
      cloud.visible = small.length > 0;
      small.forEach((o, i) => {
        m.compose(o.pos, dq.setFromAxisAngle(o.axis, o.angle), size.fromArray(o.size).multiplyScalar(left(o)));
        cloud.setMatrixAt(i, m);
        cloud.setColorAt(i, tint.set(o.color));
      });
      cloud.instanceMatrix.needsUpdate = cloud.instanceColor.needsUpdate = small.length > 0;
    }
    return { drop, update, get pieces() { return big; }, get shards() { return small; } };
  }
  AP.debris = makeDebris;
})(AP);
