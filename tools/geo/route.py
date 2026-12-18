import xml.etree.ElementTree as ET, math

xml = ET.parse("centre.osm").getroot()
N = {
    n.get("id"): (
        (float(n.get("lon")) - 13.581379) * 81680,
        (42.853849 - float(n.get("lat"))) * 111100,
    )
    for n in xml.findall("node")
}
W = {
    w.get("id"): (
        [v.get("ref") for v in w.findall("nd")],
        {t.get("k"): t.get("v") for t in w.findall("tag")},
    )
    for w in xml.findall("way")
}

import numpy as np, json
from scipy.interpolate import RegularGridInterpolator
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree

D = "./"
main = [
    -41224112,
    -549419387,
    -76371480,
    41207190,
    41207202,
    41207198,
    459347766,
    459347765,
    -19063264,
    19063341,
    54664943,
    35053054,
    1277773969,
    37222227,
    430601740,
    35053056,
    1223098257,
    35053292,
    19181910,
    786241635,
    786208210,
    19391836,
    786206775,
    991789409,
    -53142757,
    -34314625,
    -1263683109,
    -35054487,
    -1416342729,
    -1421924623,
    -39233781,
    -19063627,
    -39231374,
    -782650123,
    -786247359,
    -785795524,
    -1277773970,
    -74435568,
    -1337615112,
    -1337615111,
    -39131125,
]
pits = [
    19065710,
    19065315,
    1001537980,
    665215080,
    1306405163,
    664735557,
    1007069784,
    1007070212,
    1007070213,
    55023378,
    398598948,
    785390798,
]


def make(j):
    a = []
    labels = []
    for w in j:
        ns, t = W[str(abs(w))]
        pts = [N[n] for n in (ns if w > 0 else ns[::-1])]
        if w == -19063264:
            pts = pts[3:]
        if len(a) and math.dist(pts[0], a[-1]) > 0.1:
            raise ValueError(f"Disconnected OSM segment {w}")
        if not labels or t["name"] != labels[-1][1]:
            labels.append((pts[0], t["name"]))
        a += pts[1:] if len(a) else pts
    return a, labels


a, lab = make(main)
b, lab2 = make(pits)

# Port Tufilla serpentine -- open up the two 3 metre hairpins for track width.
a[15:45] = [
    (287, -37),
    (270, -57),
    (252, -90),
    (249, -103),
    (248, -111),
    (250, -117),
    (254, -120),
    (259, -120),
    (264, -117),
    (266, -111),
    (266, -100),
    (268, -94),
    (278, -75),
    (283, -70),
    (290, -69),
    (296, -73),
    (297, -79),
    (294, -85),
    (286, -93),
    (283, -99),
    (281, -112),
    (275, -125),
]
assert math.dist(a[-1], a[0]) < 0.01
# Follow the open stone apron to give the northern facades a little more space.
a = [
    (
        x,
        z + max(0, min(1, (x + 411) / 34, (-269 - x) / 36)) * 1.65
        if -411 < x < -269 and z > 0
        else z,
    )
    for x, z in a[:-1]
]
a = a[3:] + a[:3]
# Through the gap south of the Baptistery, then left around Porta della Musa
# and right again to join the Corso. Keep the two OSM building outlines intact.
start = next(i for i, (x, z) in enumerate(a) if -264 < x < -262 and 20 < z < 23)
end = next(i for i, (x, z) in enumerate(a) if -182 < x < -181 and 9 < z < 11)
a[start:end] = [
    (-263, 21.3), (-251, 19.9), (-241, 19.2), (-231, 18.4),
    (-223, 18.25), (-215, 11.4), (-212, 11.0), (-201, 11.0), (-191, 10.7),
]
a = [(0, 0)] + a[1:] + [a[0], (0, 0)]
a = np.array(a)
g = json.load(open("dem.json"))
dem = np.array(g["data"]).reshape(g["height"], g["width"])
height = RegularGridInterpolator(
    (
        np.linspace(
            (42.853849 - g["north"]) * 111100, (42.853849 - g["south"]) * 111100, 513
        ),
        np.linspace(
            (g["west"] - 13.581379) * 81680, (g["east"] - 13.581379) * 81680, 513
        ),
    ),
    dem,
)


def arc(p):
    return np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]


def resample(P, s=2):
    A = arc(P)
    L = A[-1]
    return np.stack(
        [np.interp(np.linspace(0, L, round(L / s) + 1), A, d) for d in P.T], axis=-1
    )


