"""Landmarks from SketchUp 3D Warehouse for the Blender city.

The models are other people's work under the 3D Warehouse General Model License: they may
be adapted and shipped inside a larger work with credit, never redistributed on their own.
So this file keeps only where each one comes from and where it stands; the files are
downloaded into the ignored modeling/warehouse directory.

    .venv/bin/python tools/blender/warehouse.py fetch          # download the GLB exports
    .venv/bin/python tools/blender/warehouse.py fit [key ...]  # register against OSM, draw overlays
    .venv/bin/python tools/blender/warehouse.py geojson        # modeling/monuments.geojson
    .venv/bin/python tools/blender/city.py --warehouse ...     # build the city with them

Each model was geolocated by its author in SketchUp, so its origin is a WGS84 point and its
axes run east, north and up, in metres. `fit` slides and turns the footprint over the OSM
outline of the same building to measure the residual error; the result is written back
into MODELS by hand as `dx, dy, rot` so that builds stay deterministic.
"""
import json, math, os, sys
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DIR = os.path.join(ROOT, 'modeling', 'warehouse')
API = 'https://3dwarehouse.sketchup.com/warehouse/v1.0/entities/'
PAGE = 'https://3dwarehouse.sketchup.com/model/'
LON0, LAT0, MX, MY = 13.581379, 42.853849, 81680.0, 111100.0  # docs/GEOGRAPHY.md

# Groups every SketchUp geolocation adds (aerial photo and terrain, Google's imagery) and
# scale figures. They are removed on import.
DROP = ('Google Earth', '3d man', 'Active View')

# osm: names in public/geo/osm.json this model replaces. dx, dy (m, east and north) and
# rot (degrees, anticlockwise about the footprint centre) correct the author's placement.
MODELS = {
    'porta_tufilla': dict(id='f15cd3410607074eda15bb861dd137bf', title='Porta Tufilla - Ascoli Piceno',
                          author='Giorgio S.', lat=42.857012801009944, lon=13.578386746191555,
                          # 6.8 m wide in all: the 8 m race lane cannot pass under it at true size
                          hold='narrower than the course: the generated wide gate stays'),
    'cattedrale': dict(id='3b466578a50fc23272e0b7454ab6c5cd', title="Cattedrale di Sant'Emidio",
                       author='Giorgio S.', lat=42.853542617233515, lon=13.578730578692547,
                       osm=["Cattedrale di Sant'Emidio"],
                       dx=-5.5, dy=-0.5, rot=3.0),
    'battistero': dict(id='1a6197d3dc8eaba3352d2d38ef4cd1f0', title='Battistero di San Giovanni',
                       author='Giorgio S.', lat=42.853766946216695, lon=13.578569585927747,
                       osm=['Battistero di San Giovanni'],
                       dx=-1.5, dy=2.0, rot=2.0),
    'san_vincenzo_anastasio': dict(id='uda36d717-b004-44da-9234-a1b2dffdfc55', title='Chiesa San Vincenzo Anastasio',
                                   author='Giorgio S.', lat=42.857528, lon=13.573962,
                                   osm=['Chiesa dei Santi Vincenzo e Anastasio'],
                                   dx=-5.5, dy=0.0, rot=-5.5),
    'tribunale': dict(id='ea9a08828c7421a11fbc774c7df5eb65', title='Tribunale Ascoli Piceno',
                      author='guido C.', lat=42.853162, lon=13.573513, osm=['Tribunale di Ascoli Piceno'],
                      dx=-2.5, dy=-5.0, rot=1.0),
    'ponte_maggiore': dict(id='c8a9c87343b43370bccbcd66aa7a991', title='Ascoli Piceno - Ponte Maggiore',
                           author='Marco Scoccia', lat=42.853963, lon=13.585681, bridge='Ponte Maggiore',
                           # the roadway only between the abutments and at deck height (it also holds the
                           # approach roads and a river bed); no palms: the city plants its own trees
                           trim=(('sfondo', (-45.0, -30.0, 8.0, 46.0, 40.0, 99.0)), ('queen', None)), deck=8.95,
                           # in the game: without its railing bar by bar, in place of the game's own bridge
                           game_drop=('[Metal_Seamed]',), game_omit='maggiore',
                           dx=-1.5, dy=2.0, rot=2.0),
    'palazzo_capitani': dict(id='58e5adc77bd3da122035e4a992adc6c9', title='Ascoli Piceno - Palazzo dei Capitani',
                             author='Marco Scoccia', lat=42.85441416115584, lon=13.57565569612606,
                             osm=['Palazzo dei Capitani del Popolo'],
                             dx=-3.0, dy=0.5, rot=2.5),
    'meletti': dict(id='6ab30f7999920b62035e4a992adc6c9', title='Ascoli Piceno - Caffè storico Meletti',
                    author='Marco Scoccia', lat=42.85441416115584, lon=13.57565569612606, at=(-505.3, 51.9),
                    dx=-2.0, dy=0.0, rot=0.5),
    'san_francesco': dict(id='c4e019377c403d4dfa405f3b114bd63e', title='Ascoli Piceno - San Francesco',
                          author='Giorgio S.', lat=42.855256, lon=13.575318, osm=['Chiesa di San Francesco'],
                          dx=-4.5, dy=3.5, rot=-3.0),
    'porta_solesta': dict(id='95a6703cccd8f599ca022320d94947cd', title='Ascoli Piceno - Porta Solestà',
                          author='Giorgio S.', lat=42.85830662387726, lon=13.572083990934292, osm=['Porta Solestà'],
                          dx=-4.5, dy=2.5, rot=2.5),
}


