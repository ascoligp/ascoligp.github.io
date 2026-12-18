"""Rebuild the editable static city and circuit from local source snapshots."""

from pathlib import Path
import tempfile, subprocess, sys, os, gzip, shutil, argparse

base = Path(__file__).resolve().parent
root = base.parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument(
    "--apply",
    action="store_true",
    help="Replace checked-in game data after successful generation",
)
args = parser.parse_args()
env = {**os.environ, "PYTHONUTF8": "1"}
with tempfile.TemporaryDirectory() as temp:
    out = Path(temp)
    for source in (base / "data").iterdir():
        if source.suffix == ".gz":
            (out / source.stem).write_bytes(gzip.decompress(source.read_bytes()))
        else:
            shutil.copyfile(source, out / source.name)

    def task(script):
        subprocess.run(
            [sys.executable, str(base / script)], cwd=out, check=True, env=env
        )

    task("footprints.py")
    task("terrain.py")
    task("route.py")
    subprocess.run(["node", str(base / "sample.cjs")], cwd=out, check=True)
    task("grade.py")
    task("surfaces.py")
    task("places.py")
    for name in [
        "osm.json",
        "track.json",
        "land.json",
        "satellite.jpg",
        "circuit.geojson",
        "amenities.geojson",
        "facades.geojson",
    ]:
        dest = root / ("modeling" if name.endswith(".geojson") else "public/geo") / name
        same = dest.is_file() and dest.read_bytes() == (out / name).read_bytes()
        print(name, "identical" if same else "replacing" if args.apply else "differs")
        if args.apply:
            dest.parent.mkdir(exist_ok=True)
            shutil.copyfile(out / name, dest)