def line(p, main=True):
    pts = resample(np.array(p), 0.5)
    pts = gaussian_filter1d(
        pts, 10 if main else 9, axis=0, mode="wrap" if main else "nearest"
    )
    if main:
        pts[-1] = pts[0]
    pts = resample(pts, 1.8)
    h = height(pts[:, ::-1])
    h = gaussian_filter1d(h, 30 if main else 23, mode="wrap" if main else "nearest")
    grad = np.diff(h) / 1.8
    print("len", arc(pts)[-1], "heights", h.min(), h.max(), grad.min(), grad.max())
    if main:
        h[-1] = h[0]
    return np.c_[pts, h]


P = line(a)
dist = arc(P[:, :2])
L = dist[-1]
T = cKDTree(P[:, :2])


def at(xz):
    return T.query(xz)[1]


ent = at(b[0])
ext = at(b[-1])
print("enter", ent, dist[ent], "exit", ext, dist[ext])
B = line([*P[ent - 14 : ent - 6, :2], *b, *P[ext + 8 : ext + 16, :2]], False)
B[0] = P[ent - 14]
B[-1] = P[ext + 15]
B = resample(B[:, :2], 1.8)
B = np.c_[B, height(B[:, ::-1])]
B[:, 2] = gaussian_filter1d(
    np.interp(
        np.linspace(0, 1, len(B)),
        [0, 0.21, 0.56, 0.87, 1],
        [P[ent - 14, 2], B[45, 2], B[len(B) // 2, 2], P[ext + 15, 2], P[ext + 15, 2]],
    ),
    4,
)
# Match the main carriageway near both pit junctions by projecting onto its axis.
for p in B:
    i = at(p[:2])
    j = i if i < len(P) - 1 else 0
    d = P[j + 1, :2] - P[j - 1 if j else -2, :2]
    along = dist[j] + np.dot(p[:2] - P[j, :2], d) / np.linalg.norm(d)
    t = np.clip((math.dist(p[:2], P[i, :2]) - 14) / 64, 0, 1)
    t = t * t * (3 - 2 * t)
    p[2] = t * p[2] + (1 - t) * np.interp(along % L, dist, P[:, 2])
print("pit length", arc(B[:, :2])[-1])
names = [[round(dist[at(xz)], 1), s] for xz, s in lab]
names.sort()
names = [n for i, n in enumerate(names) if not (i and names[i - 1][1] == n[1])]
print(names)
print("road h", [(int(i), int(P[at(xz)][2])) for (i, s), (xz, t) in zip(names, lab)])
print("step", L / (len(P) - 1))
out = dict(
    points=P[:-1].round(3).tolist(),
    length=round(L, 2),
    names=names,
    entry=round(dist[ent - 14], 2),
    exit=round(dist[ext + 15], 2),
    pit=B.round(3).tolist(),
    pitLength=round(arc(B[:, :2])[-1], 2),
    source="© OpenStreetMap contributors · ODbL 1.0; Copernicus EU-DEM, adapted for gameplay",
)
json.dump(out, open(D + "track.json", "w"), separators=(",", ":"), ensure_ascii=False)

from scipy.ndimage import gaussian_filter

# A graded terrain, with progressively wider sample spacing outside the racing district
E = np.r_[P, B]
tree = cKDTree(E[:, :2])


def axis(l, r, a, b):
    return np.unique(
        np.r_[np.linspace(l, a, 52)[:-1], np.arange(a, b, 8), np.linspace(b, r, 52)]
    )


xs = axis((g["west"] - 13.581379) * 81680, (g["east"] - 13.581379) * 81680, -1336, 520)
zs = axis(
    (42.853849 - g["north"]) * 111100, (42.853849 - g["south"]) * 111100, -610, 710
)
grid = np.stack(np.meshgrid(xs, zs), axis=-1).reshape(-1, 2)
ds, ii = tree.query(grid, k=6)
near = ds[:, 0]
blend = np.clip((near - 13) / 40, 0, 1)
blend = blend**2 * (3 - 2 * blend)
h = (E[ii, 2].mean(axis=1) - 1.12) * (1 - blend) + height(grid[:, ::-1]) * blend
h = h.reshape(len(zs), len(xs))
h1 = gaussian_filter(h, 1.3)
h = np.minimum(h, h1 + 0.05)
h = h.round(2)
json.dump(
    dict(x=xs.round(2).tolist(), z=zs.round(2).tolist(), h=h.ravel().tolist()),
    open(D + "land.json", "w"),
    separators=(",", ":"),
)
