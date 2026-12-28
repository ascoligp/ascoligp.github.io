// Multiplayer rooms on the game's own HTTP server. The contract is docs/MULTIPLAYER.md.
// The server owns the room, grid, start, phase and classification, and relays car states unsimulated.
import { createRequire } from "node:module";
import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { performance } from "node:perf_hooks";
import { WebSocketServer } from "ws";

// Relative require: the service account cannot read above the repo, so nothing may realpath a parent.
createRequire(import.meta.url)("../src/net/protocol.js");
const wire = globalThis.AP.wire;

const defaults = {
  loadTimeout: 45000,
  goDelay: 8000, // time to choose the starting tyres
  coolDown: 5000, // a car past the flag still sees the others
  grace: 30000,
  finishTimeout: 90000,
  rate: wire.RATE, // snapshots per second
  maxRooms: 50,
  maxSockets: 300,
  idleTimeout: 30000, // a socket that enters no room
  pingInterval: 15000, // Cloudflare drops idle sockets at 100 s
  msgRate: 90, // normal traffic is about 31 messages per second plus hits
  msgBurst: 270, // a stalled TCP connection delivers seconds of states at once
  maxStrikes: 100,
  maxJoinFailures: 10,
  hitRate: 10,
  backlog: 16 * 1024,
};

const now = () => performance.now();
const isInt = (v, l, h) => Number.isInteger(v) && v >= l && v <= h;
const isNum = (v, l, h) => typeof v === "number" && v >= l && v <= h; // false for NaN
const vector = (v, limit) => Array.isArray(v) && v.length === 3 && v.every((x) => isNum(x, -limit, limit));
const text = (v) => (typeof v === "string" ? v : "");

// Token bucket: refills at `rate` per second up to `burst`.
function take(bucket, rate, burst) {
  const t = now();
  bucket.tokens = Math.min(burst, (bucket.tokens ?? burst) + ((t - bucket.at || 0) / 1000) * rate);
  bucket.at = t;
  if (bucket.tokens < 1) return false;
  bucket.tokens--;
  return true;
}

function send(ws, data) {
  if (ws?.readyState === 1) ws.send(data);
}
const sendJSON = (ws, message) => send(ws, JSON.stringify(message));
const fail = (ws, code) => sendJSON(ws, { t: "error", code });

