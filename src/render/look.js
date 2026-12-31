// Colour grading and the two city surfaces with a shader of their own: the lap's asphalt and
// the lit windows. Each costs a few operations per pixel and no extra draw call.
(function (AP) {
  "use strict";
  const T = THREE, { clamp, lerp, smooth } = AP;

  // Contrast, saturation and split of the tones: positive warms the lights and cools the shade.
  const grades = { clear: [0.24, 0.97, 0.05], rain: [0.16, 0.88, -0.05], sunset: [0.22, 0.95, 0.13] };
  // One array shared by every material. Three.js clones other uniform types and keeps this one.
  const grading = new Float32Array(grades.clear);
  const grade = (warm, clouds) => grading.forEach((_, i) => {
    grading[i] = warm ? grades.sunset[i] : lerp(grades.clear[i], grades.rain[i], clouds);
  });
  T.ShaderChunk.tonemapping_pars_fragment = T.ShaderChunk.tonemapping_pars_fragment.replace(
    "vec3 CustomToneMapping( vec3 color ) { return color; }", `
    uniform vec3 grading;
    vec3 CustomToneMapping(vec3 color) {
      float light = dot(color,vec3(.2126,.7152,.0722));
      color = max(mix(vec3(light),color,grading.y),0.);
      color *= 1. + grading.z*(smoothstep(0.,.7,light)-.4)*vec3(1.,.12,-1.);
      // Bend an approximate display curve: soften the highlights, then deepen the middle.
      vec3 p = sqrt(color);
      p = mix(p,1.-.2*exp(-(p-.8)*5.),step(.8,p));
      p = mix(p,p*p*(3.-2.*p),grading.x);
      return p*p;
    }`);
  for (const { uniforms } of Object.values(T.ShaderLib)) uniforms.grading = { value: grading };

  // Vertex colours never reach 2. Whole multiples of 2 in the red channel mark a pane that lights
  // up in the evening, dim to bright, and the rest is still its daytime colour.
  const lamp = 4;
  function evening(material) {
    const dusk = { value: 0 };
    material.userData.dusk = dusk;
    material.userData.lanterns = [];
    material.customProgramCacheKey = () => "evening";
    material.onBeforeCompile = (shader) => {
      shader.uniforms.dusk = dusk;
      shader.fragmentShader = "uniform float dusk;\n" + shader.fragmentShader
        .replace("#include <color_fragment>", `
          vec3 tint = vColor;
          float lit = floor((tint.r+.25)*.5);
          tint.r -= 2.*lit;
          diffuseColor.rgb *= tint;`)
        // Between the shade of the buildings, which must not dim it, and the final colour.
        .replace("#include <tonemapping_fragment>", `
          gl_FragColor.rgb = mix(gl_FragColor.rgb,vec3(1.,.5+.04*lit,.1+.035*lit)*(.45+.18*lit),dusk*min(lit,1.));
          #include <tonemapping_fragment>`);
    };
  }
  // 0 for a dark window, or 1 to 3. The same panes light up on every visit.
  function glow(x, y, z) {
    const n = Math.sin(Math.round(x * 4) * 12.9898 + Math.round(y * 4) * 78.233 + Math.round(z * 4) * 37.719) * 43758.5453;
    const h = n - Math.floor(n);
    return h < 0.3 ? 1 + Math.floor((h / 0.3) * 3) : 0;
  }
  // A lamp has several faces and needs one halo.
  function lantern(list, x, y, z) {
    if (!list.some((p) => Math.abs(p[0] - x) + Math.abs(p[1] - y) + Math.abs(p[2] - z) < 1.1)) list.push([x, y, z]);
  }

  // Rubber, wear and joints of the whole lap in one map: distance along, position across.
  // R rubber, G lighter or darker than average, B tar.
  const along = 2048, across = 256;
  function wearMap(tr) {
    const cells = new Float32Array(65536);
    let seed = 6091;
    for (let i = 0; i < cells.length; i++) cells[i] = (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296;
    // Value noise, periodic every 256 cells on both axes.
    const noise = (x, y) => {
      const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
      const at = (a, b) => cells[(a & 255) * 256 + (b & 255)];
      return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
    };
    const n = tr.n, line = AP.racingLine(tr), speed = AP.limits(tr, false);
    // Tyres leave rubber where they brake and where they corner hard.
    const work = tr.nodes.map((p, i) => Math.max(
      clamp((speed[i] ** 2 - speed[(i + 1) % n] ** 2) / (2 * 13.2 * tr.ds), 0, 1),
      0.8 * Math.min(1, (Math.abs(p.k) * speed[i] ** 2) / 18)));
    const load = work.map((_, i) => {
      let sum = 0;
      for (let j = -8; j <= 8; j++) sum += work[(i + j + n) % n];
      return 0.55 + 0.5 * (sum / 17);
    });
    const data = new Uint8Array(along * across * 4), byte = (v) => Math.round(255 * clamp(v, 0, 1));
    for (let i = 0; i < along; i++) {
      // Whole noise periods around the lap leave no seam at the start line.
      const turn = (i + 0.5) / along, s = turn * tr.L, k = turn * n, a = Math.floor(k) % n, b = (a + 1) % n, f = k - Math.floor(k);
      const width = lerp(tr.nodes[a].w, tr.nodes[b].w, f), centre = lerp(line[a], line[b], f), laid = lerp(load[a], load[b], f);
      const long = turn * 256, sway = (noise(long * 5, 3) - 0.5) * 0.16;
      for (let j = 0; j < across; j++) {
        const x = (((j + 0.5) / across) * 2 - 1) * width, d = x - centre;
        const wheels = Math.exp(-(((Math.abs(d) - 0.8) / 0.42) ** 2)), band = Math.exp(-((d / 1.75) ** 2));
        const streaks = 0.6 * noise(d * 5 + 90, long * 1) + 0.4 * noise(d * 12 + 40, long * 3);
        const rubber = laid * (0.55 * band + 0.8 * wheels * (0.35 + 1.15 * streaks));
        const dust = smooth((Math.abs(d) - 1.7) / 2.5) * (0.5 + 0.5 * noise(x * 0.8 + 7, long * 8));
        const patch = noise(x * 0.16 + 60, long * 1) - 0.5 + 0.6 * (noise(x * 0.7 + 20, long * 6) - 0.5);
        const edge = Math.max(0, 1 - (width - Math.abs(x)) / 1.1);
        const joint = Math.max(0, 1 - Math.abs(x - 0.35 - sway) / (width / across * 1.4)) * (0.35 + 0.6 * noise(long * 9, 11));
        const o = (j * along + i) * 4;
        data[o] = byte(rubber);
        data[o + 1] = byte(0.5 + 0.5 * patch + 0.34 * dust * (1 - edge) - 0.26 * edge * edge);
        data[o + 2] = byte(joint);
        data[o + 3] = 255;
      }
    }
    const map = new T.DataTexture(data, along, across);
    map.wrapS = T.RepeatWrapping;
    map.magFilter = T.LinearFilter;
    map.minFilter = T.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.anisotropy = 4;
    map.needsUpdate = true;
    return map;
  }
  // `roads` in circuit.js lays the lap's tile every 13 m from the start line and across the full
  // width, so its texture coordinates also find the place in the map. The pit lane and the
  // run-offs use negative ones and keep the plain tile.
  // Call after sunlight, whose `shade` the glare needs.
  function asphalt(material, tr) {
    const before = material.onBeforeCompile, amount = { value: 1 }, wear = { value: wearMap(tr) };
    material.customProgramCacheKey = () => "asphalt";
    material.onBeforeCompile = (shader) => {
      before.call(material, shader);
      Object.assign(shader.uniforms, { wearAmount: amount, wearMap: wear });
      shader.vertexShader = "varying highp vec3 roadAt;\n" + shader.vertexShader.replace("#include <project_vertex>",
        "#include <project_vertex>\nroadAt = (modelMatrix*vec4(transformed,1.)).xyz;");
      shader.fragmentShader = "uniform sampler2D wearMap; uniform float wearAmount; varying highp vec3 roadAt;\n" + shader.fragmentShader
        .replace("#include <map_fragment>", `
          #include <map_fragment>
          float rubber = 0., grain = 1.;
          if (wearAmount > 0.) {
            // The same tile again, about five times smaller, gives the chips up close.
            grain = clamp(texture2D(map,vMapUv*vec2(4.7,5.3)).g/.092,.5,1.7);
            float tar = 0.;
            if (vMapUv.y >= 0.) {
              vec3 worn = texture2D(wearMap,vec2(vMapUv.y*${(13 / tr.L).toFixed(9)},vMapUv.x)).rgb;
              rubber = worn.r;
              tar = worn.b;
              diffuseColor.rgb *= .5+worn.g*vec3(1.03,1.,.94);
            }
            diffuseColor.rgb *= mix(grain,1.,.6*rubber);
            diffuseColor.rgb = mix(diffuseColor.rgb,diffuse*vec3(.028,.029,.032),max(.8*rubber,.75*tar));
          }`)
        .replace("#include <opaque_fragment>", `
          if (wearAmount > 0.) {
            // Tarmac shines at a low angle: the sky, and towards the sun its glare. Rubber is smoother.
            vec3 eye = normalize(cameraPosition-roadAt);
            float low = 1.-max(eye.y,0.);
            low *= low;
            outgoingLight += diffuse*vec3(.5,.6,.74)*low*low*mix(.05,.13,rubber);
            float glare = max(normalize(eye+vec3(.458,.855,-.244)).y,0.);
            glare *= glare; glare *= glare; glare *= glare;
            outgoingLight += diffuse*vec3(1.,.9,.74)*grain*glare*min(shadeAmount*2.,1.)*(1.-shade)*mix(.02,.05,rubber);
          }
          #include <opaque_fragment>`);
    };
    return amount;
  }

  AP.look = { grade, grading, evening, glow, lamp, lantern, wearMap, asphalt };
})(AP);
