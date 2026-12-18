AP.sound = function (cfg, isDriving) {
  let audio = null;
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
        audio = { ctx, volume, a, b, filter };
      }
      audio.ctx.resume().catch(() => {});
    } catch {}
  }
  function quiet() {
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
  function motor(rpm, gas) {
    if (!audio || !cfg.audio) return;
    let { ctx, a, b, volume, filter } = audio,
      t = ctx.currentTime,
      k = 75 + rpm * 185;
    a.frequency.setTargetAtTime(k, t, 0.035);
    b.frequency.setTargetAtTime(k * 2.013, t, 0.04);
    filter.frequency.setTargetAtTime(430 + rpm * 1020, t, 0.045);
    volume.gain.setTargetAtTime(isDriving() ? (gas ? 0.049 : 0.025) : 0, t, 0.08);
  }
  return { prepareAudio, quiet, tone, motor };
};
