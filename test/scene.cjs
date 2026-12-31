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
    global.drawn = s;
    global.eye = c;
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
  "simulation/breakage", "simulation/vehicle", "simulation/engine",
  "simulation/body",
  "render/car",
  "render/look",
  "render/effects",
  "render/debris",
  "render/geometry",
  "render/landmarks",
  "render/trees",
  "render/arringo",
  "render/centro",
  "render/sector",
  "render/ambient",
  "render/city",
  "render/model",
  "render/circuit",
  "render/pit-suit",
  "render/crew",
  "render/aerial",
  "render/world",
])
  file("src/" + m + ".js");
let tr = AP.trackFrom(file("geo/track.json"));
file("geo/osm.json").roofs = file("geo/roofs.json");
const crossing = tr.at(tr.tufilla.crossing);
const land = AP.city.landBuilder(file("geo/land.json"), file("geo/osm.json"), {}, new THREE.Scene(), tr);
// Both rivers meet under the bridges without a step at the confluence.
let surfaces = 0;
AP.sector.rivers({ push(material, vertices, tint, shade, uv, indices) {
  assert.equal(material, "river");
  assert(indices.length && vertices.every(p => p[1] === 110.32));
  surfaces++;
} }, file("geo/osm.json"), land.waterLevel);
assert(surfaces >= 2 && surfaces === file("geo/osm.json").water.length);
for (const [x,z] of [[-197,-390],[344,0],[180,-318]])
  assert(Math.abs(land.high(x,z) - (land.waterLevel-2.4)) < 0.001);
