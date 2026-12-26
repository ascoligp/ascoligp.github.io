// Optional offline generator, see docs/GEOGRAPHY.md. Only the resulting
// roof geometry is shipped. The WASM package expects a browser global.
const fs = require("node:fs");
const assert = require("node:assert/strict");
const path = require("node:path");
global.window = global.self = global;
global.document = { currentScript: null };
const { SkeletonBuilder } = require("straight-skeleton");
const geo = path.resolve(__dirname, "../../public/geo");
const { buildings } = require(path.join(geo, "osm.json"));
const area = ring => ring.reduce((s,[x,z],i) => {
  const [u,v] = ring[(i+1)%ring.length];
  return s + x*v - z*u;
}, 0)/2;

function skeleton([,,outline], index) {
  const flip = area(outline) < 0;
  const ring = flip ? outline.slice().reverse() : outline;
  const n = ring.length;
  const result = SkeletonBuilder.buildFromPolygon([[...ring, ring[0]]]);
  assert(result && result.polygons.length === n, "No skeleton for building " + index);
  const { vertices, polygons } = result;
  assert(vertices.every(p => p.every(Number.isFinite) && p[2]>=0));
  assert(ring.every(([x,z],i) => Math.hypot(x-vertices[i][0],z-vertices[i][1]) < 0.0002));
  const coverage = polygons.reduce((s,face) => s+Math.abs(area(face.map(i => vertices[i]))),0);
  assert(Math.abs(coverage-area(ring)) < 0.05, "Roof area mismatch at " + index);
  // Reference the existing eaves by index. Only store interior event
  // positions and their offset distances, in millimetres.
  const nodes = vertices.slice(n).map(p => p.map(v => Math.round(v*1000)));
  const faces = polygons.map(face => face.map(i => i<n && flip ? n-1-i : i));
  return [nodes, faces];
}

SkeletonBuilder.init().then(() => {
  const roofs = buildings.map(skeleton);
  fs.writeFileSync(path.join(geo,"roofs.json"), "[\n" + roofs.map(r=>JSON.stringify(r)).join(",\n") + "\n]\n");
  console.log("Generated", roofs.length, "straight skeletons");
});
