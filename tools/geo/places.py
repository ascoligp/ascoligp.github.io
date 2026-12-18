"""Build local sightline references from OSM and the sampled race and pit lanes."""

import json
import math
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
import shapely as S
from scipy.spatial import cKDTree

local = Path(__file__).resolve().parents[2] / "modeling"
manifest = local / "photos.json"
photos = {}
for item in json.loads(manifest.read_text(encoding="utf-8")) if manifest.exists() else []:
    photos.setdefault(item["osm"], []).append(dict(item, file="photos/" + item["file"]))

tr = json.loads(Path("track.json").read_text(encoding="utf-8"))
axes = [np.array(tr[k])[:, :2] for k in ("points", "pit")]
samples = np.concatenate(axes)
tree = cKDTree(samples)
# Use original footprints, before buildings were cut back to widen the course.
city = json.loads(Path("orig.json").read_text(encoding="utf-8"))
blocks = [S.Polygon(b[2]).buffer(0) for b in city["buildings"]]
walls = [S.LineString(p) for h, p in city["walls"] if h >= 1.5]
obstacles = S.STRtree(blocks + walls)


def ll(x, z):
    return [round(13.581379 + x / 81680, 7), round(42.853849 - z / 111100, 7)]


def dump(name, features):
    data = dict(type="FeatureCollection", attribution="© OpenStreetMap contributors · ODbL 1.0",
                license="https://opendatacommons.org/licenses/odbl/1-0/", features=features)
    Path(name + ".geojson").write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n",
                                       encoding="utf-8")


dump("circuit", [
    dict(type="Feature", geometry=dict(type="LineString", coordinates=[
        ll(*p) for p in (list(line) + ([] if i else [line[0]]))]),
        properties=dict(name=["Cento Torri", "Jolly"][i],
                        length_m=tr[["length", "pitLength"][i]], status="adapted circuit"))
    for i, line in enumerate(axes)
])


def view(target, radius):
    """Choose the closest clear approach, allowing a side view but no rear views."""
    indices = tree.query_ball_point(target, radius)
    for i in sorted(indices, key=lambda i: math.dist(samples[i], target)):
        pit = i >= len(axes[0])
        j = i - len(axes[0]) if pit else i
        line = axes[pit]
        eye = samples[i]
        delta = target - eye
        distance = math.hypot(*delta)
        if distance < 1:
            continue
        forward = line[min(j+1, len(line)-1) if pit else (j+1) % len(line)] - line[max(0, j-1) if pit else j-1]
        if forward @ delta < 0:
            continue
        # Stop just short of the target so its own wall is not an obstruction.
        ray = S.LineString([eye, target - delta * (0.25 / distance)])
        if len(obstacles.query(ray, predicate="intersects")):
            continue
        metre = round(j * (tr["pitLength"] / (len(line)-1) if pit else tr["length"] / len(line)), 1)
        street = "Jolly" if pit else next((n for m, n in reversed(tr["names"]) if metre >= m),
                                         "Corso Vittorio Emanuele")
        lon, lat = ll(*eye)
        heading = round(math.degrees(math.atan2(delta[0], -delta[1]))) % 360
        cross = forward[0]*delta[1] - forward[1]*delta[0]
        return dict(route="pit" if pit else "race", metre=metre, street=street,
                    side="right" if cross > 0 else "left", distance_m=round(distance, 2),
                    camera=[lon, lat], heading=heading,
                    street_view_url=f"https://www.google.com/maps/@?api=1&map_action=pano&viewpoint={lat},{lon}&heading={heading}&pitch=4&fov=83")


def targets(element):
    if element.tag == "node":
        point = S.Point(nodes[element.get("id")])
        # A shop pin may be just inside a building. Use its nearest exterior only.
        for i in obstacles.query(point, predicate="within"):
            if i < len(blocks):
                edge = blocks[i].boundary
                if edge.distance(point) > 5:
                    return
                point = edge.interpolate(edge.project(point))
                yield point.coords[0], "inferred_frontage"
                return
        yield point.coords[0], "node"
        return
    ids = [element.get("id")] if element.tag == "way" else [
        m.get("ref") for m in element.findall("member")
        if m.get("type") == "way" and m.get("role") != "inner"]
    for ref in ids:
        path = ways.get(ref, [])
        if len(path) < 2:
            continue
        edge = S.LineString(path)
        # Sample long facades and squares along their edges, never through a centroid.
        count = max(1, math.ceil(edge.length / 5))
        for k in range(count):
            yield edge.interpolate((k + 0.5) / count, normalized=True).coords[0], "edge"


