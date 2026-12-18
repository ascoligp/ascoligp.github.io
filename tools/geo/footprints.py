"""Generate compact Ascoli geometry. Source data © OpenStreetMap contributors, ODbL 1.0.
Run from the folder containing outer.osm (map?bbox=13.558,42.842,13.595,42.865)
and area-<id>.osm multipolygon relation/full files. Requires Python and Shapely.
"""

import xml.etree.ElementTree as ET, collections, sys, glob, random, re, json
from pathlib import Path

from shapely.geometry import LineString, Polygon, Point, box
from shapely.ops import polygonize, unary_union

out = Path(sys.argv[1] if len(sys.argv) > 1 else "orig.json")
data = dict(buildings=[], roads=[], water=[], parks=[], trees=[], plazas=[], walls=[])
nodes, ways, relations = {}, {}, {}


def tags(el):
    return {e.get("k"): e.get("v") for e in el.findall("tag")}


def to_xz(e):
    return (float(e.get("lon")) - 13.581379) * 81680, (
        42.853849 - float(e.get("lat"))
    ) * 111100


bounds = box(-1710, -972, 947, 1050)


def compact(coords, closed=False):
    result = []
    for x, z in coords:
        p = [round(x, 1), round(z, 1)]
        if not result or result[-1] != p:
            result.append(p)
    if closed and len(result) > 1 and result[-1] == result[0]:
        result.pop()
    return result


for p in sorted(glob.glob("area-*.osm")) + ["outer.osm"]:
    r = ET.parse(p).getroot()
    for e in r.findall("node"):
        nodes[e.get("id")] = to_xz(e)
        if (
            p == "outer.osm"
            and tags(e).get("natural") == "tree"
            and bounds.contains(Point(to_xz(e)))
        ):
            data["trees"] += compact([to_xz(e)])
    for e in r.findall("way"):
        ways[e.get("id")] = ([nd.get("ref") for nd in e.findall("nd")], tags(e))
    for e in r.findall("relation"):
        if tags(e).get("type") == "multipolygon":
            relations[e.get("id")] = (
                [
                    (m.get("ref"), m.get("role"))
                    for m in e.findall("member")
                    if m.get("type") == "way"
                ],
                tags(e),
            )


def numeric(x):
    if x is None:
        return None
    match = re.match(r"(\d+(?:\.\d+)?)", x)
    if not match:
        return None
    return float(match.group(1))


def purpose(d):
    if d.get("man_made") == "tower" or d.get("building:part") == "tower":
        return "tower"
    if d.get("historic") == "city_gate":
        return "gate"
    if (
        d.get("building") in ["church", "chapel", "cathedral"]
        or d.get("amenity") == "place_of_worship"
        or d.get("building:part") == "church"
    ):
        return "church"
    if d.get("building") in ["no", "roof", "grandstand"] or d.get("location") == "underground":
        return None
    if d.get("building") or d.get("historic") in ["castle", "fort"]:
        if d.get("historic") in ["castle", "fort"]:
            return "castle"
        return d.get("building")


def surface(d):
    if d.get("natural") == "water" or d.get("water") == "river":
        return "water"
    if (
        d.get("landuse") in ["forest", "grass", "recreation_ground", "orchard"]
        or d.get("natural") in ["wood", "scrub"]
        or d.get("leisure") in ["park", "garden", "pitch", "playground", "dog_park"]
    ):
        return "parks"
    if d.get("highway") == "pedestrian" and (
        d.get("area") == "yes" or d.get("type") == "multipolygon"
    ):
        return "plazas"


def pieces(g):
    if g is None or g.is_empty:
        return
    if g.geom_type in ["Polygon", "LineString"]:
        yield g
    elif hasattr(g, "geoms"):
        for part in g.geoms:
            yield from pieces(part)


def waypts(way_id):
    return [nodes[n] for n in ways[way_id][0] if n in nodes]


def relgeom(mems):
    outer = []
    inner = []
    for ref, role in mems:
        if ref in ways:
            path = waypts(ref)
            if len(path) > 1:
                (inner if role == "inner" else outer).append(LineString(path))
    outer = list(polygonize(outer))
    if not outer:
        return None
    geo = unary_union([poly.buffer(0) if not poly.is_valid else poly for poly in outer])
    if inner:
        ins = list(polygonize(inner))
        if ins:
            geo = geo.difference(unary_union(ins))
    return geo


