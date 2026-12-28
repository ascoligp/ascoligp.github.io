// Room server over real sockets, and the static caching of serve.mjs.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer, get, request } from "node:http";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import WebSocket from "ws";
import { attachRooms } from "../server/rooms.mjs";

const wire = globalThis.AP.wire;
const started = performance.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const opened = [];

async function connect(url) {
  const ws = new WebSocket(url, { perMessageDeflate: false });
  const c = { ws, inbox: [], waiting: new Set() };
  ws.on("message", (data, binary) => {
    c.inbox.push(binary ? { ...wire.decode(data), at: performance.now() } : JSON.parse(data.toString()));
    for (const check of [...c.waiting]) check();
  });
  c.closed = new Promise((r) => ws.on("close", (code) => r(code)));
  c.wait = (match, label = "message") => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("no " + label + ": " + JSON.stringify(c.inbox.slice(-2)))), 3000);
    function check() {
      const i = c.inbox.findIndex(match);
      if (i < 0) return;
      clearTimeout(timer);
      c.waiting.delete(check);
      const [found] = c.inbox.splice(i, 1);
      // Older rooms are stale by definition.
      if (found.t === "room") c.inbox = c.inbox.filter((m, j) => j >= i || m.t !== "room");
      resolve(found);
    }
    c.waiting.add(check);
    check();
  });
  c.room = async (match = () => true, label = "room") => (c.last = await c.wait((m) => m.t === "room" && match(m), label));
  c.error = async (code) => c.wait((m) => m.t === "error" && m.code === code, "error " + code);
  c.send = (m) => ws.send(typeof m === "string" || m instanceof ArrayBuffer ? m : JSON.stringify(m));
  // A round trip through the server: everything sent before has been handled.
  c.sync = async () => {
    const mark = Math.random();
    c.send(wire.encodeClock(mark));
    return c.wait((m) => m.type === wire.CLOCK && m.client === mark, "clock");
  };
  await new Promise((r, reject) => ws.once("open", r).once("error", reject));
  opened.push(c);
  return c;
}

const server = createServer((req, res) => res.end());
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = "ws://127.0.0.1:" + server.address().port + "/rooms";
const hub = attachRooms(server, { loadTimeout: 500, goDelay: 100, grace: 500, finishTimeout: 400 });

async function enter(message, c) {
  c ??= await connect(url);
  c.send({ v: wire.VERSION, ...message });
  const joined = await c.wait((m) => m.t === "joined", "joined");
  Object.assign(c, { id: joined.you, token: joined.token, code: joined.code });
  return c;
}
const create = (extra = {}) => enter({ t: "create", name: "Host", car: 3, ...extra });
const joinRoom = (code, extra = {}) => enter({ t: "join", code, name: "", car: 3, ...extra });
const player = (room, id) => room.players.find((p) => p.id === id);
const car = (t, s) => ({ t, s, lat: 1.5, yaw: 0.1, v: 50, pit: -1, a: 2, steer: 0, damage: 0, completed: 1,
  vy: 0.5, pitTime: 0, compound: 1, pendingTyre: null });

async function lobby() {
  const host = await create();
  assert.match(host.code, new RegExp("^[" + wire.alphabet + "]{" + wire.CODE + "}$"));
  let room = await host.room();
  assert.equal(room.phase, "lobby");
  assert.deepEqual([room.host, room.grid, room.go, room.players[0].car, room.players[0].name], [0, [], null, 3, "Host"]);

  host.send({ t: "start" });
  await host.error("not-enough");
  const stranger = await connect(url);
  stranger.send({ t: "create", v: 99 });
  await stranger.error("version");
  for (let i = 0; i < 10; i++) stranger.send({ t: "join", v: wire.VERSION, code: "ZZZZ" });
  await stranger.error("no-room");
  assert.equal(await stranger.closed, 1008, "code guessing is cut off");

  const all = [host];
  for (let i = 1; i < 12; i++) all.push(await joinRoom(host.code.toLowerCase()));
  room = await host.room((r) => r.players.length === 12);
  assert.equal(new Set(room.players.map((p) => p.car)).size, 12);
  assert.equal(player(room, 1).car, 2, "the other car of the same team comes first");
  assert.equal(player(room, 2).car, 0, "then the first free car");
  assert.equal(player(room, 1).name, "Pilota 2");
  const extra = await connect(url);
  extra.send({ t: "join", v: wire.VERSION, code: host.code });
  await extra.error("full");

  all[1].send({ t: "me", car: 3, name: " <Ada>  L " });
  room = await host.room((r) => player(r, 1).name === "Ada L");
  assert.equal(player(room, 1).car, 2, "a car in use is ignored");

  all[1].send({ t: "settings", laps: 9 });
  all[1].send({ t: "start" });
  await all[1].sync();
  host.send({ t: "settings", laps: 99, weather: 2, wear: true, damage: 3 });
  room = await host.room((r) => r.settings.weather === 2);
  assert.deepEqual(room.settings, { laps: 3, weather: 2, wear: true, damage: 0 });
  assert.equal(room.phase, "lobby");

  const clock = await host.sync();
  assert(clock.server > 0 && clock.server <= performance.now());
  return all;
}

