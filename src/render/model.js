(function () {
  "use strict";
  const T = THREE;
  // The modelled city of geo/city.bin, written by tools/blender/export.py: the walls of the
  // lap as surveyed, in place of the extruded OSM outlines. Each face is a corner and two
  // edges in centimetres. Shading and texture coordinates are worked out here, except on
  // the monuments from 3D Warehouse, which bring their own photos and coordinates.

  // Metres covered by one repeat of each texture.
  const spans = { stone: 6, travertine: 6, rubble: 3.2, intonaco: 4, brick: 1.6, tile: 4, serranda: 1.6, grille: 1 };

  async function inflate(buffer) {
    const bytes = new Uint8Array(buffer);
    // A server may already have unpacked the gzip stream on the way.
    if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return buffer;
    const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Response(stream).arrayBuffer();
  }

  function parse(buffer) {
    const view = new DataView(buffer);
    if (view.getUint32(0, true) !== 0x43504741 || view.getUint32(4, true) !== 1)
      throw Error("Unknown city file");
    const length = view.getUint32(8, true);
    const city = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 12, length)));
    let offset = 12 + length;
    const take = (bytes) => buffer.slice(offset, (offset += bytes));
    city.data = new Int16Array(take(city.faces * 18));
    city.mapping = new Int16Array(take(city.mapped * 12));
    city.images = city.images.map((bytes) => take(bytes));
    return city;
  }

  // The game runs without the file: an old browser or a missing download leaves the
  // procedural city in place.
  async function load(url) {
    try {
      const response = await fetch(url);
      if (!response.ok) return null;
      return parse(await inflate(await response.arrayBuffer()));
    } catch (error) {
      return null;
    }
  }

  // Texture slots in the shipped Warehouse export. Use the same metric
  // courses as the game for plain surfaces, preserving the original UVs
  // only where windows, arches, clock faces or reliefs live in the image.
  const surfaces = new Map([
    [0,"travertine"], [1,"rubble"], [2,"coppi"], [4,"travertine"], [6,"travertine"], [11,"travertine"],
    [13,"lastricato"], [14,"coppi"], [15,"coppi"], [16,"stone"], [17,"stone"],
    [18,"plain"], [20,"stone"], [22,"lastricato"], [32,"stone"], [33,"lastricato"],
    [34,"coppi"], [35,"coppi"]
  ].map(([i,m]) => ["@"+i,m]));

  function relief(bytes, base) {
    const material = new T.MeshBasicMaterial({ name: "relief-"+base.name, side: T.DoubleSide, vertexColors: true });
    if (typeof Image === "undefined") return material;
    const image = new Image(), url = URL.createObjectURL(new Blob([bytes], { type: "image/jpeg" }));
    image.onload = () => {
      // Keep dark recesses and pale mouldings, suppress baked lighting
      // and use the local stone/plaster for the rest of the colour.
      const canvas = document.createElement("canvas");
      const w = canvas.width = image.width, h = canvas.height = image.height;
      const ctx = canvas.getContext("2d", {willReadFrequently:true});
      ctx.drawImage(image,0,0);
      const detail = ctx.getImageData(0,0,w,h);
      ctx.drawImage(base.map.image,0,0,w,h);
      const wall = ctx.getImageData(0,0,w,h).data;
      const rgb = detail.data;
      for (let i=0;i<rgb.length;i+=4) {
        const l = 0.3*rgb[i]+0.59*rgb[i+1]+0.11*rgb[i+2];
        const shade = AP.clamp(0.17+l/190,0.2,1.21);
        const mix = AP.smooth((l-40)/110)*0.46+0.27;
        for (let j=i;j<i+3;j++) rgb[j] = AP.lerp(rgb[j],wall[j]*shade,mix);
      }
      ctx.putImageData(detail,0,0);
      const texture = new T.CanvasTexture(canvas);
      texture.colorSpace = T.SRGBColorSpace;
      texture.wrapS = texture.wrapT = T.RepeatWrapping;
      texture.anisotropy = 4;
      texture.needsUpdate = true;
      material.map = texture;
      material.needsUpdate = true;
      URL.revokeObjectURL(url);
    };
    image.onerror = () => URL.revokeObjectURL(url);
    image.src = url;
    return material;
  }

  // The packed survey predates the wider racing corridor. Keep the cathedral
  // facade and the end of Ponte Maggiore clear, including their photo meshes.
  function fit(position, land) {
    const { smooth } = AP;
    for (let i = 0; i < position.length; i += 3) {
      const x = position[i], z = position[i + 2];
      if (x > -275 && x < -190 && z > 15.5 && z < 64)
        position[i + 2] += AP.arringo.setback * smooth(Math.min(x + 275, 64 - z) / 12) *
          smooth((-190-x)/8) * (x > -225 ? 1 : smooth((z-15.5)/2));
      if (x > 282 && x < 330 && z > -55 && z < -5)
        position[i] += 6 * smooth(Math.min(x - 282 - 5 * smooth((-z - 14) / 10), 330 - x, z + 55, -5 - z) / 6);
      if (x > 180 && x < 230 && z < -18 && z > -32)
        position[i + 2] -= 1.5 * smooth(Math.min(x - 180, 230 - x) / 12);
      if (x > -306 && x < -265 && z < -344 && z > -370)
        position[i + 2] -= 2 * smooth(Math.min(x + 306, -265 - x) / 8);
      // Draw the projecting sills and ledges in against the two walls
      // that back directly onto the inside paving.
      if (x < -465 && x > -479 && z < -346 && z > -360)
        position[i + 2] += 0.88 * smooth(Math.min(-465-x,x+479,-346-z,z+360) / 4);
      if (x > 227 && x < 237 && z > -193 && z < -176)
        position[i] -= 0.94 * smooth(Math.min(x-227,237-x,z+193,-176-z) / 3);
      if (x < -458 || x > 320 || z > 0 || z < -385) continue;
      const { p, d } = land.nearest(x, z);
      if (p?.lowering && d < 30) {
        // On the city side the complete block is already tied to the
        // upper street. Only the river side follows the ramp per vertex.
        const left = (z - p.z) * p.dx < (x - p.x) * p.dz;
        if (left && p.s>520) continue;
        if (p.s>=1084.5) {
          position[i+1] -= p.lowering*smooth((30-d)/12);
          continue;
        }
        // Stretch the foot of the facade down to the bank, keeping ridges level.
        const slope = smooth((p.y + 13 - position[i + 1]) / 9);
        position[i + 1] -= p.lowering * smooth((30 - d) / 20) * slope;
      }
    }
  }

  // Spatial lookup used only while decoding the packed city.
  function plotIndex(osm, ids, padding) {
    const cells = new Map(), bin = x => Math.floor(x/32);
    if (osm) for (const id of ids) {
      const poly = osm.buildings[id][2];
      const xs = poly.map(p=>p[0]), zs = poly.map(p=>p[1]);
      const plot = {id,poly,x0:Math.min(...xs)-padding,x1:Math.max(...xs)+padding,
        z0:Math.min(...zs)-padding,z1:Math.max(...zs)+padding};
      for (let i=bin(plot.x0); i<=bin(plot.x1); i++) {
        for (let j=bin(plot.z0); j<=bin(plot.z1); j++) {
          const key = i*65536+j;
          if (!cells.has(key)) cells.set(key,[]);
          cells.get(key).push(plot);
        }
      }
    }
    return (x,z) => cells.get(bin(x)*65536+bin(z));
  }

  // Replacement masks include projecting cornices. On a shared boundary
  // this can also catch a complete wall of the neighbouring building.
  function retainedPlots(city, osm) {
    const lookup=plotIndex(osm,city.buildings.filter(id=>!AP.sector.buildings.has(id)),0);
    return (x,z,dx,dz) => lookup(x-dx,z-dz)?.some(({poly}) =>
      AP.trees.inside(poly,x-dx,z-dz) && (!(dx || dz) || !AP.trees.inside(poly,x+dx,z+dz)));
  }

  // A packed face carries no building ID. Match its centre to a plot,
  // allowing for projecting eaves and balconies. All four corners use
  // the same translation so the long flank walls cannot tear at windows.
  function blockLift(land,osm) {
    if (!land?.lifts || !osm) return () => 0;
    const padding=1.4, lookup=plotIndex(osm,land.lifts.keys(),padding);
    return (x,z) => {
      const plots=lookup(x,z);
      if (!plots) return 0;
      let best=padding**2, lift=0;
      for (const {id,poly,x0,x1,z0,z1} of plots) {
        if (x<x0 || x>x1 || z<z0 || z>z1) continue;
        const rise=land.lifts.get(id);
        if (AP.trees.inside(poly,x,z)) return rise;
        for (let i=0;i<poly.length;i++) {
          const [a,b]=poly[i], [u,v]=poly[(i+1)%poly.length], dx=u-a, dz=v-b;
          const t=AP.clamp(((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1),0,1);
          const d=(x-a-t*dx)**2+(z-b-t*dz)**2;
          if (d<best) { best=d; lift=rise; }
        }
      }
      return lift;
    };
  }

  function build(city, materials, scene, land, osm, slabs) {
    const retained = retainedPlots(city,osm), lift=blockLift(land,osm);
    const { data, faces, step, cell, height, mapping, mapped } = city;
    const column = (i) => data.subarray(i * faces, (i + 1) * faces);
    const [cx, cy, cz, ux, uy, uz, wx, wy, wz] = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(column);
    // The four Ponte Maggiore photo slots in this export are contiguous:
    // travertine, abutments, arches, and an aerial photo of the deck.
    const maggiore = city.omit.includes("maggiore") && city.materials.some(([name])=>name==="@26");
    const bridge = new Set(maggiore ? ["@23","@24","@25","@26"] : []);
    const deck = AP.geometry.batches(materials);
    let crossBuilt = false, duomoCross = false;
    city.images.forEach((bytes, i) => {
      if (!bytes.byteLength || bridge.has("@"+i) || surfaces.has("@"+i)) return;
      materials["@" + i] = relief(bytes, i>=36 ? materials.intonaco : i<15 ? materials.travertine : materials.stone);
    });
    // One mesh for each texture in each cell, as the batches of geometry.js.
    const parts = new Map();
    let row = 0, mappedRow = 0;
    for (const [material, i, j, quads, triangles] of city.groups) {
      const name = city.materials[material][0], key = name + "_" + i + "_" + j;
      if (!parts.has(key)) parts.set(key, { name, vertices: 0, indices: 0, groups: [] });
      const part = parts.get(key);
      part.vertices += quads * 4 + triangles * 3;
      part.indices += quads * 6 + triangles * 3;
      part.groups.push([city.materials[material][1], i, j, quads, triangles, row, mappedRow]);
      row += quads + triangles;
      if (name[0] === "@") mappedRow += quads + triangles;
    }
    const color = new T.Color(), meshes = [];
    for (const part of parts.values()) {
      const position = new Float32Array(part.vertices * 3), uv = new Float32Array(part.vertices * 2),
        tint = new Float32Array(part.vertices * 3),
        index = new (part.vertices > 65535 ? Uint32Array : Uint16Array)(part.indices);
      const masonry = bridge.has(part.name);
      const surface = surfaces.get(part.name);
      const name = masonry ? "stone" : part.name === "tile" ? "coppi" : surface || part.name;
      const span = spans[name] || (name === "coppi" || name === "lastricato" ? 4 : 1);
      const own = name[0] === "@";
      let v = 0, k = 0;
      const lamps = [];
      for (const [hex, i, j, quads, triangles, start, first] of part.groups) {
        color.set(name === "coppi" ? 0xfff4e7 : masonry ? 0xe9dfca : surface === "plain" ? 0x564738 : surface ? 0xfff4e7 : hex);
        const x0 = (i + 0.5) * cell, z0 = (j + 0.5) * cell;
        let px = 0, py = 0, pz = 0;
        for (let r = start; r < start + quads + triangles; r++) {
          // Corners follow one another; the sums wrap as 16-bit numbers.
          px = (px + cx[r]) << 16 >> 16;
          py = (py + cy[r]) << 16 >> 16;
          pz = (pz + cz[r]) << 16 >> 16;
          const ax = x0 + px * step, ay = height + py * step, az = z0 + pz * step;
          const ex = ux[r] * step, ey = uy[r] * step, ez = uz[r] * step,
            fx = wx[r] * step, fy = wy[r] * step, fz = wz[r] * step;
          if (masonry && part.name === "@26") {
            // The pavement stands 15 cm above the sloping roadway.
            const points = [[ax,ay,az],[ax+ex,ay+ey,az+ez],[ax+fx,ay+fy,az+fz]];
            if (land) for (const p of points) fit(p,land);
            const walk = points.some(([x,y]) => y > 141.1 + (x-304)*0.0024);
            deck.push(walk ? "lastricato" : "strada",points,walk ? 0xeadfc9 : 0xe3e1df,1,
              points.flatMap(([x,,z]) => [(x-z*0.065)/5,(z+x*0.065)/5]),[0,1,2]);
            continue;
          }
          // Skip the extruded theatre and obsolete roadside strips. Decode
          // the delta corner above even for faces we replace procedurally.
          const w = r < start + quads ? 0.5 : 1 / 3;
          const x = ax + (ex + fx) * w, z = az + (ez + fz) * w;
          if (AP.landmarks.inTheatre(x, z) || AP.landmarks.inRomanSite(x, z)) continue;
          if (AP.sector.replaced(x, z, osm)) {
            // A wall must straddle its own boundary, with its back
            // inside. This rejects detached trim from the old landmark.
            const nx = ey*fz-ez*fy, nz = ex*fy-ey*fx;
            const size = Math.hypot(nx,nz);
            const roof = part.name==="tile" || hex==="#8d8880";
            if (!roof && (!size || ez*fx!==ex*fz || Math.max(Math.abs(ey),Math.abs(fy))<0.3)) continue;
            const inset = roof ? 0 : step*2/size;
            if (!retained(x,z,inset*nx,inset*nz)) continue;
          }
          // Replace the round Arringo basins and the opaque Corso garden
          // wall. Keep the pavement and the planted courtyard underneath.
          const limestone = part.name==="stone" && hex==="#ffffff";
          if ((limestone || hex==="#3f6f74") && z>38 && z<47 &&
              (Math.abs(x+323.29)<3.2 || Math.abs(x+371.1)<3.2)) continue;
          if ((limestone || hex==="#67743f") && x> -107 && x< -69 && z> -17 && z< -2) continue;
          // Block 199 includes other houses. Mask just the balcony rails,
          // frames and lamps projecting through Merli's south front.
          if ((part.name==="plain" || part.name==="grille") &&
              x> -682 && x< -665 && z> -174.5 && z< -172.4) continue;
          // Remove only the obsolete garden wall and elevated grass strips
          // replaced in arringo.js. Preserve the house, trees and pavements.
          if ((hex==="#67743f" || (part.name==="brick" && hex==="#b8694c")) &&
              x>-1123 && x< -1103 && z> -88 && z< -68) continue;
          if (x> -1005 && x< -990 && z> -16 && z< -6 &&
              (hex==="#67743f" || (hex==="#e3d8c1" && z< -13 && ay<160))) continue;
          // The Duomo's steeple ends in a vertical alpha card. This export
          // has no alpha. Anchor solid bronze at the fitted spire instead.
          if (part.name === "plain" && Math.abs(x+247.79)<0.15 &&
              Math.abs(z-47.95)<0.64 && Math.min(ay,ay+ey,ay+fy)>199.85) {
            if (!duomoCross) {
              const foot = {x:-247.79,y:199.88,z:47.95+(land ? AP.arringo.setback : 0),dx:1,dz:-0.095};
              deck.box(foot,0.17,3.32,0.17,0x35463f);
              deck.box({...foot,y:201.98},1.87,0.16,0.17,0x35463f);
              duomoCross = true;
            }
            continue;
          }
          // Replace the opaque rectangular cutout above the bell tower
          // of SS. Vincenzo e Anastasio with a slender bronze cross.
          if (part.name === "plain" && Math.abs(x+620.21)<0.02 &&
              Math.abs(z+405.98)<0.6 && Math.min(ay,ay+ey,ay+fy)>167.49) {
            if (!crossBuilt) {
              const foot = {x:-620.21,y:167.46+lift(-620.21,-405.98),z:-405.98,dx:1,dz:0};
              deck.box(foot,0.12,1.91,0.12,0x374940);
              deck.box({...foot,y:foot.y+1.24},1.13,0.12,0.12,0x374940);
              crossBuilt = true;
            }
            continue;
          }
          // The exporter removed the bridge's ironwork but kept its
          // blue glass panes. The replacement lanterns include their posts.
          if (maggiore && hex === "#a8c9f7" && x>285 && x<440 && z>-50 && z<4) continue;
          // The old lamps use the original DEM. Identify the three cylinder
          // strips by their dimensions in city.py, retaining wall lanterns.
          if (r < start + quads && (hex === "#2d2f2f" || hex === "#f4efe4")) {
            const h = Math.abs(wy[r]), l = Math.round(Math.hypot(ux[r],uz[r]));
            if (hex === "#2d2f2f" ? (h === 620 && l <= 6) || (h === 10 && l >= 24 && l <= 26)
              : h === 35 && (l === 16 || l === 17)) continue;
          }
          // The export also contains horizontal caps painted with tiles.
          // Keep the inclined panels and photo-textured monuments intact.
          if (slabs && !ey && !fy && (hex === "#8d8880" || part.name === "tile")) {
            const id = city.buildings.find(i => AP.trees.inside(osm.buildings[i][2], x, z));
            if (id !== undefined) {
              slabs.set(id, ay + (land?.lifts?.get(id) || 0) + (part.name === "tile" ? 0 : 0.15));
              continue;
            }
          }
          if (land && z < -30 && z > -380 && x > -300 && x < 320 &&
            (hex === "#67743f" || part.name === "rubble" || part.name === "brick")) {
            // city.py starts each retaining wall 0.6 m beyond the edge.
            // Keep the house facades behind it, even where materials match.
            const { p, d } = land.nearest(ax, az);
            if (p && p.s > 305 && p.s < 1170 && d < (hex === "#67743f" ? 28 : p.w + 0.85)) continue;
          }
          let nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
          const length = Math.hypot(nx, ny, nz) || 1;
          nx /= length; ny /= length; nz /= length;
          // Sun from the south-east, as the sky draws it: lit walls, shaded walls, dark soffits.
          const wall = 0.75 + 0.2 * (0.94 * nx - 0.34 * nz), level = ny > 0 ? 1 : 0.62;
          const shade = wall + (level - wall) * ny * ny;
          // Texture axes: along the face horizontally, and up it.
          let tx = 1, tz = 0, bx = 0, by = 0, bz = 1;
          const flat = Math.hypot(nx, nz);
          if (flat > 0.2) {
            tx = -nz / flat; tz = nx / flat;
            bx = -tz * ny; by = tz * nx - tx * nz; bz = tx * ny;
          }
          let rise = masonry || hex==="#67743f" ? 0 : lift(x,z);
          // The parapet above the river runs along the edge of the road.
          if (land && !rise && x > -700 && x < -440 && z > -460 && z < -270) {
            const { p, d } = land.nearest(x,z);
            if (p && d < p.w+5) rise = p.shift;
          }
          const quad = r < start + quads, corners = quad ? 4 : 3;
          for (let c = 0; c < corners; c++) {
            const s = c === 1 || (quad && c === 2) ? 1 : 0, t = c === corners - 1 || (quad && c === 2) ? 1 : 0;
            const x = ax + s * ex + t * fx, y = ay + s * ey + t * fy, z = az + s * ez + t * fz;
            // The imported pier feet shared the former waterline. Extend
            // only those bottom vertices, keeping the springing unchanged.
            const level = masonry && land && y < 124.5 ? land.waterLevel - 3 : y + rise;
            position[v * 3] = x; position[v * 3 + 1] = level; position[v * 3 + 2] = z;
            if (own) {
              // Three corners carry coordinates; a fourth follows from them.
              const m = first + r - start, at = (c, axis) => mapping[(2 * c + axis) * mapped + m] / 512;
              for (const axis of [0, 1])
                uv[v * 2 + axis] = quad && c >= 2
                  ? at(2, axis) + (c === 2 ? at(1, axis) - at(0, axis) : 0)
                  : at(c, axis);
            } else if (masonry) {
              // Project continuous stone courses across adjacent triangles.
              const along = x-z*0.065, across = z+x*0.065;
              uv[v*2] = (Math.abs(nx) > 0.7 ? across : along)/span;
              uv[v*2+1] = (Math.abs(ny) > 0.7 ? across : level)/span;
            } else {
              uv[v * 2] = (x * tx + z * tz) / span;
              uv[v * 2 + 1] = (x * bx + y * by + z * bz) / span;
            }
            tint[v * 3] = color.r * shade; tint[v * 3 + 1] = color.g * shade; tint[v * 3 + 2] = color.b * shade;
            v++;
          }
          // Lamps and some of the windows light up in the evening. The shop canopies, over
          // a metre deep, share the material of the lamps.
          const small = Math.max(Math.hypot(ex,ey,ez),Math.hypot(fx,fy,fz)) < 0.7;
          const shine = part.name !== "plain" ? 0 : hex === "#f4efe4" ? (small ? AP.look.lamp : 0) : hex === "#2a343b" ? AP.look.glow(x,ay,z) : 0;
          if (shine) for (let c = v - corners; c < v; c++) tint[c * 3] += 2 * shine;
          if (shine === AP.look.lamp) lamps.push(v - corners);
          index[k++] = v - corners; index[k++] = v - corners + 1; index[k++] = v - corners + 2;
          if (quad) {
            index[k++] = v - 4; index[k++] = v - 2; index[k++] = v - 1;
          }
        }
      }
      if (!k) continue;
      const positions = position.subarray(0, v * 3);
      if (land) fit(positions, land);
      for (const i of lamps)
        AP.look.lantern(materials.plain.userData.lanterns, ...[0,1,2].map(k => (positions[i*3+k]+positions[i*3+6+k])/2));
      const geometry = new T.BufferGeometry();
      geometry.setAttribute("position", new T.BufferAttribute(positions, 3));
      geometry.setAttribute("uv", new T.BufferAttribute(uv.subarray(0, v * 2), 2));
      geometry.setAttribute("color", new T.BufferAttribute(tint.subarray(0, v * 3), 3));
      geometry.setIndex(new T.BufferAttribute(index.subarray(0, k), 1));
      geometry.computeBoundingSphere();
      const mesh = new T.Mesh(geometry, materials[name] || materials.plain);
      mesh.userData.chunk = true;
      mesh.name = masonry ? "city-maggiore" : "city-" + part.name;
      scene.add(mesh);
      meshes.push(mesh);
    }
    deck.flush(scene);
    return meshes;
  }

  AP.model = { load, parse, inflate, build, fit };
})();