def store_area(ident, d, g):
    kind = purpose(d)
    area = surface(d)
    if g is None or not g.intersects(bounds) or not (kind or area):
        return
    if not g.is_valid:
        g = g.buffer(0)
    if not g.is_valid or g.is_empty:
        return
    if not kind:
        g = g.intersection(bounds)
    if kind:
        if g.area < 3 or g.area > 38000:
            return
        name = d.get("name", "")
        seed = random.Random(int(ident))
        height = numeric(d.get("height"))
        levels = numeric(d.get("building:levels"))
        if height and height > 0:
            counts["height tag"] += 1
        elif levels:
            height = levels * 3.25 + 1.15
            counts["levels"] += 1
        else:
            counts["estimated"] += 1
            height = {
                "tower": seed.choice([25, 29, 30, 31]),
                "gate": 12,
                "church": seed.choice([15, 17, 18, 19]),
                "castle": 14,
                "garage": 3,
                "garages": 3,
                "kiosk": 3,
                "stadium": 7,
                "house": 8.3,
                "detached": 8,
                "apartments": 15.3,
                "school": 13,
            }.get(kind, seed.choice([8.1, 10.3, 11.1, 11.5, 12.5, 13.2, 14.4, 15.1]))
            if kind == "yes" and g.area < 37:
                height = seed.choice([3.5, 4.5, 6.6])
            if name == "Bastione di Porta Romana":
                height = 14
            if name == "Torre del Cucco":
                height = 19
            if name == "Porta Tufilla":
                height = 13
        height = round(max(2.5, height), 1)
    for piece in pieces(g.simplify(0.13 if kind else 0.53, preserve_topology=True)):
        if piece.geom_type != "Polygon" or piece.area < 2:
            continue
        pts = compact(piece.exterior.coords, True)
        if len(pts) < 3:
            continue
        if kind:
            data["buildings"].append([height, kind, pts, name])
        else:
            data[area].append(pts)


counts = collections.Counter()
relation_outer = set()
for k, (members, d) in relations.items():
    if not purpose(d) and not surface(d):
        continue
    g = relgeom(members)
    if g is None:
        continue
    relation_outer.update(ref for ref, role in members if role != "inner")
    store_area(k, d, g)
for k, (nd, d) in ways.items():
    if not d or len(nd) < 2:
        continue
    pts = waypts(k)
    if len(pts) < 2:
        continue
    if (
        k not in relation_outer
        and (purpose(d) or surface(d))
        and len(pts) >= 4
        and pts[0] == pts[-1]
    ):
        store_area(k, d, Polygon(pts))
    h = d.get("highway")
    wall = d.get("barrier") in ["wall", "city_wall", "retaining_wall"]
    if not h and not wall:
        continue
    if (
        h in ["construction", "proposed"]
        or d.get("area") == "yes"
        or d.get("tunnel") == "yes"
    ):
        continue
    line = LineString(pts)
    if not line.intersects(bounds):
        continue
    lines = pieces(line.intersection(bounds).simplify(0.22))
    for seg in lines:
        if seg.geom_type != "LineString" or seg.length < 0.6:
            continue
        line_pts = compact(seg.coords)
        if len(line_pts) < 2:
            continue
        if wall:
            data["walls"].append(
                [
                    numeric(d.get("height"))
                    or (6 if d.get("barrier") == "city_wall" else 2.8),
                    line_pts,
                ]
            )
        if h:
            width = numeric(d.get("width")) or (
                {
                    "secondary": 8.4,
                    "secondary_link": 5.3,
                    "tertiary": 7,
                    "residential": 4.7,
                    "unclassified": 5.3,
                    "service": 3.3,
                    "pedestrian": 3.3,
                    "footway": 1.5,
                    "path": 1.1,
                    "cycleway": 1.7,
                    "trunk": 11,
                    "trunk_link": 6,
                    "track": 2.8,
                    "steps": 1.6,
                }.get(h, 4)
            )
            if numeric(d.get("lanes")):
                width = max(3.2, min(13.5, numeric(d.get("lanes")) * 3.18 + 0.6))
            data["roads"].append([round(width, 1), h, line_pts, d.get("name", "")])
data["buildings"].sort(
    key=lambda obj: sum((x + 420) ** 2 + z**2 for x, z in obj[2]) / len(obj[2])
)
data["meta"] = {
    "credit": "© OpenStreetMap contributors",
    "odbl": "https://www.openstreetmap.org/copyright",
    "source": "https://api.openstreetmap.org/api/0.6/map?bbox=13.558,42.842,13.595,42.865",
    "projection": "x=(lon-13.581379)*81680, z=(42.853849-lat)*111100",
    "note": "Footprints simplified, courtyard holes filled. Heights from OSM where available, otherwise inferred. Widths estimated from road type and lane count.",
}
out.parent.mkdir(parents=True, exist_ok=True)
text = json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
out.write_text(text)
print("Bytes", out.stat().st_size)
print({k: len(v) for k, v in data.items()}, counts)
print(collections.Counter(b[1] for b in data["buildings"]))
for k in ["parks", "water", "plazas"]:
    p = [Polygon(x) for x in data[k]]
    print(
        k,
        "area",
        int(sum(x.area for x in p)),
        "invalid",
        len([x for x in p if not x.is_valid]),
    )
print("Named buildings", len([b for b in data["buildings"] if b[3]]))
print(
    "Invalid building polygons",
    [(b[3], b[1]) for b in data["buildings"] if not Polygon(b[2]).is_valid],
)
