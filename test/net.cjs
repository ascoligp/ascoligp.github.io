// Multiplayer client netcode on a simulated clock and network: real Sessions and the real client.js, a fake
// WebSocket and a small stand-in for the room server. Deterministic.
const assert = require("node:assert/strict");
for (const name of ["simulation/track", "simulation/field", "simulation/vehicle", "simulation/body", "simulation/engine",
  "net/protocol", "net/remote", "net/client"]) require("../src/" + name + ".js");
const tr = AP.trackFrom(require("../public/geo/track.json"));
const W = AP.wire;

// ---- simulated world ----
let now = 0, serial = 0, seed = 1;
const events = [];
Math.random = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
function at(time, fn) {
  const e = { time, id: serial++, fn };
  let i = events.length;
  while (i && events[i - 1].time > time) i--;
  events.splice(i, 0, e);
  return e;
}
function runTo(end) {
  while (events.length && events[0].time <= end) {
    const e = events.shift();
    now = e.time;
    if (!e.dead) e.fn();
  }
  now = end;
}
const kill = (e) => { if (e) e.dead = true; };
Object.defineProperty(globalThis, "performance", { value: { now: () => now }, configurable: true });
globalThis.setTimeout = (fn, ms) => at(now + ms, fn);
globalThis.clearTimeout = kill;
globalThis.setInterval = (fn, ms) => {
  const handle = {};
  const again = () => { handle.e = at(now + ms, () => { fn(); if (!handle.dead) again(); }); };
  again();
  return handle;
};
globalThis.clearInterval = (h) => { if (h) h.dead = true, kill(h.e); };
const storage = new Map();
globalThis.sessionStorage = { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v),
  removeItem: (k) => storage.delete(k) };
globalThis.document = { baseURI: "http://test/game/" };

// latency: milliseconds of one message, up or down.
const net = { up: () => 60 + (Math.random() - 0.5) * 60, down: () => 60 + (Math.random() - 0.5) * 60, stall: 0 };
const EPOCH = 1e6; // server clock minus client clock
let server;
function newServer() {
  server = { sockets: [], fresh: new Map(), seq: 0, log: [], refuse: null };
  const tick = () => {
    if (server.fresh.size) {
      const snap = W.encodeSnap(++server.seq, [...server.fresh]);
      for (const s of server.sockets) if (s.player != null) s.down(snap);
      server.fresh.clear();
    }
    server.timer = at(now + 1000 / W.RATE, tick);
  };
  tick();
}
class Socket {
  constructor(url) {
    assert.equal(url, "ws://test/game/rooms");
    this.readyState = 0;
    this.lastUp = this.lastDown = now;
    this.player = null;
    at(now + 100, () => {
      if (this.readyState !== 0) return;
      this.readyState = 1;
      server.sockets.push(this);
      this.onopen?.();
    });
  }
  // TCP: in order, and a stall holds back everything behind it.
  queue(way, last, fn) {
    const lag = net[way]() + (Math.random() < net.stall ? 250 : 0);
    this[last] = Math.max(this[last], now + lag);
    at(this[last], fn);
  }
  send(data) {
    this.queue("up", "lastUp", () => this.readyState === 1 && this.serve(data));
  }
  down(data) {
    this.queue("down", "lastDown", () => this.readyState === 1 && this.onmessage?.({ data }));
  }
  json(m) { this.down(JSON.stringify(m)); }
  serve(data) {
    if (typeof data !== "string") {
      const m = W.decode(data);
      if (m.type === W.CLOCK) this.down(W.encodeClock(m.client, now + EPOCH));
      else if (this.player != null) {
        server.fresh.set(this.player, new Uint8Array(data.slice(3)));
        server.log.push({ player: this.player, time: now });
      }
      return;
    }
    const m = JSON.parse(data);
    server.log.push(m);
    if (m.t === "create" || m.t === "join") {
      if (server.refuse) return this.json({ t: "error", code: server.refuse });
      this.player = m.token ? +m.token.slice(1) : server.sockets.filter((s) => s.player != null).length;
      this.json({ t: "joined", you: this.player, token: "k" + this.player, code: "ABCD" });
      this.json({ t: "room", code: "ABCD", phase: "lobby", players: [{ id: this.player, name: m.name, car: m.car }] });
    } else if (m.t === "hit") {
      for (const s of server.sockets) if (s !== this && s.player != null) s.json({ ...m, id: this.player });
    }
  }
  close() {
    this.readyState = 3;
    server.sockets = server.sockets.filter((s) => s !== this);
  }
  cut() {
    this.close();
    at(now + 30, () => this.onclose?.());
  }
}
globalThis.WebSocket = Socket;

