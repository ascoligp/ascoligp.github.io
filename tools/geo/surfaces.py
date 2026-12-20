import json, shapely as S, numpy as np, math
from collections import defaultdict

osm = json.load(open("orig.json"))
paths = json.load(open("lines.json"))


def parts(g, t):
    if g.is_empty:
        return
    if g.geom_type == t:
        yield g
    elif hasattr(g, "geoms"):
        for a in g.geoms:
            yield from parts(a, t)


def coords(pts):
    return [[round(x, 3), round(z, 3)] for x, z in pts]


groups = defaultdict(list)
strips = []
for j, path in enumerate(paths):
    seq = path + ([] if j else [path[0]])
    for a, b in zip(seq, seq[1:]):
        width = math.ceil(max(a["w"], b["w"]) * 4) * 0.25
        x = (a["x"], a["z"])
        y = (b["x"], b["z"])
        if groups[width] and groups[width][-1][-1] == x:
            groups[width][-1].append(y)
        else:
            groups[width].append([x, y])

        def edge(p, d):
            return (p["x"] - p["dz"] * p["w"] * d, p["z"] + p["dx"] * p["w"] * d)

        strips.append(
            S.Polygon([edge(a, 1), edge(a, -1), edge(b, -1), edge(b, 1)]).buffer(0)
        )
track = S.union_all(strips)
corr = S.union_all(
    [
        S.LineString(c).buffer(w + 1.42, quad_segs=6)
        for w, lines in groups.items()
        for c in lines
    ]
).simplify(0.05)


# Reserve a pad for temporary garages along the Gioli pit road
def pad(path, start, end, d1, d2):
    p = [a for a in path if start <= a["s"] <= end]
    return S.Polygon(
        [
            (a["x"] - a["dz"] * d, a["z"] + a["dx"] * d)
            for d, r in [(d1, p), (d2, p[::-1])]
            for a in r
        ]
    ).buffer(1.7)


corr = corr.union(pad(paths[1], 129, 259, 3, 13))
S.prepare(corr)
build = []
blocks = []
changed = 0
protected = {"Battistero di San Giovanni", "Cattedrale di Sant'Emidio"}
landmarks = []
for h, typ, pts, name in osm["buildings"]:
    # Move the Intervineas campanile just north of the widened racing line.
    if name == "Torre campanaria" and typ == "tower":
        pts = [(x, z - 5) for x, z in pts]
    g = S.Polygon(pts).buffer(0)
    if name in protected:
        print(name, "asphalt clearance", track.distance(g))
        assert track.distance(g) > 0.25
        landmarks.append(g)
    elif (-685.2, -124.3) in map(tuple, pts):
        # Preserve the shared corner of OSM ways 987939973 and 987939974.
        assert track.distance(g) > 1.1
    elif corr.intersects(g):
        g = g.difference(corr)
        changed += 1
    for b in parts(g, "Polygon"):
        if b.area < 4 or b.area / b.length < 0.28:
            continue
        pp = coords(b.exterior.coords[:-1])
        block = S.Polygon(pp)
        if not block.is_valid:
            block = block.buffer(0)
            if block.geom_type != "Polygon":
                continue
            pp = coords(block.exterior.coords[:-1])
        blocks.append(block)
        build.append([h, typ, pp, name])
osm["buildings"] = build
osm["walls"] = [
    [h, coords(line.coords)]
    for h, p in osm["walls"]
    for line in parts(S.LineString(p).difference(corr), "LineString")
    if line.length > 0.5
]
assert len(landmarks) == len(protected)
solid = [g for g, b in zip(blocks, build) if b[3] not in protected] + [
    S.LineString(p) for h, p in osm["walls"]
]
gap = S.distance(track, solid)
print(
    "clipped", changed, "retained", len(build), "min clearance", gap.min(), flush=True
)
assert gap.min() > 1.1
clip = track.simplify(0.35).buffer(86, quad_segs=5).simplify(0.32)
S.prepare(clip)
group = [[], []]
for w, t, p, n in osm["roads"]:
    if len(p) < 2:
        continue
    l = S.LineString(p)
    if not clip.intersects(l):
        continue
    group[int(t in ("footway", "pedestrian", "path", "steps", "cycleway"))].append(
        l.buffer(w * 0.5, quad_segs=3)
    )
sq = [S.Polygon(p).buffer(0) for p in osm["plazas"] if clip.intersects(S.Polygon(p))]
# Additional open spaces, approximately outlined where only centerlines are mapped
for p in [
    [(-514, 0), (-476, 0), (-473, 36), (-512, 36)],
    [(-1157, -110), (-1119, -112), (-1128, -79), (-1157, -78)],
    [(-635, -440), (-586, -429), (-572, -396), (-618, -393)],
]:
    osm["plazas"].append(p)
    sq.append(S.Polygon(p))
print("streets, footpaths, squares", *map(len, group), len(sq), flush=True)


def join(gs):
    return S.union_all(gs).intersection(clip).simplify(0.12)


roads, lanes = map(join, group)
squares = join(sq)
safe = track.buffer(-0.15).simplify(0.06)
apron = (
    roads.buffer(1.13, quad_segs=3).union(track.buffer(3.2, quad_segs=3)).simplify(0.15)
)
# Trim plazas at facades, leave a small underlap to prevent cracks.
squares = squares.difference(
    S.union_all([g for g in blocks if squares.intersects(g)]).buffer(-0.2)
)
meshes = []
for key, geom in [
    ("piazza", squares),
    ("via", roads),
    ("vicolo", lanes),
    ("bordo", apron),
]:
    area = geom.difference(safe).simplify(0.075)
    safe = safe.union(geom)
    verts = []
    idx = []
    lookup = {}
    # Intersect local paving with the two triangles of each terrain cell.
    chunks = []
    for poly in parts(area, "Polygon"):
        if poly.area < 0.15:
            continue
        x, z, u, v = poly.bounds
        xx, zz = np.meshgrid(
            np.arange(math.floor(x / 8) * 8, u, 8),
            np.arange(math.floor((z + 610) / 8) * 8 - 610, v, 8),
        )
        orig = np.stack([xx.ravel(), zz.ravel()], -1)
        cells = S.polygons(
            orig[:, None, None, :]
            + np.array([[[0, 0], [0, 8], [8, 0]], [[0, 8], [8, 8], [8, 0]]])
        )
        cells = cells.ravel()
        chunks.extend(S.intersection(cells[S.intersects(cells, poly)], poly))
    tris = S.get_parts(S.constrained_delaunay_triangles(chunks))
    for tri in S.get_coordinates(tris).reshape(-1, 4, 2)[:, :3].round(2).tolist():
        ids = []
        for t in tri:
            k = tuple(t)
            if k not in lookup:
                lookup[k] = len(verts)
                verts.append(t)
            ids.append(lookup[k])
        if len(set(ids)) == 3:
            idx.extend(ids)
    meshes.append([key, verts, idx])
    print(key, len(verts), len(idx) // 3, round(area.area), flush=True)
osm["surfaces"] = meshes
osm["meta"]["note"] += (
    " Footprints trimmed for race and pit clearance. Street and pedestrian meshes follow OSM with estimated widths. Some plazas extended from centerlines."
)
json.dump(osm, open("osm.json", "w"), separators=(",", ":"), ensure_ascii=False)
