// Light from the sky and from sunlit walls and ground. At load the city is drawn from many
// points of the sky, and a volume that follows the ground along the lap stores how much of the
// sky each place sees and the colour of what hides the rest. While driving it costs three texture reads.
(function (AP) {
  "use strict";
  const T = THREE;
  const cell = 1.5, margin = 45, layers = 16, height = 28, sink = 0.5;
  // Views per batch share one picture, and are read together to keep the memory small.
  const batches = 3, views = 16, across = 4, tile = [1024, 512];

  // Evenly spread over the sky, and shuffled so that every batch covers all of it.
  function directions() {
    const count = batches * views;
    return Array.from({ length: count }, (_, i) => {
      const k = (i * 29) % count, y = (k + 0.5) / count, a = k * 2.399963, r = Math.sqrt(1 - y * y);
      return new T.Vector3(r * Math.cos(a), y, r * Math.sin(a));
    });
  }
  // The narrowest rectangle on the ground that holds the lap, long side first.
  function frame(nodes) {
    let best;
    for (let degree = 0; degree < 180; degree++) {
      const c = Math.cos(degree * Math.PI / 180), s = Math.sin(degree * Math.PI / 180);
      const u = nodes.map((p) => p.x * c + p.z * s), v = nodes.map((p) => p.z * c - p.x * s);
      const left = Math.min(...u) - margin, top = Math.min(...v) - margin;
      const width = Math.max(...u) + margin - left, depth = Math.max(...v) + margin - top;
      if (width >= depth && (!best || width * depth < best.width * best.depth)) best = { c, s, left, top, width, depth };
    }
    const { c, s, left, top } = best;
    return Object.assign(best, { at: (u, v) => {
      const a = left + u * best.width, b = top + v * best.depth;
      return [a * c - b * s, a * s + b * c];
    } });
  }
  // An orthographic view along `towards`, from the sky, that holds the whole volume.
  function viewpoint(towards, corners, long) {
    const right = long.clone().addScaledVector(towards, -long.dot(towards)).normalize();
    const up = towards.clone().cross(right), axes = [right, up, towards];
    const camera = new T.OrthographicCamera();
    const [x, y, z] = axes.map((axis) => {
      const d = corners.map((p) => p.dot(axis));
      return [Math.min(...d), Math.max(...d)];
    });
    camera.matrixAutoUpdate = false;
    // Buildings outside the volume hide the sky as well: the lens stands well behind them.
    camera.matrix.makeBasis(right, up, towards).setPosition(towards.clone().multiplyScalar(z[1] + 700));
    Object.assign(camera, { left: x[0] - 3, right: x[1] + 3, bottom: y[0] - 3, top: y[1] + 3, near: 1, far: z[1] - z[0] + 760 });
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    return camera;
  }

  // The colour each surface sends back at midday, with the sun's shadow and no light of its own.
  function reflecting(source, sun) {
    const cutout = !!source.alphaTest;
    const m = new T.MeshBasicMaterial({ map: source.map, vertexColors: source.vertexColors, side: T.DoubleSide,
      alphaTest: source.alphaTest, fog: false });
    m.customProgramCacheKey = () => "reflecting" + cutout;
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, sun);
      shader.vertexShader = "uniform mat4 citySun; attribute float sunFacing; varying vec3 cityCoord; varying float towardsSun;\n" +
        shader.vertexShader.replace("#include <project_vertex>", `#include <project_vertex>
          towardsSun = ${cutout ? "1." : "sunFacing"};
          cityCoord = (citySun*modelMatrix*vec4(transformed,1.)).xyz*.5+.5;`);
      shader.fragmentShader = "uniform highp sampler2DShadow cityDepth; varying highp vec3 cityCoord; varying float towardsSun;\n" +
        shader.fragmentShader
          // Whole multiples of 2 in the red channel mark the lamps, see look.js.
          .replace("#include <color_fragment>", source.vertexColors ? "diffuseColor.rgb *= vec3(mod(vColor.r+.25,2.)-.25,vColor.gb);" : "")
          .replace("#include <opaque_fragment>", `
            float facing = gl_FrontFacing ${cutout ? "|| true" : ""} ? towardsSun : -towardsSun;
            float sunlit = smoothstep(0.,.12,facing)*texture(cityDepth,cityCoord-vec3(0.,0.,.0012));
            outgoingLight *= 1.-.46*(1.-sunlit)*vec3(1.,.94,.76);
            #include <opaque_fragment>`);
    };
    return m;
  }

  const fill = new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  // One slice of the volume. `sky`: how much is seen in xyz-weighted form. Otherwise: light from below.
  function gather(box, floor, sky) {
    return new T.RawShaderMaterial({
      glslVersion: T.GLSL3, depthTest: false, depthWrite: false, blending: T.CustomBlending,
      blendSrc: T.OneFactor, blendDst: T.OneFactor,
      uniforms: { level: { value: 0 }, floorMap: { value: floor }, depths: { value: null }, colours: { value: null },
        eyes: { value: null }, towards: { value: null },
        corner: { value: new T.Vector2(...box.at(0, 0)) }, along: { value: new T.Vector2(box.c, box.s).multiplyScalar(box.width) },
        aside: { value: new T.Vector2(-box.s, box.c).multiplyScalar(box.depth) } },
      vertexShader: "in vec3 position; out highp vec2 spot; void main() { spot = position.xy*.5+.5; gl_Position = vec4(position.xy,0.,1.); }",
      fragmentShader: `precision highp float; precision highp sampler2DShadow;
        in vec2 spot; out vec4 result;
        uniform float level; uniform sampler2D floorMap, colours; uniform sampler2DShadow depths;
        uniform mat4 eyes[${views}]; uniform vec3 towards[${views}]; uniform vec2 corner, along, aside;
        void main() {
          vec2 ground = corner+along*spot.x+aside*spot.y;
          vec3 place = vec3(ground.x,texture(floorMap,spot).r+level,ground.y);
          result = vec4(0.);
          for (int i = 0; i < ${views}; i++) {
            vec3 p = (eyes[i]*vec4(place,1.)).xyz*.5+.5;
            vec2 at = (p.xy+vec2(i%${across},i/${across}))/vec2(${across}.,${views / across}.);
            float open = textureLod(depths,vec3(at,p.z),0.);
            result += ${sky ? "vec4(towards[i]*open*.5+.5,open)" : "vec4(texture(colours,at).rgb,1.)*open"};
          }
          result /= ${batches * views}.;
        }`,
    });
  }
  // The dark inside of the walls would leak onto their faces. Average every cell with the ones
  // beside it, leaving out those that see almost nothing: it also hides the steps of the grid.
  function clean(source) {
    return new T.RawShaderMaterial({
      glslVersion: T.GLSL3, depthTest: false, depthWrite: false, blending: T.NoBlending,
      uniforms: { level: { value: 0 }, source: { value: source } },
      vertexShader: "in vec3 position; void main() { gl_Position = vec4(position.xy,0.,1.); }",
      fragmentShader: `precision highp float; precision highp sampler3D;
        out vec4 result; uniform float level; uniform sampler3D source;
        void main() {
          ivec3 at = ivec3(gl_FragCoord.xy,int(level)), last = textureSize(source,0)-1;
          result = texelFetch(source,at,0);
          vec4 sum = vec4(0.);
          float count = 0.;
          for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
            vec4 beside = texelFetch(source,clamp(at+ivec3(i,j,0),ivec3(0),last),0);
            float w = step(.04,beside.a)/float(1+i*i+j*j);
            sum += beside*w;
            count += w;
          }
          if (count > 0.) result = sum/count;
        }`,
    });
  }
  function volume(width, depth) {
    const target = new T.WebGL3DRenderTarget(width, depth, layers, { depthBuffer: false });
    Object.assign(target.texture, { minFilter: T.LinearFilter, magFilter: T.LinearFilter, generateMipmaps: false,
      wrapS: T.ClampToEdgeWrapping, wrapT: T.ClampToEdgeWrapping, wrapR: T.ClampToEdgeWrapping });
    return target;
  }

  // Call after sunlight, whose shadow maps and face normals this needs, and before adding the cars.
  // `rest` lets the page breathe between batches. A browser without a GPU would
  // work on this for half a minute. Where four pictures of the city, after a first one to warm up,
  // take longer than `patience` milliseconds, the light stays even.
  async function ambient(renderer, scene, sky, tr, high, sun, rest) {
    const box = frame([...tr.nodes, ...tr.pit.nodes]);
    const wide = Math.ceil(box.width / cell / 2) * 2, deep = Math.ceil(box.depth / cell / 2) * 2;
    const gl = renderer.getContext(), room = (name) => gl.getParameter(gl[name]);
    if (room("MAX_3D_TEXTURE_SIZE") < wide || room("MAX_TEXTURE_SIZE") < tile[0] * across) return null;
    // Ground under the volume, one sample every 4 m.
    const cols = Math.ceil(box.width / 4), rows = Math.ceil(box.depth / 4), ground = new Uint16Array(cols * rows);
    let low = Infinity, top = -Infinity;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const y = high(...box.at((i + 0.5) / cols, (j + 0.5) / rows)) - sink;
      ground[j * cols + i] = T.DataUtils.toHalfFloat(y);
      low = Math.min(low, y);
      top = Math.max(top, y + height);
    }
    const floor = new T.DataTexture(ground, cols, rows, T.RedFormat, T.HalfFloatType);
    floor.minFilter = floor.magFilter = T.LinearFilter;
    floor.needsUpdate = true;
    const seen = volume(wide, deep), bounce = volume(wide / 2, deep / 2);
    const picture = new T.WebGLRenderTarget(tile[0] * across, tile[1] * views / across, {
      minFilter: T.LinearFilter, magFilter: T.LinearFilter,
      depthTexture: new T.DepthTexture(tile[0] * across, tile[1] * views / across, T.UnsignedShortType) });
    Object.assign(picture.depthTexture, { compareFunction: T.LessEqualCompare, minFilter: T.LinearFilter, magFilter: T.LinearFilter });

    // Fences hide little. The crowns seen from above stand for the trees, whose upright planes
    // would add a third of the draw calls.
    const originals = new Map(), plain = new Map(), hidden = [sky];
    scene.traverse((mesh) => {
      if (!mesh.isMesh || mesh === sky) return;
      const m = mesh.material;
      if (m.isShaderMaterial || (m.alphaTest && m.name !== "canopy")) {
        if (mesh.visible) hidden.push(mesh);
        return;
      }
      originals.set(mesh, m);
      if (!plain.has(m)) plain.set(m, reflecting(m, sun));
    });
    const hide = (yes) => { for (const mesh of hidden) mesh.visible = !yes; };
    const corners = [];
    for (const u of [0, 1]) for (const v of [0, 1]) for (const y of [low, top]) {
      const [x, z] = box.at(u, v);
      corners.push(new T.Vector3(x, y, z));
    }
    const long = new T.Vector3(box.c, 0, box.s), all = directions();
    const camera = new T.Camera(), screen = new T.Mesh(fill), slice = new T.Scene();
    screen.frustumCulled = false;
    slice.add(screen);
    const passes = [[seen, gather(box, floor, true)], [bounce, gather(box, floor, false)]];
    const autoClear = renderer.autoClear, clearAlpha = renderer.getClearAlpha();
    let late = false, start = 0;
    for (let b = 0; b < batches; b++) {
      const towards = all.slice(b * views, (b + 1) * views), eyes = [];
      hide(true);
      for (const [mesh, m] of originals) mesh.material = plain.get(m);
      picture.scissorTest = true;
      renderer.autoClear = true;
      towards.forEach((d, i) => {
        if (late) return;
        const eye = viewpoint(d, corners, long);
        const spot = [(i % across) * tile[0], Math.floor(i / across) * tile[1], ...tile];
        picture.viewport.set(...spot);
        picture.scissor.set(...spot);
        renderer.setRenderTarget(picture);
        renderer.render(scene, eye);
        eyes.push(new T.Matrix4().multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse));
        if (!b && (i === 0 || i === 4)) {
          // Reading a pixel waits for the drawing to end.
          renderer.readRenderTargetPixels(picture, 0, 0, 1, 1, new Uint8Array(4));
          if (i) late = performance.now() - start > AP.ambient.patience;
          else start = performance.now();
        }
      });
      for (const [mesh, m] of originals) mesh.material = m;
      hide(false);
      if (late) break;
      renderer.autoClear = false;
      for (const [target, material] of passes) {
        const u = material.uniforms;
        Object.assign(u.depths, { value: picture.depthTexture });
        Object.assign(u.colours, { value: picture.texture });
        Object.assign(u.eyes, { value: eyes });
        Object.assign(u.towards, { value: towards });
        screen.material = material;
        for (let k = 0; k < layers; k++) {
          u.level.value = height * (k / (layers - 1)) ** 2;
          renderer.setRenderTarget(target, k);
          // The game's canvas is opaque, and an opaque clear would fill the sums before they start.
          if (!b) {
            renderer.setClearAlpha(0);
            renderer.clear(true, false, false);
            renderer.setClearAlpha(clearAlpha);
          }
          renderer.render(slice, camera);
        }
      }
      renderer.setRenderTarget(null);
      renderer.autoClear = autoClear;
      await rest?.();
    }
    for (const m of plain.values()) m.dispose();
    for (const [, material] of passes) material.dispose();
    picture.depthTexture.dispose();
    picture.dispose();
    if (late) {
      renderer.setRenderTarget(null);
      renderer.autoClear = autoClear;
      for (const thing of [seen, bounce, floor]) thing.dispose();
      return null;
    }
    const open = volume(wide, deep), cleaning = clean(seen.texture);
    screen.material = cleaning;
    for (let k = 0; k < layers; k++) {
      cleaning.uniforms.level.value = k;
      renderer.setRenderTarget(open, k);
      renderer.render(slice, camera);
    }
    renderer.setRenderTarget(null);
    seen.dispose();
    cleaning.dispose();

    const amount = { value: 1 }, uniforms = { skyVolume: { value: open.texture }, glowVolume: { value: bounce.texture },
      floorMap: { value: floor }, ambientAmount: amount };
    for (const m of new Set(originals.values())) if (!m.alphaTest) receive(m, uniforms, box);
    return { amount, box };
  }
  // The sun's part of the light is the one that its shadows take away. This replaces the rest.
  function receive(material, uniforms, box) {
    const own = material.onBeforeCompile, n = (v) => v.toFixed(8);
    material.onBeforeCompile = (shader) => {
      own.call(material, shader);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = "attribute vec3 facing; varying vec3 facingOut; varying highp vec3 worldAt;\n" + shader.vertexShader
        .replace("#include <project_vertex>", `#include <project_vertex>
          facingOut = facing;
          worldAt = (modelMatrix*vec4(transformed,1.)).xyz;`);
      shader.fragmentShader = `uniform highp sampler3D skyVolume, glowVolume; uniform highp sampler2D floorMap;
        uniform float ambientAmount; varying vec3 facingOut; varying highp vec3 worldAt;
        ` + shader.fragmentShader.replace("#include <opaque_fragment>", `
          if (ambientAmount > 0.) {
            vec3 side = normalize(gl_FrontFacing ? facingOut : -facingOut);
            // Read in front of the surface, clear of the dark inside of the walls.
            highp vec3 spot = worldAt+side*vec3(1.1,.3,1.1);
            highp vec2 plan = vec2(dot(spot.xz,vec2(${n(box.c)},${n(box.s)}))-(${n(box.left)}),
              dot(spot.xz,vec2(${n(-box.s)},${n(box.c)}))-(${n(box.top)}))/vec2(${n(box.width)},${n(box.depth)});
            float rise = (spot.y-texture2D(floorMap,plan).r)/${height}.;
            vec2 rim = abs(plan-.5)*vec2(${n(box.width)},${n(box.depth)});
            float inside = ambientAmount*(1.-smoothstep(.8,1.,rise))*
              smoothstep(0.,25.,min(${n(box.width / 2)}-rim.x,${n(box.depth / 2)}-rim.y));
            if (inside > 0.) {
              vec3 cell = vec3(plan,(sqrt(max(rise,0.))*${layers - 1}.+.5)/${layers}.);
              vec4 seen = texture(skyVolume,cell), glow = texture(glowVolume,cell);
              float open = .5+.5*side.y, sky = clamp(.5*seen.a+dot(seen.xyz*2.-1.,side),.04,1.);
              vec3 back = (glow.rgb+.01*vec3(.4,.37,.32))/(glow.a+.01), sunny = shadeAmount*vec3(1.,.94,.76);
              float weather = .8+.43*shadeAmount;
              // Light that bounces twice or more loses colour, and corners look right a little darker.
              back = mix(vec3(dot(back,vec3(.3,.6,.1))),back,.7)*mix(.62,1.,sky/max(open,.1));
              vec3 light = sky*(1.-sunny)+(1.-sky)*back*weather, usual = open*(1.-sunny)+(1.-open)*vec3(.4,.37,.32)*weather;
              light = max(usual*pow(light/usual,vec3(1.1+.8*shadeAmount)),usual*.3);
              outgoingLight *= 1.+inside*(light-usual)/(1.-sunny*shade);
            }
          }
          #include <opaque_fragment>`);
    };
  }
  AP.ambient = Object.assign(ambient, { patience: 600, directions, frame, viewpoint });
})(AP);