// Every client sends its state at 30 Hz for a while and acknowledges what it receives, except `deaf`.
async function drive(all, go, seconds, deaf) {
  const acks = all.map(() => 0);
  const got = all.map(() => []);
  const collect = () => all.forEach((c, i) => {
    c.inbox = c.inbox.filter((m) => {
      if (m.type !== wire.SNAP) return true;
      got[i].push(m);
      if (c !== deaf) acks[i] = m.seq;
      return false;
    });
  });
  const listeners = all.map((c) => {
    c.ws.on("message", collect);
    return collect;
  });
  const begin = performance.now();
  let next = begin;
  while (performance.now() - begin < seconds * 1000) {
    const t = performance.now() - go;
    all.forEach((c, i) => c.send(wire.encodeState(car(t, i * 10), acks[i])));
    next += 1000 / 30;
    await sleep(Math.max(0, next - performance.now()));
  }
  await all[0].sync();
  all.forEach((c, i) => c.ws.off("message", listeners[i]));
  return got;
}

async function race(all) {
  const [host] = all;
  host.send({ t: "start" });
  let room = await host.room((r) => r.phase === "loading");
  assert.equal(room.round, 1);
  assert.deepEqual([...room.grid].sort((a, b) => a - b), all.map((c) => c.id));
  assert(room.players.every((p) => p.racing && !p.loaded));
  for (const c of all) c.send({ t: "loaded" });
  room = await host.room((r) => r.phase === "race");
  const remaining = room.go - (await host.sync()).server;
  assert(remaining > 0 && remaining <= 100);
  await sleep(remaining);

  const deaf = all[11];
  const got = await drive(all, room.go, 1.2, deaf);
  const gaps = got[0].slice(1).map((m, i) => m.at - got[0][i].at);
  assert(got[0].length >= 28 && got[0].length <= 40, "cadence " + got[0].length);
  assert(gaps.reduce((a, b) => a + b) / gaps.length < 45);
  const seen = new Map(got[0].flatMap((m) => m.cars));
  assert.equal(seen.size, 12, "every car is relayed");
  assert.equal(seen.get(all[4].id).s, 40);
  assert.equal(seen.get(all[4].id).lat, 1.5);
  assert(got[0].every((m, i) => !i || wire.ahead(m.seq, got[0][i - 1].seq) === 1));
  const thinned = got[11].length;
  assert(thinned < got[0].length * 0.75 && thinned > got[0].length * 0.25, "thinned " + thinned);

  // An older entry time never replaces a newer one.
  all[1].send(wire.encodeState(car(100000, 777), 0));
  all[1].send(wire.encodeState(car(5, 1), 0));
  const fresh = await host.wait((m) => m.type === wire.SNAP && m.cars.some(([id]) => id === all[1].id));
  assert.equal(fresh.cars.find(([id]) => id === all[1].id)[1].s, 777);

  all[2].send({ t: "hit", p: [1, 0, 0], n: [-1, 0, 0], v: 4, h: null, evil: 1 });
  const hit = await host.wait((m) => m.t === "hit", "hit");
  assert.deepEqual(hit, { t: "hit", id: all[2].id, p: [1, 0, 0], n: [-1, 0, 0], v: 4, h: null });
  all[2].send({ t: "hit", p: [1, 0], n: [-1, 0, 0], v: 4, h: null });
  all[2].send({ t: "hit", p: [1, 0, "0"], n: [-1, 0, 0], v: 4, h: null });
  all[2].send('{"t":"hit","p":[1,0,0],"n":[1,0,0],"v":1e999,"h":null}');
  for (let i = 0; i < 30; i++) all[2].send({ t: "hit", p: [1, 0, 0], n: [-1, 0, 0], v: 5, h: 1 });
  await all[2].sync();
  await host.sync();
  const relayed = host.inbox.filter((m) => m.t === "hit");
  assert(relayed.length >= 8 && relayed.length <= 11 && relayed.every((m) => m.v === 5), "hits " + relayed.length);

  // Drop and resume with the token.
  all[5].ws.terminate();
  await host.room((r) => !player(r, all[5].id).connected);
  const back = await joinRoom(host.code, { token: all[5].token });
  assert.equal(back.id, all[5].id);
  room = await back.room();
  assert(player(room, back.id).connected && player(room, back.id).racing);
  all[5] = back;

  // The host role moves at once.
  all[0].ws.close();
  room = await all[1].room((r) => r.host !== all[0].id);
  assert.equal(room.host, all[1].id);
  // ... and its grace expires during the race.
  room = await all[1].room((r) => r.players.length === 11, "grace expiry");
  assert(!room.grid.includes(all[0].id));

  const elapsed = () => (performance.now() - room.go) / 1000;
  all[1].send(wire.encodeState(car(200000, 900), 0));
  all[1].send({ t: "finish", time: 0.001, best: -4 });
  room = await all[1].room((r) => player(r, all[1].id).finish !== null);
  assert(Math.abs(player(room, all[1].id).finish - elapsed()) < 0.3, "impossible time replaced");
  assert.equal(player(room, all[1].id).best, null);
  all[1].send({ t: "finish", time: 999, best: 1 });
  all[2].send({ t: "finish", time: elapsed() + 9, best: 61.5 });
  room = await all[1].room((r) => player(r, all[2].id).finish !== null);
  assert(player(room, all[2].id).finish > elapsed() + 8, "penalties are kept");
  assert(player(room, all[1].id).finish < 100, "one finish per race");
  assert.equal(player(room, all[2].id).best, 61.5);
  all[3].send({ t: "retire" });
  await all[1].room((r) => !player(r, all[3].id).racing);
  // The rest never finish: the timeout after the first one ends the race.
  room = await all[1].room((r) => r.phase === "results", "finish timeout");
  assert.equal(hub.ticking && (await sleep(60), hub.ticking), false, "no ticks without a race");

  all[1].send({ t: "lobby" });
  room = await all[1].room((r) => r.phase === "lobby");
  assert(room.grid.length === 0 && room.go === null && room.players.every((p) => p.finish === null));
  for (const c of all.slice(1)) c.send({ t: "leave" });
  await all[11].sync();
  await all[1].sync();
  assert.equal(hub.rooms.size, 0, "an empty room closes");
}

