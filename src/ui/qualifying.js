// Timing card for qualifying, in the style of a TV graphic: the lap in progress, the time to beat
// and one bar per sector in the colours of AP.sectorColors.
(function () {
  const hold = 5; // Seconds a completed lap stays on the card.
  // How much of the lap to show. The lap just finished stays for a moment, then the bars start again.
  function progress(run) {
    const p = run.player, time = run.time - p.lapStart;
    if (p.outLap) return { finished: false, sectors: 0, time: null };
    const finished = !p.nextSector && p.splits.length === AP.sectors.length && time < hold;
    return finished ? { finished, sectors: AP.sectors.length, time: run.lapTimes.at(-1) }
      : { finished, sectors: p.nextSector, time };
  }
  function card(txt, fmt) {
    const $ = (id) => document.getElementById(id);
    let session, target;
    return function update(run) {
      const p = run.player, { neutral, slower, personal, fastest } = AP.sectorColors;
      const { finished, sectors, time } = progress(run);
      const tyre = AP.tyres[p.compound];
      $("qualiPlace").textContent = run.position;
      $("qualiTeam").textContent = p.team.name;
      $("qualiLivery").style.background = "linear-gradient(90deg, " + p.team.color + " 50%, " + p.team.accent + " 0)";
      $("qualiTyre").textContent = tyre.code;
      $("qualiTyre").style.borderColor = tyre.color;
      $("qualiLap").textContent = time == null ? "OUT LAP" : fmt(time);
      const invalid = time != null && (finished ? !run.lastValid : run.invalid);
      $("qualiLap").style.opacity = invalid ? 0.5 : 1;

      // A finished lap is measured against the time it had to beat, even when it takes the lead.
      if (session !== run || !finished) {
        const leader = run.cars.reduce((a, b) => b.best < a.best ? b : a);
        target = { best: leader.best, name: leader.team.name + " " + leader.number };
        session = run;
      }
      const ms = (v) => Math.round(v * 1000);
      const gap = ms(time) - ms(target.best);
      const compare = finished && !invalid && Number.isFinite(target.best);
      $("qualiBest").textContent = compare ? (gap < 0 ? "−" : "+") + (Math.abs(gap) / 1000).toFixed(3) : fmt(target.best);
      $("qualiBest").style.color = !compare ? "" : gap < 0 ? fastest : ms(time) === ms(p.best) ? personal : slower;
      $("qualiHolder").textContent = invalid ? txt("Giro annullato", "Lap invalid")
        : Number.isFinite(target.best) ? target.name : txt("Nessun tempo", "No time yet");

      AP.sectors.forEach(({ start }, i) => {
        const done = i < sectors, live = time != null && i === sectors;
        const colour = done ? run.sectorColor(i) : neutral;
        const end = AP.sectors[i + 1]?.start ?? run.tr.L;
        const part = done ? 1 : live ? (p.s - p.completed * run.tr.L - start) / (end - start) : 0;
        $("qualiBar" + i).style.background = colour;
        $("qualiBar" + i).style.width = 100 * AP.clamp(part, 0, 1) + "%";
        $("qualiName" + i).style.color = done ? colour : "";
        $("qualiSplit" + i).textContent = done ? p.splits[i].toFixed(3) : live ? txt("in corso", "live") : "";
      });

      const left = Math.max(0, Math.ceil(600 - run.t));
      $("qualiEnd").textContent = left ? txt("Fine sessione", "Session ends") : txt("Ultimo giro", "Final lap");
      $("qualiClock").textContent = left ? Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0") : "";
    };
  }
  AP.qualifying = { card, progress };
})();
