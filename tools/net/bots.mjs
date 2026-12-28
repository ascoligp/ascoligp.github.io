// Multiplayer load test: bots that drive a real Session and report what the network gives them.
// node tools/net/bots.mjs [--url ws://127.0.0.1:8080/rooms] [--code ABCD] [--count 11] [--lag ms] [--jitter ms] [--seconds n] [--laps n]
// --lag and --jitter delay each direction. Without --code the first bot opens the room and starts the races.
import { createRequire } from "node:module";
import { performance } from "node:perf_hooks";
import { parseArgs } from "node:util";
import WebSocket from "ws";

const require = createRequire(import.meta.url);
for (const name of ["track", "field", "vehicle", "engine"]) require("../../src/simulation/" + name + ".js");
for (const name of ["protocol", "remote"]) require("../../src/net/" + name + ".js");
const AP = globalThis.AP, wire = AP.wire;
const track = AP.trackFrom(require("../../public/geo/track.json"));

const { values: args } = parseArgs({
  options: Object.fromEntries(["url", "code", "count", "lag", "jitter", "seconds", "laps"].map((k) => [k, { type: "string" }])),
});
const url = args.url || "ws://127.0.0.1:8080/rooms";
const count = Number(args.count || 11), lag = Number(args.lag || 0), jitter = Number(args.jitter || 0);
const creator = !args.code;
const now = () => performance.now();
const bots = [];
let code = wire.cleanCode(args.code), stopping = false;

// Delays callbacks like a TCP stream: late, never reordered.
function pipe() {
  if (!lag && !jitter) return (fn) => fn();
  const queue = [];
  let last = 0, timer = null;
  function drain() {
    timer = null;
    while (queue.length && queue[0][0] <= now() + 0.5) queue.shift()[1]();
    if (queue.length) timer = setTimeout(drain, queue[0][0] - now());
  }
  return (fn) => {
    last = Math.max(last, now() + lag + Math.random() * jitter);
    queue.push([last, fn]);
    timer ??= setTimeout(drain, last - now());
  };
}

function bot(index) {
  const ws = new WebSocket(url, { perMessageDeflate: false });
  const out = pipe(), inbound = pipe();
  const b = {
    ws, index, id: null, room: null, offset: 0, rtt: Infinity, round: 0, session: null, ack: 0,
    lane: ((index % 5) - 2) * 0.9, phase: Math.random() * 6, timer: null, sent: 0,
    stats: { snaps: 0, time: 0, gaps: [], ages: [], down: 0, up: 0, missed: 0, rounds: 0 }, lastSnap: null, lastSeq: null,
  };
  const transmit = (data) => out(() => {
    if (ws.readyState !== 1) return;
    if (b.room?.phase === "race" && serverNow() >= b.room.go) b.stats.up += data.byteLength ?? Buffer.byteLength(data);
    ws.send(data);
  });
  b.json = (message) => transmit(JSON.stringify(message));
  const clock = () => transmit(wire.encodeClock(now()));
  const serverNow = () => now() + b.offset;

  b.ready = new Promise((resolve, reject) => {
    ws.on("error", reject);
    ws.on("open", () => {
      for (let i = 0; i < 8; i++) setTimeout(clock, i * 60);
      b.sync = setInterval(clock, 2000);
      const me = { v: wire.VERSION, name: "Bot " + (index + 1), car: index % wire.MAX };
      b.json(code ? { t: "join", code, ...me } : { t: "create", ...me });
    });
    ws.on("message", (data, binary) => inbound(() => {
      if (binary) return onBinary(data);
      const m = JSON.parse(data.toString());
      if (m.t === "joined") {
        b.id = m.you;
        code = m.code;
        resolve();
      } else if (m.t === "room") onRoom(m);
      else if (m.t === "error") {
        if (b.id === null) reject(Error("server: " + m.code));
        else console.error("Bot", index + 1, "error:", m.code);
      }
    }));
    ws.on("close", () => {
      clearInterval(b.sync);
      clearTimeout(b.timer);
      reject(Error("closed"));
      if (!stopping && bots.every((x) => x.ws.readyState >= 2)) finishRun("all sockets closed");
    });
  });

  function onBinary(data) {
    const m = wire.decode(data);
    if (m?.type === wire.CLOCK) {
      const t = now(), rtt = t - m.client;
      // The lowest round trip bounds the error best. It ages, so that drift is followed.
      b.rtt += 2;
      if (rtt <= b.rtt) {
        b.rtt = rtt;
        b.offset = m.server + rtt / 2 - t;
      }
      return;
    }
    if (m?.type !== wire.SNAP) return;
    if (b.lastSeq !== null) b.stats.missed += Math.max(0, wire.ahead(m.seq, b.lastSeq) - 1);
    b.ack = b.lastSeq = m.seq;
    const race = b.room?.phase === "race" && serverNow() >= b.room.go;
    if (!race || !b.session) return;
    const t = now(), server = serverNow();
    b.stats.snaps++;
    b.stats.down += data.length;
    if (b.lastSnap !== null) {
      b.stats.gaps.push(t - b.lastSnap);
      b.stats.time += t - b.lastSnap;
    }
    b.lastSnap = t;
    for (const [id, car] of m.cars) if (id !== b.id) b.stats.ages.push(server - b.room.go - car.t);
  }

  function onRoom(room) {
    b.room = room;
    const me = room.players.find((p) => p.id === b.id);
    if (room.phase === "loading" && me?.racing && b.round !== room.round) {
      b.round = room.round;
      prepare(room);
      b.json({ t: "loaded" });
    }
    if (room.phase === "race" && b.session && !b.timer) {
      b.stats.rounds++;
      b.due = now() + Math.random() * (1000 / wire.RATE);
      b.timer = setTimeout(drive, b.due - now());
    }
    if (room.phase === "results" || room.phase === "lobby") {
      clearTimeout(b.timer);
      b.timer = b.session = b.lastSnap = b.lastSeq = null;
    }
    // The bot that opened the room starts each race, when everybody is in.
    if (creator && index === 0 && room.host === b.id && (room.phase === "lobby" || room.phase === "results") &&
      room.players.filter((p) => p.connected).length >= Math.max(count, wire.MIN) && !b.starting) {
      b.starting = setTimeout(() => {
        b.starting = null;
        if (args.laps) b.json({ t: "settings", laps: Number(args.laps) });
        b.json({ t: "start" });
      }, room.phase === "results" ? 3000 : 200);
    }
  }

  function prepare(room) {
    const me = room.players.find((p) => p.id === b.id);
    // A race with nobody else in it: the bots do not see each other.
    const order = room.grid.map((id) => room.players.find((p) => p.id === id)?.car);
    const { laps, weather } = room.settings;
    const session = new AP.Session(track, { assist: 0, weather, laps }, order, null, { players: [me], you: b.id, seed: 0 });
    Object.assign(b, { session, sim: 0, speed: 0, done: false });
  }

  function drive() {
    const { session } = b, p = session.player;
    const race = serverNow() - b.room.go;
    // A process that was stalled resumes from now rather than simulating the backlog.
    if (race / 1000 - b.sim > 1) b.sim = race / 1000 - 1;
    while (race / 1000 - b.sim >= 1 / 90) {
      b.sim += 1 / 90;
      const t = b.sim + b.phase;
      // Each bot keeps its own lane and lifts now and then, so that the field spreads out.
      const lane = b.sim < 3 ? p.lat : b.lane + Math.sin(t * 0.4) * 0.6;
      session.step(1 / 90, {
        go: Math.sin(t * (0.5 + index * 0.03)) < 0.93,
        tilt: Math.max(-0.35, Math.min(0.35, (lane - p.lat) * 0.12)),
      });
    }
    const interval = 1000 / wire.RATE;
    transmit(wire.encodeState({ ...wire.stateOf(p), t: race, a: (p.v - b.speed) / (interval / 1000) }, b.ack));
    b.speed = p.v;
    if (!b.done && p.finish) {
      b.done = true;
      b.json({ t: "finish", time: session.time, best: Number.isFinite(p.best) ? p.best : null });
    }
    do b.due += interval;
    while (b.due <= now());
    b.timer = setTimeout(drive, b.due - now());
  }

  return b;
}

