"""The wall survey: hand the wall photos out to be read, and collect what comes back.

Each photo of modeling/walls (walls.py) is read by eye against the brief in
tools/streetview/SURVEY.md, which fixes one JSON record per wall: storeys, bays,
material, colour, ground floor, shutters, balconies, roof. The records drive
tools/blender/city.py --survey. Everything stays in modeling/ (ignored by git): the
records describe Street View photos and follow their licence boundary.

    python3 tools/streetview/survey.py chunks --size 50   # walls still to read -> survey/chunk-N.json
    python3 tools/streetview/survey.py merge              # survey/out-*.json -> survey.json
"""
import argparse, glob, json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fetch import ROOT  # noqa: E402

MOD = os.path.join(ROOT, 'modeling')
DIR = os.path.join(MOD, 'survey')
OUT = os.path.join(MOD, 'survey.json')
ENUMS = dict(
    visible=('yes', 'partial', 'no'),
    material=('travertine_ashlar', 'rubble_stone', 'brick', 'plaster', 'stone_ground_plaster_above', 'concrete_modern', 'glass_modern'),
    ground=('shops', 'doors', 'garages', 'arcade', 'blank', 'mixed'),
    window_shape=('rect', 'arched', 'mixed', 'none'),
    shutters=('louvred', 'roller', 'none', 'mixed'),
    balcony_type=('iron', 'concrete', 'stone'),
    roof=('tile_eaves', 'cornice', 'flat', 'not_visible'),
    era=('medieval', 'renaissance_baroque', 'nineteenth', 'early_20c', 'postwar_modern', 'contemporary'),
)
KEYS = ('id', 'visible', 'floors', 'bays', 'material', 'color', 'ground', 'shop_fraction', 'portal', 'window_shape', 'surrounds',
        'shutters', 'shutter_color', 'balconies', 'balcony_type', 'roof', 'era', 'features', 'confidence', 'note')


def load(path, default):
    return json.load(open(path, encoding='utf-8')) if os.path.exists(path) else default


def chunks(a):
    index = load(os.path.join(MOD, 'walls', 'index.json'), {})
    done = {r['id']: r for r in load(OUT, [])}
    todo = []
    for k, v in sorted(index.items(), key=lambda q: (q[1]['building'], q[0])):
        # a landmark model stands on monument walls; a record is stale once its photo was taken again
        if v.get('status') != 'ok' or v.get('monument') or (k in done and done[k].get('pano', v['pano']) == v['pano']):
            continue
        todo.append(dict(id=k, file=os.path.join(MOD, 'walls', k + '.jpg'), building=v['building'], name=v.get('name') or None,
                         osm_kind=v.get('kind'), street=v.get('street'), wall_width_m=v['width'], est_height_m=v['height'],
                         camera_distance_m=v['distance'], squareness=v['square'], clear_sightline=v['clear'], photo_fov_deg=v['fov'],
                         pano=v['pano']))
    os.makedirs(DIR, exist_ok=True)
    n = len(glob.glob(os.path.join(DIR, 'chunk-*.json')))
    for i in range(0, len(todo), a.size):
        json.dump(todo[i:i + a.size], open(os.path.join(DIR, f'chunk-{n + i // a.size}.json'), 'w'), indent=1)
    print(f'{len(todo)} walls to read, in {-(-len(todo) // a.size)} chunks from chunk-{n}.json')


def check(r):
    """Why a record cannot be used, or None."""
    if not isinstance(r, dict) or 'id' not in r:
        return 'no id'
    for k, allowed in ENUMS.items():
        if r.get(k) is not None and r[k] not in allowed:
            return f'{k}={r[k]!r}'
    if r.get('visible') is None:
        return 'visible missing'
    for k in ('color', 'shutter_color'):
        if r.get(k) is not None and not (isinstance(r[k], str) and len(r[k]) == 7 and r[k][0] == '#'):
            return f'{k}={r[k]!r}'
    return None


def merge(a):
    index = load(os.path.join(MOD, 'walls', 'index.json'), {})
    records = {r['id']: r for r in load(OUT, [])}
    bad = 0
    for path in sorted(glob.glob(os.path.join(DIR, 'out-*.json')), key=os.path.getmtime):  # later readings win
        name = os.path.basename(path)
        # which photo each record describes: the chunk says, or (older chunks) the first panorama tried
        asked = {e['id']: e.get('pano') for e in load(os.path.join(DIR, 'chunk-' + name[len('out-'):]), [])}
        for r in json.load(open(path, encoding='utf-8')):
            why = check(r)
            if why or r['id'] not in index:
                print(f'{name}: {r.get("id") if isinstance(r, dict) else r!r} skipped ({why or "unknown wall"})')
                bad += 1
                continue
            v = index[r['id']]
            records[r['id']] = dict({k: r.get(k) for k in KEYS}, source=name,
                                    pano=asked.get(r['id']) or (v.get('tried') or [v.get('pano')])[0])
    out = sorted(records.values(), key=lambda r: tuple(int(x) for x in r['id'].split('-')))
    json.dump(out, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    seen = {v: sum(1 for r in out if r['visible'] == v) for v in ENUMS['visible']}
    print(f'{len(out)} records ({seen["yes"]} yes, {seen["partial"]} partial, {seen["no"]} no), {bad} skipped')


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    sub = ap.add_subparsers(dest='cmd', required=True)
    c = sub.add_parser('chunks', help='write the walls still to be read as survey/chunk-N.json')
    c.add_argument('--size', type=int, default=50)
    sub.add_parser('merge', help='collect survey/out-*.json into survey.json')
    a = ap.parse_args()
    (chunks if a.cmd == 'chunks' else merge)(a)


if __name__ == '__main__':
    main()
