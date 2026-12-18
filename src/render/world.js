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
  async function createWorld(canvas, tr, building, dem, img, loading) {
    const renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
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
    city(B, land, building, tr);
    await loading(72, "Mura e giardini", "Walls and gardens");
    landscape(B, land, building, tr);
    await loading(85, "Asfalto e corsia box", "Asphalt and pit lane");
    const lamps = roads(B, tr, scene);
    B.flush(scene);
    let user = makeCar(),
      bots = AP.grid.slice(0, -1).map((d) => makeRival(d.team.color, d.number));
    scene.add(user, ...bots);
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
      lastW = 0,
      lastH = 0,
      curWeather = -1;
    let fog = new T.FogExp2(0xe4e9e9, 0.00109);
    scene.fog = fog;
    function size() {
      const w = innerWidth,
        h = innerHeight;
      camera.aspect = w / h;
      const scale = Math.min(pixels, Math.sqrt(2350000 / (w * h))) * coef;
      if (w !== lastW || h !== lastH || renderer.getPixelRatio() !== scale) {
        renderer.setPixelRatio(scale);
        renderer.setSize(w, h, false);
        lastW = w;
        lastH = h;
      }
    }
    function condition(w) {
      if (w === curWeather) return;
      curWeather = w;
      const warm = w === 1,
        wet = w === 2;
      const tone = wet ? 0xacbbc8 : warm ? 0xffba8b : 0xfaf8f6;
      fog.color.set(wet ? 0x9caab5 : warm ? 0xf6c29d : 0xd9e4ec);
      const u = sky.material.uniforms;
      u.top.value.set(wet ? 0x536e87 : warm ? 0x514b85 : 0x227bd3);
      u.horizon.value.set(wet ? 0xc3cbd1 : warm ? 0xffb475 : 0xe1ecf8);
      u.opacitySun.value = wet ? 0 : warm ? 1.7 : 0.67;
      for (let k in m) {
        m[k].color.set(tone);
        if (k === "tarmac") m[k].color.multiplyScalar(wet ? 0.57 : 0.95);
      }
      sun.color.set(warm ? 0xffa45d : wet ? 0xabb9c5 : 0xffe9cf);
      sun.intensity = wet ? 1.2 : warm ? 2.45 : 2.1;
      fill.intensity = wet ? 1.34 : warm ? 1.35 : 1.75;
      fill.color.set(warm ? 0xffc7b1 : wet ? 0xcbd9f9 : 0xfffffe);
    }
    const offset = (p, d, h, f) => new V(...at(p, d, h, f));
    function align(car, p, r, lean = 0, steer = 0) {
      car.position.set(...at(p, r.lat, 0.075));
      car.rotation.set(Math.atan(p.grade), Math.atan2(-p.dx, -p.dz) - lean, -steer * 0.018, "YXZ");
      car.userData.drive(-steer * 0.3, r.travel / 0.36, r.brakes || false);
    }
    const chunks = scene.children.filter((m) => m.userData.chunk);
    function render(view, cfg) {
      size();
      condition(cfg.weather);
      const touring = view.type === "tour",
        s = view.run,
        d = cfg.camera || 0;
      marker.visible = touring;
      traces[0].visible = touring && view.overview;
      traces[1].visible = touring && !view.overview;
      user.visible = !touring;
      bots.forEach((b, i) => (b.visible = !touring && !!s?.rivals[i] && !s.rivals[i].finish));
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
        camera.lookAt(pivot);
        camera.fov = all ? 46 : 57;
        camera.far = Math.max(7800, r + 5200);
        camera.near = 0.85;
        marker.position.set(...at(p, 0, all ? 6 : 0.74));
        marker.scale.setScalar(all ? 2.4 : clamp(r / 800, 0.1, 0.7));
        fog.density = all ? 0.000147 : 0.00049;
      } else {
        let p = s.sample,
          r = s.player;
        align(user, p, r, r.yaw, r.steer);
        bots.forEach((b, i) => {
          let bot = s.rivals[i];
          if (bot) align(b, tr.at(bot.s), bot, bot.yaw, bot.steer);
        });
        let f = d === 1 ? -0.7 : d === 2 ? 11.8 : 7.85,
          up = d === 1 ? 1.36 : d === 2 ? 5.22 : 2.83;
        let back = r.pit < 0 ? tr.at(r.s - f) : tr.pit.at(r.pit - f);
        let forward = r.pit < 0 ? tr.at(r.s + 10) : tr.pit.at(r.pit + 10);
        camera.position.copy(offset(back, r.lat * (d === 1 ? 1 : 0.87), up, 0));
        if (r.pit >= 0 && r.pit < f) camera.position.copy(offset(p, r.lat, up, -f));
        let target = offset(p, r.lat * 0.93 + (d === 1 ? 1 : 0.68) * r.yaw * 9, 1.03, 9);
        target.y += 9 * p.grade;
        target.lerp(offset(forward, r.lat * 0.6, 1.02, 0), d === 1 ? 0.26 : 0.48);
        if (d === 1) {
          camera.position.copy(offset(p, r.lat, 1.34, 0.37));
          target.y += 0.21;
        }
        if (s.hit) {
          camera.position.y += Math.sin(s.t * 129) * s.hit * 0.095;
          camera.position.x += Math.cos(s.t * 113) * s.hit * 0.055;
        }
        camera.lookAt(target);
        camera.rotateZ(-0.017 * r.steer);
        camera.fov =
          (d === 1 ? 73 : d === 2 ? 59 : 57) + r.v * 0.115 + clamp((1.28 - camera.aspect) * 24, 0, 27);
        camera.near = 0.1;
        camera.far = 6400;
        fog.density = cfg.weather === 2 ? 0.0034 : cfg.weather === 1 ? 0.0019 : 0.00145;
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
      sky.position.copy(camera.position);
      for (let mesh of chunks) {
        let b = mesh.geometry.boundingSphere;
        mesh.visible = touring || camera.position.distanceTo(b.center) < b.radius + 540;
      }
      renderer.render(scene, camera);
    }
    return {
      render,
      scale(v) {
        coef = clamp(v, 0.48, 1);
      },
      renderer,
    };
  }
  global.makeWorld = createWorld;
})(globalThis);
