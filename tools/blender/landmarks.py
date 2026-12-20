"""Parametric landmark pieces for tools/blender/city.py.

A Frame places geometry on one wall of a footprint: lu runs along the wall from A to B,
ln is the distance in front of the wall (negative goes inside) and z is absolute height.
Everything is emitted as quads or n-gons into a city.Mesh with material slot indices.
"""
import math
import numpy as np

GAME = False  # set by city.py --game: mouldings lose their hidden faces, columns their roundness


class Frame:
    def __init__(self, mesh, A, B):
        self.mesh = mesh
        self.A = np.array([A[0], A[1], 0.0])
        B3 = np.array([B[0], B[1], 0.0])
        self.L = float(np.linalg.norm(B3 - self.A))
        self.U = (B3 - self.A) / self.L
        self.N = np.array([self.U[1], -self.U[0], 0.0])  # outward for counter-clockwise footprints

    def P(self, lu, ln, z):
        return self.A + self.U * lu + self.N * ln + np.array([0.0, 0.0, z])

    def poly(self, pts, m):  # pts as (lu, ln, z), ordered counter-clockwise seen from outside
        self.mesh.quad([self.P(*p) for p in pts], m)

    def rect(self, lu0, lu1, z0, z1, ln, m):
        self.poly([(lu0, ln, z0), (lu1, ln, z0), (lu1, ln, z1), (lu0, ln, z1)], m)

    def box(self, lu0, lu1, ln0, ln1, z0, z1, m):
        P = self.P
        q = self.mesh.quad
        self.rect(lu0, lu1, z0, z1, ln1, m)
        if GAME and 0 <= ln0 and ln1 - ln0 <= 0.15:
            return
        q([P(lu0, ln0, z1), P(lu1, ln0, z1), P(lu1, ln1, z1), P(lu0, ln1, z1)], m)
        q([P(lu0, ln1, z0), P(lu1, ln1, z0), P(lu1, ln0, z0), P(lu0, ln0, z0)], m)
        q([P(lu0, ln0, z0), P(lu0, ln1, z0), P(lu0, ln1, z1), P(lu0, ln0, z1)], m)
        q([P(lu1, ln1, z0), P(lu1, ln0, z0), P(lu1, ln0, z1), P(lu1, ln1, z1)], m)

    def column(self, lu, ln, r, z0, z1, m, seg=12):
        if GAME:
            seg = 4 if r < 0.12 else 6 if r < 0.4 else 8
        for s in range(seg):
            a0, a1 = 2 * math.pi * s / seg, 2 * math.pi * (s + 1) / seg
            p = lambda a, z: self.P(lu + r * math.cos(a), ln + r * math.sin(a), z)
            self.mesh.quad([p(a0, z0), p(a1, z0), p(a1, z1), p(a0, z1)], m)
        # slight entasis is invisible at game distances; a torus-like base ring is not
        self.box(lu - r * 1.25, lu + r * 1.25, ln - r * 1.25, ln + r * 1.25, z0, z0 + r * 0.6, m)

    def gable(self, lu0, lu1, z0, rise, ln0, ln1, m):
        """Triangular pediment block."""
        c = (lu0 + lu1) / 2
        P, q = self.P, self.mesh.quad
        q([P(lu0, ln1, z0), P(lu1, ln1, z0), P(c, ln1, z0 + rise)], m)
        q([P(lu1, ln0, z0), P(lu0, ln0, z0), P(c, ln0, z0 + rise)], m)
        q([P(lu0, ln0, z0), P(lu0, ln1, z0), P(c, ln1, z0 + rise), P(c, ln0, z0 + rise)], m)
        q([P(lu1, ln1, z0), P(lu1, ln0, z0), P(c, ln0, z0 + rise), P(c, ln1, z0 + rise)], m)
        q([P(lu0, ln1, z0), P(lu0, ln0, z0), P(lu1, ln0, z0), P(lu1, ln1, z0)], m)


def arch_curve(x0, x1, zs, n=10):
    r = (x1 - x0) / 2
    c = (x0 + x1) / 2
    return [(c - r * math.cos(math.pi * k / n), zs + r * math.sin(math.pi * k / n)) for k in range(n + 1)]