// ---- clients: the loop of the game ----
function reset() {
  events.length = 0;
  storage.clear();
  net.stall = 0;
  newServer();
}
// Brings n clients into the room and on the grid. The start is 1 s after the call returns.
function race(n, cfg = {}, fps = 60) {
  reset();
  const clients = [];
  for (let i = 0; i < n; i++) {
    const c = { i, fps, key: () => ({ go: true }), hits: 0, statuses: [], rooms: [] };
    c.link = AP.net.connect({
      create: { name: "P" + i, car: i },
      onRoom: (room) => c.rooms.push(room),
      onHit: (m) => c.run.hitFrom(m),
      onError() {},
      onStatus: (s) => c.statuses.push(s),
    });
    clients.push(c);
    runTo(now + 1);
  }
  runTo(now + 2000);
  const players = clients.map((c) => ({ id: c.link.you, name: "P" + c.i, car: c.i }));
  const order = players.map((p) => p.car);
  const go = now + EPOCH + 1000;
  for (const c of clients) {
    assert(c.rooms.length && c.link.rtt > 0);
    c.run = new AP.Session(tr, { mode: 1, assist: 0, weather: 0, laps: 3, car: c.i, ...cfg }, order, null, {
      players, seed: 7, you: c.link.you,
      onHit: (p, normal, v, h) => (c.hits++, c.link.send({ t: "hit", p, n: normal, v, h })),
    });
    c.link.attach(c.run, go);
    let last = now;
    const frame = () => {
      const dt = Math.min(0.15, (now - last) / 1000);
      last = now;
      const t = (c.link.now() - go) / 1000;
      c.run.sync(t);
      if (t > 0) c.run.frame(dt, (step) => c.run.step(step, c.key(c.run)));
      c.link.pump(now);
      c.after?.();
      c.timer = at(now + 1000 / c.fps, frame);
    };
    at(now + c.i * 1.3, frame);
  }
  return { clients, go: go - EPOCH };
}
const quantiles = (a) => {
  a.sort((x, y) => x - y);
  const q = (f) => a[Math.min(a.length - 1, Math.floor(f * a.length))] ?? 0;
  return { p50: q(0.5), p95: q(0.95), max: a.at(-1) ?? 0, n: a.length };
};
const show = (label, q) => console.log(label.padEnd(20),
  `p50 ${q.p50.toFixed(3)}  p95 ${q.p95.toFixed(3)}  max ${q.max.toFixed(3)} m  (${q.n})`);
// Value of a recorded car at time t, interpolated.
function sampleAt(log, t) {
  let l = 0, h = log.length - 1;
  if (!log.length || t < log[0].t || t > log[h].t) return null;
  while (h > l + 1) {
    const m = (l + h) >> 1;
    if (log[m].t <= t) l = m;
    else h = m;
  }
  const a = log[l], b = log[h], f = (t - a.t) / Math.max(1e-9, b.t - a.t);
  return { s: AP.lerp(a.s, b.s, f), lat: AP.lerp(a.lat, b.lat, f), v: a.v };
}

