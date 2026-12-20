const assert = require("node:assert/strict");
const path = require("path");
const file = (src) =>
  require(path.resolve(__dirname, "..", src.startsWith("src/") ? src : "public/" + src));
global.THREE = file("vendor/three.min.js");
global.window = global;
global.innerWidth = 1500;
global.innerHeight = 920;
global.document = {
  createElement(type) {
    let noop = () => {};
    let ctx = new Proxy(
      {
        getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        createRadialGradient: () => ({ addColorStop: noop }),
        createLinearGradient: () => ({ addColorStop: noop }),
        measureText: (s) => ({ width: 200 }),
      },
      { get: (t, p) => t[p] || noop },
    );
    return { getContext: () => ctx };
  },
};
global.THREE.WebGLRenderer = class {
  setPixelRatio() {}
  getPixelRatio() {}
  setSize() {}
  render(s, c) {
    if (!this.called) {
      this.called = true;
      let draw = 0,
        faces = 0,
        err = 0,
        nan = 0;
      let fr = new THREE.Frustum();
      c.updateMatrixWorld();
      s.updateMatrixWorld();
      fr.setFromProjectionMatrix(
        new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse),
      );
      s.traverse((o) => {
        if (o.geometry && o.visible) {
          let p = o.geometry.getAttribute("position");
          if (p.array.some((v) => !Number.isFinite(v))) nan++;
          if (!o.material) err++;
          if (fr.intersectsObject(o)) {
            draw++;
            faces += ((o.geometry.index?.count || p.count) / 3) * (o.count || 1);
          }
        }
      });
      assert.equal(nan + err, 0);
      const trees = s.children.filter(o => o.material?.map?.name.startsWith("tree-"));
      assert.equal(new Set(trees.map(o => o.material.map.name)).size, 4);
      const treeCount = trees.reduce((n, o) => n + o.geometry.index.count / 12, 0);
      assert(treeCount > 300 && Number.isInteger(treeCount));
      console.log("Crossed plane trees", treeCount);
      assert(faces > 5000);
      assert.equal(s.children.filter((m) => m.name.startsWith("CT27") && m.visible).length, 12);
      console.log({ draw, faces, nan, err, objects: s.children.length });
    }
  }
};
for (const m of [
  "simulation/track",
  "simulation/field",
  "simulation/engine",
  "render/car",
  "render/geometry",
  "render/landmarks",
  "render/trees",
  "render/city",
  "render/circuit",
  "render/world",
])
  file("src/" + m + ".js");
let tr = AP.trackFrom(file("geo/track.json"));
let run = new AP.Session(tr, { mode: 1, weather: 0, assist: 0 });
(async () => {
  for (const cfg of [
    { weather: 0, camera: 0 },
    { weather: 2, camera: 1 },
    { weather: 1, camera: 2 },
  ]) {
    const w = await makeWorld({}, tr, file("geo/osm.json"), file("geo/land.json"), {}, () => {});
    for (let i = 0; i < 30; i++) {
      run.player.s = i * 125;
      w.render({ run, count: 2 }, cfg);
    }
    w.render({ type: "tour", pos: 56, overview: true, radius: 180, azimuth: 0, elev: 0.72 }, cfg);
  }
})();
