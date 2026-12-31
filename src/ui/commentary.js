// Decides what the commentator and the race engineer say, and when. It only reads the session:
// sentences are in lines.js, sound is in audio.js.
(function () {
  const pause = 1.5; // Seconds of silence between two sentences.
  const quiet = 6; // Silence needed before a sentence that only fills.
  const streets = { "Via Porta Tufilla": "tufilla", "Lungotronto Emidio Bartolomei": "river", "Corso Giuseppe Mazzini": "mazzini", "Piazza Arringo": "arringo" };

  // say(line, ended) speaks and calls ended at the end. wants(channel) tells whether a channel is on.
  function director({ say, busy, wants, language, random = Math.random }) {
    let run, clock, queue, held, last, spoken, silent, current, stopped;
    function reset(session) {
      run = session;
      clock = 0;
      silent = -quiet;
      queue = [];
      held = {};
      last = {};
      spoken = {};
      stopped = false;
    }
    // Which variant: any but the one heard last.
    function pick(channel, key) {
      // A room can have fewer than the twelve cars of the second sentence of the start.
      if (key === "start" && run.cars.length < 12) return 0;
      const n = AP.lines.variants(channel, key), before = spoken[channel + key];
      let i = Math.floor(random() * (before == null || n < 2 ? n : n - 1));
      if (n > 1 && before != null && i >= before) i++;
      return spoken[channel + key] = i;
    }
    function add(channel, key, who) {
      const [priority, wait] = AP.lines.channels[channel][key], name = channel + key;
      if (!wants(channel) || clock - last[name] < wait) return;
      last[name] = clock;
      queue.push({ channel, key, who, priority, until: clock + (priority > 2 ? 9 : 4) });
    }
    const tv = (key, car) => add("tv", key, car && AP.teams.indexOf(car.team));
    const radio = (key, place) => add("radio", key, place);
    // The new value once it has lasted for some seconds, otherwise undefined. The first one is only remembered.
    function changed(name, value, seconds) {
      const h = held[name] ??= { value, next: value, since: clock };
      if (value !== h.next) Object.assign(h, { next: value, since: clock });
      if (h.next === h.value || clock - h.since < seconds) return;
      h.before = h.value;
      return h.value = h.next;
    }
    const began = (name, value, seconds = 0) => (held[name] ??= { value: false, next: false, since: clock }, changed(name, !!value, seconds) === true);

    // Speaks the most important sentence that is still worth saying.
    function speak(ending) {
      queue = queue.filter((q) => q.until >= clock && wants(q.channel));
      if (!queue.length) return;
      const top = queue.reduce((a, b) => b.priority > a.priority ? b : a);
      if (busy() ? top.priority < 4 || current >= 3 : !ending && clock - silent < (top.priority === 1 ? quiet : top.priority > 3 ? 0 : pause)) return;
      queue.splice(queue.indexOf(top), 1);
      current = top.priority;
      say(AP.lines.line(language(), top.channel, top.key, pick(top.channel, top.key), top.who), () => stopped && speak(true));
    }

    function flags() {
      const p = run.player, red = changed("red", !!run.red, 0);
      for (const car of run.rivals) if (began("out" + car.id, car.retired != null)) tv("out", car);
      if (red != null) tv(red ? "red" : "restart");
      if (run.red) return;
      if (began("yellow", p.yellow, 0.3)) radio("yellow");
      if (began("blue", p.blue, 0.5)) radio("blue");
    }
    function conditions() {
      const p = run.player, wet = run.water > 0.25, rain = changed("rain", run.rain > 0.1, 0);
      const penalty = changed("penalty", run.penalty, 0), warnings = changed("warnings", run.warnings, 0);
      // The two seconds of a reset are the driver's choice and are already on screen.
      if (penalty && penalty - held.penalty.before >= 5) radio("penalty");
      else if (warnings) radio("limits");
      if (began("clouds", run.startFront != null && run.to > 0 && run.rain < 0.1)) radio("clouds");
      if (rain != null) tv(rain ? "rain" : "dry");
      if (p.pit >= 0 || run.lap === run.laps) return;
      if (began("damage", p.broken, 0.5)) radio("damage");
      if (began("wets", wet && p.compound !== 2, 2)) radio("wets");
      if (began("slicks", run.water < 0.1 && run.rain < 0.05 && p.compound === 2, 2)) radio("slicks");
      if (began("tyres", run.wear && run.tyreAge(p) >= AP.tyres[p.compound].life - 1, 1)) radio("tyres");
    }
    function race(order) {
      const p = run.player, me = order.indexOf(p), leader = order[0];
      if (began("go", true)) tv("start");
      // The first corners shuffle the field: from there on every change counts.
      if (run.t < 12) return;
      if (began("early", true)) tv("early", leader);
      order.forEach((c, i) => {
        const place = changed("place" + c.id, i + 1, 1.5), up = place < held["place" + c.id].before;
        if (place && c.retired == null && !leader.finish) {
          if (up && place < 4) tv(["lead", "second", "third"][i], c);
          else if (c === p) tv(up ? "gain" : "lose", p);
        }
        if (began("box" + c.id, c.pit >= 0 && c.retired == null) && (i < 4 || c === p)) tv("box", c);
      });
      const best = order.reduce((a, b) => b.best < a.best ? b : a);
      // On the first timed laps everybody is the fastest for a moment.
      // In a room nobody knows the lap times of the others.
      if (!run.net && changed("fastest", best.best, 4) && leader.completed > 1 && !p.finish) tv("fastest", best);
      // In a room the finish of another player arrives a little after the last lap.
      if (changed("lap", leader.completed, 0) > held.lap.before && !leader.finish && leader.completed < run.laps)
        tv(leader.completed === run.laps - 1 ? "last" : "lap", leader);
      if (leader.finish && began("win", true)) tv("win", leader);
      if (changed("mine", p.completed, 2) && !p.finish) {
        if (p.completed === run.laps - 1) radio("last");
        else radio("place", me + 1);
      }
      if (p.finish && began("done", true)) radio(!me ? "won" : me < 3 ? "podium" : "done");
      if (p.pit >= 0 || p.finish || !p.completed || p.yellow || p.v < 10) return;
      // Seconds between two neighbours that are both racing.
      const gap = (ahead, car) => ahead && car && ahead.pit < 0 && car.pit < 0 && car.v > 10 && car.retired == null ? (ahead.s - car.s) / car.v : Infinity;
      if (began("behind", gap(p, order[me + 1]) < 0.8, 3)) radio("behind");
      if (began("drs", p.drs)) radio("drs");
      if (began("duel", gap(order[me - 1], p) < 0.6, 4)) tv("duel", p);
      const place = streets[run.tr.street(p.s)];
      if (changed("street", place, 0)) tv(place);
    }
    function qualifying(order) {
      const [first] = order;
      if (began("go", true)) tv("qualifying");
      if (changed("pole", Number.isFinite(first.best) ? first.id + ":" + first.best : null, 1)) tv("pole", first);
      if (began("minutes", run.t > 480)) radio("minutes");
      if (began("flag", run.t >= 600)) tv("flag");
    }
    function lapTimes(order) {
      const p = run.player, done = changed("laps", run.lapTimes.length, 0);
      if (!done || run.race) return;
      if (!run.lastValid) return radio("invalid");
      if (done > 1 && run.lapTimes.at(-1) === p.best) radio("best");
      if (run.qualifying) radio("place", order.indexOf(p) + 1);
    }

    // Once per frame while driving, and during the lap of honour.
    function update(session, dt) {
      if (session !== run) reset(session);
      clock += dt;
      if (busy()) silent = clock;
      if (began("ready", run.race)) radio("ready");
      if (run.t > 0) {
        const order = run.order();
        flags();
        if (!run.red) {
          conditions();
          if (run.race) race(order);
          else if (run.qualifying) qualifying(order);
          lapTimes(order);
        }
      }
      speak();
    }
    // The session is over: what is still waiting is said without a frame loop.
    function finish() {
      stopped = true;
      if (run && !busy()) speak(true);
    }
    return { update, finish };
  }
  AP.commentary = { director };
})();
