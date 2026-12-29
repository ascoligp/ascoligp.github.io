// Wire format shared by the browser and the room server (server/rooms.mjs).
// Control messages are JSON text frames. Clock and car states are binary, little endian.
(function (global) {
  const AP = (global.AP ??= {});
  const VERSION = 3, MAX = 12, MIN = 2, RATE = 30;
  const CLOCK = 1, STATE = 2, SNAP = 3;
  // Close code of a socket whose player came back on a newer one, e.g. from a duplicated tab.
  const REPLACED = 4001;
  const ENTRY = 28, NO_PIT = 0xffff;
  // No 0/O, 1/I/L: a code is read aloud and typed on a phone.
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", CODE = 4;
  const int = (v, l, h) => Math.max(l, Math.min(h, Math.round(v) || 0));

  // One car. t: milliseconds since the start signal, negative before it. s, pit, lat: metres. yaw: radians.
  // v: m/s forward, negative in reverse. vy: m/s to the right of the car. a: m/s². steer: -1..1, share of full lock.
  // damage: 0..1. completed: laps. pit: -1 on the road. pitTime: seconds of service left.
  // compound: 0..2. pendingTyre: the compound being fitted, or null. broken: the bits of simulation/breakage.js.
  // retired: out of the race with a broken car, still rolling to a stop.
  function writeEntry(d, o, c) {
    d.setInt32(o, int(c.t, -0x80000000, 0x7fffffff), true);
    d.setInt32(o + 4, int(c.s * 100, -0x80000000, 0x7fffffff), true);
    d.setInt16(o + 8, int(c.lat * 1000, -32768, 32767), true);
    d.setInt16(o + 10, int(c.yaw * 1e4, -32768, 32767), true);
    d.setInt16(o + 12, int(c.v * 100, -32768, 32767), true);
    d.setUint16(o + 14, c.pit >= 0 ? int(c.pit * 100, 0, NO_PIT - 1) : NO_PIT, true);
    d.setInt8(o + 16, int(c.a * 4, -127, 127));
    d.setInt8(o + 17, int(c.steer * 127, -127, 127));
    d.setUint8(o + 18, +!!c.brakes | (c.drs === 2 ? 2 : 0) | (c.merging ? 4 : 0) | (c.served ? 8 : 0) | (c.retired ? 16 : 0));
    d.setUint8(o + 19, int(c.damage * 255, 0, 255));
    d.setUint8(o + 20, int(c.completed, 0, 255));
    d.setInt16(o + 21, int(c.vy * 100, -32768, 32767), true);
    d.setUint8(o + 23, Math.ceil(int(c.pitTime * 1000, 0, 10200) / 40));
    d.setUint8(o + 24, int(c.compound, 0, 2) | (c.pendingTyre == null ? 0 : int(c.pendingTyre, 0, 2) + 1) << 2);
    d.setUint16(o + 25, c.broken & 0xffff, true);
    d.setUint8(o + 27, (c.broken >> 16) & 3);
  }
  function readEntry(d, o) {
    const pit = d.getUint16(o + 14, true), flags = d.getUint8(o + 18), tyres = d.getUint8(o + 24);
    const pending = (tyres >> 2) & 3;
    return {
      t: d.getInt32(o, true), s: d.getInt32(o + 4, true) / 100, lat: d.getInt16(o + 8, true) / 1000,
      yaw: d.getInt16(o + 10, true) / 1e4, v: d.getInt16(o + 12, true) / 100, pit: pit === NO_PIT ? -1 : pit / 100,
      a: d.getInt8(o + 16) / 4, steer: d.getInt8(o + 17) / 127,
      brakes: !!(flags & 1), drs: flags & 2 ? 2 : 0, merging: !!(flags & 4), served: !!(flags & 8),
      damage: d.getUint8(o + 19) / 255, completed: d.getUint8(o + 20), vy: d.getInt16(o + 21, true) / 100,
      pitTime: d.getUint8(o + 23) / 25, compound: Math.min(2, tyres & 3), pendingTyre: pending ? pending - 1 : null,
      broken: d.getUint16(o + 25, true) | (d.getUint8(o + 27) & 3) << 16, retired: !!(flags & 16),
    };
  }
  // Client to server. ack: sequence number of the last snapshot received.
  function encodeState(car, ack) {
    const d = new DataView(new ArrayBuffer(3 + ENTRY));
    d.setUint8(0, STATE);
    d.setUint16(1, ack & 0xffff, true);
    writeEntry(d, 3, car);
    return d.buffer;
  }
  // Server to client. cars: [[playerId, bytes of an entry], ...]. The server copies entries without decoding them.
  function encodeSnap(seq, cars) {
    const out = new Uint8Array(4 + cars.length * (1 + ENTRY)), d = new DataView(out.buffer);
    d.setUint8(0, SNAP);
    d.setUint16(1, seq & 0xffff, true);
    d.setUint8(3, cars.length);
    cars.forEach(([id, bytes], i) => {
      out[4 + i * (1 + ENTRY)] = id;
      out.set(bytes, 5 + i * (1 + ENTRY));
    });
    return out.buffer;
  }
  // The client sends its own time. The server sends it back with the server time added. Both in milliseconds.
  function encodeClock(client, server) {
    const d = new DataView(new ArrayBuffer(server === undefined ? 9 : 17));
    d.setUint8(0, CLOCK);
    d.setFloat64(1, client, true);
    if (server !== undefined) d.setFloat64(9, server, true);
    return d.buffer;
  }
  // Takes an ArrayBuffer or a view of one, such as a Node Buffer. Returns null for a malformed frame.
  function decode(data) {
    const d = ArrayBuffer.isView(data) ? new DataView(data.buffer, data.byteOffset, data.byteLength) : new DataView(data);
    const n = d.byteLength, type = n ? d.getUint8(0) : 0;
    if (type === CLOCK && (n === 9 || n === 17))
      return { type, client: d.getFloat64(1, true), server: n === 17 ? d.getFloat64(9, true) : undefined };
    if (type === STATE && n === 3 + ENTRY) return { type, ack: d.getUint16(1, true), car: readEntry(d, 3) };
    if (type === SNAP && n >= 4 && n === 4 + d.getUint8(3) * (1 + ENTRY)) {
      const cars = [];
      for (let o = 4; o < n; o += 1 + ENTRY) cars.push([d.getUint8(o), readEntry(d, o + 1)]);
      return { type, seq: d.getUint16(1, true), cars };
    }
    return null;
  }
  // The state of a simulated car, without its time and acceleration.
  const stateOf = (p) => ({ s: p.s, lat: p.lat, yaw: p.yaw, v: p.v - p.reverse, vy: p.vy, pit: p.pit,
    steer: p.delta / AP.vehicle.car.lock, brakes: p.brakes, drs: p.drs, merging: p.merging, served: p.served,
    damage: p.damage, completed: p.completed, pitTime: p.pitTime, compound: p.compound, pendingTyre: p.pendingTyre,
    broken: p.broken, retired: p.retired != null });
  // How far sequence number a is ahead of b, with wrap-around: -32768..32767.
  const ahead = (a, b) => ((a - b + 0x8000) & 0xffff) - 0x8000;
  const cleanCode = (v) => String(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, CODE);
  const cleanName = (v) => [...String(v ?? "").normalize("NFC").replace(/[\p{C}<>&"'`]/gu, "").replace(/\s+/g, " ").trim()]
    .slice(0, 16).join("");
  AP.wire = { VERSION, MAX, MIN, RATE, CLOCK, STATE, SNAP, REPLACED, ENTRY, CODE, alphabet, stateOf, writeEntry, readEntry,
    encodeState, encodeSnap, encodeClock, decode, ahead, cleanCode, cleanName };
})(globalThis);