def arched_opening(F, x0, x1, z0, apex, depth, wall_m, side_m, back_m=None, n=10, both_faces=False):
    """Hole x0..x1, z0..apex with a semicircular head. The caller leaves that rectangle
    out of its wall; this fills the spandrels, jambs, intrados and (optionally) a back."""
    r = (x1 - x0) / 2
    zs = apex - r
    cur = arch_curve(x0, x1, zs, n)
    faces = [0.0, -depth] if both_faces else [0.0]
    for ln in faces:
        for (ua, za), (ub, zb) in zip(cur, cur[1:]):  # spandrel strips above the curve
            pts = [(ua, ln, za), (ub, ln, zb), (ub, ln, apex), (ua, ln, apex)]
            F.poly(pts if ln == 0 else pts[::-1], wall_m)
    F.poly([(x0, -depth, z0), (x0, 0, z0), (x0, 0, zs), (x0, -depth, zs)], side_m)
    F.poly([(x1, 0, z0), (x1, -depth, z0), (x1, -depth, zs), (x1, 0, zs)], side_m)
    for (ua, za), (ub, zb) in zip(cur, cur[1:]):
        F.poly([(ua, 0, za), (ub, 0, zb), (ub, -depth, zb), (ua, -depth, za)], side_m)
    F.poly([(x0, -depth, z0), (x1, -depth, z0), (x1, 0, z0), (x0, 0, z0)], side_m)
    if back_m is not None:
        F.poly([(x0, -depth, z0), (x1, -depth, z0)] + [(u, -depth, z) for u, z in reversed(cur)], back_m)
    # archivolt: a thin moulding following the arch
    for (ua, za), (ub, zb) in zip(cur, cur[1:]):
        ka = ((ua - (x0 + x1) / 2) / r, (za - zs) / r)
        kb = ((ub - (x0 + x1) / 2) / r, (zb - zs) / r)
        o = 0.22
        F.poly([(ua, 0.05, za), (ub, 0.05, zb), (ub + kb[0] * o, 0.05, zb + kb[1] * o), (ua + ka[0] * o, 0.05, za + ka[1] * o)], side_m)


def wall_with_holes(F, x_lo, x_hi, z_lo, z_hi, holes, m, ln=0.0):
    """Wall rectangle minus axis-aligned holes (x0, x1, z0, z1), as grid cells."""
    xs = sorted({x_lo, x_hi, *[h[0] for h in holes], *[h[1] for h in holes]})
    zs = sorted({z_lo, z_hi, *[h[2] for h in holes], *[h[3] for h in holes]})
    xs = [x for x in xs if x_lo <= x <= x_hi]
    zs = [z for z in zs if z_lo <= z <= z_hi]
    for i in range(len(xs) - 1):
        for j in range(len(zs) - 1):
            a, b, c, d = xs[i], xs[i + 1], zs[j], zs[j + 1]
            if b - a < 1e-4 or d - c < 1e-4:
                continue
            cx, cz = (a + b) / 2, (c + d) / 2
            if any(h[0] <= cx <= h[1] and h[2] <= cz <= h[3] for h in holes):
                continue
            F.rect(a, b, c, d, ln, m) if ln == 0 else F.poly([(b, ln, c), (a, ln, c), (a, ln, d), (b, ln, d)], m)


def balustrade(F, x0, x1, z, m, ln=0.3):
    F.box(x0, x1, ln - 0.3, ln + 0.3, z, z + 0.18, m)
    n = max(2, int((x1 - x0) / (0.64 if GAME else 0.32)))
    for k in range(n):
        u = x0 + (k + 0.5) * (x1 - x0) / n
        F.column(u, ln, 0.08, z + 0.18, z + 0.85, m, seg=6)
    F.box(x0, x1, ln - 0.32, ln + 0.32, z + 0.85, z + 1.0, m)


