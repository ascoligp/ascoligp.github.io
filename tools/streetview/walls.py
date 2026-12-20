"""One Street View photo per visible wall, for surveying the buildings one by one.

Reads modeling/facades.geojson (tools/geo/places.py: every wall with a clear view from
the race or pit lane) and, for each wall, looks for the panorama that sees it most
squarely: one standing in front of the wall, or else the one nearest to the place on
the course from which the wall is seen. The photo is framed on the wall's two ends and
its estimated height.

Output goes to modeling/walls (ignored by git): index.json plus BUILDING-EDGE.jpg.
The licence boundary of fetch.py applies: the photos are private references and never
enter public/ or dist/. The key is read from GOOGLE_MAPS_API_KEY and never printed.
Runs are resumable.

    python3 tools/streetview/walls.py                 # every wall
    python3 tools/streetview/walls.py --building 191  # the walls of one building
    python3 tools/streetview/walls.py --redo          # another panorama for the unreadable walls

--redo takes again the walls that have no photo, whose photo is a visitor's photosphere
(often an interior) or that modeling/survey.json records as not visible. It only accepts
a panorama that wall has not tried yet, and moves the old photo to modeling/walls/old.
"""
import argparse, json, math, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fetch import ROOT, metadata, image  # noqa: E402

SRC = os.path.join(ROOT, 'modeling', 'facades.geojson')
OUT = os.path.join(ROOT, 'modeling', 'walls')
EYE = 2.5  # camera height above the road, metres


def ll(x, z):
    return 42.853849 - z / 111100, 13.581379 + x / 81680


def xz(lat, lon):
    return (lon - 13.581379) * 81680, (42.853849 - lat) * 111100


