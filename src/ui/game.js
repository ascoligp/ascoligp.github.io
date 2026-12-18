(function () {
  "use strict";
  const $ = (id) => document.getElementById(id),
    { clamp, lerp, mod } = AP;
  const icon = (name) => '<svg aria-hidden="true"><use href="#' + name + '"/></svg>';
  const btn = (act, ico, text) =>
    '<button class="round" data-act="' +
    act +
    '" title="' +
    text +
    '" aria-label="' +
    text +
    '">' +
    icon(ico) +
    "</button>";
  const action = (act, s, primary = false) =>
    '<button class="' + (primary ? "primary" : "secondary") + '" data-act="' + act + '">' + s + "</button>";
  const get = (k, f) => {
      try {
        return JSON.parse(localStorage.getItem("cento27-" + k)) ?? f;
      } catch {
        return f;
      }
    },
    save = (k, v) => {
      try {
        localStorage.setItem("cento27-" + k, JSON.stringify(v));
      } catch {}
    };
  const cfg = Object.assign({ mode: 0, weather: 0, assist: 0, audio: true, camera: 0 }, get("game", {})),
    records = get(
      "times-grid",
      get("times-arringo", []).filter((r) => r.mode === 0),
    );
  const settings = [
    [
      "mode",
      "Modalità",
      [
        ["timer", "Prova a tempo", "Un giro cronometrato per battere il tuo record."],
        ["flag", "Gara", "Tre giri, dieci monoposto, cinque scuderie. Sosta facoltativa al Jolly."],
      ],
    ],
    [
      "weather",
      "Condizioni",
      [
        ["sun", "Sereno", "Cielo limpido e asfalto asciutto."],
        ["sunset", "Tramonto", "Luce radente sulle facciate in travertino."],
        ["rain", "Pioggia", "Meno aderenza, spazi di frenata più lunghi."],
      ],
    ],
    [
      "assist",
      "Guida",
      [
        [
          "steer",
          "Assistita",
          "Frenata automatica e sterzo assistito. Gestisci il gas e scegli la traiettoria.",
        ],
        ["steer", "Sport", "Aiuto parziale in curva. Frena prima dei tornanti."],
        ["steer", "Esperta", "Sterzo e frenata a tuo carico. Cambio automatico."],
      ],
    ],
  ];
  let state = "menu",
    world = null,
    tr = null,
    run = null,
    key = {},
    count = 0,
    fly = false,
    worldPromise = null,
    muted = false,
    flash = "",
    flashEnd = 0,
    frameId = 0,
    tick = 0,
    dtAvg = 0.018,
    renderScale = 1,
    actStart = 0;
  const tour = { type: "tour", pos: 0, overview: true, radius: 178, azimuth: 0, elev: 0.72 };
  const modal = $("modal");
  const soundBtn = () =>
    btn("audio", cfg.audio ? "audio" : "mute", cfg.audio ? "Disattiva audio" : "Attiva audio");
  function tools() {
    $("tools").innerHTML =
      btn("records", "cup", "Record personali") +
      btn("guide", "gamepad", "Comandi e informazioni") +
      soundBtn() +
      btn("full", "full", "Schermo intero");
    $("inTools").innerHTML =
      (cfg.mode ? btn("pit", "pit", "Sosta al Jolly (B)") : "") +
      btn("camera", "camera", "Visuale (C)") +
      soundBtn() +
      btn("pause", "pause", "Pausa (Esc)");
    $("maptools").innerHTML = btn("info", "info", "Dati geografici") + btn("menu", "x", "Torna al menu");
    $("setters").innerHTML = settings
      .map(([id, title, choices]) => {
        let [ic, choice] = choices[cfg[id]];
        return (
          '<button class="setting" data-act="' +
          id +
          '">' +
          icon(ic) +
          '<div class="settxt"><span class="over">' +
          title +
          "</span><strong>" +
          choice +
          icon("down") +
          "</strong></div></button>"
        );
      })
      .join("");
  }
  tools();
  function standings() {
    if (!run?.rivals.length) return "";
    const field = [...run.rivals, run.player].sort((a, b) => {
      if (a.finish || b.finish) return (a.finish || Infinity) - (b.finish || Infinity);
      return b.s - a.s;
    });
    return (
      '<details class="classification"><summary>Classifica al momento dell’arrivo</summary><ol>' +
      field
        .map((d) => {
          const me = d === run.player;
          const time = me
            ? fmt(run.time)
            : d.finish
              ? fmt(d.finish)
              : "−" + Math.ceil(tr.L * run.laps - d.s) + " m";
          return (
            '<li style="--paint:' +
            d.team.color +
            '" class="' +
            (me ? "me" : "") +
            '"><b>' +
            time +
            "</b>" +
            d.team.name +
            " · " +
            d.number +
            (me ? " (tu)" : "") +
            "</li>"
          );
        })
        .join("") +
      "</ol></details>"
    );
  }
  function options(id) {
    let [k, title, choices] = settings.find((a) => a[0] === id);
    show(
      title,
      choices
        .map(
          ([ico, n, msg], i) =>
            '<button data-act="choice" data-keyname="' +
            k +
            '" data-val="' +
            i +
            '" class="choice ' +
            (cfg[k] === i ? "active" : "") +
            '" aria-pressed="' +
            (cfg[k] === i) +
            '">' +
            icon(ico) +
            "<span><b>" +
            n +
            "</b><small>" +
            msg +
            "</small></span></button>",
        )
        .join("") +
        (k === "mode"
          ? '<p>In gara parti decimo, sulla Ascoli n. 27.</p><div class="team-list">' +
            AP.teams
              .map(
                (t) =>
                  '<span style="--paint:' +
                  t.color +
                  '">' +
                  t.name +
                  "<small>" +
                  t.numbers.join(" / ") +
                  "</small></span>",
              )
              .join("") +
            "</div>"
          : ""),
    );
  }
  function show(title, body, close = "dismiss") {
    $("inside").innerHTML =
      '<div class="modalHead"><h2>' + title + "</h2>" + btn(close, "x", "Chiudi") + "</div>" + body;
    if (!modal.open) modal.showModal();
  }
  function help() {
    const rows = [
      ["Acceleratore", "W", "↑"],
      ["Freno", "S", "↓", "Spazio"],
      ["Sterzo", "A", "D", "←", "→"],
      ["Cambia visuale", "C"],
      ["Sosta al Jolly in gara", "B"],
      ["Rimetti in pista (+2 s)", "R"],
      ["Pausa", "Esc"],
    ];
    show(
      "Comandi",
      rows
        .map(
          ([name, ...keys]) =>
            '<div class="statline"><span>' +
            name +
            "</span><b>" +
            keys.map((k) => "<kbd>" + k + "</kbd>").join(" ") +
            "</b></div>",
        )
        .join("") +
        '<p style="margin-top:16px">Su touch usa i pedali e i due pulsanti di sterzo. Nella gara, prenota la sosta prima di lasciare Piazza Arringo. Il passaggio ai box è automatico.</p><button class="subbtn" data-act="info">' +
        icon("info") +
        "Circuito e fonti</button>",
    );
  }
  function info() {
    show(
      "Il circuito",
      '<p>Corso Vittorio Emanuele, Porta Tufilla, Lungotronto, centro storico, Porta Romana, Via Dino Angelini, Piazza Roma, Via XX Settembre e Piazza Arringo. Si torna su Corso Vittorio Emanuele per chiudere il giro di 3,49 km. L’ingresso ai box del Jolly passa da Via Dante Alighieri e prosegue su Viale De Gasperi.</p><p>Pista immaginaria adattata alle corse. Raggi di curva, larghezze e pendenze sono stati regolarizzati. Le altezze mancanti e le facciate sono ricostruite. Il modello digitale del terreno ha una risoluzione di circa 30 m.</p><p><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors · ODbL 1.0</a><br><a href="geo/osm.json" download>Geometrie urbane</a> · <a href="geo/track.json" download>Tracciato adattato</a></p><p>Contains modified Copernicus Sentinel data 2025.<br>Produced using Copernicus data and information funded by the European Union – EU-DEM layers.</p><p><a href="geo/credits.txt" target="_blank">Fonti e rilievi</a> · <a href="vendor/three.LICENSE.txt" target="_blank">Three.js</a> · <a href="assets/fonts/OFL.txt" target="_blank">Barlow</a></p><p>Copertina illustrativa generata con IA.</p>',
    );
  }
  function fmt(v) {
    if (v == null) return "–:––.–––";
    let n = Math.floor(v * 1000);
    return (
      Math.floor(n / 60000) +
      ":" +
      String(Math.floor(n / 1000) % 60).padStart(2, "0") +
      "." +
      String(n % 1000).padStart(3, "0")
    );
  }
  function personal() {
    let results = records
      .filter((r) => r.mode === cfg.mode && r.weather === cfg.weather && r.assist === cfg.assist)
      .sort((a, b) => a.time - b.time);
    return results[0]?.time;
  }
  function recordList() {
    let rows = records.slice().sort((a, b) => a.mode - b.mode || a.time - b.time);
    show(
      "Record personali",
      rows.length
        ? rows
            .map(
              (r) =>
                '<div class="statline"><span>' +
                settings[0][2][r.mode][1] +
                '<small class="muted">' +
                settings[1][2][r.weather][1] +
                " · " +
                settings[2][2][r.assist][1] +
                "</small></span><b>" +
                fmt(r.time) +
                "</b></div>",
            )
            .join("")
        : '<p>Completa una prova a tempo o una gara per registrare il tuo primo risultato su questo dispositivo.</p><div class="stack">' +
            action("start", "Scendi in pista", true) +
            "</div>",
    );
  }
  const getJSON = async (name) => {
    const res = await fetch("geo/" + name + ".json");
    if (!res.ok) throw Error("Dati del circuito non disponibili");
    return res.json();
  };
  function track() {
    return getJSON("track").then((data) => {
      tr = AP.trackFrom(data);
      drawMap(false);
      return tr;
    });
  }
  let routePromise = track().catch(() => null);
  function drawMap(live) {
    if (!tr) return;
    let can = $(live ? "liveMap" : "trace"),
      c = can.getContext("2d"),
      w = can.width,
      h = can.height,
      sc = Math.min((w - 26) / 1440, (h - 20) / 549);
    c.clearRect(0, 0, w, h);
    c.lineJoin = "round";
    c.lineCap = "round";
    const xy = (p) => [(p.x + 418) * sc + w / 2, (p.z + 138) * sc + h / 2];
    function road(path, stroke, width) {
      c.beginPath();
      for (let i = 0; i < path.n; i += 2) c.lineTo(...xy(path.nodes[i]));
      if (path === tr) c.closePath();
      c.strokeStyle = stroke;
      c.lineWidth = width;
      c.stroke();
    }
    function dot(p, r, col, stroke) {
      c.beginPath();
      c.arc(...xy(p), r, 0, Math.PI * 2);
      c.fillStyle = col;
      c.fill();
      if (stroke) {
        c.lineWidth = 3;
        c.strokeStyle = stroke;
        c.stroke();
      }
    }
    if (live) {
      road(tr, "#101623cf", 14);
      road(tr.pit, "#6be4fd", 4);
    }
    road(tr, "#f9fbfc", live ? 7 : 6.5);
    if (live && run) {
      for (let b of run.rivals) if (!b.finish) dot(tr.at(b.s), 8, b.team.color, "#101520");
      dot(run.sample, 13, "#ff3228", "#ffffff");
    } else {
      dot(tr.at(0), 11, "#ff352b", "#0b0c12");
    }
  }
  function loading(n, t) {
    $("loading").querySelector("progress").value = n;
    $("loadText").textContent = t;
    return new Promise((r) => setTimeout(r, 15));
  }
  async function init() {
    if (world) return world;
    await loading(10, "Dati di Ascoli Piceno");
    await routePromise;
    if (!tr) await track();
    const can = $("world");
    const [osm] = await Promise.all([getJSON("osm"), document.fonts.ready]);
    await loading(29, "Costruzione del paesaggio");
    if (
      !can.getContext("webgl2", { antialias: true, powerPreference: "high-performance" }) &&
      !can.getContext("webgl", { antialias: true })
    ) {
      world = makeCanvasWorld(can, tr, osm);
    } else {
      const terrain = new Image();
      terrain.src = "geo/satellite.jpg";
      const [land] = await Promise.all([getJSON("land"), terrain.decode()]);
      world = await makeWorld(can, tr, osm, land, terrain, loading);
    }
    return world;
  }
  function message(txt, dur = 1400) {
    flash = txt;
    flashEnd = performance.now() + dur;
  }
  function release() {
    key = {};
    document.querySelectorAll(".held").forEach((e) => e.classList.remove("held"));
  }
  const { prepareAudio, quiet, tone, motor } = AP.sound(cfg, () => state === "drive");
  async function launch(isTour) {
    if (state === "boot") return;
    if (modal.open) modal.close();
    release();
    quiet();
    if (!isTour) prepareAudio();
    cancelAnimationFrame(frameId);
    state = "boot";
    $("loading").hidden = false;
    try {
      await init();
      await loading(96, "Griglia di partenza");
      $("menu").hidden = true;
      $("game").hidden = false;
      $("race").hidden = isTour;
      $("explore").hidden = !isTour;
      if (isTour) {
        Object.assign(tour, { overview: true, pos: 0, radius: 195, azimuth: 0, elev: 0.72 });
        $("trackPos").value = 0;
        setFly(false);
        updateTour();
        world.render(tour, cfg);
      } else {
        run = new AP.Session(tr, cfg);
        count = 3.25;
        flashEnd = 0;
        tools();
        hud();
        world.render({ run, count }, cfg);
      }
      $("loading").hidden = true;
      state = isTour ? "tour" : "drive";
      tick = performance.now();
      actStart = tick;
      frameId = requestAnimationFrame(frame);
    } catch (e) {
      console.error(e);
      toMenu();
      show(
        "Avvio interrotto",
        '<p id="reason"></p><div class="stack">' +
          action(isTour ? "tour" : "start", "Riprova", true) +
          "</div>",
      );
      $("reason").textContent = "Il circuito non si è caricato. " + e.message;
    }
  }
  function endRace() {
    state = "end";
    release();
    quiet();
    tone(1050);
    const old = personal(),
      pb = !old || run.time < old;
    if (pb) {
      let idx = records.findIndex(
        (r) => r.mode === cfg.mode && r.weather === cfg.weather && r.assist === cfg.assist,
      );
      const rec = { time: run.time, mode: cfg.mode, weather: cfg.weather, assist: cfg.assist };
      if (idx < 0) records.push(rec);
      else records[idx] = rec;
      save("times-grid", records);
    }
    show(
      cfg.mode ? "Arrivo · " + run.position + "° posto" : "Giro completato",
      '<div class="over">' +
        (pb ? "Nuovo record personale" : "Tempo finale") +
        '</div><div class="record">' +
        fmt(run.time) +
        "</div>" +
        run.lapTimes
          .map(
            (t, i) => '<div class="statline"><span>Giro ' + (i + 1) + "</span><b>" + fmt(t) + "</b></div>",
          )
          .join("") +
        (run.penalty ? "<p>Inclusi " + run.penalty + " s per riposizionamento.</p>" : "") +
        standings() +
        '<div class="stack">' +
        action("start", "Riprova", true) +
        action("menu", "Menu principale") +
        "</div>",
      "menu",
    );
  }
  function toMenu() {
    cancelAnimationFrame(frameId);
    state = "menu";
    quiet();
    release();
    if (modal.open) modal.close();
    $("loading").hidden = $("game").hidden = true;
    $("menu").hidden = false;
    $("weather").getContext("2d").clearRect(0, 0, $("weather").width, $("weather").height);
    tools();
  }
  function pause() {
    if (state !== "drive") return;
    state = "pause";
    release();
    quiet();
    cancelAnimationFrame(frameId);
    show(
      "Pausa",
      "<p>" +
        tr.street(run.player.s) +
        " · " +
        fmt(run.time) +
        '</p><div class="stack">' +
        action("resume", "Riprendi", true) +
        action("reset", "Rimetti in pista (+2 s)") +
        action("start", "Ricomincia") +
        action("menu", "Menu principale") +
        "</div>",
      "resume",
    );
  }
  function resume() {
    if (state !== "pause") return;
    modal.close();
    state = "drive";
    tick = performance.now();
    frameId = requestAnimationFrame(frame);
  }
  function pit() {
    if (!cfg.mode || state !== "drive") return;
    if (run.lap === run.laps) {
      message("Box chiusi nell’ultimo giro");
      return;
    }
    if (run.player.pit >= 0) return;
    if (run.player.s >= 0 && mod(run.player.s, tr.L) >= tr.entry) {
      message("Ingresso già superato");
      return;
    }
    run.pitRequest = !run.pitRequest;
    document.querySelector("[data-act=pit]").setAttribute("aria-pressed", run.pitRequest);
    message(run.pitRequest ? "Sosta prenotata · Jolly" : "Sosta annullata");
  }
  function setFly(x) {
    fly = x;
    $("fly").textContent = fly ? "Ferma" : "Sorvola";
  }
  function updateTour() {
    const p = tr.at(tour.pos);
    $("landmark").textContent = tour.overview ? "Ascoli Piceno" : tr.street(tour.pos);
    $("distance").textContent = (tour.pos / 1000).toFixed(2).replace(".", ",") + " / 3,49 km";
    $("elevation").textContent = tour.overview
      ? "Pista rossa · Box azzurri"
      : Math.round(p.y) + " m s.l.m.";
    if (fly) $("trackPos").value = tour.pos;
    document.querySelector("[data-act=overview]").textContent = tour.overview ? "Da vicino" : "Vista aerea";
  }
  function camera() {
    cfg.camera = (cfg.camera + 1) % 3;
    save("game", cfg);
    message(["Inseguimento", "A bordo", "Inseguimento alto"][cfg.camera]);
  }
  function toggleAudio() {
    cfg.audio = !cfg.audio;
    save("game", cfg);
    if (!cfg.audio) quiet();
    else {
      prepareAudio();
      tone(580);
    }
    tools();
  }
  function closePanel() {
    if (state === "pause") resume();
    else if (state === "end") toMenu();
    else modal.close();
  }
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-act]");
    if (!b) return;
    const a = b.dataset.act;
    if (settings.some((r) => r[0] === a)) return options(a);
    switch (a) {
      case "choice":
        cfg[b.dataset.keyname] = Number(b.dataset.val);
        save("game", cfg);
        tools();
        modal.close();
        break;
      case "guide":
        help();
        break;
      case "info":
        info();
        break;
      case "records":
        recordList();
        break;
      case "dismiss":
        closePanel();
        break;
      case "audio":
        toggleAudio();
        break;
      case "full":
        try {
          if (document.fullscreenElement) await document.exitFullscreen();
          else await document.documentElement.requestFullscreen();
        } catch {
          show(
            "Schermo intero",
            "<p>Il browser ha bloccato lo schermo intero. Apri il gioco in una scheda dedicata oppure usa il comando del browser.</p>",
          );
        }
        break;
      case "start":
        launch(false);
        break;
      case "tour":
        launch(true);
        break;
      case "menu":
        toMenu();
        break;
      case "resume":
        resume();
        break;
      case "pause":
        pause();
        break;
      case "reset":
        run.resetRoad();
        resume();
        break;
      case "camera":
        camera();
        break;
      case "pit":
        pit();
        break;
      case "overview":
        setFly(false);
        tour.overview = !tour.overview;
        tour.azimuth = 0;
        updateTour();
        break;
      case "fly":
        setFly(!fly);
        tour.overview = false;
        updateTour();
        break;
    }
  });
  modal.addEventListener("cancel", (e) => {
    e.preventDefault();
    closePanel();
  });
  modal.addEventListener("click", (e) => {
    if (e.target === modal) {
      let r = modal.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
        closePanel();
    }
  });
  const keys = {
    ArrowUp: "go",
    KeyW: "go",
    ArrowDown: "stop",
    KeyS: "stop",
    Space: "stop",
    ArrowLeft: "left",
    KeyA: "left",
    ArrowRight: "right",
    KeyD: "right",
  };
  addEventListener("keydown", (e) => {
    if (modal.open) return;
    if (state === "menu" && e.code === "Enter" && document.activeElement.tagName !== "BUTTON") {
      e.preventDefault();
      launch(false);
      return;
    }
    if (state === "tour" && e.code === "Escape") return toMenu();
    if (state !== "drive") return;
    if (keys[e.code]) {
      e.preventDefault();
      key[keys[e.code]] = true;
      return;
    }
    if (e.repeat) return;
    if (e.code === "Escape" || e.code === "KeyP") pause();
    if (e.code === "KeyC") camera();
    if (e.code === "KeyB") pit();
    if (e.code === "KeyM") toggleAudio();
    if (e.code === "KeyR" && count <= 0) {
      run.resetRoad();
      message("Riposizionamento · +2 s");
    }
  });
  addEventListener("keyup", (e) => {
    if (keys[e.code]) key[keys[e.code]] = false;
  });
  addEventListener("blur", () => {
    release();
    pause();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pause();
  });
  for (let el of document.querySelectorAll("[data-key]")) {
    el.onpointerdown = (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      key[el.dataset.key] = true;
      el.classList.add("held");
    };
    el.onpointerup =
      el.onlostpointercapture =
      el.onpointercancel =
        () => {
          key[el.dataset.key] = false;
          el.classList.remove("held");
        };
    el.oncontextmenu = (e) => e.preventDefault();
  }
  $("trackPos").oninput = (e) => {
    setFly(false);
    tour.overview = false;
    tour.pos = +e.target.value;
    updateTour();
  };
  let drag = null;
  $("world").onpointerdown = (e) => {
    if (state !== "tour") return;
    $("world").setPointerCapture(e.pointerId);
    drag = [e.clientX, e.clientY];
    setFly(false);
  };
  $("world").onpointermove = (e) => {
    if (!drag || state !== "tour") return;
    tour.azimuth -= (e.clientX - drag[0]) * 0.009;
    tour.elev = clamp(tour.elev + (e.clientY - drag[1]) * 0.007, 0.23, 1.51);
    drag = [e.clientX, e.clientY];
  };
  $("world").onpointerup = $("world").onlostpointercapture = () => (drag = null);
  $("world").onwheel = (e) => {
    if (state !== "tour") return;
    e.preventDefault();
    tour.overview = false;
    tour.radius = clamp(tour.radius * Math.exp(e.deltaY * 0.0011), 44, 690);
    updateTour();
  };
  function hud() {
    let p = run.player,
      s = run.sample,
      km = Math.round(p.v * 3.6),
      gear = [0, 72, 109, 141, 174, 207, 244, 281, 335],
      i = 1;
    while (i < 8 && km >= gear[i]) i++;
    const rpm = clamp(
      (i === 1 ? 0.12 : 0.56) + ((i === 1 ? 0.88 : 0.44) * (km - gear[i - 1])) / (gear[i] - gear[i - 1]),
      0,
      1,
    );
    $("rev").firstElementChild.style.width = rpm * 100 + "%";
    $("kmh").textContent = km;
    $("gear").textContent = i;
    $("timer").textContent = fmt(run.time);
    $("lap").textContent = cfg.mode
      ? "GIRO " + run.lap + "/3   ·   POS " + run.position + "/" + (1 + run.rivals.length)
      : "PROVA A TEMPO";
    $("best").textContent = cfg.mode
      ? "Giro  " + fmt(run.time - run.lapStart)
      : "Record  " + fmt(personal());
    $("street").textContent =
      p.pit >= 0 ? (p.pit < 96 ? "Via Dante Alighieri" : "Jolly · Viale De Gasperi") : tr.street(p.s);
    $("sector").textContent =
      (mod(Math.max(0, p.s), tr.L) / 1000).toFixed(2).replace(".", ",") +
      " KM   /   " +
      Math.round(s.y) +
      " M";
    $("count").textContent = count > 0 ? Math.min(3, Math.ceil(count)) : count > -0.77 ? "VIA!" : "";
    $("hint").textContent =
      performance.now() < flashEnd
        ? flash
        : count > 0 || (p.s < 3 && run.t < 6)
          ? matchMedia("(pointer:coarse)").matches
            ? "Tieni premuto GAS"
            : "W o ↑ per accelerare"
          : "";
    let warn = "",
      danger = false;
    if (p.pit >= 0) {
      warn = run.pitTime > 0 ? "Sosta  ·  " + run.pitTime.toFixed(1) + " s" : "Jolly  ·  corsia box";
    } else if (run.pitRequest && p.s >= 0 && tr.entry - mod(p.s, tr.L) < 330) {
      warn = "Jolly  ·  ingresso automatico";
    } else if (count <= 0) {
      let dist = 1e5,
        k = 0;
      for (let j = 2; j <= Math.min(135, Math.max(31, p.v * 2.6)); j += 3) {
        let a = tr.at(p.s + j);
        if (Math.abs(a.k) > 0.022) {
          dist = j;
          k = a.k;
          break;
        }
      }
      const cap = run.speedLimit[s.i];
      if (dist < 1e4) {
        danger = p.v > cap * 1.03;
        warn =
          (danger ? "FRENA  ·  " : "") +
          (k > 0 ? "Destra" : "Sinistra") +
          "  " +
          Math.ceil(dist / 5) * 5 +
          " m";
      }
      if (run.hit > 0.4) {
        warn = "Contatto";
        danger = true;
      }
    }
    $("notice").textContent = warn;
    $("notice").classList.toggle("danger", danger);
    const bp = document.querySelector("[data-act=pit]");
    if (bp) bp.setAttribute("aria-pressed", run.pitRequest || p.pit >= 0);
    motor(rpm, key.go && !p.brakes);
    drawMap(true);
  }
  function wetFx(t) {
    const can = $("weather"),
      c = can.getContext("2d");
    if (cfg.weather !== 2 || state !== "drive") {
      if (can.width > 2) can.width = 1;
      return;
    }
    if (can.width !== innerWidth || can.height !== innerHeight) {
      can.width = innerWidth;
      can.height = innerHeight;
    }
    c.clearRect(0, 0, can.width, can.height);
    c.lineWidth = 1;
    c.strokeStyle = "#e7f2ff58";
    c.beginPath();
    for (let i = 0; i < 170; i++) {
      let x = mod(i * 719.9 - t * 0.21, can.width),
        y = (i * 67.3 + t * (0.49 + (i % 5) * 0.25)) % can.height;
      c.moveTo(x, y);
      c.lineTo(x - 3 + (x - innerWidth / 2) * run.player.v * 0.00018, y + 13 + (i % 8));
    }
    c.stroke();
  }
  function frame(now) {
    if (state !== "drive" && state !== "tour") return;
    const dt = clamp((now - tick) / 1000, 0.0001, 0.15);
    tick = now;
    dtAvg = lerp(dtAvg, dt, 0.045);
    if (now - actStart > 1800 && dtAvg > 0.041 && renderScale > 0.55) {
      renderScale -= 0.15;
      world.scale(renderScale);
      actStart = now;
    }
    if (state === "tour") {
      if (fly) {
        tour.pos = mod(tour.pos + dt * 46, tr.L);
        let p = tr.at(tour.pos + 17);
        tour.azimuth +=
          Math.atan2(
            Math.sin(Math.atan2(-p.dx, -p.dz) - tour.azimuth),
            Math.cos(Math.atan2(-p.dx, -p.dz) - tour.azimuth),
          ) *
          dt *
          2.4;
        updateTour();
      }
      world.render(tour, cfg);
    } else {
      const prev = count;
      count -= dt;
      if (Math.ceil(prev) !== Math.ceil(count) && count > -1 && prev < 3.1) tone(count <= 0 ? 970 : 495);
      if (count <= 0) {
        let rem = Math.min(dt, -count);
        while (rem > 1e-6) {
          let step = Math.min(1 / 90, rem);
          run.step(step, key);
          rem -= step;
        }
        if (run.hit > 0.95 && run.t - run.lastImpact < dt) tone(72);
      }
      world.render({ run, count }, cfg);
      wetFx(now);
      hud();
      if (run.finished) {
        endRace();
        return;
      }
    }
    frameId = requestAnimationFrame(frame);
  }
})();
