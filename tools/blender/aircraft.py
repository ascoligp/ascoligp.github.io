"""The television helicopter and drones that hover over the circuit.

One set of dimensions gives two versions of each aircraft. The detailed one is for
renders: a shell cut by real windows, a cabin, a rotor head and a stabilised camera. The
light one is for the game: a few closed volumes that carry the colours, windows and
ambient shade of the detailed one in a single baked texture.

  python tools/blender/aircraft.py --export public/assets/tv-aircraft.bin
  python tools/blender/aircraft.py --blend modeling/aircraft.blend

Needs Python 3.13 with bpy 5.3, numpy and Pillow. Metres, x forward, y left, z up. The
skids of the helicopter and the legs of the drone stand on z = 0.

The file is a gzip stream: 'AGTV', version, length of the JSON (padded to 4 bytes), JSON
{meshes: [{name, vertices, triangles, size, middle, image, rotors}]}, then for each mesh int16
positions (1/32767 of `size` from `middle`), int8 normals (padded to 4 per vertex), uint16
texture coordinates, uint16 indices (padded to 4 bytes) and the JPEG (padded to 4 bytes).
Axes are those of the game: x right, y up, -z forward. `rotors` lists centre, radius,
axis and number of blades.
"""
import argparse, gzip, io, json, math, os, struct
import bpy, bmesh
import numpy as np
from mathutils import Matrix
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
FONTS = os.path.join(ROOT, 'public/assets/fonts')
RED, WHITE, DARK = (0.60, 0.012, 0.010), (0.80, 0.79, 0.76), (0.018, 0.020, 0.024)

# ---------------------------------------------------------------- shapes


def curve(xs, ys, x):
    """Monotone cubic through the points, without the bumps of an ordinary spline."""
    xs, ys, x = np.asarray(xs, float), np.asarray(ys, float), np.asarray(x, float)
    h, d = np.diff(xs), np.diff(ys) / np.diff(xs)
    m = np.empty(len(xs))
    m[0], m[-1] = d[0], d[-1]
    same = d[1:] * d[:-1] > 0
    a, b = 2 * h[1:] + h[:-1], h[1:] + 2 * h[:-1]
    with np.errstate(divide='ignore', invalid='ignore'):
        m[1:-1] = np.where(same, (a + b) / (a / d[:-1] + b / d[1:]), 0)
    i = np.clip(np.searchsorted(xs, x) - 1, 0, len(h) - 1)
    t = (x - xs[i]) / h[i]
    return ((1 + 2 * t) * (1 - t) ** 2 * ys[i] + t * (1 - t) ** 2 * h[i] * m[i]
            + t * t * (3 - 2 * t) * ys[i + 1] + t * t * (t - 1) * h[i] * m[i + 1])


def link(name, verts, faces, mat=None, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(map(int, f)) for f in faces])
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        shade(ob)
    if mat:
        me.materials.append(mat)
    return ob


def shade(ob, angle=32):
    ob.data.shade_smooth()
    ob.data.set_sharp_from_angle(angle=math.radians(angle))


def rings(name, loops, mat=None, caps=True, smooth=True):
    """Skin of a list of closed loops with the same number of points."""
    n, L = len(loops[0]), len(loops)
    verts = [p for loop in loops for p in loop]
    faces = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j)
             for i in range(L - 1) for j in range(n)]
    if caps:
        faces += [tuple(range(n)), tuple((L - 1) * n + j for j in range(n))]
    return link(name, verts, faces, mat, smooth)


def loft(name, table, nx, nr, mat=None, inset=0.0, x0=None, x1=None):
    """Hull through stations (x, bottom, top, half width, height of the widest point,
    roundness above it, roundness below it). Sections are superellipses."""
    t = np.array(sorted(table))
    s = (1 - np.cos(np.linspace(0, np.pi, nx + 1))) / 2
    if t[-1, 3] < 0.1:  # round nose: more sections where it closes
        s = np.where(s > 0.5, 1 - (1 - s) ** 1.45 * 0.5 ** -0.45, s)
    x = t[0, 0] + (t[-1, 0] - t[0, 0]) * s
    b, top, w, m, nu, nl = [curve(t[:, 0], t[:, i], x) for i in range(1, 7)]
    a = np.linspace(0, 2 * np.pi, nr, endpoint=False) + np.pi / nr
    loops = []
    for i in range(len(x)):
        c, sn = np.cos(a), np.sin(a)
        n = np.where(sn > 0, nu[i], nl[i])
        rise = np.where(sn > 0, top[i] - m[i], m[i] - b[i]) - inset
        width = max(w[i] - inset, 0.004)
        y = width * np.sign(c) * np.abs(c) ** (2 / n)
        z = m[i] + np.maximum(rise, 0.004) * np.sign(sn) * np.abs(sn) ** (2 / n)
        px = np.clip(x[i], t[0, 0] + inset, t[-1, 0] - inset)
        loops.append(np.stack([np.full(nr, px), y, z], 1))
    if inset:
        loops = [l for i, l in enumerate(loops) if i == 0 or abs(l[0, 0] - loops[i - 1][0, 0]) > 1e-4]
    return rings(name, loops, mat)


def tube(name, path, r, mat, n=16, smooth_path=0, squash=1.0):
    """Round bar along a path. `r` may be one radius or one for each point."""
    P = np.array(path, float)
    R = np.full(len(P), r, float) if np.isscalar(r) else np.array(r, float)
    if smooth_path:
        k = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
        t = np.linspace(0, k[-1], smooth_path)
        P, R = np.stack([curve(k, P[:, i], t) for i in range(3)], 1), np.interp(t, k, R)
    T = np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1)[:, None]
    up = np.array([0, 0, 1.0]) if abs(T[0, 2]) < 0.9 else np.array([1.0, 0, 0])
    loops = []
    for p, t, q in zip(P, T, R):
        u = np.cross(up, t)
        u /= np.linalg.norm(u)
        v = np.cross(t, u)
        a = np.linspace(0, 2 * np.pi, n, endpoint=False)[:, None]
        loops.append(p + q * (np.cos(a) * u + np.sin(a) * v * squash))
    return rings(name, loops, mat)


def round_poly(points, r, n=8):
    """Polygon with its corners rounded."""
    P, out = [np.array(p, float) for p in points], []
    for i, p in enumerate(P):
        a, b = P[i - 1] - p, P[(i + 1) % len(P)] - p
        la, lb = np.linalg.norm(a), np.linalg.norm(b)
        a, b = a / la, b / lb
        half = math.acos(np.clip(a @ b, -1, 1)) / 2
        cut = min(r / math.tan(half), la * 0.45, lb * 0.45)
        if n < 2:
            out.append(p)
            continue
        for t in np.linspace(0, 1, n):  # a conic is close enough to an arc
            q = (1 - t) ** 2 * (p + a * cut) + 2 * t * (1 - t) * p + t * t * (p + b * cut)
            out.append(q)
    return np.array(out)