def crosses(p, q, a, b):
    """Do segments pq and ab properly intersect?"""
    def side(u, v, w):
        return (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0])
    return side(p, q, a) * side(p, q, b) < 0 and side(a, b, p) * side(a, b, q) < 0


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('--building', type=int, default=None, help='only this building index')
    ap.add_argument('--limit', type=int, default=0, help='stop after this many walls')
    ap.add_argument('--size', default='640x640')
    ap.add_argument('--redo', action='store_true', help='try another panorama for the walls that could not be read')
    a = ap.parse_args()
    key = os.environ.get('GOOGLE_MAPS_API_KEY') or sys.exit('GOOGLE_MAPS_API_KEY is not set')
    os.makedirs(OUT, exist_ok=True)
    feats = json.load(open(SRC, encoding='utf-8'))['features']
    osm = json.load(open(os.path.join(ROOT, 'public', 'geo', 'osm.json')))
    edges = []  # every building edge, to test sightlines
    for _, _, poly, _ in osm['buildings']:
        for i in range(len(poly) - 1):
            edges.append((poly[i], poly[i + 1]))
    ipath = os.path.join(OUT, 'index.json')
    index = json.load(open(ipath)) if os.path.exists(ipath) else {}
    unread = set()
    spath = os.path.join(ROOT, 'modeling', 'survey.json')
    if a.redo and os.path.exists(spath):
        unread = {r['id'] for r in json.load(open(spath)) if r.get('visible') == 'no'}
    done = 0
    for f in feats:
        p = f['properties']
        wid = f['id'].replace('/', '-')
        if a.building is not None and p['building_index'] != a.building:
            continue
        old = index.get(wid, {})
        tried = set(old.get('tried', [])) | ({old['pano']} if old.get('pano') else set())
        again = a.redo and not old.get('redone') and (old.get('status') != 'ok' or wid in unread
                                                    or 'Google' not in (old.get('copyright') or ''))
        if wid in index and not again and (old.get('status') != 'ok' or os.path.exists(os.path.join(OUT, wid + '.jpg'))):
            if old.get('status') == 'ok':
                index[wid]['monument'] = p.get('monument')  # a 3D Warehouse model stands here
            continue
        A, B = p['endpoints_xz']
        mid = ((A[0] + B[0]) / 2, (A[1] + B[1]) / 2)
        L = math.dist(A, B)
        cam = xz(p['camera'][1], p['camera'][0])
        n = ((B[1] - A[1]) / L, -(B[0] - A[0]) / L)
        if (cam[0] - mid[0]) * n[0] + (cam[1] - mid[1]) * n[1] < 0:
            n = (-n[0], -n[1])  # outward: the side the course sees
        u = ((B[0] - A[0]) / L, (B[1] - A[1]) / L)
        # three points just in front of the wall, to test how much of it a panorama sees
        fronts = [(A[0] + u[0] * L * t + n[0] * 0.6, A[1] + u[1] * L * t + n[1] * 0.6) for t in (0.25, 0.5, 0.75)]
        stand = min(max(p['distance_m'], 8.0), 15.0)
        wide = min(max(L * 0.6, 12.0), 35.0)  # far enough back for the whole wall to fit
        spots = [(mid[0] + n[0] * r_ + u[0] * t, mid[1] + n[1] * r_ + u[1] * t)
                 for r_ in sorted({stand, wide, 22.0, 32.0}) for t in ((0, -L / 3, L / 3) if L > 12 else (0,))] + [cam]
        best, seen = None, set()
        for c in spots:
            lat, lon = ll(*c)
            m = metadata(dict(lat=lat, lon=lon), 25, key)
            # visitors' photospheres are often interiors or courtyards: only Google's own runs
            if m.get('status') != 'OK' or m['pano_id'] in seen or m['pano_id'] in tried or 'Google' not in m.get('copyright', ''):
                continue
            seen.add(m['pano_id'])
            e = xz(m['location']['lat'], m['location']['lng'])
            d = math.dist(e, mid)
            if d < 3 or d > 70:
                continue
            square = ((e[0] - mid[0]) * n[0] + (e[1] - mid[1]) * n[1]) / d  # 1 = head on
            clear = sum(not any(crosses(e, q, v, w) for v, w in edges) for q in fronts) / 3
            fits = 2 * math.degrees(math.atan2(L / 2, d)) < 106
            score = square + clear + (0.5 if fits else 0) - d / 200
            if square > 0.1 and (best is None or score > best[0]):
                best = (score, m, e, d, square, clear)
        if best is None:
            if old.get('status') == 'ok':  # nothing new: the photo it has stays
                index[wid]['redone'] = 'no other panorama'
            else:
                index[wid] = dict(building=p['building_index'], status='no panorama')
            print(f'{wid}: no {"other " if tried else ""}panorama')
            continue
        _, m, e, d, square, clear = best
        if os.path.exists(os.path.join(OUT, wid + '.jpg')):
            os.makedirs(os.path.join(OUT, 'old'), exist_ok=True)
            os.replace(os.path.join(OUT, wid + '.jpg'), os.path.join(OUT, 'old', f'{wid}-{old.get("pano", "x")[:8]}.jpg'))
        # bearings of the two ends: clockwise from north, with Z pointing south
        bear = [math.degrees(math.atan2(q[0] - e[0], -(q[1] - e[1]))) for q in (A, B)]
        span = (bear[1] - bear[0] + 180) % 360 - 180
        heading = (bear[0] + span / 2) % 360
        dn = max(min(math.dist(e, A), math.dist(e, B), d), 3.0)
        up = math.degrees(math.atan2(p['game_height_m'] + 3 - EYE, dn))
        down = math.degrees(math.atan2(-EYE, dn))
        fov = min(max(abs(span) + 14, up - down + 8, 40), 120)
        pitch = min(max((up + down) / 2, -5), 45)
        ok = image(os.path.join(OUT, wid + '.jpg'),
                   dict(size=a.size, pano=m['pano_id'], heading=f'{heading:.1f}', pitch=f'{pitch:.1f}', fov=f'{fov:.0f}'), key)
        index[wid] = dict(building=p['building_index'], name=p['name'], kind=p['kind'], street=p['street'], route=p['route'],
                          metre=p['metre'], side=p['side'], width=p['width_m'], height=p['game_height_m'],
                          endpoints_xz=[A, B], pano=m['pano_id'], date=m.get('date'), copyright=m.get('copyright'),
                          eye_xz=[round(e[0], 2), round(e[1], 2)], distance=round(d, 1), square=round(square, 2),
                          clear=round(clear, 2), tried=sorted(tried), redone=bool(tried) or None,
                          heading=round(heading, 1), pitch=round(pitch, 1), fov=round(fov), monument=p.get('monument'),
                          status='ok' if ok else 'failed')
        done += 1
        if done % 20 == 0:
            json.dump(index, open(ipath, 'w'), indent=1)
            print(f'{done} photos', flush=True)
        if a.limit and done >= a.limit:
            break
    json.dump(index, open(ipath, 'w'), indent=1)
    got = sum(1 for v in index.values() if v.get('status') == 'ok')
    print(f'{got} walls photographed, {len(index) - got} without a photo, of {len(feats)}')


if __name__ == '__main__':
    main()
