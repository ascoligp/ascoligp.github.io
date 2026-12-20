"""Project Street View photos onto the facades along a stretch of the lap, in Blender.

Run with the bpy module (Blender as a Python module), e.g.

    uv venv -p 3.13 .venv && uv pip install -p .venv bpy==5.3.1 numpy pillow
    .venv/bin/python tools/streetview/facades.py --tag step10 --tex even --render-from odd --render f

Method (projective texture mapping with visibility, the usual way street-level imagery
is baked onto city models):

1. Walls and flat roofs are extruded from the OSM footprints in public/geo/osm.json
   within --radius of the cameras; a ground surface follows the graded road height.
2. Each photo becomes a pinhole camera at its panorama position, --eye metres above the
   road, with its compass heading and horizontal field of view. A ray-cast depth map
   (mathutils BVHTree) tells which surface each pixel really sees.
3. Every facade texel (--density px per metre) is projected into the cameras that face
   it and see it unoccluded. Colours are blended with weights from facing angle,
   distance and distance from the image border; raising the weights to --sharpness makes
   the best view dominate while seams still fade.
4. The atlas is saved with a JSON map of each wall rectangle, and Cycles renders the
   textured block from the cameras listed in --render. Rendering from views that were
   left out of the texturing (--tex even --render-from odd) is a hold-out test of how
   natural the result looks.

Everything is written to modeling/facades (ignored by git). The inputs come from
modeling/streetview, which Google's terms keep out of anything published.
"""
import argparse, json, math, os, sys, time
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SV = os.path.join(ROOT, 'modeling', 'streetview')
OUT = os.path.join(ROOT, 'modeling', 'facades')


def parse_points(spec):
    out = []
    for part in spec.split(','):
        a, _, b = part.partition('-')
        out += list(range(int(a), int(b or a) + 1))
    return out


def blender_xyz(x, z, h):
    """Game metres [X east, Z south, height] to Blender [x east, y north, z up]."""
    return np.array([x, -z, h], dtype=np.float64)


class Cam:
    def __init__(self, p, v, view, eye, ground):
        self.id = f"{p['i']:03d}-{v}"
        self.point, self.view = p['i'], v
        self.img_path = os.path.join(SV, view['img'])
        w, h = (int(s) for s in view['size'].split('x'))
        self.W, self.H = w, h
        self.f = (w / 2) / math.tan(math.radians(view['fov']) / 2)
        x, z = p.get('pano_x', p['x']), p.get('pano_z', p['z'])
        self.C = blender_xyz(x, z, ground(x, -z) + eye)
        hd = math.radians(view['heading'])
        self.heading = view['heading']
        self.F = np.array([math.sin(hd), math.cos(hd), 0.0])
        self.R = np.array([math.cos(hd), -math.sin(hd), 0.0])
        self.U = np.array([0.0, 0.0, 1.0])
        self.date = p.get('date')
        self._img = None

    @property
    def img(self):
        if self._img is None:
            self._img = np.asarray(Image.open(self.img_path).convert('RGB'), dtype=np.float32) / 255
        return self._img

    def project(self, P):
        d = P - self.C
        zc = d @ self.F
        with np.errstate(divide='ignore', invalid='ignore'):
            u = self.W / 2 + self.f * (d @ self.R) / zc
            v = self.H / 2 - self.f * (d @ self.U) / zc
        return u, v, zc

    def depth_map(self, bvh, scale=2):
        """Distance to the first surface for every (scale x scale) block of pixels."""
        w, h = self.W // scale, self.H // scale
        D = np.full((h, w), np.inf, dtype=np.float32)
        from mathutils import Vector
        origin = Vector(self.C)
        for j in range(h):
            vy = ((j + 0.5) * scale - self.H / 2) / self.f
            for i in range(w):
                ux = ((i + 0.5) * scale - self.W / 2) / self.f
                d = self.F + ux * self.R - vy * self.U
                hit = bvh.ray_cast(origin, Vector(d / np.linalg.norm(d)), 400.0)
                if hit[0] is not None:
                    D[j, i] = hit[3]
        self.depth, self.dscale = D, scale
        return D


