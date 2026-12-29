(function (global) {
  "use strict";
  const T = THREE,
    { clamp, lerp, mod } = AP,
    V = T.Vector3,
    pi = Math.PI;
  let seed = 44521;
  function rand() {
    return (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296;
  }
  function pick(a) {
    return a[Math.floor(rand() * a.length)];
  }
  const add = (a, b) => a.map((v, i) => v + b[i]),
    // A skew bridge can follow the street through the barrel while
    // retaining a different surveyed bearing across the river.
    at = (p, r = 0, h = 0, f = 0) => [p.x + (p.rx ?? -p.dz)*r + p.dx*f, p.y+h, p.z + (p.rz ?? p.dx)*r + p.dz*f];
  function adj(p, r = 0, h = 0, f = 0) {
    const [x, y, z] = at(p, r, h, f);
    return { ...p, x, y, z };
  }
  function tex(w, h, paint, repeat = true) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    paint(ctx, w, h);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
    return t;
  }
  function grit(ctx, w, h, n) {
    const img = ctx.getImageData(0, 0, w, h),
      a = img.data;
    for (let i = 0; i < a.length; i += 4) {
      let d = (rand() + rand() - 1) * n;
      a[i] += d;
      a[i + 1] += d;
      a[i + 2] += d;
    }
    ctx.putImageData(img, 0, 0);
  }
  function stone(c, w, h, base = "#ddc7a6", scale = 32) {
    c.fillStyle = base;
    c.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += scale) {
      for (let x = -(Math.floor(y / scale) % 2) * scale; x < w; ) {
        let dx = scale * (rand() > 0.72 ? 3 : 2);
        c.fillStyle =
          rand() < 0.48
            ? "rgba(75,54,34," + rand() * 0.16 + ")"
            : "rgba(255,251,231," + rand() * 0.28 + ")";
        c.fillRect(x, y, dx, scale);
        c.fillStyle = "#59443231";
        c.fillRect(x, y, dx, 1.3);
        c.fillRect(x, y, 1.1, scale);
        c.fillStyle = "#ffffe836";
        c.fillRect(x, y + scale - 1, dx, 1);
        x += dx;
      }
    }
  }
  function facade(i) {
    return tex(512, 512, (c, w, h) => {
      stone(c, w, h, ["#ead8bc", "#e3c3a1", "#d8cbb8", "#e5cdb2", "#f4e5cf"][i], i === 4 ? 32 : 16);
      // UV repeats span two bays and two floors. Keep the church stone bare.
      if (i < 4) for (const x of [128,384]) for (const y of [128,384]) {
        c.fillStyle = "#392e274a";
        c.fillRect(x-48,y-66,106,153);
        c.fillStyle = "#eee1cb";
        c.fillRect(x-43,y-68,86,139);
        c.fillStyle = x===y ? "#44474a" : "#605852";
        c.fillRect(x-35,y-59,70,120);
        c.fillStyle = "#c2ac94";
        c.fillRect(x-2,y-59,4,120);
        c.fillRect(x-35,y-19,70,4);
        const shutter = ["#4c5449","#674d3e","#56544e","#475448"][i];
        for (const side of [-1,1]) {
          const left = x + (x===y && i%2 ? 18 : 59)*side - 16;
          c.fillStyle = shutter;
          c.fillRect(left,y-60,32,122);
          c.fillStyle = "#201d192e";
          for (let j=-54;j<60;j+=6) c.fillRect(left+3,y+j,26,2);
        }
        c.fillStyle = "#f4e3cd";
        c.fillRect(x-52,y+66,104,10);
      }
      grit(c, w, h, 26);
    });
  }
  function banner(text, bg, fg, wide = 3.3) {
    return tex(1024, 256, (c, w, h) => {
      c.fillStyle = bg;
      c.fillRect(0, 0, w, h);
      c.fillStyle = fg;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.font = "italic 900 " + Math.round((144 * wide) / 3.3) + "px Race, sans-serif";
      c.fillText(text, 512, 122, 860);
      for (let i = 0; i < 3; i++) {
        c.fillStyle = ["#159466", "#faf8ed", "#f2281f"][i];
        c.fillRect(341 * i, 241, 342, 15);
      }
    });
  }
  function materials() {
    let m = {};
    const mk = (key, map = null, opts = {}) =>
      (m[key] = new T.MeshBasicMaterial({ name: key, side: T.DoubleSide, vertexColors: true, map, ...opts }));
    mk("plain");
    AP.trees.materials(mk);
    mk(
      "stone",
      tex(512, 512, (c, w, h) => {
        stone(c, w, h, "#dbcaaf");
        grit(c, w, h, 29);
      }),
    );
    // Cool, porous travertine on Piazza Arringo. Keep the stream used
    // for the other facades and the distribution of trees unchanged.
    const saved = seed;
    seed = 16433;
    mk("travertine", tex(512,512,(c,w,h) => {
      stone(c,w,h,"#e1d9c9",32);
      for (let i=0;i<12000;i++) {
        const x=rand()*w, y=rand()*h;
        c.fillStyle = i%3 ? "#54432f25" : "#fffceb50";
        c.fillRect(x,y,1+rand()*5,0.6+rand());
      }
      grit(c,w,h,34);
    }));
    seed = saved;
    for (let k = 0; k < 5; k++) mk("wall" + k, facade(k));
    // Reclaimed pantiles. Shade the curved barrel independently of the
    // patches of pale lime, fired clay and darkened joints in each course.
    mk("coppi", tex(256, 256, (c,w,h) => {
      for (let x=0;x<w;x+=16) {
        const curve=c.createLinearGradient(x,0,x+16,0);
        curve.addColorStop(0,"#35271fa3");
        curve.addColorStop(0.32,"#fff9e536");
        curve.addColorStop(0.6,"#fff8ea03");
        curve.addColorStop(1,"#412d2482");
        for (let y=0;y<h;y+=32) {
          c.fillStyle=pick(["#e9c2a8","#cda992","#d39b80","#bc9b8e","#cbb6a5","#edd2bd"]);
          c.fillRect(x,y,16,32);
          c.fillStyle="#543a3380";
          c.fillRect(x,y,16,2);
        }
        c.fillStyle=curve;
        c.fillRect(x,0,16,h);
      }
      grit(c,w,h,49);
    }));
    mk(
      "strada",
      tex(256, 256, (c, w, h) => {
        c.fillStyle = "#817e7a";
        c.fillRect(0, 0, w, h);
        grit(c, w, h, 43);
      }),
    );
    mk(
      "lastricato",
      tex(512, 512, (c, w, h) => {
        stone(c, w, h, "#dfd1bd", 32);
        for (let i of [0, 256]) {
          c.fillStyle = "#aa957c";
          c.fillRect(i, 0, 9, h);
          c.fillRect(0, i, w, 9);
          c.fillStyle = "#f8edd9";
          c.fillRect(i + 2, 0, 5, h);
          c.fillRect(0, i + 2, w, 5);
        }
        grit(c, w, h, 27);
      }),
    );
    mk(
      "tarmac",
      tex(1024, 1024, (c, w, h) => {
        c.fillStyle = "#55585b";
        c.fillRect(0, 0, w, h);
        for (let i = 0; i < 4000; i++) {
          let x = rand() * w;
          c.fillStyle = rand() < 0.6 ? "#00000004" : "#ffffff03";
          c.fillRect(x, rand() * h, rand() * 3, rand() * 98);
        }
        for (let x of [351, 508, 673]) {
          let g = c.createLinearGradient(x - 115, 0, x + 115, 0);
          g.addColorStop(0, "#171a1f00");
          g.addColorStop(0.5, x===508 ? "#0c111808" : "#0c11181c");
          g.addColorStop(1, "#171a1f00");
          c.fillStyle = g;
          c.fillRect(x - 115, 0, 230, h);
        }
        for (let x of [0, w]) {
          let g = c.createLinearGradient(x, 0, x === 0 ? 130 : w - 130, 0);
          g.addColorStop(0, "#090d1660");
          g.addColorStop(1, "#0c121800");
          c.fillStyle = g;
          c.fillRect(Math.min(x, w - 130), 0, 130, h);
        }
        grit(c, w, h, 21);
      }),
    );
    // The modelled city (model.js) tints these near-white surfaces with the surveyed colours.
    mk(
      "intonaco",
      tex(256, 256, (c, w, h) => {
        c.fillStyle = "#f4f0e9";
        c.fillRect(0, 0, w, h);
        for (let i = 0; i < 46; i++) {
          c.fillStyle = rand() < 0.5 ? "rgba(96,84,70," + rand() * 0.07 + ")" : "rgba(255,255,255," + rand() * 0.2 + ")";
          c.fillRect(rand() * w - 40, rand() * h - 30, 30 + rand() * 90, 20 + rand() * 70);
        }
        grit(c, w, h, 15);
      }),
    );
    mk(
      "rubble",
      tex(512, 512, (c, w, h) => {
        stone(c, w, h, "#f3efe6", 16);
        grit(c, w, h, 34);
      }),
    );
    mk(
      "brick",
      tex(256, 256, (c, w, h) => {
        c.fillStyle = "#f7efe6";
        c.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 12)
          for (let x = -((y / 12) % 2) * 20; x < w; x += 40) {
            c.fillStyle = "rgba(" + (rand() < 0.5 ? "70,30,16," : "255,236,214,") + rand() * 0.3 + ")";
            c.fillRect(x + 1.5, y + 1.5, 37, 9);
          }
        grit(c, w, h, 22);
      }),
    );
    mk(
      "serranda",
      tex(64, 256, (c, w, h) => {
        c.fillStyle = "#f2f2f0";
        c.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 16) {
          c.fillStyle = "#00000052";
          c.fillRect(0, y, w, 3);
          c.fillStyle = "#ffffff80";
          c.fillRect(0, y + 3, w, 2);
        }
      }),
    );
    // Railings and window grilles: upright bars on a see-through quad.
    mk(
      "grille",
      tex(64, 64, (c) => {
        c.fillStyle = "#ffffff";
        for (let x = 2; x < 64; x += 8) c.fillRect(x, 0, 3, 64);
      }),
      { alphaTest: 0.4 },
    );
    // Shared texture for the first line of protection. The three rows repeat
    // longitudinally, independently of the shape of the road section.
    const scenerySeed=seed;
    seed=705;
    mk("barriers",tex(512,768,(c,w,h)=>{
      const rect=(color,x,y,a,b)=>{c.fillStyle=color;c.fillRect(x,y,a,b);};
      const bolt=(x,y,r)=>{
        for(const [dy,col] of [[2,"#242b32"],[0,"#677079"],[-1,"#e7e8e4"]]) {
          c.fillStyle=col;
          c.beginPath();
          c.arc(x,y+dy,r,0,2*pi);
          c.fill();
        }
      };
      // Cast segments with shutter joints, lifting holes and scuffed toes.
      rect("#cbc9c3",0,0,w,256);
      for(let j=0;j<800;j++)
        rect("#4d4a410b",rand()*w,rand()*256,rand()*22,rand()*9);
      rect("#ece9e1",0,0,w,10);
      rect("#939390",0,195,w,4);
      rect("#787978",0,199,w,57);
      rect("#434444",0,232,w,24);
      rect("#5d5955",0,0,4,256);
      rect("#f3f0e5",4,0,2,236);
      for(const x of [51,461]) for(const y of [42,163]) bolt(x,y,5);
      // Three corrugated galvanised rails with overlapping plates.
      rect("#303339",0,256,w,256);
      for(let y=260;y<490;y+=79) {
        const g=c.createLinearGradient(0,y,0,y+76);
        for(const [v,col] of [[0,"#fafafa"],[0.15,"#c0c6c9"],[0.42,"#707980"],
          [0.51,"#535960"],[0.73,"#c5cacc"],[0.85,"#e4e6e5"],[1,"#62696d"]]) g.addColorStop(v,col);
        rect(g,0,y,w,76);
        rect("#42494c",15,y,3,76);
        for(const x of [8,31,264]) for(const k of [14,61]) bolt(x,y+k,3.8);
      }
      // Strapped deformable blocks. Tint the pale shell per module.
      rect("#f8f7f1",0,512,w,256);
      for(const x of [0,256]) {
        rect("#686b70",x,512,6,256);
        rect("#ceccc4",x+6,512,7,256);
        for(const y of [550,684]) {
          rect("#35373b",x,y,256,14);
          rect("#73777b",x,y,256,2);
          rect("#11141b",x,y+12,256,3);
        }
        for(const i of [35,195]) rect("#b5b4b1",x+i,572,20,7);
      }
      rect("#2c2d30",0,737,w,31);
      for(let i=0;i<510;i++) rect("#070a0e10",rand()*w,Math.floor(rand()*3)*256+110+rand()*105,rand()*88,1+rand()*4);
      grit(c,w,h,16);
    }));
    seed=scenerySeed;
    mk("braking",tex(256,384,(c,w)=>{
      c.font="900 112px Arial";
      c.textAlign="center";
      for(let j=0;j<3;j++) {
        c.fillStyle="#101416";c.fillRect(0,128*j,w,128);
        c.fillStyle="#fffcf1";c.fillRect(6,128*j+6,w-12,116);
        c.fillStyle="#101416";c.fillText(String(150-50*j),w/2,128*j+103,w-28);
      }
    },false));
    mk("wallAd", banner("CENTO TORRI", "#131c2a", "#fbfbf7", 3.3));
    mk("redAd", banner("ASCOLI GP", "#e82622", "#ffffff", 3.7));
    mk("gantry", banner("ASCOLI GP", "#111722", "#ffffff", 4.5));
    mk("pitStart",tex(256,256,(c,w,h)=>{
      c.fillStyle="#22272c";
      c.fillRect(0,0,w,h);
      for(const [r,color] of [[121,"#ec3026"],[98,"#fff"]]) {
        c.fillStyle=color;
        c.beginPath();
        c.arc(128,128,r,0,2*pi);
        c.fill();
      }
      c.font="900 123px Arial";
      c.textAlign="center";
      c.fillStyle="#101015";
      c.fillText("60",128,172);
    },false));
    mk("pitEnd", banner("END 60", "#06834c", "#fff", 1.8));
    mk("drs", tex(512,256,(c,w,h) => {
      c.fillStyle = "#fff";
      c.fillRect(0,0,w,h);
      c.fillStyle = "#080808";
      c.textBaseline = "middle";
      c.textAlign = "center";
      c.font = "900 194px Arial, sans-serif";
      c.fillText("DRS",w/2,h*0.55,w-40);
    },false));
    for (const { id, team } of AP.grid)
      mk("bay" + id, banner(team.name.toUpperCase() + "  /  " + (id%2 ? "B" : "A"), team.color,
        team.color === "#ffcb16" || team.color === "#f7f5ea" ? "#101116" : "#fff"));
    mk(
      "chev",
      tex(256, 256, (c) => {
        c.fillStyle = "#131b25";
        c.fillRect(0, 0, 256, 256);
        c.fillStyle = "#ffde33";
        c.beginPath();
        [
          [20, 18],
          [107, 18],
          [223, 128],
          [107, 238],
          [20, 238],
          [134, 128],
        ].forEach((p) => c.lineTo(...p));
        c.fill();
      }),
    );
    mk(
      "mesh",
      tex(256, 256, (c) => {
        c.fillStyle="#343a40";
        for(const y of [0,12,239,252]) c.fillRect(0,y,256,4);
        c.strokeStyle = "#363e48ab";
        c.lineWidth = 2;
        for (let i = -256; i < 512; i += 32) {
          c.beginPath();
          c.moveTo(i, 0);
          c.lineTo(i + 256, 256);
          c.moveTo(i, 0);
          c.lineTo(i - 256, 256);
          c.stroke();
        }
      }),
      { alphaTest: 0.39 },
    );
    mk(
      "check",
      tex(128, 128, (c) => {
        c.fillStyle = "#fafaf4";
        c.fillRect(0, 0, 128, 128);
        c.fillStyle = "#15171c";
        c.fillRect(0, 0, 64, 64);
        c.fillRect(64, 64, 64, 64);
      }),
    );
    mk(
      "garage",
      tex(512, 256, (c) => {
        c.fillStyle = "#373c43";
        c.fillRect(0, 0, 512, 256);
        c.fillStyle = "#a6adb0";
        c.fillRect(0, 0, 25, 256);
        c.fillRect(0, 0, 512, 22);
        c.fillStyle = "#141823";
        c.fillRect(37, 34, 446, 222);
        c.fillStyle = "#d5dad9";
        c.fillRect(65, 49, 386, 5);
        // Work lights, timing monitors, rolling cabinets and spare wheels.
        for (let j=0;j<4;j++) {
          const x=124+j*68;
          c.fillStyle="#465060";
          c.fillRect(x,88,64,47);
          c.fillStyle="#182434";
          c.fillRect(x+3,91,58,40);
          for (let row=0;row<6;row++) {
            c.fillStyle=["#81e4b7","#e8bc5e","#f4f6fa"][(j+row)%3];
            c.fillRect(x+8,95+row*6,7,2);
            c.fillRect(x+19,95+row*6,14+(j*9+row*4)%22,2);
          }
          c.fillStyle="#697080";
          c.fillRect(x,156,65,66);
          c.fillStyle="#d0d5da";
          c.fillRect(x-1,151,68,5);
          c.fillStyle="#363e49";
          for (let row=0;row<5;row++) c.fillRect(x+4,161+row*12,56,8);
          for (const k of [3,53]) c.fillRect(x+k,222,9,10);
        }
        for(const x of [51,405]) for(let row=0;row<4;row++) {
          const y=114+row*30;
          c.fillStyle="#34373d";
          c.fillRect(x,y,61,28);
          c.fillStyle="#20232b";
          c.fillRect(x+4,y+1,49,26);
          c.fillStyle=x===51?"#d43431":"#e6e1d6";
          c.fillRect(x+8,y+3,4,22);
        }
      }),
    );
    AP.sector.materials(mk);
    return m;
  }
  function section(name, all, m, x, z) {
    const key = name + "_" + Math.floor(x / 230) + "_" + Math.floor(z / 230);
    let b = all.get(key);
    if (!b) {
      b = { pos: [], uv: [], col: [], ind: [], mat: m[name] };
      all.set(key, b);
    }
    return b;
  }
  function batches(m) {
    const all = new Map();
    let col = new T.Color();
    function push(name, pts, color, shade, uv, inds) {
      const b = section(name, all, m, pts[0][0], pts[0][2]);
      let i = b.pos.length / 3;
      col.set(color).multiplyScalar(shade);
      for (let j = 0; j < pts.length; j++) {
        let p = pts[j];
        b.pos.push(p[0], p[1], p[2]);
        b.col.push(col.r, col.g, col.b);
        b.uv.push(uv[2 * j], uv[2 * j + 1]);
      }
      for (let j of inds) b.ind.push(i + j);
    }
    function quad(name, a, b, c, d, color = 0xffffff, shade = 1, u = 1, v = 1, off = 0) {
      push(name, [a, b, c, d], color, shade, [off, 0, off + u, 0, off + u, v, off, v], [0, 1, 2, 0, 2, 3]);
    }
    function box(p, width, height, length, color, name = "plain", shade = 1) {
      let r = width / 2,
        l = length / 2;
      const a = at(p, -r, 0, -l),
        b = at(p, r, 0, -l),
        c = at(p, r, 0, l),
        d = at(p, -r, 0, l),
        v = [0, height, 0],
        A = add(a, v),
        B = add(b, v),
        C = add(c, v),
        D = add(d, v);
      const masonry = name === "stone" || name === "travertine";
      const u = masonry ? width / 6 : 1,
        t = masonry ? length / 6 : 1,
        h = masonry ? height / 6 : 1;
      quad(name, a, b, B, A, color, shade * 0.82, u, h);
      quad(name, c, d, D, C, color, shade * 0.74, u, h);
      quad(name, d, a, A, D, color, shade * 0.57, t, h);
      quad(name, b, c, C, B, color, shade * 0.91, t, h);
      quad("plain", A, B, C, D, color, shade);
    }
    function flush(sc) {
      for (let b of all.values()) {
        let g = new T.BufferGeometry();
        g.setAttribute("position", new T.Float32BufferAttribute(b.pos, 3));
        g.setAttribute("uv", new T.Float32BufferAttribute(b.uv, 2));
        g.setAttribute("color", new T.Float32BufferAttribute(b.col, 3));
        g.setIndex(b.ind);
        g.computeBoundingSphere();
        let mesh = new T.Mesh(g, b.mat);
        mesh.userData.chunk = true;
        sc.add(mesh);
      }
      all.clear();
    }
    return { quad, push, box, flush };
  }
  AP.geometry = { rand, pick, add, at, adj, tex, materials, batches };
})(globalThis);
