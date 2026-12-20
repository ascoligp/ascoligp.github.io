# Street View references and facade projection

Local modeling tools. Nothing they produce is part of the game build.

## Licence boundary

Google Maps Platform terms do not allow redistributing Street View images or shipping
content derived from them. Both tools therefore read and write only under the ignored
`modeling/` folder. Never copy their output into `public/` or `dist/`. Textures for the
published game need imagery we may redistribute, such as our own photos or video of the
circuit, or openly licensed street-level imagery with its attribution.

## Fetching references

`tools/streetview/fetch.py` samples the closed lap of `public/geo/track.json`, converts
local metres to WGS84 with the formulas in GEOGRAPHY.md and works out the direction of
travel from the neighbouring samples. For each sample it calls the free metadata endpoint
for an outdoor panorama within 30 m, then downloads Street View Static views of that
exact panorama. The key comes from `GOOGLE_MAPS_API_KEY` and is never printed.

| Option | Meaning |
| --- | --- |
| `--step 50` | Sample spacing in metres. Panoramas are roughly 10 m apart, so `--step 10` reaches nearly all of them. |
| `--views f,fr,r,br,b,bl,l,fl` | Turns from the direction of travel. Eight 90° views cover the whole panorama. |
| `--from-m 3080 --to-m 230` | Lap distance range, which may wrap past the line. |
| `--tag step10` | Dataset folder under `modeling/streetview`. |

Runs are resumable. A panorama already used by an earlier sample is recorded as a duplicate.

## Projecting onto facades

`tools/streetview/facades.py` runs with Blender as a Python module.

```sh
uv venv -p 3.13 .venv
uv pip install -p .venv bpy==5.3.1 numpy pillow
.venv/bin/python tools/streetview/facades.py --tag step10 --tex even --render-from odd --render f
```

1. Walls and flat roofs are extruded from the OSM footprints near the cameras. A ground
   surface follows the graded road height.
2. Each view becomes a pinhole camera 2.5 m above the road at its panorama position. A
   depth map ray-cast with Blender's BVH tree decides which surface each pixel sees.
3. Facade texels (20 per metre) take a weighted blend of the views that face them and see
   them unoccluded. Weights favour frontal, close views away from the image border.
4. The atlas, a JSON map of wall rectangles and a `.blend` are written to
   `modeling/facades/<run>`. Cycles renders the textured block from the views in
   `--render`. Rendering from panoramas left out of the texturing is a hold-out test.

On the 650 m test stretch from Piazza Arringo to Corso Vittorio Emanuele with 63
panoramas, the hold-out renders reproduce facades recognisably. The limits are those of
the box geometry: cornices, balconies and roofs stay flat; trees, poles, parked cars and
the road surface are missing or smeared onto walls. Fixing them needs real geometry
(photogrammetric meshes or Gaussian splats) rather than better projection.

## Procedural city in Blender

`tools/blender/city.py` builds the whole circuit from repository data only, so its
output may ship with the game. Photos only position the comparison cameras: by default
the 70 forward views every 50 m in `modeling/streetview`. Distances for detail
(70 m) and context (160 m) are measured from the course centreline; `--region cams`
measures them from the cameras instead, for a quick stretch.

```sh
node -e 'global.AP={};require("./src/simulation/track.js");const fs=require("fs");const t=AP.trackFrom(JSON.parse(fs.readFileSync("public/geo/track.json","utf8")));fs.mkdirSync("modeling/city",{recursive:true});fs.writeFileSync("modeling/city/nodes.json",JSON.stringify(t.nodes.map(p=>({x:p.x,z:p.z,y:p.y,w:p.w,s:p.s}))))'
.venv/bin/python tools/blender/city.py --samples 40 --name circuit
.venv/bin/python tools/blender/city.py --tag step10 --region cams --cams 309-f,320-f --name arringo
```

- Buildings within 70 m of a camera get floors, bays, recessed windows with travertine
  surrounds, sills, shutters, string courses, a stepped cornice and shop fronts where
  they face the course. Buildings up to 160 m away are plain walls. All get hipped
  terracotta roofs.
- Streets, lanes, kerbs and piazzas come from the triangulated surfaces in osm.json. The
  race lane carries the simulator's widths and its markings.
