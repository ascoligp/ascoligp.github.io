"""Procedural Ascoli along the circuit, built and rendered in Blender.

Everything here is generated from repository data (OSM footprints, surfaces and trees in
public/geo/osm.json, the lap in public/geo/track.json with the simulator's widths) plus
procedural shader-node materials, so the result can be published with the game.
Street View photos are used only to place comparison cameras and as private reference.

    .venv/bin/python tools/blender/city.py --tag step10 --views 6

1. Buildings: walls split into floors and bays with real recessed windows, travertine
   surrounds, sills, shutters, string courses, a stepped cornice, shop fronts on the
   ground floor facing the course, and hipped terracotta roofs.
2. Ground: the repository's street, lane, kerb and piazza surfaces draped on the graded
   road height, plus the race lane with its markings.
3. Street furniture and vegetation: lamp posts along the course, trees at OSM tree
   positions and scattered in parks near the course.
4. Lighting: physical sky and sun. Cycles renders from the Street View camera poses so
   each render sits next to its photo.

Output: modeling/city/<name>/ with city.blend, renders and photo/render pairs.
"""
import argparse, json, math, os, random, re, sys, time
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import landmarks as LM  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'modeling', 'city')
SV = os.path.join(ROOT, 'modeling', 'streetview')

PLASTER = ['#d9b98c', '#c99a6e', '#d7a98a', '#e0c9a0', '#bfa17c', '#cfae8a', '#d8c3a0', '#c7a589']
# OSM names of the buildings that get a bespoke generator instead of the generic facade
# (role, compass bearing the main front faces or None to face the course)
LANDMARKS = {
    "Cattedrale di Sant'Emidio": ('cathedral', 270),  # front on Piazza Arringo, to the west
    'Chiesa di Santa Maria del Carmine': ('cathedral', None),
    'Battistero di San Giovanni': ('baptistery', None),
    "Palazzo dell'Arengo": ('arcade', None),
}
# Street surfaces read from the reference photos (every 50 m): setts on Corso Mazzini and
# Piazza Sant'Agostino, banded setts on Piazza Arringo, worn unmarked asphalt in the rest of
# the old town, centre lines only on the wide roads.
PAVED_PIAZZA = {'Piazza Arringo'}
PAVED_STREET = {"Piazza Sant'Agostino", 'Corso Giuseppe Mazzini'}
HISTORIC = {'Largo del Cremore', 'Via Francesco Tamburini', 'Piazza Ventidio Basso', 'Via Pietro Marucci',
            'Via Emidio Clementi', 'Via delle Torri', "Piazza Sant'Agostino", 'Corso Giuseppe Mazzini',
            "Piazza Cecco d'Ascoli", 'Piazza Santa Maria Intervineas', 'Piazza Arringo', 'Via Venti Settembre',
            'Piazza Roma'}
SHUTTER = ['#3f5a3c', '#4d6a46', '#6b4a2e', '#5a3d27', '#7a6a55']
# Ground floor and upper storey heights by period, for buildings whose storeys were counted
# in the wall survey (modeling/survey.json, see docs/STREETVIEW.md)
STOREY = {'medieval': (3.6, 3.3), 'renaissance_baroque': (4.4, 4.0), 'nineteenth': (4.2, 3.8), 'early_20c': (4.0, 3.6),
          'postwar_modern': (3.4, 3.1), 'contemporary': (3.3, 3.0)}
MODERN = ('postwar_modern', 'contemporary')
# survey notes that say greenery stands in front of the wall
GREEN = re.compile(r'\b(trees?|vegetation|wooded|ivy|shrubs?|hedge|wisteria|climbers?|brambles|overgrown|foliage|palms?)\b', re.I)


# True when the scene is built for the game (--game): the same walls, without the parts
# that are too small to see from a racing car and would cost millions of triangles
GAME = False
FOOT = 8.0  # how far the game's walls go on below their ground line


def storey(obs):
    return STOREY.get(obs.get('era'), (4.0, 3.6))