assert.equal(new Set(AP.sector.shops.map(([node]) => node)).size, AP.sector.shops.length);
// The fine shadow map holds the whole lap, and its long side is the upright one.
{
  const sun = new THREE.OrthographicCamera(-800,800,1020,-1020,1,1700);
  sun.position.set(130,974,-405);
  sun.lookAt(-320,134,-165);
  sun.updateMatrixWorld();
  const nodes = [...tr.nodes,...tr.pit.nodes], strip = AP.sector.lapStrip(sun,nodes,60);
  const width = strip.right-strip.left, height = strip.top-strip.bottom;
  for (const p of nodes) {
    const seen = new THREE.Vector3(p.x,p.y,p.z).project(strip);
    assert(Math.abs(seen.x) <= 1-119/width && Math.abs(seen.y) <= 1-119/height && Math.abs(seen.z) < 1);
  }
  assert(width/2048 < 0.3 && height/4096 < 0.4, "Shadow texels are too coarse for the road");
}
// Drawing the shadows leaves every material in place and patches the lit ones.
{
  const box = new THREE.BoxGeometry(), lit = new THREE.MeshBasicMaterial(), cutout = new THREE.MeshBasicMaterial({ alphaTest: 0.4 });
  const scene = new THREE.Scene(), sky = new THREE.Mesh(box,new THREE.ShaderMaterial());
  const wall = new THREE.Mesh(box,lit), leaf = new THREE.Mesh(box,cutout);
  scene.add(sky,wall,leaf);
  let bakes = 0;
  const renderer = { capabilities: { isWebGL2: true, maxTextureSize: 4096 }, setRenderTarget() {},
    render() { bakes++; assert(!sky.visible && wall.material.isMeshDepthMaterial); } };
  const sunlight = AP.sector.sunlight(renderer,scene,sky,tr);
  assert.equal(sunlight.strength.value, 0.46);
  assert(bakes === 2 && sky.visible && wall.material === lit && leaf.material === cutout);
  const { vertexShader, fragmentShader } = THREE.ShaderLib.basic;
  const shader = { uniforms: {}, vertexShader, fragmentShader };
  lit.onBeforeCompile(shader);
  // The top of the box faces a high sun and the bottom is its mirror image.
  const facing = box.attributes.sunFacing, normal = box.attributes.normal;
  for (let i=0;i<facing.count;i++) if (normal.getY(i)) assert(Math.sign(facing.getX(i)) === normal.getY(i) && Math.abs(facing.getX(i)) > 0.8);
  assert(shader.vertexShader.includes("lapCoord =") && shader.fragmentShader.includes("shadeAmount * shade"));
  // Cars read the same map. Lit paint loses the sun alone, and the brake light keeps its power.
  const car = new THREE.Group(), [paint, decal, lamp] = [new THREE.MeshPhongMaterial(), new THREE.MeshBasicMaterial(),
    new THREE.MeshBasicMaterial({ name: "brake light" })];
  for (const material of [paint, decal, lamp]) car.add(new THREE.Mesh(box,material));
  sunlight.cover(car);
  const patch = (material, lib) => {
    const s = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
    material.onBeforeCompile(s);
    return s;
  };
  assert(patch(paint,THREE.ShaderLib.phong).fragmentShader.includes("directLight.color *= 1.-shaded"));
  assert(patch(decal,THREE.ShaderLib.basic).fragmentShader.includes("outgoingLight *= 1.-.5*shaded"));
  assert.equal(patch(lamp,THREE.ShaderLib.basic).fragmentShader, THREE.ShaderLib.basic.fragmentShader);
}
// The light from the sky. Its volume holds the lap, and every view from the sky holds the volume.
async function skylight() {
  const nodes = [...tr.nodes,...tr.pit.nodes], box = AP.ambient.frame(nodes), sky = AP.ambient.directions();
  for (const p of nodes) {
    const u = p.x*box.c+p.z*box.s-box.left, v = p.z*box.c-p.x*box.s-box.top;
    assert(Math.min(u,v,box.width-u,box.depth-v) > 44);
  }
  const mean = sky.reduce((sum,d) => sum.add(d),new THREE.Vector3()).divideScalar(sky.length);
  assert(Math.hypot(mean.x,mean.z) < 0.03 && Math.abs(mean.y-0.5) < 0.01, "The sky is brighter on one side");
  const corners = [0,1].flatMap(u => [0,1].flatMap(v => [110,200].map(y => new THREE.Vector3(box.at(u,v)[0],y,box.at(u,v)[1]))));
  for (const d of sky) {
    const eye = AP.ambient.viewpoint(d,corners,new THREE.Vector3(box.c,0,box.s));
    for (const p of corners) {
      const q = p.clone().project(eye);
      assert(Math.max(Math.abs(q.x),Math.abs(q.y),Math.abs(q.z)) < 1);
    }
    assert(new THREE.Vector3(0,0,-1).transformDirection(eye.matrixWorld).dot(d) < -0.999);
  }
  const wall = () => new THREE.MeshBasicMaterial({ vertexColors: true });
  for (const slow of [false,true]) {
    const scene = new THREE.Scene(), box = new THREE.BoxGeometry(), lit = wall(), leaf = new THREE.MeshBasicMaterial({ alphaTest: 0.4 });
    const dome = new THREE.Mesh(box,new THREE.ShaderMaterial()), house = new THREE.Mesh(box,lit), tree = new THREE.Mesh(box,leaf);
    scene.add(dome,house,tree);
    let pictures = 0, slices = 0, target = null, waits = 0;
    let alpha = 1, limit = 4096;
    const renderer = { autoClear: true, clear() { assert.equal(alpha,0,"The sums must start from nothing"); },
      getClearAlpha: () => alpha, setClearAlpha(v) { alpha = v; },
      getContext: () => ({ MAX_3D_TEXTURE_SIZE: 1, MAX_TEXTURE_SIZE: 2, getParameter: () => limit }), setRenderTarget(t) { target = t; }, readRenderTargetPixels() {},
      render(what) {
        if (what !== scene) return void slices++;
        pictures++;
        assert(target && !dome.visible && !tree.visible && house.visible && house.material !== lit);
      } };
    const patience = AP.ambient.patience;
    if (slow) AP.ambient.patience = -1;
    const light = await AP.ambient(renderer,scene,dome,tr,land.high,{},async () => { waits++; });
    AP.ambient.patience = patience;
    assert(dome.visible && tree.visible && house.material === lit && renderer.autoClear && target === null);
    const shader = { uniforms: {}, ...THREE.ShaderLib.basic };
    lit.onBeforeCompile(shader);
    assert.equal(alpha,1);
    limit = 512;
    assert.equal(await AP.ambient(renderer,scene,dome,tr,land.high,{}), null, "A small GPU keeps the even light");
    if (slow) assert(light === null && pictures === 5 && !slices && !shader.fragmentShader.includes("skyVolume"));
    else assert(light.amount.value === 1 && pictures === sky.length && slices > 0 && waits === 3 && shader.fragmentShader.includes("skyVolume,cell"));
  }
  console.log("Light from the sky OK");
}
skylight();
const sector = new THREE.Scene(), batches = AP.geometry.batches({});
const risers = [], merli = [], spires = new Set();
const schoolRows = new Map(), brickFronts = [];
const arena=[], stands=new Set(), gateHouse=[], rozzi=[];
const houseOutline=file("geo/osm.json").buildings[919][2];
// Every edge of the Intervineas house needs a foundation and a wall,
// even where the church replacement used to clip the re-entrant corner.
const riverHouse = file("geo/osm.json").buildings[218][2];
const walls = new Map();
AP.sector.build({
  ...batches,
  push(mat, points, ...args) {
    if (mat==="quintana") arena.push(...points);
    if (mat === "leopardi") risers.push(points);
    if (mat === "umbertoWindows") {
      const sill = points[0][1];
      schoolRows.set(sill, (schoolRows.get(sill) || 0) + 1);
    }
    batches.push(mat, points, ...args);
  },
  quad(mat, a, b, c, d, ...args) {
    if(mat==="seating") {
      const dx=a[0]-219, dz=a[2]-109.5;
      stands.add(Math.abs(dz)>50 ? (dz<0?"north":"south") : (dx<0?"west":"east"));
    }
    if(mat==="travertine" && a[1]<150 && d[1]>170 &&
       houseOutline.some(([x,z])=>Math.hypot(a[0]-x,a[2]-z)<1e-5)) gateHouse.push([a,b]);
    if ((mat==="stone" || mat==="rubble") && a[0]>=-408 && a[0]<=-391 && a[2]>=-343 && a[2]<=-326) {
      const i=riverHouse.findIndex(([x,z])=>x===a[0] && z===a[2]);
      if (i>=0) {
        const [u,v]=riverHouse[(i+1)%riverHouse.length];
        if (b[0]===u && b[2]===v) walls.set(mat+i,[a,b,c,d]);
      }
    }
    if (mat==="brick" && Math.hypot(a[0]+646,a[2]+289)<50 && Math.hypot(a[0]-b[0],a[2]-b[2])>30)
      brickFronts.push([a,b,c,d]);
    batches.quad(mat,a,b,c,d,...args);
  },
  box(p, w, h, d, ...args) {
    if(args[1]==="travertine" && Math.hypot(p.x-145.6,p.z-9.8)<0.1) rozzi.push(p.y+h);
    assert(!(args[1]==="river" && Math.hypot(p.x+1176,p.z+115.8)<6),"Washhouse obstructs the parking entrance");
    if (p.x > -682 && p.x < -674 && p.z > -192 && p.z < -174 && p.y+h > 182.8)
      merli.push(p.y+h);
    if (p.x > -474 && p.x < -464 && p.y > 200 && p.z > -170 && p.z < -130)
      spires.add(p.z);
    batches.box(p,w,h,d,...args);
  },
}, land, file("geo/osm.json"), tr);
for (const i of riverHouse.keys()) {
  const lower=walls.get("rubble"+i), upper=walls.get("stone"+i);
  assert(lower && upper, "Missing riverfront wall " + i);
  assert.deepEqual(lower[3],upper[0]);
  assert.deepEqual(lower[2],upper[1]);
  assert(lower[0][1]<land.waterLevel && upper[3][1]>tr.tufilla.deck+10);
}
assert(arena.length>0 && arena.every(([x,y,z])=>land.high(x,z)<y),"Terrain breaks through the Quintana field");
assert.equal(stands.size,4);
assert(rozzi.some(y=>y>land.high(145.6,9.8)+0.6));
assert.equal(gateHouse.length,houseOutline.length,"Incomplete wall beside Porta Gemina");
for(let x=-166;x<-110;x++) {
  const height=u=>land.streetLevel(u,land.terrace.section(u).street);
  assert(height(x+1)>height(x),"Via Vecchi must rise from Via Dante");
}
// Both street elevations meet at the corner and share sill heights.
assert.equal(brickFronts.length,2);
for (const [a,b] of [[0,1],[3,2]]) {
  const corner = brickFronts[0][a], joint = brickFronts[1][b];
  assert(corner.every((value,i)=>Math.abs(value-joint[i])<1e-6));
}
const rows = [...schoolRows.keys()].sort((a,b)=>a-b);
assert.deepEqual(rows.map(y=>schoolRows.get(y)),[30,30,30,2,2,2]);
assert.equal(risers.length,52);
for (const [i,[low,,high]] of risers.entries()) {
  assert(Math.abs(high[1]-low[1]-0.15)<1e-6);
  if (i) {
    assert(low[2]>risers[i-1][0][2]);
    assert(Math.abs(low[1]-risers[i-1][2][1])<1e-6);
  }
}
// Via Vecchi takes over at the top of the last flight. The gardens
// overlook the lower pit road without lifting the driving surface.
const landing = risers.at(-1)[2][1];
for (const [x,z] of [[6.48,38],[7,53.5]]) {
  assert(Math.abs(land.streetLevel(x,z)-landing)<0.001);
}
assert(landing>tr.pit.at(283).y+5);
for (const s of [220,255,390,410]) {
  const p=tr.pit.at(s);
  assert(land.high(p.x+17*p.dz,p.z-17*p.dx)>p.y+2);
}
for (let s=120;s<=450;s++) {
  const p=tr.pit.at(s);
  for (const r of [-p.w,0,p.w])
    assert(land.high(p.x+r*p.dz,p.z-r*p.dx)<p.y,"Pit road buried at "+s);
}

