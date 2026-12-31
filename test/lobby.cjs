// The multiplayer screens and game flow against a fake room server and a stub DOM.
const assert = require("node:assert/strict");
const path = require("path"),
  fs = require("fs");
global.window = global;
const storage = new Map();
global.localStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
};
global.innerWidth = 1420;
global.innerHeight = 820;
global.devicePixelRatio = 1;
const file = (src) =>
  require(path.resolve(__dirname, "..", src.startsWith("src/") ? src : "public/" + src));
global.Image = class { async decode() {} };
global.THREE = file("vendor/three.min.js");
const ctx = new Proxy(
  { createLinearGradient: () => ({ addColorStop() {} }) },
  { get: (t, p) => t[p] || (() => {}) },
);
global.fetch = async (f) => ({ ok: true, json: async () => file(f) });
const html = fs.readFileSync(path.resolve(__dirname, "../public/index.html"), "utf-8");
const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [], "duplicate ids: only the first one works");
const els = {},
  events = {};
let modalClosed = 0;
function el() {
  return {
    hidden: false,
    width: 300,
    height: 180,
    value: "",
    innerHTML: "",
    textContent: "",
    style: {},
    firstElementChild: { style: {} },
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener() {},
    showModal() {
      this.open = true;
    },
    close() {
      this.open = false;
      modalClosed++;
    },
    focus() {},
    getContext: (k) => (k === "2d" ? ctx : null),
    setAttribute() {},
    querySelector: () => el(),
  };
}
// The page elements, plus those that the dialogs create later.
for (const [, id] of html.matchAll(/id="([^"]+)"/g)) els[id] = Object.assign(el(), { hidden: / hidden[ >]/.test(html.split('id="' + id + '"')[1].split(">")[0] + ">") });
global.addEventListener = (e, f) => (events[e] = f);
global.matchMedia = () => ({ matches: false });
global.document = {
  documentElement: {},
  createElement: el,
  activeElement: { tagName: "BODY" },
  getElementById: (id) => (els[id] ??= el()),
  querySelectorAll: () => [],
  querySelector: el,
  fonts: { ready: Promise.resolve() },
  addEventListener: global.addEventListener,
};
global.location = { search: "?stanza=abcd", href: "https://example.test/game/?fps=1#x" };
let copied = "";
Object.defineProperty(global, "navigator", { configurable: true,
  value: { clipboard: { writeText: async (s) => (copied = s) } } });
let f = null;
global.requestAnimationFrame = (fn) => ((f = fn), 1);
global.cancelAnimationFrame = () => (f = null);

// The room server: it records what the page does and lets the test speak.
let server = 1e6, link = null, calls = null, attached = null;
const sent = [], log = [];
const fake = {
  available: async () => true,
  connect(options) {
    calls = options;
    return (link = {
      you: 0, code: "ABCD", rtt: 32, room: null, pumps: 0,
      now: () => server,
      send: (m) => sent.push(m),
      leave: () => log.push("leave"),
      attach: (run, go) => ((attached = { run, go }), log.push("attach")),
      detach: () => log.push("detach"),
      pump() { this.pumps++; },
    });
  },
};
for (const [, name] of html.matchAll(/<script src="(src\/[^"]+)"/g)) {
  if (name === "src/ui/lobby.js") AP.net = fake;
  file(name);
}

// Exercise the room and input flow with a stub WebGL renderer.
els.world.getContext = api => api === "webgl2" ? {isContextLost: () => false} : null;
AP.model.load = async () => ({});
global.makeWorld = async () => ({render() {}, scale() {}});

const act = (act, kv = {}) => events.click({ target: { closest: () => ({ dataset: { act, ...kv } }) } });
const press = (code) => events.keydown({ code, preventDefault() {} });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(test, what) {
  for (let i = 0; !test() && i < 500; i++) await sleep(10);
  assert(test(), what);
}
let m = performance.now();
const frames = (n) => {
  for (let i = 0; i < n; i++) {
    m += 100;
    server += 100;
    const next = f;
    f = null;
    if (!next) break;
    next(m);
  }
};
const evil = "<img onerror=x>";
const names = ["Anna", evil, "Beatrice Lunghissima", ...Array.from({ length: 9 }, (_, i) => "Pilota " + (i + 4))];
const players = (n, extra = {}) => names.slice(0, n).map((name, id) =>
  ({ id, name, car: id, connected: true, racing: false, loaded: false, finish: null, best: null, ...extra }));