async function lateJoiner() {
  const a = await create(), b = await joinRoom(a.code);
  a.send({ t: "start" });
  await a.room((r) => r.phase === "loading");
  const late = await joinRoom(a.code);
  let room = await late.room();
  assert.equal(player(room, late.id).racing, false);
  a.send({ t: "loaded" });
  // b never loads: the timeout starts the race anyway.
  room = await a.room((r) => r.phase === "race", "load timeout");
  assert(!player(room, b.id).loaded && !player(room, late.id).racing);
  // Everybody retires and nobody has finished: back to the lobby.
  a.send({ t: "retire" });
  b.send({ t: "retire" });
  await a.room((r) => r.phase === "lobby");
  for (const c of [a, b, late]) c.ws.close();
}

// The line is crossed while the connection is down: the time of the crossing counts, not that of the return.
async function offlineFinish() {
  const a = await create(), b = await joinRoom(a.code);
  a.send({ t: "start" });
  for (const c of [a, b]) c.send({ t: "loaded" });
  let room = await b.room((r) => r.phase === "race");
  await sleep(300);
  b.send(wire.encodeState(car(200, 10), 0));
  await b.sync();
  const time = (performance.now() - room.go) / 1000;
  b.ws.terminate();
  // The token again, from two tabs: the older one is told not to come back.
  const back = await b2(a, b), twin = await b2(a, b);
  assert.equal(await back.closed, wire.REPLACED);
  await sleep(1700);
  twin.send(wire.encodeState({ ...car(1500, 12000), completed: 3 }, 0));
  twin.send({ t: "finish", time, best: null });
  room = await a.room((r) => player(r, b.id)?.finish > 0);
  assert.equal(player(room, b.id).finish, time);
  // Without a single state on track there is nothing to go by but the clock.
  a.send({ t: "finish", time: 0.1, best: null });
  room = await a.room((r) => r.phase === "results");
  assert(player(room, a.id).finish > 1.7);
  for (const c of [a, twin]) c.ws.close();
}
const b2 = (a, b) => joinRoom(a.code, { token: b.token });

async function abuse() {
  const a = await create();
  for (const junk of ["{", "null", "[1]", '{"t":"nope"}', '{"t":"toString"}', new ArrayBuffer(5),
    wire.encodeClock(1, 2), '{"t":"me","name":{"toString":1}}', '{"t":"me","car":99}'])
    a.send(junk);
  await a.sync();
  assert.equal(a.ws.readyState, 1, "isolated bad input is ignored");
  a.send("x".repeat(2000));
  assert.equal(await a.closed, 1009);
  const b = await connect(url);
  for (let i = 0; i < 600; i++) b.send(wire.encodeClock(i));
  assert.equal(await b.closed, 1008, "flooding");
  const other = new WebSocket(url + "x");
  await new Promise((r) => other.on("error", r));
}

