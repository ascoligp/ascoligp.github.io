"""How far the city model is: counts what the modeling folder holds against what is planned.

Reads the private working data under modeling/ (wall photos, survey, landmarks, renders)
and the checklist in tools/blender/roadmap.json, prints the phases and writes
modeling/progress.json for anything that wants to show them. Every figure is a count of
files and records; the weights that turn them into one percentage are a judgement.

    python3 tools/blender/progress.py           # print the report
    python3 tools/blender/progress.py --quiet   # only write modeling/progress.json
"""
import argparse, datetime, glob, json, os

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MOD = os.path.join(ROOT, 'modeling')
# renders made from the survey; the full lap of modeling/city/circuit is the yardstick
SURVEY_RUNS = ('survey-test', 'survey')
MIN_CONFIDENCE = 0.35  # as city.py --survey


def load(*parts, default=None):
    p = os.path.join(MOD, *parts)
    return json.load(open(p, encoding='utf-8')) if os.path.exists(p) else default


def views(run):
    return {os.path.basename(f)[:-len('-pair.jpg')] for f in glob.glob(os.path.join(MOD, 'city', run, 'render', '*-pair.jpg'))}


def report():
    walls = (load('facades.geojson', default={}) or {}).get('features', [])
    index = load('walls', 'index.json', default={})
    survey = load('survey.json', default=[])
    monuments = (load('monuments.geojson', default={}) or {}).get('features', [])
    roadmap = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'roadmap.json'), encoding='utf-8'))
    wid = lambda f: f['id'].replace('/', '-')
    plain = [f for f in walls if not f['properties'].get('monument')]  # a landmark model stands on the others
    ids = {wid(f) for f in plain}
    building = {wid(f): f['properties']['building_index'] for f in plain}
    shot = {k for k in ids if index.get(k, {}).get('status') == 'ok'}
    seen = {r['id'] for r in survey if r['id'] in shot}
    usable = {r['id'] for r in survey if r['id'] in shot and r.get('visible') in ('yes', 'partial')
              and (r.get('confidence') or 0) >= MIN_CONFIDENCE}
    # a model set aside for good (its hold says what stays instead) is not waited for
    aside = [f for f in monuments if 'stays' in f['properties'].get('status', '')]
    monuments = [f for f in monuments if f not in aside]
    placed = [f for f in monuments if f['properties'].get('status') == 'placed']
    lap = views('circuit')
    checked = set().union(*(views(r) for r in SURVEY_RUNS)) & lap if lap else set()
    base = [os.path.exists(os.path.join(MOD, n)) for n in ('circuit.geojson', 'facades.geojson', 'amenities.geojson')]

    def phase(key, label, done, total, unit, weight, note=''):
        return dict(id=key, label=label, done=done, total=total, unit=unit, weight=weight, note=note,
                    percent=round(100 * done / total) if total else 0)

    def checklist(key, label, weight):
        items = roadmap.get(key, [])
        left = [i['title'] for i in items if not i.get('done')]
        return dict(phase(key, label, len(items) - len(left), len(items), 'passi', weight), todo=left)

    phases = [
        phase('base', 'Dati di base dal GeoJSON', sum(base), len(base), 'file', 5),
        phase('monuments', 'Monumenti da 3D Warehouse', len(placed), len(monuments), 'modelli', 10,
              '; '.join(x for x in (
                  ', '.join(f['properties']['key'] for f in monuments if f not in placed) and
                  'in sospeso: ' + ', '.join(f['properties']['key'] for f in monuments if f not in placed),
                  aside and 'non usati: ' + ', '.join(f['properties']['key'] for f in aside)) if x)),
        phase('photos', 'Foto Street View dei muri', len(shot), len(ids), 'muri', 10),
        phase('survey', 'Muri letti dalle foto', len(seen), len(shot), 'muri', 5),
        phase('usable', 'Muri con rilievo utilizzabile', len(usable), len(ids), 'muri', 15,
              f'{len(seen) - len(usable)} foto non leggibili (ponteggi, alberi, edifici davanti)'),
        phase('buildings', 'Edifici costruiti dal rilievo', len({building[k] for k in usable}), len(set(building.values())),
              'edifici', 10),
        phase('roadside', 'Bordi strada letti dalle foto', sum(1 for r in load('roadside.json', default=[]) if r.get('usable')),
              len((load('streetview', 'samples.json', default={}) or {}).get('points', [])), 'posizioni', 5),
        phase('review', 'Viste renderizzate accanto alle foto', len(checked), len(lap), 'viste', 10),
        checklist('finishing', 'Rifiniture della città', 15),
        checklist('export', 'Città nel gioco', 15),
    ]
    total = sum(p['weight'] for p in phases)
    percent = sum(p['weight'] * (p['done'] / p['total'] if p['total'] else 0) for p in phases) / total * 100
    todo = [t for p in phases for t in p.get('todo', [])]
    return dict(updated=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
                percent=round(percent), phases=phases, next=todo[:5])


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('--quiet', action='store_true', help='write modeling/progress.json and print nothing')
    a = ap.parse_args()
    r = report()
    os.makedirs(MOD, exist_ok=True)
    tmp = os.path.join(MOD, 'progress.json.tmp')
    json.dump(r, open(tmp, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    os.replace(tmp, os.path.join(MOD, 'progress.json'))
    if a.quiet:
        return
    print(f"Modellazione della città: {r['percent']}% fatto, {100 - r['percent']}% da fare\n")
    for p in r['phases']:
        bar = '#' * round(p['percent'] / 5)
        print(f"  {p['label']:32} {bar:20} {p['percent']:3}%  {p['done']} di {p['total']} {p['unit']}" + (f"  ({p['note']})" if p['note'] else ''))
    if r['next']:
        print('\nProssimi passi:')
        for t in r['next']:
            print('  -', t)


if __name__ == '__main__':
    main()