// ---- position of the shown cars against the true ones ----
function accuracy(n, seconds, stall) {
  const world = race(n);
  net.stall = stall;
  const { clients } = world;
  const errors = { straight: [], corner: [], latStraight: [], latCorner: [] };
  // jerk: how much a shown car moves in one frame more or less than its speed says.
  const jerk = [];
  let back = 0, checked = 0;
  for (const c of clients) {
    c.log = [];
    // Different throttle and a weave: speeds change and the cars move across the road.
    c.key = (run) => ({ go: (run.t + c.i * 1.7) % 9 < 8.2 - c.i * 0.12, tilt: 0.22 * Math.sin(run.t * (0.9 + c.i * 0.07)) });
    const pending = [], shown = new Map();
    c.after = () => {
      const run = c.run, p = run.player;
      if (run.t > 0) c.log.push({ t: run.t, s: p.s, lat: p.lat, v: p.v });
      if (run.t < 3) return;
      for (const r of run.rivals) {
        const prev = shown.get(r.playerId);
        if (prev !== undefined) jerk.push(Math.abs(r.s - prev - r.v * (run.t - c.shownAt)));
        if (prev !== undefined && r.v > 5 && r.s < prev - 0.05) back++;
        shown.set(r.playerId, r.s);
        pending.push({ id: r.playerId, t: run.t, s: r.s, lat: r.lat });
      }
      c.shownAt = run.t;
    };
    c.pending = pending;
  }
  runTo(world.go + seconds * 1000);
  for (const c of clients)
    for (const x of c.pending) {
      const truth = sampleAt(clients.find((o) => o.link.you === x.id).log, x.t);
      if (!truth) continue;
      checked++;
      const corner = Math.abs(tr.at(truth.s).k) > 0.01;
      errors[corner ? "corner" : "straight"].push(Math.abs(x.s - truth.s));
      errors[corner ? "latCorner" : "latStraight"].push(Math.abs(x.lat - truth.lat));
    }
  assert(checked > 1000);
  const q = Object.fromEntries(Object.entries(errors).map(([k, a]) => [k, quantiles(a)]));
  console.log(`${n} players, 60±30 ms one way, stall probability ${stall}:`);
  show("  along, straight", q.straight);
  show("  along, corner", q.corner);
  show("  lateral, straight", q.latStraight);
  show("  lateral, corner", q.latCorner);
  show("  frame ripple", quantiles(jerk));
  console.log("  backward steps", back);
  return { q, back };
}
{
  const calm = accuracy(2, 45, 0);
  assert(calm.q.straight.p95 < 1 && calm.q.corner.p95 < 1.2 && calm.q.straight.max < 4);
  assert(calm.q.latStraight.p95 < 0.25 && calm.q.latCorner.p95 < 0.4);
  assert.equal(calm.back, 0);
  const rough = accuracy(12, 25, 0.004);
  assert(rough.q.straight.p95 < 1.2 && rough.q.corner.p95 < 1.5 && rough.q.straight.max < 8);
  assert(rough.q.latStraight.p95 < 0.3 && rough.q.latCorner.p95 < 0.5);
  assert.equal(rough.back, 0);
}