def path(key):
    return os.path.join(DIR, key + '.glb')


def origin(m):
    """Blender city coordinates (x east, y north) of the model's own origin."""
    return (m['lon'] - LON0) * MX, (m['lat'] - LAT0) * MY


def fetch(keys):
    import urllib.request
    os.makedirs(DIR, exist_ok=True)
    for k in keys:
        m = MODELS[k]
        if os.path.exists(path(k)):
            print(f'{k}: already there')
            continue
        meta = json.load(urllib.request.urlopen(API + m['id'] + '?showBinaryMetadata=true'))
        glb = meta['binaries']['glb']
        data = urllib.request.urlopen(glb['contentUrl']).read()
        if data[:4] != b'glTF':
            raise SystemExit(f'{k}: not a GLB')
        open(path(k), 'wb').write(data)
        print(f"{k}: {len(data) / 1e6:.1f} MB · {meta['title']} · {meta['creator']['displayName']}")


def load(key, bpy):
    """Import one model as a single mesh object in its own coordinates, without the
    geolocation helpers. Returns None when the file has not been fetched."""
    if not os.path.exists(path(key)):
        return None
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path(key))
    new = [o for o in bpy.data.objects if o not in before]

    def unwanted(o):
        if o.type != 'MESH':
            return True
        while o:
            if o.name.startswith(DROP):
                return True
            o = o.parent
        return False

    keep = [o for o in new if not unwanted(o)]
    for o in keep:  # bake the group transforms, then forget the hierarchy
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    for o in new:
        if o not in keep:
            bpy.data.objects.remove(o, do_unlink=True)
    for o in bpy.data.objects:
        o.select_set(False)
    with bpy.context.temp_override(active_object=keep[0], selected_editable_objects=keep, selected_objects=keep):
        bpy.ops.object.join()
    ob = keep[0]
    ob.name = 'wh_' + key
    ob.data.transform(ob.matrix_world)
    ob.matrix_world.identity()
    me = ob.data
    # faces painted with the aerial snapshot can hide inside other groups
    bad = {i for i, mt in enumerate(me.materials) if mt and mt.name.startswith('Google Earth')}
    if bad:
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in bad], context='FACES')
        bm.to_mesh(me)
        bm.free()
    for prefix, box in MODELS[key].get('trim', ()):
        # keep a material's faces only inside a box (x0, y0, z0, x1, y1, z1) of model coordinates, or not at all
        which = {i for i, mt in enumerate(me.materials) if mt and mt.name.startswith(prefix)}
        if which:
            import bmesh
            bm = bmesh.new()
            bm.from_mesh(me)

            def out(f):
                c = f.calc_center_median()
                return box is None or not all(box[j] <= c[j] <= box[j + 3] for j in range(3))
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in which and out(f)], context='FACES')
            bm.to_mesh(me)
            bm.free()
    for mt in me.materials:
        if mt:
            matte(mt)
    return ob