def bilinear(img, u, v):
    h, w, _ = img.shape
    u = np.clip(u - 0.5, 0, w - 1.001)
    v = np.clip(v - 0.5, 0, h - 1.001)
    i, j = u.astype(int), v.astype(int)
    a, b = (u - i)[:, None], (v - j)[:, None]
    return ((img[j, i] * (1 - a) + img[j, i + 1] * a) * (1 - b) +
            (img[j + 1, i] * (1 - a) + img[j + 1, i + 1] * a) * b)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--tag', default='', help='dataset under modeling/streetview')
    ap.add_argument('--points', default='all', help='sample indices like 62-69,0-4, or all')
    ap.add_argument('--views', default='f,fr,r,br,b,bl,l,fl', help='views used for texturing')
    ap.add_argument('--tex', default='all', choices=['all', 'even', 'odd'], help='panoramas used for texturing')
    ap.add_argument('--render', default='f', help='views to render the result from')
    ap.add_argument('--render-from', default='all', choices=['all', 'even', 'odd'])
    ap.add_argument('--radius', type=float, default=45.0)
    ap.add_argument('--eye', type=float, default=2.5, help='camera height above the road, m')
    ap.add_argument('--density', type=float, default=20.0, help='texels per metre')
    ap.add_argument('--sharpness', type=float, default=4.0)
    ap.add_argument('--samples', type=int, default=16)
    ap.add_argument('--name', default=None)
    a = ap.parse_args()
    name = a.name or '-'.join(x for x in (a.tag, a.points.replace(',', '_'), 'tex', a.tex, 'render', a.render_from) if x)
    out = os.path.join(OUT, name)
    os.makedirs(out, exist_ok=True)
    t0 = time.time()

    import bpy, bmesh
    from mathutils.bvhtree import BVHTree

    track = json.load(open(os.path.join(ROOT, 'public', 'geo', 'track.json')))
    osm = json.load(open(os.path.join(ROOT, 'public', 'geo', 'osm.json')))
    T = np.array(track['points'])  # [X, Z, h]
    TB = np.c_[T[:, 0], -T[:, 1]]  # Blender x, y

    def ground(x, y):
        """Graded road height, inverse-distance weighted over the 4 nearest lap samples."""
        d = np.hypot(TB[:, 0] - x, TB[:, 1] - y)
        k = np.argpartition(d, 4)[:4]
        w = 1 / (d[k] + 0.5)
        return float((T[k, 2] * w).sum() / w.sum())

    sv = os.path.join(SV, a.tag)
    data = json.load(open(os.path.join(sv, 'samples.json')))
    samples = {p['i']: p for p in data['points']}
    pts = [i for i in (sorted(samples) if a.points == 'all' else parse_points(a.points))
           if samples[i].get('views')]
    if a.points == 'all' and pts:  # order along the stretch, which may wrap past the line
        gaps = np.diff([samples[i]['s'] for i in pts] + [samples[pts[0]]['s'] + data['total']])
        start = (int(np.argmax(gaps)) + 1) % len(pts)
        pts = pts[start:] + pts[:start]
    keep = lambda rule, k: rule == 'all' or (k % 2 == 0) == (rule == 'even')
    tex_views, ren_views = a.views.split(','), a.render.split(',')
    cams, rcams = [], []
    for k, i in enumerate(pts):
        p = samples[i]
        for v, view in sorted(p['views'].items()):
            view = dict(view, img=os.path.join(a.tag, view['img']))
            if v in tex_views and keep(a.tex, k):
                cams.append(Cam(p, v, view, a.eye, ground))
            if v in ren_views and keep(a.render_from, k):
                rcams.append(Cam(p, v, view, a.eye, ground))
    if not cams:
        sys.exit('no camera views: run tools/streetview/fetch.py first')
    centres = np.array([c.C[:2] for c in cams + rcams])
    print(f'{len(cams)} texturing views, {len(rcams)} render views')

    # --- geometry -----------------------------------------------------------------
    walls, roofs, bverts, bpolys = [], [], [], []
    for bi, (height, kind, poly, nm) in enumerate(osm['buildings']):
        P = np.array([[x, -z] for x, z in poly], dtype=np.float64)
        if len(P) > 2 and np.allclose(P[0], P[-1]):
            P = P[:-1]
        if len(P) < 3:
            continue
        dmin = np.min(np.hypot(*(P[:, None, :] - centres[None]).transpose(2, 0, 1)))
        if dmin > a.radius:
            continue
        area = 0.5 * np.sum(P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1])
        if area < 0:
            P = P[::-1]  # counter-clockwise: outward normal of edge (dx, dy) is (dy, -dx)
        g = [ground(x, y) for x, y in P]
        bottom = min(g) - 1.0
        top = float(np.mean(g)) + height
        n = len(P)
        base = len(bverts)
        for x, y in P:
            bverts.append((x, y, bottom))
        for x, y in P:
            bverts.append((x, y, top))
        for e in range(n):
            A, B = P[e], P[(e + 1) % n]
            L = float(np.hypot(*(B - A)))
            if L < 0.3:
                continue
            Nrm = np.array([B[1] - A[1], -(B[0] - A[0]), 0.0]) / L
            walls.append(dict(b=bi, e=e, A=A, B=B, L=L, bottom=bottom, top=top, N=Nrm,
                              vi=(base + e, base + (e + 1) % n, base + n + (e + 1) % n, base + n + e)))
            bpolys.append(walls[-1]['vi'])
        roofs.append(tuple(range(base + n, base + 2 * n)))
        bpolys.append(roofs[-1])
    # ground grid around the stretch
    lo = np.array([v[:2] for v in bverts]).min(0) - 10
    hi = np.array([v[:2] for v in bverts]).max(0) + 10
    gx = np.arange(lo[0], hi[0] + 4, 4.0)
    gy = np.arange(lo[1], hi[1] + 4, 4.0)
    gbase = len(bverts)
    for y in gy:
        for x in gx:
            bverts.append((x, y, ground(x, y) - 0.05))
    gpolys = []
    for j in range(len(gy) - 1):
        for i in range(len(gx) - 1):
            q = gbase + j * len(gx) + i
            gpolys.append((q, q + 1, q + 1 + len(gx), q + len(gx)))
    bvh = BVHTree.FromPolygons(bverts, bpolys + gpolys)
    print(f'{len(roofs)} buildings, {len(walls)} walls, built in {time.time() - t0:.1f}s')

    # --- depth maps -----------------------------------------------------------------
    for c in cams:
        c.depth_map(bvh)
    print(f'depth maps in {time.time() - t0:.1f}s')

    # --- atlas layout: shelf packing, tallest first ----------------------------------
    dens, pad, AW = a.density, 2, 8192
    for w_ in walls:
        w_['w'] = max(2, int(round(w_['L'] * dens)))
        w_['h'] = max(2, int(round((w_['top'] - w_['bottom']) * dens)))
    order = sorted(range(len(walls)), key=lambda k: -walls[k]['h'])
    x = y = shelf = 0
    for k in order:
        w_ = walls[k]
        if x + w_['w'] + pad > AW:
            x, y, shelf = 0, y + shelf + pad, 0
        w_['x'], w_['y'] = x, y
        x += w_['w'] + pad
        shelf = max(shelf, w_['h'])
    AH = int(2 ** math.ceil(math.log2(y + shelf + pad)))
    acc = np.zeros((AH, AW, 3), np.float32)
    wsum = np.zeros((AH, AW), np.float32)
    best = np.zeros((AH, AW), np.float32)
    used = np.zeros(len(cams), np.int64)
    print(f'atlas {AW}x{AH}')

    # --- projection ----------------------------------------------------------------
    for w_ in walls:
        ii, jj = np.meshgrid(np.arange(w_['w']), np.arange(w_['h']))
        s = (ii.ravel() + 0.5) / w_['w']
        hz = w_['top'] - (jj.ravel() + 0.5) / w_['h'] * (w_['top'] - w_['bottom'])
        P = np.c_[w_['A'][0] + (w_['B'][0] - w_['A'][0]) * s, w_['A'][1] + (w_['B'][1] - w_['A'][1]) * s, hz]
        P += w_['N'] * 0.02
        C3 = np.zeros((len(P), 3), np.float32)
        W = np.zeros(len(P), np.float32)
        Bw = np.zeros(len(P), np.float32)
        for ci, c in enumerate(cams):
            to = c.C - P
            dist = np.linalg.norm(to, axis=1)
            cos = (to @ w_['N']) / dist
            if cos.max() < 0.12 or dist.min() > 80:
                continue
            u, v, zc = c.project(P)
            ok = (zc > 0.5) & (cos > 0.12) & (u >= 1) & (u < c.W - 1) & (v >= 1) & (v < c.H - 1)
            if not ok.any():
                continue
            di = np.clip((u / c.dscale).astype(int), 0, c.depth.shape[1] - 1)
            dj = np.clip((v / c.dscale).astype(int), 0, c.depth.shape[0] - 1)
            ok &= dist <= c.depth[dj, di] + 0.3 + 0.02 * dist
            if not ok.any():
                continue
            edge = np.minimum.reduce([u, c.W - u, v, c.H - v]) / 40.0
            wgt = (cos ** 2) * np.clip(edge, 0, 1) / (1 + dist / 10)
            wgt = np.where(ok, wgt, 0).astype(np.float32)
            idx = np.nonzero(wgt > 0)[0]
            col = bilinear(c.img, u[idx], v[idx])
            p_ = wgt[idx] ** a.sharpness
            C3[idx] += col * p_[:, None]
            W[idx] += p_
            Bw[idx] = np.maximum(Bw[idx], wgt[idx])
            used[ci] += len(idx)
        sl = (slice(w_['y'], w_['y'] + w_['h']), slice(w_['x'], w_['x'] + w_['w']))
        acc[sl] = C3.reshape(w_['h'], w_['w'], 3)
        wsum[sl] = W.reshape(w_['h'], w_['w'])
        best[sl] = Bw.reshape(w_['h'], w_['w'])
    print(f'projection in {time.time() - t0:.1f}s')

    covered = wsum > 0
    rgb = np.where(covered[..., None], acc / np.maximum(wsum, 1e-12)[..., None], 0)
    rgba = np.dstack([rgb, covered.astype(np.float32)])
    atlas_path = os.path.join(out, 'atlas.png')
    Image.fromarray((rgba * 255 + 0.5).astype(np.uint8), 'RGBA').save(atlas_path)
    wall_px = sum(w_['w'] * w_['h'] for w_ in walls)
    stats = dict(points=pts, views=[c.id for c in cams], render=[c.id for c in rcams],
                 buildings=len(roofs), walls=len(walls), atlas=[AW, AH], density=dens,
                 wall_texels=wall_px, covered_texels=int(covered.sum()),
                 coverage=round(float(covered.sum()) / wall_px, 4),
                 texels_per_view={c.id: int(n) for c, n in zip(cams, used)})
    json.dump(dict(stats=stats, walls=[dict(building=w_['b'], edge=w_['e'], rect=[w_['x'], w_['y'], w_['w'], w_['h']],
                                            A=[round(float(v), 3) for v in w_['A']], B=[round(float(v), 3) for v in w_['B']],
                                            bottom=round(w_['bottom'], 3), top=round(w_['top'], 3)) for w_ in walls]),
              open(os.path.join(out, 'atlas.json'), 'w'))
    print(json.dumps({k: v for k, v in stats.items() if k != 'texels_per_view'}))

    # --- Blender scene and renders ----------------------------------------------------
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    me = bpy.data.meshes.new('block')
    me.from_pydata([tuple(v) for v in bverts], [], [tuple(p) for p in bpolys + gpolys])
    me.update()
    uvl = me.uv_layers.new(name='atlas')
    nwall = len(walls)
    # wall polygons are interleaved with roofs in bpolys: rebuild an index
    wall_of_poly = {}
    k = 0
    for pi_, pv in enumerate(bpolys):
        if k < nwall and tuple(pv) == walls[k]['vi']:
            wall_of_poly[pi_] = k
            k += 1
    for pi_, poly in enumerate(me.polygons):
        if pi_ in wall_of_poly:
            w_ = walls[wall_of_poly[pi_]]
            x0, y0, ww, hh = w_['x'], w_['y'], w_['w'], w_['h']
            uv = [(x0, y0 + hh), (x0 + ww, y0 + hh), (x0 + ww, y0), (x0, y0)]  # A-bottom, B-bottom, B-top, A-top
            for li, (ux, vy) in zip(poly.loop_indices, uv):
                uvl.data[li].uv = (ux / AW, 1 - vy / AH)
            poly.material_index = 0
        elif pi_ < len(bpolys):
            poly.material_index = 1
        else:
            poly.material_index = 2
    ob = bpy.data.objects.new('block', me)
    sc.collection.objects.link(ob)

    def emit_mat(name, rgb=None, image=None, fallback=(0.62, 0.58, 0.52)):
        m = bpy.data.materials.new(name)
        nt = m.node_tree
        nt.nodes.clear()
        o = nt.nodes.new('ShaderNodeOutputMaterial')
        e = nt.nodes.new('ShaderNodeEmission')
        nt.links.new(e.outputs[0], o.inputs[0])
        if image:
            t = nt.nodes.new('ShaderNodeTexImage')
            t.image = bpy.data.images.load(image)
            t.interpolation = 'Linear'
            mix = nt.nodes.new('ShaderNodeMix')
            mix.data_type = 'RGBA'
            sock = lambda coll, ident: next(x for x in coll if x.identifier == ident)
            sock(mix.inputs, 'A_Color').default_value = (*fallback, 1)
            nt.links.new(t.outputs['Alpha'], sock(mix.inputs, 'Factor_Float'))
            nt.links.new(t.outputs['Color'], sock(mix.inputs, 'B_Color'))
            nt.links.new(sock(mix.outputs, 'Result_Color'), e.inputs['Color'])
        else:
            e.inputs['Color'].default_value = (*rgb, 1)
        return m

    me.materials.append(emit_mat('facades', image=atlas_path))
    me.materials.append(emit_mat('roofs', rgb=(0.45, 0.30, 0.24)))
    me.materials.append(emit_mat('ground', rgb=(0.20, 0.19, 0.18)))
    world = bpy.data.worlds.new('sky')
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.55, 0.70, 0.95, 1)
    sc.world = world
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = a.samples
    sc.cycles.use_denoising = False
    sc.view_settings.view_transform = 'Standard'  # photos are display-referred sRGB
    sc.render.film_transparent = False
    cam_data = bpy.data.cameras.new('cam')
    cam_ob = bpy.data.objects.new('cam', cam_data)
    sc.collection.objects.link(cam_ob)
    sc.camera = cam_ob
    os.makedirs(os.path.join(out, 'render'), exist_ok=True)
    for c in rcams:
        cam_data.sensor_fit = 'HORIZONTAL'
        cam_data.angle = 2 * math.atan((c.W / 2) / c.f)
        cam_data.clip_start, cam_data.clip_end = 0.1, 2000
        cam_ob.location = tuple(c.C)
        cam_ob.rotation_euler = (math.pi / 2, 0, -math.radians(c.heading))
        sc.render.resolution_x, sc.render.resolution_y = c.W, c.H
        sc.render.filepath = os.path.join(out, 'render', c.id + '.png')
        bpy.ops.render.render(write_still=True)
        # side by side: photo | render
        ph = Image.open(c.img_path).convert('RGB')
        rd = Image.open(sc.render.filepath).convert('RGB')
        pair = Image.new('RGB', (c.W * 2 + 8, c.H), (255, 255, 255))
        pair.paste(ph, (0, 0))
        pair.paste(rd, (c.W + 8, 0))
        pair.save(os.path.join(out, 'render', c.id + '-pair.jpg'), quality=88)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, 'block.blend'))
    print(f'done in {time.time() - t0:.1f}s -> {out}')


if __name__ == '__main__':
    main()