// ---- contacts ----
// Two cars on the start straight, placed just after the start and driven from there.
function pair(a, b) {
  const world = race(2, { damage: 2 });
  const { clients } = world;
  runTo(world.go - 20);
  for (const c of clients) c.key = () => ({});
  [a, b].forEach((x, i) => {
    Object.assign(clients[i].run.player, x);
    Object.assign(clients[1 - i].run.rivals[0], x);
  });
  return world;
}
{
  // Side by side, both steering into each other.
  const { clients, go } = pair({ s: 100, lat: -1.3, v: 30 }, { s: 100, lat: 1.3, v: 30 });
  const [a, b] = clients;
  a.key = () => ({ go: true, tilt: 0.4 });
  b.key = () => ({ go: true, tilt: -0.4 });
  const views = [], truth = [];
  a.after = () => {
    if (a.run.t < 1) return;
    views.push(a.run.rivals[0].lat - a.run.player.lat, b.run.player.lat - b.run.rivals[0].lat);
    truth.push(b.run.player.lat - a.run.player.lat);
  };
  runTo(go + 3000);
  show("side: gap in views", quantiles(views.slice()));
  show("side: true gap", quantiles(truth.slice()));
  const q = quantiles(truth);
  assert(q.p50 > 1.85 && q.p50 < 2.7 && q.max < 3.6, "side contact separates");
  assert(quantiles(views).p50 > 1.85);
  assert(a.hits && b.hits && a.hits <= 20 && b.hits <= 20);
  console.log("  dents sent", a.hits, b.hits, "in 2 s");
}
{
  // A fast car runs into the back of a slow one. Too close for the assisted brakes.
  const { clients, go } = pair({ s: 130, lat: 0, v: 20 }, { s: 122, lat: 0.3, v: 42 });
  const [front, back] = clients;
  front.key = (run) => ({ go: run.player.v < 20 });
  back.key = () => ({ go: true });
  let min = Infinity, previous = null, reversals = 0, jump = 0, lastStep = 0, shownMin = Infinity, frontPush = 0;
  back.after = () => {
    const s = back.run.player.s, gap = front.run.player.s - s;
    if (back.run.t < 0.05) return;
    // Packets sent before the cars were placed are still on their way at first.
    min = Math.min(min, gap);
    if (back.run.t > 0.5) shownMin = Math.min(shownMin, back.run.rivals[0].s - s);
    if (previous !== null) {
      const d = s - previous;
      if (d < -0.02 && lastStep > 0) reversals++;
      jump = Math.max(jump, Math.abs(d));
      lastStep = d;
    }
    previous = s;
  };
  runTo(go + 5000);
  console.log("nose to tail: true gap min", min.toFixed(2), "shown gap min", shownMin.toFixed(2),
    "reversals", reversals, "longest frame move", jump.toFixed(2), "m, speeds", front.run.player.v.toFixed(1), back.run.player.v.toFixed(1));
  assert(min > 3.5, "never passes through");
  assert(reversals <= 2 && jump < 1.2, "no oscillation, no teleport");
  assert(back.run.player.v < front.run.player.v + 3);
  assert(front.run.player.s - back.run.player.s > 5);
  // Dents reach the other browser.
  assert(back.run.player.body && front.run.rivals[0].body, "own dent and relayed dent of the rear car");
  assert(front.run.player.body && back.run.rivals[0].body, "dents of the front car");
  assert(front.hits && back.hits);
}
{
  // A correction that puts a car on top of the own one must not wreck it.
  const { clients, go } = pair({ s: 100, lat: 0, v: 30 }, { s: 140, lat: 0, v: 30 });
  const run = clients[0].run;
  run.damage = 1;
  runTo(go + 500);
  const s = run.player.s, rival = run.rivals[0];
  rival.s = s + 1;
  rival.lat = run.player.lat + 0.2;
  AP.remoteField.advance(run, 0);
  assert.equal(run.player.damage, 0);
  assert(Math.abs(run.player.s - s) < 0.4);
}

{
  // A car stopped dead (a wall, a push back) is not left shown metres ahead of where it is.
  const { clients, go } = pair({ s: 100, lat: -2, v: 0 }, { s: 100, lat: 2, v: 40 });
  const [a, b] = clients;
  a.key = () => ({});
  b.key = () => ({ go: true });
  runTo(go + 1000);
  b.run.player.v = 0;
  b.run.player.s -= 3;
  b.key = () => ({});
  runTo(now + 600);
  const error = a.run.rivals[0].s - b.run.player.s;
  console.log("sudden stop: error after 0.6 s", error.toFixed(2), "m");
  assert(Math.abs(error) < 0.5);
}