def matte(mt):
    """SketchUp materials are a colour or a photo; rebuild them as plain diffuse surfaces so
    they sit in the city's sunlight like the procedural stone does."""
    nt = mt.node_tree
    if nt is None:
        return
    bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if bsdf is None:
        return
    for name, v in (('Roughness', 0.9), ('Metallic', 0.0), ('Specular IOR Level', 0.25)):
        s = bsdf.inputs.get(name)
        if s is not None:
            for l in list(s.links):
                nt.links.remove(l)
            s.default_value = v


def triangles(ob):
    """(n, 3, 3) world-space triangles of an object."""
    me = ob.data
    me.calc_loop_triangles()
    V = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', V)
    V = V.reshape(-1, 3)
    T = np.empty(len(me.loop_triangles) * 3, dtype=np.int32)
    me.loop_triangles.foreach_get('vertices', T)
    return V[T.reshape(-1, 3)]


def inside(pt, P):
    x, y = pt
    c = False
    for (x0, y0), (x1, y1) in zip(P, np.roll(P, -1, axis=0)):
        if (y0 > y) != (y1 > y) and x < x0 + (y - y0) * (x1 - x0) / (y1 - y0):
            c = not c
    return c


def targets(m):
    """(OSM building indices this model replaces, their outlines in city coordinates).
    Chosen by `osm` names, by a point `at` inside an unnamed building, or by `bridge` name."""
    if 'bridge' in m:
        import gzip, xml.etree.ElementTree as ET
        root = ET.parse(gzip.open(os.path.join(ROOT, 'tools', 'geo', 'data', 'centre.osm.gz'))).getroot()
        nd = {n.get('id'): (float(n.get('lat')), float(n.get('lon'))) for n in root.iter('node')}
        out = []
        for w in root.iter('way'):
            t = {x.get('k'): x.get('v') for x in w.findall('tag')}
            if t.get('man_made') == 'bridge' and t.get('name') == m['bridge']:
                out.append(np.array([((nd[r.get('ref')][1] - LON0) * MX, (nd[r.get('ref')][0] - LAT0) * MY)
                                     for r in w.findall('nd') if r.get('ref') in nd]))
        return [], out
    osm = json.load(open(os.path.join(ROOT, 'public', 'geo', 'osm.json')))
    idx, polys = [], []
    for i, (_, _, poly, nm) in enumerate(osm['buildings']):
        P = np.array([[x, -z] for x, z in poly], dtype=float)
        if nm in m.get('osm', ()) or ('at' in m and inside(m['at'], P)):
            idx.append(i)
            polys.append(P)
    return idx, polys


def raster(polys, x0, y0, n, px):
    from PIL import Image, ImageDraw
    im = Image.new('1', (n, n))
    d = ImageDraw.Draw(im)
    for P in polys:
        d.polygon([((x - x0) / px, (y - y0) / px) for x, y in P], fill=1)
    return np.array(im, dtype=np.float32)