async function fetchRaw(address, headers = {}, method = "GET") {
  return new Promise((resolve, reject) => {
    const done = (res) => {
      const chunks = [];
      res.on("data", (d) => chunks.push(d));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    };
    (method === "GET" ? get : request)(address, { headers, method }, done).on("error", reject).end();
  });
}

// serve.mjs runs as the service runs it.
async function serve(script, env) {
  const child = spawn(process.execPath, ["--preserve-symlinks", "--preserve-symlinks-main", script, "--source"],
    { env: { ...process.env, PORT: "0", ...env }, stdio: ["ignore", "pipe", "inherit"] });
  let output = "";
  const address = await new Promise((resolve, reject) => {
    child.stdout.on("data", (d) => {
      output += d;
      const found = output.match(/http:\S+\//);
      if (found) resolve(found[0]);
    });
    child.on("exit", () => reject(Error("server stopped: " + output)));
  });
  return { address, output: () => output, stop: () => new Promise((r) => (child.on("exit", r), child.kill())) };
}

async function files() {
  const live = await serve(fileURLToPath(new URL("../scripts/serve.mjs", import.meta.url)));
  try {
    const { address } = live;
    const info = await fetchRaw(address + "rooms");
    assert.deepEqual([info.status, info.body.toString(), info.headers["cache-control"]], [200, JSON.stringify({ v: wire.VERSION }), "no-store"]);
    const source = await readFile(new URL("../src/net/protocol.js", import.meta.url));
    const plain = await fetchRaw(address + "src/net/protocol.js");
    assert(plain.body.equals(source) && !plain.headers["content-encoding"]);
    assert.equal(+plain.headers["content-length"], source.length);
    const packed = await fetchRaw(address + "src/net/protocol.js", { "accept-encoding": "gzip, br" });
    assert.equal(packed.headers["content-encoding"], "gzip");
    assert.equal(+packed.headers["content-length"], packed.body.length);
    assert(gunzipSync(packed.body).equals(source) && packed.headers.etag !== plain.headers.etag);
    assert.equal(packed.headers.vary, "Accept-Encoding");
    assert.equal(packed.headers["cache-control"], "no-cache");
    const same = await fetchRaw(address + "src/net/protocol.js",
      { "accept-encoding": "gzip", "if-none-match": "W/" + packed.headers.etag });
    assert.deepEqual([same.status, same.body.length], [304, 0]);
    const head = await fetchRaw(address + "src/net/protocol.js", {}, "HEAD");
    assert.deepEqual([head.status, head.body.length, +head.headers["content-length"]], [200, 0, source.length]);
    const image = await fetchRaw(address + "geo/satellite.jpg", { "accept-encoding": "gzip" });
    assert(image.status === 200 && !image.headers["content-encoding"]);
    for (const path of ["..%2fpackage.json", "src/..%2f..%2fpackage.json", "geo", "nothing"])
      assert.equal((await fetchRaw(address + path)).status, 404, path);
    const c = await connect(address.replace("http", "ws") + "rooms");
    c.send({ t: "create", v: wire.VERSION });
    await c.wait((m) => m.t === "joined");
    c.ws.close();
  } finally {
    await live.stop();
  }

  // A copy without the server module or ws: single player still works, and changed files are noticed.
  const dir = await mkdtemp(join(tmpdir(), "ascoli-"));
  try {
    await mkdir(join(dir, "scripts"));
    await mkdir(join(dir, "public"));
    await copyFile(new URL("../scripts/serve.mjs", import.meta.url), join(dir, "scripts", "serve.mjs"));
    await writeFile(join(dir, "public", "index.html"), "one");
    const bare = await serve(join(dir, "scripts", "serve.mjs"));
    try {
      assert.match(bare.output(), /Multiplayer off/);
      assert.equal((await fetchRaw(bare.address + "rooms")).status, 404);
      const first = await fetchRaw(bare.address);
      assert.equal(first.body.toString(), "one");
      await writeFile(join(dir, "public", "index.html"), "second");
      const next = await fetchRaw(bare.address, { "if-none-match": first.headers.etag });
      assert.deepEqual([next.status, next.body.toString()], [200, "second"]);
    } finally {
      await bare.stop();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

try {
  await race(await lobby());
  await lateJoiner();
  await offlineFinish();
  await abuse();
  await files();
} finally {
  for (const c of opened) c.ws.terminate();
  hub.close();
  server.close();
  server.closeAllConnections();
}
console.log("Rooms OK in", ((performance.now() - started) / 1000).toFixed(1), "s");