// ---- pit stop, silence, classification ----
{
  const world = race(2, { laps: 3, damage: 2 });
  const { clients, go } = world;
  const [a, b] = clients;
  runTo(go - 20);
  b.key = () => ({});
  Object.assign(a.run.player, { s: tr.entry - 60, v: 25, damage: 0.5 });
  a.run.pitRequest = true;
  Object.assign(b.run.rivals[0], { s: tr.entry - 60 });
  let seen = false, stopped = 0, worst = 0, repaired = false, service = 0, released = false;
  const log = [];
  a.after = () => {
    if (a.run.player.choosing) a.run.chooseTyre(1);
    log.push({ t: a.run.t, s: a.run.player.s, lat: a.run.player.lat, v: a.run.player.v });
  };
  const shown = [];
  b.after = () => {
    const r = b.run.rivals[0];
    if (r.pit < 0) return;
    seen = true;
    if (r.v === 0) stopped++;
    repaired ||= r.served && r.damage === 0;
    // The crew at work, as the browser of the driver shows it.
    if (r.pitTime) {
      service = Math.max(service, r.pitTime);
      assert(r.pit === AP.pitRules.stop(r.id) && r.lat === AP.pitRules.offset && r.pendingTyre === 1);
      assert(AP.servicePose(r, b.run.t));
    }
    if (r.crewReleased != null) released = true;
    shown.push({ t: b.run.t, s: r.s });
  };
  runTo(go + 32000);
  for (const x of shown) {
    const truth = sampleAt(log, x.t);
    if (truth) worst = Math.max(worst, Math.abs(truth.s - x.s));
  }
  console.log("pit stop shown: frames stopped", stopped, "largest error", worst.toFixed(2), "m");
  assert(seen && stopped > 200 && repaired && worst < 3);
  assert(service > 4.5 && released && b.run.rivals[0].compound === 1 && b.run.rivals[0].pitVisits === 1);
  assert.equal(b.run.rivals[0].pit, a.run.player.pit < 0 ? -1 : b.run.rivals[0].pit);

  // A state older than the last one is ignored.
  const rival = b.run.rivals[0];
  const newest = rival.net.e, shownAt = rival.s;
  b.run.receive([[a.link.you, { ...newest, t: newest.t - 100, s: 5 }]]);
  assert(rival.net.e === newest && rival.s === shownAt);
  // Silence: the car becomes a ghost.
  assert(!rival.stale);
  b.after = null;
  kill(a.timer);
  runTo(now + 1600);
  assert(rival.stale && !b.run.solid(rival));
  Object.assign(b.run.player, { s: rival.s, lat: rival.lat, pit: -1, merging: false });
  const own = b.run.player.s;
  AP.remoteField.advance(b.run, 1 / 90);
  b.run.updateAero(b.run.player);
  assert.equal(b.run.player.s, own);
  assert.equal(b.run.player.tow, 0);
  // Official times rank before distance.
  b.run.player.s = 1;
  b.run.result(a.link.you, 100);
  assert.equal(b.run.order()[0], rival);
  assert.equal(b.run.position, 2);
  b.run.result(b.link.you, 99);
  assert.equal(b.run.position, 1);
  assert(b.run.finished);
  b.run.drop(a.link.you);
  assert(!b.run.rivals.length && b.run.cars.length === 1 && b.run.position === 1);
}
{
  // Alone after everyone left, the race runs to the end. Lap times follow the server clock.
  const { clients, go } = race(2, { laps: 1 });
  const [a, b] = clients;
  a.run.drop(b.link.you);
  kill(b.timer);
  runTo(go + 1000);
  // A tab stalls for 3 s: race time skips ahead.
  const before = a.run.t;
  kill(a.timer);
  const frame = () => {
    a.run.sync((a.link.now() - (go + EPOCH)) / 1000);
    a.run.frame(0.02, (step) => a.run.step(step, { go: true }));
  };
  at(now + 3000, frame);
  runTo(now + 3001);
  at(now + 16, frame);
  runTo(now + 17);
  assert(a.run.t - before > 2.9, "time cannot be paused");
  a.run.player.s = tr.L - 1;
  a.run.player.v = 30;
  for (let i = 0; i < 20 && !a.run.finished; i++) {
    runTo(now + 16.7);
    frame();
  }
  assert(a.run.finished && Math.abs(a.run.time - a.run.t) < 0.05 && a.run.position === 1);
}

{
  // A car breaks its suspension against the wall. The other view shows the same parts gone, with the direction of the
  // hit, and the car out of the race.
  const { clients, go } = pair({ s: 100, lat: -1.3, v: 30 }, { s: 160, lat: 0, v: 30 });
  const [a, b] = clients;
  runTo(go + 500);
  a.run.contact(a.run.player, [0.99, 0.3, 2.3], [-1, 0, 0.1], 28);
  assert(a.run.player.broken && a.run.player.retired !== null);
  runTo(go + 1200);
  const seen = b.run.rivals[0];
  assert.equal(seen.broken, a.run.player.broken);
  assert(seen.retired !== null && seen.broke.speed === 28 && seen.broke.normal[0] === -1);
  assert(b.run.player.broken === 0 && b.run.player.retired === null && b.run.position === 1);
  runTo(go + 12000);
  assert(a.run.finished && a.run.player.out && !a.run.player.finish);
}

