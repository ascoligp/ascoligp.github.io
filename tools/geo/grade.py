import numpy as np, json

f = "land.json"
m = json.load(open(f))
H = np.array(m["h"]).reshape(len(m["z"]), -1)


def sample(x, z):
    i = np.searchsorted(m["x"], x) - 1
    j = np.searchsorted(m["z"], z) - 1
    u = (x - np.array(m["x"])[i]) / 8
    v = (z - np.array(m["z"])[j]) / 8
    a, b, c, d = H[j, i], H[j, i + 1], H[j + 1, i], H[j + 1, i + 1]
    return (
        i,
        j,
        np.where(
            u + v < 1,
            (1 - u - v) * a + u * b + v * c,
            (u + v - 1) * d + (1 - u) * c + (1 - v) * b,
        ),
    )


for fix in [True, False]:
    for k, path in enumerate(json.load(open("lines.json"))):
        p = np.array(
            [[a["x"], a["z"], a["y"], a["dx"] * a["w"], a["dz"] * a["w"]] for a in path]
        )
        xs, zs, ys, dx, dz = p.T
        t = np.linspace(-1, 1, 16)[:, None]
        x = xs - t * dz
        z = zs + t * dx
        i, j, y = sample(x, z)
        e = y - ys + k * 0.035
        print(k, "worst", e.max(), "n", np.sum(e > 0))
        if fix:
            temp = np.zeros_like(H)
            for a, b in [(0, 0), (0, 1), (1, 0), (1, 1)]:
                np.maximum.at(temp, (j + a, i + b), e + 0.42)
            H -= temp
m["h"] = H.round(2).ravel().tolist()
json.dump(m, open(f, "w"), separators=(",", ":"))