const room = (phase, more = {}) => ({ t: "room", code: "ABCD", phase, round: 0, host: 0,
  settings: { laps: 3, weather: 0, wear: false, damage: 0 }, grid: [], go: null, players: players(12), ...more });
const racing = (phase, round, more = {}) => room(phase, { round, grid: names.map((_, i) => i),
  settings: { laps: 2, weather: 2, wear: true, damage: 1 }, players: players(12, { racing: true, loaded: true }), ...more });
const last = () => sent.at(-1);
const inside = () => els.inside.innerHTML;

(async () => {
  // An invite link opens the panel with the code filled in, once the server answers.
  await until(() => inside().includes("mpCode"), "the invite link does not open the panel");
  assert.equal(els.online.hidden, false);
  assert.equal(els.mpCode.value, "ABCD");
  await act("mpCreate");
  assert(!calls && els.mpError.textContent, "a room without a name");
  // Every key but Enter must reach the field: a handler that returns false would cancel it.
  for (const id of ["mpName", "mpCode"]) assert.notEqual(els[id].onkeydown({ key: "a", preventDefault() { assert.fail("key blocked"); } }), false);
  els.mpName.value = "  Anna  ";
  await act("mpJoin");
  assert.deepEqual(calls.join, { code: "ABCD", name: "Anna", car: 0 });
  calls.onError("no-room");
  assert(els.mpError.textContent.includes("Stanza non trovata"));
  assert.equal(els.mpCode.value, "ABCD");
  assert.equal(log.at(-1), "leave");
  await act("mpCreate");
  assert.deepEqual(calls.create, { name: "Anna", car: 0 });
  assert.equal(JSON.parse(storage.get("cento27-name")), "Anna");

  // Lobby: one player cannot start.
  calls.onRoom(room("lobby", { players: players(1) }));
  assert(inside().includes("mpPlayers"));
  assert.equal(els.mpStart.disabled, true);
  assert(els.mpNote.innerHTML.includes("2"));
  const built = inside();
  calls.onRoom(room("lobby"));
  assert.equal(inside(), built, "a new room message rebuilds the dialog");
  assert.equal(els.mpCount.innerHTML, "12/12");
  assert.equal(els.mpStart.disabled, false);
  assert(!els.mpPlayers.innerHTML.includes("<img"), "a name is not escaped");
  assert(els.mpPlayers.innerHTML.includes("&#60;img onerror=x&#62;"));
  assert.equal(els.mpCar1.disabled, true);
  assert.equal(els.mpCar0.disabled, false);
  assert(els.mpAnnounce.textContent.includes("È in stanza"));
  els.mpSetlaps.value = "5";
  els.mpSetlaps.onchange();
  assert.deepEqual(last(), { t: "settings", laps: 5 });
  await act("mpCar", { val: "0" });
  assert.deepEqual(last(), { t: "me", car: 0 });
  await act("mpShare");
  assert.equal(copied, "https://example.test/game/?stanza=ABCD");
  events.keydown({ code: "Enter", preventDefault() {} });
  await sleep(120);
  assert(link.pumps > 0 && !f, "the lobby must pump without a game loop");
  // A guest only reads the settings and waits for the host.
  calls.onRoom(room("lobby", { host: 2 }));
  assert(!els.mpSettings.innerHTML.includes("<select"));
  assert.equal(els.mpStart.hidden, true);
  assert(els.mpNote.innerHTML.includes("Beatrice"));
  calls.onRoom(room("lobby"));
  await act("mpStart");
  assert.deepEqual(last(), { t: "start" });

  // Loading: build the race with the room settings and wait for the others.
  calls.onRoom(racing("loading", 1));
  await until(() => last().t === "loaded", "never loaded");
  assert.equal(els.loading.hidden, false);
  assert.equal(els.loadLeave.hidden, false);
  assert(els.loadText.textContent.includes("12/12"));
  assert(!f && !log.includes("attach"));
  // Starting tyres while the others load: closing the panel keeps the ones for this weather.
  assert(els.modal.open && inside().includes('data-act="tyre"'));
  assert(!inside().includes('data-act="menu"'), "the picker leaves the race without telling the room");
  await act("tyre", { val: "1" });
  assert(!els.modal.open && !f, "the choice must not start the race");
  calls.onRoom(racing("race", 1, { go: server + 5000 }));
  assert.equal(log.at(-1), "attach");
  const { run } = attached;
  assert.equal(els.loading.hidden, true);
  assert.equal(run.rivals.length, 11);
  assert.equal(run.laps, 2);
  assert(run.wet && run.wear, "the room settings do not reach the session");
  assert.equal(run.player.compound, 1);
  frames(10);
  assert.equal(els.count.textContent, "");
  assert.equal(run.t, 0);
  frames(45);
  press("KeyW");
  frames(30);
  assert(els.kmh.textContent > 0, "the car does not move");
  assert(Math.abs(run.t - (server - attached.go) / 1000) < 0.11, "race time is not the server time");
  assert(!els.boardList.innerHTML.includes("<img"), "a name in the standings is not escaped");
  assert(els.boardList.innerHTML.includes("Anna"));
  // The names replace the timing tower of a local race, and the clock stays.
  assert(!els.board.hidden && els.tower.hidden && !els.timing.hidden);
  assert(els.lap.textContent.includes("/12"));
  assert.equal(els.ping.textContent, "32 ms");
  // Nothing pauses a room race.
  events.blur();
  document.hidden = true;
  events.visibilitychange();
  document.hidden = false;
  assert(!els.modal.open && f, "blur pauses a room race");
  press("Escape");
  assert(els.modal.open && inside().includes("Abbandona"));
  const t = run.t;
  frames(5);
  assert(run.t > t && f, "the race menu stops the race");
  await act("resume");
  assert(!els.modal.open && f);
  calls.onStatus("lost");
  frames(1);
  assert.equal(els.netWarn.hidden, false);
  calls.onStatus("open");
  // One driver leaves, one finishes.
  const field = racing("race", 1, { go: attached.go });
  field.players[3].racing = false;
  field.players[4].finish = 150;
  calls.onRoom(field);
  assert.equal(run.rivals.length, 10);
  assert.equal(run.cars.find((c) => c.playerId === 4).finish, 150);

  // The own finish.
  run.player.finish = 160;
  run.player.best = 75;
  frames(1);
  assert.deepEqual(last(), { t: "finish", time: 160, best: 75 });
  assert(!els.modal.open && f, "the car stops at the flag");
  frames(2);
  assert.equal(sent.filter((m) => m.t === "finish").length, 1);
  // The connection was down when it was sent: it goes out again with the next room, and once is enough.
  sent.length = 0;
  calls.onRoom(field);
  assert.deepEqual(last(), { t: "finish", time: 160, best: 75 });
  sent.length = 0;
  field.players[0].finish = 160;
  calls.onRoom(field);
  assert.equal(sent.length, 0);
  // The room may end while the car is still slowing down.
  calls.onRoom({ ...field, phase: "results" });
  assert(!els.modal.open && f, "the results cut the last metres");
  calls.onRoom(field);
  frames(40);
  assert(!f);
  assert(els.modal.open && inside().includes("mpResults"));
  assert(els.mpTitle.innerHTML.includes("2° posto"), els.mpTitle.innerHTML);
  assert(els.mpResults.innerHTML.includes("in pista") && els.mpResults.innerHTML.includes("ritirato"));
  assert(!els.mpResults.innerHTML.includes("<img"));
  assert.equal(els.mpStart.hidden, true);
  const pumps = link.pumps;
  await sleep(120);
  assert(link.pumps > pumps);
  field.phase = "results";
  field.players[0].finish = 160;
  calls.onRoom(field);
  assert.equal(els.mpStart.hidden, false);
  assert(els.mpResults.innerHTML.includes("non arrivato"));
  assert(!storage.has("cento27-times-piazza"), "a room race wrote a personal record");
  assert(![...storage.keys()].some((k) => k.includes("ghost")));
  assert.equal(JSON.parse(storage.get("cento27-game") || "{}").weather ?? 0, 0);

  // A new round, ended by the room before the own car arrives.
  await act("mpStart");
  sent.length = 0;
  calls.onRoom(racing("loading", 2));
  await until(() => last()?.t === "loaded", "round 2 never loaded");
  calls.onRoom(racing("race", 2, { go: server + 100 }));
  assert(els.modal.open);
  frames(5);
  assert(!els.modal.open, "the picker outlives the start");
  assert.equal(attached.run.player.compound, 2, "wet tyres by default in the rain");
  calls.onRoom(racing("results", 2));
  assert(!f && inside().includes("mpResults"), "the race goes on after the results");
  assert(!sent.some((s) => s.t === "finish"));
  await act("mpBack");
  assert.deepEqual(last(), { t: "lobby" });
  calls.onRoom(room("lobby", { round: 2 }));
  assert(inside().includes("mpPlayers"));
  assert.equal(els.menu.hidden, false);
  assert.equal(els.board.hidden, true);

  // Retiring keeps the place in the room; a late comer waits in the lobby.
  sent.length = 0;
  calls.onRoom(racing("loading", 3));
  await until(() => last()?.t === "loaded", "round 3 never loaded");
  calls.onRoom(racing("race", 3, { go: server }));
  frames(3);
  press("KeyP");
  await act("mpRetire");
  assert.deepEqual(last(), { t: "retire" });
  assert(!f && els.mpNote.innerHTML.includes("Gara in corso"));
  calls.onRoom(racing("race", 3, { go: server, players: players(12, { racing: false }) }));
  assert(inside().includes("mpPlayers"));

  // A broken drive shaft ends the race of the own car. The standings stay up while the others race.
  calls.onRoom(room("lobby", { round: 3 }));
  calls.onRoom(racing("loading", 4));
  await until(() => last()?.t === "loaded", "round 4 never loaded");
  calls.onRoom(racing("race", 4, { go: server }));
  frames(3);
  sent.length = 0;
  Object.assign(attached.run.player, { broken: AP.breakage.bit.shaftL, retired: 0, out: true });
  frames(2);
  assert.deepEqual(sent, [{ t: "retire" }]);
  assert(!f && els.modal.open && inside().includes("mpResults"));
  assert.equal(els.mpTitle.innerHTML, "Ritiro");
  assert(els.mpTime.innerHTML.includes("Semiasse rotto") && els.mpResults.innerHTML.includes("in pista"));
  const mine = players(12);
  mine[0].racing = false;
  calls.onRoom(racing("race", 4, { go: server, players: mine }));
  assert(inside().includes("mpResults") && els.mpResults.innerHTML.includes("ritirato"));
  mine[1].finish = 140;
  calls.onRoom(racing("results", 4, { go: server, players: mine }));
  assert(els.mpTitle.innerHTML === "Ritiro" && sent.length === 1);
  await act("mpLeave");
  assert.equal(log.at(-1), "leave");
  assert(!els.modal.open);

  // Single player is unchanged: tyres first, and it still pauses.
  await act("start");
  await until(() => inside().includes('data-act="tyre"'), "no tyre choice");
  await act("tyre", { val: "0" });
  await until(() => f, "single player did not start");
  assert.equal(els.board.hidden, true);
  frames(3);
  press("Escape");
  assert(els.modal.open && inside().includes("Ricomincia") && !f);
  await act("resume");
  events.blur();
  assert(els.modal.open && !f, "blur does not pause single player");
  await act("menu");
  console.log("Room panel, lobby, race, results and new rounds OK");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