def renaissance_facade(mesh, A, B, gb, top, mats):
    """Two-order travertine church front in the manner of the Duomo di Ascoli: stepped
    sagrato, columns on pedestals, pedimented central portal, niches, entablature,
    narrower upper order with a great window, balustrades on the wings and the crown."""
    F = Frame(mesh, A, B)
    L, H = F.L, top - gb
    st, dark, glass, wood = mats['stone'], mats['frame'], mats['glass'], mats['shop']
    h1 = gb + 0.56 * H
    ent = 1.3
    # steps of the sagrato across the middle 80%
    for k in range(4):
        F.box(0.1 * L - 0.4 * k, 0.9 * L + 0.4 * k, 0, 0.5 * (4 - k), gb - 0.6 + 0.0, gb + 0.18 * (4 - k) - 0.4, st)
    portal = (L / 2 - 1.8, L / 2 + 1.8, gb, gb + 7.2)
    niches = [(L * f - 0.9, L * f + 0.9, gb + 2.2, gb + 6.0) for f in (0.29, 0.71)]
    doors = [(L * f - 1.0, L * f + 1.0, gb, gb + 4.2) for f in (0.11, 0.89)] if L > 22 else []
    wall_with_holes(F, 0, L, gb, h1, [portal] + niches + doors, st)
    arched_opening(F, *portal, depth=1.0, wall_m=st, side_m=st, back_m=wood)
    for n_ in niches:
        arched_opening(F, *n_, depth=0.6, wall_m=st, side_m=st, back_m=st)
    for d_ in doors:
        arched_opening(F, *d_, depth=0.5, wall_m=st, side_m=st, back_m=wood)
    # portal frame and pediment
    F.box(L / 2 - 2.5, L / 2 - 1.8, 0, 0.35, gb, gb + 8.0, st)
    F.box(L / 2 + 1.8, L / 2 + 2.5, 0, 0.35, gb, gb + 8.0, st)
    F.box(L / 2 - 2.8, L / 2 + 2.8, 0, 0.5, gb + 8.0, gb + 8.5, st)
    F.gable(L / 2 - 2.9, L / 2 + 2.9, gb + 8.5, 1.5, 0, 0.5, st)
    # paired columns on pedestals
    for f in (0.17, 0.22, 0.385, 0.615, 0.78, 0.83):
        u = L * f
        F.box(u - 0.6, u + 0.6, 0, 1.0, gb, gb + 2.6, st)
        F.column(u, 0.5, 0.38, gb + 2.6, h1 - 0.6, st)
        F.box(u - 0.55, u + 0.55, -0.05, 1.05, h1 - 0.6, h1, st)
    # entablature: architrave, frieze, projecting cornice
    F.box(0, L, 0, 1.0, h1, h1 + 0.45, st)
    F.box(0, L, 0, 0.9, h1 + 0.45, h1 + 0.95, st)
    F.box(-0.3, L + 0.3, 0, 1.4, h1 + 0.95, h1 + ent, st)
    z2 = h1 + ent
    top_u = top - 1.2
    # wings: balustrade over the lower order, the aisle masses set back behind them
    balustrade(F, 0, 0.2 * L, z2, st)
    balustrade(F, 0.8 * L, L, z2, st)
    for x0, x1 in ((0, 0.2 * L), (0.8 * L, L)):
        F.rect(x0, x1, z2, top, -2.5, st)
        F.poly([(x0, 0, z2), (x1, 0, z2), (x1, -2.5, z2), (x0, -2.5, z2)][::-1], st)
    F.rect(0.2 * L, 0.8 * L, top_u + 1.0, top + 3.0, -3.0, st)  # nave gable mass behind the crown
    # upper order
    win = (L / 2 - 1.6, L / 2 + 1.6, z2 + 1.6, min(top_u - 1.2, z2 + 7.0))
    wall_with_holes(F, 0.2 * L, 0.8 * L, z2, top_u, [win], st)
    arched_opening(F, *win, depth=0.8, wall_m=st, side_m=st, back_m=glass)
    for f in (0.23, 0.36, 0.64, 0.77):
        u = L * f
        F.box(u - 0.45, u + 0.45, 0, 0.45, z2, top_u, st)  # pilasters
        F.box(u - 0.6, u + 0.6, 0, 0.6, top_u - 0.5, top_u, st)
    # volutes linking the orders: stepped blocks
    for side in (0, 1):
        x0 = 0.2 * L - 1.6 if side == 0 else 0.8 * L
        for k in range(3):
            w = 1.6 * (1 - k / 3)
            a = x0 + (1.6 - w if side == 0 else 0)
            F.box(a, a + w, 0, 0.5, z2 + 0.9 * k, z2 + 0.9 * (k + 1), st)
    F.box(0.19 * L, 0.81 * L, 0, 0.9, top_u, top_u + 0.5, st)
    balustrade(F, 0.2 * L, 0.8 * L, top_u + 0.5, st)
    for f in (0.2, 0.5, 0.8):  # pedestals for statues on the crown
        F.box(L * f - 0.45, L * f + 0.45, 0, 0.6, top_u + 0.5, top_u + 2.2, st)