// Reference profiles before the city-side repair. Protect the river,
// road and bank while checking the grade behind the promenade.
for (const [s,...levels] of [
  [610,121.9157,122.3227,126.5787], [780,121.5866,121.8284,126.3048],
  [950,121.2101,121.4319,126.0452], [1080,121.0453,121.2895,126.3763],
  [1130,119.4973,127.0862,132.7204], [1190,119.5275,135.0645,135.3328],
  [1270,133.1995,135.0645,135.3126]
]) {
  const p=tr.at(s);
  for (const [i,d] of [-12,0,14].entries())
    assert(Math.abs(land.high(p.x+d*p.dz,p.z-d*p.dx)-levels[i])<0.001);
}
for (let s=600;s<=1250;s+=10) {
  const p=tr.at(s);
  const height=d=>land.high(p.x+d*p.dz,p.z-d*p.dx);
  for (let d=28;d<(s>920 ? 58 : 100);d+=2)
    assert(height(d+2)>=height(d)-0.07,"Inland hollow at "+s+" + "+d);
}
assert.equal(merli.length,2);
assert.equal(merli[0],merli[1]);
assert.equal(spires.size,2);
assert(AP.sector.replaced(-495,-150,file("geo/osm.json")), "Remove the generic San Francesco");
assert.equal(AP.centro.shops.length,13);
assert.equal(AP.arringo.shops.length,28);
for (const pin of AP.arringo.shops) assert(AP.sector.shops.includes(pin));
const coping = [];
AP.landmarks.romana({...AP.geometry.batches({}),box(p,w,h) {
  if (w===2.62 && h===0.38) coping.push(p.y+h);
}},land,tr,file("geo/osm.json"));
assert(coping.length>10 && coping.every(y=>Math.abs(y-168.7)<1e-5));
const towerRing = file("geo/osm.json").buildings.find(b => b[3] === "Torre campanaria")[2];
const tx = towerRing.reduce((sum,v)=>sum+v[0],0)/towerRing.length;
const tz = towerRing.reduce((sum,v)=>sum+v[1],0)/towerRing.length+2;
AP.landmarks.campanile(batches,{x:tx,y:land.streetLevel(tx,tz),z:tz,dx:1,dz:0});
const horses = new Set();
AP.city.neighbourhood({
  ...batches,
  quad(mat, a, b, c, d, tint, ...rest) {
    if (mat==="plain" && tint===0x465b55) {
      const basin=a[0]<-347 ? -371.1 : -323.29;
      assert(Math.abs(a[0]-basin)<3 && Math.abs(a[2]-43)<1.1);
      horses.add(basin+Math.sign(a[0]-basin));
    }
    batches.quad(mat,a,b,c,d,tint,...rest);
  }
}, land, file("geo/osm.json"));
assert.equal(horses.size,4,"Two outward-facing bronzes per basin");
AP.landmarks.streetLights(batches, tr, land, file("geo/osm.json"));
batches.flush(sector);
// Each freestanding light starts below the terrain and reaches the shaft.
const fixtures = [];
AP.landmarks.streetLights({ box(p,w,h,d) { fixtures.push({p,w,h,d}); } }, tr, land, file("geo/osm.json"));
assert(fixtures.length > 500 && fixtures.length % 5 === 0);
for (let i=0;i<fixtures.length;i+=5) {
  const [foot, shaft, arm, cover, glass] = fixtures.slice(i,i+5);
  assert(foot.p.y <= land.high(foot.p.x, foot.p.z));
  const joins = (a,b) => Math.abs(a.p.x-b.p.x) <= (a.w+b.w)/2 &&
    Math.abs(a.p.z-b.p.z) <= (a.w+b.w)/2 && a.p.y+a.h >= b.p.y && b.p.y+b.h >= a.p.y;
  assert(joins(foot,shaft) && joins(shaft,arm) && joins(arm,cover) && joins(cover,glass));
}
// The narrow bridge's wearing course meets Via Porta Tufilla. The larger
// crossing beyond it still clears the road through its own arch.
const lane = tr.at(tr.tufilla.oldBridge);
let foundDeck = false;
AP.landmarks.bridges({
  quad() {}, push() {},
  box(p, width, height, length, color) {
    if (color === 0x68676a && width === 82) {
      assert(Math.abs(p.y + height - lane.y) < 0.001);
      foundDeck = true;
    }
  },
}, tr, land);
assert(foundDeck);
// Sample between sections as well as on them. The upper street
// stays level while the circuit below climbs towards it.
const {road,sections,lane:upperLane}=land.promenade;
assert.equal(road.length,159);
for(let i=1;i<sections.length;i++) {
  const from=sections[i-1][0],to=sections[i][0];
  assert(from[0]>to[0]);
  assert(Math.abs(to[1]-tr.tufilla.deck)<0.001);
  const strip=upperLane(road[i]);
  if(strip) assert(strip[0][2]>=road[i].z && strip[1][2]<=to[2]);
  for(let j=0;j<=4;j++) {
    const [x,y,z]=from.map((v,k)=>AP.lerp(v,to[k],j/4));
    let last=y;
    for(let d=0;d<=24;d+=0.25) {
      const h=land.high(x,z+d);
      assert(h>=last-0.001,"Dip behind the upper street at "+road[i].s);
      last=h;
    }
  }
}
const rings=file("geo/osm.json").roads.filter(([, ,pts,name])=>name==="Piazza Giovanni Giacomini" && pts.length>5);
assert.equal(rings.length,2);
for(const [, ,pts] of rings) for(const [x,z] of pts) {
  const h=land.streetLevel(x,z);
  assert(h>land.high(x,z) && Math.abs(h-tr.tufilla.deck)<0.3,"Giacomini ring buried");
}
// Walk both pavements and the centreline through the OSM junctions.
// The former DEM step near Via Vidacilio affected all three.
const corso=file("geo/osm.json").roads.filter(r=>r[3]==="Corso Trento e Trieste");
for(const offset of [-4,0,4]) {
  const level=(x,z)=>land.streetLevel(x+offset,z);
  assert(Math.abs(level(-425.4,-290)-tr.tufilla.deck)<0.5);
  assert(Math.abs(level(-413,-29.7)-158.8)<0.25);
  for(const [,,line] of corso) for(let j=1;j<line.length;j++) {
    const [x,z]=line[j], [u,v]=line[j-1];
    if(v>0) continue;
    const steps=Math.ceil(v-z);
    let last=level(x,z);
    for(let i=1;i<=steps;i++) {
      const a=AP.lerp(x,u,i/steps), b=AP.lerp(z,v,i/steps);
      const h=level(a,b), grade=(h-last)*steps/(v-z);
      assert(grade>=-0.005 && grade<0.10,"Corso grade at "+b);
      assert(h>land.high(a+offset,b),"Buried Corso paving at "+b);
      last=h;
    }
  }
}
const buildings = file("geo/osm.json").buildings;
assert(!AP.landmarks.romanSite(buildings[919][2]), "The house beside Porta Gemina must stay");
assert(AP.landmarks.romanSite(buildings.find(b => b[3] === "Porta Gemina")[2]));
for (const s of [610, 700, 810, 950, 1020]) {
  const p = tr.at(s);
  const height = d => land.high(p.x - p.dz * d, p.z + p.dx * d);
  assert(Math.abs(height(-p.w - 17.5) - tr.tufilla.deck) < 0.45);
  assert(height(p.w + 6) < height(p.w + 1) && height(p.w + 6) > p.y - 1);
}
const panels = [];
AP.city.hipRoof({ push(name, vertices) {
  assert.equal(name, "coppi");
  panels.push(vertices);
} }, [[0, 0], [20, 0], [20, 8], [0, 8]], 10, 0xffffff);
assert.equal(panels.length, 4);
for (const panel of panels) {
  assert(panel.some(p => p[1] > 11 && p[1] < 12));
  assert(panel.some(p => p[1] === 10));
}
// Every straight-skeleton face starts and ends at its own eave.
const roofs = file("geo/roofs.json");
assert.equal(roofs.length, buildings.length);
for (const [id,[nodes,faces]] of roofs.entries()) {
  const ring = buildings[id][2];
  assert.equal(faces.length,ring.length);
  assert(nodes.length && nodes.every(([x,z,d]) => d>=0 && Number.isFinite(x+z+d)));
  const points = [...ring,...nodes.map(([x,z]) => [x/1000,z/1000])];
  const area = outline => Math.abs(THREE.ShapeUtils.area(outline.map(p => new THREE.Vector2(...p))));
  let covered = 0;
  for (const face of faces) {
    const a=face[0], b=face.at(-1);
    assert(a<ring.length && b<ring.length);
    assert(Math.abs(a-b)===1 || Math.abs(a-b)===ring.length-1);
    covered += area(face.map(i => points[i]));
  }
  assert(Math.abs(covered-area(ring))<0.08, "Roof area for building " + id);
  // Check the emitted triangles too. Double-sided materials can hide
  // both a reversed face and a hole in a valley at driving height.
  let tiled = 0;
  AP.city.hipRoof({
    box() {},
    push(name, vertices, tint, light, uv, indices) {
      for (let j=0; j<indices.length; j+=3) {
        const a=vertices[indices[j]], b=vertices[indices[j+1]], c=vertices[indices[j+2]];
        const ny=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
        assert(ny>0, "Inverted or collapsed roof on building " + id);
        tiled += ny/2;
      }
    },
  }, ring, buildings[id][0], 0xffffff, null, "coppi", roofs[id]);
  assert(Math.abs(tiled-area(ring))<0.08, "Incomplete roof on building " + id);
}
const ruins = file("geo/osm.json").buildings.filter(([, , poly]) =>
  poly.length === 4 && poly.every(([x, z]) => AP.landmarks.inTheatre(x, z)));
