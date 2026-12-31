(function (AP) {
  "use strict";
  // The benchmark behind ?bench. A display shows no more frames than it refreshes, so
  // the lap at the display's pace says how the game feels, and the drawing test, which
  // waits for the GPU after every frame, says what each graphics option costs.
  const cfg = { mode: 1, weather: 0, assist: 0, camera: 0, car: 0, number: 27, laps: 3, compound: 0,
    qualifying: false, wear: false, damage: 0, gearbox: 0 };
  const seconds = 30;
  // Add a graphics option here, and to tune() in world.js, to have it measured.
  const variants = [
    { id: "now", it: "Grafica attuale", en: "Current graphics" },
    { id: "bare", it: "Senza ombre dei palazzi", en: "No building shadows", shadows: false },
    { id: "even", it: "Senza luce riflessa", en: "No reflected light", ambient: false },
    { id: "clean", it: "Senza fumo e segni", en: "No smoke or marks", effects: false },
    { id: "road", it: "Asfalto semplice", en: "Plain asphalt", asphalt: false },
    { id: "flat", it: "Senza resa colori", en: "No colour grading", grade: false },
    { id: "half", it: "Metà risoluzione", en: "Half resolution", half: true },
    { id: "native", it: "Risoluzione dello schermo", en: "Display resolution", native: true },
    { id: "rain", it: "Pioggia", en: "Rain", weather: 2 },
    { id: "dry", it: "Pioggia senza spruzzi", en: "Rain without spray", weather: 2, effects: false },
  ];
  // Moments of the race that are drawn with every option, for each weather.
  const poses = { 0: [2, 7, 12, 17, 22, 27], 2: [8, 16, 24] };
  // The same grid and numbers on every device. The assisted car follows the lap on full throttle.
  function session(tr, weather = 0) {
    const random = Math.random;
    let seed = 27;
    Math.random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    try {
      return new AP.Session(tr, { ...cfg, weather, compound: weather });
    } finally {
      Math.random = random;
    }
  }
  const mean = (a) => a.reduce((sum, v) => sum + v, 0) / a.length;
  function pace(frames) {
    const sorted = frames.slice().sort((a, b) => b - a), third = Math.max(1, Math.floor(frames.length / 3));
    return {
      fps: 1000 / mean(frames),
      low: 1000 / mean(sorted.slice(0, Math.max(1, Math.round(frames.length / 100)))),
      p95: sorted[Math.floor(frames.length * 0.05)],
      hitches: frames.filter((ms) => ms > 50).length,
      start: 1000 / mean(frames.slice(0, third)),
      end: 1000 / mean(frames.slice(-third)),
    };
  }
  // host: tr, world, frame() → time of the next frame, now(), active(), hud(run), progress(share).
  // Each stage returns null when the run was interrupted.
  async function refresh(host) {
    const gaps = [];
    for (let last = await host.frame(), i = 0; i < 40; i++) {
      const now = await host.frame();
      if (!host.active()) return null;
      gaps.push(now - last);
      last = now;
    }
    return 1000 / gaps.sort((a, b) => a - b)[gaps.length >> 1];
  }
  async function ride(host) {
    const run = session(host.tr), frames = [], work = [];
    const draw = () => {
      host.world.render({ run, count: -5 }, cfg);
      host.hud(run);
    };
    // Compile the shaders and fill the buffers before the clock starts.
    for (let i = 0; i < 8; i++) {
      draw();
      await host.frame();
    }
    let last = await host.frame();
    for (let total = 0; total < seconds * 1000; ) {
      const now = await host.frame(), ms = now - last;
      if (!host.active()) return null;
      last = now;
      total += ms;
      frames.push(ms);
      const start = host.now();
      run.frame(ms / 1000, (step) => run.step(step, { go: true }));
      draw();
      work.push(host.now() - start);
      host.progress((total / seconds / 1000) * 0.6);
    }
    return { ...pace(frames), work: mean(work) };
  }
  async function cost(host) {
    const { world, now } = host;
    const list = variants.filter((v) => !v.native || world.tune(v) > world.tune() * 1.05)
      .map((v) => ({ ...v, passes: [[], []], submit: [] }));
    const gl = world.renderer.getContext(), pixel = new Uint8Array(4);
    // Reading one pixel back waits for the whole frame, in every browser.
    const finish = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    let scene = null, done = 0;
    const total = list.reduce((sum, v) => sum + 2 * poses[v.weather || 0].length, 0);
    for (const weather of [0, 2]) {
      const run = session(host.tr, weather), view = { run, count: -5 }, group = list.filter((v) => (v.weather || 0) === weather);
      for (const time of poses[weather]) {
        for (let i = 1; run.t < time; i++) {
          run.step(1 / 90, { go: true });
          if (i % 3 === 0) world.follow(run);
          if (i % 45 === 0) await host.frame();
        }
        // Forwards, then backwards: a GPU that warms up or slows down affects them all alike.
        for (const pass of [0, 1]) for (const v of pass ? group.slice().reverse() : group) {
          await host.frame();
          if (!host.active()) return null;
          world.tune(v);
          for (let i = 0; i < 2; i++) {
            world.render(view, { ...cfg, weather });
            finish();
          }
          const canvas = world.renderer.domElement, start = now();
          let frames = 0, submit = 0;
          do {
            const before = now();
            world.render(view, { ...cfg, weather });
            submit += now() - before;
            finish();
            frames++;
          } while (frames < 3 || now() - start < 160);
          v.passes[pass].push((now() - start) / frames);
          v.submit.push(submit / frames);
          v.size = [canvas.width, canvas.height];
          if (v.id === "now") {
            const { calls, triangles } = world.renderer.info.render;
            if (!scene || triangles > scene.triangles) scene = { calls, triangles };
          }
          host.progress(0.6 + (0.4 * ++done) / total);
        }
      }
    }
    if (!host.active()) return null;
    return {
      scene,
      variants: list.map(({ id, it, en, passes, submit, size }) => {
        const [a, b] = passes.map(mean);
        return { id, it, en, size, ms: (a + b) / 2, spread: Math.abs(a - b) / 2, submit: mean(submit) };
      }),
    };
  }
  async function measure(host) {
    try {
      host.world.tune();
      const hertz = await refresh(host), lap = hertz && await ride(host), drawing = lap && await cost(host);
      return drawing && { hertz, lap, ...drawing };
    } finally {
      host.world.tune();
    }
  }
  function device(gl) {
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    return {
      gpu: gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
      screen: innerWidth + "×" + innerHeight + " @" + +(window.devicePixelRatio || 1).toFixed(2),
      browser: navigator.userAgent,
    };
  }
  // Plain text to paste into a message.
  function report(result, { gpu, screen, browser }, txt) {
    const n = (v, digits = 1) => v.toFixed(digits), { lap, scene } = result;
    return [
      "ASCOLI GP BENCH 2",
      "GPU: " + gpu,
      txt("Schermo: ", "Display: ") + screen + " · " + n(result.hertz, 0) + " Hz",
      txt("Gara: ", "Race: ") + n(lap.fps) + " FPS · " + txt("1% peggiore ", "worst 1% ") + n(lap.low) + " · p95 " + n(lap.p95) +
        " ms · " + txt("scatti ", "hitches ") + lap.hitches + " · JS " + n(lap.work) + " ms · " +
        txt("inizio/fine ", "start/end ") + n(lap.start, 0) + "/" + n(lap.end, 0),
      ...result.variants.map((v) => txt(v.it, v.en) + ": " + n(v.ms, 2) + " ms ±" + n(v.spread, 2) + " · JS " + n(v.submit, 2) +
        " · " + v.size.join("×")),
      txt("Scena: ", "Scene: ") + scene.calls + txt(" chiamate · ", " calls · ") + Math.round(scene.triangles / 1000) +
        txt("k triangoli", "k triangles"),
      "Browser: " + browser,
    ].join("\n");
  }
  AP.bench = { variants, session, pace, measure, device, report };
})(globalThis.AP);
