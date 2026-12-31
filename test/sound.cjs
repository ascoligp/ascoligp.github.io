// Engine note: revs from speed and gear, and the graph on a stand-in audio context.
const assert = require("node:assert/strict");
for (const name of ["track", "field", "vehicle", "engine"]) require("../src/simulation/" + name + ".js");
require("../src/ui/audio.js");
const { levels, limiter, idle, note, motor } = AP.engineSound;
const at = (kmh, gear, throttle = 1) => ({ v: kmh / 3.6, gear, throttle });
assert(Math.abs(note(at(335, 8), true).rpm - limiter) < 1);
assert.equal(note(at(0, 1, 0), true).rpm, idle);
assert(note(at(0, 1, 1), true).rpm > idle + 3000);
for (let g = 1; g < 8; g++) {
  const top = AP.gearTops[g - 1], after = note(at(top, g + 1), true, g + 1).rpm;
  assert(after < 0.9 * limiter && after > 0.6 * limiter);
}
// Speed that hovers around the change does not chatter in automatic. The sequential gearbox is heard at once.
assert.equal(note(at(243, 6), true, 7).gear, 7);
assert.equal(note(at(230, 6), true, 7).gear, 6);
assert.equal(note(at(243, 6), false, 7).gear, 6);

const params = [], waves = [];
const param = (owner) => {
  const p = { owner, value: 0, calls: [], cancelScheduledValues() {}, setTargetAtTime(v, t, tau) {
    assert(Number.isFinite(v) && Number.isFinite(t) && tau > 0);
    p.calls.push(v);
  } };
  params.push(p);
  return p;
};
const node = (kind) => ({ kind, gain: param(kind), frequency: param(kind), detune: param(kind), Q: param(kind),
  connect: (to) => to, start() {}, setPeriodicWave: (w) => waves.push(w) });
const ctx = { sampleRate: 8000, currentTime: 0, createGain: () => node("gain"), createBiquadFilter: () => node("filter"),
  createOscillator: () => node("osc"), createBufferSource: () => node("source"),
  createBuffer: (c, n) => ({ getChannelData: () => new Float32Array(n) }),
  createPeriodicWave: (real, imag) => ({ real, imag }) };
const set = motor(ctx, node("out"));
assert.equal(waves.length, 3);
for (const w of waves) {
  assert.equal(w.real.length, 49);
  let power = 0;
  for (let k = 0; k < 49; k++) power += (w.real[k] ** 2 + w.imag[k] ** 2) / 2;
  assert(Math.abs(power - 1) < 1e-3, "each table has the same loudness");
}
assert(Object.values(levels).every((l) => l.length === 48 && Math.max(...l) === 0));
const peak = () => Math.max(0, ...params.filter((p) => p.owner === "gain").flatMap((p) => p.calls.splice(0)));
set(1, { gear: 5, rpm: 11000 }, 1, 50);
const steady = peak();
set(1.02, { gear: 4, rpm: 11800 }, 0, 50);
assert(peak() > 2 * steady, "a downshift crackles");
set(2, { gear: 5, rpm: 10300 }, 1, 50);
assert(params.some((p) => p.owner === "filter" && p.calls.includes(-6)), "an upshift dulls the note");
console.log("Engine note, gear changes and audio graph OK");

// The voices of the commentary: read aloud by the device, stopped by silence, never by a voice that has already ended.
const spoken = [];
global.window = global;
global.speechSynthesis = { cancelled: 0, speak(words) { if (words.text) spoken.push(words); }, cancel() { this.cancelled++; } };
global.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
require("../src/ui/lines.js");
Object.values(AP.lines.recorded).forEach((voices) => { for (const channel in voices) voices[channel] = false; });
const cfg = { audio: true, teamRadio: true }, sound = AP.sound(cfg, () => true);
let ended = 0;
const say = (channel) => sound.say({ id: "x", channel, language: channel === "radio" ? "en" : "it", text: "Prova." }, () => ended++);
say("tv");
assert(sound.speaking() && spoken[0].lang === "it-IT");
spoken[0].onend();
assert(!sound.speaking() && ended === 1);
say("radio");
assert(spoken[1].lang === "en-GB" && spoken[1].pitch < spoken[0].pitch, "the engineer sounds different");
sound.quiet(true);
assert(sound.speaking());
sound.quiet();
spoken[1].onend();
assert(!sound.speaking() && ended === 1 && speechSynthesis.cancelled === 1);
cfg.audio = false;
say("tv");
assert.equal(spoken.length, 2);
console.log("Commentary voices OK");
