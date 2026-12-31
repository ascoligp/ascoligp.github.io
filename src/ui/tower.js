// Race standings in the style of a TV timing tower: position, car, interval to the car ahead and tyre.
(function () {
  const step = 20; // Metres between two recorded passages.
  const refresh = 0.5; // Seconds between two updates of the standings.
  const compact = 7; // Rows left on small screens, where style.css hides the rest.

  // When a car went past each point of the road. Intervals are times, so they need the past.
  class Trail {
    constructor() { this.marks = new Map(); }
    add(s, t) {
      const mark = Math.floor(s / step);
      // A restart or a reset puts the car back: its older passages there no longer count.
      if (s < this.s) for (let i = mark; i <= this.mark; i++) this.marks.delete(i);
      else for (let i = this.mark + 1; i <= mark; i++)
        this.marks.set(i, AP.lerp(this.t, t, (i * step - this.s) / (s - this.s)));
      Object.assign(this, { mark, s, t });
    }
    at(s) {
      if (s >= this.s) return this.t;
      const mark = Math.floor(s / step), from = this.marks.get(mark);
      const [end, t] = mark < this.mark ? [(mark + 1) * step, this.marks.get(mark + 1)] : [this.s, this.t];
      return AP.lerp(from, t, (s - mark * step) / (end - mark * step));
    }
  }

  // Three letters from the last word of the sestiere, then the number painted on the car.
  const code = (car) => car.team.name.split(/[ ’]/).pop().slice(0, 3).toUpperCase() + " " + car.number;

  function status(run, trails, order, i, txt) {
    const car = order[i], ahead = order[i - 1];
    if (car.retired != null) return "OUT";
    if (!car.finish && car.pit >= 0) return "BOX";
    if (!ahead) return txt("Intervallo", "Interval");
    const laps = Math.floor((ahead.s - car.s) / run.tr.L);
    if (!car.finish && laps > 0) return "+" + laps + (laps > 1 ? txt(" giri", " laps") : txt(" giro", " lap"));
    const gap = car.finish ? car.finish - ahead.finish : run.t - trails.get(ahead).at(car.s);
    return Number.isFinite(gap) ? "+" + Math.max(0, gap).toFixed(1) : "";
  }

  function board(txt, fmt) {
    const $ = (id) => document.getElementById(id);
    let session, trails, rows, drawn;
    const cell = (row, tag, name) => {
      const el = document.createElement(tag);
      el.className = name;
      row.append(el);
      return el;
    };
    function build(run) {
      session = run;
      drawn = -Infinity;
      trails = new Map(run.cars.map((car) => [car, new Trail()]));
      rows = new Map(run.cars.map((car) => {
        const row = document.createElement("li");
        const parts = { row, place: cell(row, "b", "place"), livery: cell(row, "i", "livery"), name: cell(row, "strong", "name"),
          gap: cell(row, "span", "gap"), tyre: cell(row, "b", "tyre"), best: cell(row, "i", "best"), penalty: cell(row, "i", "penalty") };
        parts.livery.style.background = "linear-gradient(90deg, " + car.team.color + " 50%, " + car.team.accent + " 0)";
        parts.name.textContent = code(car);
        parts.best.innerHTML = '<svg><use href="#stopwatch" /></svg>';
        return [car, parts];
      }));
      $("towerRows").replaceChildren(...[...rows.values()].map(({ row }) => row));
      $("towerRows").style.cssText = "--rows:" + rows.size + ";--shown:" + Math.min(compact, rows.size);
    }
    return function update(run) {
      if (session !== run) build(run);
      for (const car of run.cars) trails.get(car).add(car.s, run.t);
      $("towerLap").textContent = fmt(run.time - run.lapStart);
      $("towerTime").textContent = fmt(run.time);
      if (run.t - drawn < refresh) return;
      drawn = run.t;
      $("towerLaps").textContent = run.lap;
      $("towerTotal").textContent = "/ " + run.laps;
      const order = run.order(), me = order.indexOf(run.player);
      const quickest = order.reduce((a, b) => b.best < a.best ? b : a);
      // Small screens keep the leader and the cars around the player.
      const first = AP.clamp(me - 3, 1, Math.max(1, order.length - compact + 1)), last = first + compact - 2;
      order.forEach((car, i) => {
        const { row, place, gap, tyre, best, penalty } = rows.get(car), rubber = AP.tyres[car.compound];
        row.style.cssText = "--i:" + i + ";--j:" + (i && AP.clamp(i - first + 1, 1, compact - 1));
        row.className = [!i && "lead", i === me && "me", car.retired != null && "out", i && (i < first || i > last) && "far",
          i === first && first > 1 && "cut"].filter(Boolean).join(" ");
        place.textContent = i + 1;
        gap.textContent = status(run, trails, order, i, txt);
        tyre.textContent = rubber.code;
        tyre.style.color = rubber.color;
        best.hidden = car !== quickest || !Number.isFinite(car.best);
        penalty.hidden = i !== me || !run.penalty;
        penalty.textContent = "+" + run.penalty + "s";
      });
    };
  }
  AP.tower = { board, Trail };
})();