def fit(keys):
    """Best shift and turn of each footprint over its OSM outline, by intersection over union."""
    import bpy
    from PIL import Image
    out = os.path.join(DIR, 'fit')
    os.makedirs(out, exist_ok=True)
    px, n = 0.5, 512
    for k in keys:
        m = MODELS[k]
        bpy.ops.wm.read_factory_settings(use_empty=True)
        ob = load(k, bpy)
        if ob is None:
            print(f'{k}: not fetched')
            continue
        T = triangles(ob)[:, :, :2]
        lo, hi = T.reshape(-1, 2).min(0), T.reshape(-1, 2).max(0)
        c = (lo + hi) / 2
        ox, oy = origin(m)
        zs = triangles(ob)[:, :, 2]
        print(f"{k}: {len(T)} triangles, {hi[0] - lo[0]:.1f} x {hi[1] - lo[1]:.1f} m, z {zs.min():.1f}..{zs.max():.1f}, "
              f"centre at city ({ox + c[0]:.1f}, {oy + c[1]:.1f})")
        tg = targets(m)[1]
        if not tg:
            continue
        tc = np.concatenate(tg).mean(0)
        x0, y0 = tc[0] - n * px / 2, tc[1] - n * px / 2
        A = raster(tg, x0, y0, n, px)
        FA = np.conj(np.fft.rfft2(A))
        best = (-1,)
        for rot in np.arange(-12, 12.01, 0.5):
            r = math.radians(rot)
            R = np.array([[math.cos(r), -math.sin(r)], [math.sin(r), math.cos(r)]])
            Q = (T - c) @ R.T + c + (ox, oy)
            B = raster(Q, x0, y0, n, px)
            inter = np.fft.irfft2(np.fft.rfft2(B) * FA, s=A.shape)  # inter[s] = sum B[i + s] A[i]
            iou = inter / (A.sum() + B.sum() - inter)
            j = np.unravel_index(int(np.argmax(iou)), iou.shape)
            if iou[j] > best[0]:
                sy, sx = [(-v if v <= n // 2 else n - v) for v in j]
                best = (float(iou[j]), rot, sx * px, sy * px, B)
        iou, rot, dx, dy, B = best
        r = math.radians(m.get('rot', 0.0))
        R = np.array([[math.cos(r), -math.sin(r)], [math.sin(r), math.cos(r)]])
        now = raster((T - c) @ R.T + c + (ox + m.get('dx', 0.0), oy + m.get('dy', 0.0)), x0, y0, n, px)
        print(f'   best dx={dx:+.1f} dy={dy:+.1f} rot={rot:+.1f}  IoU {iou:.2f}   '
              f'(as placed now: IoU {float((now * A).sum() / (A.sum() + now.sum() - (now * A).sum())):.2f})')
        img = np.zeros((n, n, 3), dtype=np.uint8)
        img[..., 0] = now * 255  # red: the model as placed now
        img[..., 1] = A * 200    # green: OSM
        Image.fromarray(img[::-1]).save(os.path.join(out, k + '.png'))


def hull(Q):
    """Convex hull of 2D points, anticlockwise."""
    Q = sorted(map(tuple, np.round(Q, 3)))
    def half(pts):
        h = []
        for p in pts:
            while len(h) > 1 and (h[-1][0] - h[-2][0]) * (p[1] - h[-2][1]) - (h[-1][1] - h[-2][1]) * (p[0] - h[-2][0]) <= 0:
                h.pop()
            h.append(p)
        return h[:-1]
    return np.array(half(Q) + half(Q[::-1]))


def transform(m, V):
    """Placement of model coordinates V (n, 3) in the city: the author's geolocation, then
    the fitted turn about the footprint centre and shift. Heights are left alone."""
    lo, hi = V[:, :2].min(0), V[:, :2].max(0)
    c = (lo + hi) / 2
    r = math.radians(m.get('rot', 0.0))
    R = np.array([[math.cos(r), -math.sin(r)], [math.sin(r), math.cos(r)]])
    W = V.copy()
    W[:, :2] = (V[:, :2] - c) @ R.T + c + origin(m) + (m.get('dx', 0.0), m.get('dy', 0.0))
    return W


def place(key, bpy, ground, near=None):
    """Import a model and stand it in the city. `ground(x, y)` gives the terrain height and
    `near(x, y)` the distance from the course."""
    m = MODELS[key]
    ob = load(key, bpy)
    if ob is None:
        return None
    me = ob.data
    V = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', V)
    W = transform(m, V.reshape(-1, 3))
    H = hull(W[:, :2])
    if 'deck' in m:  # a bridge hangs from its roadway, at the road height of one end of the footprint
        ends = [H[int(np.argmin(H[:, 0]))], H[int(np.argmax(H[:, 0]))]] if np.ptp(H[:, 0]) > np.ptp(H[:, 1]) else \
               [H[int(np.argmin(H[:, 1]))], H[int(np.argmax(H[:, 1]))]]
        # the end nearer the course has the surveyed road height; the far one only the coarse terrain
        x, y = min(ends, key=lambda q: near(*q)) if near else ends[0]
        W[:, 2] += ground(x, y) - m['deck']
    else:
        base = m.get('base', max(float(V.reshape(-1, 3)[:, 2].min()), 0.0))  # model height that meets the ground
        W[:, 2] += min(ground(x, y) for x, y in H) - base
    me.vertices.foreach_set('co', W.ravel())
    me.update()
    return ob


def geojson(keys):
    """modeling/monuments.geojson: where each model stands, beside facades.geojson."""
    import bpy
    feats = []
    for k in keys:
        m = MODELS[k]
        bpy.ops.wm.read_factory_settings(use_empty=True)
        ob = load(k, bpy)
        if ob is None:
            continue
        V = triangles(ob).reshape(-1, 3)
        W = transform(m, V)
        H = hull(W[:, :2])
        ring = [[round(LON0 + x / MX, 7), round(LAT0 + y / MY, 7)] for x, y in np.vstack([H, H[:1]])]
        feats.append(dict(type='Feature', id='warehouse/' + k, geometry=dict(type='Polygon', coordinates=[ring]), properties=dict(
            key=k, title=m['title'], author=m['author'], source=PAGE + m['id'], license='3D Warehouse General Model License',
            replaces_building_index=targets(m)[0], height_m=round(float(V[:, 2].max() - max(V[:, 2].min(), 0)), 1),
            centre_xz=[round(float(H[:, 0].mean()), 1), round(float(-H[:, 1].mean()), 1)],
            shift_m=[m.get('dx', 0.0), m.get('dy', 0.0)], turn_deg=m.get('rot', 0.0),
            status='on hold: ' + m['hold'] if 'hold' in m else 'placed')))
    out = os.path.join(ROOT, 'modeling', 'monuments.geojson')
    json.dump(dict(type='FeatureCollection', features=feats), open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(f'{len(feats)} monuments -> {out}')
    # tell the wall survey which buildings are already modelled
    fp = os.path.join(ROOT, 'modeling', 'facades.geojson')
    if os.path.exists(fp):
        fc = json.load(open(fp, encoding='utf-8'))
        own = {i: f['properties']['key'] for f in feats if f['properties']['status'] == 'placed'
               for i in f['properties']['replaces_building_index']}
        for f in fc['features']:
            f['properties']['monument'] = own.get(f['properties']['building_index'])
        json.dump(fc, open(fp, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        print(sum(1 for f in fc['features'] if f['properties']['monument']), 'walls in facades.geojson belong to a monument')


def credit(key):
    m = MODELS[key]
    return f"{m['title']} · {m['author']} · {PAGE}{m['id']}"


def credits():
    return [credit(k) for k in MODELS]


def for_game(key, bpy, stone, slots, foot, coll, Mesh, budget=9000):
    """Lighten a placed model for the game: drop the materials named in `game_drop`, collapse
    it to about `budget` triangles, and stand a building on a plinth that reaches the game's
    lower terrain. Returns the objects to export."""
    m = MODELS[key]
    ob = bpy.data.objects['wh_' + key]
    me = ob.data
    drop = {i for i, mt in enumerate(me.materials) if mt and any(mt.name.startswith(p) for p in m.get('game_drop', ()))}
    if drop:
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in drop], context='FACES')
        bm.to_mesh(me)
        bm.free()
    me.calc_loop_triangles()
    n = len(me.loop_triangles)
    if n > budget:
        mod = ob.modifiers.new('light', 'DECIMATE')
        mod.ratio = budget / n
        lighter = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        ob.modifiers.clear()
        ob.data = me = lighter
    out = [ob]
    if 'deck' not in m:
        V = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get('co', V)
        V = V.reshape(-1, 3)
        z0 = float(V[:, 2].min())
        H = hull(V[V[:, 2] < z0 + 1.5][:, :2])
        if len(H) >= 3:
            pl = Mesh()
            for A, B in zip(H, np.roll(H, -1, axis=0)):
                pl.quad([(A[0], A[1], z0 - foot), (B[0], B[1], z0 - foot), (B[0], B[1], z0 + 0.25), (A[0], A[1], z0 + 0.25)], stone)
            out.append(pl.build('wh_' + key + '_plinth', slots, coll))
    return out


if __name__ == '__main__':
    cmd, keys = (sys.argv[1] if len(sys.argv) > 1 else ''), sys.argv[2:] or list(MODELS)
    if cmd == 'fetch':
        fetch(keys)
    elif cmd == 'fit':
        fit(keys)
    elif cmd == 'geojson':
        geojson(keys)
    elif cmd == 'credits':
        print('\n'.join(credits()))
    else:
        raise SystemExit(__doc__)