osm = ET.parse("outer.osm").getroot()
nodes = {e.get("id"): ((float(e.get("lon")) - 13.581379)*81680,
                       (42.853849 - float(e.get("lat")))*111100) for e in osm.findall("node")}
ways = {e.get("id"): [nodes[n.get("ref")] for n in e.findall("nd") if n.get("ref") in nodes]
        for e in osm.findall("way")}
categories = "historic shop amenity tourism leisure public_transport craft man_made barrier entrance natural highway place building".split()
details = "addr:street building:levels building:material building:colour roof:shape roof:material roof:colour height width material colour surface brand wikidata wikipedia species shelter bench crossing".split()
allowed = dict(highway={"crossing", "stop", "give_way", "street_lamp", "traffic_signals", "bus_stop", "steps"},
               natural={"tree"}, place={"square"}, public_transport={"platform"},
               barrier={"wall", "city_wall", "gate", "fence", "bollard", "lift_gate"},
               man_made={"tower", "bridge", "street_cabinet", "water_tap"})
features = []
for e in osm:
    if e.tag not in ("node", "way", "relation") or e.find("tag") is None:
        continue
    key = e.tag + "/" + e.get("id")
    tags = {t.get("k"): t.get("v") for t in e.findall("tag")}
    if (tags.get("location") == "underground" or tags.get("indoor") == "yes"
            or tags.get("level", "0") not in ("0", "0;1") or tags.get("building") == "grandstand"
            or tags.get("parking") in ("underground", "multi-storey")
            or tags.get("type") in ("route", "route_master", "site", "associatedStreet")):
        continue
    pictures = photos.get(key, [])
    category = next((k for k in categories if k in tags and tags[k] != "no"
                     and (k not in allowed or tags[k] in allowed[k])), None)
    if not category and not pictures:
        continue
    category = category or "landmark"
    kind = tags.get(category, category)
    if category == "building" and not tags.get("name"):
        continue
    if kind in {"dentist", "doctors", "clinic", "apartment", "guest_house", "language_school",
                "driving_school", "school", "music_school", "social_facility", "stop_position"}:
        continue
    radius = 85 if category in ("historic", "building", "landmark", "place") or pictures else 32
    candidates = list(targets(e))
    if not candidates:
        continue
    distances = tree.query([p for p, method in candidates])[0]
    for k in np.argsort(distances):
        if distances[k] > radius:
            break
        pos, method = candidates[k]
        seen = view(pos, radius)
        if seen:
            name = tags.get("name") or (pictures[0]["location"] if pictures else kind)
            props = dict(name=name, category=category, kind=kind, source="https://www.openstreetmap.org/"+key,
                         osm_timestamp=e.get("timestamp"), position_method=method,
                         tags={k: tags[k] for k in categories+details if k in tags},
                         photos=pictures, **seen)
            features.append(dict(type="Feature", id=key, properties=props,
                                 geometry=dict(type="Point", coordinates=ll(*pos))))
            break
features.sort(key=lambda f: (f["properties"]["route"], f["properties"]["metre"], f["id"]))
dump("amenities", features)
print(len(features), "sightlines from the race or pit lane")

# Record the actual game wall endpoints so a model can be placed in local metres.
# Test the middle of each segment against the same original obstructions.
facades = []
game = json.loads(Path("osm.json").read_text(encoding="utf-8"))
for index, (height, kind, ring, name) in enumerate(game["buildings"]):
    for edge, (a, b) in enumerate(zip(ring, ring[1:] + ring[:1])):
        width = math.dist(a, b)
        if width < 1.5:
            continue
        middle = (np.array(a) + b) * 0.5
        seen = view(middle, 50)
        if not seen:
            continue
        props = dict(building_index=index, name=name, kind=kind, endpoints_xz=[a, b],
                     game_height_m=height, width_m=round(width, 2), **seen)
        facades.append(dict(type="Feature", id=f"{index}/{edge}", properties=props,
                            geometry=dict(type="LineString", coordinates=[ll(*a), ll(*b)])))
facades.sort(key=lambda f: (f["properties"]["route"], f["properties"]["metre"], f["id"]))
dump("facades", facades)
print(len(facades), "visible wall midpoints")
