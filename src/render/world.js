(function (global) {
  "use strict";
  const T = THREE,
    { clamp, lerp, mod } = AP,
    V = T.Vector3,
    pi = Math.PI;
  const { at, materials, batches } = AP.geometry,
    { landBuilder, neighbourhood, city, landscape } = AP.city,
    { roads } = AP;
  function makeTrace(path, color, loop, overview) {
    const raise = overview ? 2 : 0.11;
    const pts = path.nodes.map((p) => new V(p.x, p.y + raise, p.z));
    const line = new T.Mesh(
      new T.TubeGeometry(
        new T.CatmullRomCurve3(pts, loop, "centripetal"),
        Math.ceil(path.L / 4),
        overview ? 3.6 : 0.38,
        5,
        loop,
      ),
      new T.MeshBasicMaterial({
        color,
        depthTest: !overview,
        depthWrite: false,
        transparent: true,
        opacity: overview ? 0.94 : 0.72,
        fog: false,
      }),
    );
    line.renderOrder = 10;
    return line;
  }
  // Android may refuse a high-power GPU or a multisampled framebuffer yet
  // still support the full city. Keep WebGL 2 (including shadows) if possible.
  AP.openGraphics = async function (canvas) {
    function request(api, options) {
      try {
        const gl = canvas.getContext(api, options);
        return gl && !gl.isContextLost() ? gl : null;
      } catch {
        // Some browsers throw instead of returning null for an unsupported mode.
        return null;
      }
    }
    const smooth = { antialias: true }, basic = { antialias: false };
    const gl = request("webgl2", { ...smooth, powerPreference: "high-performance" }) ||
      request("webgl2", smooth) || request("webgl2", basic) ||
      request("webgl", smooth) || request("webgl", basic);
    if (gl) return gl;
    // Allow a restarting GPU process to recover before reporting a failure.
    await new Promise(resolve => setTimeout(resolve, 250));
    return request("webgl2", basic) || request("webgl", basic);
  };

  async function createWorld(canvas, tr, building, dem, img, loading, model = null, context = null) {
    const renderer = new T.WebGLRenderer({
      canvas,
      context,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    renderer.toneMapping = T.CustomToneMapping;
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(61, 1, 0.13, 6500);
    const sun = new T.DirectionalLight(0xffeed9, 2.12);
    sun.position.set(160, 280, -80);
    scene.add(sun);
    const fill = new T.HemisphereLight(0xfffaff, 0x867969, 1.9);
    scene.add(fill);
    let sky = new T.Mesh(
      new T.SphereGeometry(5400, 32, 20),
      new T.ShaderMaterial({
        uniforms: {
          top: { value: new T.Color(0x2987de) },
          horizon: { value: new T.Color(0xfff4da) },
          glow: { value: new T.Color(0xffe6ae) },
          opacitySun: { value: 1 },
          grading: { value: AP.look.grading },
        },
        side: T.BackSide,
        depthWrite: false,
        vertexShader:
          "varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}",
        fragmentShader: `varying vec3 v;uniform vec3 top,horizon,glow;uniform float opacitySun;
  float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
  void main(){vec3 d=normalize(v);float h=max(d.y,0.);vec3 c=mix(horizon,top,pow(smoothstep(-.02,.64,h),.56));
  vec2 p=d.xz/(h+.055)*1.2;float n=noise(p)*.49+noise(p*2.3)*.26+noise(p*4.7)*.15+noise(p*11.)*.10;
  c=mix(c,vec3(.99,.97,.94),smoothstep(.54,.77,n)*smoothstep(.02,.23,h)*.77);
  float s=clamp(dot(d,normalize(vec3(.84,.34,-.31))),0.,1.);c+=glow*opacitySun*(.64*pow(s,14.)+1.5*pow(s,440.)+3.*pow(s,2000.));
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  }`,
      }),
    );
    sky.renderOrder = -10;
    scene.add(sky);

    await loading(40, "Terreno e rilievi", "Terrain and elevation");
    let land = landBuilder(dem, building, img, scene, tr);
    await loading(56, "Travertino, torri e quartieri", "Travertine, towers and neighbourhoods");
    const m = materials(),
      B = batches(m);
    neighbourhood(B, land, building);
    const flat = new Map();
    if (model) AP.model.build(model, m, scene, land, building, flat);
    city(B, land, building, tr, model, flat);
    await loading(72, "Mura e giardini", "Walls and gardens");
    const canopyHeight = landscape(B, land, building, tr, model ? model.trees : []);
    await loading(85, "Asfalto e corsia box", "Asphalt and pit lane");
    const lamps = roads(B, tr, scene);
    B.flush(scene);
    const shadow = AP.sector.sunlight(renderer, scene, sky, tr);
    const ambient = shadow && await AP.ambient(renderer, scene, sky, tr, land.high, shadow.city,
      () => loading(92, "Luce del cielo", "Light from the sky"));
    const wear = shadow && AP.look.asphalt(m.tarmac, tr);
    const effects = AP.effects(scene, tr, m.plain.color, shadow?.maps);
    const halos = effects.halos(m.plain.userData.lanterns);
    const debris=AP.debris(scene,tr), aerial=AP.aerial(scene,tr);
    const shaded = car => shadow ? shadow.cover(car) : car;
    const users = new Map(), bots = AP.grid.map(d => shaded(makeRival(d)));
    const ghost = makeRival({ number: "", team: { color: "#82f6ff", accent: "#fff", name: "Ghost" } });
    const glass = new T.MeshBasicMaterial({ color: 0x7deeff, transparent: true, opacity: 0.26,
      depthWrite: false, side: T.FrontSide });
    ghost.traverse((part) => { if (part.isMesh) part.material = glass; });
    scene.add(ghost, ...bots);
    const marker = new T.Mesh(
      new T.SphereGeometry(7, 18, 14),
      new T.MeshBasicMaterial({
        color: 0xffffff,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        fog: false,
      }),
    );
    marker.renderOrder = 15;
    scene.add(marker);
    // Keep the overview legible at city scale without covering the gate or
    // drawing the route through rooftops when inspecting individual streets.
    const traces = [true, false].map((overview) => {
      const group = new T.Group();
      group.add(makeTrace(tr, 0xff3021, true, overview), makeTrace(tr.pit, 0x15dfed, false, overview));
      scene.add(group);
      return group;
    });
    let pixels = Math.min(global.devicePixelRatio || 1.25, 1.55),
      coef = 1,
      tuning = {},
      lastW = 0,
      lastH = 0,
      curWeather = -1;
    let fog = new T.FogExp2(0xe4e9e9, 0.00109);
    scene.fog = fog;
    const service=AP.pitCrew(scene,renderer,camera);
    // Canvas pixels per CSS pixel. The benchmark can halve it or ask for the display's own.
    function density() {
      const area = innerWidth * innerHeight;
      if (tuning.native) return Math.min(global.devicePixelRatio || 1, Math.sqrt(12e6 / area));
      return Math.min(pixels, Math.sqrt(2350000 / area)) * coef * (tuning.half ? 0.5 : 1);
    }
    function size() {
      const w = innerWidth,
        h = innerHeight;
      camera.aspect = w / h;
      const scale = density();
      if (w !== lastW || h !== lastH || renderer.getPixelRatio() !== scale) {
        renderer.setPixelRatio(scale);
        renderer.setSize(w, h, false);
        lastW = w;
        lastH = h;
      }
    }
    const overcast = new T.Color();
    function condition(w, run) {
      const warm = w === 1, clouds = run?.clouds ?? +(w === 2), water = run?.water ?? clouds;
      if (shadow) shadow.strength.value = tuning.shadows === false ? 0 : (warm ? 0.53 : 0.46) * (1 - 0.82 * clouds);
      const key = warm ? -2 : Math.round(clouds * 200) * 201 + Math.round(water * 200);
      if (key === curWeather) return;
      curWeather = key;
      AP.look.grade(warm, clouds);
      m.plain.userData.dusk.value = +warm;
      halos.visible = warm;
      const mix = (color, dry, rain, sunset) =>
        color.set(warm ? sunset : dry).lerp(overcast.set(rain), clouds);
      mix(fog.color, 0xd9e4ec, 0x9caab5, 0xf6c29d);
      const u = sky.material.uniforms;
      mix(u.top.value, 0x227bd3, 0x536e87, 0x514b85);
      mix(u.horizon.value, 0xe1ecf8, 0xc3cbd1, 0xffb475);
      u.opacitySun.value = warm ? 1.7 : 0.67 * (1 - clouds);
      for (let k in m) {
        mix(m[k].color, 0xfaf8f6, 0xacbbc8, 0xffba8b);
        if (k === "tarmac") m[k].color.multiplyScalar(0.95 - 0.38 * water);
      }
      mix(sun.color, 0xffe9cf, 0xabb9c5, 0xffa45d);
      sun.intensity = warm ? 2.45 : 2.1 - 0.9 * clouds;
      fill.intensity = warm ? 1.35 : 1.75 - 0.41 * clouds;
      mix(fill.color, 0xfffffe, 0xcbd9f9, 0xffc7b1);
    }
    const lens = { run: null, t: 0, fov: 58 };
    const offset = (p, d, h, f) => new V(...at(p, d, h, f));
    const footprint=AP.chassis.footprint();
    function align(car, p, r, lean = 0, steer = 0, rig = null, scatter = true) {
      const path=r.pit>=0 ? tr.pit : tr;
      const road=AP.chassis.sample(path,p,r,footprint);
      const lift=r.pitTime>0 ? AP.servicePose(r,0)?.lift || 0 : 0;
      car.position.set(...at(p, r.lat, road.y-p.y+(r.heave||0)+0.115*lift));
      car.rotation.set(road.pitch+(r.pitch||0), Math.atan2(-p.dx, -p.dz) - lean, road.roll+(r.roll||0), "YXZ");
      car.userData.setNumber?.(r.number);
      car.userData.deform(r.body);
      const sag=car.userData.crack?.(r.broken, scatter ? piece => debris.drop(piece,r,car,r.broke) : null);
      if (sag) {
        car.position.y+=sag.y;
        car.rotation.x+=sag.pitch;
        car.rotation.z+=sag.roll;
      }
      car.userData.drive(-(r.delta ?? steer * 0.3), r.travel / 0.36, r.brakes || false, r.flap, r);
      car.userData.seatWheels(path,p.i,rig,0.115*lift);
    }
    const chunks = scene.children.filter((m) => m.userData.chunk);
    // Baked buildings and streets already use world coordinates. Keep their matrices fixed.
    scene.matrixAutoUpdate = false;
    for (const mesh of chunks) {
      mesh.updateMatrix();
      mesh.matrixAutoUpdate = false;
    }
    function render(view, cfg) {
      size();
      condition(cfg.weather, view.run);
      const touring = view.type === "tour",
        s = view.run,
        d = cfg.camera || 0;
      debris.update(touring || s.red?.staged ? null : s);
      effects.update(touring || s.red?.staged ? null : s);
      if (tuning.effects === false) effects.air.visible = effects.rubber.visible = false;
      else effects.rubber.visible = true;
      marker.visible = touring;
      traces[0].visible = touring && view.overview;
      traces[1].visible = touring && !view.overview;
      for (const car of users.values()) car.visible = false;
      for (const bot of bots) bot.visible = false;
      ghost.visible = false;
      if (touring) {
        let p = tr.at(view.pos),
          all = view.overview,
          r = all ? Math.max(974, 1840 / camera.aspect) : view.radius;
        let pivot = all ? new V(-418, 145, -138) : offset(p, 0, 0, 0),
          a = view.azimuth,
          el = all ? 1.12 : view.elev;
        camera.position
          .copy(pivot)
          .add(new V(Math.sin(a) * Math.cos(el) * r, Math.sin(el) * r, Math.cos(a) * Math.cos(el) * r));
        // The orbit can pass under the uphill side of a switchback.
        // Leave the entire near plane above the terrain and water.
        if (!all) {
          const eye = camera.position;
          const clearance = Math.max(2, camera.aspect);
          eye.y = Math.max(eye.y, land.waterLevel+clearance);
          // Lift the orbit above foreground crowns. Keep the driver's
          // cameras at their usual heights.
          for (let i=0;i<6;i++) {
            const t=1-i*0.08;
            const y=canopyHeight(lerp(pivot.x,eye.x,t),lerp(pivot.z,eye.z,t));
            const weight=1-AP.smooth(i/6);
            const target=pivot.y+(y+clearance-pivot.y)/t;
            eye.y=Math.max(eye.y,lerp(eye.y,target,weight));
          }
          // Keep the focus visible when there is a second slope between
          // the eye and the chosen point on the lower road.
          for (let distance=4;distance<r;distance+=3) {
            const t=distance/r;
            const y=land.high(lerp(pivot.x,eye.x,t),lerp(pivot.z,eye.z,t));
            eye.y=Math.max(eye.y,pivot.y+(y+0.38-pivot.y)/t);
          }
          for (const x of [-clearance,0,clearance]) for (const z of [-clearance,0,clearance])
            eye.y = Math.max(eye.y, land.high(eye.x+x,eye.z+z)+clearance);
        }
        camera.lookAt(pivot);
        camera.fov = all ? 46 : 57;
        camera.far = Math.max(7800, r + 5200);
        camera.near = 0.85;
        marker.position.set(...at(p, 0, all ? 6 : 0.74));
        marker.scale.setScalar(all ? 2.4 : clamp(r / 800, 0.1, 0.7));
        aerial(view, view.pos, marker.position, camera, Infinity);
        fog.density = all ? 0.000147 : 0.00049;
      } else {
        let p = s.sample,
          r = s.player;
        if (!users.has(r.id)) {
          users.set(r.id, shaded(makeCar(r)));
          scene.add(users.get(r.id));
        }
        const user = users.get(r.id);
        user.visible = true;
        align(user, p, r, r.yaw, r.steer, s.chassis);
        for (const bot of s.rivals) {
          if (bot.finish || bot.out) continue;
          const b = bots[bot.id], sample = s.sampleFor(bot);
          // Cull before sampling four tyres, deforming the shell or copying loose parts.
          const x = sample.x + (sample.rx ?? -sample.dz) * bot.lat - user.position.x;
          const z = sample.z + (sample.rz ?? sample.dx) * bot.lat - user.position.z;
          const distance2 = x*x + z*z + (sample.y - user.position.y)**2;
          if (distance2 >= 280**2) continue;
          const recent = bot.broke?.t == null || s.t - bot.broke.t < 0.35;
          align(b, sample, bot, bot.yaw, bot.steer, null, distance2 < 75**2 && recent);
          b.visible = bot.pit>=0 || r.pit>=0 || s.solid(bot) && s.solid(r) || distance2 > 16;
        }
        const replay = s.ghost;
        if (replay) {
          align(ghost, tr.at(replay.s), replay, replay.yaw);
          const distance = user.position.distanceTo(ghost.position);
          ghost.visible = distance < 240 && distance > 1;
          glass.opacity = 0.28 * clamp((distance - 1) / 4, 0, 1);
        }
        // Follow the chassis in world space. A little velocity lead lets
        // the driver see the rear step out without swinging through a spin.
        const cockpit = d === 1;
        const yaw = r.yaw + (cockpit ? 0 : clamp(0.35*r.slide,-0.2,0.2));
        const forward = Math.atan2(p.dz,p.dx) + yaw;
        const grade = p.grade*Math.cos(yaw);
        const point = (distance, height) => {
          const eye = offset(p,r.lat,height + grade*distance,0);
          eye.x += distance*Math.cos(forward);
          eye.z += distance*Math.sin(forward);
          return eye;
        };
        const cameraSide=-Math.sign(Math.sin(yaw));
        const room=(r.pit>=0?p.w:tr.wallDistance(p.s,cameraSide))-cameraSide*r.lat;
        if (d === 0) {
          // Rotate a rigid offset with the road grade about the chassis.
          // Clip foreground masonry during a spin instead of moving the eye.
          const scale = 1 / Math.hypot(1, grade);
          const back = (7.85 + 2.755*grade)*scale;
          camera.position.copy(user.position);
          camera.position.x -= back*Math.cos(forward);
          camera.position.z -= back*Math.sin(forward);
          camera.position.y += (2.755 - 7.85*grade)*scale;
          const lateral = Math.sin(yaw);
          camera.near = clamp(back - (room-0.4)/Math.max(0.01,Math.abs(lateral)),0.1,4.8);
          // Widen with speed, and ease back after a crash instead of jumping.
          const target = 58 + r.v * 0.115, dt = s.t - lens.t;
          if (lens.run !== s || dt < 0 || dt > 1) lens.fov = target;
          else lens.fov = lerp(lens.fov, target, 1 - Math.exp(-6 * dt));
          lens.run = s;
          lens.t = s.t;
          camera.fov = lens.fov;
        } else {
          const back = clamp((room-0.4)/Math.max(0.01,Math.abs(Math.sin(yaw))),3.5,11.8);
          camera.position.copy(cockpit ? point(0.37,1.34+r.heave) : point(-back,5.22+0.4*r.heave));
          if (s.hit) {
            camera.position.y += Math.sin(s.t * 129) * s.hit * 0.095;
            camera.position.x += Math.cos(s.t * 113) * s.hit * 0.055;
          }
          camera.near = 0.1;
          camera.fov = (cockpit ? 73 : 59) + r.v * 0.115;
        }
        camera.fov += clamp((1.28 - camera.aspect) * 24, 0, 27);
        camera.lookAt(point(9, cockpit ? 1.24+r.heave+7*r.pitch :
          1.03+2*r.pitch-(innerHeight<=570 ? 0.85 : 0)));
        camera.rotateZ(0.52*r.roll-0.02*r.delta);
        camera.far = 6400;
        aerial(s, r.s, user.position, camera, 700);
        fog.density = cfg.weather === 1 ? 0.0019 : 0.00145 + 0.00195 * s.clouds;
        lamps.forEach((l, i) =>
          l.material.color.set(
            view.count > 0 && i < Math.ceil((3.3 - view.count) * 1.7)
              ? 0xff1406
              : view.count <= 0 && view.count > -1.2
                ? 0x25ff55
                : 0x300709,
          ),
        );
      }
      camera.updateProjectionMatrix();
      service(touring ? null : s);
      sky.position.copy(camera.position);
      for (let mesh of chunks) {
        let b = mesh.geometry.boundingSphere;
        mesh.visible = touring || camera.position.distanceToSquared(b.center) < (b.radius + 540)**2;
      }
      renderer.render(scene, camera);
    }
    return {
      render,
      scale(v) {
        coef = clamp(v, 0.48, 1);
      },
      // Options measured by ui/bench.js. No argument restores the game's own.
      tune(options = {}) {
        tuning = options;
        if (ambient) ambient.amount.value = options.ambient === false ? 0 : 1;
        if (wear) wear.value = options.asphalt === false ? 0 : 1;
        renderer.toneMapping = options.grade === false ? T.NoToneMapping : T.CustomToneMapping;
        return density();
      },
      // Follow a race without drawing it, so that the smoke and marks of a skipped stretch are there.
      follow: effects.update,
      renderer,
    };
  }
  global.makeWorld = createWorld;
})(globalThis);
