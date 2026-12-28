// The connection to a room: clock, reconnection and the own car state. The wire format is in protocol.js,
// the other cars are in remote.js. Times come from performance.now(): the wall clock can jump.
(function (global) {
  const AP = (global.AP ??= {}), KEY = "cento27-room";
  const QUICK = 6, // pings 100 ms apart after opening, then one every 2 s
    WINDOW = 16, // clock samples kept; those with the shortest round trips give the offset
    SLEW = 0.008, // ms of correction per ms: cars do not jump
    STEP = 80, // a larger error is set at once, ms
    SILENT = 6000, // pings unanswered for this long: the socket is dead, ms
    PATIENCE = 30000; // the server keeps a place this long, ms
  const fatal = ["version", "no-room", "full"];

  const address = () => new URL("rooms", global.document.baseURI);
  async function available() {
    try {
      const signal = global.AbortSignal?.timeout?.(5000);
      const reply = await global.fetch(address().href, { cache: "no-store", signal });
      return !!reply.ok && (await reply.json()).v === AP.wire.VERSION;
    } catch {
      return false;
    }
  }
  // Storage can be blocked: the only loss is the way back after a reload.
  function store(value) {
    try {
      if (value === undefined) return JSON.parse(global.sessionStorage.getItem(KEY));
      if (value) global.sessionStorage.setItem(KEY, JSON.stringify(value));
      else global.sessionStorage.removeItem(KEY);
    } catch {}
    return null;
  }

  function connect({ create, join, onRoom, onHit, onError, onStatus }) {
    const clock = () => global.performance.now();
    const profile = { ...(join || create) };
    const code = join ? AP.wire.cleanCode(join.code) : null;
    const saved = code && store();
    let token = saved && saved.code === code ? saved.token : null;
    let ws = null, joined = false, ready = false, fresh = null, closed = false;
    let retry = null, lostAt = null, tries = 0;
    let pings = 0, pingAt = 0, unanswered = null, opening = 0;
    let samples = [], count = 0, offset = 0, target = 0, slewedAt = 0;
    let run = null, go = 0, due = null, seq = null, last = null, accel = 0;

    const link = {
      you: null, code: null, room: null, rtt: null,
      now() {
        const t = clock(), most = SLEW * (t - slewedAt), error = target - offset;
        // Until the burst of pings is over the estimate is not in use yet, so it may step.
        offset += Math.abs(error) > STEP || count <= QUICK ? error : Math.max(-most, Math.min(most, error));
        slewedAt = t;
        return t + offset;
      },
      send(message) {
        if (ws?.readyState === 1) ws.send(JSON.stringify(message));
      },
      attach(session, start) {
        run = session;
        go = start;
        due = last = null;
        accel = 0;
      },
      detach() { run = null; },
      pump(now = clock()) {
        tick();
        if (!run || !joined || ws?.readyState !== 1) return;
        const gap = 1000 / AP.wire.RATE;
        // A fixed schedule with a little slack: frames do not fall exactly on it.
        if (due !== null && now < due - 2) return;
        due = due === null || now - due > gap ? now + gap : due + gap;
        ws.send(AP.wire.encodeState(own(), seq ?? 0));
      },
      leave() {
        if (closed) return;
        link.send({ t: "leave" });
        store(null);
        end();
      },
    };

    // The state of the own car. Time is that of the simulation, or the countdown before the start.
    function own() {
      const p = run.player, wait = link.now() - go, t = wait < 0 ? wait : run.t * 1000;
      if (last && t - last.t > 1) {
        const a = Math.max(-25, Math.min(25, (p.v - last.v) * 1000 / (t - last.t)));
        accel += (a - accel) * 0.6;
      }
      if (!last || t - last.t > 1) last = { t, v: p.v };
      return { t, s: p.s, lat: p.lat, yaw: p.yaw, v: p.v, pit: p.pit, a: accel, steer: p.steer, brakes: p.brakes,
        drs: p.drs, merging: p.merging, served: p.served, damage: p.damage, completed: p.completed };
    }

    function end() {
      closed = true;
      run = null;
      global.clearInterval(timer);
      global.clearTimeout(retry);
      drop();
      onStatus?.("closed");
    }
    function drop() {
      const old = ws;
      ws = null;
      if (!old) return;
      old.onopen = old.onmessage = old.onclose = old.onerror = null;
      try { old.close(); } catch {}
    }
    function lost() {
      drop();
      if (closed) return;
      joined = false;
      fresh = seq = due = null;
      if (lostAt === null) {
        lostAt = clock();
        tries = 0;
        onStatus?.("lost");
      } else if (clock() - lostAt > PATIENCE) return end();
      // 0.3, 0.6, 1.2, 2.4 then 4 s, spread so that a room does not come back all at once.
      const wait = Math.min(4000, 300 * 2 ** tries++) * (0.75 + 0.5 * Math.random());
      retry = global.setTimeout(open, wait);
    }
    function ping() {
      if (ws?.readyState !== 1) return;
      const t = clock();
      pings++;
      pingAt = t + (pings < QUICK ? 100 : 2000);
      unanswered ??= t;
      ws.send(AP.wire.encodeClock(t));
    }
    // Runs from a timer and from pump: the lobby has no frame loop and a hidden tab has slow timers.
    function tick() {
      if (closed || !ws) return;
      const t = clock();
      if (ws.readyState !== 1) {
        if (t - opening > 8000) lost();
        return;
      }
      if (unanswered !== null && t - unanswered > SILENT) return lost();
      if (t >= pingAt) ping();
    }
    function sample(sent, server) {
      const t = clock(), rtt = t - sent;
      if (!(rtt >= 0)) return;
      samples.push({ rtt, offset: server - (sent + t) / 2 });
      if (samples.length > WINDOW) samples.shift();
      const best = samples.slice().sort((a, b) => a.rtt - b.rtt).slice(0, 3);
      // Queues only add delay, so among short trips the shortest is the most symmetric: weigh it most.
      let sum = 0, weight = 0;
      for (const b of best) {
        const w = 1 / (1 + (b.rtt - best[0].rtt)) ** 2;
        sum += w * b.offset;
        weight += w;
      }
      target = sum / weight;
      link.rtt = best[0].rtt;
      count++;
      link.now();
      show();
    }
    // The first room is held back until the clock can be read.
    function show() {
      if (!fresh || !joined || (!ready && count < 3)) return;
      ready = true;
      const room = fresh;
      fresh = null;
      onRoom?.(room);
    }
    function message(data) {
      unanswered = null;
      if (typeof data !== "string") {
        const m = AP.wire.decode(data);
        if (m?.type === AP.wire.CLOCK && m.server !== undefined) sample(m.client, m.server);
        else if (m?.type === AP.wire.SNAP && (seq === null || AP.wire.ahead(m.seq, seq) > 0)) {
          seq = m.seq;
          run?.receive(m.cars);
        }
        return;
      }
      let m;
      try { m = JSON.parse(data); } catch { return; }
      if (m?.t === "joined") {
        joined = true;
        lostAt = null;
        link.you = m.you;
        link.code = m.code;
        token = m.token;
        store({ code: m.code, token });
        onStatus?.("open");
        show();
      } else if (m?.t === "room") {
        link.room = fresh = m;
        const me = m.players?.find((p) => p.id === link.you);
        if (me) profile.name = me.name, profile.car = me.car;
        show();
      } else if (m?.t === "hit") onHit?.(m);
      else if (m?.t === "error") {
        // A busy server can free a place while a reconnection waits; a first entry just reports it.
        const stop = fatal.includes(m.code) || (m.code === "busy" && !link.code);
        onError?.(m.code);
        if (stop) {
          store(null);
          end();
        }
      }
    }
    function open() {
      if (closed) return;
      if (lostAt !== null && clock() - lostAt > PATIENCE) return end();
      drop();
      opening = clock();
      try {
        const url = address();
        url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
        ws = new global.WebSocket(url.href);
      } catch {
        return lost();
      }
      ws.binaryType = "arraybuffer";
      ws.onopen = () => {
        pings = 0;
        unanswered = null;
        const again = link.code || code;
        const entry = { v: AP.wire.VERSION, name: profile.name, car: profile.car };
        link.send(again ? { t: "join", ...entry, code: again, ...(token ? { token } : {}) } : { t: "create", ...entry });
        ping();
      };
      ws.onmessage = (event) => message(event.data);
      // Another tab took this place: coming back would throw that one out in turn.
      ws.onclose = (event) => (event?.code === AP.wire.REPLACED ? end() : lost());
      ws.onerror = () => {}; // "close" follows with the reason
    }

    const timer = global.setInterval(tick, 50);
    open();
    return link;
  }
  AP.net = { available, connect };
})(globalThis);