def prism(name, poly, axis, a, b, mat=None, smooth=False):
    """Polygon extruded from a to b. axis 'y': points are (x, z). axis 'z': (x, y)."""
    at = (lambda p, t: (p[0], t, p[1])) if axis == 'y' else (lambda p, t: (p[0], p[1], t))
    return rings(name, [[at(p, a) for p in poly], [at(p, b) for p in poly]], mat, smooth=smooth)


def frame(name, poly, width, a, b):
    """Thin closed ribbon around a polygon: the gap of a door."""
    P = np.array(poly)
    d = np.roll(P, -1, 0) - np.roll(P, 1, 0)
    nrm = np.stack([d[:, 1], -d[:, 0]], 1)
    nrm /= np.linalg.norm(nrm, axis=1)[:, None]
    n = len(P)
    rows = [[(p[0], y, p[1]) for p in Q] for Q, y in ((P, a), (P + nrm * width, a), (P + nrm * width, b), (P, b))]
    verts = [v for row in rows for v in row]
    faces = [(i * n + j, i * n + (j + 1) % n, (i + 1) % 4 * n + (j + 1) % n, (i + 1) % 4 * n + j)
             for i in range(4) for j in range(n)]
    return link(name, verts, faces, smooth=False)


def box(name, size, at, mat, bevel=0.0, rot=None, segments=3):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=segments, affect='EDGES', profile=0.5)
    return bm_object(name, bm, at, mat, rot)


