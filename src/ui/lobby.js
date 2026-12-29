// Multiplayer rooms: the entry panel, the lobby, the hand-over to a race and its classification.
// Every screen is derived from the last `room` message, so a repeated or missed message does no harm.
// Dialogs are built once per screen and then updated in place: a re-render never steals the focus.
AP.lobby = function (ui) {
  const { $, txt, show, modal, cfg, get, save, fmt, livery } = ui;
  // Names and codes come from other people.
  const esc = (v) => String(v ?? "").replace(/[&<>"'`]/g, (c) => "&#" + c.charCodeAt(0) + ";");
  const action = ui.action;
  let link = null, room = null, run = null, view = null, built = null, roster = [],
    attached = false, lost = false, notice = "", timer = 0, patience = 0, serial = 0, known = null;
  const written = new Map();
  // Writes only what changed, so that a live region is not read again and nothing is rebuilt for nothing.
  function put(id, html) {
    const el = $(id);
    if (written.get(id) === html) return;
    written.set(id, html);
    el.innerHTML = html;
  }
  function screen(name, title, body) {
    view = name;
    written.clear();
    show(title, body, "mpLeave");
  }

  const errors = (code) => ({
    version: txt("Il server usa un’altra versione del gioco. Ricarica la pagina.", "The server runs another version of the game. Reload the page."),
    "no-room": txt("Stanza non trovata. Controlla il codice.", "Room not found. Check the code."),
    full: txt("La stanza è piena: 12 piloti.", "The room is full: 12 drivers."),
    busy: txt("Il server ha troppe stanze aperte. Riprova tra poco.", "The server has too many open rooms. Try again shortly."),
    "not-enough": txt("Servono almeno 2 piloti connessi.", "At least 2 connected drivers are needed."),
    closed: txt("La connessione con la stanza si è chiusa.", "The connection to the room closed."),
    silent: txt("Il server non risponde. Controlla la rete e riprova.", "The server does not answer. Check your network and try again."),
    build: txt("Il circuito non si è caricato: hai lasciato questa gara.", "The circuit could not be loaded: you left this race."),
  })[code] || txt("Errore di connessione (" + code + ").", "Connection error (" + code + ").");

  const player = (id) => room?.players.find((p) => p.id === id);
  const me = () => link && player(link.you);
  const hosting = () => room.host === link.you;
  const hostName = () => player(room.host)?.name || txt("l’host", "the host");
  const connected = () => room.players.filter((p) => p.connected).length;
  const busy = () => room.phase === "loading" || room.phase === "race";

  // ---- Entry panel ----
  function open(code = "", error = "") {
    screen("panel", txt("Multigiocatore", "Multiplayer"),
      '<p>' + txt("Gara privata fino a 12 piloti. Crea una stanza e manda il link, oppure entra con un codice.",
        "Private race for up to 12 drivers. Create a room and send the link, or join with a code.") + '</p>' +
      '<label class="field" for="mpName"><span>' + txt("Il tuo nome", "Your name") + '</span>' +
      '<input id="mpName" type="text" maxlength="16" autocomplete="nickname" spellcheck="false" enterkeyhint="done"></label>' +
      '<div class="stack"><button class="primary" id="mpCreate" data-act="mpCreate">' + txt("Crea stanza", "Create room") + '</button></div>' +
      '<div class="joinRow"><label class="field" for="mpCode"><span>' + txt("Codice stanza", "Room code") + '</span>' +
      '<input id="mpCode" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" placeholder="ABCD"></label>' +
      '<button class="secondary" id="mpJoin" data-act="mpJoin">' + txt("Entra", "Join") + '</button></div>' +
      '<p id="mpError" role="alert"></p>');
    const name = $("mpName"), field = $("mpCode");
    name.value = get("name", "");
    field.value = AP.wire.cleanCode(code);
    // A whole invite link can be pasted into the code field.
    field.oninput = () => (field.value = AP.wire.cleanCode(/stanza=([a-z0-9]+)/i.exec(field.value)?.[1] ?? field.value));
    // No return value: a handler that returns false cancels the key, and nothing could be typed.
    const enter = (create) => (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      connect(create());
    };
    name.onkeydown = enter(() => !field.value);
    field.onkeydown = enter(() => false);
    $("mpCreate").disabled = $("mpJoin").disabled = false;
    $("mpError").textContent = error;
    (name.value && code ? $("mpJoin") : name).focus?.();
  }

  function connect(create) {
    if (link) return;
    const name = AP.wire.cleanName($("mpName").value), code = AP.wire.cleanCode($("mpCode").value);
    const fail = (message, field) => {
      $("mpError").textContent = message;
      $(field).focus?.();
    };
    if (!name) return fail(txt("Scrivi il tuo nome.", "Enter your name."), "mpName");
    if (!create && code.length !== AP.wire.CODE)
      return fail(txt("Il codice ha 4 caratteri.", "The code has 4 characters."), "mpCode");
    save("name", name);
    ui.sound();
    const id = ++serial, live = (f) => (arg) => id === serial && f(arg);
    $("mpCreate").disabled = $("mpJoin").disabled = true;
    $("mpError").textContent = txt("Connessione…", "Connecting…");
    try {
      link = AP.net.connect({
        create: create ? { name, car: cfg.car } : undefined,
        join: create ? undefined : { code, name, car: cfg.car },
        onRoom: live(onRoom),
        onHit: live((m) => run && attached && run.hitFrom(m)),
        onError: live(onError),
        onStatus: live(onStatus),
      });
    } catch (e) {
      console.error(e);
      return drop(errors("silent"));
    }
    patience = setTimeout(() => id === serial && !room && drop(errors("silent")), 12000);
    // The game loop pumps while it draws. Elsewhere, and in a hidden tab, this timer does.
    timer = setInterval(() => link && (!ui.driving() || document.hidden) && link.pump(), 50);
  }

  // Forgets the room. The screen is left to the caller.
  function disconnect() {
    serial++;
    clearTimeout(patience);
    clearInterval(timer);
    const old = link;
    link = room = run = built = known = null;
    roster = [];
    lost = attached = false;
    notice = "";
    old?.detach();
    old?.leave();
  }
  // A fatal error: back to the panel, from any screen.
  function drop(message) {
    const code = room?.code || (view === "panel" ? $("mpCode").value : "");
    disconnect();
    ui.toMenu();
    open(code, message);
  }
  function leave() {
    disconnect();
    view = null;
    ui.toMenu();
  }

  function onError(code) {
    if (code !== "not-enough" || !room) return drop(errors(code));
    notice = errors(code);
    update();
  }
  function onStatus(status) {
    if (status === "closed") return drop(errors(room ? "closed" : "silent"));
    lost = status === "lost";
    if (room) update();
  }
  function onRoom(next) {
    const before = room;
    room = next;
    clearTimeout(patience);
    lost = false;
    if (before?.phase !== next.phase) notice = "";
    track();
    repeat();
    update();
  }
  // What was sent while the connection was down never arrived: say it again until the room shows it.
  function repeat() {
    const mine = me();
    if (!mine?.racing || mine.finish != null || built !== room.round || !busy()) return;
    if (roster.find((r) => r.id === link.you)?.out) link.send({ t: "retire" });
    else if (run?.player.finish) report(run);
    else if (run && !mine.loaded) link.send({ t: "loaded" });
  }

  // Follows the drivers of this round, and tells the race who finished and who is gone.
  function track() {
    if (room.phase === "lobby") return;
    if (roster.round !== room.round) {
      roster = room.grid.map(player).filter(Boolean)
        .map(({ id, name, car }) => ({ id, name, car, finish: null, out: false }));
      roster.round = room.round;
    }
    for (const r of roster) {
      if (r.out) continue;
      const p = player(r.id);
      if (p && (p.racing || p.finish != null)) {
        r.connected = p.connected;
        if (r.finish == null && p.finish != null) {
          r.finish = p.finish;
          if (run && built === room.round && r.id !== link.you) run.result(r.id, p.finish);
        }
      } else if (r.finish == null) {
        r.out = true;
        if (run && built === room.round && r.id !== link.you) run.drop(r.id);
      }
    }
  }

  // Puts on screen what the room is doing now.
  function update() {
    const mine = me();
    if (!mine) return;
    if (room.phase === "lobby") {
      if (view !== "lobby") rest();
      return lobby();
    }
    if (room.phase === "results") {
      if (view !== "results") {
        // The last metres past the flag: finished() follows.
        if (ui.cooling()) return;
        ui.halt();
        if (modal.open) modal.close();
        view = null;
      }
      return results();
    }
    // Loading or race.
    if (built !== room.round) {
      if (mine.racing && mine.finish == null && room.grid.includes(link.you)) return void enter();
      if (view !== "lobby") rest();
      return lobby();
    }
    if (view === "lobby") return lobby();
    if (view === "results") return results();
    if (!mine.racing && mine.finish == null) {
      rest();
      return lobby();
    }
    if (room.phase === "loading") {
      const racers = room.players.filter((p) => p.racing && p.connected);
      ui.waiting(run && txt("Attendo gli altri piloti ", "Waiting for the other drivers ") +
        racers.filter((p) => p.loaded).length + "/" + racers.length +
        (lost ? txt(" · riconnessione…", " · reconnecting…") : ""));
    } else if (run && !attached) {
      attached = true;
      link.attach(run, room.go);
      ui.begin(room.go);
    }
  }

  // Ends the race on screen, if any, and returns to the menu background.
  function rest() {
    if (attached) link.detach();
    attached = false;
    run = null;
    view = null;
    ui.toMenu();
  }

  async function enter() {
    const round = (built = room.round), mine = link;
    if (attached) link.detach();
    attached = false;
    run = view = null;
    const drivers = room.grid.map(player).filter(Boolean);
    const { laps, weather, wear, damage } = room.settings;
    const race = { ...cfg, mode: 1, qualifying: false, laps, weather, wear, damage, car: me().car };
    const stale = () => link !== mine || built !== round;
    let next;
    try {
      next = await ui.prepare(link, race, drivers.map((p) => p.car), {
        players: drivers.map(({ id, name, car }) => ({ id, name, car })),
        you: link.you,
        // The same showers for everyone, different ones in each round.
        seed: [...room.code].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, round),
        onHit: (p, n, v, h) => link === mine && mine.send({ t: "hit", p, n, v, h }),
      });
    } catch (e) {
      console.error(e);
      if (stale()) return;
      mine.send({ t: "retire" });
      rest();
      notice = errors("build");
      return lobby();
    }
    // Null: the room moved on while the circuit was loading.
    if (!next || stale()) return;
    run = next;
    for (const r of roster) {
      if (r.id === link.you) continue;
      if (r.out) run.drop(r.id);
      else if (r.finish != null) run.result(r.id, r.finish);
    }
    link.send({ t: "loaded" });
    update();
  }

  // ---- Lobby ----
  const weathers = () => [txt("Sereno", "Clear"), txt("Tramonto", "Sunset"), txt("Pioggia", "Rain"), txt("Variabile", "Variable")];
  const damages = () => [txt("Assenti", "Off"), txt("Parziali", "Partial"), txt("Reali", "Realistic")];
  const onOff = () => [txt("No", "Off"), txt("Sì", "On")];
  const settingList = () => [
    ["laps", txt("Giri", "Laps"), Array.from({ length: 12 }, (_, i) => [i + 1, i + 1])],
    ["weather", txt("Condizioni", "Weather"), weathers().map((n, i) => [i, n])],
    ["wear", txt("Degrado gomme", "Tyre wear"), onOff().map((n, i) => [i, n])],
    ["damage", txt("Danni", "Damage"), damages().map((n, i) => [i, n])],
  ];
  const field = (key) => "mpSet" + key;

  function lobbySkeleton() {
    screen("lobby", txt("Stanza", "Room"),
      '<div class="roomHead"><div><span class="over">' + txt("Codice", "Code") + '</span><b id="mpRoom"></b></div>' +
      '<button class="secondary" data-act="mpShare">' + txt("Copia invito", "Copy invite") + '</button></div>' +
      '<input id="mpLink" type="text" readonly hidden aria-label="' + txt("Link di invito", "Invite link") + '">' +
      '<p id="mpShared" role="status"></p>' +
      '<p class="netNote" id="mpNet" role="status"></p>' +
      '<div class="listHead"><span class="over">' + txt("Piloti", "Drivers") + '</span><b id="mpCount"></b></div>' +
      '<ul class="drivers" id="mpPlayers"></ul><p class="sr" id="mpAnnounce" aria-live="polite"></p>' +
      '<details class="mpCars"><summary id="mpOwn"></summary>' +
      AP.teams.map((team, i) => '<div class="team-row">' + livery(AP.grid[i * 2]) + '<strong>' + team.name + '</strong>' +
        team.numbers.map((number, seat) => {
          const id = i * 2 + seat;
          return '<button id="mpCar' + id + '" data-act="mpCar" data-val="' + id + '" aria-label="' +
            team.name + " " + number + '">' + number + "</button>";
        }).join("") + "</div>").join("") + "</details>" +
      '<div id="mpSettings"></div>' +
      '<div class="modalFoot"><p id="mpNote" role="status"></p>' +
      '<button class="primary" id="mpStart" data-act="mpStart">' + txt("Via alla gara", "Start the race") + '</button>' +
      '<button class="secondary" data-act="mpLeave">' + txt("Esci dalla stanza", "Leave the room") + "</button></div>");
    $("mpShared").textContent = "";
    $("mpLink").hidden = true;
    known = null;
  }

  function lobby() {
    if (view !== "lobby" || !modal.open) lobbySkeleton();
    const host = hosting(), mine = me(), locked = busy();
    put("mpRoom", esc(room.code));
    put("mpNet", lost ? txt("Connessione persa, riconnessione…", "Connection lost, reconnecting…") : "");
    put("mpCount", room.players.length + "/" + AP.wire.MAX);
    put("mpPlayers", room.players.map((p) => {
      const car = AP.grid[p.car] || AP.grid[0];
      const state = !p.connected ? txt("riconnessione…", "reconnecting…")
        : locked && p.racing ? txt("in gara", "racing") : txt("pronto", "ready");
      return '<li class="' + (p.id === link.you ? "me" : "") + (p.connected ? "" : " away") + '">' + livery(car) +
        '<span class="who"><b>' + esc(p.name) + "</b><small>" + car.number + " · " + state + "</small></span>" +
        (p.id === link.you ? '<i class="tag">' + txt("tu", "you") + "</i>" : "") +
        (p.id === room.host ? '<i class="tag host">host</i>' : "") + "</li>";
    }).join(""));
    announce();

    const own = AP.grid[mine.car] || AP.grid[0];
    put("mpOwn", livery(own) + "<span>" + txt("La tua auto: ", "Your car: ") + own.team.name + " · " + own.number + "</span>");
    for (const car of AP.grid) {
      const button = $("mpCar" + car.id);
      button.disabled = locked || room.players.some((p) => p.id !== link.you && p.car === car.id);
      button.setAttribute("aria-pressed", mine.car === car.id);
    }

    put("mpSettings", settingList().map(([key, label, choices]) => host
      ? '<div class="statline"><label for="' + field(key) + '">' + label + '</label><select id="' + field(key) + '">' +
        choices.map(([v, n]) => '<option value="' + v + '">' + n + "</option>").join("") + "</select></div>"
      : '<div class="statline"><span>' + label + '</span><b id="' + field(key) + '"></b></div>').join(""));
    for (const [key, , choices] of settingList()) {
      const el = $(field(key)), value = +room.settings[key];
      if (host) {
        el.disabled = locked;
        el.value = String(value);
        el.onchange = () => link?.send({ t: "settings", [key]: key === "wear" ? !!+el.value : +el.value });
      } else el.textContent = choices.find(([v]) => v === value)?.[1] ?? value;
    }

    const short = connected() < AP.wire.MIN;
    $("mpStart").hidden = !host || locked;
    $("mpStart").disabled = short || lost;
    put("mpNote", esc(notice || (locked
      ? txt("Gara in corso: entri alla prossima.", "Race in progress: you join the next one.")
      : !host ? txt("In attesa di ", "Waiting for ") + hostName() + "…"
        : short ? errors("not-enough") : "")));
  }

  // The list is not a live region: a screen reader would read all twelve rows at every change.
  function announce() {
    const now = new Map(room.players.map((p) => [p.id, p.name]));
    if (known) {
      const said = [];
      for (const [id, name] of now) if (!known.has(id)) said.push(txt("È in stanza: ", "In the room: ") + name);
      for (const [id, name] of known) if (!now.has(id)) said.push(txt("Ha lasciato la stanza: ", "Left the room: ") + name);
      if (said.length) $("mpAnnounce").textContent = said.join(". ");
    }
    known = now;
  }

  async function share() {
    const url = new URL(location.href);
    url.search = "?stanza=" + room.code;
    url.hash = "";
    const href = url.href;
    if (navigator.share && matchMedia("(pointer:coarse)").matches) {
      try {
        return await navigator.share({ title: "Ascoli GP", url: href });
      } catch (e) {
        if (e.name === "AbortError") return;
      }
    }
    let copied = false;
    try {
      await navigator.clipboard.writeText(href);
      copied = true;
    } catch {}
    if (view !== "lobby") return;
    $("mpShared").textContent = copied ? txt("Link copiato.", "Link copied.") : txt("Copia il link qui sotto.", "Copy the link below.");
    $("mpLink").value = href;
    $("mpLink").hidden = copied;
    if (!copied) $("mpLink").select?.();
  }

  // ---- Classification ----
  // Finishers by time, then the cars on track by position, then the retirements.
  function classification() {
    const order = run?.order() || [];
    const place = (r) => {
      const at = order.findIndex((d) => (r.id === link.you ? d === run.player : d.playerId === r.id));
      return at < 0 ? order.length : at;
    };
    return roster.slice().sort((a, b) =>
      (a.finish ?? Infinity) - (b.finish ?? Infinity) || a.out - b.out || place(a) - place(b));
  }

  function results() {
    if (view !== "results" || !modal.open) {
      screen("results", '<span id="mpTitle"></span>',
        '<div id="mpTime"></div><ol class="drivers results" id="mpResults"></ol>' +
        '<p class="netNote" id="mpNet" role="status"></p>' +
        '<div class="modalFoot"><p id="mpNote" role="status"></p>' +
        '<button class="primary" id="mpStart" data-act="mpStart">' + txt("Nuova gara", "New race") + "</button>" +
        '<button class="secondary" id="mpBack" data-act="mpBack">' + txt("Torna alla stanza", "Back to the room") + "</button>" +
        '<button class="secondary" data-act="mpLeave">' + txt("Esci", "Leave") + "</button></div>");
    }
    const over = room.phase === "results", field = classification(),
      own = field.findIndex((r) => r.id === link.you), finished = field[own]?.finish != null || !!run?.player.finish;
    put("mpTitle", finished ? txt("Arrivo · " + (own + 1) + "° posto", "Finish · P" + (own + 1))
      : run?.player.out ? txt("Ritiro", "Retired") : txt("Classifica", "Standings"));
    put("mpTime", run?.player.finish ? '<div class="over">' + txt("Il tuo tempo", "Your time") + '</div><div class="record">' +
      fmt(run.time) + "</div>" + (run.penalty ? "<p>" + txt("Inclusi " + run.penalty + " s di penalità.",
      "Includes a " + run.penalty + " s penalty.") + "</p>" : "")
      : run?.player.out ? '<div class="over">' + ui.brokenPart(run.player.broken) + "</div>" : "");
    put("mpResults", field.map((r, i) => {
      const car = AP.grid[r.car] || AP.grid[0];
      // The own time shows before the server has echoed it.
      const time = r.finish ?? (r.id === link.you ? run?.player.finish : null);
      const state = time != null ? fmt(time) : r.out ? txt("ritirato", "retired")
        : over ? txt("non arrivato", "did not finish") : txt("in pista", "on track");
      return '<li class="' + (r.id === link.you ? "me" : "") + '"><span class="pos">' + (i + 1) + "</span>" + livery(car) +
        '<span class="who"><b>' + esc(r.name) + "</b></span><span class=\"time\">" + state + "</span></li>";
    }).join(""));
    put("mpNet", lost ? txt("Connessione persa, riconnessione…", "Connection lost, reconnecting…") : "");
    const host = hosting();
    $("mpStart").hidden = $("mpBack").hidden = !(over && host);
    $("mpStart").disabled = connected() < AP.wire.MIN || lost;
    $("mpBack").disabled = lost;
    put("mpNote", esc(notice || (!over ? txt("La gara continua: la classifica si aggiorna da sola.", "The race is still on: the standings update by themselves.")
      : !host ? txt("In attesa di ", "Waiting for ") + hostName() + "…"
        : connected() < AP.wire.MIN ? errors("not-enough") : "")));
  }

  // The own car crossed the line. The others need the time now, the screen comes after the flag.
  function crossed(race) {
    if (link && race === run) report(race);
  }
  function finished(race) {
    if (!link || race !== run) return;
    // Out of the race with a broken car: the others go on, and the standings stay on screen as after the flag.
    if (race.player.out) withdraw();
    view = null;
    results();
  }
  function report(race) {
    const best = race.player.best;
    link.send({ t: "finish", time: race.time, best: Number.isFinite(best) ? best : null });
  }

  // ---- Live standings over the race ----
  let board = "";
  function hud() {
    if (!link || !run) return;
    const order = run.order().filter((d) => d === run.player || roster.some((r) => r.id === d.playerId && !r.out));
    // Fewer rows where the screen is small, always around the own car.
    const rows = matchMedia("(max-height: 570px)").matches ? 3 : matchMedia("(pointer: coarse), (max-width: 680px)").matches ? 5 : AP.wire.MAX;
    const at = order.indexOf(run.player), from = Math.max(0, Math.min(at - (rows >> 1), order.length - rows));
    const html = order.slice(from, from + rows).map((d, i) => {
      const name = d === run.player ? roster.find((r) => r.id === link.you)?.name : d.name;
      return '<li class="' + (d === run.player ? "me" : "") + (d.stale ? " away" : "") + '" style="--paint:' +
        d.team.color + '"><b>' + (from + i + 1) + "</b><span>" + esc(name) + "</span></li>";
    }).join("");
    if (html !== board) $("boardList").innerHTML = board = html;
    const ping = link.rtt == null ? "" : Math.round(link.rtt) + " ms";
    if ($("ping").textContent !== ping) $("ping").textContent = ping;
    $("netWarn").hidden = !lost;
    const warning = lost ? txt("Connessione persa, riconnessione…", "Connection lost, reconnecting…") : "";
    if ($("netWarn").textContent !== warning) $("netWarn").textContent = warning;
  }

  function withdraw() {
    link.send({ t: "retire" });
    const own = roster.find((r) => r.id === link.you);
    if (own) own.out = true;
  }
  function retire() {
    withdraw();
    rest();
    lobby();
  }

  function act(a, b) {
    if (a === "mpOpen") return open();
    if (a === "mpCreate") return connect(true);
    if (a === "mpJoin") return connect(false);
    if (a === "mpLeave") return leave();
    if (!link || !room) return;
    if (a === "mpShare") return share();
    if (a === "mpCar") link.send({ t: "me", car: +b.dataset.val });
    if (a === "mpStart") link.send({ t: "start" });
    if (a === "mpBack") link.send({ t: "lobby" });
    if (a === "mpRetire") retire();
  }
  // Esc or a click outside. Room screens stay: leaving takes a button.
  function dismiss() {
    if (view === "lobby" || view === "results") return true;
    if (view === "panel") {
      disconnect();
      view = null;
    }
    return false;
  }
  // A browser may close a dialog despite preventDefault on a repeated Esc.
  function reopen() {
    if ((view === "lobby" || view === "results") && !modal.open) modal.showModal();
  }

  // The button shows only where a room server answers: static hosting has none.
  Promise.resolve(AP.net?.available?.()).then((yes) => {
    if (!yes) return;
    $("online").hidden = false;
    const code = AP.wire.cleanCode(new URLSearchParams(window.location?.search).get("stanza"));
    if (code && !modal.open && ui.idle()) open(code);
  }).catch(() => {});

  return { act, dismiss, reopen, crossed, finished, hud };
};
