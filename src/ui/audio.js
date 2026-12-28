AP.sound = function (cfg, isDriving) {
  let audio = null, voice = null, call = 0;
  function prepareAudio() {
    if (!cfg.audio) return;
    try {
      if (!audio) {
        const ctx = new (window.AudioContext || window.webkitAudioContext)(),
          volume = ctx.createGain(),
          filter = ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = 980;
        const a = ctx.createOscillator(),
          b = ctx.createOscillator();
        a.type = "sawtooth";
        b.type = "triangle";
        a.connect(filter);
        b.connect(filter);
        filter.connect(volume);
        volume.connect(ctx.destination);
        volume.gain.value = 0;
        a.start();
        b.start();
        const clips = ["stay-out", "box"].map(name =>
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
        audio = { ctx, volume, a, b, filter, clips, tyres };
      }
      audio.ctx.resume().catch(() => {});
    } catch {}
  }
  function stopRadio() {
    call++;
    if (voice) voice.stop();
    voice = null;
  }
  async function radio(requested) {
    stopRadio();
    if (!cfg.audio || !audio) return;
    const token = call, buffer = await audio.clips[+requested];
    if (!buffer || token !== call || !isDriving()) return;
    const source = audio.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(audio.ctx.destination);
    source.onended = () => { if (voice === source) voice = null; };
    voice = source;
    source.start();
  }
  function quiet() {
    stopRadio();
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
  function motor(rpm, gas, slip) {
    if (!audio || !cfg.audio) return;
    let { ctx, a, b, volume, filter } = audio,
      t = ctx.currentTime,
      k = 75 + rpm * 185;
    a.frequency.setTargetAtTime(k, t, 0.035);
    b.frequency.setTargetAtTime(k * 2.013, t, 0.04);
    filter.frequency.setTargetAtTime(430 + rpm * 1020, t, 0.045);
    audio.tyres.gain.setTargetAtTime(isDriving() ? 0.06*slip : 0, t, 0.04);
    volume.gain.setTargetAtTime(isDriving() ? (0.025 + 0.024*gas) * (voice ? 0.45 : 1) : 0, t, 0.08);
  }
  return { prepareAudio, quiet, tone, motor, radio };
};