function sameToken(a, b) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function attachRooms(httpServer, options = {}) {
  const opt = { ...defaults, ...options };
  const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 1024 });
  const rooms = new Map();
  const stats = { snapshots: 0, sent: 0, thinned: 0 };
  const period = 1000 / opt.rate;
  let ticker = null, due = 0, closed = false;

  function onUpgrade(req, socket, head) {
    socket.on("error", () => {});
    // Far past the limit there is no point in completing a handshake just to say so.
    if (req.url.split("?")[0] !== "/rooms" || wss.clients.size >= opt.maxSockets * 1.2) return socket.destroy();
    socket.setNoDelay(true);
    const busy = wss.clients.size >= opt.maxSockets;
    wss.handleUpgrade(req, socket, head, (ws) => {
      if (!busy) return connect(ws);
      ws.on("error", () => {});
      fail(ws, "busy");
      ws.close(1013);
    });
  }
  httpServer.on("upgrade", onUpgrade);

  function connect(ws) {
    const c = { ws, room: null, player: null, bucket: {}, strikes: 0, struck: 0, joinFailures: 0, missed: 0, idle: null };
    ws.session = c;
    waitForRoom(c);
    ws.on("error", () => {}); // "close" follows and does the cleanup
    ws.on("pong", () => (c.missed = 0));
    ws.on("message", (data, binary) => {
      if (ws.readyState !== 1) return;
      try {
        if (!take(c.bucket, opt.msgRate, opt.msgBurst)) return strike(c);
        if (binary) onBinary(c, data);
        else onText(c, data);
      } catch {
        strike(c); // never let one message take the service down
      }
    });
    ws.on("close", () => {
      clearTimeout(c.idle);
      if (!closed) disconnect(c);
    });
  }

  function waitForRoom(c) {
    clearTimeout(c.idle);
    c.idle = setTimeout(() => c.ws.close(1008, "idle"), opt.idleTimeout);
  }

  // Isolated bad messages are ignored. A stream of them closes the socket.
  function strike(c) {
    const t = now();
    c.strikes = Math.max(0, c.strikes - (t - c.struck) / 1000) + 1;
    c.struck = t;
    if (c.strikes > opt.maxStrikes) c.ws.close(1008, "abuse");
  }

  function onBinary(c, data) {
    const m = wire.decode(data);
    if (m?.type === wire.CLOCK && m.server === undefined && Number.isFinite(m.client))
      return send(c.ws, wire.encodeClock(m.client, now()));
    if (m?.type !== wire.STATE) return strike(c);
    const { room, player: p } = c;
    if (!p || room.phase !== "race" || !p.racing) return; // late packets of an ended race are normal
    // Acknowledgements only move forward, and are kept unwrapped so that a silent client stays behind.
    const behind = wire.ahead(room.count & 0xffff, m.ack);
    if (behind >= 0) p.ack = Math.max(p.ack, room.count - behind);
    if (m.car.t < p.stateT) return;
    p.stateT = m.car.t;
    if (m.car.completed < room.settings.laps) p.driving = now();
    p.state = new Uint8Array(data.subarray(3)); // a copy: ws reuses its receive buffer
    p.changed = true;
  }

  function onText(c, data) {
    const m = JSON.parse(data.toString());
    if (!m || typeof m !== "object" || typeof m.t !== "string") return strike(c);
    if (m.t === "create") return create(c, m);
    if (m.t === "join") return join(c, m);
    if (!Object.hasOwn(handlers, m.t)) return strike(c);
    const { room, player } = c;
    if (!player) return; // e.g. sent while the reply to "leave" was on its way
    handlers[m.t](room, player, m, c);
    publish(room);
  }

  const editable = (room) => room.phase === "lobby" || room.phase === "results";
  const hosting = (room, p) => room.host === p.id && editable(room);

  const handlers = {
    me(room, p, m, c) {
      if (!editable(room)) return;
      if (m.name !== undefined) {
        if (typeof m.name !== "string") return strike(c);
        p.name = wire.cleanName(m.name) || "Pilota " + (p.id + 1);
      }
      if (m.car !== undefined) {
        if (!isInt(m.car, 0, wire.MAX - 1)) return strike(c);
        if (!carTaken(room, m.car, p)) p.car = m.car;
      }
    },
    settings(room, p, m, c) {
      if (!hosting(room, p)) return;
      const checks = {
        laps: (v) => isInt(v, 1, 12),
        weather: (v) => isInt(v, 0, 3),
        wear: (v) => typeof v === "boolean",
        damage: (v) => isInt(v, 0, 2),
      };
      for (const [key, valid] of Object.entries(checks)) {
        if (m[key] === undefined) continue;
        if (valid(m[key])) room.settings[key] = m[key];
        else strike(c);
      }
    },
    start(room, p, m, c) {
      if (!hosting(room, p)) return;
      const racers = [...room.players.values()].filter((q) => q.connected);
      if (racers.length < wire.MIN) return fail(c.ws, "not-enough");
      for (let i = racers.length - 1; i > 0; i--) {
        const j = randomInt(i + 1);
        [racers[i], racers[j]] = [racers[j], racers[i]];
      }
      resetRound(room);
      room.round++;
      room.phase = "loading";
      room.grid = racers.map((q) => q.id);
      for (const q of racers) q.racing = true;
      room.loadTimer = setTimeout(() => {
        beginRace(room);
        publish(room);
      }, opt.loadTimeout);
    },
    loaded(room, p) {
      if (!p.racing || (room.phase !== "loading" && room.phase !== "race")) return;
      p.loaded = true;
      progress(room);
    },
    hit(room, p, m, c) {
      if (!vector(m.p, 10) || !vector(m.n, 1.5) || !isNum(m.v, 0, 200) || !(m.h === null || isNum(m.h, 0, 5)))
        return strike(c);
      if (room.phase !== "race" || !p.racing || !take(p.hits, opt.hitRate, opt.hitRate)) return;
      // Rebuilt field by field: nothing else the sender wrote reaches the others.
      const out = JSON.stringify({ t: "hit", id: p.id, p: m.p.slice(), n: m.n.slice(), v: m.v, h: m.h });
      for (const q of room.players.values())
        if (q !== p && q.racing && q.ws && q.ws.bufferedAmount <= opt.backlog) send(q.ws, out);
    },
    finish(room, p, m, c) {
      if (typeof m.time !== "number" && m.time !== null) return strike(c); // NaN arrives as null
      if (room.phase !== "race" || !p.racing || p.finish !== null) return;
      const elapsed = (now() - room.go) / 1000;
      if (elapsed < 0) return;
      // A driver who crossed the line while offline reports it on returning: count from the last state on track.
      const seen = p.driving > room.go ? Math.min(elapsed, (p.driving - room.go) / 1000) : elapsed;
      p.finish = Number.isFinite(m.time) && m.time >= seen - 1.5 ? Math.min(m.time, elapsed + 600) : elapsed;
      p.best = Number.isFinite(m.best) && m.best > 0 ? m.best : null;
      p.until = now() + opt.coolDown;
      room.anyFinish = true;
      room.finishTimer ??= setTimeout(() => {
        endRace(room);
        publish(room);
      }, opt.finishTimeout);
      progress(room);
    },
    retire(room, p) {
      if ((room.phase !== "loading" && room.phase !== "race") || p.finish !== null) return;
      p.racing = false;
      progress(room);
    },
    lobby(room, p) {
      if (hosting(room, p) && room.phase === "results") toLobby(room);
    },
    leave(room, p, m, c) {
      c.room = c.player = null;
      waitForRoom(c);
      remove(room, p);
    },
  };

  function carTaken(room, car, self) {
    for (const p of room.players.values()) if (p !== self && p.car === car) return true;
    return false;
  }

  function create(c, m) {
    if (c.player) return;
    if (m.v !== wire.VERSION) return fail(c.ws, "version");
    if (rooms.size >= opt.maxRooms) return fail(c.ws, "busy");
    let code;
    do code = Array.from({ length: wire.CODE }, () => wire.alphabet[randomInt(wire.alphabet.length)]).join("");
    while (rooms.has(code));
    const room = {
      code, phase: "lobby", round: 0, host: 0, players: new Map(), grid: [], go: null,
      settings: { laps: 3, weather: 0, wear: false, damage: 0 },
      count: 0, anyFinish: false, loadTimer: null, finishTimer: null, last: "",
    };
    rooms.set(code, room);
    enter(c, room, m);
  }

  function join(c, m) {
    if (c.player) return;
    if (m.v !== wire.VERSION) return fail(c.ws, "version");
    const room = rooms.get(wire.cleanCode(text(m.code)));
    if (!room) {
      fail(c.ws, "no-room");
      // Four characters are few: guessing codes must cost a new connection every few tries.
      if (++c.joinFailures >= opt.maxJoinFailures) c.ws.close(1008, "too many attempts");
      return;
    }
    const token = text(m.token);
    const old = token && [...room.players.values()].find((p) => sameToken(p.token, token));
    if (old) return resume(c, room, old);
    if (room.players.size >= wire.MAX) return fail(c.ws, "full");
    enter(c, room, m);
  }

  function enter(c, room, m) {
    let id = 0;
    while (room.players.has(id)) id++;
    let car = isInt(m.car, 0, wire.MAX - 1) ? m.car : 0;
    // The menu chooses a team: its other car comes before those of the other teams.
    if (carTaken(room, car)) car ^= 1;
    if (carTaken(room, car)) for (car = 0; carTaken(room, car); car++);
    const p = {
      id, car, name: wire.cleanName(text(m.name)) || "Pilota " + (id + 1),
      token: randomBytes(16).toString("base64url"), connected: true, ws: null, graceTimer: null,
      racing: false, loaded: false, finish: null, best: null, until: 0,
      state: null, stateT: -Infinity, driving: 0, changed: false, ack: 0, thin: 0, hits: {},
    };
    room.players.set(id, p);
    bind(c, room, p);
  }

  function resume(c, room, p) {
    // The same player on a second socket: the newer one wins.
    const previous = p.ws?.session;
    if (previous) {
      previous.room = previous.player = null;
      previous.ws.close(wire.REPLACED, "replaced");
    }
    bind(c, room, p);
  }

  function bind(c, room, p) {
    clearTimeout(c.idle);
    clearTimeout(p.graceTimer);
    c.room = room;
    c.player = p;
    Object.assign(p, { ws: c.ws, connected: true, ack: room.count, stateT: -Infinity, changed: false, thin: 0 });
    if (!room.players.get(room.host)?.connected) room.host = p.id;
    sendJSON(c.ws, { t: "joined", you: p.id, token: p.token, code: room.code });
    if (!publish(room)) send(c.ws, room.last);
  }

  function passHost(room) {
    if (room.players.get(room.host)?.connected) return;
    const ids = [...room.players.values()].filter((p) => p.connected).map((p) => p.id).sort((a, b) => a - b);
    // The next one after the old host, wrapping around. With nobody connected the role waits.
    if (ids.length) room.host = ids.find((id) => id > room.host) ?? ids[0];
    else if (!room.players.has(room.host) && room.players.size) room.host = room.players.keys().next().value;
  }

  function disconnect(c) {
    const { room, player: p } = c;
    if (!p) return;
    c.room = c.player = null;
    Object.assign(p, { ws: null, connected: false, changed: false });
    passHost(room);
    p.graceTimer = setTimeout(() => {
      remove(room, p);
      publish(room);
    }, opt.grace);
    progress(room);
    publish(room);
  }

  function remove(room, p) {
    clearTimeout(p.graceTimer);
    room.players.delete(p.id);
    // The id is reused by the next player, who must not inherit the grid slot.
    room.grid = room.grid.filter((id) => id !== p.id);
    if (!room.players.size) {
      clearTimers(room);
      rooms.delete(room.code);
      return;
    }
    passHost(room);
    progress(room);
  }

  function clearTimers(room) {
    clearTimeout(room.loadTimer);
    clearTimeout(room.finishTimer);
    room.loadTimer = room.finishTimer = null;
  }

  function resetRound(room) {
    clearTimers(room);
    room.grid = [];
    room.go = null;
    room.anyFinish = false;
    for (const p of room.players.values())
      Object.assign(p, { racing: false, loaded: false, finish: null, best: null, state: null, driving: 0, changed: false });
  }

  function toLobby(room) {
    resetRound(room);
    room.phase = "lobby";
  }

  // Moves the phase on when what it waits for has happened.
  function progress(room) {
    if (room.phase !== "loading" && room.phase !== "race") return;
    const racers = [...room.players.values()].filter((p) => p.racing);
    if (!racers.length) {
      if (room.anyFinish) endRace(room);
      else toLobby(room);
    } else if (room.phase === "loading") {
      const here = racers.filter((p) => p.connected);
      if (here.length && here.every((p) => p.loaded)) beginRace(room);
    } else if (racers.every((p) => p.finish !== null)) endRace(room);
  }

  function beginRace(room) {
    if (room.phase !== "loading") return;
    clearTimers(room);
    room.phase = "race";
    room.go = now() + opt.goDelay;
    for (const p of room.players.values()) Object.assign(p, { ack: room.count, stateT: -Infinity, thin: 0 });
    if (!ticker) {
      due = now() + period;
      ticker = setTimeout(tick, period);
    }
  }

  function endRace(room) {
    clearTimers(room);
    room.phase = "results";
  }

  // Sends the room when something in it changed. Returns whether it did.
  function publish(room) {
    if (!rooms.has(room.code)) return false;
    const message = JSON.stringify({
      t: "room", code: room.code, phase: room.phase, round: room.round, host: room.host,
      settings: room.settings, grid: room.grid, go: room.go,
      players: [...room.players.values()].sort((a, b) => a.id - b.id).map(
        ({ id, name, car, connected, racing, loaded, finish, best }) =>
          ({ id, name, car, connected, racing, loaded, finish, best })),
    });
    if (message === room.last) return false;
    room.last = message;
    for (const p of room.players.values()) send(p.ws, message);
    return true;
  }

  function broadcast(room) {
    const cars = [];
    for (const p of room.players.values()) {
      if (!p.changed || !p.racing) continue;
      p.changed = false;
      cars.push([p.id, p.state]);
    }
    if (!cars.length) return;
    room.count++;
    // One buffer for everyone: a client ignores its own entry.
    const frame = Buffer.from(wire.encodeSnap(room.count, cars));
    stats.snapshots++;
    for (const p of room.players.values()) {
      if (!p.ws || !p.racing || (p.finish !== null && now() > p.until)) continue;
      // Behind a proxy the real send queue is invisible: judge it by what is not yet acknowledged.
      if ((room.count - p.ack > 15 && ++p.thin % 3) || p.ws.bufferedAmount > opt.backlog) {
        stats.thinned++;
        continue;
      }
      stats.sent++;
      send(p.ws, frame);
    }
  }

  // Timers are 15.6 ms coarse on Windows: aim at absolute instants so that the error does not add up.
  function tick() {
    const t = now();
    if (t < due - 1) return void (ticker = setTimeout(tick, due - t));
    let racing = false;
    for (const room of rooms.values()) {
      if (room.phase !== "race") continue;
      racing = true;
      broadcast(room);
    }
    if (!racing) return void (ticker = null);
    do due += period;
    while (due <= t); // after a stall, skip instead of bursting
    ticker = setTimeout(tick, Math.max(0, due - now()));
  }

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      const c = ws.session;
      if (!c) continue;
      if (c.missed >= 2) ws.terminate();
      else {
        c.missed++;
        if (ws.readyState === 1) ws.ping();
      }
    }
  }, opt.pingInterval);

  function close() {
    if (closed) return;
    closed = true;
    httpServer.off("upgrade", onUpgrade);
    clearInterval(heartbeat);
    clearTimeout(ticker);
    ticker = null;
    for (const room of rooms.values()) {
      clearTimers(room);
      for (const p of room.players.values()) clearTimeout(p.graceTimer);
    }
    rooms.clear();
    for (const ws of wss.clients) {
      clearTimeout(ws.session?.idle);
      ws.terminate();
    }
    wss.close();
  }

  return { version: wire.VERSION, close, rooms, wss, stats, options: opt, get ticking() { return ticker !== null; } };
}
