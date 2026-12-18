import json, numpy as np
from scipy.ndimage import map_coordinates
from PIL import Image

west, south, east, north = 13.526, 42.817, 13.626, 42.891
out = "./"


def builddem():
    def loadtile(i, j):
        rgb = np.asarray(Image.open(f"dem_{i}_{j}.png"), dtype=float)
        return 256 * rgb[:, :, 0] + rgb[:, :, 1] + rgb[:, :, 2] / 256 - 32768

    src = np.block(
        [[loadtile(i, j) for i in range(4403, 4407)] for j in range(3013, 3016)]
    )
    n = 513
    X, Y = np.meshgrid(np.linspace(west, east, n), np.linspace(north, south, n))
    i = ((X + 180) / 360 * 8192 - 4403) * 256 - 0.5
    j = ((1 - np.arcsinh(np.tan(np.deg2rad(Y))) / np.pi) * 4096 - 3013) * 256 - 0.5
    print(i.min(), i.max(), j.min(), j.max(), src.shape)
    assert (
        i.min() > 0
        and i.max() < src.shape[1]
        and j.min() > 0
        and j.max() < src.shape[0]
    )
    elev = map_coordinates(src, [j, i], order=1)
    print("elev", elev.min(), elev.max(), elev[n // 2, n // 2])
    print("Elevation control points")
    for a, b in [
        (42.853849, 13.581379),
        (42.853985, 13.58406),
        (42.856823, 13.581358),
        (42.856814, 13.577436),
        (42.857329, 13.573825),
        (42.85488, 13.571575),
        (42.854809, 13.567137),
        (42.853648, 13.569781),
        (42.85011, 13.57285),
        (42.850733, 13.576023),
        (42.853768, 13.57928),
        (42.853092, 13.579756),
    ]:
        print(
            a,
            b,
            round(
                map_coordinates(
                    elev,
                    [
                        [((north - a) / (north - south)) * (n - 1)],
                        [((b - west) / (east - west)) * (n - 1)],
                    ],
                    order=1,
                )[0],
                2,
            ),
        )
    json.dump(
        dict(
            west=west,
            south=south,
            east=east,
            north=north,
            width=n,
            height=n,
            data=np.round(elev, 1).flatten().tolist(),
        ),
        open(out + "dem.json", "w"),
        separators=(",", ":"),
    )


def buildsat():
    import tifffile, pyproj, math
    from concurrent.futures import ThreadPoolExecutor

    t = tifffile.TiffFile("sent.bin")
    p = t.pages[0]
    print(p)
    h, w = p.tilelength, p.tilewidth
    count = math.ceil(p.imagewidth / w)
    n = 1024
    X, Y = np.meshgrid(np.linspace(west, east, n), np.linspace(north, south, n))
    x, y = pyproj.Transformer.from_crs(4326, 32633, always_xy=True).transform(X, Y)
    cols = (x - 300000) / 10 - 0.5
    rows = (4800000 - y) / 10 - 0.5
    xa, xb, ya, yb = (
        int((cols.min() - 2) // w),
        int((cols.max() + 2) // w),
        int((rows.min() - 2) // h),
        int((rows.max() + 2) // h),
    )
    print("tile bounds", xa, xb, ya, yb)
    src = np.zeros(((yb - ya + 1) * h, (xb - xa + 1) * w, 3), dtype=np.uint8)

    def row(j):
        start = j * count + xa
        end = j * count + xb
        lo = p.dataoffsets[start]
        hi = p.dataoffsets[end] + p.databytecounts[end]
        name = f"row_{j}.bin"
        bs = open(name, "rb").read()
        assert len(bs) == hi - lo, (len(bs), hi - lo)
        for k in range(start, end + 1):
            a = p.dataoffsets[k] - lo
            b = a + p.databytecounts[k]
            ar = p.decode(bs[a:b], k)[0].reshape(h, w, 3)
            src[
                (j - ya) * h : (j - ya + 1) * h,
                (k - start) * w : (k - start + 1) * w,
                :,
            ] = ar

    with ThreadPoolExecutor(4) as pool:
        list(pool.map(row, range(ya, yb + 1)))
    rgb = np.stack(
        [
            map_coordinates(src[:, :, i], [rows - ya * h, cols - xa * w], order=3)
            for i in range(3)
        ],
        2,
    )
    print(rgb.min(), rgb.max(), rgb.mean(axis=(0, 1)))
    Image.fromarray(rgb).save(
        out + "satellite.jpg", quality=94, subsampling=0, optimize=True
    )


builddem()
buildsat()