def baptistery(mesh, P, gb, height, mats):
    """Square base, octagonal drum with a small gallery of arches, low dome and lantern."""
    st = mats['stone']
    ctr = P.mean(0)
    sq = [P[k] for k in range(len(P))]  # the OSM footprint is the square base
    side = min(float(np.linalg.norm(sq[(k + 1) % len(sq)] - sq[k])) for k in range(len(sq)))
    rot = math.atan2(*(P[1] - P[0])[::-1])
    base_top = gb + 0.5 * height
    for k in range(len(sq)):
        F = Frame(mesh, sq[k], sq[(k + 1) % len(sq)])
        door = (F.L / 2 - 0.9, F.L / 2 + 0.9, gb, gb + 3.6)
        wall_with_holes(F, 0, F.L, gb, base_top, [door] if k == 0 else [], st)
        if k == 0:
            arched_opening(F, *door, depth=0.8, wall_m=st, side_m=st, back_m=mats['shop'])
        F.box(-0.2, F.L + 0.2, 0, 0.3, base_top - 0.5, base_top, st)
    # octagon: drum with a blind arcade
    r_oct = side * 0.46  # octagon set back inside the square
    oct_pts = [ctr + r_oct * np.array([math.cos(rot + math.pi / 8 + k * math.pi / 4), math.sin(rot + math.pi / 8 + k * math.pi / 4)]) for k in range(8)]
    drum_top = base_top + 0.32 * height
    for k in range(8):
        F = Frame(mesh, oct_pts[k], oct_pts[(k + 1) % 8])
        w = F.L
        holes = [(w * 0.18, w * 0.42, base_top + 1.0, drum_top - 1.0), (w * 0.58, w * 0.82, base_top + 1.0, drum_top - 1.0)]
        wall_with_holes(F, 0, w, base_top, drum_top, holes, st)
        for h in holes:
            arched_opening(F, *h, depth=0.5, wall_m=st, side_m=st, back_m=mats['frame'], n=6)
        F.box(-0.1, w + 0.1, 0, 0.35, drum_top - 0.35, drum_top, st)
    # roof: low dome of quads up to a lantern
    rings = 6
    for j in range(rings):
        z_a = drum_top + (height * 0.18) * math.sin(math.pi / 2 * j / rings)
        z_b = drum_top + (height * 0.18) * math.sin(math.pi / 2 * (j + 1) / rings)
        r_a = r_oct * math.cos(math.pi / 2 * j / rings * 0.9)
        r_b = r_oct * math.cos(math.pi / 2 * (j + 1) / rings * 0.9)
        for k in range(16):
            a0, a1 = rot + k * math.pi / 8, rot + (k + 1) * math.pi / 8
            p = lambda r, a, z: (ctr[0] + r * math.cos(a), ctr[1] + r * math.sin(a), z)
            mesh.quad([p(r_a, a0, z_a), p(r_a, a1, z_a), p(r_b, a1, z_b), p(r_b, a0, z_b)], mats['roof_slot'])
    zl = drum_top + height * 0.18
    for k in range(8):
        a0, a1 = rot + k * math.pi / 4, rot + (k + 1) * math.pi / 4
        p = lambda r, a, z: (ctr[0] + r * math.cos(a), ctr[1] + r * math.sin(a), z)
        mesh.quad([p(0.9, a0, zl - 0.3), p(0.9, a1, zl - 0.3), p(0.9, a1, zl + 1.6), p(0.9, a0, zl + 1.6)], st)
        mesh.quad([p(0.9, a0, zl + 1.6), p(0.9, a1, zl + 1.6), p(0.05, a1, zl + 2.6), p(0.05, a0, zl + 2.6)], mats['roof_slot'])