- Ground follows the graded road height near the course and blends into the EU-DEM
  surface from 20 to 60 m away. Heights near the course come almost entirely from the
  nearest lap node, so the two branches of a hairpin do not mix. Rivers come from the
  OSM water outlines just below the lowest bank height and at least 3 m below the course.
- Rubble retaining walls stand beside the course where the DEM rises more than 1.5 m
  within 6 m and no building is near; parapets where it drops more than 2 m.
- Comparison cameras sit 2.5 m above the road at the photo's lap distance.
- Ground floors facing the course mix shop fronts (15 to 80% of bays, per building)
  with wooden doors in travertine surrounds.
- Lamp posts stand every 28 m on both sides. Trees stand at OSM tree points and at
  random positions inside parks, at least 4 m apart and about one per 35 m2, in eight
  variants of clustered crowns.
- Materials are procedural shader nodes: travertine, plasters, coppi, asphalt,
  sampietrini, leaves. Light comes from a physical sky and a sun lamp. Cycles renders
  from the odd Street View panoramas beside their photos.

### Old town

The street classes in `city.py` come from looking at the 70 forward photos:

| Streets | Surface |
| --- | --- |
| Piazza Arringo | Grey setts with travertine bands on an 8 m grid |
| Corso Mazzini, Piazza Sant'Agostino | Setts from wall to wall with travertine gutters, no raised pavements |
| Other old-town streets (`HISTORIC`) | Worn, patched asphalt without markings |
| Roads with a half width of 5 m or more | Asphalt with a dashed centre line and edge lines |

Buildings within 45 m of an old-town street are 70% stone, built in coursed travertine
rubble down to the ground: Chebychev Voronoi cells about 0.34 x 0.17 m give squarish
stones of uneven size, each with its own tone, set in recessed mortar, with pitted faces
and streaks of grime. Doors there are often round-headed stone portals, and plastered
buildings often have timber eaves with exposed rafters. Old-town streets run asphalt or
setts up to the walls without raised pavements. Plaster shows patches of exposed stone.
Both darken in crevices through ambient occlusion. Ground floors favour wooden doors
(5 to 35% shops), and a share of shops have roller shutters down. Facades gain iron
grilles on ground-floor windows, balconies with railings on the piano nobile, rainwater
pipes, and wall lanterns every 22 m, which replace lamp posts in the old town. Sample 65
of the 50 m set is an indoor photosphere and is left out of the comparisons.

Landmarks come from `tools/blender/landmarks.py`, chosen by OSM name in `LANDMARKS`:

| Building | Generator |
| --- | --- |
| Cattedrale di Sant'Emidio | Two-order travertine front facing west: sagrato steps, paired columns on pedestals, pedimented portal, niches, entablature, upper order with a great window, balustrades and statue pedestals. A campanile with a belfry of paired arches and a pyramidal spire stands on the north flank. Its position is approximate, read from photos, because OSM does not map it. |
| Battistero di San Giovanni | Square base on the OSM footprint, octagonal drum with a blind arcade, low dome and lantern. |
| Palazzo dell'Arengo | Portico of round arches on piers with a walk, ceiling and doors behind, upper floors above. |
| Santa Maria del Carmine | The same church front, facing the course. |
| Other churches | Gabled Romanesque front facing the course: corner pilaster strips, splayed portal with stepped archivolts, oculus, hanging-arch frieze, gable. |
| Towers | Medieval tower on its footprint with slit windows, string courses and merlons. The bell tower of Santa Maria Intervineas gets a belfry of paired arches and a spire. |
| Porta Tufilla | Over the course at 1147.4 m, with the dimensions used by `src/render/landmarks.js`: 13.4 m block, 4.36 m arch, three-arch loggia, gable roof. |
| Bridges | OSM `man_made=bridge` outlines: deck at road height, parapets and one great arch down to the river. |

The two Piazza Arringo fountains come from their `amenity=fountain` outlines in
`tools/geo/data/centre.osm.gz`: steps, basin with water, shaft, bowl and finial. The
course through a piazza is paved like the piazza, in grey setts with travertine bands
on an 8 m grid, without painted markings.

Remaining gaps: slopes and retaining walls along the climbing streets (the DEM grid is
62.5 m), the sea horses on the fountains, flags and the rustication and window
rhythm of the Arengo; the Duomo's side elevations and dome; trees are blobs; there are
no parked cars, awnings, signs or people. Nothing is exported to the game yet.