// ---- wire: what the CT27 adds ----
{
  const run = race(1).clients[0].run;
  Object.assign(run.player, { v: 0, reverse: 2.5, vy: -7.25, yaw: -3, delta: -0.28, pitTime: 0.01, compound: 2, pendingTyre: 0 });
  const back = W.decode(W.encodeState({ ...W.stateOf(run.player), t: 5, a: 0 }, 9)).car;
  assert.deepEqual([back.v, back.vy, back.yaw, back.compound, back.pendingTyre], [-2.5, -7.25, -3, 2, 0]);
  assert(back.pitTime > 0 && Math.abs(back.steer + 0.5) < 0.01);
  assert.equal(W.decode(W.encodeState({ ...W.stateOf({ ...run.player, pendingTyre: null }), t: 5, a: 0 }, 9)).car.pendingTyre, null);
  // Every part has its bit in the frame, and an old car has none.
  assert(back.broken === 0 && back.retired === false);
  for (const broken of [...Object.values(AP.breakage.bit), 2 ** AP.breakage.names.length - 1]) {
    const car = W.decode(W.encodeState({ ...W.stateOf({ ...run.player, broken, retired: 3 }), t: 5, a: 0 }, 9)).car;
    assert(car.broken === broken && car.retired && car.served === back.served);
  }
  // A slide carries the car sideways, not where the nose points. Reverse goes back.
  const e = { ...back, t: 0, s: 100, lat: 0, yaw: 0.2, v: 30, vy: -30 * Math.tan(0.2), pit: -1, a: 0 };
  assert(Math.abs(AP.remoteField.predict(tr, e, 0.1, 0).lat) < 0.01);
  assert(AP.remoteField.predict(tr, { ...e, yaw: 0, v: -2.5, vy: 0 }, 0.1, 0).s < 99.8);
}
// ---- the same weather for everyone, whatever the frame rate and the stalls ----
{
  const drive = (seed, fps, stall) => {
    const run = new AP.Session(tr, { weather: 3, laps: 12 }, [0], null, { players: [{ id: 0, name: "w", car: 0 }], you: 0, seed });
    // Seed 5 starts dry and its first shower begins at 311 s. Include the next front as well.
    const rain = [];
    for (let i = 0; i < 960 * fps; i++) {
      const t = i / fps;
      if (stall && t > 340 && t < 344) continue;
      run.sync(t);
      run.frame(1 / fps, (dt) => run.step(dt, {}));
      if (i % (10 * fps) === 0) rain.push(run.rain, run.water);
    }
    return rain;
  };
  const a = drive(5, 60), b = drive(5, 30, true), other = drive(6, 60);
  assert.equal(a.length, 192);
  assert.equal(a.length, b.length);
  assert(Math.max(...a.slice(0, 62)) === 0 && a.at(-2) === 0);
  assert(Math.max(...a) > 0.3 && a.every((v, i) => Math.abs(v - b[i]) < 0.03), "weather differs");
  assert(a.some((v, i) => Math.abs(v - other[i]) > 0.1));
}
// ---- past the flag the others keep racing and the time stands ----
{
  const { clients, go } = race(2, { laps: 1 });
  const [a, b] = clients;
  runTo(go + 1000);
  kill(a.timer);
  // Within one tick of the line, whatever the phase of the clock.
  Object.assign(a.run.player, { s: tr.L - 0.3, v: 40 });
  const later = (fn) => { at(now + 16, fn); runTo(now + 16); };
  const clock = () => a.run.sync((a.link.now() - (go + EPOCH)) / 1000);
  later(() => { clock(); a.run.frame(0.016, (dt) => a.run.step(dt, { go: true })); });
  assert(a.run.finished);
  const time = a.run.time, rival = a.run.rivals[0].s, s = a.run.player.s;
  let done = false, frames = 0;
  while (!done && frames++ < 400) later(() => { clock(); a.link.pump(now); done = a.run.coolDown(0.016); });
  assert(done && frames > 180 && frames < 260, "about 3 s: " + frames);
  assert(a.run.time === time && a.run.player.s > s + 50 && a.run.rivals[0].s > rival + 20);
  assert(Math.abs(a.run.t - (a.link.now() - (go + EPOCH)) / 1000) < 0.03, "the clock went on");
}