def arcade_ground_floor(F, gb, gf, mats, bay=4.2, depth=4.0):
    """Portico: round arches on piers across the wall, a vaulted walk behind and a back
    wall with doors. Returns nothing; the caller builds the floors above gb + gf."""
    st, pl = mats['stone'], mats['wall']
    n = max(1, int((F.L - 0.8) / bay))
    margin = (F.L - n * bay) / 2
    apex = gb + gf - 0.9
    holes = []
    for b in range(n):
        c = margin + (b + 0.5) * bay
        w = bay - 1.1
        holes.append((c - w / 2, c + w / 2, gb, apex))
    wall_with_holes(F, 0, F.L, gb, gb + gf, holes, st)
    wall_with_holes(F, 0, F.L, gb, apex, holes, st, ln=-0.7)  # inner face of the piers
    for h in holes:
        arched_opening(F, *h, depth=0.7, wall_m=st, side_m=st, back_m=None, both_faces=True)
        for z in (gb + 0.0,):
            F.box(h[0] - 0.12, h[0], 0, 0.1, z, apex - (h[1] - h[0]) / 2, st)  # pier pilaster
            F.box(h[1], h[1] + 0.12, 0, 0.1, z, apex - (h[1] - h[0]) / 2, st)
    # ceiling, back wall with doors, end walls
    F.poly([(0, -0.7, apex), (0, -depth, apex), (F.L, -depth, apex), (F.L, -0.7, apex)], pl)
    doors = []
    for b in range(n):
        c = margin + (b + 0.5) * bay
        if b % 2 == 0:
            doors.append((c - 0.8, c + 0.8, gb, gb + 3.0))
    wall_with_holes(F, 0, F.L, gb, apex, doors, pl, ln=-depth + 1e-3)
    for d in doors:
        F.rect(d[0], d[1], d[2], d[3], -depth - 0.2, mats['shop'])
    F.poly([(0, -depth, gb), (0, -0.7, gb), (0, -0.7, apex), (0, -depth, apex)], st)
    F.poly([(F.L, -0.7, gb), (F.L, -depth, gb), (F.L, -depth, apex), (F.L, -0.7, apex)], st)


def ring(mesh, c, r_out, r_in, z0, z1, m, seg=24):
    """Annular wall: outer and inner cylinders with a flat top."""
    for s in range(seg):
        a0, a1 = 2 * math.pi * s / seg, 2 * math.pi * (s + 1) / seg
        p = lambda r, a, z: (c[0] + r * math.cos(a), c[1] + r * math.sin(a), z)
        mesh.quad([p(r_out, a0, z0), p(r_out, a1, z0), p(r_out, a1, z1), p(r_out, a0, z1)], m)
        mesh.quad([p(r_out, a0, z1), p(r_out, a1, z1), p(r_in, a1, z1), p(r_in, a0, z1)], m)
        if r_in > 0:
            mesh.quad([p(r_in, a1, z0), p(r_in, a0, z0), p(r_in, a0, z1), p(r_in, a1, z1)], m)


def frustum(mesh, c, r0, r1, z0, z1, m, seg=24, cap=True):
    for s in range(seg):
        a0, a1 = 2 * math.pi * s / seg, 2 * math.pi * (s + 1) / seg
        p = lambda r, a, z: (c[0] + r * math.cos(a), c[1] + r * math.sin(a), z)
        mesh.quad([p(r0, a0, z0), p(r0, a1, z0), p(r1, a1, z1), p(r1, a0, z1)], m)
    if cap:
        mesh.quad([(c[0] + r1 * math.cos(2 * math.pi * s / seg), c[1] + r1 * math.sin(2 * math.pi * s / seg), z1)
                   for s in range(seg)], m)


def fountain(mesh, c, r, gb, mats):
    """Round travertine fountain: two steps, basin with water, shaft, bowl and finial."""
    st, water = mats['stone'], mats['water']
    ring(mesh, c, r + 0.7, 0, gb, gb + 0.16, st)
    ring(mesh, c, r + 0.35, 0, gb + 0.16, gb + 0.32, st)
    ring(mesh, c, r, r - 0.3, gb + 0.32, gb + 1.0, st)
    frustum(mesh, c, r - 0.3, r - 0.3, gb + 0.85, gb + 0.85, water, cap=True)
    frustum(mesh, c, 0.55, 0.4, gb + 0.32, gb + 1.4, st)
    frustum(mesh, c, 0.4, 0.32, gb + 1.4, gb + 2.6, st)
    frustum(mesh, c, 0.3, 1.25, gb + 2.6, gb + 3.0, st, cap=False)  # the tazza
    ring(mesh, c, 1.25, 1.1, gb + 3.0, gb + 3.12, st)
    frustum(mesh, c, 1.1, 1.1, gb + 2.95, gb + 2.95, water)
    frustum(mesh, c, 0.18, 0.12, gb + 2.95, gb + 3.7, st)
    frustum(mesh, c, 0.22, 0.02, gb + 3.7, gb + 4.1, st)