def srgb(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (1.0,)


class Mesh:
    """Accumulates quads with material slots and metre-based UVs, then builds one object."""

    def __init__(self):
        self.v, self.f, self.m = [], [], []

    def quad(self, pts, mat):
        b = len(self.v)
        self.v += [tuple(map(float, p)) for p in pts]
        self.f.append(tuple(range(b, b + len(pts))))
        self.m.append(mat)

    def build(self, name, mats, coll):
        import bpy
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        uv = me.uv_layers.new(name='m')
        for mt in mats:
            me.materials.append(mt)
        V = np.array(self.v)
        for p, mi in zip(me.polygons, self.m):
            p.material_index = mi
            n = np.array(p.normal)
            idx = list(p.loop_indices)
            vs = V[[me.loops[i].vertex_index for i in idx]]
            if abs(n[2]) < 0.6:  # wall-like: along the wall and height
                t = np.array([-n[1], n[0], 0.0])
                t /= max(np.linalg.norm(t), 1e-9)
                for li, q in zip(idx, vs):
                    uv.data[li].uv = (float(q @ t), float(q[2]))
            else:
                for li, q in zip(idx, vs):
                    uv.data[li].uv = (float(q[0]), float(q[1]))
        ob = bpy.data.objects.new(name, me)
        coll.objects.link(ob)
        return ob


# ----------------------------------------------------------------------------- materials
def materials():
    import bpy
    M = {}

    def new(name):
        m = bpy.data.materials.new(name)
        nt = m.node_tree
        nt.nodes.clear()
        out = nt.nodes.new('ShaderNodeOutputMaterial')
        bs = nt.nodes.new('ShaderNodeBsdfPrincipled')
        nt.links.new(bs.outputs[0], out.inputs['Surface'])
        uvn = nt.nodes.new('ShaderNodeUVMap')
        uvn.uv_map = 'm'
        return m, nt, bs, uvn.outputs[0], out

    def node(nt, kind, **inputs):
        n = nt.nodes.new(kind)
        for k, v in inputs.items():
            if k.startswith('_'):
                setattr(n, k[1:], v)
            else:
                n.inputs[k].default_value = v
        return n

    def link(nt, a, b):
        nt.links.new(a, b)

    def mix_rgb(nt, fac, a, b):
        mx = nt.nodes.new('ShaderNodeMix')
        mx.data_type = 'RGBA'
        s = {x.identifier: x for x in mx.inputs}
        o = {x.identifier: x for x in mx.outputs}
        link(nt, fac, s['Factor_Float']) if not isinstance(fac, float) else setattr(s['Factor_Float'], 'default_value', fac)
        for key, val in (('A_Color', a), ('B_Color', b)):
            if isinstance(val, tuple):
                s[key].default_value = val
            else:
                link(nt, val, s[key])
        return o['Result_Color']

    def mapping(nt, uv, scale):
        mp = node(nt, 'ShaderNodeMapping')
        mp.inputs['Scale'].default_value = scale
        link(nt, uv, mp.inputs['Vector'])
        return mp.outputs[0]

    def bump(nt, bs, height, strength, dist=0.02):
        b = node(nt, 'ShaderNodeBump', Strength=strength, Distance=dist)
        link(nt, height, b.inputs['Height'])
        link(nt, b.outputs[0], bs.inputs['Normal'])

    def occlusion_dirt(nt, colour, strength=0.45):
        ao = node(nt, 'ShaderNodeAmbientOcclusion', Distance=0.6)
        ao.samples = 8
        mr = node(nt, 'ShaderNodeMapRange', **{'To Min': 1 - strength, 'To Max': 1.0})
        link(nt, ao.outputs['AO'], mr.inputs['Value'])
        mul = nt.nodes.new('ShaderNodeMix')
        mul.data_type = 'RGBA'
        mul.blend_type = 'MULTIPLY'
        sk = {x.identifier: x for x in mul.inputs}
        sk['Factor_Float'].default_value = 1.0
        link(nt, colour, sk['A_Color'])
        cm = node(nt, 'ShaderNodeCombineColor')
        for ch in ('Red', 'Green', 'Blue'):
            link(nt, mr.outputs[0], cm.inputs[ch])
        link(nt, cm.outputs[0], sk['B_Color'])
        return {x.identifier: x for x in mul.outputs}['Result_Color']

    def plaster(name, hexcol):
        m, nt, bs, uv, _ = new(name)
        base = srgb(hexcol)
        dirt = tuple(c * 0.72 for c in base[:3]) + (1,)
        # vertical rain streaks: noise stretched along the height
        streak = node(nt, 'ShaderNodeTexNoise', Scale=1.0, Detail=6.0, Roughness=0.6)
        link(nt, mapping(nt, uv, (3.0, 0.25, 1.0)), streak.inputs['Vector'])
        blot = node(nt, 'ShaderNodeTexNoise', Scale=0.35, Detail=4.0)
        link(nt, uv, blot.inputs['Vector'])
        ramp = node(nt, 'ShaderNodeMath', _operation='MULTIPLY')
        link(nt, streak.outputs['Fac'], ramp.inputs[0])
        link(nt, blot.outputs['Fac'], ramp.inputs[1])
        sm = node(nt, 'ShaderNodeMapRange', **{'From Min': 0.18, 'From Max': 0.42})
        link(nt, ramp.outputs[0], sm.inputs['Value'])
        col = mix_rgb(nt, sm.outputs[0], base, dirt)
        # patches where the plaster has fallen and the stone shows
        loss = node(nt, 'ShaderNodeTexNoise', Scale=0.45, Detail=9.0, Roughness=0.7)
        link(nt, uv, loss.inputs['Vector'])
        lm = node(nt, 'ShaderNodeMapRange', **{'From Min': 0.6, 'From Max': 0.64})
        link(nt, loss.outputs['Fac'], lm.inputs['Value'])
        stone = node(nt, 'ShaderNodeTexBrick', Scale=1.0, **{'Brick Width': 0.5, 'Row Height': 0.28, 'Mortar Size': 0.02})
        stone.inputs['Color1'].default_value = srgb('#b3a283')
        stone.inputs['Color2'].default_value = srgb('#9c8c70')
        stone.inputs['Mortar'].default_value = srgb('#7d7160')
        link(nt, uv, stone.inputs['Vector'])
        col = mix_rgb(nt, lm.outputs[0], col, stone.outputs['Color'])
        link(nt, occlusion_dirt(nt, col), bs.inputs['Base Color'])
        bs.inputs['Roughness'].default_value = 0.92
        fine = node(nt, 'ShaderNodeTexNoise', Scale=40.0, Detail=8.0)
        link(nt, uv, fine.inputs['Vector'])
        h = node(nt, 'ShaderNodeMath', _operation='ADD')
        link(nt, fine.outputs['Fac'], h.inputs[0])
        neg = node(nt, 'ShaderNodeMath', _operation='MULTIPLY')
        link(nt, lm.outputs[0], neg.inputs[0])
        neg.inputs[1].default_value = -0.6
        link(nt, neg.outputs[0], h.inputs[1])
        bump(nt, bs, h.outputs[0], 0.3, 0.01)
        return m

    def travertine(name, block=(0.9, 0.42), hexcol='#cdbb98', mortar=0.006, rough=False):
        m, nt, bs, uv, _ = new(name)
        base = srgb(hexcol)
        br = node(nt, 'ShaderNodeTexBrick', Scale=1.0, **{'Mortar Size': mortar, 'Brick Width': block[0],
                                                          'Row Height': block[1], 'Bias': 0.0, 'Mortar Smooth': 0.3})
        br.offset = 0.5
        br.inputs['Color1'].default_value = base
        br.inputs['Color2'].default_value = tuple(c * 0.74 for c in base[:3]) + (1,)
        br.inputs['Mortar'].default_value = tuple(c * 0.6 for c in base[:3]) + (1,)
        link(nt, uv, br.inputs['Vector'])
        # travertine's horizontal pores and veins
        wv = node(nt, 'ShaderNodeTexWave', Scale=6.0, Distortion=6.0, Detail=4.0, **{'Detail Scale': 2.0})
        wv.bands_direction = 'Y'
        link(nt, uv, wv.inputs['Vector'])
        pores = node(nt, 'ShaderNodeTexNoise', Scale=60.0, Detail=2.0)
        link(nt, mapping(nt, uv, (0.5, 3.0, 1.0)), pores.inputs['Vector'])
        dark = tuple(c * 0.7 for c in base[:3]) + (1,)
        c1 = mix_rgb(nt, wv.outputs['Fac'], br.outputs['Color'], dark)
        mw = node(nt, 'ShaderNodeMix')  # keep the vein contrast low
        c2 = mix_rgb(nt, 0.55, br.outputs['Color'], c1)
        relief = None
        if rough:  # irregular coursing: a second bond with other block sizes, chosen by noise
            br2 = node(nt, 'ShaderNodeTexBrick', Scale=1.0, **{'Mortar Size': mortar * 2.5, 'Brick Width': block[0] * 0.62,
                                                               'Row Height': block[1] * 0.7, 'Mortar Smooth': 0.5})
            br2.offset = 0.35
            br2.inputs['Color1'].default_value = tuple(min(1, c * 1.08) for c in base[:3]) + (1,)
            br2.inputs['Color2'].default_value = tuple(c * 0.6 for c in base[:3]) + (1,)
            br2.inputs['Bias'].default_value = -0.2
            br2.inputs['Mortar'].default_value = tuple(c * 0.5 for c in base[:3]) + (1,)
            link(nt, uv, br2.inputs['Vector'])
            sel = node(nt, 'ShaderNodeTexNoise', Scale=0.25, Detail=2.0)
            link(nt, uv, sel.inputs['Vector'])
            st_ = node(nt, 'ShaderNodeMapRange', _interpolation_type='STEPPED', **{'From Min': 0.35, 'From Max': 0.65, 'Steps': 2})
            link(nt, sel.outputs['Fac'], st_.inputs['Value'])
            c2 = mix_rgb(nt, st_.outputs[0], c2, br2.outputs['Color'])
            grime = node(nt, 'ShaderNodeTexNoise', Scale=0.6, Detail=10.0, Roughness=0.75)
            link(nt, mapping(nt, uv, (1.0, 0.3, 1.0)), grime.inputs['Vector'])
            gm = node(nt, 'ShaderNodeMapRange', **{'From Min': 0.4, 'From Max': 0.7, 'To Max': 0.75})
            link(nt, grime.outputs['Fac'], gm.inputs['Value'])
            c2 = mix_rgb(nt, gm.outputs[0], c2, srgb('#6e6455'))
            relief = br2.outputs['Fac']
        link(nt, occlusion_dirt(nt, c2), bs.inputs['Base Color'])
        nt.nodes.remove(mw)
        bs.inputs['Roughness'].default_value = 0.8
        h = node(nt, 'ShaderNodeMath', _operation='ADD')
        link(nt, br.outputs['Fac'], h.inputs[0])
        sc = node(nt, 'ShaderNodeMath', _operation='MULTIPLY')
        link(nt, pores.outputs['Fac'], sc.inputs[0])
        sc.inputs[1].default_value = 0.3
        link(nt, sc.outputs[0], h.inputs[1])
        if relief is not None:
            h2 = node(nt, 'ShaderNodeMath', _operation='ADD')
            link(nt, h.outputs[0], h2.inputs[0])
            link(nt, relief, h2.inputs[1])
            face = node(nt, 'ShaderNodeTexNoise', Scale=3.0, Detail=6.0)
            link(nt, uv, face.inputs['Vector'])
            h3 = node(nt, 'ShaderNodeMath', _operation='ADD')
            link(nt, h2.outputs[0], h3.inputs[0])
            link(nt, face.outputs['Fac'], h3.inputs[1])
            bump(nt, bs, h3.outputs[0], 0.9, 0.025)
        else:
            bump(nt, bs, h.outputs[0], 0.5, 0.01)
        return m

    def simple(name, hexcol, rough=0.6, metal=0.0, noise=0.0, scale=5.0):
        m, nt, bs, uv, _ = new(name)
        base = srgb(hexcol)
        if noise:
            nz = node(nt, 'ShaderNodeTexNoise', Scale=scale, Detail=8.0)
            link(nt, uv, nz.inputs['Vector'])
            link(nt, mix_rgb(nt, nz.outputs['Fac'], tuple(c * (1 - noise) for c in base[:3]) + (1,),
                             tuple(min(1, c * (1 + noise)) for c in base[:3]) + (1,)), bs.inputs['Base Color'])
            bump(nt, bs, nz.outputs['Fac'], 0.3, 0.01)
        else:
            bs.inputs['Base Color'].default_value = base
        bs.inputs['Roughness'].default_value = rough
        bs.inputs['Metallic'].default_value = metal
        return m

    def roof(name):
        m, nt, bs, uv, _ = new(name)
        # rows of coppi: bands along one axis, tile breaks along the other
        wv = node(nt, 'ShaderNodeTexWave', Scale=1.0, Distortion=0.3)
        wv.wave_profile = 'SIN'
        link(nt, mapping(nt, uv, (4.0, 0.0, 0.0)), wv.inputs['Vector'])
        br = node(nt, 'ShaderNodeTexBrick', Scale=1.0, **{'Brick Width': 0.25, 'Row Height': 0.45, 'Mortar Size': 0.01})
        link(nt, uv, br.inputs['Vector'])
        br.inputs['Color1'].default_value = srgb('#a65a35')
        br.inputs['Color2'].default_value = srgb('#8c4a2d')
        br.inputs['Mortar'].default_value = srgb('#5e3a28')
        nz = node(nt, 'ShaderNodeTexNoise', Scale=0.8, Detail=5.0)
        link(nt, uv, nz.inputs['Vector'])
        link(nt, mix_rgb(nt, nz.outputs['Fac'], br.outputs['Color'], srgb('#6f5a4a')), bs.inputs['Base Color'])
        bs.inputs['Roughness'].default_value = 0.85
        h = node(nt, 'ShaderNodeMath', _operation='ADD')
        link(nt, wv.outputs['Fac'], h.inputs[0])
        link(nt, br.outputs['Fac'], h.inputs[1])
        bump(nt, bs, h.outputs[0], 0.8, 0.04)
        return m

    def asphalt(name):
        m, nt, bs, uv, _ = new(name)
        nz = node(nt, 'ShaderNodeTexNoise', Scale=2.0, Detail=10.0, Roughness=0.7)
        link(nt, uv, nz.inputs['Vector'])
        patch = node(nt, 'ShaderNodeTexNoise', Scale=0.08, Detail=3.0)
        link(nt, uv, patch.inputs['Vector'])
        c = mix_rgb(nt, nz.outputs['Fac'], srgb('#3b3b3a'), srgb('#5a5856'))
        link(nt, mix_rgb(nt, patch.outputs['Fac'], c, srgb('#2d2d2c')), bs.inputs['Base Color'])
        bs.inputs['Roughness'].default_value = 0.88
        grit = node(nt, 'ShaderNodeTexNoise', Scale=120.0, Detail=2.0)
        link(nt, uv, grit.inputs['Vector'])
        bump(nt, bs, grit.outputs['Fac'], 0.35, 0.005)
        return m

    def rubble(name, hexcol='#c9b893', size=(0.34, 0.17)):
        """Coursed travertine rubble: Voronoi cells stretched along the wall give stones of
        uneven size, each with its own tone, set in recessed mortar, with pitted faces."""
        m, nt, bs, uv, _ = new(name)
        base = srgb(hexcol)
        q = mapping(nt, uv, (1 / size[0], 1 / size[1], 1.0))
        cell = node(nt, 'ShaderNodeTexVoronoi', Scale=1.0, Randomness=0.75)
        cell.feature = 'F1'
        cell.distance = 'CHEBYCHEV'  # squarish, roughly coursed blocks
        link(nt, q, cell.inputs['Vector'])
        edge = node(nt, 'ShaderNodeTexVoronoi', Scale=1.0, Randomness=0.75)
        edge.feature = 'DISTANCE_TO_EDGE'
        edge.distance = 'CHEBYCHEV'
        link(nt, q, edge.inputs['Vector'])
        sep = node(nt, 'ShaderNodeSeparateColor')
        link(nt, cell.outputs['Color'], sep.inputs[0])
        tone = node(nt, 'ShaderNodeMapRange', **{'To Min': 0.0, 'To Max': 1.0})
        link(nt, sep.outputs['Red'], tone.inputs['Value'])
        stone = mix_rgb(nt, tone.outputs[0], tuple(c * 0.62 for c in base[:3]) + (1,),
                        tuple(min(1, c * 1.12) for c in base[:3]) + (1,))
        warm = mix_rgb(nt, sep.outputs['Green'], stone, srgb('#b49870'))
        stone = mix_rgb(nt, 0.3, stone, warm)
        pits = node(nt, 'ShaderNodeTexNoise', Scale=55.0, Detail=3.0, Roughness=0.8)
        link(nt, uv, pits.inputs['Vector'])
        pm = node(nt, 'ShaderNodeMapRange', **{'From Min': 0.55, 'From Max': 0.7, 'To Max': 0.6})
        link(nt, pits.outputs['Fac'], pm.inputs['Value'])
        stone = mix_rgb(nt, pm.outputs[0], stone, srgb('#6f6350'))
        mortar = node(nt, 'ShaderNodeMapRange', **{'From Min': 0.04, 'From Max': 0.09})
        link(nt, edge.outputs['Distance'], mortar.inputs['Value'])
        col = mix_rgb(nt, mortar.outputs[0], srgb('#8a7f6c'), stone)
        grime = node(nt, 'ShaderNodeTexNoise', Scale=0.5, Detail=8.0, Roughness=0.7)
        link(nt, mapping(nt, uv, (1.0, 0.25, 1.0)), grime.inputs['Vector'])
        gm = node(nt, 'ShaderNodeMapRange', **{'From Min': 0.45, 'From Max': 0.75, 'To Max': 0.6})
        link(nt, grime.outputs['Fac'], gm.inputs['Value'])
        col = mix_rgb(nt, gm.outputs[0], col, srgb('#5f574a'))
        link(nt, occlusion_dirt(nt, col, 0.5), bs.inputs['Base Color'])
        bs.inputs['Roughness'].default_value = 0.9
        face = node(nt, 'ShaderNodeTexNoise', Scale=6.0, Detail=8.0)
        link(nt, uv, face.inputs['Vector'])
        h = node(nt, 'ShaderNodeMath', _operation='MULTIPLY_ADD')
        link(nt, face.outputs['Fac'], h.inputs[0])
        h.inputs[1].default_value = 0.35
        link(nt, mortar.outputs[0], h.inputs[2])
        h2 = node(nt, 'ShaderNodeMath', _operation='SUBTRACT')
        link(nt, h.outputs[0], h2.inputs[0])
        link(nt, pm.outputs[0], h2.inputs[1])
        bump(nt, bs, h2.outputs[0], 1.0, 0.03)
        return m

    def serranda(name):
        m, nt, bs, uv, _ = new(name)
        wv = node(nt, 'ShaderNodeTexWave', Scale=1.0, Distortion=0.0)
        wv.bands_direction = 'Y'
        link(nt, mapping(nt, uv, (1.0, 9.0, 1.0)), wv.inputs['Vector'])
        nz = node(nt, 'ShaderNodeTexNoise', Scale=1.5, Detail=6.0)
        link(nt, uv, nz.inputs['Vector'])
        link(nt, mix_rgb(nt, nz.outputs['Fac'], srgb('#8f8e8a'), srgb('#6a6864')), bs.inputs['Base Color'])
        bs.inputs['Roughness'].default_value = 0.5
        bs.inputs['Metallic'].default_value = 0.6
        bump(nt, bs, wv.outputs['Fac'], 0.6, 0.01)
        return m

    def setts_colour(nt, uv, scale=0.12, bands=True):
        """Grey stone setts with travertine bands on an 8 m grid, as in Ascoli's piazzas."""
        br = node(nt, 'ShaderNodeTexBrick', Scale=1.0, **{'Brick Width': scale * 1.3, 'Row Height': scale,
                                                          'Mortar Size': 0.012, 'Mortar Smooth': 0.4, 'Bias': 0.0})
        br.inputs['Color1'].default_value = srgb('#6e6a64')
        br.inputs['Color2'].default_value = srgb('#57534e')
        br.inputs['Mortar'].default_value = srgb('#3e3b37')
        link(nt, uv, br.inputs['Vector'])
        sep = node(nt, 'ShaderNodeSeparateXYZ')
        link(nt, uv, sep.inputs[0])
        want_bands = bands
        bands = []
        for ax in ('X', 'Y'):
            md = node(nt, 'ShaderNodeMath', _operation='FLOORED_MODULO')
            link(nt, sep.outputs[ax], md.inputs[0])
            md.inputs[1].default_value = 8.0
            lt = node(nt, 'ShaderNodeMath', _operation='LESS_THAN')
            link(nt, md.outputs[0], lt.inputs[0])
            lt.inputs[1].default_value = 0.35
            bands.append(lt.outputs[0])
        mx = node(nt, 'ShaderNodeMath', _operation='MAXIMUM')
        link(nt, bands[0], mx.inputs[0])
        link(nt, bands[1], mx.inputs[1])
        if not want_bands:
            for l_ in list(nt.links):
                if l_.to_node == mx:
                    nt.links.remove(l_)
            mx.inputs[0].default_value = 0.0
            mx.inputs[1].default_value = 0.0
        nz = node(nt, 'ShaderNodeTexNoise', Scale=0.5, Detail=4.0)
        link(nt, uv, nz.inputs['Vector'])
        c = mix_rgb(nt, mx.outputs[0], br.outputs['Color'], srgb('#cfc5b0'))
        return mix_rgb(nt, nz.outputs['Fac'], c, srgb('#4f4b45')), br.outputs['Fac']

    def setts(name, bands=True):
        m, nt, bs, uv, _ = new(name)
        col, h = setts_colour(nt, uv, bands=bands)
        link(nt, col, bs.inputs['Base Color'])
        bs.inputs['Roughness'].default_value = 0.75
        bump(nt, bs, h, 0.6, 0.02)
        return m

    def race_lane(name, paving=False, bands=True, paint=True):
        """Asphalt or setts with markings; UV u = distance along the lap, v = offset / half width."""
        m, nt, bs, uv, _ = new(name)
        sep = node(nt, 'ShaderNodeSeparateXYZ')
        link(nt, uv, sep.inputs[0])
        nz = node(nt, 'ShaderNodeTexNoise', Scale=2.0, Detail=10.0, Roughness=0.7)
        link(nt, uv, nz.inputs['Vector'])
        if paving:  # piazzas keep their setts; the lane's own UV is along/across, so use object space
            co = node(nt, 'ShaderNodeTexCoord')
            col, h = setts_colour(nt, co.outputs['Object'], bands=bands)
            if not bands:  # travertine gutters along both edges of a paved street
                sep2 = node(nt, 'ShaderNodeSeparateXYZ')
                link(nt, uv, sep2.inputs[0])
                ab = node(nt, 'ShaderNodeMath', _operation='ABSOLUTE')
                link(nt, sep2.outputs['Y'], ab.inputs[0])
                gt = node(nt, 'ShaderNodeMath', _operation='GREATER_THAN')
                link(nt, ab.outputs[0], gt.inputs[0])
                gt.inputs[1].default_value = 0.9
                col = mix_rgb(nt, gt.outputs[0], col, srgb('#c9bea8'))
            bump(nt, bs, h, 0.6, 0.02)
            link(nt, col, bs.inputs['Base Color'])
            bs.inputs['Roughness'].default_value = 0.75
            return m
        else:
            asph = mix_rgb(nt, nz.outputs['Fac'], srgb('#363635'), srgb('#555352'))
            if not paint:  # worn town asphalt: patches, no markings
                co = node(nt, 'ShaderNodeTexCoord')
                pt = node(nt, 'ShaderNodeTexNoise', Scale=0.12, Detail=4.0)
                link(nt, co.outputs['Object'], pt.inputs['Vector'])
                pm = node(nt, 'ShaderNodeMapRange', **{'From Min': 0.5, 'From Max': 0.53})
                link(nt, pt.outputs['Fac'], pm.inputs['Value'])
                asph = mix_rgb(nt, pm.outputs[0], asph, srgb('#5e5c58'))
                link(nt, asph, bs.inputs['Base Color'])
                bs.inputs['Roughness'].default_value = 0.85
                return m
        absv = node(nt, 'ShaderNodeMath', _operation='ABSOLUTE')
        link(nt, sep.outputs['Y'], absv.inputs[0])
        edge = node(nt, 'ShaderNodeMapRange', _interpolation_type='STEPPED', **{'From Min': 0.9, 'From Max': 0.93, 'To Min': 0, 'To Max': 1})
        link(nt, absv.outputs[0], edge.inputs['Value'])
        edge2 = node(nt, 'ShaderNodeMath', _operation='COMPARE')  # 1 inside the 0.90..0.94 stripe
        link(nt, absv.outputs[0], edge2.inputs[0])
        edge2.inputs[1].default_value = 0.915
        edge2.inputs[2].default_value = 0.018
        centre = node(nt, 'ShaderNodeMath', _operation='COMPARE')
        link(nt, sep.outputs['Y'], centre.inputs[0])
        centre.inputs[1].default_value = 0.0
        centre.inputs[2].default_value = 0.012
        dash = node(nt, 'ShaderNodeMath', _operation='PINGPONG')
        link(nt, sep.outputs['X'], dash.inputs[0])
        dash.inputs[1].default_value = 4.5
        dsh = node(nt, 'ShaderNodeMath', _operation='GREATER_THAN')
        link(nt, dash.outputs[0], dsh.inputs[0])
        dsh.inputs[1].default_value = 2.0
        cd = node(nt, 'ShaderNodeMath', _operation='MULTIPLY')
        link(nt, centre.outputs[0], cd.inputs[0])
        link(nt, dsh.outputs[0], cd.inputs[1])
        paint = node(nt, 'ShaderNodeMath', _operation='MAXIMUM')
        link(nt, edge2.outputs[0], paint.inputs[0])
        link(nt, cd.outputs[0], paint.inputs[1])
        link(nt, mix_rgb(nt, paint.outputs[0], asph, srgb('#e8e6df')), bs.inputs['Base Color'])
        bs.inputs['Roughness'].default_value = 0.85
        nt.nodes.remove(edge)
        return m

    def leaves(name):
        m, nt, bs, uv, out = new(name)
        oi = node(nt, 'ShaderNodeObjectInfo')
        nz = node(nt, 'ShaderNodeTexNoise', Scale=6.0, Detail=6.0)
        co = node(nt, 'ShaderNodeTexCoord')
        link(nt, co.outputs['Object'], nz.inputs['Vector'])
        c = mix_rgb(nt, nz.outputs['Fac'], srgb('#2c4a1c'), srgb('#5f7f34'))
        c = mix_rgb(nt, oi.outputs['Random'], c, srgb('#476b2a'))
        link(nt, c, bs.inputs['Base Color'])
        bs.inputs['Roughness'].default_value = 0.7
        bs.inputs['Subsurface Weight'].default_value = 0.15
        vor = node(nt, 'ShaderNodeTexVoronoi', Scale=9.0)
        link(nt, co.outputs['Object'], vor.inputs['Vector'])
        bump(nt, bs, vor.outputs['Distance'], 1.0, 0.08)
        # break the crown outline into clumps of leaves
        holes = node(nt, 'ShaderNodeTexNoise', Scale=3.5, Detail=8.0, Roughness=0.65)
        link(nt, co.outputs['Object'], holes.inputs['Vector'])
        cut = node(nt, 'ShaderNodeMath', _operation='GREATER_THAN')
        link(nt, holes.outputs['Fac'], cut.inputs[0])
        cut.inputs[1].default_value = 0.42
        tr = nt.nodes.new('ShaderNodeBsdfTransparent')
        mx = nt.nodes.new('ShaderNodeMixShader')
        link(nt, cut.outputs[0], mx.inputs[0])
        link(nt, tr.outputs[0], mx.inputs[1])
        link(nt, bs.outputs[0], mx.inputs[2])
        link(nt, mx.outputs[0], out.inputs['Surface'])
        return m

    M['plaster'] = [plaster(f'plaster{i}', c) for i, c in enumerate(PLASTER)]
    M['shutter'] = [simple(f'shutter{i}', c, 0.55, noise=0.15, scale=30) for i, c in enumerate(SHUTTER)]
    M['stone'] = travertine('travertine')
    M['trim'] = travertine('trim', block=(1.2, 0.6), hexcol='#d2c6ad', mortar=0.0)
    M['glass'] = simple('glass', '#1c2226', 0.06, 0.0)
    M['shop'] = simple('shopfront', '#26292b', 0.12, 0.0)
    M['frame'] = simple('frame', '#3a3633', 0.5, 0.3)
    M['roof'] = roof('roof')
    M['asphalt'] = asphalt('asphalt')
    M['lane'] = race_lane('race lane')
    M['kerb'] = travertine('kerb', block=(0.8, 0.5), hexcol='#cfc6b4', mortar=0.01)
    M['piazza'] = setts('piazza setts')
    M['lane_paved'] = race_lane('race lane on piazza setts', paving=True)
    M['lane_setts'] = race_lane('race lane on street setts', paving=True, bands=False)
    M['lane_plain'] = race_lane('race lane, town asphalt', paint=False)
    M['street_setts'] = setts('street setts', bands=False)
    M['rough'] = rubble('travertine rubble')
    M['serranda'] = serranda('roller shutter')
    M['cobble'] = travertine('sampietrini', block=(0.14, 0.12), hexcol='#8f877b', mortar=0.03)
    M['leaves'] = leaves('leaves')
    M['water'] = simple('water', '#3d4f55', 0.04)
    M['rubble'] = travertine('rubble masonry', block=(0.55, 0.32), hexcol='#a89a82', mortar=0.03)
    M['grass'] = simple('grass and earth', '#5f6b3c', 0.95, noise=0.45, scale=1.5)
    M['pipe'] = simple('rain pipe', '#6d6a63', 0.5, 0.4)
    M['wood'] = simple('wood', '#5b3b24', 0.6, noise=0.25, scale=18)
    M['bark'] = simple('bark', '#4a3b2e', 0.9, noise=0.35, scale=12)
    M['iron'] = simple('iron', '#2a2c2c', 0.45, 0.7)
    M['grille'] = simple('grille', '#2a2c2c', 0.45, 0.7)  # railings and window grilles drawn as one quad in the game
    M['lamp'] = simple('lamp glass', '#f4efe4', 0.2)
    M['brick'] = travertine('brick', block=(0.26, 0.075), hexcol='#a65f45', mortar=0.012)
    M['flat'] = simple('flat roof', '#77736c', 0.9, noise=0.3, scale=3)
    M['make_plaster'], M['make_simple'] = plaster, simple
    return M


# ----------------------------------------------------------------------------- geometry
def facade(mesh, mats, A, B, gb, top, rng, style, near_course, upper_only=False, historic=False, obs=None, lite=False):
    """One wall with floors, bays and recessed openings. mats: dict of slot indices.
    obs: the survey record of this wall (storeys, bays, ground floor, shutters...), which
    replaces the random choices of `style`. lite (walls the game shows from across a square):
    the openings are drawn on the wall instead of cut into it."""
    A3, B3 = np.array([A[0], A[1], 0.0]), np.array([B[0], B[1], 0.0])
    L = float(np.linalg.norm(B3 - A3))
    U = (B3 - A3) / L
    N = np.array([U[1], -U[0], 0.0])  # outward for counter-clockwise footprints
    Z = np.array([0.0, 0.0, 1.0])
    P = lambda lu, ln, z: A3 + U * lu + N * ln + Z * z

    def rect(lu0, lu1, z0, z1, ln, m):  # facing outwards
        mesh.quad([P(lu0, ln, z0), P(lu1, ln, z0), P(lu1, ln, z1), P(lu0, ln, z1)], m)

    def box(lu0, lu1, ln0, ln1, z0, z1, m):
        rect(lu0, lu1, z0, z1, ln1, m)
        if GAME and ln1 - ln0 <= 0.2:  # a moulding this shallow is its face
            return
        mesh.quad([P(lu0, ln0, z1), P(lu1, ln0, z1), P(lu1, ln1, z1), P(lu0, ln1, z1)], m)
        mesh.quad([P(lu0, ln1, z0), P(lu1, ln1, z0), P(lu1, ln0, z0), P(lu0, ln0, z0)], m)
        mesh.quad([P(lu0, ln0, z0), P(lu0, ln1, z0), P(lu0, ln1, z1), P(lu0, ln0, z1)], m)
        mesh.quad([P(lu1, ln1, z0), P(lu1, ln0, z0), P(lu1, ln0, z1), P(lu1, ln1, z1)], m)

    wall = mats['wall']
    H = top - gb
    if GAME and not upper_only:  # the game's terrain lies below its road: carry the wall down to it
        rect(0, L, gb - FOOT, gb, 0, mats['base'] if style.get('stone_base') else wall)
    if L < 2.6 or H < 3.5 or style['kind'] == 'blank':
        rect(0, L, gb, top, 0, wall)
        return
    gf = 0.0 if upper_only else (4.2 if near_course else 3.6)
    fh = style['floor']
    nfl = max(0, int((H - gf - 0.9) / fh))
    if upper_only:
        near_course = False
    bay = style['bay']
    nb = max(1, int((L - 0.8) / bay))
    feats = set((obs or {}).get('features') or ())
    modern = bool(obs) and obs.get('era') in MODERN
    plain = modern or (bool(obs) and obs.get('roof') == 'flat')
    winw, ground_kind, balc = style['win'], {}, set()
    if obs:
        gf = 0.0 if upper_only else storey(obs)[0]
        if obs.get('floors'):
            nfl = max(0, int(obs['floors']) - 1)
            if nfl and (H - gf - 0.9) / nfl >= 2.5:
                fh = (H - gf - 0.9) / nfl
            else:
                fh = storey(obs)[1]
                nfl = max(0, int((H - gf - 0.9) / fh))
        if obs.get('bays') is not None:
            nb = min(int(obs['bays']), int((L - 0.4) / 1.6))
        bay = (L - 0.8) / max(nb, 1)
        winw = min(winw, bay - 0.6)
        g = obs.get('ground') or 'blank'
        nshop = int(round((obs.get('shop_fraction') or 0) * nb)) if g in ('shops', 'mixed', 'garages') else 0
        for k in range(nshop):  # spread along the wall
            ground_kind[int((k + 0.5) * nb / nshop)] = 'garage' if g == 'garages' else 'shop'
        if obs.get('portal') and nb:
            ground_kind[nb // 2] = 'adoor'
        for b in range(nb):
            if b not in ground_kind:
                ground_kind[b] = None if g == 'blank' else 'door' if g in ('doors', 'mixed') and b % 3 == (1 if nb > 2 else 0) else 'low'
        cells = [(b, f) for f in range(nfl) for b in range(nb)]
        balc = set(rng.sample(cells, min(int(obs.get('balconies') or 0), len(cells))))
    margin = (L - nb * bay) / 2
    openings = []  # (lu0, lu1, z0, z1, kind)
    balcony_at = set()
    for b in range(nb):
        c = margin + (b + 0.5) * bay
        if upper_only:
            pass
        elif obs:
            k = ground_kind.get(b)
            if k in ('shop', 'garage'):
                w = min(bay - 0.5, 3.2 if k == 'shop' else 2.8)
                openings.append((c - w / 2, c + w / 2, gb + 0.05, gb + min(3.0, gf - 0.6), k))
            elif k == 'adoor':
                w = min(bay - 0.4, 2.2)
                openings.append((c - w / 2, c + w / 2, gb + 0.05, gb + min(3.9, gf - 0.3), 'adoor'))
            elif k == 'door':
                w = min(bay - 0.5, 1.5 if not modern else 1.2)
                openings.append((c - w / 2, c + w / 2, gb + 0.05, gb + min(2.9, gf - 0.6), 'door'))
            elif k == 'low':
                w = min(1.0, bay - 0.6)
                openings.append((c - w / 2, c + w / 2, gb + 1.2, gb + min(2.8, gf - 0.5), 'low'))
        elif near_course and style['shops'] and rng.random() < style['shopiness']:
            w = min(bay - 0.8, 2.6)
            openings.append((c - w / 2, c + w / 2, gb + 0.05, gb + 3.0, 'shop'))
        elif near_course and historic and rng.random() < 0.45:  # stone portal with a round head
            openings.append((c - 0.85, c + 0.85, gb + 0.05, gb + 3.7, 'adoor'))
        elif near_course and rng.random() < (0.75 if historic else 0.5):
            openings.append((c - 0.75, c + 0.75, gb + 0.05, gb + 2.9, 'door'))
        elif rng.random() < 0.8:
            w = 1.0
            openings.append((c - w / 2, c + w / 2, gb + 1.2, gb + 2.8, 'low'))
        for f in range(nfl):
            if style['church']:
                continue
            z0 = gb + gf + f * fh + 0.85
            wh = min(style['winh'], fh - 1.3)
            if (b, f) in balc:  # a door onto the balcony
                z0, wh = z0 - 0.75, wh + 0.75
                balcony_at.add((round(c - winw / 2, 3), round(z0, 3)))
            arched = obs is not None and obs.get('window_shape') == 'arched'
            openings.append((c - winw / 2, c + winw / 2, z0, z0 + wh, 'awin' if arched else 'win'))
    if style['church']:
        for b in range(0, nb, 2):
            c = margin + (b + 0.5) * bay
            openings.append((c - 0.6, c + 0.6, gb + H * 0.45, gb + H * 0.45 + min(4.5, H * 0.35), 'win'))
    ground_wall = mats['base'] if style['stone_base'] else wall
    if lite:
        if gf > 0.5:
            rect(0, L, gb, gb + gf, 0, ground_wall)
        rect(0, L, gb + gf, top, 0, wall)
        for (x0, x1, z0, z1, kind) in openings:
            shutters = (obs or {}).get('shutters') or 'louvred'
            m_ = (mats['door'] if kind in ('door', 'adoor') else mats['serranda'] if kind == 'garage' else mats['shop'] if kind == 'shop'
                  else mats['shutter'] if shutters != 'none' and rng.random() < style['closed'] else mats['glass'])
            rect(x0, x1, z0, z1, 0.03, m_)
            if (round(x0, 3), round(z0, 3)) in balcony_at:
                box(x0 - 0.55, x1 + 0.55, 0, 0.85, z0 - 0.2, z0, mats['trim'])
                rect(x0 - 0.55, x1 + 0.55, z0, z0 + 1.0, 0.78, mats['grille'])
        if not plain:
            rect(0, L, top - 0.45, top, 0.3, mats['trim'])
            mesh.quad([P(0, 0.3, top - 0.45), P(L, 0.3, top - 0.45), P(L, 0, top - 0.45), P(0, 0, top - 0.45)], mats['trim'])
        return
    # wall surface: grid cells around the openings
    xs = sorted({0.0, L, *[o[0] for o in openings], *[o[1] for o in openings]})
    zs = sorted({gb, top, *[o[2] for o in openings], *[o[3] for o in openings]})
    for j in range(len(zs) - 1):
        z0, z1 = zs[j], zs[j + 1]
        if z1 - z0 < 1e-4:
            continue
        cz = (z0 + z1) / 2
        run = None  # neighbouring cells of a row join into one quad
        for i in range(len(xs) - 1):
            x0, x1 = xs[i], xs[i + 1]
            cx = (x0 + x1) / 2
            if x1 - x0 < 1e-4:
                continue
            if any(o[0] <= cx <= o[1] and o[2] <= cz <= o[3] for o in openings):
                if run:
                    rect(run[0], run[1], z0, z1, 0, ground_wall if cz < gb + gf else wall)
                run = None
            else:
                run = (run[0] if run else x0, x1)
        if run:
            rect(run[0], run[1], z0, z1, 0, ground_wall if cz < gb + gf else wall)
    for (x0, x1, z0, z1, kind) in openings:
        if kind == 'adoor':
            import landmarks as LM_
            LM_.arched_opening(LM_.Frame(mesh, A, B), x0, x1, z0, z1, depth=0.45,
                               wall_m=ground_wall, side_m=mats['trim'], back_m=mats['door'])
            continue
        if kind == 'awin':
            import landmarks as LM_
            LM_.arched_opening(LM_.Frame(mesh, A, B), x0, x1, z0, z1, depth=0.24,
                               wall_m=wall, side_m=mats['trim'], back_m=mats['glass'])
            box(x0 - 0.2, x1 + 0.2, 0, 0.14, z0 - 0.09, z0, mats['trim'])
            continue
        d = 0.35 if kind == 'shop' else 0.24
        side = mats['trim'] if kind != 'shop' else mats['frame']
        # reveals and back
        if not GAME:  # nobody in a car looks down on a sill
            mesh.quad([P(x0, -d, z0), P(x1, -d, z0), P(x1, 0, z0), P(x0, 0, z0)], side)
        mesh.quad([P(x0, 0, z1), P(x1, 0, z1), P(x1, -d, z1), P(x0, -d, z1)], side)
        mesh.quad([P(x0, -d, z0), P(x0, 0, z0), P(x0, 0, z1), P(x0, -d, z1)], side)
        mesh.quad([P(x1, 0, z0), P(x1, -d, z0), P(x1, -d, z1), P(x1, 0, z1)], side)
        if kind == 'door':
            rect(x0, x1, z0, z1, -d, mats['door'])
            box(x0 - 0.22, x0, 0, 0.06, z0, z1, mats['trim'])
            box(x1, x1 + 0.22, 0, 0.06, z0, z1, mats['trim'])
            box(x0 - 0.3, x1 + 0.3, 0, 0.1, z1, z1 + 0.3, mats['trim'])
            continue
        if kind in ('shop', 'garage'):
            shut = kind == 'garage' or rng.random() < style['shut']
            rect(x0, x1, z0, z1, -d, mats['serranda'] if shut else mats['shop'])
            if not shut:  # door frame and transom inside the shop window
                box((x0 + x1) / 2 - 0.04, (x0 + x1) / 2 + 0.04, -d, -d + 0.06, z0, z1, mats['frame'])
                box(x0, x1, -d, -d + 0.06, z1 - 0.7, z1 - 0.62, mats['frame'])
            if kind == 'shop':
                box(x0 - 0.05, x1 + 0.05, 0, 0.06, z1, z1 + 0.5, mats['frame'])  # fascia for the sign
                if 'awnings' in feats:
                    box(x0 - 0.1, x1 + 0.1, 0, 1.2, z1 + 0.02, z1 + 0.08, mats['lamp'])
            continue
        shutters = (obs or {}).get('shutters') or 'louvred'
        closed = shutters != 'none' and rng.random() < style['closed']
        rect(x0, x1, z0, z1, -d, mats['shutter'] if closed else mats['glass'])
        if kind == 'low':  # iron grille on ground floor windows
            nbar = max(3, int((x1 - x0) / 0.13))
            if GAME:  # one see-through quad carries the bars
                rect(x0, x1, z0, z1, 0.03, mats['grille'])
                nbar = 0
            for b in range(1, nbar):
                xb = x0 + b * (x1 - x0) / nbar
                box(xb - 0.012, xb + 0.012, 0.02, 0.045, z0, z1, mats['iron'])
            for zb in (z0 + 0.25, z1 - 0.25) if nbar else ():
                box(x0, x1, 0.02, 0.05, zb - 0.015, zb + 0.015, mats['iron'])
            box(x0 - 0.14, x0, 0, 0.04, z0, z1, mats['trim'])
            box(x1, x1 + 0.14, 0, 0.04, z0, z1, mats['trim'])
            box(x0 - 0.2, x1 + 0.2, 0, 0.12, z0 - 0.08, z0, mats['trim'])
        if kind == 'win':
            if not closed and not (GAME and z0 > gb + 9):  # mullion and transom
                mid = (x0 + x1) / 2
                box(mid - 0.03, mid + 0.03, -d, -d + 0.05, z0, z1, mats['frame'])
                if not GAME:
                    box(x0, x1, -d, -d + 0.05, z1 - 0.55, z1 - 0.49, mats['frame'])
            t = 0.14  # travertine surround, sill and cornice over the window
            framed = obs is None or bool(obs.get('surrounds'))
            if framed:
                box(x0 - t, x0, 0, 0.04, z0, z1, mats['trim'])
                box(x1, x1 + t, 0, 0.04, z0, z1, mats['trim'])
                box(x0 - t, x1 + t, 0, 0.06, z1, z1 + t, mats['trim'])
            if shutters == 'roller':  # the box of the tapparella under the lintel
                box(x0, x1, -d, -d + 0.1, z1 - 0.22, z1, mats['shutter'])
            box(x0 - 0.2, x1 + 0.2, 0, 0.14 if framed else 0.08, z0 - 0.09, z0, mats['trim'])
            if style['pediment'] and framed and not plain:
                box(x0 - 0.25, x1 + 0.25, 0, 0.18, z1 + 0.25, z1 + 0.37, mats['trim'])
            if not closed and shutters in ('louvred', 'mixed') and rng.random() < style['open']:
                w = (x1 - x0) / 2
                box(x0 - t - w, x0 - t, 0.04, 0.08, z0, z1, mats['shutter'])
                box(x1 + t, x1 + t + w, 0.04, 0.08, z0, z1, mats['shutter'])
            first = abs(z0 - (gb + gf + 0.85)) < 0.05 and not upper_only
            onto = (round(x0, 3), round(z0, 3)) in balcony_at
            if onto and (obs.get('balcony_type') == 'concrete' or modern):  # slab with a solid parapet
                bz = z0
                box(x0 - 0.7, x1 + 0.7, 0, 1.1, bz - 0.16, bz, mats['trim'])
                box(x0 - 0.7, x1 + 0.7, 1.02, 1.1, bz, bz + 0.95, wall)
                for xb in (x0 - 0.7, x1 + 0.62):
                    box(xb, xb + 0.08, 0, 1.1, bz, bz + 0.95, wall)
            elif onto or (obs is None and first and rng.random() < style['balcony']):  # iron balcony
                bz = z0 - 0.1 if not onto else z0
                box(x0 - 0.55, x1 + 0.55, 0, 0.85, bz - 0.2, bz, mats['trim'])
                if GAME:  # the railing as three see-through quads under a handrail
                    rect(x0 - 0.55, x1 + 0.55, bz + 0.96, bz + 1.02, 0.79, mats['iron'])
                    rect(x0 - 0.55, x1 + 0.55, bz, bz + 1.0, 0.78, mats['grille'])
                    for xb in (x0 - 0.53, x1 + 0.53):
                        mesh.quad([P(xb, 0, bz), P(xb, 0.78, bz), P(xb, 0.78, bz + 1.0), P(xb, 0, bz + 1.0)], mats['grille'])
                    continue
                for k in range(int((x1 - x0 + 1.1) / 0.14) + 1):
                    xb = x0 - 0.5 + k * 0.14
                    box(xb - 0.012, xb + 0.012, 0.76, 0.79, bz, bz + 1.0, mats['iron'])
                for xb in (x0 - 0.52, x1 + 0.52):
                    box(xb - 0.012, xb + 0.012, 0.0, 0.79, bz + 0.97, bz + 1.0, mats['iron'])
                box(x0 - 0.55, x1 + 0.55, 0.75, 0.8, bz + 0.97, bz + 1.03, mats['iron'])
    if (near_course if obs is None else 'drainpipes' in feats) and L > 6:  # rainwater pipes down the wall ends
        for lu in (0.25, L - 0.25):
            box(lu - 0.055, lu + 0.055, 0.06, 0.17, gb + 0.2, top - 0.3, mats['pipe'])
    if (historic and near_course if obs is None else 'wall_lanterns' in feats) and not upper_only:  # wall lanterns
        for lu in np.arange(rng.uniform(3, 9), L - 2, 22.0):
            box(lu - 0.03, lu + 0.03, 0, 0.75, gb + 5.25, gb + 5.31, mats['iron'])
            box(lu - 0.02, lu + 0.02, 0.6, 0.64, gb + 4.95, gb + 5.25, mats['iron'])
            box(lu - 0.17, lu + 0.17, 0.45, 0.79, gb + 4.45, gb + 4.95, mats['lamp'])
            box(lu - 0.2, lu + 0.2, 0.42, 0.82, gb + 4.95, gb + 5.02, mats['iron'])
    # string courses, plinth and stepped cornice
    if obs is None or 'string_courses' in feats:
        for f in range(nfl):
            z = gb + gf + f * fh
            box(0, L, 0, 0.07, z - 0.08, z + 0.08, mats['trim'])
    if 'pilasters' in feats and nb > 1:
        for b in range(nb + 1):
            lu = margin + b * bay
            box(lu - 0.2, lu + 0.2, 0, 0.09, gb + gf, top - 0.45, mats['trim'])
    if 'quoins' in feats:
        for k in range(int((H - 0.6) / 0.5)):
            w = 0.55 if k % 2 else 0.34
            box(0, w, 0, 0.05, gb + k * 0.5, gb + k * 0.5 + 0.42, mats['trim'])
            box(L - w, L, 0, 0.05, gb + k * 0.5, gb + k * 0.5 + 0.42, mats['trim'])
    if not upper_only and not plain:
        box(0, L, 0, 0.05, gb - 0.5, gb + 0.6, mats['trim'])
    if plain:  # a thin coping on the parapet
        box(0, L, 0, 0.1, top - 0.12, top, mats['trim'])
        return
    eaves = obs is not None and obs.get('roof') == 'tile_eaves'
    if GAME and (not eaves or obs is None):  # two steps, without the faces only a bird sees
        for ln, za, zb in ((0.3, top - 0.45, top - 0.18), (0.62, top - 0.18, top)):
            rect(0, L, za, zb, ln, mats['trim'])
            mesh.quad([P(0, ln, za), P(L, ln, za), P(L, 0, za), P(0, 0, za)], mats['trim'])
    elif not eaves or obs is None:
        box(0, L, 0, 0.18, top - 0.45, top - 0.25, mats['trim'])
        box(0, L, 0, 0.42, top - 0.25, top - 0.1, mats['trim'])
        box(0, L, 0, 0.62, top - 0.1, top, mats['trim'])
    if eaves or (near_course and not style.get('stone', False) and style.get('eave', False)):  # timber eaves
        box(-0.4, L + 0.4, 0, 0.95, top, top + 0.12, mats['door'])
        for lu in np.arange(0.3, L, 0.65) if not GAME else ():  # rafter ends
            box(lu - 0.05, lu + 0.05, 0.55, 0.9, top - 0.14, top, mats['door'])


def hip_roof(bm_add, poly, z, rise):
    """Footprint face at eave height, inset and raised: a hipped roof seen from the street."""
    import bmesh
    bm = bmesh.new()
    vs = [bm.verts.new((x, y, z)) for x, y in poly]
    f = bm.faces.new(vs)
    span = min(np.ptp([p[0] for p in poly]), np.ptp([p[1] for p in poly]))
    ins = max(0.5, min(span * 0.35, 4.0))
    r = bmesh.ops.inset_region(bm, faces=[f], thickness=ins, depth=min(rise, ins * 0.5), use_even_offset=True)
    bm_add(bm)
    bm.free()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--tag', default='', help='Street View dataset for the comparison cameras')
    ap.add_argument('--region', default='course', choices=['course', 'cams'],
                    help='measure --detail/--context from the course centreline or from the cameras')
    ap.add_argument('--views', type=int, default=0, help='how many comparison views to render, 0 = all')
    ap.add_argument('--render', default='f')
    ap.add_argument('--cams', default='', help='explicit views like 309-f,313-r; overrides --views/--render')
    ap.add_argument('--detail', type=float, default=70.0, help='full facade detail within this distance of a camera')
    ap.add_argument('--context', type=float, default=160.0, help='simple buildings up to this distance')
    ap.add_argument('--samples', type=int, default=48)
    ap.add_argument('--size', default='640x400')
    ap.add_argument('--sun', default='225,42', help='sun azimuth,elevation in degrees')
    ap.add_argument('--name', default='stretch')
    ap.add_argument('--seed', type=int, default=7)
    ap.add_argument('--survey', action='store_true',
                    help='build each surveyed wall as recorded in modeling/survey.json instead of at random')
    ap.add_argument('--warehouse', action='store_true',
                    help='stand the 3D Warehouse models of tools/blender/warehouse.py in place of the generated landmarks')
    ap.add_argument('--game', action='store_true',
                    help='build the city the game loads: light facades, no ground, lanes, gate or bridges of its own')
    ap.add_argument('--export', default='', help='with --game: write the city to this file (see export.py) instead of rendering')
    a = ap.parse_args()
    global GAME
    GAME = LM.GAME = a.game
    out = os.path.join(OUT, a.name)
    os.makedirs(os.path.join(out, 'render'), exist_ok=True)
    t0 = time.time()
    import bpy, bmesh
    from mathutils import Vector, noise
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    coll = sc.collection

    osm = json.load(open(os.path.join(ROOT, 'public', 'geo', 'osm.json')))
    nodes = json.load(open(os.path.join(OUT, 'nodes.json')))
    NX = np.array([[n['x'], -n['z']] for n in nodes])
    NY = np.array([n['y'] for n in nodes])
    NW = np.array([n['w'] for n in nodes])
    NS = np.array([n['s'] for n in nodes])

    def nearest(x, y, k=4):
        d = np.hypot(NX[:, 0] - x, NX[:, 1] - y)
        i = np.argpartition(d, k)[:k]
        return d, i

    tnames = sorted(json.load(open(os.path.join(ROOT, 'public', 'geo', 'track.json')))['names'])

    def name_at(s_):
        cur = tnames[-1][1]
        for dd, nm_ in tnames:
            if s_ >= dd:
                cur = nm_
        return cur

    NAME = [name_at(n['s']) for n in nodes]
    PIAZZA = np.array([nm_ in PAVED_PIAZZA for nm_ in NAME])
    HIST = np.array([nm_ in HISTORIC for nm_ in NAME])
    PAVE = np.array([1 if nm_ in PAVED_PIAZZA else 2 if nm_ in PAVED_STREET else 3 if (nm_ in HISTORIC or n['w'] < 5.0) else 0
                     for nm_, n in zip(NAME, nodes)])

    land = json.load(open(os.path.join(ROOT, 'public', 'geo', 'land.json')))
    LX, LZ = np.array(land['x']), np.array(land['z'])
    LH = np.array(land['h']).reshape(len(LZ), len(LX))

    def dem(x, y):
        """EU-DEM surface height, bilinear, at Blender (x, y) = game (X, -Z)."""
        z = -y
        a_ = int(np.clip(np.searchsorted(LX, x) - 1, 0, len(LX) - 2))
        b_ = int(np.clip(np.searchsorted(LZ, z) - 1, 0, len(LZ) - 2))
        u_ = min(max((x - LX[a_]) / (LX[a_ + 1] - LX[a_]), 0), 1)
        v_ = min(max((z - LZ[b_]) / (LZ[b_ + 1] - LZ[b_]), 0), 1)
        h0 = LH[b_, a_] * (1 - u_) + LH[b_, a_ + 1] * u_
        h1 = LH[b_ + 1, a_] * (1 - u_) + LH[b_ + 1, a_ + 1] * u_
        return float(h0 * (1 - v_) + h1 * v_)

    def ground(x, y):
        """Graded road height near the course, blending into the DEM beyond 20-60 m."""
        d, i = nearest(x, y)
        w = 1 / (d[i] + 0.5) ** 4  # the nearest node dominates, so hairpin branches do not mix
        road = float((NY[i] * w).sum() / w.sum())
        t = min(max((float(d[i].min()) - 20.0) / 40.0, 0.0), 1.0)
        return road if t == 0 else road * (1 - t) + dem(x, y) * t

    # what the game adds to its road (src/simulation/track.js): paved run-off inside four corners
    # (from, to, side, metres) and the pit lane; --game keeps walls and lamp posts off them
    RUNOFF = [(272, 307, -1, 2.4), (1166, 1184, -1, 2.0), (1835, 1869, 1, 3.2), (2332, 2350, -1, 1.4)]
    PIT = np.array([[x, -z] for x, z, _ in json.load(open(os.path.join(ROOT, 'public', 'geo', 'track.json')))['pit']])

    def runoff(s_, side):
        return next((e_ for a_, b_, d_, e_ in RUNOFF if GAME and d_ == side and a_ - 8 < s_ < b_ + 8), 0.0)

    def course_dist(x, y):
        d = np.hypot(NX[:, 0] - x, NX[:, 1] - y)
        i = int(np.argmin(d))
        return float(d[i]) - float(NW[i])

    # comparison cameras from the Street View dataset (odd panoramas: never used for anything else)
    data = json.load(open(os.path.join(SV, a.tag, 'samples.json')))
    pts = [p for p in data['points'] if p.get('views') and not p.get('dup_of')]
    pts.sort(key=lambda p: p['s'])
    gaps = np.diff([p['s'] for p in pts] + [pts[0]['s'] + data['total']])
    start = (int(np.argmax(gaps)) + 1) % len(pts)
    pts = pts[start:] + pts[:start]
    cams = []
    for k, p in enumerate(pts):
        for v in a.render.split(','):
            if v in p['views']:
                cams.append((p, v, p['views'][v]))
    # Google returned an indoor photosphere (a church interior) for sample 65 of the 50 m set
    cams = [c for c in cams if not (a.tag == '' and c[0]['i'] == 65)]
    if a.views:
        step = max(1, len(cams) // a.views)
        cams = cams[::step][:a.views]
    if a.cams:
        byid = {p['i']: p for p in pts}
        cams = []
        for c in a.cams.split(','):
            i, v = c.split('-')
            p = byid[int(i)]
            cams.append((p, v, p['views'][v]))
    allc = np.array([[p['pano_x'], -p['pano_z']] for p in pts])

    def cam_dist(x, y):
        ref = NX if a.region == 'course' else allc
        return float(np.min(np.hypot(ref[:, 0] - x, ref[:, 1] - y)))

    M = materials()
    slots = []

    def slot(m):
        if m not in slots:
            slots.append(m)
        return slots.index(m)

    rng = random.Random(a.seed)
    bmesh_roofs = bmesh.new()

    def add_roof(bm):
        bm.to_mesh(tmp)
        bmesh_roofs.from_mesh(tmp)

    tmp = bpy.data.meshes.new('tmp')
    near, far = Mesh(), Mesh()
    nb_full = nb_simple = 0
    monuments = {}  # 3D Warehouse model -> the OSM buildings it stands for
    if a.warehouse:
        import warehouse as WH
        monuments = {k: WH.targets(m)[0] for k, m in WH.MODELS.items() if 'hold' not in m and os.path.exists(WH.path(k))}
    modelled_bridges = {WH.MODELS[k]['bridge'] for k in monuments if 'bridge' in WH.MODELS[k]}
    replaced = {i for idx in monuments.values() for i in idx}
    # the wall survey: building index -> [(end, end, record)] in city coordinates
    surveyed = {}
    green = []  # walls the photos show behind trees, hedges or creepers: (end, end, camera, hidden altogether)
    if a.survey:
        widx = json.load(open(os.path.join(ROOT, 'modeling', 'walls', 'index.json')))
        for rec in json.load(open(os.path.join(ROOT, 'modeling', 'survey.json'))):
            if rec['id'] in widx and widx[rec['id']].get('status') == 'ok' and GREEN.search(rec.get('note') or ''):
                w_ = widx[rec['id']]
                green.append((*(np.array([x, -z]) for x, z in (*w_['endpoints_xz'], w_['eye_xz'])), rec.get('visible') == 'no'))
            if (rec.get('visible') in ('yes', 'partial') and rec['id'] in widx and (rec.get('confidence') or 0) >= 0.35
                    and not {'garden_wall', 'retaining_wall'} & set(rec.get('features') or ())):
                (ax, az), (bx, bz) = widx[rec['id']]['endpoints_xz']
                surveyed.setdefault(widx[rec['id']]['building'], []).append((np.array([ax, -az]), np.array([bx, -bz]), rec))
    tint = {}

    def tinted(kind, hexcol):
        """A wall or shutter material in an observed colour, shared between close colours."""
        q = '#' + ''.join(f'{min(255, round(int(hexcol[i:i + 2], 16) / 12) * 12):02x}' for i in (1, 3, 5))
        if (kind, q) not in tint:
            tint[kind, q] = (M['make_plaster'](f'plaster {q}', q) if kind == 'plaster' else
                             M['make_simple'](f'{kind} {q}', q, 0.75 if kind == 'render' else 0.55, noise=0.12, scale=20))
        return tint[kind, q]

    def wall_material(rec):
        mat, col = rec.get('material'), rec.get('color') or '#d9c9a8'
        return (M['stone'] if mat == 'travertine_ashlar' else M['rough'] if mat == 'rubble_stone' else M['brick'] if mat == 'brick'
                else tinted('render', col) if mat in ('concrete_modern', 'glass_modern') else tinted('plaster', col))

    def plinth(rec):
        """The stone of a dressed ground floor: rubble where the note says so or the house is medieval."""
        return M['rough'] if 'rubble' in (rec.get('note') or '').lower() or rec.get('era') == 'medieval' else M['stone']

    def wall_record(recs, A_, B_):
        """The survey record of the wall A-B: same line, nearest midpoint."""
        u_ = (B_ - A_) / max(np.linalg.norm(B_ - A_), 1e-6)
        best_, bd_ = None, 3.0
        for a_, b_, rec in recs:
            v_ = (b_ - a_) / max(np.linalg.norm(b_ - a_), 1e-6)
            d_ = float(np.linalg.norm((a_ + b_) / 2 - (A_ + B_) / 2))
            if abs(float(u_ @ v_)) > 0.9 and d_ < bd_:
                best_, bd_ = rec, d_
        return best_
    def in_sight(A_, B_, reach=70.0):
        """Whether the front of the wall A-B can be seen from the course."""
        mid_ = (A_ + B_) / 2
        u_ = (B_ - A_) / max(float(np.linalg.norm(B_ - A_)), 1e-6)
        d_ = NX - mid_
        ok = np.hypot(d_[:, 0], d_[:, 1]) < reach
        return bool(np.any(d_[ok] @ np.array([u_[1], -u_[0]]) > 1.0))

    exported = []  # the OSM buildings this scene stands for, which the game then leaves out
    for bi, (height, kind, poly, nm) in enumerate(osm['buildings']):
        if bi in replaced:
            continue
        P = np.array([[x, -z] for x, z in poly], dtype=float)
        if len(P) > 2 and np.allclose(P[0], P[-1]):
            P = P[:-1]
        if len(P) < 3:
            continue
        dmin = min(cam_dist(x, y) for x, y in P)
        if dmin > a.context:
            continue
        area = 0.5 * np.sum(P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1])
        if abs(area) < 6 or (GAME and nm == 'Torre campanaria'):  # the game has its own campanile of Sant'Agostino
            continue
        exported.append(bi)
        if area < 0:
            P = P[::-1]
        g = [ground(x, y) for x, y in P]
        gb = min(g) - 0.6
        top = float(np.mean(g)) + max(height, 4.0)
        r = random.Random(bi * 7919 + a.seed)
        church = kind in ('church', 'cathedral', 'chapel')
        dn = np.hypot(NX[:, 0] - P[:, 0].mean(), NX[:, 1] - P[:, 1].mean())
        kn = int(np.argmin(dn))
        historic = bool(HIST[kn]) and dn[kn] < 45
        stone = church or r.random() < (0.7 if historic else 0.35)
        hist_shops = r.uniform(0.05, 0.35)
        style = dict(kind=kind, church=church, floor=r.choice([3.2, 3.4, 3.6, 3.9]), bay=r.choice([3.0, 3.3, 3.6, 4.0]),
                     win=r.choice([1.1, 1.2, 1.3]), winh=r.choice([2.0, 2.2, 2.4]), closed=r.uniform(0.2, 0.5),
                     open=r.uniform(0.5, 0.9), pediment=r.random() < 0.4, shopiness=r.uniform(0.15, 0.8),
                     balcony=r.uniform(0.0, 0.45), shut=r.uniform(0.2, 0.6), eave=r.random() < 0.55, shops=not church and kind not in ('school',),
                     stone_base=stone or r.random() < 0.6)
        wallmat = (M['rough'] if historic and not church else M['stone']) if stone else r.choice(M['plaster'])
        style['stone'] = stone
        if historic:
            style['shopiness'] = hist_shops
        role, facing = LANDMARKS.get(nm, (None, None))
        recs = surveyed.get(bi, []) if not church and kind not in ('tower', 'gate') and nm not in LANDMARKS else []
        lead = max(recs, key=lambda q: (q[2].get('confidence') or 0) * min(float(np.linalg.norm(q[1] - q[0])), 20.0))[2] if recs else None
        if lead:  # the widest confident wall speaks for the walls nobody photographed
            if lead.get('floors'):
                gf_, fh_ = storey(lead)
                seen = float(np.mean(g)) + gf_ + (min(int(lead['floors']), 9) - 1) * fh_ + 0.9
                if abs(seen - top) < 12:
                    top = seen
            wallmat = wall_material(lead)
            stone = lead.get('material') in ('travertine_ashlar', 'rubble_stone')
            style.update(stone=stone, stone_base=stone or lead.get('material') == 'stone_ground_plaster_above'
                         or 'rustication' in (lead.get('features') or ()))
        if role is None and kind == 'church':
            role = 'romanesque'
        elif role is None and kind == 'tower':
            role = 'belfry' if 'campanaria' in (nm or '').lower() else 'tower'
        elif role is None and kind == 'gate':
            role = 'gate'
        if role:
            stone = True
            wallmat = M['stone']
            style.update(stone_base=True)
        if dmin <= a.detail:
            mats = dict(wall=slot(wallmat), base=slot(M['rough'] if historic and not church else M['stone']), trim=slot(M['trim']), glass=slot(M['glass']),
                        shop=slot(M['shop']), frame=slot(M['frame']), shutter=slot(r.choice(M['shutter'])),
                        door=slot(M['wood']), serranda=slot(M['serranda']), iron=slot(M['iron']), lamp=slot(M['lamp']), pipe=slot(M['pipe']),
                        grille=slot(M['grille']),
                        stone=slot(M['stone']), roof_slot=slot(M['roof']), water=slot(M['water']))
            if lead:
                if lead.get('shutter_color'):
                    mats['shutter'] = slot(tinted('shutter', lead['shutter_color']))
                mats['base'] = slot(plinth(lead) if style['stone_base'] else wallmat)
            if GAME and role in ('baptistery', 'tower', 'belfry'):
                for e in range(len(P)):
                    A, B = P[e], P[(e + 1) % len(P)]
                    near.quad([(A[0], A[1], gb - FOOT), (B[0], B[1], gb - FOOT), (B[0], B[1], gb), (A[0], A[1], gb)], mats['base'])
            if role == 'baptistery':
                LM.baptistery(near, P, gb, max(height, 12.0), mats)
                nb_full += 1
                continue
            if role in ('tower', 'belfry'):
                LM.tower(near, P, gb, max(height, 12.0), mats, belfry=role == 'belfry')
                nb_full += 1
                continue
            front = -1
            if role in ('cathedral', 'romanesque', 'gate'):  # the facade: long wall looking at the course
                def score(e):
                    A_, B_ = P[e], P[(e + 1) % len(P)]
                    L_ = float(np.linalg.norm(B_ - A_))
                    U_ = (B_ - A_) / L_
                    N_ = np.array([U_[1], -U_[0]])
                    mid_ = (A_ + B_) / 2
                    d_ = np.hypot(NX[:, 0] - mid_[0], NX[:, 1] - mid_[1])
                    k_ = int(np.argmin(d_))
                    to = (NX[k_] - mid_) / max(d_[k_], 1e-6)
                    if facing is not None:
                        to = np.array([math.sin(math.radians(facing)), math.cos(math.radians(facing))])
                        return L_ * max(0.0, float(N_ @ to))
                    return L_ * max(0.0, float(N_ @ to)) / (1 + d_[k_] / 30)
                front = max(range(len(P)), key=score)
            for e in range(len(P)):
                A, B = P[e], P[(e + 1) % len(P)]
                mid = (A + B) / 2
                nc = course_dist(*mid) < 9 and np.linalg.norm(B - A) > 4
                lite = GAME and min(course_dist(*A), course_dist(*B), course_dist(*mid)) > 22
                if GAME:
                    def footing(z_):  # under the pieces that do not go through facade()
                        near.quad([(A[0], A[1], gb - FOOT), (B[0], B[1], gb - FOOT), (B[0], B[1], z_), (A[0], A[1], z_)], mats['base'])
                    if e == front:
                        footing(ground(*mid) - 0.3)
                    elif not in_sight(A, B):  # nobody sees this wall from a car
                        facade(near, mats, A, B, gb, top, r, dict(style, kind='blank'), False)
                        continue
                if e == front and role in ('romanesque', 'gate'):
                    LM.romanesque_front(near, A, B, ground(*mid) - 0.3, top, mats)
                    continue
                if e == front:
                    LM.renaissance_facade(near, A, B, ground(*mid) - 0.3, top, mats)
                    if facing is not None:  # the Duomo's campanile on its north flank, placed from photos
                        Fr = LM.Frame(near, A, B)
                        rot = math.atan2(Fr.U[1], Fr.U[0])
                        LM.bell_tower(near, Fr.P(4.5, -16.0, 0)[:2], 7.5, rot, ground(*mid) - 0.3, 44.0, mats)
                    continue
                if role == 'arcade' and course_dist(*mid) < 25 and np.linalg.norm(B - A) > 8:
                    gl = ground(*mid) - 0.3
                    if GAME:
                        footing(gl)
                    LM.arcade_ground_floor(LM.Frame(near, A, B), gl, 7.6, mats, bay=6.2, depth=4.5)
                    facade(near, mats, A, B, gl + 7.6, top, r, style, False, upper_only=True)
                    continue
                obs = None
                if lead:
                    own = wall_record(recs, A, B)
                    # walls nobody photographed follow the lead wall, without its particulars
                    obs = own or dict(lead, bays=None, portal=False, balconies=0,
                                      shop_fraction=lead.get('shop_fraction') if nc else 0)
                    if own and own.get('ground') == 'arcade' and np.linalg.norm(B - A) > 8:
                        gl = ground(*mid) - 0.3
                        if GAME:
                            footing(gl)
                        LM.arcade_ground_floor(LM.Frame(near, A, B), gl, storey(own)[0], mats, bay=4.2, depth=3.5)
                        facade(near, dict(mats, wall=slot(wall_material(own))), A, B, gl + storey(own)[0], top, r, style, False,
                               upper_only=True, obs=own)
                        continue
                    if own:  # its own wall, plinth and shutters, whatever the lead wall is made of
                        mats_w = dict(mats, wall=slot(wall_material(own)))
                        dressed = own.get('material') == 'stone_ground_plaster_above' or 'rustication' in (own.get('features') or ())
                        mats_w['base'] = slot(plinth(own)) if dressed else mats_w['wall']
                        if own.get('shutter_color'):
                            mats_w['shutter'] = slot(tinted('shutter', own['shutter_color']))
                        style_w = dict(style, stone_base=dressed, stone=own.get('material') in ('travertine_ashlar', 'rubble_stone'))
                        facade(near, mats_w, A, B, ground(*mid) - 0.6 if nc else gb, top, r, style_w, nc, historic=historic, obs=own, lite=lite)
                        continue
                facade(near, mats, A, B, ground(*mid) - 0.6 if nc else gb, top, r, style, nc, historic=historic, obs=obs, lite=lite)
            nb_full += 1
            if lead and lead.get('roof') == 'flat':
                near.quad([(x, y, top - 0.15) for x, y in P], slot(M['flat']))
            else:
                hip_roof(add_roof, P, top, rise=1.8 if not church else 3.0)
            continue
        else:
            m = slot(wallmat)
            for e in range(len(P)):
                A, B = P[e], P[(e + 1) % len(P)]
                foot = FOOT if GAME else 0.0
                far.quad([(A[0], A[1], gb - foot), (B[0], B[1], gb - foot), (B[0], B[1], top), (A[0], A[1], top)], m)
            nb_simple += 1
        hip_roof(add_roof, P, top, rise=1.8 if not church else 3.0)
    # fountains: amenity=fountain outlines from the bundled OSM extract
    import gzip, xml.etree.ElementTree as ET
    oroot = ET.parse(gzip.open(os.path.join(ROOT, 'tools', 'geo', 'data', 'centre.osm.gz'))).getroot()
    onodes = {n_.get('id'): (float(n_.get('lat')), float(n_.get('lon'))) for n_ in oroot.iter('node')}
    fmats = dict(stone=slot(M['stone']), water=slot(M['water']))
    nfount = 0
    for w_ in oroot.iter('way'):
        tags = {t.get('k'): t.get('v') for t in w_.findall('tag')}
        if tags.get('amenity') != 'fountain':
            continue
        Q = np.array([((onodes[nd.get('ref')][1] - 13.581379) * 81680, -(42.853849 - onodes[nd.get('ref')][0]) * 111100)
                      for nd in w_.findall('nd') if nd.get('ref') in onodes])
        if len(Q) < 3:
            continue
        c_ = Q.mean(0)
        if cam_dist(*c_) > a.context:
            continue
        LM.fountain(near, c_, float(np.hypot(*(Q - c_).T).mean()), ground(*c_) + 0.02, fmats)
        nfount += 1
    print(f'{nfount} fountains')
    k_ = int(np.argmin(np.abs(NS - 1147.4)))  # Porta Tufilla, where src/render/landmarks.js puts it
    if cam_dist(*NX[k_]) < a.context and not GAME:  # the game keeps its own gate and bridges, fitted to its road
        j_ = min(k_ + 2, len(NX) - 1)
        LM.porta_tufilla(near, NX[k_], NX[j_] - NX[k_ - 2], float(NY[k_]) - 0.1, fmats | dict(trim=slot(M['trim']), roof_slot=slot(M['roof'])))
    nbr = 0
    for w_ in oroot.iter('way'):
        tags = {t.get('k'): t.get('v') for t in w_.findall('tag')}
        if tags.get('man_made') != 'bridge' or tags.get('name') in modelled_bridges or GAME:
            continue
        Q = np.array([((onodes[nd.get('ref')][1] - 13.581379) * 81680, -(42.853849 - onodes[nd.get('ref')][0]) * 111100)
                      for nd in w_.findall('nd') if nd.get('ref') in onodes])
        if len(Q) < 3 or cam_dist(*Q.mean(0)) > a.context:
            continue
        bmats = dict(stone=slot(M['stone']), trim=slot(M['trim']), road=slot(M['asphalt']))
        # its axis, stretched over the road that crosses it (the outline often stops at the abutment)
        c_ = Q.mean(0)
        ax_ = np.linalg.svd(Q - c_)[2][0]
        ts = list((Q - c_) @ ax_)
        for w2 in oroot.iter('way'):
            t2 = {t.get('k'): t.get('v') for t in w2.findall('tag')}
            if not (t2.get('bridge') and t2.get('highway') in ('primary', 'secondary', 'tertiary', 'residential', 'unclassified')):
                continue
            R_ = np.array([((onodes[nd.get('ref')][1] - 13.581379) * 81680, -(42.853849 - onodes[nd.get('ref')][0]) * 111100)
                           for nd in w2.findall('nd') if nd.get('ref') in onodes])
            off_ = np.abs((R_ - c_) @ np.array([ax_[1], -ax_[0]])) if len(R_) else np.array([99.0])
            if len(R_) > 1 and off_.max() < 8 and np.abs((R_.mean(0) - c_) @ ax_) < np.ptp(ts):
                ts += list((R_ - c_) @ ax_)
        t0_, t1_ = min(ts), max(ts)
        under = [t_ for t_ in np.arange(t0_, t1_, 1.0) if course_dist(*(c_ + ax_ * t_)) < 0.5]
        if under:  # the course passes under it: a viaduct on arches, one of them over the lane
            lane = (max(under) - min(under)) / 2 + 2.0  # half the lane's width along the axis, with a margin
            mid_ = (min(under) + max(under)) / 2
            t0_, t1_ = min(t0_, mid_ - lane - 6.0), max(t1_, mid_ + lane + 6.0)  # an abutment beyond the lane
            P0_, L_ = c_ + ax_ * t0_, t1_ - t0_
            road_ = max(float(NY[int(np.argmin(np.hypot(NX[:, 0] - (c_ + ax_ * t_)[0], NX[:, 1] - (c_ + ax_ * t_)[1])))]) for t_ in under)
            deck = max(max(dem(*(c_ + ax_ * t_)) for t_ in (t0_ - 15, t0_, t1_, t1_ + 15)), road_ + 9.0)
            span = max(14.0, min(20.0, L_ / max(1, round(L_ / 21.0)) - 3.0))
            first = (mid_ - t0_ - max(lane, 6.5), mid_ - t0_ + max(lane, 6.5))
            spans = [first]
            while spans[-1][1] + 3.0 + span <= L_ - 1.5:  # more arches on piers 3 m wide, to both ends
                spans.append((spans[-1][1] + 3.0, spans[-1][1] + 3.0 + span))
            while spans[0][0] - 3.0 - span >= 1.5:
                spans.insert(0, (spans[0][0] - 3.0 - span, spans[0][0] - 3.0))
            arches = [(u0, u1, ground(*(P0_ + ax_ * ((u0 + u1) / 2)))) for u0, u1 in spans]
            base_ = min(dem(*(P0_ + ax_ * u_)) for u_ in np.arange(0, L_, 5.0)) - 8.0
            half_w_ = min(max(3.5, float(np.ptp((Q - c_) @ np.array([ax_[1], -ax_[0]]))) / 2), 6.0)
            LM.viaduct(near, P0_, P0_ + ax_ * L_, half_w_, deck, arches, base_, bmats)
            print(f"viaduct {tags.get('name')}: {L_:.0f} m, deck {deck - road_:.1f} m over the course, {len(arches)} arches")
            nbr += 1
            continue
        deck = ground(*Q.mean(0))
        river = min(dem(*q) for q in Q) - 8.0
        if deck - river < 5:
            continue
        LM.arch_bridge(near, Q, deck, river, bmats)
        nbr += 1
    print(f'{nbr} bridges')
    near.build('buildings', slots, coll)
    for k_, idx in monuments.items():
        c_ = (np.mean([np.mean(osm['buildings'][i][2], 0) for i in idx], 0) * (1, -1) if idx else
              np.concatenate(WH.targets(WH.MODELS[k_])[1]).mean(0))  # a bridge stands for no building
        if cam_dist(*c_) < a.context and WH.place(k_, bpy, ground, course_dist):
            print('3D Warehouse:', k_)
    if far.f:
        far.build('context', slots, coll)
    bmesh_roofs.to_mesh(tmp)
    roofs = bpy.data.objects.new('roofs', tmp)
    tmp.materials.append(M['roof'])
    uv = tmp.uv_layers.new(name='m')
    for poly in tmp.polygons:  # tiles run down the slope
        n = Vector(poly.normal)
        down = Vector((n.x, n.y, 0)).normalized() if n.xy.length > 1e-3 else Vector((1, 0, 0))
        side = Vector((-down.y, down.x, 0))
        for li in poly.loop_indices:
            co = tmp.vertices[tmp.loops[li].vertex_index].co
            uv.data[li].uv = (co.dot(side), co.dot(down) / max(n.z, 0.3))
    coll.objects.link(roofs)
    print(f'{nb_full} detailed and {nb_simple} simple buildings in {time.time() - t0:.0f}s')

    # ground surfaces from the repository, draped on the graded road height
    region = lambda x, y: cam_dist(x, y) < a.context + 20
    gmesh = Mesh()
    gmat = {'via': slot(M['asphalt']), 'vicolo': slot(M['cobble']), 'piazza': slot(M['piazza']), 'bordo': slot(M['kerb'])}
    lift = {'via': 0.0, 'vicolo': 0.01, 'piazza': 0.02, 'bordo': 0.14}
    for kind, verts, tris in osm['surfaces']:
        V = [(x, -z) for x, z in verts]
        H = {}
        for t in range(0, len(tris), 3):
            tri = tris[t:t + 3]
            cx = sum(V[i][0] for i in tri) / 3
            cy = sum(V[i][1] for i in tri) / 3
            if not region(cx, cy):
                continue
            pts3 = []
            for i in tri:
                if i not in H:
                    H[i] = ground(*V[i]) + lift[kind]
                pts3.append((V[i][0], V[i][1], H[i]))
            m_ = gmat[kind]
            if kind == 'bordo':  # no raised pavements where the street is setts from wall to wall
                d_ = np.hypot(NX[:, 0] - cx, NX[:, 1] - cy)
                k_ = int(np.argmin(d_))
                if PAVE[k_] in (2, 3) and HIST[k_] and d_[k_] < NW[k_] + 8:
                    pts3 = [(x_, y_, z_ - lift['bordo'] + 0.02) for x_, y_, z_ in pts3]
                    gmesh.quad(pts3, slot(M['street_setts'] if PAVE[k_] == 2 else M['asphalt']))
                    continue
            if kind == 'via':  # the course corridor through a piazza is paved like the piazza
                d_ = np.hypot(NX[:, 0] - cx, NX[:, 1] - cy)
                k_ = int(np.argmin(d_))
                if PAVE[k_] == 1 and d_[k_] < NW[k_] + 12:
                    m_ = gmat['piazza']
                elif PAVE[k_] == 2 and d_[k_] < NW[k_] + 12:
                    m_ = slot(M['street_setts'])
            gmesh.quad(pts3, m_)
    # a base plane under everything
    ref = NX if a.region == 'course' else allc
    xs = ref[:, 0]
    ys = ref[:, 1]
    lo, hi = (xs.min() - a.context - 40, ys.min() - a.context - 40), (xs.max() + a.context + 40, ys.max() + a.context + 40)
    gstep = 8.0
    for x in np.arange(lo[0], hi[0], gstep):
        for y in np.arange(lo[1], hi[1], gstep):
            q = [(x, y), (x + gstep, y), (x + gstep, y + gstep), (x, y + gstep)]
            gmesh.quad([(px, py, ground(px, py) - 0.08) for px, py in q], slot(M['grass']))
    gob = gmesh.build('ground', slots, coll)
    # rivers: OSM water outlines at a level just under the lowest DEM along their banks
    for wi, poly_w in enumerate(osm['water']):
        Wp = [(x_, -z_) for x_, z_ in poly_w]
        if min(cam_dist(*q) for q in Wp) > a.context + 200:
            continue
        level = float(np.percentile([dem(*q) for q in Wp], 5)) - 4.0
        Wa = np.array(Wp)
        near_course = [float(NY[k]) for k in range(0, len(NX), 4)
                       if np.min(np.hypot(Wa[:, 0] - NX[k, 0], Wa[:, 1] - NX[k, 1])) < 80]
        if near_course:  # the 62.5 m DEM smooths the gorge: keep the water under the road
            level = min(level, min(near_course) - 3.0)
        bmw = bmesh.new()
        vs_ = [bmw.verts.new((q[0], q[1], level)) for q in Wp[:-1] if True]
        try:
            fw = bmw.faces.new(vs_)
        except ValueError:
            bmw.free()
            continue
        bmesh.ops.triangulate(bmw, faces=[fw], quad_method='BEAUTY', ngon_method='EAR_CLIP')
        mw = bpy.data.meshes.new(f'river{wi}')
        bmw.to_mesh(mw)
        bmw.free()
        mw.materials.append(M['water'])
        mw.uv_layers.new(name='m')
        coll.objects.link(bpy.data.objects.new(f'river{wi}', mw))
    # race lane: ribbon over the course with u = lap distance, v = offset / half width
    lane = bpy.data.meshes.new('lane')
    idx = [i for i in range(len(nodes)) if cam_dist(*NX[i]) < a.context + 30]
    vs, fs, uvs = [], [], []
    for i in idx:
        n = nodes[i]
        j = min(i + 1, len(nodes) - 1)
        dx, dy = NX[j] - NX[max(i - 1, 0)]
        l = math.hypot(dx, dy) or 1
        nx, ny = dy / l, -dx / l
        for side in (-1, 1):
            vs.append((NX[i, 0] + nx * n['w'] * side, NX[i, 1] + ny * n['w'] * side, n['y'] + 0.035))
    for k in range(len(idx)):
        k1 = (k + 1) % len(idx)
        if idx[k1] != (idx[k] + 1) % len(nodes):
            continue
        a0, a1 = 2 * k, 2 * k1
        fs.append((a0, a0 + 1, a1 + 1, a1))
    lane.from_pydata(vs, [], fs)
    luv = lane.uv_layers.new(name='m')
    for poly in lane.polygons:
        for li in poly.loop_indices:
            vi = lane.loops[li].vertex_index
            luv.data[li].uv = (NS[idx[vi // 2]], -1.0 if vi % 2 == 0 else 1.0)
    for m_ in (M['lane'], M['lane_paved'], M['lane_setts'], M['lane_plain']):
        lane.materials.append(m_)
    tris = []
    for kind, verts, tri in osm['surfaces']:
        if kind != 'piazza':
            continue
        V = np.array([(x, -z) for x, z in verts])
        T = np.array(tri).reshape(-1, 3)
        tris.append(V[T])
    tris = np.concatenate(tris) if tris else np.zeros((0, 3, 2))
    for poly in lane.polygons:
        c = np.array(poly.center[:2])
        a_, b_, c_ = tris[:, 0], tris[:, 1], tris[:, 2]
        v0, v1, v2 = c_ - a_, b_ - a_, c - a_
        d00 = (v0 * v0).sum(1); d01 = (v0 * v1).sum(1); d11 = (v1 * v1).sum(1)
        d20 = (v2 * v0).sum(1); d21 = (v2 * v1).sum(1)
        den = d00 * d11 - d01 * d01 + 1e-12
        u_ = (d11 * d20 - d01 * d21) / den
        v_ = (d00 * d21 - d01 * d20) / den
        k_ = idx[lane.loops[poly.loop_indices[0]].vertex_index // 2]
        poly.material_index = int(PAVE[k_])
    coll.objects.link(bpy.data.objects.new('race lane', lane))

    # road edges: what the roadside survey saw every 50 m (modeling/roadside.json), and
    # elsewhere retaining walls and parapets where the terrain beside the course rises or falls
    bpts = np.array([v for b_ in osm['buildings'] for v in b_[2]]) * np.array([1, -1])
    wallm = Mesh()
    wslot = [M['rubble'], M['stone'], M['brick'], M['grass'], M['iron'], M['trim'], M['rough']]
    WALL_MAT = dict(rubble_stone=6, travertine_ashlar=1, brick=2, concrete=5, rock=6, earth=3)
    roadside = []
    rpath = os.path.join(ROOT, 'modeling', 'roadside.json')
    if a.survey and os.path.exists(rpath):
        roadside = [r_ for r_ in json.load(open(rpath)) if r_.get('usable')]
    lap_len = float(NS[-1] + np.hypot(*(NX[0] - NX[-1])))
    edge_trees, tree_lift = [], {}

    def seen(s_, side):
        """The surveyed edge on that side at lap distance s_, when a position is within 30 m."""
        if not roadside:
            return None
        gap = lambda r_: min(abs(r_['lap_m'] - s_), lap_len - abs(r_['lap_m'] - s_))
        r_ = min(roadside, key=gap)
        return r_['left' if side == -1 else 'right'] if gap(r_) <= 30 else None

    def other_leg(i, x, y, ux, uy):
        """Road height of another stretch of the course within 24 m behind the edge (x, y), relative
        to node i: between the legs of a hairpin the course itself says how high the ground stands."""
        for d_ in np.arange(2.0, 24.1, 2.0):
            dd = np.hypot(NX[:, 0] - (x + ux * d_), NX[:, 1] - (y + uy * d_))
            k_ = int(np.argmin(dd))
            apart = abs(float(NS[k_] - NS[i]))
            if dd[k_] < NW[k_] + 1.0 and min(apart, lap_len - apart) > 40:
                return float(NY[k_] - NY[i])
        return None

    runs = {-1: [], 1: []}
    since = {-1: 0.0, 1: 0.0}
    for i in idx[::2]:
        n = nodes[i]
        j = (i + 1) % len(nodes)
        dx, dy = NX[j] - NX[i - 1]
        l = math.hypot(dx, dy) or 1
        nx, ny = dy / l, -dx / l  # to the right of the direction of travel
        for side in (-1, 1):
            obs = seen(float(NS[i]), side)
            off = n['w'] + 0.6 + (1.4 if obs and obs.get('pavement') else 0.0) + runoff(float(NS[i]), side)
            ex, ey = NX[i, 0] + nx * off * side, NX[i, 1] + ny * off * side
            clear = float(np.min(np.hypot(bpts[:, 0] - ex, bpts[:, 1] - ey)))
            if GAME and side == -1 and 860 < NS[i] < 1180:  # the game's own raised riverside street
                runs[side].append((ex, ey, float(NY[i]), None, 0.0, 0, nx * side, ny * side))
                continue
            mi = 0
            if obs is None:
                dh = dem(ex + nx * 6 * side, ey + ny * 6 * side) - float(NY[i])
                kind = 'wall' if dh > 1.5 and clear > 8 else 'parapet' if dh < -2.0 and clear > 8 else None
                h = min(dh, 7.0)
            else:
                edge, h = obs['edge'], obs.get('height_m')
                mi = WALL_MAT.get(obs.get('material'), 0)
                if edge == 'retaining_wall' and clear > 6:
                    kind, h = 'wall', min(max(h or 3.0, 1.0), 9.0)
                elif edge == 'bank' and clear > 6:
                    kind, h = 'bank', min(max(h or 4.0, 1.5), 10.0)
                elif edge == 'garden_wall' and clear > 3:
                    kind, h = 'wall', min(max(h or 1.8, 0.8), 3.5)
                elif edge == 'drop' and clear > 4 and obs.get('barrier') != 'none':
                    kind, h = ('parapet', 1.0) if obs.get('barrier') == 'stone_parapet' else ('rail', 1.05)
                    mi = 1 if kind == 'parapet' and obs.get('material') in (None, 'travertine_ashlar') else mi
                else:
                    kind = None
                rise = other_leg(i, ex, ey, nx * side, ny * side)
                if rise is not None and kind in ('wall', 'bank') and edge != 'garden_wall':
                    h = min(h, rise)  # no higher than the stretch of course it holds up
                    kind = kind if h >= 0.8 else None
                # trees and shrubs at or behind that edge: every 5 m where dense, every 14 m where sparse
                since[side] += l  # every second node: this step is as long as the chord across it
                every = {'dense': 5.0, 'sparse': 14.0}.get(obs.get('vegetation'))
                if every and edge != 'buildings' and clear > 6 and since[side] >= every and rise is None:
                    since[side] = 0.0
                    back = rng.uniform(2.0, 7.0) + (0.6 if kind in ('wall', 'bank') else 0.0)
                    q = (float(ex + nx * back * side), float(ey + ny * back * side))
                    edge_trees.append(q)
                    if kind in ('wall', 'bank'):  # they stand on the ground the wall or bank holds up
                        tree_lift[q] = h * (1.0 if kind == 'wall' else min(1.0, back / max(1.5, h * 0.9)))
            runs[side].append((ex, ey, float(NY[i]), kind, h, mi, nx * side, ny * side))
    def behind(x, y, ux, uy):
        """How far the held-up ground may reach back from (x, y) without covering another stretch of the course."""
        return next((d_ for d_ in (12.0, 8.0, 4.0) if course_dist(x + ux * d_, y + uy * d_) > 7.0), 0.0)

    foot = 3.0 if GAME else 0.3
    for side, run in runs.items():
        for (x0, y0, z0, k0, h0, m0, ax, ay), (x1, y1, z1, k1, h1, m1, bx, by) in zip(run, run[1:]):
            if k0 is None or k0 != k1 or math.hypot(x1 - x0, y1 - y0) > 8:
                continue
            if k0 == 'bank':  # an earth slope up to the higher ground, and that ground behind it
                w0, w1 = max(1.5, h0 * 0.9), max(1.5, h1 * 0.9)
                p0, p1 = (x0 + ax * w0, y0 + ay * w0, z0 + h0), (x1 + bx * w1, y1 + by * w1, z1 + h1)
                wallm.quad([(x0, y0, z0 - foot), (x1, y1, z1 - foot), p1, p0], 3)
                d0, d1 = behind(p0[0], p0[1], ax, ay), behind(p1[0], p1[1], bx, by)
                if d0 and d1:
                    wallm.quad([p0, p1, (p1[0] + bx * d1, p1[1] + by * d1, p1[2]), (p0[0] + ax * d0, p0[1] + ay * d0, p0[2])], 3)
                continue
            if k0 == 'rail':  # two iron rails on posts
                for za, zb in ((0.5, 0.56), (0.98, 1.05)):
                    wallm.quad([(x0, y0, z0 + za), (x1, y1, z1 + za), (x1, y1, z1 + zb), (x0, y0, z0 + zb)], 4)
                ux, uy = (x1 - x0), (y1 - y0)
                ul = math.hypot(ux, uy) or 1
                wallm.quad([(x0, y0, z0 - 0.1), (x0 + ux / ul * 0.07, y0 + uy / ul * 0.07, z0 - 0.1),
                            (x0 + ux / ul * 0.07, y0 + uy / ul * 0.07, z0 + 1.05), (x0, y0, z0 + 1.05)], 4)
                continue
            ta, tb = (z0 + h0, z1 + h1) if k0 == "wall" else (z0 + 1.0, z1 + 1.0)
            wallm.quad([(x0, y0, z0 - foot), (x1, y1, z1 - foot), (x1, y1, tb), (x0, y0, ta)], m0)
            wallm.quad([(x0, y0, ta), (x1, y1, tb), (x1 + bx * 0.45, y1 + by * 0.45, tb), (x0 + ax * 0.45, y0 + ay * 0.45, ta)], m0)
            d0, d1 = behind(x0, y0, ax, ay), behind(x1, y1, bx, by)
            if k0 == 'wall' and roadside and d0 and d1:  # the ground it holds up, behind the coping
                wallm.quad([(x0 + ax * 0.45, y0 + ay * 0.45, ta), (x1 + bx * 0.45, y1 + by * 0.45, tb),
                            (x1 + bx * d1, y1 + by * d1, tb), (x0 + ax * d0, y0 + ay * d0, ta)], 3)
    if wallm.f:
        wallm.build('retaining walls', wslot, coll)
    print(f'{len(wallm.f) // 2} wall segments')

    # lamp posts both sides of the course every 28 m
    lamp_mats = [M['iron'], M['lamp']]
    lm = Mesh()

    def cyl(mesh, c, r, z0, z1, m, seg=8):
        for s in range(seg):
            a0, a1 = 2 * math.pi * s / seg, 2 * math.pi * (s + 1) / seg
            p = lambda ang, z: (c[0] + r * math.cos(ang), c[1] + r * math.sin(ang), z)
            mesh.quad([p(a0, z0), p(a1, z0), p(a1, z1), p(a0, z1)], m)

    last = -1e9
    for i in idx:
        if NS[i] - last < 28 or HIST[i]:  # the old town has wall lanterns instead
            continue
        last = NS[i]
        j = min(i + 1, len(nodes) - 1)
        dx, dy = NX[j] - NX[max(i - 1, 0)]
        l = math.hypot(dx, dy) or 1
        nx, ny = dy / l, -dx / l
        for side in (-1, 1):
            off = nodes[i]['w'] + 1.4 + runoff(float(NS[i]), side)
            c = (NX[i, 0] + nx * off * side, NX[i, 1] + ny * off * side)
            if GAME and (course_dist(*c) < 1.0 or np.hypot(PIT[:, 0] - c[0], PIT[:, 1] - c[1]).min() < 6.5):
                continue  # it would stand on another stretch of the course or on the pit lane
            z = ground(*c)
            cyl(lm, c, 0.07, z, z + 6.2, 0)
            hx, hy = c[0] - nx * side * 1.1, c[1] - ny * side * 1.1
            cyl(lm, ((c[0] + hx) / 2, (c[1] + hy) / 2), 0.25, z + 6.1, z + 6.2, 0, 6)
            cyl(lm, (hx, hy), 0.22, z + 5.75, z + 6.1, 1, 8)
    if lm.f:
        lm.build('lamps', lamp_mats, coll)

    # trees: OSM points, plus a loose grid inside parks near the course
    def inside(pt, poly):
        x, y = pt
        c = False
        for k in range(len(poly)):
            (x1, y1), (x2, y2) = poly[k], poly[k - 1]
            if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1 + 1e-12) + x1:
                c = not c
        return c

    tree_pts = [(x, -z) for x, z in osm['trees']]
    for park in osm['parks']:
        Pp = [(x, -z) for x, z in park]
        arr = np.array(Pp)
        if min(cam_dist(x, y) for x, y in Pp) > a.context:
            continue
        area_p = abs(0.5 * np.sum(arr[:, 0] * np.roll(arr[:, 1], -1) - np.roll(arr[:, 0], -1) * arr[:, 1]))
        placed = []
        for _ in range(int(area_p / 35) * 3):  # random, at least 4 m apart: about one tree per 35 m2
            if len(placed) >= area_p / 35:
                break
            q = (rng.uniform(arr[:, 0].min(), arr[:, 0].max()), rng.uniform(arr[:, 1].min(), arr[:, 1].max()))
            if not inside(q, Pp) or course_dist(*q) < 3 or cam_dist(*q) > a.context:
                continue
            if any((q[0] - o[0]) ** 2 + (q[1] - o[1]) ** 2 < 16 for o in placed[-300:]):
                continue
            placed.append(q)
        tree_pts += placed
    n_osm = len(tree_pts)  # the game plants these itself; what follows comes from the surveys
    # surveyed walls hidden by greenery: a row of trees between the wall and where it was photographed from
    boxes = [(np.array([[x, -z] for x, z in b[2]]),) for b in osm['buildings']]
    for A_, B_, E_, hidden in green:
        L_ = float(np.linalg.norm(B_ - A_))
        if L_ < 1e-3 or cam_dist(*((A_ + B_) / 2)) > a.context:
            continue
        U_ = (B_ - A_) / L_
        N_ = np.array([U_[1], -U_[0]])
        if (E_ - (A_ + B_) / 2) @ N_ < 0:
            N_ = -N_
        n_ = max(1, int(L_ / 5.0)) if hidden else min(2, max(1, int(L_ / 9.0)))  # a row, or the odd tree in front
        for k_ in range(n_):
            q = A_ + U_ * (L_ * (k_ + 0.5) / n_ + rng.uniform(-1, 1)) + N_ * rng.uniform(2.5, 4.5)
            if course_dist(*q) < 5.5 or any((q[0] - o[0]) ** 2 + (q[1] - o[1]) ** 2 < 9 for o in tree_pts):
                continue
            if any(P_[:, 0].min() < q[0] < P_[:, 0].max() and P_[:, 1].min() < q[1] < P_[:, 1].max() and inside(q, P_.tolist())
                   for P_, in boxes):
                continue
            tree_pts.append((float(q[0]), float(q[1])))
    # along the road edges the roadside survey found planted
    tree_pts += [q for q in edge_trees if not any(P_[:, 0].min() < q[0] < P_[:, 0].max() and P_[:, 1].min() < q[1] < P_[:, 1].max()
                                                  and inside(q, P_.tolist()) for P_, in boxes)]
    surveyed_trees = set(tree_pts[n_osm:])
    tree_pts = [t for t in tree_pts if cam_dist(*t) < a.context and course_dist(*t) > 1.5]
    variants = []
    for vi in range(8):
        bm = bmesh.new()
        r = random.Random(100 + vi)
        trunk_h = r.uniform(2.5, 4.0)
        bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=0.28, radius2=0.16, depth=trunk_h,
                              matrix=__import__('mathutils').Matrix.Translation((0, 0, trunk_h / 2)))
        nt = len(bm.faces)
        crown = r.uniform(2.6, 5.2)
        for c in range(r.randint(14, 22)):
            ang, rad = r.uniform(0, 2 * math.pi), r.uniform(0, crown * 0.7)
            ctr = (math.cos(ang) * rad, math.sin(ang) * rad, trunk_h + crown * 0.55 + r.uniform(-1.4, 2.2))
            res = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r.uniform(0.9, 1.8),
                                             matrix=__import__('mathutils').Matrix.Translation(ctr))
            for v in res['verts']:
                d = noise.noise(v.co * 0.9 + Vector((vi * 10, 0, 0)))
                v.co += v.co.normalized() * 0 + (v.co - Vector(ctr)).normalized() * d * 0.6
        me = bpy.data.meshes.new(f'tree{vi}')
        bm.to_mesh(me)
        bm.free()
        me.materials.append(M['bark'])
        me.materials.append(M['leaves'])
        for k, poly in enumerate(me.polygons):
            poly.material_index = 0 if k < nt else 1
        me.uv_layers.new(name='m')
        variants.append(me)
    tcoll = bpy.data.collections.new('trees')
    coll.children.link(tcoll)
    for k, (x, y) in enumerate(tree_pts):
        ob = bpy.data.objects.new(f'tree.{k}', variants[k % len(variants)])
        ob.location = (x, y, ground(x, y) - 0.1 + tree_lift.get((x, y), 0.0))
        ob.rotation_euler = (0, 0, rng.uniform(0, 2 * math.pi))
        s_ = rng.uniform(0.7, 1.4)
        ob.scale = (s_, s_, s_ * rng.uniform(0.9, 1.15))
        tcoll.objects.link(ob)
    print(f'{len(tree_pts)} trees; scene built in {time.time() - t0:.0f}s')

    if a.export:
        import export as EX
        keep = [o for o in coll.all_objects if o.type == 'MESH' and o.name in ('buildings', 'context', 'roofs', 'retaining walls', 'lamps')]
        placed = [k for k in monuments if bpy.data.objects.get('wh_' + k)]
        for k in placed:
            keep += WH.for_game(k, bpy, slots.index(M['stone']) if M['stone'] in slots else 0, slots, FOOT, coll, Mesh)
        palette = {f'plaster{i}': c for i, c in enumerate(PLASTER)} | {f'shutter{i}': c for i, c in enumerate(SHUTTER)}
        info = EX.write(os.path.join(ROOT, a.export), keep, palette, buildings=sorted(set(exported) | replaced),
                        trees=[(x, -y, ground(x, y) - 0.1 + tree_lift.get((x, y), 0.0)) for x, y in tree_pts if (x, y) in surveyed_trees],
                        omit=[WH.MODELS[k]['game_omit'] for k in placed if 'game_omit' in WH.MODELS[k]],
                        credits=[WH.credit(k) for k in placed])
        print(f"{a.export}: {info['bytes'] / 1e6:.2f} MB, {info['triangles']} triangles ({info['parallelograms']} parallelograms), "
              f"{info['groups']} groups, {info['materials']} materials, {info['images']} photos ({info['image_bytes'] / 1e3:.0f} kB), "
              f"{len(exported)} buildings, {len(surveyed_trees)} trees")
        for name, c in info['objects'].items():
            print(f"  {name}: {sum(c.values())} triangles", dict(sorted(c.items(), key=lambda kv: -kv[1])))
        return

    # light: physical sky plus a sun lamp
    az, el = (float(v) for v in a.sun.split(','))
    world = bpy.data.worlds.new('sky')
    sc.world = world
    wn = world.node_tree
    bg = wn.nodes['Background']
    sky = wn.nodes.new('ShaderNodeTexSky')
    kinds = [i.identifier for i in sky.bl_rna.properties['sky_type'].enum_items]
    for k in ('MULTIPLE_SCATTERING', 'SINGLE_SCATTERING', 'NISHITA', 'HOSEK_WILKIE'):
        if k in kinds:
            sky.sky_type = k
            break
    for prop, val in (('sun_elevation', math.radians(el)), ('sun_rotation', math.radians(90 - az)),
                      ('sun_disc', False), ('altitude', 160.0), ('air_density', 1.0), ('aerosol_density', 1.2)):
        if hasattr(sky, prop):
            setattr(sky, prop, val)
    wn.links.new(sky.outputs[0], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 0.32
    sun = bpy.data.lights.new('sun', 'SUN')
    sun.energy = 3.2
    sun.angle = math.radians(0.6)
    sun.color = (1.0, 0.93, 0.84)
    sob = bpy.data.objects.new('sun', sun)
    d = Vector((math.sin(math.radians(az)) * math.cos(math.radians(el)),
                math.cos(math.radians(az)) * math.cos(math.radians(el)), math.sin(math.radians(el))))
    sob.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    coll.objects.link(sob)
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = a.samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 6
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.exposure = -0.3
    try:
        sc.view_settings.look = 'AgX - Medium High Contrast'
    except TypeError:
        pass
    W, Hh = (int(v) for v in a.size.split('x'))
    sc.render.resolution_x, sc.render.resolution_y = W, Hh
    cd = bpy.data.cameras.new('cam')
    cam = bpy.data.objects.new('cam', cd)
    coll.objects.link(cam)
    sc.camera = cam
    from PIL import Image
    for p, v, view in cams:
        cd.sensor_fit = 'HORIZONTAL'
        cd.angle = math.radians(view['fov'])
        cd.clip_start, cd.clip_end = 0.1, 3000
        x, y = p['pano_x'], -p['pano_z']
        k_ = int(np.argmin(np.abs(NS - p['s'])))  # road height at the photo's lap distance
        cam.location = (x, y, float(NY[k_]) + 2.5)
        cam.rotation_euler = (math.pi / 2, 0, -math.radians(view['heading']))
        name = f"{p['i']:03d}-{v}"
        sc.render.filepath = os.path.join(out, 'render', name + '.png')
        t1 = time.time()
        bpy.ops.render.render(write_still=True)
        ph = Image.open(os.path.join(SV, a.tag, view['img'])).convert('RGB').resize((W, Hh))
        rd = Image.open(sc.render.filepath).convert('RGB')
        pair = Image.new('RGB', (W * 2 + 8, Hh), (255, 255, 255))
        pair.paste(ph, (0, 0))
        pair.paste(rd, (W + 8, 0))
        pair.save(os.path.join(out, 'render', name + '-pair.jpg'), quality=88)
        print(f'rendered {name} in {time.time() - t1:.0f}s')
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, 'city.blend'))
    print(f'done in {time.time() - t0:.0f}s -> {out}')


if __name__ == '__main__':
    main()
