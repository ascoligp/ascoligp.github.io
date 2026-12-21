// DeviceOrientation angles of a phone in landscape (screen angle 90). `pitch` is the lean back
// from flat on a table and `wheel` the clockwise turn about the screen normal, both in degrees.
// `noise` is the sensor error in degrees, drawn from `normal`. The decomposition is the one
// browsers apply to the rotation matrix.
const rad = Math.PI / 180;
module.exports = function orientation(pitch, wheel, noise = 0, normal = () => 0) {
  let x = Math.cos(wheel * rad) * Math.sin(pitch * rad) + noise * rad * normal(),
    y = Math.sin(wheel * rad) * Math.sin(pitch * rad) + noise * rad * normal(),
    z = Math.cos(pitch * rad) + noise * rad * normal();
  const n = Math.hypot(x, y, z);
  x /= n, y /= n, z /= n;
  let beta = Math.asin(Math.max(-1, Math.min(1, y))), gamma;
  if (z >= 0) gamma = Math.atan2(-x, z);
  else {
    beta = -beta + (beta > 0 ? Math.PI : -Math.PI);
    gamma = Math.atan2(x, -z);
  }
  return { beta: beta / rad, gamma: Math.max(-90, Math.min(89.999, gamma / rad)) };
};