def bell_tower(mesh, c, side, rot, gb, height, mats):
    """Square travertine campanile with a belfry of paired arches and a pyramidal spire."""
    st = mats['stone']
    h = side / 2
    R = np.array([[math.cos(rot), -math.sin(rot)], [math.sin(rot), math.cos(rot)]])
    corners = [np.asarray(c) + R @ np.array(v) for v in ((-h, -h), (h, -h), (h, h), (-h, h))]
    bel0, bel1 = gb + height - 9.0, gb + height - 2.5
    for k in range(4):
        F = Frame(mesh, corners[k], corners[(k + 1) % 4])
        w = F.L
        holes = [(w * 0.2, w * 0.46, bel0, bel1), (w * 0.54, w * 0.8, bel0, bel1)]
        wall_with_holes(F, 0, w, gb, gb + height, holes, st)
        for hole in holes:
            arched_opening(F, *hole, depth=0.9, wall_m=st, side_m=st, back_m=mats['frame'], n=8)
        for z in (gb + height * 0.35, gb + height * 0.62, bel0 - 0.6):  # string courses
            F.box(-0.15, w + 0.15, 0, 0.25, z, z + 0.3, st)
        F.box(-0.3, w + 0.3, 0, 0.45, gb + height - 0.6, gb + height, st)
    apex = (float(np.mean([p[0] for p in corners])), float(np.mean([p[1] for p in corners])), gb + height + side * 0.9)
    for k in range(4):
        a, b = corners[k], corners[(k + 1) % 4]
        mesh.quad([(a[0], a[1], gb + height), (b[0], b[1], gb + height), apex], mats['roof_slot'])


def romanesque_front(mesh, A, B, gb, top, mats):
    """Gabled travertine church front: corner pilaster strips, splayed portal with stepped
    archivolts, an oculus, a frieze of small hanging arches and the gable over the nave."""
    F = Frame(mesh, A, B)
    L = F.L
    st, wood = mats['stone'], mats['shop']
    pw = min(3.2, L * 0.28)
    portal = (L / 2 - pw / 2, L / 2 + pw / 2, gb, gb + min(5.2, (top - gb) * 0.42))
    ocr = min(1.3, L * 0.09)
    oz = (portal[3] + top) / 2 + 0.6
    oculus = (L / 2 - ocr, L / 2 + ocr, oz - ocr, oz + ocr)
    wall_with_holes(F, 0, L, gb, top, [portal, oculus], st)
    arched_opening(F, *portal, depth=1.1, wall_m=st, side_m=st, back_m=wood)
    for k in range(1, 3):  # stepped archivolts in front of the portal
        x0, x1 = portal[0] - 0.3 * k, portal[1] + 0.3 * k
        cur = arch_curve(x0, x1, portal[3] - (portal[1] - portal[0]) / 2, 10)
        for (ua, za), (ub, zb) in zip(cur, cur[1:]):
            F.poly([(ua, 0.12 * k, za), (ub, 0.12 * k, zb), (ub, 0.12 * k, zb + 0.28), (ua, 0.12 * k, za + 0.28)], st)
        F.box(x0 - 0.3, x0, 0, 0.12 * k + 0.1, gb, portal[3] - (portal[1] - portal[0]) / 2, st)
        F.box(x1, x1 + 0.3, 0, 0.12 * k + 0.1, gb, portal[3] - (portal[1] - portal[0]) / 2, st)
    # oculus: a square hole read as a round window through a ring of blocks
    F.rect(*oculus[:2], *oculus[2:], -0.6, mats['glass'])
    for k in range(16):
        a0, a1 = 2 * math.pi * k / 16, 2 * math.pi * (k + 1) / 16
        p = lambda a, r: (L / 2 + r * math.cos(a), 0.06, oz + r * math.sin(a))
        F.poly([p(a0, ocr), p(a1, ocr), p(a1, ocr + 0.35), p(a0, ocr + 0.35)], st)
    for u0 in (0.0, L - 0.7):  # corner pilaster strips
        F.box(u0, u0 + 0.7, 0, 0.18, gb, top, st)
    n = max(3, int(L / 1.1))  # hanging-arch frieze under the eaves
    for k in range(n):
        u = (k + 0.5) * L / n
        F.box(u - 0.06, u + 0.06, 0, 0.14, top - 1.1, top - 0.55, st)
        cur = arch_curve(u - L / n / 2 + 0.06, u + L / n / 2 - 0.06, top - 0.55, 6)
        for (ua, za), (ub, zb) in zip(cur, cur[1:]):
            F.poly([(ua, 0.14, za), (ub, 0.14, zb), (ub, 0.14, top - 0.3), (ua, 0.14, top - 0.3)], st)
    F.box(-0.2, L + 0.2, 0, 0.35, top - 0.3, top, st)
    F.gable(-0.2, L + 0.2, top, min(L * 0.28, 6.0), -0.4, 0.35, mats['roof_slot'])
    F.gable(0.0, L, top, min(L * 0.28, 6.0) - 0.35, -0.5, 0.0, st)