const percentiles = (values) => {
  if (!values.length) return "-";
  const a = Float64Array.from(values).sort();
  return [0.5, 0.95, 0.99].map((q) => a[Math.min(a.length - 1, Math.floor(q * a.length))].toFixed(1)).join(" / ");
};

function finishRun(reason) {
  if (stopping) return;
  stopping = true;
  const all = bots.map((b) => b.stats);
  const seconds = (s) => s.time / 1000 || Infinity;
  const mean = (f) => all.reduce((n, s) => n + f(s), 0) / all.length;
  console.log(`\n${reason}: ${bots.length} bots, room ${code}, lag ${lag} ms, jitter ${jitter} ms, ` +
    `${all[0]?.rounds || 0} round(s), ${(mean((s) => s.time) / 1000).toFixed(1)} s of racing`);
  console.log("snapshots/s per bot      ", mean((s) => s.snaps / seconds(s)).toFixed(2));
  console.log("inter-arrival ms p50/95/99", percentiles(all.flatMap((s) => s.gaps)));
  console.log("state age ms p50/95/99    ", percentiles(all.flatMap((s) => s.ages)));
  console.log("bytes/s per bot (payload) ", "down", mean((s) => s.down / seconds(s)).toFixed(0),
    "up", mean((s) => s.up / seconds(s)).toFixed(0));
  console.log("server totals (payload)   ", "out", (all.reduce((n, s) => n + s.down / seconds(s), 0) / 1024).toFixed(1),
    "KiB/s, in", (all.reduce((n, s) => n + s.up / seconds(s), 0) / 1024).toFixed(1),
    "KiB/s,", all.reduce((n, s) => n + s.snaps, 0), "snapshots,", all.reduce((n, s) => n + s.missed, 0), "skipped");
  for (const b of bots) {
    clearInterval(b.sync);
    clearTimeout(b.timer);
    clearTimeout(b.starting);
    if (b.ws.readyState === 1) b.ws.send('{"t":"leave"}');
    b.ws.close();
  }
  setTimeout(() => process.exit(0), 500).unref();
}

process.on("SIGINT", () => finishRun("interrupted"));
if (args.seconds) setTimeout(() => finishRun("time is up"), Number(args.seconds) * 1000).unref();
try {
  // One after the other: the first may have to open the room.
  for (let i = 0; i < count && !stopping; i++) {
    bots.push(bot(i));
    await bots[i].ready;
    if (i === 0) console.log("Room", code);
  }
} catch (error) {
  console.error("Cannot join:", error.message);
  process.exit(1);
}
