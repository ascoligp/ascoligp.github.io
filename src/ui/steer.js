// Analog steering for phones: the motion sensor and the touch strip. No DOM in here, so the
// virtual phone in tools/phone drives the same code.
(function ({ clamp }) {
  const deg = 180 / Math.PI;
  // Degrees of wheel angle for full lock: low, medium and high sensitivity.
  const locks = [36, 26, 18];
  // Angle of the phone held as a steering wheel, in degrees, positive clockwise. It comes from
  // the direction of gravity in the screen, not from beta or gamma alone: those jump when the
  // phone stands upright. The lean of the phone does not change the result above 20° from flat.
  function wheel(beta, gamma, orient) {
    const b = beta / deg, g = gamma / deg,
      x = -Math.cos(b) * Math.sin(g), y = Math.sin(b),
      side = orient === 90 ? y : orient === 270 || orient === -90 ? -y : orient === 180 ? x : -x;
    return Math.asin(clamp(side / Math.max(0.35, Math.hypot(x, y)), -1, 1)) * deg;
  }
  // One Euro filter: steady hands get heavy smoothing, quick turns get almost none.
  function smoother(slow, quick) {
    let last, rate = 0;
    const blend = (cutoff, dt) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
    return (value, dt) => {
      if (last === undefined || !(dt > 0)) return (last = value);
      rate += blend(1, dt) * ((value - last) / dt - rate);
      return (last += blend(slow + quick * Math.abs(rate), dt) * (value - last));
    };
  }
  // A small dead zone, then a progressive curve: fine near the centre, full lock at the end.
  const curve = (v, dead, full, power) => Math.sign(v) * clamp((Math.abs(v) - dead) / (full - dead), 0, 1) ** power;
  function tilt() {
    const smooth = smoother(5, 0.3);
    let angle = 0, zero = 0;
    return {
      sample(beta, gamma, orient, dt) { angle = smooth(wheel(beta, gamma, orient), dt); },
      // Take the present hold as straight ahead.
      centre() { zero = clamp(angle, -40, 40); },
      steer: (sensitivity) => curve(angle - zero, 1, locks[sensitivity] ?? locks[1], 1.4),
    };
  }
  // Thumb position on the strip, from -1 at the left end to 1 at the right end.
  const strip = (offset) => curve(offset, 0.08, 0.7, 1.3);
  Object.assign(AP, { tilt, strip, wheel });
})(AP);