def tower(mesh, P, gb, height, mats, belfry=False):
    """Medieval travertine tower on its own footprint: slit windows on every few metres,
    string courses and merlons; with belfry=True a bell chamber of paired arches and a spire."""
    st = mats['stone']
    n = len(P)
    top = gb + height
    for k in range(n):
        F = Frame(mesh, P[k], P[(k + 1) % n])
        w = F.L
        holes = []
        if w > 2.0:
            for z in np.arange(gb + 6.0, top - (9.5 if belfry else 2.5), 5.5):
                holes.append((w / 2 - 0.22, w / 2 + 0.22, z, z + 1.3))
            if belfry and w > 3.0:
                holes += [(w * 0.18, w * 0.45, top - 8.0, top - 2.2), (w * 0.55, w * 0.82, top - 8.0, top - 2.2)]
        wall_with_holes(F, 0, w, gb, top, holes, st)
        for h in holes:
            if h[3] - h[2] > 3:
                arched_opening(F, *h, depth=0.9, wall_m=st, side_m=st, back_m=mats['frame'], n=8)
            else:
                F.rect(h[0], h[1], h[2], h[3], -0.5, mats['frame'])
                for side in ((h[0], h[2], h[0], h[3]), (h[1], h[3], h[1], h[2])):
                    pass
        for z in (gb + height * 0.33, gb + height * 0.66):
            F.box(-0.1, w + 0.1, 0, 0.2, z, z + 0.25, st)
        if not belfry:  # merlons along the top
            m = max(2, int(w / 1.2))
            for j in range(m):
                if j % 2 == 0:
                    F.box(j * w / m, (j + 1) * w / m, -0.5, 0.05, top, top + 1.1, st)
            F.box(0, w, -0.5, 0.05, top - 0.01, top, st)
    if belfry:
        c = np.mean(P, axis=0)
        side = min(float(np.linalg.norm(P[(k + 1) % n] - P[k])) for k in range(n))
        apex = (float(c[0]), float(c[1]), top + side * 0.9)
        for k in range(n):
            a, b = P[k], P[(k + 1) % n]
            mesh.quad([(a[0], a[1], top), (b[0], b[1], top), apex], mats['roof_slot'])
    else:
        mesh.quad([(p[0], p[1], top - 0.3) for p in P], st)


def porta_tufilla(mesh, centre, along, gb, mats):
    """The gate over the course, after the measurements used by src/render/landmarks.js:
    a 13.4 m block 5.2 m deep with a 4.36 m arch over the road and a three-arch loggia."""
    st, roof = mats['stone'], mats['roof_slot']
    along = np.asarray(along) / np.linalg.norm(along)
    lat = np.array([along[1], -along[0]])
    span, depth, r = 13.4, 5.2, 4.36
    for face, sgn in ((-depth / 2, 1), (depth / 2, -1)):
        o = np.asarray(centre) + along * face
        A = o - lat * span / 2 * sgn
        B = o + lat * span / 2 * sgn
        F = Frame(mesh, A, B)
        hole = (span / 2 - r, span / 2 + r, gb, gb + 4.4 + r)
        wall_with_holes(F, 0, span, gb, gb + 12.1, [hole], st)
        arched_opening(F, *hole, depth=depth / 2, wall_m=st, side_m=st, back_m=None)
        for k in range(8):  # quoins around the arch
            F.box(hole[0] - 0.46, hole[0], 0, 0.06, gb + k * 0.55, gb + k * 0.55 + 0.5, mats['trim'])
            F.box(hole[1], hole[1] + 0.46, 0, 0.06, gb + k * 0.55, gb + k * 0.55 + 0.5, mats['trim'])
        F.box(-0.12, span + 0.12, 0, 0.12, gb + 11.9, gb + 12.1, mats['trim'])
        lo = [(span / 2 + x - 1.22, span / 2 + x + 1.22, gb + 12.1, gb + 16.65) for x in (-2.9, 0, 2.9)]
        wall_with_holes(F, 0, span, gb + 12.1, gb + 16.65, lo, st)
        for h in lo:
            arched_opening(F, *h, depth=depth / 2, wall_m=st, side_m=st, back_m=None, n=8)
        F.gable(-0.35, span + 0.35, gb + 16.65, 1.9, -depth / 2, 0.2, roof)
    # side walls of the block
    for sgn in (-1, 1):
        a = np.asarray(centre) + lat * span / 2 * sgn - along * depth / 2 * sgn
        b = np.asarray(centre) + lat * span / 2 * sgn + along * depth / 2 * sgn
        Frame(mesh, a, b).rect(0, depth, gb, gb + 16.65, 0, st)


