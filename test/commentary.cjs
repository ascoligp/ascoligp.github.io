// What the commentator and the engineer say, on a real session moved by hand.
const assert = require("node:assert/strict");
const fs = require("node:fs");
for (const name of ["track", "field", "breakage", "vehicle", "engine"]) require("../src/simulation/" + name + ".js");
require("../src/ui/lines.js");
require("../src/ui/commentary.js");
const { script, line } = AP.lines;

// Both languages have the same commentary clips, the radio is only in English, and no placeholder is left.
const [it, en, radio] = [["it", "tv"], ["en", "tv"], ["en", "radio"]].map(([language, channel]) => script(language, channel));
assert.deepEqual(it.map((l) => l.id), en.map((l) => l.id));
assert.equal(new Set([...en, ...radio].map((l) => l.id)).size, en.length + radio.length);
for (const { id, text } of [...it, ...en, ...radio]) assert(/^[^{}]{5,}[.!]$/.test(text) && !text.includes("undefined"), id);
assert.deepEqual(line("it", "radio", "place", 0, 3), { id: "radio-place-0-3", channel: "radio", language: "en", text: "You are P three." });
assert.equal(line("en", "tv", "lead", 0, 5).text, "Sant’Emidio takes the lead!");
assert(line("it", "tv", "lead", 0, 5).text.startsWith("Sant’Emidio passa"));
for (const { id, language } of [...it, ...en, ...radio])
  assert(fs.existsSync("public/assets/voice/" + language + "/" + id + ".mp3"), language + " " + id);

const tr = AP.trackFrom(JSON.parse(fs.readFileSync("public/geo/track.json", "utf8")));
function stage(cfg, on = { tv: true, radio: true }) {
  const run = new AP.Session(tr, { mode: 1, weather: 0, assist: 0, laps: 3, damage: 1, car: 4, compound: 0, ...cfg },
    cfg.qualifying ? null : AP.grid.map((d) => d.id));
  const said = [];
  let free = 0, clock = 0, ended;
  const voices = AP.commentary.director({ random: () => 0, language: () => "it", busy: () => clock < free, wants: (channel) => on[channel],
    say(l, done) { said.push(l.id); free = clock + 2; ended = done; } });
  return { run, said, voices, finishLine() { free = 0; const done = ended; ended = null; done?.(); },
    // Lets seconds go by with every car where it is.
    wait(seconds) { for (let i = 0; i < seconds * 10; i++) { clock += 0.1; if (run.t > 0) run.t += 0.1; voices.update(run, 0.1); } },
    heard(id) { const found = said.some((s) => s.startsWith(id)); said.length = 0; return found; } };
}
const go = (s) => { s.run.t = 0.1; s.run.cars.forEach((c, i) => Object.assign(c, { s: 700 - 30 * i, v: 30, pit: -1 })); };

const race = stage({});
race.wait(3);
assert(race.heard("radio-ready"));
go(race);
race.wait(1);
assert(race.heard("tv-start"));
race.wait(20);
assert(race.heard("tv-early-0-0"));
const [first, second] = race.run.order(), me = race.run.player;
// A pass counts once it has lasted. A swap of a moment is not news.
second.s = first.s + 5;
race.wait(1);
second.s = first.s - 30;
race.wait(5);
assert(!race.heard("tv-lead"));
second.s = first.s + 5;
race.wait(8);
assert(race.heard("tv-lead"));
// A rival out of the race interrupts what is being said.
const lost = race.run.rivals.at(-1);
lost.retired = race.run.t;
race.wait(4);
assert(race.heard("tv-out-0-" + AP.teams.indexOf(lost.team)));
race.run.red = {};
race.wait(4);
assert(race.heard("tv-red"));
race.run.red = null;
race.wait(4);
assert(race.heard("tv-restart"));
race.run.penalty += 2;
race.wait(5);
assert(!race.heard("radio-penalty"), "A reset is not a penalty of the stewards");
race.run.penalty += 5;
race.wait(5);
assert(race.heard("radio-penalty"));
race.run.rain = race.run.water = 0.6;
race.wait(20);
assert(race.said.some((s) => s.startsWith("tv-rain")) && race.heard("radio-wets"));
// The player wins: the engineer speaks after the commentator, even once the frame loop has stopped.
Object.assign(me, { completed: 3, finish: race.run.t, s: 3 * tr.L });
race.wait(0.2);
race.voices.finish();
race.finishLine();
assert.deepEqual(race.said.map((s) => s.split("-")[1]), ["win", "won"]);
race.finishLine();
assert.equal(race.said.length, 2);

// Each voice has its own switch.
const mute = stage({}, { tv: false, radio: true });
go(mute);
mute.wait(30);
assert(mute.said.every((s) => s.startsWith("radio")));

const quali = stage({ qualifying: true });
go(quali);
quali.wait(5);
assert(quali.heard("tv-qualifying"));
quali.run.rivals[2].best = 99;
quali.wait(5);
assert(quali.heard("tv-pole"));

// Alone on the track only the engineer talks, about the laps.
const alone = stage({ mode: 0 });
go(alone);
alone.wait(3);
for (const [time, valid, key] of [[100, true, null], [98, true, "radio-best"], [90, false, "radio-invalid"]]) {
  alone.run.lapTimes.push(time);
  alone.run.lastValid = valid;
  if (valid) alone.run.player.best = time;
  alone.wait(5);
  if (key) assert(alone.heard(key), key);
  else assert.equal(alone.said.length, 0);
}
// A room of two: no twelve cars, no fastest lap, because only the own times are known, and no new lap
// between the last crossing of a rival and its official time.
{
  for (const name of ["net/protocol", "net/remote"]) require("../src/" + name + ".js");
  const run = new AP.Session(tr, { weather: 0, assist: 0, laps: 3, damage: 0 }, [0, 4], null,
    { players: [{ id: 1, name: "A", car: 0 }, { id: 2, name: "B", car: 4 }], you: 2, seed: 1 });
  const said = [], voices = AP.commentary.director({ random: () => 0.99, language: () => "it", busy: () => false, wants: () => true, say: (l) => said.push(l.id) });
  const wait = (seconds) => { for (let i = 0; i < seconds * 10; i++) run.t += 0.1, voices.update(run, 0.1); };
  const [rival] = run.rivals;
  Object.assign(rival, { s: 700, v: 30, pit: -1 });
  Object.assign(run.player, { s: 500, v: 30, pit: -1 });
  wait(30);
  assert(said.includes("tv-start-0") && !said.includes("tv-start-1"));
  rival.completed = 2;
  run.player.best = 90;
  wait(30);
  assert(said.some((id) => id.startsWith("tv-last")));
  rival.completed = 3;
  wait(30);
  assert(!said.some((id) => /^tv-(fastest|lap|win)/.test(id)), said.join());
  run.result(1, run.t);
  wait(5);
  assert(said.some((id) => id.startsWith("tv-win")));
}
console.log("Commentary OK · " + it.length + " commentary clips per language, " + radio.length + " for the radio");
