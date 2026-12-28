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
      if (last === undefined || !(dt > 0) || dt>0.25) {
        rate = 0;
        return (last = value);
      }
      rate += blend(1, dt) * ((value - last) / dt - rate);
      return (last += blend(slow + quick * Math.abs(rate), dt) * (value - last));
    };
  }
  // A small dead zone, then a progressive curve: fine near the centre, full lock at the end.
  const curve = (v, dead, full, power) => Math.sign(v) * clamp((Math.abs(v) - dead) / (full - dead), 0, 1) ** power;
  function tilt() {
    const smooth = smoother(4, 0.4);
    let angle = 0, zero = 0;
    return {
      sample(beta, gamma, orient, dt) { angle = smooth(wheel(beta, gamma, orient), dt); },
      // Take the present hold as straight ahead.
      centre() { zero = clamp(angle, -40, 40); },
      steer: (sensitivity) => curve(angle - zero, 1.3, locks[sensitivity] ?? locks[1], 1.4),
    };
  }
  // Thumb position on the strip, from -1 at the left end to 1 at the right end.
  const strip = (offset) => curve(offset, 0.075, 0.74, 1.4);
  // Standard Gamepad API layout. Never latch a trigger into the keyboard
  // state on disconnect, and fire paddle shifts only on the rising edge.
  function gamepad() {
    let paddles = 0;
    return (pad, keys, shift) => {
      if (!pad || pad.mapping !== "standard") {
        paddles = 0;
        return keys;
      }
      const buttons = pad.buttons;
      const next = +buttons[4].pressed + 2*buttons[5].pressed;
      const edge = next & ~paddles;
      if (edge === 1 || edge === 2) shift(edge === 1 ? -1 : 1);
      paddles = next;
      const axis = curve(pad.axes[0],0.1,1,1.35);
      const gas = buttons[7].value, brake = buttons[6].value;
      if (!axis && gas<0.03 && brake<0.03) return keys;
      const input = { ...keys };
      input.tilt = axis || keys.tilt || 0;
      if (gas>=0.03) { input.go = true; input.throttle = gas; }
      if (brake>=0.03) { input.stop = true; input.pressure = brake; }
      return input;
    };
  }
  Object.assign(AP, { tilt, strip, wheel, gamepad });
})(AP);
