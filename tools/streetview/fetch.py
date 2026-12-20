"""Street View reference photos along the lap, for local modeling only.

Samples the closed lap of public/geo/track.json every --step metres, works out the
direction of travel from the neighbouring points and, for each sample, asks the free
Street View metadata endpoint for an outdoor panorama within --radius metres. When one
exists it downloads Street View Static images of that exact panorama.

Views are comma-separated turns from the direction of travel: f (0), fr (45), r (90),
br (135), b (180), bl (225), l (270), fl (315). Eight 90-degree views cover the whole
panorama, which is what facade texturing needs. A panorama already used by an earlier
sample is recorded as a duplicate and not downloaded again.

Output goes to modeling/streetview[/TAG] (ignored by git): samples.json plus img/NN-v.jpg.
Google's terms do not allow redistributing these images or shipping content derived
from them, so nothing from that folder may enter public/ or dist/.

The key is read from GOOGLE_MAPS_API_KEY and never printed. The run is resumable:
existing images are kept and only missing ones are requested.

    python3 tools/streetview/fetch.py                  # forward views, 50 m spacing
    python3 tools/streetview/fetch.py --views f,l,r --first 0 --last 11
    python3 tools/streetview/fetch.py --tag step10 --step 10 --views f,fr,r,br,b,bl,l,fl --from-m 3080 --to-m 230
"""
import argparse, bisect, json, math, os, sys, time, urllib.error, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TRACK = os.path.join(ROOT, 'public', 'geo', 'track.json')
OUT = os.path.join(ROOT, 'modeling', 'streetview')
META = 'https://maps.googleapis.com/maps/api/streetview/metadata'
IMG = 'https://maps.googleapis.com/maps/api/streetview'
TURN = {'f': 0, 'fr': 45, 'r': 90, 'br': 135, 'b': 180, 'bl': 225, 'l': 270, 'fl': 315}


def to_ll(x, z):
    """Local metres (X east, Z south) to WGS84, as in docs/GEOGRAPHY.md."""
    return 42.853849 - z / 111100, 13.581379 + x / 81680


def to_xz(lat, lon):
    return (lon - 13.581379) * 81680, (42.853849 - lat) * 111100


def samples(step=50.0, nb=9.0):
    d = json.load(open(TRACK))
    P = d['points']
    cum = [0.0]
    for i in range(1, len(P)):
        cum.append(cum[-1] + math.dist(P[i - 1][:2], P[i][:2]))
    closing = math.dist(P[-1][:2], P[0][:2])
    total = cum[-1] + closing

    def at(s):
        s %= total
        if s >= cum[-1]:
            a, b, t = P[-1], P[0], (s - cum[-1]) / closing
        else:
            i = bisect.bisect_right(cum, s) - 1
            a, b, t = P[i], P[i + 1], (s - cum[i]) / (cum[i + 1] - cum[i])
        return [a[k] + (b[k] - a[k]) * t for k in range(3)]

    names = sorted(d['names'])

    def name_at(s):
        cur = names[-1][1]  # closed lap: before the first label the last street continues
        for dd, nm in names:
            if s >= dd:
                cur = nm
        return cur

    out, k = [], 0
    while k * step < total - step / 2:
        s = k * step
        x, z, h = at(s)
        xa, za, _ = at(s + nb)
        xb, zb, _ = at(s - nb)
        heading = (math.degrees(math.atan2(xa - xb, -(za - zb))) + 360) % 360  # 0 = north
        lat, lon = to_ll(x, z)
        out.append(dict(i=k, s=round(s, 1), x=round(x, 2), z=round(z, 2), h=round(h, 2),
                        lat=round(lat, 7), lon=round(lon, 7), heading=round(heading, 1), name=name_at(s)))
        k += 1
    return out, total


def hav(lat1, lon1, lat2, lon2):
    R = 6371000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    return 2 * R * math.asin(math.sqrt(a))


def get(url, params, key, binary=False):
    q = dict(params, key=key)
    with urllib.request.urlopen(url + '?' + urllib.parse.urlencode(q), timeout=30) as r:
        data = r.read()
    return data if binary else json.loads(data)


