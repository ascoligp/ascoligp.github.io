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
global.THREE = file("vendor/three.min.js");
let ctx = new Proxy(
  { createLinearGradient: () => ({ addColorStop() {} }) },
  { get: (t, p) => t[p] || (() => {}) },
);
global.Image = class { async decode() {} };
global.fetch = async (f) => ({ ok: true, json: async () => file(f) });
const html = fs.readFileSync("public/index.html", "utf-8");
const els = {},
  events = {};
function el() {
  return {
    hidden: false,
    width: 300,
    height: 180,
    style: {},
    firstElementChild: { style: {} },
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener() {},
    showModal() {
      this.open = true;
    },
    close() {
      this.open = false;
    },
    replaceWith(canvas) { els[canvas.id] = canvas; },
    getContext: (k) => (k === "2d" ? ctx : null),
    setAttribute() {},
    append(child) { (this.children ??= []).push(child); },
    replaceChildren(...children) { this.children = children; },
    querySelector: () => el(),
  };
}
for (let [, id] of html.matchAll(/id="([^"]+)"/g)) els[id] = el();
global.addEventListener = (e, f) => (events[e] = f);
global.matchMedia = () => ({ matches: false });
global.document = {
  documentElement: {},
  createElement: () => el(),
  activeElement: { tagName: "BODY" },
  getElementById(id) {
    assert(els[id], id);
    return els[id];
  },
  querySelectorAll: () => [],
  querySelector: () => el(),
  fonts: { ready: Promise.resolve() },
  addEventListener: global.addEventListener,
};
let f = null, live;
global.requestAnimationFrame = (fn) => {
  f = fn;
  return 1;
};
global.cancelAnimationFrame = () => {
  f = null;
};
els.language = { focus() {} };
for (const [, name] of html.matchAll(/<script src="(src\/[^"]+)"/g)) file(name);
const act = (act, kv = {}) => events.click({ target: { closest: () => ({ dataset: { act, ...kv } }) } });
let m = performance.now();
async function ready() {
  for (let i = 0; !f && !els.modal.open && i < 200; i++) await new Promise((r) => setTimeout(r, 10));
  if (els.modal.open) {
    assert.equal(els.inside.innerHTML.match(/data-act="tyre"/g)?.length,3);
    assert.equal(f,null);
    assert.equal(els.count.textContent,"");
    const start=els.timer.textContent;
    m+=8000;
    await act("tyre",{val:els.inside.innerHTML.includes("bagnata") ? 2 : 0});
    frames(1);
    assert.equal(String(els.count.textContent),"3");
    assert.equal(els.timer.textContent,start);
  }
  assert(f, "animation did not start");
}
const frames = (n) => {
  for (let i = 0; i < n; i++) {
    m += 100;
    const next = f;
    f = null;
    if (!next) break;
    next(m);
  }
};
const press = (code) => events.keydown({ code, preventDefault() {} });
(async () => {
  const gl = { isContextLost: () => false };
  const supported = getContext => AP.openGraphics({ getContext });
  assert.equal(await supported((api, opts) => opts.powerPreference ? gl : null), gl);
  assert.equal(await supported((api, opts) => api === "webgl2" && !opts.antialias ? gl : null), gl);
  assert.equal(await supported((api, opts) => {
    if (api === "webgl2") throw Error("unavailable");
    return !opts.antialias ? gl : null;
  }), gl);
  let attempts = 0;
  assert.equal(await supported(() => ++attempts > 5 ? gl : null), gl);
  assert.equal(document.documentElement.lang, "it");
  await act("language");
  assert.equal(document.documentElement.lang, "en");
  assert(els.setters.innerHTML.includes("Time trial"));
  assert(els.setup.innerHTML.includes('data-act="damage"'));
  await act("guide");
  assert(els.inside.innerHTML.includes("Controls"));
  await act("info");
  assert(els.inside.innerHTML.includes("City geometry"));
  await act("dismiss");
  await act("language");
  assert(els.setters.innerHTML.includes("Prova a tempo"));
  await act("guide");
  assert(els.modal.open);
  await act("dismiss");
  // Only a WebGL scene may start. A failed launch can recover without a page reload.
  const oldCanvas = els.world;
  await act("tour");
  for (let i=0; !els.modal.open && i<150; i++) await new Promise(resolve=>setTimeout(resolve,10));
  assert(els.inside.innerHTML.includes('data-act="retry3D"') && !els.inside.innerHTML.includes("2D"));
  assert.equal(f,null);
  assert.notEqual(els.world,oldCanvas);
  assert.equal(typeof els.world.onpointerdown,"function");
  els.world.getContext = api => api === "webgl2" ? gl : null;
  AP.model.load = async () => ({});
  global.makeWorld = async (...args) => {
    assert.equal(args.at(-1),gl);
    return { render(view) { live=view.run; }, scale() {} };
  };
  await act("retry3D");
})().then(async () => {
  await ready();
  frames(3);
  await act("fly");
  frames(6);
  assert(els.trackPos.value > 0);
  await act("menu");
  // The panel gathers every setting and stays open while they change.
  await act("settings");
  const saved = () => JSON.parse(storage.get("cento27-game"));
  const panel = () => els.modal.open && els.inside.innerHTML.includes('class="config"');
  const offers = (name) => els.inside.innerHTML.includes('data-keyname="' + name + '"');
  for (const name of ["mode","weather","assist","damage","understeer","keySteer","keyPedals","camera"]) assert(offers(name), name);
  for (const name of ["gearbox","audio","car","language"]) assert(els.inside.innerHTML.includes('data-act="' + name + '"'), name);
  assert(!els.inside.innerHTML.includes('data-act="lapStep"'));
  await act("choice", { keyname: "mode", val: 1 });
  await act("lapStep", { val: 1 });
  assert(panel() && els.inside.innerHTML.includes("<output>4</output>"));
  await act("lapStep", { val: -1 });
  for (const name of ["commentary","teamRadio"]) {
    assert(els.inside.innerHTML.includes('data-act="' + name + '" aria-pressed="true"'), name);
    await act(name);
    assert(panel() && saved()[name] === false);
    await act(name);
  }
  assert(els.inside.innerHTML.indexOf('data-act="commentary"') < els.inside.innerHTML.indexOf("data-keyname"), "the voices are at the top of the panel");
  for (const name of ["wear","qualifying"]) {
    await act(name);
    assert(panel() && saved()[name]);
    await act(name);
  }
  await act("choice", { keyname: "mode", val: 0 });
  await act("car");
  assert(!panel());
  await act("dismiss");
  assert(panel(), "A dialog opened from the panel returns to it");
  await act("language", { val: "en" });
  assert(panel() && els.inside.innerHTML.includes("Understeer"));
  await act("language");
  // The usual handling of the car is the starting point.
  assert.equal(saved().understeer, AP.vehicle.stockUndersteer);
  await act("dismiss");
  assert(!els.modal.open);
  await act("weather");
  assert(!els.inside.innerHTML.includes("Variabile"));
  assert(els.setters.innerHTML.includes("Sport"));
  const choose = val => act("choice", { keyname: "assist", val });
  await choose(2);
  assert(JSON.parse(storage.get("cento27-game")).gearbox);
  await act("gearbox");
  await choose(1);
  await choose(2);
  assert.equal(JSON.parse(storage.get("cento27-game")).gearbox,0);
  await choose(0);
  await act("choice", { keyname: "weather", val: 2 });
  await act("start");
  await ready();
  frames(48);
  press("KeyW");
  frames(70);
  console.log("After gas", els.kmh.textContent, els.street.textContent, els.timer.textContent);
  assert(els.kmh.textContent > 0);
  press("KeyC");
  frames(2);
  press("Escape");
  assert(els.modal.open);
  // Halfway through a session only the settings that can still change are offered.
  await act("settings");
  assert(panel() && offers("understeer") && !offers("assist") && !offers("mode") && !offers("damage"));
  await act("choice", { keyname: "understeer", val: 0 });
  assert(panel() && live.cfg.understeer === 0);
  await act("choice", { keyname: "understeer", val: AP.vehicle.stockUndersteer });
  // The keyboard help is on by default and can change halfway too.
  for (const keyname of ["keySteer","keyPedals"]) {
    assert(offers(keyname) && live.cfg[keyname] === 1, keyname);
    await act("choice", { keyname, val: 0 });
    assert(panel() && live.cfg[keyname] === 0 && saved()[keyname] === 0, keyname);
    await act("choice", { keyname, val: 1 });
  }
  await act("gearbox");
  assert.equal(live.cfg.gearbox, 1);
  await act("gearbox");
  assert.equal(live.cfg.gearbox, 0);
  await act("dismiss");
  assert(els.modal.open && els.inside.innerHTML.includes('data-act="resume"'), "The panel returns to the pause menu");
  await act("resume");
  press("KeyW");
  frames(2650);
  assert(f && !els.modal.open && els.lap.textContent.includes("2 / ∞"));
  assert(!els.best.textContent.includes("––"));
  await act("menu");
  assert(JSON.parse(storage.get("cento27-ghost-ct27-v3-0-wet")).frames.length > 200);
  assert(!storage.has("cento27-ghost-ct27-v3-0-dry"));
  await act("choice", { keyname: "weather", val: 0 });
  await act("start");
  await ready();
  press("KeyW");
  frames(2250);
  const best = els.best.textContent;
  assert(storage.has("cento27-ghost-ct27-v3-0-dry"));
  await act("menu");
  await act("choice", { keyname: "weather", val: 1 });
  await act("start");
  await ready();
  frames(3);
  assert.equal(els.best.textContent, best);
  await act("menu");
  await act("language");
  await act("assist");
  for (const id of ["assist","steer","expert"]) assert(els.inside.innerHTML.includes("#"+id+'"'));
  await act("mode");
  assert(els.inside.innerHTML.includes("12 cars"));
  await act("choice", { keyname: "mode", val: 1 });
  await act("weather");
  assert(els.inside.innerHTML.includes("Variable") && els.inside.innerHTML.includes("#variable"));
  await act("damage");
  for (const id of ["safe","partial","impact"]) assert(els.inside.innerHTML.includes("#"+id+'"'));
  await act("choice", { keyname: "weather", val: 3 });
  await act("choice", { keyname: "mode", val: 0 });
  assert(els.setters.innerHTML.includes("Clear"));
  await act("choice", { keyname: "mode", val: 1 });
  assert(els.setup.innerHTML.includes("Qualifying"));
  assert(!els.setup.innerHTML.includes("10′"));
  els.lapsInput = { select() {} };
  await act("laps");
  assert(els.inside.innerHTML.includes('max="12"'));
  els.lapsInput.value = "20";
  await act("setLaps");
  assert(els.setup.innerHTML.includes("12 laps"));
  els.lapsInput.value = "3";
  await act("setLaps");
  await act("car");
  assert(els.inside.innerHTML.includes("Porta Tufilla"));
  assert.equal(els.inside.innerHTML.match(/name="squad"/g).length,6);
  els.inside.querySelector=()=>({value:"4"});
  els.raceNumber={value:"47"};
  await act("setDriver");
  assert(els.setup.innerHTML.includes("Porta Maggiore · 47"));
  await act("start");
  await ready();
  frames(2);
  assert(els.lap.textContent.includes("12/12"));
  press("KeyB");
  frames(1);
  assert(els.hint.textContent.includes("requested"));
  const pitPointer = () => events.pointerdown({
    button: 0, target: { closest: () => true }, preventDefault() {},
  });
  pitPointer();
  frames(1);
  assert(els.hint.textContent.includes("cancelled"));
  pitPointer();
  press("KeyW");
  for(let i=0;i<2400 && !els.modal.open;i++) frames(1);
  assert(els.inside.innerHTML.includes("Change tyres"));
  const stopped=els.timer.textContent;
  frames(10);
  assert.notEqual(els.timer.textContent,stopped);
  await act("tyre",{val:1});
  press("KeyW");
  for(let i=0;i<4800 && !els.touch.hidden;i++) frames(1);
  assert(!els.modal.open && els.touch.hidden);
  frames(15);
  assert(!els.modal.open && els.notice.textContent==="Chequered flag");
  frames(20);
  assert(els.modal.open && els.inside.innerHTML.includes("Finish"));
  assert.equal(els.inside.innerHTML.match(/<li /g).length, 12);
  assert.equal(els.inside.innerHTML.match(/\+\d+\.\d{3} s<\/b>/g).length, 11);
  await act("menu");
  await act("choice",{keyname:"damage",val:2});
  await act("start");
  await ready();
  frames(35);
  const wreck=live.rivals[0];
  live.contact(wreck,[1,0.3,1.5],[-1,0,0],70,2);
  frames(16);
  assert(els.modal.open && els.inside.innerHTML.includes("Red flag"));
  await act("tyre",{val:1});
  frames(60);
  assert(live.red.staged && live.player.compound===1 && !els.modal.open);
  frames(20);
  assert.equal(live.flag,"green");
  live.classify=()=>assert.fail("Do not advance the field after a DNF");
  live.player.v=38;
  live.contact(live.player,[1,0.3,1.5],[-1,0,0],70,2);
  frames(1);
  const atCrash=live.t;
  frames(22);
  assert(!els.retirement.hidden && els.race.hidden && !els.modal.open);
  assert(live.t-atCrash>0.45 && live.t-atCrash<0.6);
  frames(16);
  assert(els.modal.open && els.inside.innerHTML.includes("Retired"));
  await act("start");
  await ready();
  assert(els.retirement.hidden && !els.race.hidden && !live.player.out);
  assert(els.quali.hidden && !els.tower.hidden && els.timing.hidden && !els.splits.hidden);

  // The timing tower lists the running order with the interval to the car ahead.
  live.frame=()=>{};
  const cells=(car)=>els.towerRows.children.find(({children})=>children[2].textContent.endsWith(" "+car.number)).children;
  const [first,second,third]=live.rivals, tower=(t)=>{ live.t=t; frames(1); };
  assert.equal(els.towerRows.children.length,12);
  live.cars.forEach((car,i)=>Object.assign(car,{s:-10*i,pit:-1,retired:null,finish:null,best:Infinity,completed:0}));
  tower(1);
  live.cars.forEach((car,i)=>car.s+=1000);
  tower(21);
  assert.deepEqual(cells(first).map(c=>c.textContent).slice(0,5).filter(Boolean),
    [1,first.team.name.split(/[ ’]/).pop().slice(0,3).toUpperCase()+" "+first.number,"Interval","S"]);
  assert.equal(cells(second)[3].textContent,"+0.2");
  assert(cells(first)[5].hidden && cells(live.player)[6].hidden);
  // A standing car keeps losing time, a pass swaps the rows and a lost lap is counted.
  first.s+=300;
  tower(27);
  assert.equal(cells(second)[3].textContent,"+6.2");
  second.s=first.s+50;
  second.best=99;
  live.penalty=5;
  tower(28);
  assert.equal(cells(second)[0].textContent,1);
  assert.equal(cells(second)[3].textContent,"Interval");
  assert(!cells(second)[5].hidden && !cells(live.player)[6].hidden && cells(first)[6].hidden);
  assert.equal(cells(live.player)[6].textContent,"+5s");
  second.s+=live.tr.L;
  first.pit=40;
  tower(29);
  assert.equal(cells(first)[3].textContent,"BOX");
  first.pit=-1;
  third.retired=29;
  tower(30);
  assert.equal(cells(first)[3].textContent,"+1 lap");
  assert.equal(cells(third)[3].textContent,"OUT");
  assert.equal(cells(third)[0].textContent,12);
  // After a restart the old passages on the grid do not count.
  second.s=first.s+9;
  tower(40);
  assert.equal(cells(first)[3].textContent,"");
  second.s+=100;
  tower(41);
  first.s+=100;
  tower(42);
  assert.equal(cells(first)[3].textContent,"+1.1");

  // The qualifying card follows the lap, one sector at a time.
  await act("menu");
  await act("qualifying");
  await act("start");
  await ready();
  const L=live.tr.L, me=live.player, rival=live.rivals[0], colours=AP.sectorColors;
  live.frame=()=>{};
  const cross=(car,s,t)=>{ live.t=t; car.s=s; live.timing(car); frames(1); };
  const bars=()=>[0,1,2].map(i=>els["qualiBar"+i].style.background);
  frames(1);
  assert(!els.quali.hidden && els.tower.hidden && els.timing.hidden && els.splits.hidden);
  assert.equal(els.qualiLap.textContent,"OUT LAP");
  assert.equal(els.qualiHolder.textContent,"No time yet");
  assert.equal(els.qualiClock.textContent,"10:00");
  for(const car of [me,rival]) Object.assign(car,{pit:-1,outLap:0,completed:1,lapStart:100});
  cross(rival,L+1200,135);
  cross(rival,L+2340,175);
  cross(rival,2*L,200);
  assert.equal(els.qualiBest.textContent,"1:40.000");
  assert.equal(els.qualiHolder.textContent,rival.team.name+" "+rival.number);
  me.lapStart=200;
  cross(me,L+600,218);
  assert(Math.abs(parseFloat(els.qualiBar0.style.width)-50)<1e-6);
  assert.equal(els.qualiSplit0.textContent,"live");
  cross(me,L+1200,236);
  assert.equal(els.qualiSplit0.textContent,"36.000");
  cross(me,L+2340,275);
  assert.deepEqual(bars(),[colours.personal,colours.fastest,colours.neutral]);
  // The lap that takes the lead shows its gap to the time it had to beat, then makes way.
  cross(me,2*L,299.5);
  assert.equal(els.qualiLap.textContent,"1:39.500");
  assert.equal(els.qualiBest.textContent,"−0.500");
  assert.equal(els.qualiBest.style.color,colours.fastest);
  assert.deepEqual(bars(),[colours.personal,colours.fastest,colours.fastest]);
  cross(me,2*L+300,305);
  assert.equal(els.qualiLap.textContent,"0:05.500");
  assert.equal(els.qualiBest.textContent,"1:39.500");
  assert.deepEqual([0,1,2].map(i=>els["qualiSplit"+i].textContent),["live","",""]);
  cross(me,2*L+1200,337);
  assert.deepEqual(bars(),[colours.slower,colours.neutral,colours.neutral]);
  live.invalid=true;
  cross(me,2*L+2340,370);
  assert.equal(els.qualiHolder.textContent,"Lap invalid");
  assert.deepEqual(bars(),[colours.slower,colours.neutral,colours.neutral]);
  console.log("Controls, tour, time trial, 12-car race, timing tower and qualifying card OK");
});
