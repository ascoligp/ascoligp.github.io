"""Write the city built by city.py --game as the file the game loads (public/geo/city.bin).

The game draws with flat, unlit materials tinted per vertex, so every Blender material
becomes one of the game's textures and a colour. A face is a corner and the two edges
that leave it, in centimetres: a parallelogram keeps its fourth corner implicit, anything
else is triangles. The game works out shading and texture coordinates from them
(src/render/model.js).

  header   'AGPC', version, length of the JSON that follows (padded to 4 bytes)
  JSON     step, cell, height, faces, mapped, materials [[texture, '#rrggbb']],
           groups [[material, cell x, cell z, parallelograms, triangles]],
           images [bytes of each JPEG], buildings (rows of public/geo/osm.json this file
           stands for), trees [[x, z, y]], omit (landmarks of the game this file replaces),
           credits
  payload  nine int16 columns of `faces` values each: the corner (from the middle of the
           group's 230 m cell for its first face, then from the previous corner), edge to
           the next corner, edge to the last corner. Group after group, parallelograms first.
  mapping  six int16 columns of `mapped` values each, for the faces of the groups whose
           texture is '@n' (image n, the photo of a 3D Warehouse model): texture
           coordinates of the three corners, in 1/512 of the image.
  images   the JPEGs, one after the other

The whole file is gzipped: the columns of small repeating numbers shrink to about a fifth.
"""
import gzip, io, json, os, re, struct
import numpy as np

CELL, STEP, HEIGHT = 230.0, 0.01, 150.0

# Blender material -> (game texture, tint). The game's textures are near white, apart from
# 'stone' and 'tile', which carry their own colour.
TABLE = {
    'travertine': ('stone', '#ffffff'),
    'trim': ('plain', '#e3d8c1'),
    'kerb': ('plain', '#d8cfbd'),
    'travertine rubble': ('rubble', '#d9c9a6'),
    'rubble masonry': ('rubble', '#b8aa90'),
    'brick': ('brick', '#b8694c'),
    'glass': ('plain', '#2a343b'),
    'shopfront': ('plain', '#22282c'),
    'frame': ('plain', '#4b4641'),
    'roof': ('tile', '#f2d2bb'),
    'flat roof': ('plain', '#8d8880'),
    'roller shutter': ('serranda', '#9a9c9b'),
    'wood': ('plain', '#6a4429'),
    'iron': ('plain', '#2d2f2f'),
    'grille': ('grille', '#34383a'),
    'lamp glass': ('plain', '#f4efe4'),
    'rain pipe': ('plain', '#77736b'),
    'grass and earth': ('plain', '#67743f'),
    'water': ('plain', '#3f6f74'),
}


def hexcol(rgb):
    return '#' + ''.join(f'{int(round(min(max(c, 0.0), 1.0) * 255)):02x}' for c in rgb)


def to_srgb(c):
    return [x * 12.92 if x <= 0.0031308 else 1.055 * x ** (1 / 2.4) - 0.055 for x in c]