assert.equal(ruins.length, 18);
for (const [, , poly] of ruins) {
  AP.landmarks.theatreWall({
    quad(material) { assert.equal(material, "stone"); },
    push(material, top) {
      assert.equal(material, "stone");
      for (const [x, y, z] of top) assert(Math.abs(y - land.high(x, z) - 1.3) < 0.001);
    },
  }, land, poly);
}
const depth = (p) => p.y - land.high(p.x, -390);
assert(Math.abs(depth(crossing) - depth(tr.at(1010))) < 0.15);
assert(Math.abs(crossing.y + tr.tufilla.bankRise(crossing) - tr.tufilla.deck) < 0.01);
// The lower road reaches the upper street at the right-hander.
assert(tr.tufilla.bankRise(tr.at(1147)) > 4 && Math.abs(tr.tufilla.bankRise(tr.at(1186))) < 0.05);
assert(crossing.y + tr.tufilla.spring + tr.tufilla.radius < tr.tufilla.deck - 0.9);
for (let s = 270; s <= tr.tufilla.bankEnd; s++) {
  const p = tr.at(s);
  for (const r of [-p.w, 0, p.w])
    assert(land.high(p.x - p.dz * r, p.z + p.dx * r) < p.y, "Terrain crosses road at " + s);
}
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
  // The modelled city of geo/city.bin replaces the outlines it stands for.
  const osm = file("geo/osm.json"), land = file("geo/land.json");
  const packed = require("fs").readFileSync(path.resolve(__dirname, "../public/geo/city.bin"));
  const city = AP.model.parse(await AP.model.inflate(packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.length)));
  assert(city.faces > 50000 && city.data.length === city.faces * 9 && city.mapping.length === city.mapped * 6);
  assert(city.images.slice(8,15).every(img=>!img.byteLength));
  for (let i=0;i<city.faces;i++) {
    const [a,b,c,d,e,f]=Array.from({length:6},(_,k)=>city.data[i+(k+3)*city.faces]);
    assert(a*e!==b*d || b*f!==c*e || c*d!==a*f,"Zero area in city.bin at "+i);
  }
  assert(city.buildings.length > 300 && city.buildings.every((i) => i < osm.buildings.length));
  assert(city.groups.reduce((n, g) => n + g[3] + g[4], 0) === city.faces);
  const count = (scene, test) => scene.children.filter(test).reduce((n, o) => n + o.geometry.index.count / 3, 0);
  const walls = (o) => /^wall\d$/.test(o.material?.name || "");
  (await makeWorld({}, tr, osm, land, {}, () => {})).render({ run, count: 2 }, { weather: 0, camera: 0 });
  const before = count(drawn, walls);
  const world = await makeWorld({}, tr, osm, land, {}, () => {}, city);
  world.render({ run, count: 2 }, { weather: 0, camera: 0 });
  const service = new AP.Session(tr, {mode:1});
  const guest=service.rivals.find(p=>p.id===2); // First neighbouring sestiere, 24 m ahead.
  for (const p of [service.player,guest])
    Object.assign(p,{pit:AP.pitRules.stop(p.id),lat:AP.pitRules.offset,pitTime:1.55,pendingTyre:1});
  world.render({run:service,count:0},{weather:0,camera:0});
  const crew=drawn.children.filter(o=>o.name==="Pit crew");
  assert.equal(crew.length,3);
  const suits=drawn.children.filter(o=>o.name==="Pit suit");
  const [near,far]=suits;
  assert.equal(near.count,30);
  assert.equal(far.count,0);
  assert(near.isInstancedMesh && near.material===far.material);
  assert(far.geometry.index.count<near.geometry.index.count/2);
  for(const suit of suits) assert(suit.geometry.attributes.position.array.every(Number.isFinite));
  assert(crew.every(o=>o.visible && o.count>=8 && o.instanceMatrix.array.every(Number.isFinite)));
  // Both the four used wheels and the four fresh ones are in hand.
  assert.equal(crew[2].count,2*8*7);
  const {tile}=near.geometry.attributes;
  assert.notEqual(tile.getX(0),tile.getX(15));
  assert(suits.every(o=>o.geometry.attributes.uv.count===o.geometry.attributes.position.count));
  for(const mesh of crew) assert(mesh.count<=mesh.instanceMatrix.count);
  // Two simultaneous stops must conserve both sets of tyres across
  // removal, exchange and installation, including the staggered hand-offs.
  for(const time of [0.2,0.68,0.72,1.3,1.98,2.02,2.45,2.9]) {
    service.player.pitTime=guest.pitTime=3-time;
    world.render({run:service,count:0},{weather:0,camera:0});
    const cars=drawn.children.filter(o=>o.name.startsWith("CT27") && o.visible);
    let fitted=0;
    for(const car of cars) for(const axle of car.children.filter(o=>o.userData.toe!=null))
      if(axle.children[0].visible) fitted++;
    assert.equal(fitted+crew[2].count/7,cars.length*4+8,"Wheel exchange at "+time);
    assert(suits.every(o=>o.geometry.attributes.position.array.every(Number.isFinite)));
  }
  const driver=service.player, marks=driver.pit;
  driver.pitTime=0;
  driver.pit=marks-61;
  assert.equal(AP.servicePose(driver,0),null);
  driver.pit=marks-30;
  const deploying=AP.servicePose(driver,0);
  assert(deploying.inbound>0 && deploying.inbound<1);
  driver.pit=marks-12;
  assert.equal(AP.servicePose(driver,0).inbound,1);
  Object.assign(driver,{pit:marks,pitVisits:1,served:true,waiting:true});
  assert(!AP.servicePose(driver,1).go);
  Object.assign(driver,{waiting:false,crewReleased:1,pit:marks+14});
  assert(AP.servicePose(driver,1.15).go);
  assert(AP.servicePose(driver,2.8).outbound>0);
  assert.equal(AP.servicePose(driver,4),null);
  world.render({run,count:0},{weather:0,camera:0});
  assert(crew.every(o=>!o.visible && o.count===0));
  assert(suits.every(o=>!o.visible));
  // Budget the entire service lane, including the case where every car
  // stops at once. Only the bays around the viewer need detailed tools.
  const pitScene=new THREE.Scene(),updateCrew=AP.pitCrew(pitScene);
  const busy=new AP.Session(tr,{mode:1,car:4});
  for(const p of busy.cars)
    Object.assign(p,{pit:AP.pitRules.stop(p.id),lat:AP.pitRules.offset,pitTime:1.55,pendingTyre:1});
  updateCrew(busy);
  const batches=pitScene.children.filter(m=>m.visible);
  assert(batches.length<=6);
  const uniforms=batches.filter(m=>m.name==="Pit suit");
  assert.equal(uniforms.length,2);
  assert(uniforms.reduce((n,m)=>n+m.count,0)>=15*9);
  for(const m of uniforms) {
    const {action,tile}=m.geometry.attributes;
    assert(m.count<=m.instanceMatrix.count && m.count%15===0);
    for(let i=0;i<m.count;i++) {
      assert(action.getX(i)>=0 && action.getX(i)<AP.pitSuit.frames);
      assert(tile.getX(i)>=0 && tile.getX(i)<3 && tile.getY(i)>=0 && tile.getY(i)<2);
    }
  }
  updateCrew(null);
  assert(pitScene.children.every(m=>!m.visible));
  const chase = new AP.Session(tr, { mode: 0, weather: 0, assist: 1 });
  for (const [s,v,yaw,lat,heave] of [[0,0,0,0,0],[680,75,0,2,0.04],[3290,5,1.25,-1,-0.05]]) {
    Object.assign(chase.player,{s,v,yaw,lat,heave,pit:-1});
    chase.hit = +!!yaw;
    world.render({run:chase,count:0},{weather:0,camera:0});
    const pivot = drawn.children.find(o=>o.visible && o.name.startsWith("CT27")).position;
    assert(Math.abs(eye.position.distanceTo(pivot)-Math.hypot(7.85,2.755))<1e-6);
    // The view widens with speed. The clock stands still between these three, so it cannot ease yet.
    if (!s) assert.equal(eye.fov,58);
    assert(eye.fov>=58 && eye.fov<=58+0.115*75);
  }
  // Measure wheel bottoms against the rendered triangles independently
  // of the simulation sampler, including off-centre cars on the ramp.
  const asphalt=drawn.children.filter(o=>o.material?.name==="tarmac");
  const ray=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0),0,1.5);
  let largest=0, measured=0;
  for(const s of [245,266,274,282,296,391,478,1085,1097,1149,1167,1176,1183,1191,1204,1235,1325]) {
    for(const lat of [-2,0,2]) {
      Object.assign(chase.player,{s,lat,pit:-1,yaw:lat*0.085,heave:-0.015,roll:0.023,pitch:-0.012});
      world.render({run:chase,count:0},{weather:0,camera:0});
      const car=drawn.children.find(o=>o.visible && o.name.startsWith("CT27"));
      car.updateMatrixWorld(true);
      for(const axle of car.children.filter(o=>o.userData.toe!=null)) {
        const bottom=new THREE.Vector3(0,-0.36,0).applyMatrix4(axle.matrixWorld);
        ray.ray.origin.copy(bottom);
        ray.ray.origin.y+=0.7;
        const hit=ray.intersectObjects(asphalt,false)[0];
        assert(hit,"Missing tarmac at "+s);
        const error=Math.abs(hit.point.y-bottom.y);
        assert(error<0.005,"Wheel gap at "+s+" = "+error);
        largest=Math.max(largest,error);
        measured++;
      }
    }
  }
  assert.equal(measured,17*3*4);
  console.log("Wheel contacts measured",measured,"max error (mm)",largest*1000);
  world.render({ run, count: 2 }, { weather: 0, camera: 0 });
  const modelled = drawn.children.filter((o) => o.name.startsWith("city-"));
  // Test actual packed walls at the edge of replacement landmarks.
  // Cast from just outside a storey toward the centre of its OSM edge.
  for (const [id,i,y] of [[31,1,168],[319,0,158],[362,6,162],[683,1,148]]) {
    const poly=buildings[id][2], [x,z]=poly[i], [u,v]=poly[(i+1)%poly.length];
    const inward=new THREE.Vector3(v-z,0,x-u).normalize();
    const centre=new THREE.Vector3((x+u)/2,y,(z+v)/2);
    const probe=new THREE.Raycaster(centre.addScaledVector(inward,-0.2),inward,0.17,0.23);
    assert(probe.intersectObjects(modelled,false).length, "Missing party wall on building "+id);
  }
  // The yellow building between the Tufilla bends and its neighbour
  // used to split at the windows when the ramp deformed each vertex.
  for (const [id,i] of [[217,0],[217,2],[206,1]]) {
    const poly=buildings[id][2], [x,z]=poly[i], [u,v]=poly[(i+1)%poly.length];
    const inward=new THREE.Vector3(v-z,0,x-u).normalize();
    const probe=new THREE.Raycaster(new THREE.Vector3(),inward,0,1.8);
    for (const t of [0.07,0.25,0.43,0.61,0.79,0.97]) for (const y of [137,138,140,142]) {
      probe.ray.origin.set(x+(u-x)*t,y,z+(v-z)*t).addScaledVector(inward,-0.4);
      assert(probe.intersectObjects(modelled,false).length,"Split facade "+[id,i,t,y]);
    }
  }
  assert(AP.sector.replaced(-404.69,-328.56,osm), "Detached eave above the Intervineas house");
  const maggiore = modelled.filter(o => o.name === "city-maggiore");
  assert(maggiore.length && maggiore.every(o => o.material.name === "stone"));
  assert(!modelled.some(o => /^city-@2[3456]$/.test(o.name)));
  const monument = i => modelled.find(o => o.name === "city-@" + i)?.material.name;
  assert.equal(monument(15),"coppi");
  for (const id of [16,17,20]) assert.equal(monument(id),"stone");
  assert.equal(monument(19),"relief-stone");
  assert.equal(monument(22),"lastricato");
  assert(modelled.every(o => !o.material.name.startsWith("@")));
  assert(maggiore.some(o => o.geometry.attributes.position.array.some((v,i) =>
    i%3===1 && v < 107.92)), "Ponte Maggiore must meet the riverbed");
  assert(modelled.length > 20 && modelled.every((o) => o.userData.chunk && o.material));
  assert(modelled.every(o => !o.matrixAutoUpdate), "static city matrices must be reused");
  assert.equal(new Set(drawn.children.map(o => o.material?.name).filter(n => /^bay\d+$/.test(n))).size, 12);
  assert.equal(count(drawn, o => o.material?.name === "drs"), AP.drsLines.length*4);
  assert(!drawn.children.some(o => ["drsEnd","tile"].includes(o.material?.name)));
  // Test faces, including long walls with both ends outside the road. Sweep
  // a 3.8 m high box along the track and pit lane in local road coordinates.
  const triangle = new THREE.Triangle(), box = new THREE.Box3();
  for (const mesh of [...modelled, ...sector.children]) {
    const { attributes, index, boundingSphere } = mesh.geometry;
    const centre = boundingSphere.center, r = boundingSphere.radius + 12;
    const nearby = tr.nodes.concat(tr.pit.nodes).filter(p => Math.hypot(p.x - centre.x, p.z - centre.z) < r);
    if (!nearby.length) continue;
    const vertices = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const bounds = new THREE.Box3();
    for (let i = 0; i < index.count; i += 3) {
      vertices.forEach((v, j) => v.fromBufferAttribute(attributes.position, index.array[i + j]));
      if (mesh.name.startsWith("city-")) assert(!vertices.every(v => AP.landmarks.inTheatre(v.x, v.z)), "Old theatre extrusion left in city");
      bounds.setFromPoints(vertices).expandByScalar(12);
      for (const p of nearby) {
        if (!bounds.containsPoint(p)) continue;
        const pit = tr.pit.nodes[p.i] === p;
        const left = pit ? 0 : AP.runoff(p.s,-1), right = pit ? 0 : AP.runoff(p.s,1);
        const w = p.w - (left || right ? 0.02 : 0.2);
        box.min.set(-w - left, 0.04, -0.92);
        box.max.set(w + right, 3.8, 0.92);
        triangle.set(...vertices.map(v => {
          const dx = v.x - p.x, dz = v.z - p.z, along = dx * p.dx + dz * p.dz;
          return new THREE.Vector3(dz * p.dx - dx * p.dz, v.y - p.y - p.grade * along, along);
        }));
        assert(!box.intersectsTriangle(triangle), mesh.name + " on road at " + p.s);
      }
    }
  }
  // The packed tiled caps used to bypass hipRoof. All remaining tile
  // triangles in the packed meshes must belong to pitched roofs.
  for (const {geometry} of modelled.filter(o => o.name === "city-tile")) {
    const pos = geometry.attributes.position, indices = geometry.index.array;
    for (let i=0;i<indices.length;i+=3) {
      const y = pos.getY(indices[i]);
      assert(y !== pos.getY(indices[i+1]) || y !== pos.getY(indices[i+2]), "Horizontal tile cap");
    }
  }
  assert(count(drawn, o => o.material?.name === "coppi" && !o.name) > 4000);
  const faces = count(drawn, (o) => o.name.startsWith("city-"));
  assert(faces > 100000 && faces < 450000, "Modelled city has " + faces + " triangles");
  assert(count(drawn, walls) < before * 0.8, "Modelled buildings still drawn as outlines");
  console.log("Modelled city", { meshes: modelled.length, faces, outlines: [before, count(drawn, walls)] });
  // Deformation: a hit on the right front corner moves the bodywork and the wheel there and nothing at the
  // rear. No vertex is lost, and a repair gives the first shape back.
  const crash = new AP.Session(tr, { mode: 1, weather: 0, assist: 0, damage: 2 }), p = crash.player;
  const show = () => world.render({ run: crash, count: 2 }, { weather: 0, camera: 0 });
  show();
  const car = drawn.children.find((o) => o.visible && o.name === "CT27 • " + p.team.name + " " + p.number);
  const meshes = car.children.filter((o) => o.isMesh);
  const wing = car.getObjectByName("DRS");
  const closed = wing.rotation.x;
  p.flap = 1;
  show();
  assert(wing.children.length >= 2 && wing.rotation.x < closed - 0.8);
  p.flap = 0;
  show();
  assert.equal(wing.rotation.x, closed);
  const skin = meshes.reduce((a, b) => (b.geometry.attributes.position.count > a.geometry.attributes.position.count ? b : a));
  const wheel = car.children.find((o) => o.isGroup && o.position.x > 0 && o.position.z < 0);
  const place = skin.geometry.attributes.position.array, first = place.slice(), hub = wheel.position.clone();
  hub.y-=wheel.userData.travel;
  const shift = (where) => {
    let most = 0;
    for (let i = 0; i < place.length; i += 3)
      if (where(first[i], first[i + 2]))
        most = Math.max(most, Math.hypot(place[i] - first[i], place[i + 1] - first[i + 1], place[i + 2] - first[i + 2]));
    return most;
  };
  crash.contact(p, [0.99, 0.3, -2.3], [-1, 0, 0.2], 40);
  // The car binds its vertices to the nodes in slices, over the first frames after the hit.
  for (let i = 0; i < 30; i++) {
    crash.step(1 / 90, {});
    show();
  }
  assert(shift((x, z) => x > 0.7 && z < -2) > 0.05, "The front corner kept its shape");
  assert(shift((x, z) => z > 0.5) < 0.001, "The rear moved");
  assert(wheel.position.distanceTo(hub) > 0.005 && wheel.position.toArray().every(Number.isFinite));
  for (const { geometry } of meshes)
    for (const name of ["position", "normal"]) assert(geometry.attributes[name].array.every(Number.isFinite));
  // Cost of one update of the player's car while the shell moves.
  const times = [];
  while (p.body.awake) {
    crash.step(1 / 90, {});
    const t = performance.now();
    car.userData.deform(p.body);
    times.push(performance.now() - t);
  }
  times.sort((a, b) => a - b);
  console.log("Deformation update", { vertices: place.length / 3, updates: times.length,
    median: times[times.length >> 1].toFixed(3) + " ms", worst: times.at(-1).toFixed(3) + " ms" });
  // The parts that broke left the car and lie on the road between the barriers. They touch nothing that drives.
  const { bit } = AP.breakage, faces0 = (part) => meshes.reduce((n, mesh) => n + (mesh.userData.tags || [])
    .filter((t) => t.part === part).reduce((k, { from, to }) => {
      const index = mesh.geometry.index.array;
      for (let i = from; i < to; i += 3) k += index[i] !== index[i + 1];
      return k;
    }, 0), 0);
  assert(p.broken & bit.wingR && !(p.broken & bit.wingL) && p.broken & bit.wheelRF);
  assert(faces0("wingR") === 0 && faces0("armRF") === 0 && faces0("wingL") > 50 && !wheel.visible);
  const loose = drawn.children.filter((o) => o.isGroup && o.parent === drawn && o.children.length && !o.name &&
    o.position.distanceTo(car.position) < 80 && o.children.every((m) => m.isMesh && !m.geometry.boundingBox?.isEmpty()));
  const cloud = drawn.getObjectByName("Carbon shards");
  assert(loose.length >= 5 && loose.length <= 8 && cloud.count > 0 && cloud.count <= 24);
  const initialShards = cloud.count;
  const state = [p.s, p.lat, p.v];
  for (let i = 0; i < 900; i++) {
    crash.t += 1 / 90;
    if (i % 3 === 0) show();
  }
  assert.deepEqual([p.s, p.lat, p.v], state);
  const lying = {};
  for (const o of loose) {
    const near = tr.at(p.s + (o.position.x - tr.at(p.s).x) * tr.at(p.s).dx + (o.position.z - tr.at(p.s).z) * tr.at(p.s).dz);
    const high = o.position.y - tr.ground(near.i, o.position.x, o.position.z, lying).height;
    const lat = (o.position.z - near.z) * near.dx - (o.position.x - near.x) * near.dz;
    assert(high > -0.02 && high < 0.8 && Math.abs(lat) < near.w + 1, "Loose piece at " + high.toFixed(2) + " m, lat " + lat.toFixed(1));
  }
  assert.equal(cloud.count, 0, "shards should fade before large parts");
  console.log("Loose pieces", loose.length, "shards", initialShards);
  // They go after a while, and a repair gives every part back.
  for (let i = 0; i < 500; i++) crash.t += 0.1, show();
  assert(cloud.count === 0 && loose.every((o) => o.parent === null));
  p.body = null;
  p.broken = 0;
  show();
  assert(faces0("wingR") === faces0("wingL") && wheel.visible);
  assert.deepEqual(place, first);
  // The repair restores the hub relative to the live suspension travel.
  assert(wheel.position.distanceTo(hub.clone().add(new THREE.Vector3(0,wheel.userData.travel,0)))<1e-8);
  assert(Math.abs(wheel.userData.travel)<0.06);
  // A rival is a simpler model with the same parts. They leave it in the same way, and a stop puts them back.
  const rival = crash.rivals[0], other = drawn.children.find((o) => o.name === "CT27 • " + rival.team.name + " " + rival.number && o !== car);
  Object.assign(rival, { s: p.s + 12, lat: 0 });
  show();
  const whole = other.children.filter((o) => o.isMesh).map((o) => o.geometry.index?.array.slice());
  const known = new Set(), { names } = AP.breakage;
  // Its floor has no edges of its own to lose.
  for (const name of names.filter((x) => !x.startsWith("floor"))) {
    known.clear();
    for (const o of drawn.children) known.add(o);
    rival.broken = bit[name];
    rival.broke = { normal: [-1, 0, 0], speed: 20 };
    show();
    const fresh = drawn.children.filter((o) => !known.has(o));
    assert(other.visible && fresh.length >= 1 && fresh.every((o) => o.children.length), name + " did not leave the rival");
    for (let i = 0; i < 6; i++) crash.t += 1 / 60, show();
    assert(fresh.every((o) => o.position.toArray().every(Number.isFinite) && o.position.distanceTo(other.position) < 12));
    rival.broken = 0;
    show();
  }
  other.children.filter((o) => o.isMesh).forEach((o, i) => assert.deepEqual(o.geometry.index?.array, whole[i]));
  assert(other.children.every((o) => o.isMesh || o.visible));
  // A distant impact still changes the rival. Do not replay the explosion when it returns.
  Object.assign(rival, { s:p.s+480, broken:bit.wheelRF, broke:{t:crash.t, speed:35} });
  const wheelRF = other.children.find(o=>o.isGroup && o.position.x>0 && o.position.z<0);
  show();
  assert(!other.visible && wheelRF.visible);
  const old = new Set(drawn.children);
  crash.t += 2;
  rival.s = p.s + 20;
  show();
  assert(other.visible && !wheelRF.visible && drawn.children.every(o=>old.has(o)));
  rival.out = true;
  show();
  assert(!other.visible);
})();