// ---- clock ----
{
  reset();
  const up = net.up, down = net.down;
  // Same shortest way both directions; queues make one direction much worse.
  net.up = () => 35 + (Math.random() < 0.3 ? 0 : Math.random() * 150);
  net.down = () => 35 + (Math.random() < 0.6 ? 0 : Math.random() * 30);
  let ready = null;
  const link = AP.net.connect({ create: { name: "c", car: 0 }, onRoom: () => (ready ??= link.now() - now - EPOCH) });
  runTo(now + 2000);
  const early = link.now() - now - EPOCH;
  runTo(now + 40000);
  const late = link.now() - now - EPOCH;
  console.log("clock error under asymmetric jitter (up to 150 ms up, 30 ms down): first", ready.toFixed(1),
    "after 2 s", early.toFixed(1), "after 40 s", late.toFixed(1), "ms; rtt", link.rtt.toFixed(0));
  assert(Math.abs(ready) < 60 && Math.abs(early) < 20 && Math.abs(late) < 8);
  // Never backwards.
  let last = link.now();
  for (let i = 0; i < 600; i++) {
    runTo(now + 16);
    assert(link.now() > last);
    last = link.now();
  }
  net.up = up;
  net.down = down;
  link.leave();
}

// ---- reconnection ----
{
  reset();
  const statuses = [], errors = [];
  const handlers = { onRoom() {}, onStatus: (s) => statuses.push(s), onError: (e) => errors.push(e) };
  const link = AP.net.connect({ create: { name: "r", car: 3 }, ...handlers });
  runTo(now + 1000);
  assert.deepEqual(JSON.parse(storage.get("cento27-room")), { code: "ABCD", token: "k0" });
  server.sockets[0].cut();
  runTo(now + 2000);
  const rejoin = server.log.filter((m) => m.t === "join").at(-1);
  assert.deepEqual([rejoin.code, rejoin.token, rejoin.v], ["ABCD", "k0", W.VERSION]);
  assert.deepEqual(statuses, ["open", "lost", "open"]);
  // A dead socket: nothing comes back although pings go out.
  const dead = server.sockets[0];
  dead.down = () => {};
  runTo(now + 9500);
  assert(server.sockets[0] !== dead && statuses.at(-1) === "open", "watchdog");
  // A reload keeps the place for the same code only.
  AP.net.connect({ join: { code: "abcd", name: "r", car: 3 }, ...handlers });
  runTo(now + 1000);
  assert.equal(server.log.filter((m) => m.t === "join").at(-1).token, "k0");
  link.leave();
  assert(!storage.has("cento27-room") && statuses.at(-1) === "closed");
  // Another tab took the place: leave it there.
  reset();
  statuses.length = 0;
  AP.net.connect({ create: { name: "r", car: 3 }, ...handlers });
  runTo(now + 1000);
  const taken = server.sockets[0];
  taken.close();
  taken.onclose({ code: W.REPLACED });
  runTo(now + 5000);
  assert.deepEqual([statuses, server.sockets.length], [["open", "closed"], 0]);
  // Nobody answers for 30 s: give up.
  reset();
  statuses.length = 0;
  AP.net.connect({ create: { name: "r", car: 3 }, ...handlers });
  runTo(now + 1000);
  globalThis.WebSocket = class { constructor() { throw new Error("down"); } };
  server.sockets[0].cut();
  runTo(now + 45000);
  assert.deepEqual(statuses, ["open", "lost", "closed"]);
  globalThis.WebSocket = Socket;
  // No retry after a refusal.
  reset();
  statuses.length = 0;
  server.refuse = "no-room";
  AP.net.connect({ join: { code: "ZZZZ", name: "r", car: 1 }, ...handlers });
  runTo(now + 20000);
  assert.deepEqual([errors, statuses, server.log.filter((m) => m.t === "join").length], [["no-room"], ["closed"], 1]);
}

// ---- send cadence ----
for (const fps of [60, 144]) {
  const { go } = race(1, {}, fps);
  runTo(go);
  server.log.length = 0;
  runTo(go + 10000);
  const sent = server.log.filter((m) => m.player === 0).length / 10;
  console.log(`states sent at ${fps} fps: ${sent.toFixed(1)}/s`);
  assert(Math.abs(sent - W.RATE) < 0.6);
}

// ---- availability ----
(async () => {
  const reply = (v) => async (url) => (assert.equal(url, "http://test/game/rooms"), { ok: true, json: async () => ({ v }) });
  globalThis.fetch = reply(W.VERSION);
  assert.equal(await AP.net.available(), true);
  globalThis.fetch = reply(W.VERSION + 1);
  assert.equal(await AP.net.available(), false);
  globalThis.fetch = async () => { throw new Error("offline"); };
  assert.equal(await AP.net.available(), false);
  console.log("Multiplayer netcode OK");
})();