def game_material(mt, palette):
    """(texture, tint) for a Blender material. `palette` maps the numbered plaster and
    shutter materials of city.py to their colours."""
    name = mt.name if mt else ''
    if name in TABLE:
        return TABLE[name]
    if name in palette:
        return ('intonaco' if name.startswith('plaster') else 'plain', palette[name])
    m = re.match(r'(plaster|render|shutter) (#[0-9a-f]{6})', name)
    if m:
        return ('plain' if m.group(1) == 'shutter' else 'intonaco', m.group(2))
    # a SketchUp material: its colour, or the mean colour of its photo
    bsdf = next((n for n in mt.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if mt and mt.node_tree else None
    if bsdf is None:
        return ('plain', '#cfc4ad')
    sock = bsdf.inputs['Base Color']
    if sock.links and getattr(sock.links[0].from_node, 'image', None) is not None:
        img = sock.links[0].from_node.image
        if img.name not in game_material.mean:
            px = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
            img.pixels.foreach_get(px)
            px = px.reshape(-1, 4)
            keep = px[:, 3] > 0.5
            game_material.mean[img.name] = hexcol(px[keep, :3].mean(0) if keep.any() else (0.8, 0.76, 0.68))
        return ('plain', game_material.mean[img.name])
    return ('plain', hexcol(to_srgb(list(sock.default_value)[:3])))


game_material.mean = {}


def jpeg(img):
    """A model's photo as a small JPEG with sides that are powers of two."""
    from PIL import Image
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    im = Image.fromarray((np.clip(px.reshape(h, w, 4)[::-1, :, :3], 0, 1) * 255).astype(np.uint8))
    side = 256 if max(w, h) > 300 else 128
    fit = lambda v: max(32, 2 ** round(np.log2(max(v * side / max(w, h), 1))))
    buf = io.BytesIO()
    im.resize((fit(w), fit(h)), Image.LANCZOS).save(buf, 'JPEG', quality=70, optimize=True)
    return buf.getvalue()


def photo(mt):
    """The image a SketchUp material paints its faces with, if any."""
    bsdf = next((n for n in mt.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if mt and mt.node_tree else None
    sock = bsdf.inputs['Base Color'] if bsdf else None
    return getattr(sock.links[0].from_node, 'image', None) if sock is not None and sock.links else None


def faces(ob):
    """World-space faces of a mesh object: (parallelograms (n, 3, 3) as corners 0, 1, 3,
    their material slots, triangles (m, 3, 3), their material slots, and the texture
    coordinates (n, 3, 2) and (m, 3, 2) of those corners, or None without a UV map)."""
    me = ob.data
    n = len(me.polygons)
    V = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', V)
    V = V.reshape(-1, 3)
    if ob.matrix_world != ob.matrix_world.__class__.Identity(4):
        M = np.array(ob.matrix_world)
        V = V @ M[:3, :3].T + M[:3, 3]
    start, total, mat = np.empty(n, np.int32), np.empty(n, np.int32), np.empty(n, np.int32)
    me.polygons.foreach_get('loop_start', start)
    me.polygons.foreach_get('loop_total', total)
    me.polygons.foreach_get('material_index', mat)
    lv = np.empty(len(me.loops), np.int32)
    me.loops.foreach_get('vertex_index', lv)
    four = np.flatnonzero(total == 4)
    Q = V[lv[start[four][:, None] + np.arange(4)]]  # (n, 4, 3)
    flat = np.abs(Q[:, 0] + Q[:, 2] - Q[:, 1] - Q[:, 3]).max(1) < 0.015 if len(Q) else np.zeros(0, bool)
    is_quad = np.zeros(n, bool)
    is_quad[four[flat]] = True
    me.calc_loop_triangles()
    nt = len(me.loop_triangles)
    tv, tp = np.empty(nt * 3, np.int32), np.empty(nt, np.int32)
    me.loop_triangles.foreach_get('vertices', tv)
    me.loop_triangles.foreach_get('polygon_index', tp)
    rest = ~is_quad[tp]
    uq = ut = None
    if me.uv_layers.active is not None:
        UV = np.empty(len(me.loops) * 2)
        me.uv_layers.active.data.foreach_get('uv', UV)
        UV = UV.reshape(-1, 2)
        tl = np.empty(nt * 3, np.int32)
        me.loop_triangles.foreach_get('loops', tl)
        uq = UV[start[four[flat]][:, None] + np.array([0, 1, 3])]
        ut = UV[tl.reshape(-1, 3)[rest]]
    return Q[flat][:, [0, 1, 3]], mat[four[flat]], V[tv.reshape(-1, 3)[rest]], mat[tp[rest]], uq, ut


def write(path, objects, palette, buildings=(), trees=(), omit=(), credits=(), photos=8, least=40.0):
    """`objects`: Blender mesh objects in city coordinates (x east, y north, z up). A
    3D Warehouse model (wh_...) keeps the `photos` images that cover most of it, those
    over `least` m2; its other materials become their mean colour."""
    mats, groups, stats, images, mapping = [], {}, {}, {}, {}

    def add(ob):
        me = ob.data
        slots = []
        Q, qm, T, tm, uq, ut = faces(ob)
        keep = set()
        if ob.name.startswith('wh_') and uq is not None:
            area = {}
            for F, fm in ((Q, qm), (T, tm)):
                a_ = np.linalg.norm(np.cross(F[:, 1] - F[:, 0], F[:, 2] - F[:, 0]), axis=1) * 0.5 if len(F) else np.zeros(0)
                for i in np.unique(fm):
                    area[int(i)] = area.get(int(i), 0.0) + float(a_[fm == i].sum()) * (2 if F is Q else 1)
            seen = [i for i in sorted(area, key=area.get, reverse=True) if area[i] >= least and i < len(me.materials) and photo(me.materials[i])]
            keep = set(seen[:photos])
        for i, mt in enumerate(me.materials):
            g = game_material(mt, palette)
            if i in keep:
                img = photo(mt)
                if img.name not in images:
                    images[img.name] = jpeg(img)
                g = ('@%d' % list(images).index(img.name), '#ffffff')
            if g not in mats:
                mats.append(g)
            slots.append(mats.index(g))
        slots = np.array(slots or [0])
        if not me.materials and ('plain', '#cfc4ad') not in mats:
            mats.append(('plain', '#cfc4ad'))
        if not me.materials:
            slots = np.array([mats.index(('plain', '#cfc4ad'))])
        count = stats.setdefault(ob.name, {})
        for fm, w in ((qm, 2), (tm, 1)):
            for i, c in zip(*np.unique(np.clip(fm, 0, max(len(me.materials) - 1, 0)), return_counts=True)):
                name = me.materials[i].name if me.materials and me.materials[i] else '-'
                name = 'model' if ob.name.startswith('wh_') else re.sub(r'\d+$| #[0-9a-f]{6}$', '', name)
                count[name] = count.get(name, 0) + int(c) * w
        for kind, F, fm, uv in ((0, Q, qm, uq), (1, T, tm, ut)):
            if not len(F):
                continue
            # degenerate faces say nothing
            area = np.linalg.norm(np.cross(F[:, 1] - F[:, 0], F[:, 2] - F[:, 0]), axis=1)
            F, fm, uv = F[area > 1e-4], fm[area > 1e-4], uv[area > 1e-4] if uv is not None else None
            G = np.stack([F[:, :, 0], F[:, :, 2], -F[:, :, 1]], axis=2)  # game x east, y up, z south
            cx, cz = np.floor(G[:, 0, 0] / CELL).astype(int), np.floor(G[:, 0, 2] / CELL).astype(int)
            gm = slots[np.clip(fm, 0, len(slots) - 1)]
            for key in set(zip(gm.tolist(), cx.tolist(), cz.tolist())):
                sel = (gm == key[0]) & (cx == key[1]) & (cz == key[2])
                o = np.array([(key[1] + 0.5) * CELL, HEIGHT, (key[2] + 0.5) * CELL])
                q = np.round((G[sel] - o) / STEP)
                assert np.abs(q).max() < 32767, (ob.name, key, float(np.abs(q).max()))
                groups.setdefault(key, [[], []])[kind].append(q.astype('<i2'))
                if mats[key[0]][0].startswith('@'):  # coordinates in its photo, shifted to start inside it
                    t = uv[sel] - np.floor(uv[sel][:, :1])
                    mapping.setdefault(key, [[], []])[kind].append(np.clip(np.round(t * 512), -32767, 32767).reshape(-1, 6))

    for ob in objects:
        add(ob)
    order = sorted(groups)
    rows = []
    for k in order:
        F = np.concatenate([a for kind in (0, 1) for a in groups[k][kind]]).astype(np.int64)  # (n, 3 corners, 3)
        edge1, edge2 = F[:, 1] - F[:, 0], F[:, 2] - F[:, 0]
        assert max(np.abs(edge1).max(), np.abs(edge2).max()) < 32767, k
        corner = F[:, 0].copy()
        corner[1:] -= F[:-1, 0]
        rows.append(np.hstack([corner, edge1, edge2]))
    rows = np.concatenate(rows)
    payload = np.ascontiguousarray(((rows + 32768) % 65536 - 32768).T).astype('<i2').tobytes()
    mapped = [a for k in order if k in mapping for kind in (0, 1) for a in mapping[k][kind]]
    mapped = np.concatenate(mapped) if mapped else np.zeros((0, 6))
    payload += np.ascontiguousarray(mapped.T).astype('<i2').tobytes() + b''.join(images.values())
    head = dict(step=STEP, cell=CELL, height=HEIGHT, faces=len(rows), mapped=len(mapped), images=[len(b) for b in images.values()], materials=[list(m) for m in mats],
                groups=[[k[0], k[1], k[2], sum(len(a) for a in groups[k][0]), sum(len(a) for a in groups[k][1])] for k in order],
                buildings=sorted(buildings), trees=[[round(float(v), 2) for v in t] for t in trees],
                omit=list(omit), credits=list(credits))
    js = json.dumps(head, separators=(',', ':'), ensure_ascii=False).encode('utf-8')
    js += b' ' * (-len(js) % 4)
    with open(path, 'wb') as raw, gzip.GzipFile(fileobj=raw, mode='wb', compresslevel=9, mtime=0, filename='') as f:
        f.write(b'AGPC' + struct.pack('<II', 1, len(js)) + js + payload)
    nq = sum(g[3] for g in head['groups'])
    nt = sum(g[4] for g in head['groups'])
    return dict(bytes=os.path.getsize(path), images=len(images), image_bytes=sum(map(len, images.values())), triangles=2 * nq + nt, parallelograms=nq, groups=len(order), materials=len(mats), objects=stats)
