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
  const cfg = Object.assign({ mode: 0, weather: 0, assist: 1, audio: true, camera: 0, car: 0, laps: 3, qualifying: false, wear: false, damage: 0, tilt: false, sensitivity: 1, gearbox: 0, understeer: AP.vehicle.stockUndersteer, keySteer: 1, keyPedals: 1, commentary: true, teamRadio: true }, get("game", {})),
    records = get("times-ct27-v3", []);
  // Preserve the saved transmission on the existing profile. Defaults apply
  // only on first selection of another profile.
  cfg.gearsByMode ??= {};
  cfg.gearsByMode[cfg.assist] = cfg.gearbox;
  if (cfg.damage > 2) cfg.damage=2;
  cfg.car = 2*Math.floor((AP.grid[cfg.car]?.id || 0)/2);
  cfg.number = AP.raceNumber(cfg.number);
  cfg.laps = AP.raceLaps(cfg.laps);
  const tiltable = !!window.DeviceOrientationEvent && matchMedia("(pointer:coarse)").matches,
    sensor = AP.tilt(), padInput = AP.gamepad(),
    diagnostics = new URLSearchParams(window.location?.search).has("physics"),
    fps = new URLSearchParams(window.location?.search).has("fps") && { n: 0, ms: 0 };
  const benchmark = new URLSearchParams(window.location?.search).has("bench");
  const ghostKey = () => "ghost-ct27-v3-" + cfg.assist + (cfg.weather === 2 ? "-wet" : "-dry");
  let language = get("language", "it") === "en" ? "en" : "it";
  const txt = (it, en) => language === "en" ? en : it;
  const km = (metres) => (metres / 1000).toFixed(2).replace(".", txt(",", "."));
  function translatePage() {
    document.documentElement.lang = language;
    document.title = "Ascoli GP · " + txt("Circuito delle Cento Torri", "Circuit of the Hundred Towers");
    for (const el of document.querySelectorAll("[data-en]")) {
      el.dataset.it ??= el.textContent;
      el.textContent = txt(el.dataset.it, el.dataset.en);
    }
    for (const el of document.querySelectorAll("[data-en-label]")) {
      el.dataset.itLabel ??= el.getAttribute("aria-label");
      el.setAttribute("aria-label", txt(el.dataset.itLabel, el.dataset.enLabel));
    }
  }
  translatePage();
  const sessionSettings = () => [
    [
      "mode",
      txt("Modalità", "Mode"),
      [
        ["stopwatch", txt("Prova a tempo", "Time trial"), txt("Giri liberi senza limite. Insegui il fantasma del tuo giro migliore.", "Unlimited laps. Chase the ghost of your fastest clean lap.")],
        ["flag", txt("Gara", "Race"), txt("12 monoposto, 6 sestieri. Scegli giri, qualifiche e degrado gomme.", "12 cars, 6 sestieri. Set laps, qualifying and tyre wear.")],
      ],
    ],
    [
      "weather",
      txt("Condizioni", "Weather"),
      [
        ["sun", txt("Sereno", "Clear"), txt("Cielo limpido e asfalto asciutto.", "Clear skies and dry asphalt.")],
        ["sunset", txt("Tramonto", "Sunset"), txt("Luce radente sulle facciate in travertino.", "Low sunlight on the travertine façades.")],
        ["rain", txt("Pioggia", "Rain"), txt("Meno aderenza, spazi di frenata più lunghi.", "Less grip and longer braking distances.")],
        ...(cfg.mode ? [["variable", txt("Variabile", "Variable"), txt("Meteo casuale. La pista si bagna e si asciuga gradualmente.", "Random weather. The track gets wet and dries gradually.")]] : []),
      ],
    ],
    [
      "assist",
      txt("Guida", "Driving"),
      [
        [
          "assist",
          txt("Assistita", "Assisted"),
          txt("Arcade · Tieni premuto il gas e scegli la traiettoria. La vettura aiuta a curvare e frenare.", "Arcade · Hold the throttle and pick your line. Steering and braking assistance."),
        ],
        ["steer", "Sport", txt("Simcade · Sterzo e frenata manuali, gas progressivo, ABS e controllo di trazione.", "Simcade · Manual steering and braking, progressive throttle, ABS and traction control.")],
        ["expert", txt("Esperta", "Expert"), txt("Simulazione · Gas diretto, senza ABS né controllo di trazione. Dosa i pedali per evitare pattinamenti e bloccaggi.", "Simulation · Direct throttle, no ABS or traction control. Modulate both pedals to avoid wheelspin and lock-ups.")],
      ],
    ],
  ];
  const damageSetting = () => [
    "damage",
    txt("Danni", "Damage"),
    [
      ["safe", txt("Assenti", "Off"), txt("I contatti rallentano l’auto ma non la danneggiano.", "Contacts slow the car but do not damage it.")],
      ["partial", txt("Parziali", "Partial"), txt("Gli urti causano metà dei danni e rompono ali e sospensioni. I box riparano l’auto.", "Half damage from impacts, which can break wings and suspension. Pit stops repair the car.")],
      ["impact", txt("Reali", "Realistic"), txt("Un urto forte distrugge l’auto. Sospensione o semiasse rotti: ritiro, anche per i rivali.", "A hard hit wrecks the car. Broken suspension or drive shaft: retirement, for rivals too.")],
    ],
  ];
  const sensitivitySetting = () => [
    "sensitivity",
    txt("Sensibilità dello sterzo", "Steering sensitivity"),
    [
      ["steer", txt("Bassa", "Low"), txt("Sterzo pieno a 36° di inclinazione. Per chi muove molto il telefono.", "Full lock at 36° of tilt. For large, relaxed movements.")],
      ["steer", txt("Media", "Medium"), txt("Sterzo pieno a 26° di inclinazione.", "Full lock at 26° of tilt.")],
      ["steer", txt("Alta", "High"), txt("Sterzo pieno a 18° di inclinazione. Per movimenti piccoli e rapidi.", "Full lock at 18° of tilt. For small, quick movements.")],
    ],
  ];
  const understeerSetting = () => [
    "understeer",
    txt("Sottosterzo", "Understeer"),
    [
      ["steer", txt("Minimo", "Minimal"), txt("Il muso segue subito lo sterzo, anche se freni in curva. Meno fedele a un’auto vera.", "The nose follows the steering at once, even when braking into a corner. Less true to a real car.")],
      ["steer", txt("Ridotto", "Reduced"), txt("Una via di mezzo: il muso allarga un po’ a sterzo pieno.", "A middle ground: the nose runs slightly wide at full lock.")],
      ["steer", txt("Realistico", "Realistic"), txt("A sterzo pieno e in frenata il muso allarga, come su un’auto vera. Frena prima e sterza con dolcezza.", "At full lock and under braking the nose runs wide, as in a real car. Brake earlier and steer smoothly.")],
    ],
  ];
  // Keys are all or nothing: these two decide how the car reads them in Sport and Esperta.
  const keySteerSetting = () => [
    "keySteer",
    txt("Sterzo da tastiera", "Keyboard steering"),
    [
      ["steer", txt("Diretto", "Direct"), txt("Il tasto porta subito lo sterzo al massimo, anche oltre il limite delle gomme.", "A key goes straight to full lock, even beyond what the tyres can hold.")],
      ["steer", txt("Graduale", "Gradual"), txt("Il tasto chiede una curva che le gomme reggono. L’auto controsterza se scivola.", "A key asks for a bend the tyres can hold. The car countersteers when it slides.")],
    ],
  ];
  const keyPedalsSetting = () => [
    "keyPedals",
    txt("Gas e freno da tastiera", "Keyboard pedals"),
    [
      ["steer", txt("Diretti", "Direct"), txt("Sempre tutto o niente, anche se le ruote pattinano o si bloccano.", "Always all or nothing, even when the wheels spin or lock.")],
      ["steer", txt("Dosati", "Eased"), txt("L’auto toglie gas se scivola dietro. In Esperta alleggerisce il freno se le ruote si bloccano.", "The car lifts off when the rear slides. In Expert it eases the brake when the wheels lock.")],
    ],
  ];
  const cameraSetting = () => [
    "camera",
    txt("Visuale", "Camera"),
    [["camera", txt("Inseguimento", "Chase")], ["camera", txt("A bordo", "Cockpit")], ["camera", txt("Inseguimento alto", "High chase")]],
  ];
  let settings = sessionSettings();
  let state = "menu",
    world = null,
    tr = null,
    run = null,
    key = {},
    count = 0,
    recentre = false,
    fly = false,
    worldPromise = null,
    // A room race on screen: the link and the start signal on the server clock.
    online = null,
    boot = 0,
    graphicsRetry = null,
    muted = false,
    // The settings panel is open, or a dialog opened from it that returns there.
    panel = false,
    back = false,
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
    btn("audio", cfg.audio ? "audio" : "mute", cfg.audio ? txt("Disattiva audio", "Mute sound") : txt("Attiva audio", "Enable sound"));
  function livery(d) {
    return '<i class="livery" style="--paint:' + d.team.color + ';--second:' + d.team.accent + '"></i>';
  }
  let picking = null;
  function surfaceLabel() {
    return run.water>0.25 ? txt("Pista bagnata","Wet track") :
      run.water>0.05 ? txt("Pista umida","Damp track") : txt("Pista asciutta","Dry track");
  }
  function tyrePicker(phase) {
    picking=phase;
    release();
    const grid=phase==="grid", red=phase==="red";
    const names=[txt("Morbide","Soft"),txt("Dure","Hard"),txt("Bagnato","Wet")];
    const notes=[txt("Massima aderenza","Peak grip"),txt("Passo costante","Steady pace"),txt("Pioggia e ristagni","Standing water")];
    if (run.qualifying) {
      notes[0]=txt("1 giro al top","1 peak lap");
      notes[1]=txt("2 giri al top","2 peak laps");
      notes[2]=txt("3 giri sul bagnato","3 laps in the wet");
    }
    const wet=run.water>0.25;
    const title=red ? txt("Bandiera rossa","Red flag") : grid && run.qualifying ? txt("Qualifiche · 10 min","Qualifying · 10 min") : grid ? txt("Gomme di partenza","Starting tyres") : txt("Cambio gomme","Change tyres");
    $("inside").innerHTML='<div class="modalHead"><h2>'+title+'</h2>'+
      (grid ? btn(online ? "dismiss" : "menu","x",online ? txt("Chiudi","Close") : txt("Torna al menu","Back to menu")) : '<b class="stop-clock">0:00.000</b>')+
      '</div><div class="tyre-info">'+icon(wet ? "rain" : run.clouds>0.5 ? "variable" : "sun")+'<span>'+surfaceLabel()+'</span>'+
      (grid ? "" : red ? (run.qualifying ? txt(" · Tempo fermo · Riparti dai box"," · Clock stopped · Pit restart") :
        txt(" · Riparazioni e gomme · P"," · Repairs and tyres · P")+(run.red.order.indexOf(run.player)+1)) :
        txt(" · Il tempo scorre"," · Clock running"))+'</div><div class="compound-list">'+
      AP.tyres.map(({code,color,life},i)=>'<button data-act="tyre" data-val="'+i+'" style="--stripe:'+color+'">'+
        '<i>'+code+'</i><strong>'+names[i]+'</strong><span>'+notes[i]+'</span>'+
        (run.wear ? '<small>~'+life+txt(" giri"," laps")+'</small>' : '')+
        '<kbd>'+(i+1)+'</kbd></button>').join("")+'</div>';
    if (!modal.open) modal.showModal();
  }
  function selectTyre(id) {
    if (!picking || !run.chooseTyre(id)) return;
    const starting = picking === "grid";
    picking = null;
    modal.close();
    release();
    // In a room the server starts the race.
    if (starting && !online) {
      count = 3.25;
      state = "drive";
      tick = actStart = performance.now();
      frameId = requestAnimationFrame(frame);
    }
  }
  function setup() {
    const d = AP.grid[cfg.car] || AP.grid[0];
    AP.paintCover?.(d.team);
    const toggle = (id, label, title) =>
      '<button data-act="' + id + '" title="' + title + '" aria-pressed="' + !!cfg[id] + '">' +
      label + '<i class="switch"></i></button>';
    $("touch").classList.toggle("tilt", cfg.tilt && tiltable);
    $("touch").classList.toggle("sequential", !!cfg.gearbox);
    $("setup").innerHTML =
      '<button data-act="car">' + livery(d) + d.team.name + ' · ' + cfg.number + icon("down") + '</button>' +
      (cfg.mode ? '<button data-act="laps">' + cfg.laps + (cfg.laps === 1 ? txt(" giro", " lap") : txt(" giri", " laps")) +
        icon("down") + '</button>' +
        toggle("qualifying", txt("Qualifiche", "Qualifying"), txt("10 min · Partenza dai box", "10 min · Pit lane start")) +
        toggle("wear", txt("Degrado gomme", "Tyre wear"), txt("La durata dipende dalla mescola", "Life depends on compound")) : "") +
        '<button data-act="damage">' + icon(damageSetting()[2][cfg.damage][0]) + txt("Danni: ", "Damage: ") + damageSetting()[2][cfg.damage][1].toLowerCase() +
        icon("down") + '</button>' +
      toggle("gearbox", txt("Cambio sequenziale", "Sequential gearbox"), txt("Cambi marcia tu", "You shift gears")) +
      (tiltable ? toggle("tilt", txt("Accelerometro", "Tilt steering"), txt("Sterza inclinando il telefono", "Steer by tilting the phone")) +
        (cfg.tilt ? '<button data-act="sensitivity">' + txt("Sensibilità: ", "Sensitivity: ") +
          sensitivitySetting()[2][cfg.sensitivity][1].toLowerCase() + icon("down") + '</button>' : "") : "");
    if (panel && modal.open) settingsPanel();
  }
  // Every setting in one place. A running session only offers those that can change halfway.
  function settingsPanel() {
    const { pick, toggle, step, link, section } = AP.settingsPanel;
    const racing = state === "pause", d = AP.grid[cfg.car];
    if (racing) Object.assign(run.cfg, { gearbox: cfg.gearbox, understeer: cfg.understeer, keySteer: cfg.keySteer, keyPedals: cfg.keyPedals });
    const focus = document.activeElement?.dataset, scroll = modal.scrollTop;
    const [mode, weather, assist] = settings;
    const driving = [
      !racing && pick(assist, cfg.assist),
      pick(understeerSetting(), cfg.understeer),
      toggle("gearbox", txt("Cambio sequenziale", "Sequential gearbox"), txt("Cambi marcia tu", "You shift gears"), cfg.gearbox),
      tiltable && toggle("tilt", txt("Accelerometro", "Tilt steering"), txt("Sterza inclinando il telefono", "Steer by tilting the phone"), cfg.tilt),
      tiltable && cfg.tilt && pick(sensitivitySetting(), cfg.sensitivity),
    ];
    show(txt("Impostazioni", "Settings"), '<div class="config">' +
      section(txt("Audio e voci", "Sound and voices"), [
        toggle("audio", "Audio", "", cfg.audio),
        toggle("commentary", txt("Telecronaca", "Commentary"), txt("Una voce racconta gara e qualifiche", "A voice follows the race and qualifying"), cfg.commentary),
        toggle("teamRadio", "Team radio", txt("L’ingegnere ti parla in inglese, come nelle gare vere", "Your engineer talks to you"), cfg.teamRadio),
      ]) +
      section(txt("Al volante", "At the wheel"), driving) +
      (tiltable ? "" : section(txt("Tastiera · Sport ed Esperta", "Keyboard · Sport and Expert"), [
        pick(keySteerSetting(), cfg.keySteer),
        pick(keyPedalsSetting(), cfg.keyPedals),
      ])) +
      (racing ? "" : section(txt("Sessione", "Session"), [
        pick(mode, cfg.mode),
        cfg.mode && step("lapStep", txt("Giri di gara", "Race laps"), cfg.laps, txt("Un giro in meno", "One lap fewer"), txt("Un giro in più", "One lap more"), cfg.laps <= 1, cfg.laps >= 12),
        cfg.mode && toggle("qualifying", txt("Qualifiche", "Qualifying"), txt("10 min · Partenza dai box", "10 min · Pit lane start"), cfg.qualifying),
        cfg.mode && toggle("wear", txt("Degrado gomme", "Tyre wear"), txt("La durata dipende dalla mescola", "Life depends on compound"), cfg.wear),
        pick(weather, cfg.weather),
        pick(damageSetting(), cfg.damage),
        link("car", txt("Sestiere e numero", "Team and number"), livery(d) + d.team.name + " · " + cfg.number),
      ])) +
      section(txt("Schermo e lingua", "Display and language"), [
        pick(cameraSetting(), cfg.camera),
        link("language", txt("Lingua", "Language"), txt("Italiano", "English")),
      ]) +
      (racing ? "<p>" + txt("Tipo di guida, modalità, meteo, danni e auto si cambiano dal menu principale.", "Change driving mode, session, weather, damage and car from the main menu.") + "</p>" : "") +
      "</div>");
    panel = true;
    back = false;
    modal.scrollTop = scroll;
    // Redrawing must not take a keyboard user back to the top.
    if (focus?.act)
      $("inside").querySelector('[data-act="' + focus.act + '"]' + (focus.keyname ? '[data-keyname="' + focus.keyname + '"]' : "") +
        (focus.val ? '[data-val="' + focus.val + '"]' : ""))?.focus({ preventScroll: true });
  }
  function tools() {
    setup();
    $("tools").innerHTML =
      '<button class="round" id="language" data-act="language" lang="' + txt("en", "it") +
      '" aria-label="' + txt("Switch to English", "Passa all’italiano") + '">' + txt("EN", "IT") + "</button>" +
      btn("settings", "wrench", txt("Impostazioni", "Settings")) +
      btn("records", "cup", txt("Record personali", "Personal bests")) +
      btn("guide", "gamepad", txt("Comandi e informazioni", "Controls and information")) +
      soundBtn() +
      btn("full", "full", txt("Schermo intero", "Full screen"));
    $("inTools").innerHTML =
      '<button class="pit-call" data-act="pit" aria-pressed="' + !!run?.pitRequest + '" aria-label="' +
        txt("Sosta ai box (B)", "Pit stop (B)") + '">' + icon("pit") + "BOX</button>" +
      btn("camera", "camera", txt("Visuale (C)", "Camera (C)")) +
      soundBtn() +
      btn("pause", "pause", txt("Pausa (Esc)", "Pause (Esc)"));
    $("maptools").innerHTML = btn("info", "info", txt("Dati geografici", "Geographic data")) + btn("menu", "x", txt("Torna al menu", "Back to menu"));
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
    const field = run.order();
    return (
      '<details class="classification"' + (run.qualifying ? " open" : "") + '><summary>' +
      (run.qualifying ? txt("Griglia di partenza", "Starting grid") : txt("Classifica finale", "Race results")) + '</summary><ol>' +
      field
        .map((d) => {
          const me = d === run.player;
          const time = run.qualifying ? fmt(d.best) : !d.finish ? "DNF" :
            d === field[0] ? fmt(d.finish) : "+" + (d.finish - field[0].finish).toFixed(3) + " s";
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
            d.number + ' <span style="color:'+AP.tyres[d.compound].color+'">'+AP.tyres[d.compound].code+'</span>' +
            (me ? txt(" (tu)", " (you)") : "") +
            "</li>"
          );
        })
        .join("") +
      "</ol></details>"
    );
  }
  function options(id, [k, title, choices] = settings.find((a) => a[0] === id)) {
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
        .join(""),
    );
  }
  function carPicker() {
    show(txt("Sestiere e numero", "Team and number"),
      '<div class="squads">'+AP.teams.map((team,i)=>
        '<label><input type="radio" name="squad" value="'+2*i+'" '+(cfg.car===2*i?'checked':'')+'>'+
        livery(AP.grid[2*i])+'<strong>'+team.name+'</strong></label>').join("")+'</div>'+
      '<div class="statline"><label for="raceNumber">'+txt("Numero di gara","Race number")+
      '</label><input id="raceNumber" type="number" inputmode="numeric" min="1" max="99" value="'+cfg.number+
      '"></div><div class="stack">'+action("setDriver",txt("Conferma","Confirm"),true)+'</div>');
  }
  function show(title, body, close = "dismiss") {
    back = panel && modal.open;
    panel = false;
    $("inside").innerHTML =
      '<div class="modalHead"><h2>' + title + "</h2>" + btn(close, "x", txt("Chiudi", "Close")) + "</div>" + body;
    if (!modal.open) modal.showModal();
  }
  function help() {
    const rows = [
      [txt("Acceleratore", "Accelerate"), "W", "↑"],
      [txt("Freno", "Brake"), "S", "↓", txt("Spazio", "Space")],
      [txt("Sterzo", "Steer"), "A", "D", "←", "→"],
      [txt("Cambia visuale", "Change camera"), "C"],
      [txt("Gas o freno al 55%", "55% throttle or brake"), "Shift"],
      [txt("Richiedi sosta", "Request pit stop"), "B"],
      [txt("Scegli gomme", "Select tyres"), "1", "2", "3"],
      [txt("Apri o chiudi il DRS", "Open or close the DRS"), "E"],
      [txt("Marcia su (cambio sequenziale)", "Shift up (sequential gearbox)"), "X", txt("Tasto destro", "Right button")],
      [txt("Marcia giù (cambio sequenziale)", "Shift down (sequential gearbox)"), "Z", txt("Tasto sinistro", "Left button")],
      [txt("Retromarcia da fermo", "Reverse from rest"), txt("Tieni FRENO", "Hold BRAKE")],
      [txt("Rimetti in pista (+2 s)", "Reset to track (+2 s)"), "R"],
      [txt("Pausa", "Pause"), "Esc"],
      [txt("Gamepad · sterzo", "Gamepad · steering"), "LS"],
      [txt("Gas / freno", "Throttle / brake"), "RT", "LT"],
      [txt("Marcia su / giù", "Shift up / down"), "RB", "LB"],
    ];
    const multi = txt("Multigiocatore: da 2 a 12 piloti in una stanza privata con codice e link di invito. La gara non si mette in pausa; risultati online non entrano nei record personali.",
      "Multiplayer: 2 to 12 drivers in a private room with a code and an invite link. The race cannot be paused; online results do not count as personal bests.");
    show(
      txt("Comandi", "Controls"),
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
        '<p style="margin-top:16px">' + multi + '</p><p style="margin-top:16px">' + txt("Su touch usa i pedali e la striscia di sterzo: più il pollice è lontano dal centro, più sterzi. Passa da GAS a FRENO facendo scorrere il pollice. Scorri verso l’alto per ridurre la pressione sul pedale. Con l’accelerometro attivo nel menu, ruota il telefono come un volante: la posizione in cui lo tieni durante il conto alla rovescia, o quando riprendi dalla pausa, vale come sterzo dritto. In prova parti dai box. Il primo giro serve a prepararti. Prenota la sosta prima di lasciare Piazza Arringo e scegli le gomme appena entra il limitatore con 1, 2 o 3. Il tempo continua a scorrere. Dopo END 60 l’auto accelera da sola. Al termine del conto alla rovescia riprendi la guida alla fine della linea bianca. Con il degrado attivo, controlla la percentuale di gomma rimasta. Con i danni attivi, gli urti tolgono aderenza e velocità fino alla sosta, che ripara l’auto ma dura di più. Il DRS si apre con E o toccando il riquadro DRS, nelle due zone sui rettilinei: in gara, dopo il primo giro, serve meno di un secondo dall’auto davanti. La frenata chiude l’ala fino alla successiva linea bianca DRS. Alla chicane del Duomo l’ala si chiude anche se non freni. Con la pioggia resta chiuso. Con il cambio sequenziale attivo nel menu, cambi marcia tu: X o il tasto destro del mouse sale, Z o il tasto sinistro scende, e su touch usa le palette + e −. Il limitatore ferma l’auto in cima a ogni marcia. Una marcia troppo alta toglie spinta. Il cambio rifiuta una scalata che manda il motore fuori giri. A gas rilasciato il freno motore rallenta l’auto, di più nelle marce basse. La linea bianca fa parte della pista. Se esci con tutte e quattro le gomme, il giro viene annullato. In gara un vantaggio al rientro può costare un avviso, 2 o 5 secondi. Ogni terzo avviso costa 5 secondi. In qualifica puoi continuare con le stesse gomme dopo il picco di aderenza o prenotare i box per un set nuovo. Nelle vie di fuga asfaltate hai meno aderenza. Anche il riposizionamento annulla il giro. Con la gialla rallenta e non superare. La doppia gialla annulla il giro di qualifica. Verde indica pista libera. Con la blu lascia passare sul primo rettilineo utile. Con la rossa scegli le gomme per la ripartenza.", "On touchscreens use the pedals and the steering strip: the further your thumb is from the centre, the more you steer. Slide your thumb from GAS to BRAKE. Slide upwards to ease off either pedal. With tilt steering enabled on the menu, turn the phone like a wheel: the way you hold it during the countdown, or when you resume from a pause, is straight ahead. Time trials begin with an out lap from the pits. Request a stop before leaving Piazza Arringo and pick tyres when the limiter engages with 1, 2 or 3. The clock keeps running. The car accelerates automatically after END 60. Take control when the countdown ends at the end of the white line. With wear enabled, watch the tyre life indicator. With damage enabled, impacts cost grip and speed until a pit stop, which repairs the car but takes longer. Open the DRS with E or by tapping the DRS box in the two zones on the straights: in a race, after the first lap, you must be less than a second behind the car ahead. Braking closes the flap until the next white DRS line. The flap also closes at the cathedral chicane if you coast in. Rain keeps it closed. With the sequential gearbox enabled on the menu, you shift: X or the right mouse button shifts up, Z or the left button shifts down, and on touchscreens use the + and − paddles. The limiter holds the car at the top of each gear. A gear that is too high costs drive. The gearbox refuses a downshift that over-revs the engine. Off the throttle, engine braking slows the car, more in low gears. The white line is part of the track. Going beyond it with all four tyres invalidates the lap. Keeping an advantage in a race can cost a warning, 2 or 5 seconds. Every third warning costs 5 seconds. In qualifying, keep pushing past peak grip or request a fresh set. Paved run-offs have less grip. Resetting also invalidates the lap. Slow down and hold position under yellow. Double yellow deletes the qualifying lap. Green means track clear. Yield on the next safe straight under blue. Under red, select restart tyres.") + '</p><button class="subbtn" data-act="info">' +
        icon("info") +
        txt("Circuito e fonti", "Circuit and sources") + "</button>",
    );
  }
  function info() {
    show(
      txt("Il circuito", "The circuit"),
      '<p>Corso Vittorio Emanuele, Porta Tufilla, Lungotronto, centro storico, Porta Romana, Via Dino Angelini, Piazza Roma, Via XX Settembre e Piazza Arringo. ' + txt("Si torna su Corso Vittorio Emanuele per chiudere il giro di 3,53 km. L’ingresso ai box passa da Via Dante Alighieri e prosegue su Viale De Gasperi.", "The 3.53 km lap ends back on Corso Vittorio Emanuele. The pit lane runs from Via Dante Alighieri to Viale De Gasperi.") + '</p><p>' + txt("Pista immaginaria adattata alle corse. Raggi di curva, larghezze e pendenze sono stati regolarizzati. Le altezze mancanti e le facciate sono ricostruite. Il modello digitale del terreno ha una risoluzione di circa 30 m.", "This fictional circuit has been adapted for racing. Corner radii, widths and slopes have been adjusted. Façades and missing heights are estimates. The terrain model has a resolution of about 30 m.") + '</p><p><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors · ODbL 1.0</a><br><a href="geo/osm.json" download>' + txt("Geometrie urbane", "City geometry") + '</a> · <a href="geo/track.json" download>' + txt("Tracciato adattato", "Adapted track") + '</a></p><p>Contains modified Copernicus Sentinel data 2025.<br>Produced using Copernicus data and information funded by the European Union – EU-DEM layers.</p><p><a href="geo/credits.txt" target="_blank">' + txt("Fonti e rilievi", "Sources and elevation") + '</a> · <a href="vendor/three.LICENSE.txt" target="_blank">Three.js</a> · <a href="assets/fonts/OFL.txt" target="_blank">Barlow</a></p><p>' + txt("Monumenti da modelli 3D Warehouse di Giorgio S., Marco Scoccia e guido C., ridotti e adattati. Facciate lungo il percorso ricostruite da un rilievo a vista delle vie.", "Landmarks from 3D Warehouse models by Giorgio S., Marco Scoccia and guido C., reduced and adapted. Façades along the lap rebuilt from a visual survey of the streets.") + ' <a href="geo/credits.txt" target="_blank">' + txt("Elenco dei modelli", "List of models") + '</a></p><p>' + txt("Foto di riferimento per la copertina", "Cover reference photo") +
        ' · <a href="https://commons.wikimedia.org/wiki/File:Ascoli_Piceno_piazza_del_Popolo.PNG" target="_blank" rel="noopener">Ascoli Piceno, Piazza del Popolo</a> © ITASVE · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>. ' +
        txt("Copertina rielaborata con IA, distribuita con la stessa licenza.", "AI-assisted cover adaptation released under the same license.") + '</p>',
    );
  }
  function fmt(v) {
    if (!Number.isFinite(v)) return "–:––.–––";
    let n = Math.floor(v * 1000);
    return (
      Math.floor(n / 60000) +
      ":" +
      String(Math.floor(n / 1000) % 60).padStart(2, "0") +
      "." +
      String(n % 1000).padStart(3, "0")
    );
  }
  function matches(r) {
    return r.mode === cfg.mode && r.weather === (cfg.weather >= 2 ? cfg.weather : 0) && r.assist === cfg.assist &&
      (!cfg.mode || (r.laps === cfg.laps && r.wear === cfg.wear && r.qualifying === cfg.qualifying));
  }
  function personal() { return records.find(matches)?.time; }
  function record(time) {
    const idx = records.findIndex(matches);
    if (idx >= 0 && records[idx].time <= time) return false;
    const rec = { mode: cfg.mode, weather: cfg.weather >= 2 ? cfg.weather : 0, assist: cfg.assist, time,
      laps: cfg.laps, wear: cfg.wear, qualifying: cfg.qualifying };
    if (idx < 0) records.push(rec);
    else records[idx] = rec;
    save("times-ct27-v3", records);
    return true;
  }
  function recordList() {
    let rows = records.slice().sort((a, b) => a.mode - b.mode || a.time - b.time);
    show(
      txt("Record personali", "Personal bests"),
      rows.length
        ? rows
            .map(
              (r) =>
                '<div class="statline"><span>' +
                settings[0][2][r.mode][1] +
                (r.mode ? " · " + r.laps + txt(" giri", " laps") +
                  (r.wear ? txt(" · degrado", " · wear") : "") + (r.qualifying ? " · Q" : "") : "") +
                '<small class="muted">' +
                (r.weather === 3 ? txt("Variabile", "Variable") : r.weather === 2 ? settings[1][2][2][1] : txt("Asciutto", "Dry")) +
                " · " +
                settings[2][2][r.assist][1] +
                "</small></span><b>" +
                fmt(r.time) +
                "</b></div>",
            )
            .join("")
        : '<p>' + txt("Completa una prova a tempo o una gara per registrare il tuo primo risultato su questo dispositivo.", "Finish a time trial or race to save your first result on this device.") + '</p><div class="stack">' +
            action("start", txt("Scendi in pista", "Hit the track"), true) +
            "</div>",
    );
  }
  const getJSON = async (name) => {
    const res = await fetch("geo/" + name + ".json");
    if (!res.ok) throw Error(txt("Dati del circuito non disponibili", "Circuit data unavailable"));
    return res.json();
  };
  function track() {
    return getJSON("track").then((data) => {
      tr = AP.trackFrom(data);
      $("trackPos").max = tr.L;
      drawMap(false);
      return tr;
    });
  }
  let routePromise = track().catch(() => null);
  let mapLayer, mapKey;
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
    function road(path, stroke, width, from = 0, to = path.L) {
      c.beginPath();
      c.moveTo(...xy(path.at(from)));
      for (let i = Math.ceil(from / path.ds); i < path.n && path.nodes[i].s < to; i += 2)
        c.lineTo(...xy(path.nodes[i]));
      c.lineTo(...xy(path.at(to)));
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
    // Only the dots move every frame. Repaint the route when a sector changes colour.
    const colors = AP.sectors.map((_, i) => live && !(run.qualifying && i >= AP.qualifying.progress(run).sectors)
      ? run.sectorColor(i) : AP.sectorColors.neutral);
    const key = colors.join("/") + "/" + w + "/" + h;
    const screen = c;
    if (live) {
      AP.sectors.forEach((_, i) => {
        const label = $("split" + i), time = run.player.splits[i];
        const text = "S" + (i + 1) + "  " + (time == null ? "—" : time.toFixed(3));
        if (key !== mapKey) label.style.color = colors[i];
        if (text !== label.textContent) label.textContent = text;
      });
    }
    if (!live || key !== mapKey) {
      if (live) {
        mapLayer ??= document.createElement("canvas");
        mapLayer.width = w;
        mapLayer.height = h;
        c = mapLayer.getContext("2d");
        c.lineJoin = c.lineCap = "round";
        road(tr, "#101623cf", 14);
        road(tr.pit, "#6be4fd", 4);
        mapKey = key;
      }
      AP.sectors.forEach(({ start }, i) => road(tr, colors[i], live ? 8 : 7, start, AP.sectors[i + 1]?.start));
      for (const { start } of AP.sectors) dot(tr.at(start), 5, "#fff", "#101520");
      if (live) for (const s of AP.drsLines) {
        const p = tr.at(s), [x, y] = xy(p);
        c.beginPath();
        c.moveTo(x - p.dz * 11, y + p.dx * 11);
        c.lineTo(x + p.dz * 11, y - p.dx * 11);
        c.strokeStyle = "#ffffff";
        c.lineWidth = 5;
        c.stroke();
      }
      c = screen;
    }
    if (live) c.drawImage(mapLayer, 0, 0);
    if (live && run) {
      for (let b of run.rivals) if (!b.finish && !b.out) dot(run.sampleFor(b), 8, b.team.color, b.team.color === "#101116" ? "#ced3df" : "#101520");
      const replay = run.ghost;
      if (replay) dot(tr.at(replay.s), 9, "#79eeff", "#142531");
      dot(run.sample, 13, run.player.team.color, "#ffffff");
    } else {
      dot(tr.at(0), 11, "#ff352b", "#0b0c12");
    }
  }
  function loading(n, t, english) {
    $("loading").querySelector("progress").value = n;
    $("loadText").textContent = english ? txt(t, english) : t;
    return new Promise((r) => setTimeout(r, 15));
  }
  // One build at a time: a room race can be cancelled and restarted while the circuit loads.
  function init() {
    return (worldPromise ??= build().finally(() => { worldPromise = null; }));
  }
  // A failed or lost context can leave the canvas unusable on the next attempt.
  function freshCanvas() {
    const canvas = document.createElement("canvas");
    canvas.id = "world";
    $("world").replaceWith(canvas);
    bindWorld(canvas);
  }
  async function build() {
    if (world) return world;
    await loading(10, txt("Dati di Ascoli Piceno", "Loading Ascoli Piceno"));
    await routePromise;
    if (!tr) await track();
    const can = $("world");
    const gl = await AP.openGraphics(can);
    if (!gl) {
      freshCanvas();
      return null;
    }
    const [osm] = await Promise.all([getJSON("osm"), document.fonts.ready]);
    await loading(29, txt("Costruzione del paesaggio", "Building the landscape"));
    const terrain = new Image();
    terrain.src = "geo/satellite.jpg";
    const [land, , model, roofs] = await Promise.all([
      getJSON("land"), terrain.decode(), AP.model.load("geo/city.bin"), getJSON("roofs")
    ]);
    osm.roofs = roofs;
    world = await makeWorld(can, tr, osm, land, terrain, loading, model, gl);
    return world;
  }
  function message(txt, dur = 1400) {
    flash = txt;
    flashEnd = performance.now() + dur;
  }
  // The worst part in a set of broken parts of simulation/breakage.js.
  function brokenPart(parts) {
    const { bit, arms, shafts, wheels } = AP.breakage;
    return parts & wheels ? txt("Ruota persa", "Wheel lost")
      : parts & shafts ? txt("Semiasse rotto", "Broken drive shaft")
      : parts & arms ? txt("Sospensione rotta", "Broken suspension")
      : parts & bit.rearWing ? txt("Ala posteriore persa", "Rear wing lost")
      : parts & bit.nose ? txt("Muso e ala anteriore persi", "Nose and front wing lost")
      : parts & (bit.wingL | bit.wingR) ? txt("Ala anteriore rotta", "Broken front wing")
      : parts & (bit.endplateL | bit.endplateR) ? txt("Paratia dell’ala persa", "Wing endplate lost")
      : txt("Fondo danneggiato", "Damaged floor");
  }
  function release() {
    key = {};
    thumbs.clear();
    stripPointer = null;
    place(0);
    document.querySelectorAll(".held").forEach((e) => e.classList.remove("held"));
  }
  const { prepareAudio, quiet, tone, motor, radio, say, speaking } = AP.sound(cfg, () => state === "drive" || state === "retiring");
  const voices = AP.commentary.director({
    say,
    busy: speaking,
    wants: (channel) => cfg.audio && (channel === "tv" ? cfg.commentary : cfg.teamRadio),
    language: () => language,
  });
  async function launch(isTour, order = null) {
    if (state === "boot") return;
    if (modal.open) modal.close();
    release();
    quiet();
    if (!isTour) prepareAudio();
    cancelAnimationFrame(frameId);
    state = "boot";
    $("game").classList.remove("retired");
    $("retirement").hidden=true;
    $("loading").hidden = false;
    try {
      if (!await init()) {
        toMenu();
        graphicsRetry = { isTour, order };
        show(txt("3D non disponibile", "3D unavailable"),
          "<p>" + txt("Il gioco richiede WebGL. Chiudi le altre schede e riprova. Se il problema persiste, riavvia il browser o provane un altro.",
            "The game requires WebGL. Close other tabs and retry. If the problem persists, restart the browser or try another one.") +
          '</p><div class="stack">' + action("retry3D", txt("Riprova in 3D", "Retry 3D"), true) + "</div>");
        return;
      }
      await loading(96, txt("Griglia di partenza", "Starting grid"));
      $("menu").hidden = true;
      $("game").hidden = false;
      $("touch").hidden=false;
      $("race").hidden = isTour;
      $("explore").hidden = !isTour;
      if (isTour) {
        Object.assign(tour, { overview: true, pos: 0, radius: 195, azimuth: 0, elev: 0.72 });
        $("trackPos").value = 0;
        setFly(false);
        updateTour();
        world.render(tour, cfg);
      } else {
        run = new AP.Session(tr, cfg, order, order ? Object.fromEntries(run.cars.map(d=>[d.id,d.number])) : null);
        if (!cfg.mode) run.replay = get(ghostKey(), null);
        // No session frames or start lights until the grid choice is made.
        state = "grid";
        count = 0;
        flashEnd = 0;
        tools();
        hud();
        world.render({ run, count }, cfg);
      }
      $("loading").hidden = true;
      if (!isTour) return tyrePicker("grid");
      state = "tour";
      tick = performance.now();
      actStart = tick;
      frameId = requestAnimationFrame(frame);
    } catch (e) {
      console.error(e);
      toMenu();
      show(
        txt("Avvio interrotto", "Unable to start"),
        '<p id="reason"></p><div class="stack">' +
          action(isTour ? "tour" : "start", txt("Riprova", "Try again"), true) +
          "</div>",
      );
      $("reason").textContent = txt("Il circuito non si è caricato. ", "The circuit could not be loaded. ") + e.message;
    }
  }
  function benchCard() {
    show(txt("Prova prestazioni", "Performance test"),
      "<p>" + txt("Una gara di 30 secondi si guida da sola, poi il gioco misura quanto costa ogni opzione grafica. Dura circa un minuto.",
        "A 30-second race drives itself, then the game measures the cost of each graphics option. It takes about a minute.") + "</p><p>" +
      txt("Chiudi le altre app, togli il risparmio energetico e tieni questa scheda in primo piano.",
        "Close other apps, turn off power saving and keep this tab in the foreground.") +
      '</p><div class="stack">' + action("bench", txt("Avvia la prova", "Start the test"), true) + "</div>");
  }
  let benchReport = "", benching = false;
  async function bench() {
    if (state === "boot" || benching) return;
    benching = true;
    if (modal.open) modal.close();
    release();
    quiet();
    cancelAnimationFrame(frameId);
    state = "boot";
    $("loading").hidden = false;
    let awake = null, away = false;
    const leave = () => { away ||= document.hidden; };
    document.addEventListener("visibilitychange", leave);
    try {
      if (!await init()) throw Error(txt("Il gioco richiede WebGL.", "The game requires WebGL."));
      // A minute without touches can dim a phone. Only secure pages may prevent it.
      try { awake = await navigator.wakeLock.request("screen"); } catch {}
      $("game").classList.remove("retired");
      $("menu").hidden = $("loading").hidden = $("explore").hidden = $("retirement").hidden = $("touch").hidden = true;
      $("game").hidden = $("race").hidden = false;
      $("inTools").innerHTML = btn("menu", "x", txt("Interrompi la prova (Esc)", "Stop the test (Esc)"));
      state = "bench";
      count = -5;
      flashEnd = 0;
      world.scale(1);
      const label = (share) => {
        $("hint").textContent = txt("Prova in corso · ", "Testing · ") + Math.round(share * 100) + "%";
      };
      const result = await AP.bench.measure({
        tr, world,
        frame: () => new Promise((resolve) => requestAnimationFrame(resolve)),
        now: () => performance.now(),
        active: () => state === "bench" && !away,
        hud(race) { run = race; hud(); },
        progress: label,
      });
      if (state !== "bench") return;
      state = "end";
      quiet();
      if (!result) {
        show(txt("Prova interrotta", "Test interrupted"), "<p>" + txt("La scheda è finita in secondo piano e le misure non sono valide.",
          "The tab went to the background, so the measurements are not valid.") + '</p><div class="stack">' +
          action("bench", txt("Ripeti", "Run again"), true) + action("menu", txt("Menu principale", "Main menu")) + "</div>", "menu");
        return;
      }
      benchReport = AP.bench.report(result, AP.bench.device(world.renderer.getContext()), txt);
      const row = (name, value) => '<div class="statline"><span>' + name + "</span><b>" + value + "</b></div>";
      show(txt("Risultato", "Result"),
        '<div class="record">' + Math.round(result.lap.fps) + " FPS</div>" +
        row(txt("Momenti peggiori", "Worst moments"), Math.round(result.lap.low) + " FPS") +
        result.variants.map((v) => row(txt(v.it, v.en), v.ms.toFixed(1) + " ms")).join("") +
        '<textarea id="benchText" readonly rows="6"></textarea><div class="stack">' +
        action("benchCopy", txt("Copia il riepilogo", "Copy the summary"), true) + action("bench", txt("Ripeti", "Run again")) +
        action("menu", txt("Menu principale", "Main menu")) + "</div>", "menu");
      $("inside").querySelector("textarea").value = benchReport;
    } catch (e) {
      console.error(e);
      toMenu();
      show(txt("Prova non riuscita", "Test failed"), '<p></p><div class="stack">' +
        action("bench", txt("Riprova", "Try again"), true) + "</div>");
      $("inside").querySelector("p").textContent = e.message;
    } finally {
      document.removeEventListener("visibilitychange", leave);
      awake?.release();
      world?.scale(renderScale);
      benching = false;
    }
  }
  async function copyBench(button) {
    // The clipboard needs a secure page. Over plain HTTP select the text and copy that.
    try {
      await navigator.clipboard.writeText(benchReport);
    } catch {
      const text = $("inside").querySelector("textarea");
      text.focus();
      text.select();
      if (!document.execCommand("copy")) return;
    }
    button.textContent = txt("Copiato", "Copied");
  }
  // Let the actual crash, suspension and debris play out. Time is bounded
  // by the animation clock, independent of how many laps the grid has left.
  let retirementTime=0;
  function retire() {
    state="retiring";
    retirementTime=0;
    release();
    quiet();
    picking=null;
    if (modal.open) modal.close();
    $("game").classList.add("retired");
    $("race").hidden=true;
    $("retirement").hidden=false;
  }
  function endRace() {
    picking = null;
    state = "end";
    release();
    quiet(true);
    if (!run.player.out) voices.finish();
    tone(1050);
    // A room race has its own classification and never touches the personal records.
    if (online) return rooms.finished(run);
    if (run.qualifying) {
      show((run.player.out ? txt("Ritiro · P","Retired · P") : txt("Qualifiche · P", "Qualifying · P")) + run.position,
        standings() + '<div class="stack">' + action("grid", txt("Vai alla gara", "Start race"), true) +
        action("menu", txt("Menu principale", "Main menu")) + "</div>", "menu");
      return;
    }
    // The clock of a retired car stops with it, not with the rest of the field.
    const out = run.player.out, time = out ? run.player.retired + run.penalty : run.time;
    // A DNF has no corrected finish time. Do not fast-forward every
    // opponent through the remaining race on the UI thread.
    if (!out) run.classify();
    const pb = !out && record(time);
    show(
      out ? txt("Ritiro", "Retired") : txt("Arrivo · " + run.position + "° posto", "Finish · P" + run.position),
      '<div class="finish-ribbon">'+livery(run.player)+run.player.team.name+' · '+run.player.number+'</div>'+
      '<div class="over">' +
        (out ? brokenPart(run.player.broken) : pb ? txt("Nuovo record personale", "New personal best") : txt("Tempo finale", "Final time")) +
        '</div><div class="record">' +
        fmt(time) +
        "</div>" +
        run.lapTimes
          .map(
            (t, i) => '<div class="statline"><span>' + txt("Giro ", "Lap ") + (i + 1) + "</span><b>" + fmt(t) + "</b></div>",
          )
          .join("") +
        (run.penalty ? txt("<p>Inclusi " + run.penalty + " s di penalità.</p>", "<p>Includes a " + run.penalty + " s penalty.</p>") : "") +
        (out ? "" : standings()) +
        '<div class="stack">' +
        action("start", txt("Riprova", "Try again"), true) +
        action("menu", txt("Menu principale", "Main menu")) +
        "</div>",
      "menu",
    );
  }
  // The three steps of a room race: build the world, wait for the others, start on the server clock.
  async function prepare(link, race, order, players) {
    const ticket = ++boot;
    picking = null;
    if (modal.open) modal.close();
    release();
    quiet();
    cancelAnimationFrame(frameId);
    state = "boot";
    online = { link, go: null };
    $("loading").hidden = false;
    $("loadLeave").hidden = false;
    if (!await init()) throw new Error("WebGL unavailable");
    await loading(96, txt("Griglia di partenza", "Starting grid"));
    if (ticket !== boot) return null;
    $("menu").hidden = $("explore").hidden = true;
    $("game").hidden = $("race").hidden = $("board").hidden = $("touch").hidden = false;
    run = new AP.Session(tr, race, order, null, players);
    count = 5;
    flashEnd = 0;
    state = "wait";
    tools();
    hud();
    world.render({ run, count }, look());
    // Until the start signal. Whoever does not choose keeps the tyres that suit the weather.
    tyrePicker("grid");
    return run;
  }
  function waiting(text) {
    if (state === "wait" && text) loading(100, text);
  }
  function begin(go) {
    online.go = go;
    count = (go - online.link.now()) / 1000;
    $("loading").hidden = $("loadLeave").hidden = true;
    state = "drive";
    tick = actStart = performance.now();
    frameId = requestAnimationFrame(frame);
  }
  // The room ended the race before the own car did.
  function halt() {
    if (state === "boot" || state === "wait") return toMenu();
    if (state !== "drive") return;
    picking = null;
    state = "end";
    cancelAnimationFrame(frameId);
    release();
    quiet();
  }
  // The room decides the weather of its race. The camera stays personal.
  const look = () => (online ? { ...run.cfg, camera: cfg.camera } : cfg);
  function raceMenu() {
    release();
    show(
      txt("Gara in corso", "Race on"),
      "<p>" + txt("Le altre auto non si fermano.", "The other cars do not stop.") + '</p><div class="stack">' +
        action("resume", txt("Riprendi", "Resume"), true) +
        (!run.pitPilot ? action("reset", txt("Rimetti in pista (+2 s)", "Reset to track (+2 s)")) : "") +
        action("mpRetire", txt("Abbandona la gara", "Retire from the race")) +
        "</div>",
      "resume",
    );
  }
  function toMenu() {
    graphicsRetry = null;
    picking = null;
    cancelAnimationFrame(frameId);
    boot++;
    online = null;
    $("loadLeave").hidden = $("board").hidden = $("netWarn").hidden = true;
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
    if (state !== "drive" || picking) return;
    if (online) return raceMenu();
    state = "pause";
    release();
    quiet();
    cancelAnimationFrame(frameId);
    pauseMenu();
  }
  function pauseMenu() {
    show(
      txt("Pausa", "Pause"),
      "<p>" +
        tr.street(run.player.s) +
        " · " +
        fmt(run.time) +
        '</p><div class="stack">' +
        action("resume", txt("Riprendi", "Resume"), true) +
        (!run.pitPilot ? action("reset", txt("Rimetti in pista (+2 s)", "Reset to track (+2 s)")) : "") +
        action("settings", icon("wrench") + txt("Impostazioni", "Settings")) +
        action("start", txt("Ricomincia", "Restart")) +
        action("menu", txt("Menu principale", "Main menu")) +
        "</div>",
      "resume",
    );
  }
  function resume() {
    if (online && state === "drive") {
      modal.close();
      recentre = true;
      return;
    }
    if (state !== "pause") return;
    modal.close();
    state = "drive";
    recentre = true;
    tick = performance.now();
    frameId = requestAnimationFrame(frame);
  }
  function drs() {
    if (state !== "drive") return;
    if (!run.player.drs) message(txt("DRS non disponibile", "DRS not available"));
    run.toggleDrs();
  }
  function shift(direction) {
    if (state !== "drive" || !cfg.gearbox || count > 0) return;
    const p = run.player;
    if (!run.shift(direction) && direction < 0 && p.gear > 1 && !run.pitPilot) message(txt("Giri troppo alti", "Revs too high"));
  }
  function pit() {
    if (state !== "drive" || picking) return;
    if (run.race && run.lap === run.laps) {
      message(txt("Box chiusi nell’ultimo giro", "Pits closed on the last lap"));
      return;
    }
    if (run.red || run.player.pit >= 0 || run.player.retired != null) return;
    if (run.player.s >= 0 && mod(run.player.s, tr.L) >= tr.entry) {
      message(txt("Ingresso già superato", "Pit entry already passed"));
      return;
    }
    run.pitRequest = !run.pitRequest;
    radio(run.pitRequest);
    document.querySelector("[data-act=pit]").setAttribute("aria-pressed", run.pitRequest);
    message(run.pitRequest ? txt("Sosta prenotata", "Pit stop requested") : txt("Sosta annullata", "Pit stop cancelled"));
  }
  function setFly(x) {
    fly = x;
    $("fly").textContent = fly ? txt("Ferma", "Stop") : txt("Sorvola", "Fly over");
  }
  function updateTour() {
    const p = tr.at(tour.pos);
    let place = tr.street(tour.pos);
    if (tour.pos >= 270 && tour.pos <= 305) place = "Ponte Maggiore";
    if (tour.pos >= 1015 && tour.pos <= 1045) place = "Ponte Vecchio · Porta Tufilla";
    if (tour.pos >= 1065 && tour.pos <= 1100) place = "Ponte Nuovo · Porta Tufilla";
    if (tour.pos >= 1125 && tour.pos <= 1155) place = "Porta Tufilla";
    if (tour.pos >= 1300 && tour.pos <= 1358) place = "Santa Maria Intervineas";
    if (tour.pos >= 3268 && tour.pos <= 3327)
      place = txt("Battistero e Duomo", "Baptistery and Cathedral");
    $("landmark").textContent = tour.overview ? "Ascoli Piceno" : place;
    $("distance").textContent = km(tour.pos) + " / " + km(tr.L) + " km";
    $("elevation").textContent = tour.overview
      ? txt("Pista rossa · Box azzurri", "Track in red · Pit lane in blue")
      : Math.round(p.y) + txt(" m s.l.m.", " m above sea level");
    if (fly) $("trackPos").value = tour.pos;
    document.querySelector("[data-act=overview]").textContent = tour.overview ? txt("Da vicino", "Close up") : txt("Vista aerea", "Overview");
  }
  function camera() {
    cfg.camera = (cfg.camera + 1) % 3;
    save("game", cfg);
    message([txt("Inseguimento", "Chase"), txt("A bordo", "Cockpit"), txt("Inseguimento alto", "High chase")][cfg.camera]);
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
  // Closing goes one step back: to the panel, then to the pause menu it was opened from.
  function leavePanel() {
    if (back) settingsPanel();
    else if (!panel) return false;
    else {
      panel = false;
      if (state === "pause") pauseMenu();
      else modal.close();
    }
    return true;
  }
  function closePanel() {
    if (!picking && leavePanel()) return;
    graphicsRetry = null;
    if (picking) {
      if (picking === "grid" && online) selectTyre(run.player.compound);
      else if (picking === "grid") toMenu();
      return;
    }
    if (rooms.dismiss()) return;
    if (state === "pause" || (online && state === "drive")) resume();
    else if (state === "end") toMenu();
    else modal.close();
  }
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-act]");
    if (!b) return;
    const a = b.dataset.act;
    if (settings.some((r) => r[0] === a)) return options(a);
    if (a.startsWith("mp")) return rooms.act(a, b);
    switch (a) {
      case "language":
        language = txt("en", "it");
        save("language", language);
        translatePage();
        settings = sessionSettings();
        tools();
        if (!panel) $("language").focus();
        break;
      case "settings":
        settingsPanel();
        break;
      case "car":
        carPicker();
        break;
      case "damage":
        options(a, damageSetting());
        break;
      case "sensitivity":
        options(a, sensitivitySetting());
        break;
      case "laps":
        show(txt("Giri di gara", "Race laps"),
          '<div class="statline"><label for="lapsInput">' + txt("Giri (1–12)", "Laps (1–12)") +
          '</label><input id="lapsInput" type="number" inputmode="numeric" min="1" max="12" value="' +
          cfg.laps + '"></div><div class="stack">' + action("setLaps", "OK", true) + '</div>');
        $("lapsInput").select();
        break;
      case "setDriver":
        cfg.car=Number($("inside").querySelector("input[name=squad]:checked").value);
        cfg.number=AP.raceNumber($("raceNumber").value);
        save("game",cfg);
        setup();
        closePanel();
        break;
      case "setLaps":
        cfg.laps = AP.raceLaps($("lapsInput").value || cfg.laps);
        save("game", cfg);
        setup();
        modal.close();
        break;
      case "lapStep":
        cfg.laps = AP.raceLaps(cfg.laps + Number(b.dataset.val));
        save("game", cfg);
        setup();
        break;
      case "tilt":
        // iOS asks for the sensor permission, and only inside a tap.
        if (!cfg.tilt && typeof DeviceOrientationEvent.requestPermission === "function" &&
          (await DeviceOrientationEvent.requestPermission().catch(() => "denied")) !== "granted") {
          show(txt("Accelerometro", "Tilt steering"),
            txt("<p>Il browser non consente l’accesso all’accelerometro.</p>", "<p>Your browser does not allow access to the motion sensor.</p>"));
          break;
        }
      // falls through
      case "wear":
      case "qualifying":
      case "commentary":
      case "teamRadio":
        cfg[a] = !cfg[a];
        save("game", cfg);
        setup();
        break;
      case "gearbox":
        cfg.gearbox = +!cfg.gearbox;
        cfg.gearsByMode[cfg.assist] = cfg.gearbox;
        save("game", cfg);
        setup();
        break;
      case "tyre":
        selectTyre(Number(b.dataset.val));
        break;
      case "grid":
        launch(false, run.order().map((d) => d.id));
        break;
      case "choice":
        cfg[b.dataset.keyname] = Number(b.dataset.val);
        if (b.dataset.keyname === "assist") cfg.gearbox = cfg.gearsByMode[cfg.assist] ?? +(cfg.assist === 2);
        if (!cfg.mode && cfg.weather === 3) cfg.weather = 0;
        settings = sessionSettings();
        save("game", cfg);
        tools();
        if (!panel) modal.close();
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
            txt("Schermo intero", "Full screen"),
            txt("<p>Il browser ha bloccato lo schermo intero. Apri il gioco in una scheda dedicata oppure usa il comando del browser.</p>", "<p>Your browser blocked full screen. Open the game in a separate tab or use the browser’s full-screen control.</p>"),
          );
        }
        break;
      case "retry3D": {
        if (!graphicsRetry) break;
        const { isTour, order } = graphicsRetry;
        graphicsRetry = null;
        launch(isTour, order);
        break;
      }
      case "start":
        launch(false);
        break;
      case "bench":
        bench();
        break;
      case "benchCopy":
        copyBench(b);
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
        if (!e.detail) pit();
        break;
      case "drs":
        if (!e.detail) drs();
        break;
      case "upshift":
      case "downshift":
        if (!e.detail) shift(a === "upshift" ? 1 : -1);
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
  // Secondary touches may never generate a click while another finger holds GAS.
  // Handle all pointers immediately and keep click for keyboard/assistive activation.
  document.addEventListener("pointerdown", (e) => {
    const act = e.button === 0 && (e.target.closest("[data-act=pit]") ? pit : e.target.closest("[data-act=drs]") ? drs :
      e.target.closest("[data-act=upshift]") ? () => shift(1) : e.target.closest("[data-act=downshift]") && (() => shift(-1)));
    if (!act || !driving()) return;
    e.preventDefault();
    act();
  });
  modal.addEventListener("cancel", (e) => {
    e.preventDefault();
    closePanel();
  });
  modal.addEventListener("close", () => rooms.reopen());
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
    if (picking && /^Digit[123]$/.test(e.code) && !e.repeat) {
      selectTyre(Number(e.code.slice(-1))-1);
      return;
    }
    if (modal.open) return;
    if (state === "menu" && e.code === "Enter" && document.activeElement.tagName !== "BUTTON") {
      e.preventDefault();
      launch(false);
      return;
    }
    if ((state === "tour" || state === "bench") && e.code === "Escape") return toMenu();
    if (state !== "drive") return;
    if (e.code === "ShiftLeft" || e.code === "ShiftRight") key.pressure=key.throttle=0.55;
    if (keys[e.code]) {
      e.preventDefault();
      key[keys[e.code]] = true;
      return;
    }
    if (e.repeat) return;
    if (e.code === "Escape" || e.code === "KeyP") {
      // Otherwise the browser applies the same Escape to the dialog that just opened.
      e.preventDefault();
      pause();
    }
    if (e.code === "KeyC") camera();
    if (e.code === "KeyB" && !e.repeat) pit();
    if (e.code === "KeyE") drs();
    if (e.code === "KeyX") shift(1);
    if (e.code === "KeyZ") shift(-1);
    if (e.code === "KeyM") toggleAudio();
    if (e.code === "KeyR" && count <= 0 && !run.red && !run.pitPilot && run.player.retired == null) {
      run.resetRoad();
      message(txt("Riposizionamento · +2 s", "Reset · +2 s"));
    }
  });
  addEventListener("keyup", (e) => {
    if (e.code === "ShiftLeft" || e.code === "ShiftRight") key.pressure=key.throttle=1;
    if (keys[e.code]) key[keys[e.code]] = false;
  });
  // The way the driver holds the phone during the countdown, or on resuming, is straight ahead.
  let sensed = 0;
  addEventListener("deviceorientation", (e) => {
    if (state !== "drive" || !cfg.tilt || !tiltable || !Number.isFinite(e.beta) || !Number.isFinite(e.gamma)) return;
    sensor.sample(e.beta, e.gamma, screen.orientation?.angle ?? window.orientation ?? 0, recentre ? 0 : (e.timeStamp - sensed) / 1000);
    sensed = e.timeStamp;
    if (count > 0 || recentre) sensor.centre();
    recentre = false;
    key.tilt = sensor.steer(cfg.sensitivity);
    place(key.tilt);
  });
  function interrupt() {
    release();
    if (!online) pause();
  }
  addEventListener("blur", interrupt);
  addEventListener("pagehide", interrupt);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) interrupt();
  });

  // One owner for steering, independent contacts on the sliding pedals.
  // Touch identifiers and numeric Pointer IDs are separate namespaces.
  const game = $("game"), strip = $("strip"), knob = strip.firstElementChild;
  const pedalKeys = [...document.querySelectorAll("[data-key]")], thumbs = new Map();
  let stripPointer = null;
  const place = (at) => (knob.style.left = "calc(50% + " + at + " * (50% - 15px))");
  const driving = () => state === "drive" && !picking && !modal.open;
  function steerThumb(x) {
    const r = strip.getBoundingClientRect();
    if (!r.width) return;
    const offset = clamp(((x - r.left) / r.width) * 2 - 1, -1, 1);
    key.tilt = AP.strip(offset);
    place(offset);
  }
  function syncPedals() {
    for (const b of pedalKeys) {
      let amount = 0;
      for (const press of thumbs.values()) {
        if (press.pedal === b) amount = Math.max(amount, press.amount);
      }
      key[b.dataset.key === "go" ? "throttle" : "pressure"] = amount || 1;
      key[b.dataset.key] = amount > 0;
      b.classList.toggle("held", amount > 0);
    }
  }
  function hold(id, el, e) {
    if (el === strip) {
      if (stripPointer !== null) return;
      stripPointer = id;
      strip.classList.add("held");
      steerThumb(e.clientX);
    } else {
      thumbs.set(id, {pedal: el, y: e.clientY, amount: 1});
      syncPedals();
    }
  }
  function move(id, e) {
    if (id === stripPointer) return steerThumb(e.clientX);
    const press = thumbs.get(id);
    if (!press) return;
    for (const b of pedalKeys) {
      if (b === press.pedal) continue;
      const r = b.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right) return hold(id, b, e);
    }
    press.amount = clamp(1 + (e.clientY - press.y) / clamp(innerHeight * 0.23, 72, 112), 0.05, 1);
    syncPedals();
  }
  function lift(id) {
    if (thumbs.delete(id)) syncPedals();
    if (id !== stripPointer) return;
    stripPointer = null;
    // Still an analog input: the car keeps its countersteer.
    key.tilt = 0;
    strip.classList.remove("held");
    place(0);
  }

  // Native Touch events retain the original target outside its bounds. The
  // live finger list also lets us recover if the OS swallowed an earlier end.
  const nativeTouch = "ontouchstart" in window;
  if (nativeTouch) {
    const finger = touch => "touch-" + touch.identifier;
    const target = touch => touch.target.nodeType === 3 ? touch.target.parentElement : touch.target;
    function reconcile(e) {
      if (!thumbs.size && stripPointer === null) return;
      const active = new Set(Array.from(e.touches, finger));
      if (typeof stripPointer === "string" && !active.has(stripPointer)) lift(stripPointer);
      for (const id of thumbs.keys()) if (typeof id === "string" && !active.has(id)) lift(id);
    }
    game.addEventListener("touchstart", e => {
      if (!driving()) return;
      reconcile(e);
      if (e.cancelable) e.preventDefault();
      for (const touch of e.changedTouches) {
        // The OS may reuse the ID of an interrupted contact immediately.
        const id = finger(touch);
        lift(id);
        const el = target(touch)?.closest("#strip, [data-key]");
        if (el) hold(id, el, touch);
      }
    }, {passive: false});
    game.addEventListener("touchmove", e => {
      if (!driving()) return;
      if (e.cancelable) e.preventDefault();
      for (const touch of e.changedTouches) move(finger(touch), touch);
    }, {passive: false});
    // A second finger may not generate a click. Activate the toolbar only
    // when the finger lifts over the same button, never on a cancelled tap.
    game.addEventListener("touchend", e => {
      if (!driving()) return;
      for (const touch of e.changedTouches) {
        const button = target(touch)?.closest("#inTools .round");
        if (button && button.contains(document.elementFromPoint(touch.clientX, touch.clientY))) {
          if (e.cancelable) e.preventDefault();
          button.click();
        }
      }
    }, {passive: false});
    for (const name of ["touchend", "touchcancel"]) {
      addEventListener(name, reconcile, {capture: true, passive: true});
    }
  }

  // Mouse, pen and browsers exposing Pointer Events alone. Window listeners
  // also cover capture failures when the pointer leaves the original button.
  for (const el of [...pedalKeys, strip]) {
    el.onpointerdown = e => {
      if (!driving() || e.button !== 0 || (nativeTouch && e.pointerType === "touch")) return;
      e.preventDefault();
      hold(e.pointerId, el, e);
      try { el.setPointerCapture(e.pointerId); } catch { /* The pointer may already be gone. */ }
    };
    el.onlostpointercapture = e => lift(e.pointerId);
  }
  addEventListener("pointermove", e => move(e.pointerId, e), true);
  for (const name of ["pointerup", "pointercancel"]) addEventListener(name, e => lift(e.pointerId), true);
  for (const name of ["selectstart", "dragstart", "contextmenu", "gesturestart"]) {
    game.addEventListener(name, e => {
      if (driving() && e.cancelable) e.preventDefault();
    }, {passive: false});
  }
  $("trackPos").oninput = (e) => {
    setFly(false);
    tour.overview = false;
    tour.pos = +e.target.value;
    updateTour();
  };
  let drag = null;
  bindWorld($("world"));
  function bindWorld(canvas) {
    // With the sequential gearbox the mouse shifts: right button up, left button down.
    canvas.onpointerdown = (e) => {
      if (state === "drive" && cfg.gearbox && e.pointerType === "mouse" && (e.button === 0 || e.button === 2)) {
        e.preventDefault();
        shift(e.button ? 1 : -1);
      }
      if (state !== "tour") return;
      canvas.setPointerCapture(e.pointerId);
      drag = [e.clientX, e.clientY];
      setFly(false);
    };
    canvas.onpointermove = (e) => {
      if (!drag || state !== "tour") return;
      tour.azimuth -= (e.clientX - drag[0]) * 0.009;
      tour.elev = clamp(tour.elev + (e.clientY - drag[1]) * 0.007, 0.23, 1.51);
      drag = [e.clientX, e.clientY];
    };
    canvas.onpointerup = canvas.onlostpointercapture = () => (drag = null);
    canvas.onwheel = (e) => {
      if (state !== "tour") return;
      e.preventDefault();
      tour.overview = false;
      tour.radius = clamp(tour.radius * Math.exp(e.deltaY * 0.0011), 44, 690);
      updateTour();
    };
  }
  let tele = {};
  // Show the actual demand after automatic braking and throttle cuts.
  const pedal = { gas: 0, brake: 0 };
  function pedals(dt) {
    const f = 1 - Math.exp(-dt * 9),
      p = run.player;
    pedal.gas = lerp(pedal.gas, p.throttle, f);
    pedal.brake = lerp(pedal.brake, run.onLimiter ? +p.brakes : p.pressure, f);
  }
  const qualifyingCard = AP.qualifying.card(txt, fmt);
  const timingTower = AP.tower.board(txt, fmt);
  function hud() {
    let p = run.player,
      s = run.sample,
      speed = Math.round(Math.hypot(p.v-p.reverse,p.vy) * 3.6);
    const rpm = Math.min(1,run.revs(p)+0.24*p.wheelspin);
    $("rev").firstElementChild.style.clipPath = "inset(0 " + (100 - (Math.round(rpm * 15) / 15) * 100) + "% 0 0)";
    $("rpm").textContent = String(Math.round(80 + rpm * 160) * 50).replace(/(\d{3})$/, " $1");
    $("kmh").textContent = speed;
    $("gear").textContent = p.reverse ? "R" : p.gear;
    if (diagnostics) {
      const row = $("physics");
      row.hidden = false;
      row.textContent = "δ " + (p.delta*180/Math.PI).toFixed(1) + "°  vy " + p.vy.toFixed(1) +
        " m/s  ω " + p.yawRate.toFixed(2) + " rad/s  grip ×" + run.grip(p).toFixed(2) +
        (p.abs ? " ABS" : "") + (p.tc ? " TC" : "") + (p.esc ? " ESC" : "");
    }
    $("gas").style.strokeDasharray = Math.round(pedal.gas * 100) + " 100";
    $("brake").style.strokeDasharray = Math.round(pedal.brake * 100) + " 100";
    // Body accelerations include tyre sideslip, even with no heading change.
    if (tele.run !== run) tele = { run, lat: 0, lon: 0, t: 0 };
    const f = 1 - Math.exp(-(run.t-tele.t)*9);
    tele.lat = lerp(tele.lat, clamp(p.ay/9.81,-3,3), f);
    tele.lon = lerp(tele.lon, clamp(p.ax/9.81,-3,3), f);
    tele.t = run.t;
    // The dot shows the force on the driver: up under braking, left in a right-hand bend.
    const reach = 50 / Math.max(3, Math.hypot(tele.lat, tele.lon));
    $("gdot").style.left = 50 - tele.lat * reach + "%";
    $("gdot").style.top = 50 + tele.lon * reach + "%";
    $("glat").textContent = Math.abs(tele.lat).toFixed(1);
    $("glon").textContent = (Math.round(tele.lon * 10) / 10 || 0).toFixed(1);
    $("drs").classList.toggle("ready", p.drs === 1);
    $("drs").classList.toggle("open", p.drs === 2);
    $("drs").setAttribute("aria-pressed", p.drs === 2);
    const ready = p.drs === 1 && p.v > 20;
    if (ready && !tele.ready) {
      tone(880);
      if (!tele.told)
        message(
          matchMedia("(pointer:coarse)").matches
            ? txt("DRS disponibile · tocca DRS", "DRS available · tap DRS")
            : txt("DRS disponibile · premi E", "DRS available · press E"),
          2200,
        );
      tele.told = true;
    }
    tele.ready = ready;
    $("gapBox").hidden = run.t >= run.gapUntil;
    if (!$("gapBox").hidden) $("gap").textContent = "+" + run.sectorGap.toFixed(3) + " s";
    $("quali").hidden = !run.qualifying;
    $("splits").hidden = run.qualifying;
    // A room keeps its own standings, with the names of the drivers and the ping.
    const tower = run.race && !online;
    $("tower").hidden = !tower;
    $("timing").hidden = (run.qualifying || tower) && !fps && !diagnostics;
    if (run.qualifying) qualifyingCard(run);
    if (tower) timingTower(run);
    const elapsed = run.time - run.lapStart;
    $("clock").textContent = fmt(run.qualifying ? Math.max(0,600 - run.t) : run.race ? run.time : elapsed);
    $("lap").textContent = (p.outLap ? "OUT LAP" : run.qualifying ? (run.t>=600 ? txt("ULTIMO GIRO","FINAL LAP") : "Q" + (p.completed+1)) :
      txt("GIRO ", "LAP ") + run.lap + (run.race ? "/" + run.laps : " / ∞")) +
      (run.cfg.mode ? "  ·  P" + run.position + "/" + run.cars.length : "");
    $("best").textContent = run.race ? txt("Giro  ", "Lap  ") + fmt(elapsed)
      : txt("Record  ", "Best  ") + fmt(run.qualifying ? p.best : personal());
    const tyre = AP.tyres[p.compound];
    const life = Math.ceil(100 * clamp(1 - run.tyreAge(p) / (run.qualifying ? tyre.peak : tyre.life), 0, 1));
    const condition = run.qualifying ? (life ? " " + txt("PICCO ","PEAK ") + life + "%" : " " + txt("IN CALO","FADING"))
      : run.wear ? " " + life + "%" : "";
    $("tyres").textContent = tyre.code + condition +
      (p.esc ? " ESC" : p.abs ? " ABS" : p.tc ? " TC" : p.lockup>0.3 ? " LOCK" : p.wheelspin>0.32 ? " SLIP" : " "+Math.round(p.heat)+"°");
    $("tyres").style.color = tyre.color;
    $("tyres").classList.toggle("worn", life <= 20);
    $("tyreBar").hidden = !run.wear && !run.qualifying;
    $("tyreBar").firstElementChild.style.background = tyre.color;
    $("tyreBar").firstElementChild.style.width = life + "%";
    $("damage").hidden = !run.damage;
    $("damage").textContent = txt("Danni ", "Damage ") + Math.round(p.damage * 100) + "%";
    $("damage").classList.toggle("worn", p.damage > 0.5);
    $("street").textContent =
      p.pit >= 0 ? (p.pit < 96 ? "Via Dante Alighieri" : "Viale De Gasperi") : tr.street(p.s);
    $("sector").textContent =
      km(mod(Math.max(0, p.s), tr.L)) +
      " KM   /   " +
      Math.round(s.y) +
      " M";
    const exitCount=run.exitCountdown;
    $("count").textContent = state === "grid" || (online && count > 3) ? "" : exitCount || (count > 0 ? Math.min(3, Math.ceil(count)) : count > -0.77 ? txt("VIA!", "GO!") : "");
    $("hint").textContent = state === "grid" ? "" :
      performance.now() < flashEnd
        ? flash
        : count > 0 || (p.s < 3 && run.t < 6)
          ? matchMedia("(pointer:coarse)").matches
            ? cfg.tilt && tiltable && count > 0 ? txt("Telefono fermo: così vai dritto", "Hold steady: this is straight ahead")
              : txt("Tieni premuto GAS", "Hold GAS")
            : txt("W o ↑ per accelerare", "Press W or ↑ to accelerate")
          : "";
    let warn = "",
      danger = false;
    if (p.pit >= 0) {
      warn = run.pitTime > 0
        ? txt("Sosta  ·  ", "Pit stop  ·  ") + run.pitTime.toFixed(1) + " s"
        : p.waiting ? txt("Attendi · corsia occupata","Hold · traffic")
        : p.pit < AP.pitRules.start ? txt("Ingresso box","Pit entry")
        : run.onLimiter ? "BOX  ·  60 km/h" : exitCount ? txt("Preparati a guidare","Prepare to drive")
        : txt("Uscita automatica","Automatic exit");
    } else if (run.t-run.handOverAt < 1.1) {
      warn = txt("Guida tu", "Take control");
    } else if (run.pitRequest && p.s >= 0 && tr.entry - mod(p.s, tr.L) < 330) {
      warn = txt("Ingresso automatico ai box", "Automatic pit entry");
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
      const cap = run.speedLimit[s.i]*Math.sqrt(run.grip(p));
      if (dist < 1e4) {
        danger = p.v > cap * 1.03;
        warn =
          (danger ? txt("FRENA  ·  ", "BRAKE  ·  ") : "") +
          (k > 0 ? txt("Destra", "Right") : txt("Sinistra", "Left")) +
          "  " +
          Math.ceil(dist / 5) * 5 +
          " m";
      }
      if (run.hit > 0.4) {
        warn = txt("Contatto", "Contact");
        danger = true;
      }
    }
    if (p.retired != null) {
      warn = txt("Ritiro · ", "Retired · ") + brokenPart(p.broken);
      danger = true;
    } else if (run.t - run.lastCut < 2.2) {
      const result = run.cutResult;
      warn = txt("Giro annullato", "Lap invalid");
      if (result?.seconds) warn += " · +" + result.seconds + " s";
      else if (result?.warning) warn += txt(" · Avviso ", " · Warning ") + run.warnings%3 + "/3";
      else if (result) warn += txt(" · Nessuna penalità"," · No penalty");
      danger = true;
    }
    const flag=run.flag;
    if (flag==="red") {
      warn=run.qualifying ? txt("Rossa · Rientro ai box","Red · Back to pits") : txt("Rossa · Ripartenza","Red · Restart");
      $("count").textContent=run.red.staged ? Math.ceil(run.red.remaining) : "";
      $("hint").textContent=run.red.staged ? txt("Preparati","Get ready") : "";
    } else if (flag==="yellow") {
      warn=p.yellow===2 ? txt("Doppia gialla · Rallenta","Double yellow · Slow down") :
        txt("Gialla · Vietato superare","Yellow · No passing");
    } else if (flag==="blue") {
      warn=txt("Blu · Lascia passare","Blue · Let through");
    } else if (flag==="green") warn=txt("Verde · Pista libera","Green · Track clear");
    if (flag && flag!=="red" && run.t-run.flagPenalty<2.5) $("hint").textContent=txt("Penalità +5 s","Penalty +5 s");
    $("notice").setAttribute("data-flag",flag);
    $("notice").textContent = warn;
    $("notice").classList.toggle("danger", danger);
    const bp = document.querySelector("[data-act=pit]");
    if (bp) bp.setAttribute("aria-pressed", run.pitRequest || p.pit >= 0);
    motor(p, !run.cfg.gearbox || run.pitPilot, Math.min(1, p.v/10) *
      clamp((Math.max(Math.abs(p.slipF),Math.abs(p.slipR))-0.07)*5 + p.wheelspin+p.lockup,0,1));
    drawMap(true);
    if (online) rooms.hud();
  }
  function wetFx(t) {
    const can = $("weather"),
      c = can.getContext("2d");
    if (state !== "drive" || !run?.rain) {
      if (can.width > 2) can.width = 1;
      return;
    }
    if (can.width !== innerWidth || can.height !== innerHeight) {
      can.width = innerWidth;
      can.height = innerHeight;
    }
    c.clearRect(0, 0, can.width, can.height);
    c.lineWidth = 1;
    c.globalAlpha = Math.min(1, run.rain * 2);
    c.strokeStyle = "#e7f2ff58";
    c.beginPath();
    for (let i = 0; i < 170 * run.rain; i++) {
      let x = mod(i * 719.9 - t * 0.21, can.width),
        y = (i * 67.3 + t * (0.49 + (i % 5) * 0.25)) % can.height;
      c.moveTo(x, y);
      c.lineTo(x - 3 + (x - innerWidth / 2) * run.player.v * 0.00018, y + 13 + (i % 8));
    }
    c.stroke();
  }
  const rooms = AP.lobby({ $, txt, show, modal, cfg, get, save, action, fmt, livery, toMenu,
    prepare, waiting, begin, halt, sound: prepareAudio,
    driving: () => state === "drive" || state === "flag", cooling: () => state === "flag", brokenPart, idle: () => state === "menu" });
  function frame(now) {
    if (state !== "drive" && state !== "tour" && state !== "flag" && state !== "retiring") return;
    const dt = clamp((now - tick) / 1000, 0.0001, 0.15);
    if (fps) {
      fps.n++;
      fps.ms += now - tick;
      if (fps.ms >= 1000) {
        $("fps").hidden = false;
        $("fps").textContent = Math.round((fps.n * 1000) / fps.ms) + " FPS";
        fps.n = fps.ms = 0;
      }
    }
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
    } else if (state==="retiring") {
      const previous=retirementTime;
      retirementTime+=dt;
      if (previous<0.55 && retirementTime>=0.55) radio("retired");
      run.frame(dt*0.24, step=>run.step(step,{}));
      world.render({run,count},cfg);
      wetFx(now);
      if (retirementTime>=3.6) {
        run.player.out=true;
        $("retirement").hidden=true;
        endRace();
        return;
      }
    } else if (state==="flag") {
      if (online) {
        run.sync((online.link.now() - online.go) / 1000);
        online.link.pump();
      }
      const done=run.coolDown(dt);
      voices.update(run,dt);
      world.render({run,count},look());
      wetFx(now);
      hud();
      $("hint").textContent="";
      $("notice").setAttribute("data-flag","");
      $("notice").textContent=txt("Bandiera a scacchi","Chequered flag");
      $("notice").classList.remove("danger");
      if (done) {
        endRace();
        return;
      }
    } else {
      const prev = count;
      if (online) {
        count = (online.go - online.link.now()) / 1000;
        run.sync(-count);
      } else count -= dt;
      if (Math.ceil(prev) !== Math.ceil(count) && count > -1 && prev < 3.1) tone(count <= 0 ? 970 : 495);
      if (count <= 0) {
        if (picking === "grid") selectTyre(run.player.compound);
        let pad;
        try {
          pad = window.navigator?.getGamepads?.().find(p => p?.mapping === "standard");
        } catch { /* Embedded browsers can deny gamepad access. */ }
        const controls = padInput(picking ? null : pad,key,shift);
        run.frame(Math.min(dt, -count), step => {
          const lap = run.lapTimes.length;
          run.step(step, controls);
          if (run.red) {
            if (run.red.staged && picking) {
              picking=null;
              modal.close();
              release();
            } else if (!run.red.staged && !run.red.offered && run.red.remaining<8.2) {
              run.red.offered=true;
              tyrePicker("red");
            }
          } else if (run.player.choosing && !picking) tyrePicker("stop");
          pedals(step);
          if (!run.race && run.lapTimes.length > lap) {
            const time = run.lapTimes[lap];
            const pb = !cfg.mode && run.lastValid && record(time);
            if (pb) save(ghostKey(), run.replay);
            message((!run.lastValid ? txt("Giro non valido", "Invalid lap") :
              pb ? txt("Nuovo record", "New best") : txt("Giro ", "Lap ") + (lap + 1)) + " · " + fmt(time), 3200);
          }
        });
        if (run.wear && run.lap < run.laps && !run.pitRequest && run.player.pit < 0 &&
          run.tyreAge(run.player) >= AP.tyres[run.player.compound].life-1 && run.warnedSet !== run.pitVisits) {
          run.warnedSet = run.pitVisits;
          message(txt("Gomme usurate · Prenota i box", "Worn tyres · Request a stop"), 3500);
        }
        for (const r of run.rivals) if (r.retired != null && !r.farewell) {
          r.farewell = true;
          message((r.name || r.team.name + " " + r.number) + txt(" · ritiro", " · retired"), 2600);
        }
        if (run.broke && run.broke !== run.brokeShown) {
          run.brokeShown = run.broke;
          if (run.player.retired == null) message(brokenPart(run.broke.parts), 2600);
        }
        if (run.hit && run.lastImpact !== run.feedbackAt) {
          run.feedbackAt = run.lastImpact;
          if (run.t-run.lastImpact < 0.16) {
            tone(72);
            if (cfg.audio && run.hit>0.45) window.navigator?.vibrate?.(Math.round(36*run.hit));
          }
        }
      }
      online?.link.pump();
      if (state==="drive") voices.update(run,dt);
      world.render({ run, count }, look());
      if (picking==="red") {
        $("inside").querySelector(".stop-clock").textContent=Math.ceil(run.red.remaining-3)+" s";
      } else if (picking==="stop") {
        $("inside").querySelector(".stop-clock").textContent=fmt(run.t-run.player.stoppedAt);
        $("inside").querySelector(".tyre-info span").textContent=surfaceLabel();
      }
      wetFx(now);
      hud();
      if (run.player.retired!=null && !run.net) {
        retire();
      } else if (run.finished && run.race && !run.player.out) {
        release();
        state="flag";
        $("touch").hidden=true;
        tone(970);
        if (online) rooms.crossed(run);
      } else if (run.finished) {
        endRace();
        return;
      }
    }
    frameId = requestAnimationFrame(frame);
  }
  if (benchmark) benchCard();
})();
