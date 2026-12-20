"""The roadside survey: what stands at the two edges of the course, every 50 m.

The forward, left and right photos of each lap position (fetch.py) are read by eye
against the brief in tools/streetview/ROADSIDE.md: buildings, a retaining wall, a bank, a
drop behind a parapet, a garden wall or open ground on each side, with heights, barriers
and vegetation. tools/blender/city.py --survey builds the road edges from the records.
Everything stays in modeling/ (ignored by git), like the photos the records describe.

    python3 tools/streetview/roadside.py chunks --size 35   # positions -> roadside/chunk-N.json
    python3 tools/streetview/roadside.py merge              # roadside/out-*.json -> roadside.json
"""
import argparse, glob, json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fetch import ROOT  # noqa: E402

MOD = os.path.join(ROOT, 'modeling')
SV = os.path.join(MOD, 'streetview')
DIR = os.path.join(MOD, 'roadside')
OUT = os.path.join(MOD, 'roadside.json')
EDGES = ('buildings', 'retaining_wall', 'bank', 'drop', 'garden_wall', 'open', 'mixed')
BARRIERS = ('none', 'stone_parapet', 'railing', 'guardrail', 'fence', 'bollards')
GREEN = ('none', 'sparse', 'dense')


def chunks(a):
    pts = json.load(open(os.path.join(SV, 'samples.json')))['points']
    done = {r['i'] for r in (json.load(open(OUT)) if os.path.exists(OUT) else [])}
    todo = []
    for p in pts:
        v = p.get('views') or {}
        files = {k: os.path.join(SV, v[k]['img']) for k in ('f', 'l', 'r') if k in v}
        if p['i'] in done or len(files) < 3 or not all(os.path.exists(f) for f in files.values()):
            continue
        todo.append(dict(i=p['i'], lap_m=p['s'], street=p.get('name'), date=p.get('date'), **files))
    os.makedirs(DIR, exist_ok=True)
    n = len(glob.glob(os.path.join(DIR, 'chunk-*.json')))
    for k in range(0, len(todo), a.size):
        json.dump(todo[k:k + a.size], open(os.path.join(DIR, f'chunk-{n + k // a.size}.json'), 'w'), indent=1)
    print(f'{len(todo)} positions to read, in {-(-len(todo) // a.size)} chunks from chunk-{n}.json')


def check(r):
    """Why a record cannot be used, or None."""
    if not isinstance(r, dict) or not isinstance(r.get('i'), int):
        return 'no position'
    if not r.get('usable'):
        return None
    for side in ('left', 'right'):
        s = r.get(side)
        if not isinstance(s, dict) or s.get('edge') not in EDGES:
            return f'{side} edge'
        if s.get('barrier') not in BARRIERS or s.get('vegetation') not in GREEN:
            return f'{side} barrier or vegetation'
        if s.get('height_m') is not None and not isinstance(s['height_m'], (int, float)):
            return f'{side} height'
    return None


def merge(a):
    lap = {p['i']: p['s'] for p in json.load(open(os.path.join(SV, 'samples.json')))['points']}
    records = {r['i']: r for r in (json.load(open(OUT)) if os.path.exists(OUT) else [])}
    bad = 0
    for path in sorted(glob.glob(os.path.join(DIR, 'out-*.json')), key=os.path.getmtime):  # later readings win
        for r in json.load(open(path, encoding='utf-8')):
            why = check(r)
            if why or r['i'] not in lap:
                print(f'{os.path.basename(path)}: {r.get("i") if isinstance(r, dict) else r!r} skipped ({why or "unknown position"})')
                bad += 1
                continue
            records[r['i']] = dict(r, lap_m=lap[r['i']])
    out = [records[k] for k in sorted(records)]
    json.dump(out, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(f'{len(out)} positions ({sum(1 for r in out if r.get("usable"))} usable), {bad} skipped')


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    sub = ap.add_subparsers(dest='cmd', required=True)
    c = sub.add_parser('chunks', help='write the positions still to be read as roadside/chunk-N.json')
    c.add_argument('--size', type=int, default=35)
    sub.add_parser('merge', help='collect roadside/out-*.json into roadside.json')
    a = ap.parse_args()
    (chunks if a.cmd == 'chunks' else merge)(a)


if __name__ == '__main__':
    main()