def viaduct(mesh, P0, P1, half_w, deck, arches, base, mats):
    """Masonry viaduct from P0 to P1: a wall on each flank pierced by round arches, the
    vaults through it, the roadway on top and parapets. `arches` are (u0, u1, z0): the
    span along the axis from P0 and the level of the ground under it."""
    st = mats['stone']
    P0, P1 = np.asarray(P0, float), np.asarray(P1, float)
    L = float(np.linalg.norm(P1 - P0))
    ax = (P1 - P0) / L
    wd = np.array([ax[1], -ax[0]])
    apex = deck - 1.5
    for sgn in (1, -1):
        # the frame's outward normal is to the right of A -> B: run it so that it faces away from the axis
        A, B = (P0 + wd * half_w, P1 + wd * half_w) if sgn == 1 else (P1 - wd * half_w, P0 - wd * half_w)
        F = Frame(mesh, A, B)
        holes = []
        for u0, u1, z0 in arches:
            a_, b_ = (u0, u1) if sgn == 1 else (L - u1, L - u0)
            holes.append((a_, b_, min(z0 - 0.5, apex - (b_ - a_) / 2 - 0.05), apex))
        wall_with_holes(F, 0, L, base, deck, holes, st)
        for h in holes:
            arched_opening(F, *h, depth=half_w * 2, wall_m=st, side_m=st, back_m=None, n=16)
        F.box(0, L, 0, 0.45, deck, deck + 1.05, st)  # parapet
        F.box(-0.2, L + 0.2, 0, 0.25, deck - 0.6, deck - 0.3, mats['trim'])  # string course under it
    F = Frame(mesh, P0 + wd * half_w, P1 + wd * half_w)
    F.poly([(0, 0, deck), (L, 0, deck), (L, -2 * half_w, deck), (0, -2 * half_w, deck)], mats.get('road', st))
    for u in (0.0, L):  # close the two ends down to the ground
        F.poly([(u, 0, base), (u, -2 * half_w, base), (u, -2 * half_w, deck), (u, 0, deck)][::(1 if u else -1)], st)


def arch_bridge(mesh, Q, deck, river, mats):
    """Masonry bridge on an OSM man_made=bridge outline: deck, parapets and one great arch."""
    st = mats['stone']
    c = Q.mean(0)
    u, s, vt = np.linalg.svd(Q - c)
    ax, wd = vt[0], vt[1]
    proj = (Q - c) @ ax
    half_l = float(np.ptp(proj)) / 2
    half_w = max(3.0, float(np.ptp((Q - c) @ wd)) / 2)
    for sgn in (1, -1):
        A = c - ax * half_l * sgn + wd * half_w * sgn
        B = c + ax * half_l * sgn + wd * half_w * sgn
        F = Frame(mesh, A, B)
        span = min(half_l * 2 * 0.8, (deck - river) * 2.2)
        apex = deck - 1.4
        hole = (half_l - span / 2, half_l + span / 2, river, apex)
        if (apex - river) < span / 2:  # flat segmental arch: keep the hole a semicircle within the height
            span = 2 * (apex - river) * 0.98
            hole = (half_l - span / 2, half_l + span / 2, river, apex)
        wall_with_holes(F, 0, 2 * half_l, river - 2, deck, [hole], st)
        arched_opening(F, *hole, depth=half_w * 2, wall_m=st, side_m=st, back_m=None, n=16)
        F.box(0, 2 * half_l, 0, 0.45, deck, deck + 1.05, st)  # parapet
        F.box(-0.2, 2 * half_l + 0.2, 0, 0.25, deck - 0.6, deck - 0.3, mats['trim'])