def metadata(p, radius, key):
    # Right after billing is enabled Google answers REQUEST_DENIED intermittently: back off.
    for attempt in range(6):
        m = get(META, dict(location=f"{p['lat']},{p['lon']}", radius=f'{radius:g}', source='outdoor'), key)
        if m.get('status') != 'REQUEST_DENIED':
            return m
        time.sleep(10 * 2 ** attempt)
    sys.exit('REQUEST_DENIED: ' + m.get('error_message', ''))


def image(path, params, key):
    for attempt in range(5):
        if os.path.exists(path):
            return True
        try:
            data = get(IMG, params, key, binary=True)
            with open(path, 'wb') as f:
                f.write(data)
        except urllib.error.HTTPError as e:  # occasional transient 403
            print(f'  retry {attempt}: HTTP {e.code}')
            time.sleep(2 ** attempt)
    return os.path.exists(path)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('--step', type=float, default=50.0)
    ap.add_argument('--radius', type=float, default=30.0)
    ap.add_argument('--views', default='f', help='comma-separated: ' + ','.join(TURN))
    ap.add_argument('--first', type=int, default=0)
    ap.add_argument('--last', type=int, default=10 ** 6)
    ap.add_argument('--from-m', type=float, default=None, help='only samples from this lap distance...')
    ap.add_argument('--to-m', type=float, default=None, help='...to this one; wraps past the line')
    ap.add_argument('--tag', default='', help='subfolder of modeling/streetview for this dataset')
    ap.add_argument('--size', default='640x400')
    ap.add_argument('--fov', type=float, default=90)
    a = ap.parse_args()
    key = os.environ.get('GOOGLE_MAPS_API_KEY') or sys.exit('GOOGLE_MAPS_API_KEY is not set')
    views = a.views.split(',')
    bad = [v for v in views if v not in TURN]
    if bad:
        sys.exit(f'unknown views {bad}')
    out = os.path.join(OUT, a.tag)
    os.makedirs(os.path.join(out, 'img'), exist_ok=True)
    store = os.path.join(out, 'samples.json')
    old = {p['i']: p for p in json.load(open(store))['points']} if os.path.exists(store) else {}
    pts, total = samples(a.step)

    def wanted(p):
        if not a.first <= p['i'] <= a.last:
            return False
        if a.from_m is None:
            return True
        lo, hi = a.from_m % total, (a.to_m if a.to_m is not None else total) % total
        return lo <= p['s'] <= hi if lo <= hi else (p['s'] >= lo or p['s'] <= hi)

    seen = {}
    for p in pts:
        prev = old.get(p['i'], {})
        if prev.get('pano') and prev.get('views') and not prev.get('dup_of'):
            seen.setdefault(prev['pano'], p['i'])
    for p in pts:
        prev = old.get(p['i'], {})
        if not wanted(p):
            pts[p['i']] = prev or p
            continue
        m = metadata(p, a.radius, key)
        p['status'] = m.get('status')
        if p['status'] == 'OK':
            d = hav(p['lat'], p['lon'], m['location']['lat'], m['location']['lng'])
            px, pz = to_xz(m['location']['lat'], m['location']['lng'])
            p.update(pano=m['pano_id'], pano_dist=round(d, 1), pano_x=round(px, 2), pano_z=round(pz, 2),
                     date=m.get('date'), copyright=m.get('copyright'))
            got = dict(prev.get('views', {}))
            first = seen.setdefault(m['pano_id'], p['i'])
            if first != p['i']:
                p['dup_of'] = first
            elif d <= a.radius:
                for v in views:
                    heading = round((p['heading'] + TURN[v]) % 360, 1)
                    rel = f"img/{p['i']:02d}-{v}.jpg"
                    if image(os.path.join(out, rel), dict(pano=m['pano_id'], size=a.size, fov=f'{a.fov:g}',
                                                          heading=heading, pitch=0), key):
                        got[v] = dict(img=rel, heading=heading, fov=a.fov, size=a.size, pitch=0)
            p['views'] = got
        print(p['i'], p['s'], p['status'], p.get('pano_dist'), f"dup of {p['dup_of']}" if 'dup_of' in p else ','.join(p.get('views', {})), p['name'])
        time.sleep(0.1)
    json.dump(dict(step=a.step, radius=a.radius, total=round(total, 2), points=pts),
              open(store, 'w'), indent=1, ensure_ascii=False)


if __name__ == '__main__':
    main()