def ball(name, r, at, mat, n=32, scale=(1, 1, 1)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=n, v_segments=n // 2, radius=r)
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    return bm_object(name, bm, at, mat)


def disc(name, r, h, at, mat, axis='z', n=32, r2=None, bevel=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=r, radius2=r if r2 is None else r2, depth=h)
    if bevel:
        rim = [e for e in bm.edges if e.is_manifold and e.calc_face_angle(0) > 1]
        bmesh.ops.bevel(bm, geom=rim, offset=bevel, segments=3, affect='EDGES', profile=0.5)
    rot = {'z': None, 'x': Matrix.Rotation(math.pi / 2, 4, 'Y'), 'y': Matrix.Rotation(-math.pi / 2, 4, 'X')}[axis]
    return bm_object(name, bm, at, mat, rot)


def bm_object(name, bm, at, mat, rot=None):
    if rot is not None:
        bm.transform(rot)
    bm.transform(Matrix.Translation(at))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    shade(ob)
    if mat:
        me.materials.append(mat)
    return ob


def boolean(ob, others, how='DIFFERENCE'):
    for other in others:
        mod = ob.modifiers.new('cut', 'BOOLEAN')
        mod.operation, mod.object, mod.solver = how, other, 'EXACT'
    apply(ob)
    for other in others:
        remove(other)
    shade(ob)
    return ob


def apply(ob):
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    ob.modifiers.clear()
    old, ob.data = ob.data, me
    bpy.data.meshes.remove(old)


def copy(ob):
    c = ob.copy()
    c.data = ob.data.copy()
    bpy.context.scene.collection.objects.link(c)
    return c


def remove(ob):
    me = ob.data
    bpy.data.objects.remove(ob)
    if me and not me.users:
        bpy.data.meshes.remove(me)


# ---------------------------------------------------------------- materials


def livery(side):
    """Paint of one flank, seen from outside: metres (x, z) from (-8, 0) to (3, 4)."""
    S = 372
    W, H = 11 * S, 4 * S
    im = Image.new('RGB', (W, H), '#f3f1ec')
    d = ImageDraw.Draw(im)
    at = lambda x, z: ((x + 8) * S, (4 - z) * S)
    xs = np.linspace(-8, 3, 400)
    # a dark belly, a red sweep that climbs along the tail and three thin lines
    low = curve([-8, -5, -2.6, -0.8, 1.0, 2.0, 3], [1.62, 1.55, 1.30, 0.86, 0.80, 0.84, 0.97], xs)
    high = curve([-8, -5, -2.6, -0.8, 1.0, 2.0, 3], [2.60, 1.84, 1.66, 1.09, 1.015, 0.96, 1.01], xs)
    band = lambda a, b, c: d.polygon([at(x, z) for x, z in zip(xs, a)] + [at(x, z) for x, z in zip(xs[::-1], b[::-1])], fill=c)
    band(low, high, '#d3140f')
    band(np.zeros_like(low), low, '#17191e')
    t = np.interp(xs, [-2.6, -0.8, 1, 2.2], [0.04, 0.026, 0.024, 0.008])
    for i, c in enumerate(['#0b8f4d', '#f3f1ec', '#d3140f']):
        g = high + 0.8 * t + i * t
        band(g, g + t, c)

    def text(words, x, z, h, color, font='ci900.ttf', slant=0.0):
        f = ImageFont.truetype(os.path.join(FONTS, font), int(h * S * 1.38))
        l, t_, r, b = f.getbbox(words)
        w = Image.new('L', (r - l + int((b - t_) * slant) + 8, b - t_ + 8), 0)
        ImageDraw.Draw(w).text((4 - l, 4 - t_), words, font=f, fill=255)
        if slant:
            w = w.transform(w.size, Image.AFFINE, (1, slant, -slant * w.size[1], 0, 1, 0), Image.BICUBIC)
        if side < 0:  # the right flank is seen with the nose to the right
            w = w.transpose(Image.FLIP_LEFT_RIGHT)
        px, py = at(x, z)
        im.paste(Image.new('RGB', w.size, color), (int(px - w.size[0] / 2), int(py - w.size[1] / 2)), w)

    text('ASCOLI GP', 0.30, 0.915, 0.155, '#f3f1ec', slant=0.18)
    text('TV', -1.12, 2.46, 0.36, '#d3140f', slant=0.18)
    text('LIVE', -1.74, 1.735, 0.14, '#17191e', slant=0.18)
    text('I-ASGP', -4.35, 1.665, 0.17, '#f3f1ec', 'cn700.ttf')
    return im


def image(name, im):
    im = im.convert('RGBA')
    b = bpy.data.images.new(name, *im.size)
    b.pixels.foreach_set((np.asarray(im)[::-1].astype(np.float32) / 255).ravel())
    b.update()
    b.pack()
    return b


def materials():
    M = {}

    def mk(name, color, rough=0.5, metal=0.0, coat=0.0, flat=None, emit=0.0, glass=False, **more):
        """`flat` is the plain colour the game paints in its place."""
        m = bpy.data.materials.new('tv ' + name)
        m.use_nodes = True
        b = m.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = (*color, 1)
        b.inputs['Roughness'].default_value = rough
        b.inputs['Metallic'].default_value = metal
        b.inputs['Coat Weight'].default_value = coat
        b.inputs['Coat Roughness'].default_value = 0.03
        if emit:
            b.inputs['Emission Color'].default_value = (*color, 1)
            b.inputs['Emission Strength'].default_value = emit
        if glass:
            b.inputs['Transmission Weight'].default_value = 1
            b.inputs['IOR'].default_value = 1.3
        m['flat'] = flat or color
        m.diffuse_color = (*color, 1)
        M[name] = m
        return m

    mk('white', WHITE, 0.32, coat=1)
    mk('red', RED, 0.3, coat=1)
    mk('dark', DARK, 0.42, coat=0.5)
    mk('black', (0.012, 0.012, 0.013), 0.6)
    mk('rubber', (0.02, 0.02, 0.02), 0.8)
    mk('metal', (0.52, 0.53, 0.55), 0.28, 1, flat=(0.30, 0.31, 0.33))
    mk('steel', (0.20, 0.20, 0.21), 0.38, 1, flat=(0.10, 0.10, 0.11))
    mk('burnt', (0.30, 0.22, 0.16), 0.42, 1, flat=(0.13, 0.09, 0.07))
    mk('blade', (0.045, 0.047, 0.052), 0.42)
    mk('yellow', (0.78, 0.42, 0.02), 0.4)
    mk('seat', (0.055, 0.050, 0.048), 0.7)
    mk('suit', (0.035, 0.06, 0.13), 0.8)
    mk('skin', (0.45, 0.25, 0.17), 0.55)
    mk('screen', (0.10, 0.42, 0.75), 0.3, emit=2.2)
    mk('red light', (1.0, 0.03, 0.01), 0.3, emit=7)
    mk('green light', (0.02, 1.0, 0.16), 0.3, emit=7)
    mk('white light', (1.0, 0.95, 0.85), 0.3, emit=9)
    mk('glass', (0.62, 0.70, 0.72), 0.0, glass=True, flat=(0.03, 0.05, 0.07))
    mk('lens', (0.010, 0.012, 0.030), 0.03, coat=1, flat=(0.02, 0.03, 0.08))
    mk('grille', (0.02, 0.02, 0.022), 0.5, 0.6)
    # woven carbon for the drones
    c = mk('carbon', (0.022, 0.023, 0.026), 0.34, coat=1)
    N, L = c.node_tree.nodes, c.node_tree.links
    co, ck = N.new('ShaderNodeTexCoord'), N.new('ShaderNodeTexChecker')
    ck.inputs['Scale'].default_value = 90
    ck.inputs['Color1'].default_value, ck.inputs['Color2'].default_value = (0.012, 0.012, 0.014, 1), (0.036, 0.037, 0.041, 1)
    L.new(co.outputs['Object'], ck.inputs['Vector'])
    L.new(ck.outputs['Color'], N['Principled BSDF'].inputs['Base Color'])

    # the livery, projected on both flanks
    p = mk('livery', WHITE, 0.26, coat=1)
    N, L = p.node_tree.nodes, p.node_tree.links
    co, sep = N.new('ShaderNodeTexCoord'), N.new('ShaderNodeSeparateXYZ')
    L.new(co.outputs['Object'], sep.inputs['Vector'])
    u, v = N.new('ShaderNodeMapRange'), N.new('ShaderNodeMapRange')
    u.inputs['From Min'].default_value, u.inputs['From Max'].default_value = -8, 3
    v.inputs['From Min'].default_value, v.inputs['From Max'].default_value = 0, 4
    L.new(sep.outputs['X'], u.inputs['Value'])
    L.new(sep.outputs['Z'], v.inputs['Value'])
    uv, mix, left = N.new('ShaderNodeCombineXYZ'), N.new('ShaderNodeMix'), N.new('ShaderNodeMath')
    L.new(u.outputs['Result'], uv.inputs['X'])
    L.new(v.outputs['Result'], uv.inputs['Y'])
    left.operation = 'GREATER_THAN'
    left.inputs[1].default_value = 0
    L.new(sep.outputs['Y'], left.inputs[0])
    mix.data_type = 'RGBA'
    L.new(left.outputs[0], mix.inputs['Factor'])
    for side, socket in ((1, 7), (-1, 6)):
        t = N.new('ShaderNodeTexImage')
        # viewed from the left the nose points left: lettering is flipped in x
        t.image = image('livery %+d' % side, livery(-side))
        t.extension = 'EXTEND'
        L.new(uv.outputs[0], t.inputs['Vector'])
        L.new(t.outputs['Color'], mix.inputs[socket])
    L.new(mix.outputs[2], N['Principled BSDF'].inputs['Base Color'])
    return M


# ---------------------------------------------------------------- helicopter

POD = [  # x, bottom, top, half width, widest at, roundness above, below
    (2.46, 0.965, 1.035, 0.035, 1.00, 2.0, 2.0),
    (2.43, 0.87, 1.15, 0.17, 1.00, 2.0, 2.0),
    (2.33, 0.775, 1.31, 0.33, 1.01, 2.05, 2.1),
    (2.12, 0.685, 1.52, 0.50, 1.03, 2.1, 2.2),
    (1.80, 0.61, 1.77, 0.665, 1.05, 2.2, 2.4),
    (1.40, 0.555, 2.02, 0.80, 1.08, 2.3, 2.6),
    (0.95, 0.53, 2.18, 0.895, 1.12, 2.45, 2.8),
    (0.45, 0.52, 2.25, 0.94, 1.15, 2.55, 2.9),
    (-0.10, 0.52, 2.27, 0.95, 1.17, 2.6, 2.9),
    (-0.70, 0.54, 2.25, 0.92, 1.21, 2.55, 2.8),
    (-1.25, 0.63, 2.19, 0.83, 1.29, 2.45, 2.6),
    (-1.85, 0.83, 2.08, 0.655, 1.42, 2.3, 2.4),
    (-2.45, 1.06, 1.97, 0.46, 1.52, 2.15, 2.2),
    (-3.05, 1.235, 1.90, 0.335, 1.58, 2.05, 2.1),
    (-4.00, 1.37, 1.86, 0.25, 1.62, 2.0, 2.0),
    (-5.50, 1.47, 1.835, 0.185, 1.655, 2.0, 2.0),
    (-7.35, 1.565, 1.81, 0.125, 1.69, 2.0, 2.0),
]
COWL = [
    (0.52, 2.02, 2.16, 0.12, 2.08, 2.0, 2.0),
    (0.44, 1.98, 2.36, 0.33, 2.10, 2.2, 2.0),
    (0.24, 1.95, 2.56, 0.455, 2.14, 2.5, 2.0),
    (-0.10, 1.95, 2.70, 0.525, 2.19, 2.8, 2.0),
    (-0.55, 1.95, 2.75, 0.55, 2.22, 2.9, 2.0),
    (-1.10, 1.92, 2.72, 0.54, 2.22, 2.7, 2.0),
    (-1.70, 1.85, 2.60, 0.48, 2.16, 2.5, 2.0),
    (-2.30, 1.75, 2.40, 0.37, 2.04, 2.3, 2.0),
    (-2.85, 1.70, 2.12, 0.23, 1.90, 2.1, 2.0),
    (-3.25, 1.70, 1.92, 0.10, 1.80, 2.0, 2.0),
]
HUB = (0.0, 0.0, 3.22)
TAIL = (-7.02, -0.30, 2.18)
RADIUS, TAIL_RADIUS = 5.35, 0.93

WIND = [(2.60, 1.16), (2.60, 2.12), (1.13, 2.12), (1.74, 1.16)]
FRONT = [(1.60, 1.15), (1.02, 2.045), (0.20, 2.075), (0.20, 1.12)]
REAR = [(0.06, 1.12), (0.06, 2.075), (-0.66, 2.05), (-0.93, 1.60), (-0.90, 1.17)]
CHIN = [(2.17, 0.99), (1.66, 0.985), (1.55, 0.72), (1.95, 0.74)]
ROOF = [(0.92, 0.13), (0.40, 0.13), (0.40, 0.50), (0.86, 0.46)]
DOOR = [(1.72, 0.80), (1.72, 1.12), (1.06, 2.125), (0.14, 2.15), (0.14, 0.66), (1.52, 0.67)]
BACK = [(0.115, 0.66), (0.115, 2.15), (-0.72, 2.12), (-1.03, 1.62), (-1.00, 0.72)]
HATCH = [(-1.22, 1.02), (-1.22, 1.62), (-1.92, 1.64), (-1.92, 1.16)]


def aerofoil(chord, thick, n):
    """Symmetric section, leading edge at +y."""
    t = (1 - np.cos(np.linspace(0, np.pi, n + 1))) / 2
    h = thick * 5 * (0.2969 * np.sqrt(t) - 0.126 * t - 0.3516 * t ** 2 + 0.2843 * t ** 3 - 0.1036 * t ** 4)
    y = chord * (0.27 - t)
    return np.r_[np.stack([y, h * chord], 1), np.stack([y, -h * chord], 1)[-2:0:-1]]


def blade(name, r0, r1, chord, twist, mat, sections=24, n=14, cone=0.0, taper=0.0, thick=0.12, tip=None):
    loops = []
    for r in np.linspace(r0, r1, sections):
        u = (r - r0) / (r1 - r0)
        c = chord * (1 - taper * u) * min(1, 0.45 + u * 9) * (1 - 0.45 * max(0, (u - 0.965) / 0.035) ** 2)
        a = math.radians(twist * (1 - u) + 2)
        s = aerofoil(c, thick, n)
        loops.append([(r, y * math.cos(a) - z * math.sin(a), y * math.sin(a) + z * math.cos(a) + cone * r) for y, z in s])
    ob = rings(name, loops, mat)
    if tip:
        for i, (a, b, m) in enumerate(tip):
            ob.data.materials.append(m)
            for f in ob.data.polygons:
                if a <= f.center.x <= b:
                    f.material_index = i + 1
    return ob


def rotate(ob, m):
    ob.data.transform(m)
    ob.data.update()
    return ob


def fin(name, poly, y, thick, mat, n):
    """Swept surface: a polygon of (x, z) with a soft edge."""
    P = round_poly(poly, 0.12, n)
    c = P.mean(0)
    inner = c + (P - c) * 0.93
    loops = [[(p[0], y + s * thick * k, p[1]) for p in Q] for Q, s, k in
             ((inner, -1, 0.5), (P, -1, 0.18), (P, 1, 0.18), (inner, 1, 0.5))]
    return rings(name, loops, mat)


def helicopter(M, game=False):
    """Everything but the two rotors, detailed or for the game."""
    n = 6 if game else 24
    sm = 1 if game else 8
    B = []
    if game:
        B += [loft('pod', POD, 24, 18, M['livery']), loft('cowl', COWL, 10, 12, M['livery'])]
    else:
        B += cabin(M)
    # fins, tail plane and their caps
    B.append(fin('fin', [(-6.62, 1.72), (-7.18, 2.98), (-7.62, 2.98), (-7.42, 1.66)], 0, 0.10, M['livery'], sm))
    B.append(fin('ventral', [(-6.75, 1.66), (-7.42, 1.70), (-7.70, 0.98), (-7.40, 0.94)], 0, 0.085, M['dark'], sm))
    plane = aerofoil(0.46, 0.13, 4 if game else 14)
    B.append(rings('tailplane', [[(-5.72 + p[0] * k, y, 1.665 + p[1] * k) for p in plane]
                                 for y, k in ((-1.24, 0.6), (-1.2, 1), (1.2, 1), (1.24, 0.6))], M['white']))
    for s in (1, -1):
        B.append(fin('endplate', [(-5.44, 1.44), (-5.62, 1.98), (-6.02, 1.98), (-6.00, 1.44)], 1.24 * s, 0.035, M['red'], sm))
    # skids: tubes with a turned-up toe, two arched cross tubes, steps
    for s in (1, -1):
        B.append(tube('skid', [(-1.75, 1.10 * s, 0.075), (-1.0, 1.10 * s, 0.045), (1.55, 1.10 * s, 0.045),
                               (1.98, 1.09 * s, 0.10), (2.26, 1.06 * s, 0.26), (2.36, 1.04 * s, 0.38)], 0.045,
                      M['dark'], n, 7 if game else 40))
        if not game:
            B.append(tube('shoe', [(-0.9, 1.10 * s, 0.012), (1.3, 1.10 * s, 0.012)], 0.028, M['steel'], 12))
            B.append(box('step', (0.5, 0.17, 0.02), (0.72, 1.10 * s, 0.40), M['black'], 0.008))
            for x in (0.55, 0.9):
                B.append(tube('step arm', [(x, 1.08 * s, 0.38), (x, 1.03 * s, 0.20)], 0.013, M['dark'], 10))
    for x in (0.92, -0.92):
        arch = [(x, y, z) for y, z in ((-1.10, 0.05), (-1.04, 0.20), (-0.78, 0.455), (-0.45, 0.515), (0.45, 0.515), (0.78, 0.455), (1.04, 0.20), (1.10, 0.05))]
        B.append(tube('cross tube', arch, 0.042, M['dark'], n, 9 if game else 48))
    # exhaust, mast, gearbox of the tail rotor, tail guard
    B.append(tube('exhaust', [(-2.0, 0, 2.42), (-2.45, 0, 2.50), (-2.83, 0, 2.60)], [0.16, 0.175, 0.185], M['burnt'], 8 if game else 40, 3 if game else 12))
    B.append(disc('mast', 0.062, 0.62, (0, 0, 2.95), M['metal'], n=n))
    B.append(tube('gearbox', [(-6.82, 0, 2.18), (-7.02, 0, 2.18), (-7.22, 0, 2.18)], [0.05, 0.10, 0.03], M['dark'], n, 0 if game else 14))
    B.append(tube('tail shaft', [(-7.02, 0.0, 2.18), (-7.02, -0.30, 2.18)], 0.045, M['metal'], n))
    B.append(tube('tail guard', [(-7.30, 0, 1.02), (-7.62, 0, 0.80), (-7.95, 0, 0.92)], 0.022, M['dark'], n, 4 if game else 20))
    # stabilised camera under the nose
    cx, cz = 2.02, 0.375
    B.append(tube('camera mount', [(1.55, 0, 0.66), (cx, 0, 0.665)], 0.05, M['dark'], n))
    B.append(disc('camera pan', 0.115, 0.13, (cx, 0, 0.625), M['black'], n=8 if game else 40, bevel=0 if game else 0.012))
    B.append(ball('camera', 0.225, (cx, 0, cz), M['white'], 12 if game else 64))
    if not game:
        B += camera_ball(M, cx, cz, 0.225)
        B += trim(M)
    # microwave link to the outside broadcast van
    B.append(disc('link', 0.15, 0.13, (-1.30, 0, 0.555), M['white'], n=10 if game else 48, bevel=0 if game else 0.03))
    return B


def camera_ball(M, x, z, r):
    B = []
    # yoke on both sides, the flat window of the camera, a rangefinder and a seam
    for s in (1, -1):
        B.append(disc('yoke', 0.10, 0.05, (x, s * (r + 0.012), z), M['black'], 'y', 40, bevel=0.012))
        B.append(tube('yoke arm', [(x, s * (r + 0.018), z), (x, s * (r + 0.018), z + 0.15), (x, s * 0.12, z + 0.262)], 0.026, M['black'], 16, 20))
    down = Matrix.Rotation(math.radians(16), 4, 'Y')
    parts = [disc('window ring', 0.115, 0.05, (r - 0.012, 0.03, 0), M['black'], 'x', 48, bevel=0.01),
             disc('window', 0.092, 0.05, (r - 0.004, 0.03, 0), M['lens'], 'x', 48),
             disc('ranger ring', 0.038, 0.04, (r - 0.035, -0.115, 0.03), M['black'], 'x', 32, bevel=0.006),
             disc('ranger', 0.027, 0.04, (r - 0.031, -0.115, 0.03), M['lens'], 'x', 32),
             tube('seam', [(0, r * 1.001 * math.cos(a), r * 1.001 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 65)], 0.004, M['black'], 8)]
    return B + [rotate(p, Matrix.Translation((x, 0, z)) @ down) for p in parts]


def cabin(M):
    """The shell with its windows, doors and what is inside."""
    nx, nr = 150, 128
    side = lambda name, poly, r, a, b: [prism(name, round_poly(poly, r), 'y', a * s, b * s) for s in (1, -1)]
    windows = lambda: (side('wind', WIND, 0.10, 0.028, 1.4) + side('front', FRONT, 0.09, 0.3, 1.4)
                       + side('rear', REAR, 0.10, 0.3, 1.4) + side('chin', CHIN, 0.09, 0.14, 1.4)
                       + [prism('roof', round_poly([(x, y * s) for x, y in ROOF], 0.06), 'z', 1.7, 2.6) for s in (1, -1)])
    shell = loft('pod', POD, nx, nr, M['livery'])
    boolean(shell, [loft('hollow', [t for t in POD if t[0] > -2.0], 110, 96, M['black'], 0.030)])
    gaps = [frame('door gap', round_poly(p, 0.12, 12), 0.009, a * s, b * s) for s in (1, -1)
            for p, a, b in ((DOOR, 0.45, 1.4), (BACK, 0.45, 1.4), (HATCH, 0.35, 1.4))]
    boolean(shell, windows() + gaps)
    shell.data.materials.append(M['black'])
    glass = []
    for w in windows():
        g = loft('glass', POD, nx, nr, M['glass'], 0.007)
        boolean(g, [loft('inside', POD, nx, nr, None, 0.012)])
        boolean(g, [w], 'INTERSECT')
        g.data.materials.clear()
        g.data.materials.append(M['glass'])
        g.name = 'glass'
        glass.append(g)
    cowl = loft('cowl', COWL, 90, 96, M['livery'])
    B = [shell, cowl] + glass
    # air intakes on the cowling, seats, floor and instruments
    for s in (1, -1):
        for i in range(6):
            B.append(box('louvre', (0.36, 0.03, 0.022), (-0.15, s * 0.548, 2.22 + i * 0.052), M['grille'], 0.006, Matrix.Rotation(s * 0.5, 4, 'X')))
        B.append(box('intake', (0.44, 0.03, 0.35), (-0.15, s * 0.533, 2.35), M['black'], 0.012))
        B.append(box('handle', (0.13, 0.022, 0.03), (0.30, s * 0.953, 1.02), M['dark'], 0.008))
        B.append(box('handle', (0.13, 0.022, 0.03), (-0.78, s * 0.928, 1.02), M['dark'], 0.008))
        for y, x, suit in ((0.42, 0.72, True), (0.42, -0.45, s > 0)):
            B += seat(M, x, s * y, suit, x > 0 and s < 0)
    for name, size, at in (('floor', (3.0, 2, 0.05), (0.45, 0, 0.66)), ('bulkhead', (0.05, 2, 2), (-1.05, 0, 1.4))):
        B.append(boolean(box(name, size, at, M['seat']), [loft('trim', POD, 90, 96, M['seat'], 0.034)], 'INTERSECT'))
    B.append(box('console', (0.62, 0.24, 0.34), (1.32, 0, 0.82), M['black'], 0.03))
    B.append(box('panel', (0.14, 0.92, 0.30), (1.72, 0, 1.13), M['black'], 0.05, Matrix.Rotation(0.18, 4, 'Y')))
    for y in (-0.27, 0.0, 0.27):
        B.append(box('display', (0.01, 0.20, 0.17), (1.640, y, 1.14), M['screen'], 0.003, Matrix.Rotation(0.18, 4, 'Y')))
    # monitor of the camera operator, behind on the left
    B.append(box('monitor', (0.04, 0.42, 0.27), (0.22, 0.42, 1.38), M['black'], 0.012))
    B.append(box('monitor picture', (0.006, 0.38, 0.23), (0.198, 0.42, 1.38), M['screen'], 0.001))
    return B


def seat(M, x, y, person, pilot):
    tilt = Matrix.Rotation(-0.16, 4, 'Y')
    B = [box('cushion', (0.46, 0.44, 0.12), (x, y, 0.93), M['seat'], 0.045),
         box('seat base', (0.36, 0.34, 0.22), (x, y, 0.77), M['black'], 0.02),
         box('back', (0.10, 0.44, 0.64), (x - 0.27, y, 1.27), M['seat'], 0.04, tilt),
         box('head rest', (0.08, 0.24, 0.16), (x - 0.34, y, 1.66), M['seat'], 0.035, tilt)]
    if person:
        B += [loft_body(M, x, y),
              ball('helmet', 0.142, (x - 0.12, y, 1.735), M['white'], 32, (1.1, 0.95, 1)),
              ball('visor', 0.128, (x - 0.078, y, 1.735), M['lens'], 32, (1.02, 0.92, 0.72)),
              ball('chin', 0.075, (x - 0.055, y, 1.655), M['skin'], 24)]
        for s in (1, -1):
            hand = (x + 0.42, y + s * 0.08, 1.16) if pilot else (x + 0.34, y + s * 0.15, 1.12)
            B.append(tube('arm', [(x - 0.17, y + s * 0.215, 1.50), (x + 0.02, y + s * 0.27, 1.22), hand], [0.062, 0.052, 0.036], M['suit'], 16, 16))
            B.append(ball('hand', 0.045, hand, M['black'], 16))
            B.append(tube('leg', [(x - 0.10, y + s * 0.10, 1.03), (x + 0.34, y + s * 0.14, 1.08), (x + 0.52, y + s * 0.14, 0.72)], [0.088, 0.075, 0.05], M['suit'], 16, 18))
    if pilot:
        B.append(tube('stick', [(x + 0.40, y, 0.68), (x + 0.44, y, 1.0), (x + 0.42, y, 1.2)], 0.013, M['black'], 10, 10))
    return B


def loft_body(M, x, y):
    loops = []
    for z, dx, a, b in ((0.99, -0.10, 0.15, 0.17), (1.15, -0.12, 0.125, 0.16), (1.35, -0.16, 0.13, 0.19), (1.50, -0.18, 0.11, 0.205), (1.57, -0.17, 0.07, 0.11), (1.64, -0.14, 0.05, 0.055)):
        t = np.linspace(0, 2 * np.pi, 28, endpoint=False)
        loops.append([(x + dx + a * math.cos(u), y + b * math.sin(u), z) for u in t])
    return rings('torso', loops, M['suit'])


def trim(M):
    """Small parts: aerials, lights, pitot tube, wipers, filler cap, cable cutter."""
    B = []
    for s, m in ((1, 'red light'), (-1, 'green light')):
        B.append(ball('position light', 0.030, (-5.70, s * 1.275, 1.72), M[m], 20, (1.5, 0.8, 0.8)))
        B.append(tube('pitot', [(2.05, s * 0.36, 0.80), (2.12, s * 0.42, 0.76), (2.36, s * 0.42, 0.76)], 0.010, M['metal'], 12, 14))
        B.append(tube('wiper', [(2.20, s * 0.10, 1.40), (1.93, s * 0.27, 1.64), (1.72, s * 0.32, 1.80)], 0.009, M['black'], 10, 12))
        B.append(ball('landing light', 0.07, (1.18, s * 0.26, 0.535), M['white light'], 24, (1, 1, 0.45)))
        B.append(disc('landing light ring', 0.082, 0.02, (1.18, s * 0.26, 0.528), M['black'], n=32))
    B.append(ball('beacon', 0.048, (-7.40, 0, 3.0), M['red light'], 24, (1.2, 0.8, 1)))
    B.append(ball('strobe', 0.026, (-7.60, 0, 1.45), M['white light'], 20))
    for x, z, h in ((-3.4, 1.88, 0.26), (-1.9, 0.80, -0.24)):
        k = 1 if h > 0 else -1
        B.append(fin('aerial', [(x, z), (x - 0.10, z + h), (x - 0.20, z + h), (x - 0.20, z)], 0, 0.012, M['black'], 6))
    B.append(disc('gps', 0.055, 0.03, (-4.1, 0, 1.87), M['white'], n=32, bevel=0.01))
    B.append(disc('filler', 0.055, 0.012, (-1.55, 0.752, 1.42), M['metal'], 'y', 32, bevel=0.003))
    B.append(tube('cable cutter', [(1.42, 0, 2.02), (1.50, 0, 2.27), (1.72, 0, 2.38)], [0.028, 0.020, 0.008], M['dark'], 12, 14))
    # exhaust shroud, engine deck line and ribs
    B.append(tube('exhaust lip', [(-2.80, 0, 2.594), (-2.845, 0, 2.604)], [0.196, 0.196], M['steel'], 40))
    B.append(tube('exhaust hole', [(-2.70, 0, 2.565), (-2.8455, 0, 2.6045)], [0.13, 0.168], M['black'], 40))
    return B


def rotor_head(M):
    """Main rotor about the origin: star, dampers, pitch links, swashplate and three blades."""
    P = [disc('hub', 0.15, 0.09, (0, 0, 0), M['steel'], n=48, bevel=0.015), disc('hub cap', 0.10, 0.12, (0, 0, 0.09), M['red'], n=48, r2=0.05, bevel=0.012),
         disc('swashplate', 0.20, 0.045, (0, 0, -0.34), M['metal'], n=48, bevel=0.01), disc('swashplate ring', 0.23, 0.03, (0, 0, -0.39), M['steel'], n=48, bevel=0.008)]
    for k in range(3):
        a = Matrix.Rotation(k * 2 * math.pi / 3, 4, 'Z')
        arm = [box('star arm', (0.52, 0.16, 0.035), (0.30, 0, 0), M['yellow'], 0.014),
               box('sleeve', (0.40, 0.115, 0.022), (0.50, 0, 0.040), M['steel'], 0.008), box('sleeve', (0.40, 0.115, 0.022), (0.50, 0, -0.040), M['steel'], 0.008),
               disc('damper', 0.052, 0.12, (0.42, 0, 0), M['rubber'], n=32, bevel=0.01),
               tube('pitch link', [(0.21, 0.13, -0.33), (0.40, 0.17, -0.02)], 0.014, M['metal'], 14), ball('link end', 0.026, (0.40, 0.17, -0.02), M['steel'], 20),
               box('pitch horn', (0.06, 0.16, 0.03), (0.42, 0.11, -0.03), M['steel'], 0.008),
               blade('main blade', 0.62, RADIUS, 0.35, 10, M['blade'], 40, 16, 0.035, tip=[(4.62, 4.86, M['white']), (4.86, 5.12, M['red']), (5.12, 5.4, M['white'])])]
        P += [rotate(p, a) for p in arm]
    return P


def tail_rotor(M):
    """Tail rotor about the origin, turning about the y axis."""
    up = Matrix.Rotation(-math.pi / 2, 4, 'X')
    P = [disc('tail hub', 0.07, 0.08, (0, 0, 0), M['steel'], n=32, bevel=0.01), box('tail yoke', (0.42, 0.09, 0.03), (0, 0, 0), M['yellow'], 0.01)]
    for k in range(2):
        b = blade('tail blade', 0.17, TAIL_RADIUS, 0.185, 6, M['blade'], 20, 12, tip=[(0.66, 0.78, M['red']), (0.78, 1, M['white'])])
        P.append(rotate(b, Matrix.Rotation(k * math.pi, 4, 'Z')))
    return [rotate(p, up) for p in P]


# ---------------------------------------------------------------- drone

ARMS, REACH, PROP, DECK = 6, 0.62, 0.265, 0.50


def drone(M, game=False):
    """Six-rotor camera drone, 1.8 m across the blades. Returns (body, rotor centres)."""
    n = 5 if game else 24
    B = []
    hull = [(0.33, 0.475, 0.50, 0.03, 0.487, 2, 2), (0.29, 0.445, 0.545, 0.13, 0.485, 2.3, 2.3), (0.15, 0.43, 0.60, 0.185, 0.485, 2.8, 2.8),
            (-0.10, 0.43, 0.615, 0.19, 0.485, 2.9, 2.9), (-0.27, 0.44, 0.57, 0.15, 0.485, 2.5, 2.5), (-0.33, 0.47, 0.51, 0.05, 0.487, 2, 2)]
    B.append(loft('hull', hull, 8 if game else 70, 12 if game else 72, M['white']))
    if not game:
        # the lid is red, with a dark line around it and an air slot on each side
        lid = loft('lid', hull, 70, 96, M['red'], -0.004)
        boolean(lid, [prism('lid edge', round_poly([(0.17, 0.115), (0.17, -0.115), (-0.24, -0.105), (-0.24, 0.105)], 0.045, 14), 'z', 0.5, 0.7)], 'INTERSECT')
        B.append(lid)
        for s in (1, -1):
            for i in range(5):
                B.append(box('slot', (0.012, 0.02, 0.05), (-0.03 - i * 0.03, s * 0.186, 0.50), M['black'], 0.004, Matrix.Rotation(0.4, 4, 'Y')))
        for i in range(4):
            B.append(box('charge', (0.028, 0.012, 0.004), (-0.20, -0.045 + i * 0.03, 0.602), M['green light'], 0.001))
    else:
        B.append(box('lid', (0.36, 0.24, 0.02), (-0.03, 0, 0.612), M['red'], 0))
    B.append(box('plate', (0.46, 0.30, 0.012), (0, 0, 0.428), M['carbon'], 0 if game else 0.004))
    centres = []
    for k in range(ARMS):
        a = math.radians(30 + 60 * k)
        c, s = math.cos(a), math.sin(a)
        turn = Matrix.Rotation(a, 4, 'Z')
        front = c > 0
        centres.append((REACH * c, REACH * s, DECK + 0.105))
        B.append(tube('arm', [(0.13 * c, 0.13 * s, 0.475), (REACH * c, REACH * s, DECK)], 0.019 if not game else 0.024, M['carbon'], n))
        parts = [disc('motor', 0.044, 0.062, (REACH, 0, DECK + 0.045), M['steel'], n=8 if game else 40, bevel=0 if game else 0.006)]
        if not game:
            parts += [disc('motor base', 0.047, 0.018, (REACH, 0, DECK + 0.006), M['red'], n=40, bevel=0.004),
                      disc('motor cap', 0.018, 0.02, (REACH, 0, DECK + 0.085), M['metal'], n=24, bevel=0.004),
                      tube('collar', [(0.20, 0, 0.480), (0.245, 0, 0.482)], 0.027, M['red'], 24),
                      tube('motor cup', [(REACH - 0.075, 0, DECK - 0.003), (REACH - 0.04, 0, DECK)], 0.026, M['black'], 24),
                      ball('arm light', 0.017, (REACH, 0, DECK - 0.020), M['red light' if front else 'green light'], 20)]
        else:
            parts.append(box('arm light', (0.045, 0.045, 0.03), (REACH, 0, DECK - 0.012), M['red light' if front else 'green light']))
        B += [rotate(p, turn) for p in parts]
    # two legs, splayed, with a foot rail
    for s in (1, -1):
        for x in (0.12, -0.12):
            B.append(tube('leg', [(x, s * 0.12, 0.43), (x * 1.1, s * 0.30, 0.03)], 0.011 if not game else 0.014, M['carbon'], n if not game else 4))
        B.append(tube('foot', [(-0.24, s * 0.305, 0.02), (0.24, s * 0.305, 0.02)], 0.015, M['rubber'] if not game else M['carbon'], n if not game else 4))
    # gimbal: pan motor, yoke, camera with lens hood
    B.append(disc('pan', 0.040, 0.05, (0.06, 0, 0.40), M['black'], n=8 if game else 40, bevel=0 if game else 0.006))
    if game:
        B.append(box('camera', (0.21, 0.15, 0.13), (0.07, 0, 0.27), M['black']))
        B.append(disc('lens', 0.050, 0.11, (0.21, 0, 0.27), M['lens'], 'x', 8))
    else:
        B.append(tube('yoke', [(0.06, 0, 0.375), (-0.06, 0.02, 0.37), (-0.075, 0.095, 0.35), (0.0, 0.118, 0.30), (0.05, 0.118, 0.27)], 0.014, M['carbon'], 18, 40))
        B.append(disc('tilt', 0.034, 0.04, (0.05, 0.108, 0.27), M['black'], 'y', 40, bevel=0.005))
        B.append(box('camera', (0.17, 0.135, 0.125), (0.055, 0.01, 0.27), M['black'], 0.012))
        B.append(box('camera top', (0.13, 0.05, 0.02), (0.05, 0.01, 0.338), M['steel'], 0.006))
        B.append(box('tally', (0.012, 0.012, 0.012), (0.137, 0.058, 0.318), M['red light'], 0.003))
        for x, r, m in ((0.155, 0.046, 'steel'), (0.185, 0.050, 'black'), (0.215, 0.047, 'steel'), (0.240, 0.055, 'black')):
            B.append(disc('barrel', r, 0.026, (x, 0.01, 0.27), M[m], 'x', 48, bevel=0.003))
        B.append(ball('lens', 0.044, (0.243, 0.01, 0.27), M['lens'], 40, (0.35, 1, 1)))
        # aerials and positioning mast
        for s in (1, -1):
            B.append(tube('aerial', [(-0.27, s * 0.09, 0.53), (-0.36, s * 0.13, 0.70)], 0.006, M['black'], 12))
        B.append(tube('gps mast', [(-0.20, 0, 0.60), (-0.20, 0, 0.70)], 0.006, M['carbon'], 12))
    B.append(disc('gps', 0.042, 0.018, (-0.20, 0, 0.705), M['white'], n=8 if game else 40, bevel=0 if game else 0.005))
    return B, centres


def propeller(M):
    P = [disc('nut', 0.014, 0.022, (0, 0, 0.005), M['metal'], n=20, bevel=0.003)]
    for k in range(2):
        b = blade('propeller', 0.012, PROP, 0.046, 18, M['blade'], 22, 10, 0.02, 0.45, 0.10, tip=[(0.225, 0.3, M['red'])])
        P.append(rotate(b, Matrix.Rotation(k * math.pi, 4, 'Z')))
    return P


# ---------------------------------------------------------------- assembly


def join(name, objects, origin=(0, 0, 0), spin=None):
    """One object from many, turning about `origin`."""
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = ob.data.name = name
    ob.location = origin
    return ob


def build_helicopter(M):
    """Detailed helicopter: an empty at the skids with body, glass and rotors as children."""
    body = helicopter(M)
    glass = [o for o in body if o.name.startswith('glass')]
    parts = [join('TV helicopter', [o for o in body if o not in glass]), join('TV helicopter glass', glass),
             join('TV helicopter rotor', rotor_head(M), HUB), join('TV helicopter tail rotor', tail_rotor(M), TAIL)]
    return parented('TV helicopter root', parts)


def build_drone(M):
    body, centres = drone(M)
    parts = [join('TV drone', body)]
    prop = join('TV drone propeller', propeller(M))
    for k, c in enumerate(centres):
        p = prop if k == 0 else prop.copy()
        if k:
            bpy.context.scene.collection.objects.link(p)
        p.location = c
        p.rotation_euler.z = k * 0.9
        parts.append(p)
    return parented('TV drone root', parts)


def parented(name, parts):
    root = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(root)
    for p in parts:
        p.parent = root
    return root


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    return s


# ---------------------------------------------------------------- the version for the game


def flat_paint(objects):
    """Turn every material into its plain colour times ambient shade, for the bake."""
    for m in {slot.material for o in objects for slot in o.material_slots if slot.material}:
        N, L = m.node_tree.nodes, m.node_tree.links
        base, out = N['Principled BSDF'].inputs['Base Color'], next(n for n in N if n.type == 'OUTPUT_MATERIAL')
        mix, ao, shade_, emit = N.new('ShaderNodeMix'), N.new('ShaderNodeAmbientOcclusion'), N.new('ShaderNodeMapRange'), N.new('ShaderNodeEmission')
        mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
        mix.inputs['Factor'].default_value = 1
        ao.inputs['Distance'].default_value = 0.7
        ao.samples = 16
        shade_.inputs['To Min'].default_value = 0.35
        L.new(ao.outputs['AO'], shade_.inputs['Value'])
        L.new(shade_.outputs['Result'], mix.inputs[7])
        if m.name.startswith(('tv glass', 'tv lens')):
            # panes that look up at the sky are paler than those that look down
            geo, sep, ramp = N.new('ShaderNodeNewGeometry'), N.new('ShaderNodeSeparateXYZ'), N.new('ShaderNodeValToRGB')
            L.new(geo.outputs['Normal'], sep.inputs[0])
            L.new(sep.outputs['Z'], ramp.inputs[0])
            ramp.color_ramp.elements[0].color = (0.012, 0.017, 0.022, 1)
            ramp.color_ramp.elements[1].color = (0.16, 0.27, 0.40, 1)
            L.new(ramp.outputs[0], mix.inputs[6])
        elif base.links:
            L.new(base.links[0].from_socket, mix.inputs[6])
        else:
            mix.inputs[6].default_value = (*m['flat'], 1)
        L.new(mix.outputs[2], emit.inputs['Color'])
        L.new(emit.outputs[0], out.inputs['Surface'])


def bake(low, high, side, reach):
    """Paint the light mesh with what the detailed one shows in the same place."""
    s = bpy.context.scene
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = low
    low.select_set(True)
    low.data.materials.clear()
    m = bpy.data.materials.new('bake')
    m.use_nodes = True
    t = m.node_tree.nodes.new('ShaderNodeTexImage')
    t.image = bpy.data.images.new('bake', side, side)
    m.node_tree.nodes.active = t
    low.data.materials.append(m)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(58), island_margin=0.004, area_weight=0.6, correct_aspect=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    for o in high:
        o.select_set(True)
    s.cycles.samples = 16
    s.render.bake.margin = 6
    bpy.ops.object.bake(type='EMIT', use_selected_to_active=True, cage_extrusion=reach, max_ray_distance=reach * 2.2, margin=6)
    px = np.empty(side * side * 4, np.float32)
    t.image.pixels.foreach_get(px)
    im = Image.fromarray((np.clip(px.reshape(side, side, 4)[::-1, :, :3], 0, 1) * 255 + 0.5).astype(np.uint8))
    buf = io.BytesIO()
    im.save(buf, 'JPEG', quality=84, optimize=True, subsampling=0)
    return buf.getvalue()


def triangles(ob):
    """Welded vertices (position, normal, texture coordinate) and triangles, in game axes."""
    me = ob.data
    me.calc_loop_triangles()
    n = len(me.loops)
    vi, co, no, uv = np.empty(n, np.int32), np.empty(len(me.vertices) * 3), np.empty(n * 3), np.empty(n * 2)
    me.loops.foreach_get('vertex_index', vi)
    me.vertices.foreach_get('co', co)
    me.corner_normals.foreach_get('vector', no)
    me.uv_layers.active.data.foreach_get('uv', uv)
    tri = np.empty(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get('loops', tri)
    turn = lambda a: np.stack([-a[:, 1], a[:, 2], -a[:, 0]], 1)
    rows = np.hstack([np.round(turn(co.reshape(-1, 3)[vi]) * 5000), np.round(turn(no.reshape(-1, 3)) * 127), np.round(uv.reshape(-1, 2) * 65535)])
    rows, index = np.unique(rows, axis=0, return_inverse=True)
    tri = index.ravel()[tri].reshape(-1, 3)
    P = rows[:, :3]
    area = np.linalg.norm(np.cross(P[tri[:, 1]] - P[tri[:, 0]], P[tri[:, 2]] - P[tri[:, 0]]), axis=1)
    return P / 5000, rows[:, 3:6], rows[:, 6:], tri[area > 0.5]


def export(path, helicopter_side=1024, drone_side=512):
    clear()
    M = materials()
    game = lambda p: [round(v, 4) for v in (-p[1], p[2], -p[0])]
    meshes, blobs = [], []
    pad = lambda b: b + b'\0' * (-len(b) % 4)
    for name, build, light, side, reach in (('helicopter', build_helicopter, helicopter, helicopter_side, 0.07), ('drone', build_drone, drone, drone_side, 0.02)):
        root = build(M)
        high = [o for o in root.children if 'rotor' not in o.name and 'propeller' not in o.name]
        made = light(M, True)
        body, centres = made if name == 'drone' else (made, None)
        low = join(name, body)
        shade(low, 45)
        flat_paint(high)
        jpeg = bake(low, high, side, reach)
        P, N, U, tri = triangles(low)
        lo, hi = P.min(0), P.max(0)
        middle, size = (lo + hi) / 2, float((hi - lo).max() / 2)
        blobs += [pad(np.round((P - middle) / size * 32767).astype('<i2').tobytes()),
                  np.c_[N, np.zeros(len(N))].astype('i1').tobytes(), U.astype('<u2').tobytes(),
                  pad(tri.astype('<u2').tobytes()), pad(jpeg)]
        rotors = ([[game(HUB), RADIUS, 'y', 3], [game(TAIL), TAIL_RADIUS, 'x', 2]] if name == 'helicopter'
                  else [[game(c), PROP, 'y', 2] for c in centres])
        meshes.append(dict(name=name, vertices=len(P), triangles=len(tri), size=round(size, 5),
                           middle=[round(float(v), 5) for v in middle], image=len(jpeg), rotors=rotors))
        for o in list(bpy.data.objects):
            remove(o)
        M = materials()
    head = json.dumps(dict(meshes=meshes), separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    with open(path, 'wb') as raw, gzip.GzipFile(fileobj=raw, mode='wb', compresslevel=9, mtime=0, filename='') as f:
        f.write(b'AGTV' + struct.pack('<II', 1, len(head)) + head + b''.join(blobs))
    print(json.dumps([{k: m[k] for k in ('name', 'vertices', 'triangles', 'image')} for m in meshes]), os.path.getsize(path), 'bytes')


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--export', help='file for the game')
    ap.add_argument('--blend', help='Blender file with the detailed models')
    a = ap.parse_args()
    if a.export:
        export(a.export)
    if a.blend:
        clear()
        M = materials()
        build_helicopter(M)
        build_drone(M).location = (3.5, 3.2, 0)
        os.makedirs(os.path.dirname(os.path.abspath(a.blend)), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(a.blend))
