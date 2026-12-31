// Engine note of a 2019 V6 hybrid, synthesized. The levels were measured on an onboard lap: dB of
// each multiple of half the crank frequency, so the third is the half of the firing note and the sixth
// is the firing note. No recording is shipped.
(function ({ clamp, smooth }) {
  const levels = {
    // Full throttle below 9,000 rpm, full throttle near the limiter, closed throttle.
    low: [-39,-18,-6,-19,-42,-3,-41,-37,0,-20,-29,-18,-26,-41,-6,-24,-42,-14,-28,-31,-19,-33,-41,-15,-37,-39,-18,-27,-40,-16,-29,-41,-22,-34,-48,-30,-38,-48,-31,-35,-50,-48,-30,-42,-37,-36,-48,-35],
    load: [-22,-16,-6,-22,-24,0,-25,-21,-12,-28,-27,-14,-29,-30,-17,-30,-26,-10,-24,-30,-16,-27,-30,-20,-33,-31,-21,-32,-34,-31,-37,-38,-40,-33,-39,-31,-35,-41,-29,-38,-42,-34,-36,-39,-35,-41,-38,-34],
    coast: [-25,-16,0,-33,-33,-3,-14,-22,-3,-21,-37,-7,-21,-35,-8,-23,-40,-13,-21,-37,-16,-20,-25,-14,-23,-28,-13,-27,-38,-18,-37,-44,-22,-40,-44,-26,-45,-35,-32,-46,-46,-31,-38,-39,-37,-46,-47,-36],
  };
  const limiter = 11900, idle = 4500;

  // Crank speed from road speed and gear. The clutch slips in first. An automatic gearbox changes up and
  // down at one speed, so the ear waits for 3% less before it hears the lower gear.
  function note(p, automatic, heard = p.gear) {
    const kmh = p.v * 3.6, tops = AP.gearTops;
    const gear = automatic && p.gear === heard - 1 && kmh > 0.97 * tops[p.gear - 1] ? heard : p.gear;
    const floor = gear === 1 ? idle + 3700 * p.throttle : idle;
    return { gear, rpm: clamp(limiter * kmh / tops[gear - 1], floor, limiter * 1.02) };
  }

  // Works on a live or an offline context. set() is called once per frame.
  function motor(ctx, out) {
    const gain = (value, to) => {
      const g = ctx.createGain();
      g.gain.value = value;
      g.connect(to);
      return g.gain;
    };
    const filter = (type, hz, q, to) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = hz;
      f.Q.value = q;
      f.connect(to);
      return f;
    };
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate), data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    // An upshift dulls the note for a moment and does not silence it.
    const shelf = filter("highshelf", 900, 0, out);
    shelf.gain.value = 0;
    // No two combustions are alike: a few cents of drift.
    const drift = ctx.createGain();
    drift.gain.value = 420;
    noise.connect(filter("lowpass", 25, 0, drift));
    const start = ctx.currentTime;
    const voices = Object.entries(levels).map(([name, dB]) => {
      const amp = [0, ...dB.map((x) => 10 ** (x / 20))];
      const rms = Math.sqrt(amp.reduce((a, x) => a + x * x / 2, 0));
      // Same phases in the three tables, so that a crossfade never cancels a harmonic.
      const phase = (k) => Math.PI * k * k / dB.length;
      const wave = ctx.createPeriodicWave(Float32Array.from(amp, (x, k) => x / rms * Math.cos(phase(k))),
        Float32Array.from(amp, (x, k) => x / rms * Math.sin(phase(k))), { disableNormalization: true });
      const osc = ctx.createOscillator(), g = ctx.createGain();
      osc.setPeriodicWave(wave);
      osc.frequency.value = idle / 120;
      g.gain.value = 0;
      drift.connect(osc.detune);
      osc.connect(g).connect(shelf);
      osc.start(start);
      return { name, osc, gain: g.gain };
    });
    const branch = (type, hz, q) => {
      const g = ctx.createGain(), f = filter(type, hz, q, g);
      g.gain.value = 0;
      g.connect(out);
      noise.connect(f);
      return g.gain;
    };
    const road = branch("lowpass", 480, 0), hiss = branch("highshelf", 3000, 0), crackle = branch("bandpass", 460, 0.7);
    noise.start(start);
    let gear = 0, changed = -9, up = false;
    return function set(t, n, gas, v) {
      // The exhaust crackles with the throttle closed at high revs.
      const rumble = 1.9 * (1 - gas) * smooth((n.rpm - 7000) / 3000);
      if (gear && n.gear !== gear) {
        changed = t;
        up = n.gear > gear;
        if (up) {
          shelf.gain.cancelScheduledValues(t);
          shelf.gain.setTargetAtTime(-6, t, 0.012);
          shelf.gain.setTargetAtTime(0, t + 0.09, 0.09);
        } else {
          crackle.cancelScheduledValues(t);
          crackle.setTargetAtTime(7, t, 0.012);
          crackle.setTargetAtTime(rumble, t + 0.07, 0.035);
        }
      }
      gear = n.gear;
      const age = t - changed;
      if (up || age > 0.2) crackle.setTargetAtTime(rumble, t, 0.04);
      // The driveline rings after an upshift. The throttle blip of a downshift overshoots.
      const ring = age > 0.6 ? 0 : up ? 0.012 * Math.exp(-age / 0.12) * Math.sin(75 * age) : 0.025 * Math.exp(-age / 0.07);
      const high = smooth((n.rpm - 8600) / 1700), volume = 0.42 + 0.58 * gas;
      const share = { low: gas * (1 - high), load: gas * high, coast: 1 - gas };
      for (const { name, osc, gain: g } of voices) {
        osc.frequency.setTargetAtTime(n.rpm * (1 + ring) / 120, t, 0.012);
        g.setTargetAtTime(volume * Math.sqrt(share[name]), t, 0.03);
      }
      const wind = Math.min(1, v / 75) ** 1.5;
      road.setTargetAtTime(2.6 * wind, t, 0.1);
      hiss.setTargetAtTime(0.1 * wind + 0.08 * gas, t, 0.1);
    };
  }
  AP.engineSound = { levels, limiter, idle, note, motor };
})(AP);
AP.sound = function (cfg, isDriving) {
  let audio = null, voice = null, call = 0, unlocked = false;
  const speech = window.speechSynthesis;
  function prepareAudio() {
    if (!cfg.audio) return;
    // iPhone only reads aloud later on if the first sentence, even empty, starts inside a tap.
    if (speech && !unlocked) speech.speak(new SpeechSynthesisUtterance(""));
    unlocked = true;
    try {
      if (!audio) {
        const ctx = new (window.AudioContext || window.webkitAudioContext)(),
          volume = ctx.createGain();
        volume.gain.value = 0;
        volume.connect(ctx.destination);
        const engine = AP.engineSound.motor(ctx, volume);
        const clips = ["stay-out", "box", "are-you-ok"].map(name =>
          fetch("assets/" + name + ".wav").then(r => r.arrayBuffer())
            .then(data => ctx.decodeAudioData(data)).catch(() => null));
        // Filtered noise tracks tread scrub independently of engine speed.
        const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const samples = buffer.getChannelData(0);
        for (let i=0; i<samples.length; i++) samples[i] = Math.random()*2-1;
        const noise = ctx.createBufferSource(), rubber = ctx.createBiquadFilter(), tyres = ctx.createGain();
        noise.buffer = buffer;
        noise.loop = true;
        rubber.type = "bandpass";
        rubber.frequency.value = 1400;
        tyres.gain.value = 0;
        noise.connect(rubber).connect(tyres).connect(ctx.destination);
        noise.start();
        audio = { ctx, volume, engine, clips, tyres, gear: 1 };
      }
      audio.ctx.resume().catch(() => {});
    } catch {}
  }
  function stopRadio() {
    call++;
    const old = voice;
    voice = null;
    if (old) old.stop();
  }
  async function radio(requested) {
    if (!cfg.teamRadio) return;
    stopRadio();
    if (!cfg.audio || !audio) return;
    const token = call, buffer = await audio.clips[requested==="retired" ? 2 : +requested];
    if (!buffer || token !== call || !isDriving()) return;
    const source = audio.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(audio.ctx.destination);
    source.onended = () => { if (voice === source) voice = null; };
    voice = source;
    source.start();
  }
  // The recorded clip of a sentence of ui/lines.js. The engineer goes through the narrow band of a radio.
  async function play({ id, channel }, language, ended) {
    const token = call, { ctx } = audio, holder = voice = { stop() {} };
    const done = () => {
      if (voice !== holder) return;
      voice = null;
      ended();
    };
    try {
      const reply = await fetch("assets/voice/" + language + "/" + id + ".mp3");
      const buffer = await ctx.decodeAudioData(await reply.arrayBuffer());
      if (token !== call) return;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      if (channel === "radio") {
        const low = ctx.createBiquadFilter(), high = ctx.createBiquadFilter();
        // The band alone is quieter than the commentator, and plain gain would clip its peaks.
        const level = ctx.createDynamicsCompressor(), gain = ctx.createGain();
        level.threshold.value = -36;
        level.ratio.value = 8;
        gain.gain.value = 1.25;
        low.type = "highpass";
        low.frequency.value = 450;
        high.type = "lowpass";
        high.frequency.value = 2800;
        source.connect(low).connect(high).connect(level).connect(gain).connect(ctx.destination);
      } else source.connect(ctx.destination);
      source.onended = done;
      holder.stop = () => source.stop();
      source.start();
    } catch { done(); }
  }
  // The voice of the device reads the sentence, lower and slower for the engineer.
  function read({ text, channel }, language, ended) {
    const words = new SpeechSynthesisUtterance(text), engineer = channel === "radio";
    words.lang = language === "it" ? "it-IT" : "en-GB";
    words.rate = engineer ? 1.1 : 1.2;
    words.pitch = engineer ? 0.8 : 1.1;
    // Some browsers never report the end of a sentence.
    const timer = setTimeout(() => finish(), 12000);
    const holder = voice = { words, stop() { clearTimeout(timer); speech.cancel(); } };
    const finish = () => {
      clearTimeout(timer);
      if (voice !== holder) return;
      voice = null;
      ended();
    };
    words.onend = words.onerror = finish;
    speech.speak(words);
  }
  function say(line, language, ended) {
    stopRadio();
    if (!cfg.audio) return;
    if (AP.lines.recorded[language]) { if (audio) play(line, language, ended); }
    else if (speech) {
      if (line.channel === "radio") tone(1200);
      read(line, language, ended);
    }
  }
  const speaking = () => !!voice;
  function quiet(keepVoice) {
    if (!keepVoice) stopRadio();
    if (audio) audio.tyres.gain.setTargetAtTime(0, audio.ctx.currentTime, 0.015);
    if (audio) audio.volume.gain.setTargetAtTime(0, audio.ctx.currentTime, 0.015);
  }
  function tone(hz) {
    if (!cfg.audio || !audio) return;
    const ctx = audio.ctx,
      t = ctx.currentTime,
      osc = ctx.createOscillator(),
      v = ctx.createGain();
    osc.frequency.value = hz;
    v.gain.setValueAtTime(0.14, t);
    v.gain.exponentialRampToValueAtTime(0.001, t + 0.31);
    osc.connect(v);
    v.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.32);
  }
  function motor(p, automatic, slip) {
    if (!audio || !cfg.audio) return;
    const { ctx, volume } = audio, t = ctx.currentTime;
    const n = AP.engineSound.note(p, automatic, audio.gear);
    audio.gear = n.gear;
    audio.engine(t, n, p.throttle, p.v);
    audio.tyres.gain.setTargetAtTime(isDriving() ? 0.06*slip : 0, t, 0.04);
    volume.gain.setTargetAtTime(isDriving() ? 0.06 * (voice ? 0.45 : 1) : 0, t, 0.08);
  }
  return { prepareAudio, quiet, tone, motor, radio, say, speaking };
};
