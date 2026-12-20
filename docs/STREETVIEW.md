# Street View references and facade projection

Local modeling tools. Of what they produce, only `public/geo/city.bin` is part of the
game build (see [The city in the game](#the-city-in-the-game)).

## Licence boundary

Google Maps Platform terms do not allow redistributing Street View images or shipping
content derived from them. The tools therefore read and write only under the ignored
`modeling/` folder. Never copy the photos, crops of them or textures made from them into
`public/` or `dist/`. Textures for the published game need imagery we may redistribute,
such as our own photos or video of the circuit, or openly licensed street-level imagery
with its attribution.

The owner of the project has decided to ship one thing that derives from the survey:
the geometry of `public/geo/city.bin`, where each wall has the storeys, openings,
materials and colours somebody read off its photo. That is a decision about the terms
above taken with the risk in view, not a reading of them that makes it safe. The file
holds no pixel of a Street View image; `public/geo/credits.txt` says how the walls
were surveyed.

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

## One photo per wall

`tools/geo/rebuild.py` writes `circuit.geojson`, `amenities.geojson` and `facades.geojson`
into `modeling/`. The last one lists every wall with a clear view from the race or pit
lane: 451 walls on 212 buildings. `tools/streetview/walls.py` takes one photo of each, from
the panorama that sees the wall most squarely with nothing in between, framed on the
wall's two ends and its height. Photos and `index.json` (panorama, date, distance, how
square and how clear the view is) go to `modeling/walls`.

```sh
python3 tools/streetview/walls.py                 # every wall, resumable
python3 tools/streetview/walls.py --building 191  # one building
python3 tools/streetview/walls.py --redo          # another panorama for the unreadable walls
```

Only Google's own panoramas are used: visitors' photospheres near a wall are often shop
interiors or courtyards. Each wall is tried from up to thirteen standpoints (four
distances in front of it, shifted a third of its length to either side, and the place
on the course that sees it), and the score counts how much of the wall is in clear
sight. `--redo` takes the walls without a photo, or whose record in the survey says the
wall cannot be read, and accepts only a panorama that wall has not tried; the photo it
replaces moves to `modeling/walls/old`.

The first run found a photo for 435 walls; a `--redo` round replaced 81 photos and found
10 more, so 445 of the 451 walls on all 212 buildings have one. The six that remain
have no Google panorama within reach.

## Reading the walls

`tools/streetview/SURVEY.md` is the brief for reading one photo: it fixes a JSON record
per wall with storeys, bays, material, colour, ground floor, windows, shutters,
balconies, roof, era, a list of features, a confidence and a note. `survey.py` hands the
photos out in chunks and collects the answers; a record is tied to the panorama it
describes, so a wall whose photo was taken again is handed out again.

```sh
python3 tools/streetview/survey.py chunks --size 50   # walls still to read -> modeling/survey/chunk-N.json
python3 tools/streetview/survey.py merge              # modeling/survey/out-*.json -> modeling/survey.json
```

Each chunk goes to a reader (here, an agent looking at the photos) who writes
`out-N.json` beside it. The records describe Street View photos, so `survey.json` stays
in the ignored `modeling/` like the photos themselves.

Of the 420 walls outside the landmark models, 414 have a record: 124 clearly visible,
232 partly, 58 not readable (scaffolding and sheeting, trees and earth banks, a nearer
building in the way, one demolished building). 289 records on 159 buildings are
confident enough to build from. A second photo from another panorama made 38 of the 85
walls unreadable at first readable; the rest are hidden from every standpoint.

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
| Bridges | OSM `man_made=bridge` outlines: deck at road height, parapets and one great arch down to the river. A bridge the course passes under (Ponte Nuovo) becomes a viaduct instead: deck 9 m above the lane or at the height of its abutments, one arch centred on the lane and more arches of 14 to 20 m on 3 m piers to both ends. |

## Reading the road edges

`fetch.py --views f,l,r` takes a forward, a left and a right photo at each of the 70 lap
positions. `tools/streetview/ROADSIDE.md` is the brief for reading them: for each side,
whether building fronts, a retaining wall, a bank, a drop behind a parapet, a garden wall
or open ground stands at the edge, with its height, material, barrier, vegetation,
pavement and parked cars. `roadside.py` works like `survey.py`:

```sh
python3 tools/streetview/fetch.py --views f,l,r
python3 tools/streetview/roadside.py chunks --size 35   # positions -> modeling/roadside/chunk-N.json
python3 tools/streetview/roadside.py merge              # modeling/roadside/out-*.json -> modeling/roadside.json
```

69 of the 70 positions are usable (one is an indoor photosphere). Of their 138 sides,
69 are building fronts, 21 open ground, 17 a drop, 11 a retaining wall, 9 a garden wall,
7 a bank and 4 mixed.

### Surveyed walls

`city.py --survey` builds each wall that has a usable record (visible or partly visible,
confidence 0.35 or more) as recorded instead of at random:

- storeys and their heights by era set the eaves, when within 12 m of the OSM height;
- bays, arched or rectangular windows, surrounds, louvred or roller shutters in the
  recorded colour, balconies in iron or concrete at the recorded count;
- the ground floor: shops, garages, doors, a stone portal, an arcade, or blank;
- travertine ashlar, rubble, brick, or plaster in the recorded colour, with a dressed
  stone ground floor only where the record says so; modern blocks get plain render, a
  thin coping and a flat roof;
- pilasters, quoins, string courses, awnings, drainpipes and wall lanterns from the
  feature list.

The widest confident wall of a building is its lead: walls nobody photographed follow
its storeys, material and shutters, without its portal, balconies or shops. Where a note
says trees, a hedge or creepers stand in front of a wall, trees are planted between the
wall and the place it was photographed from: a row when the wall is hidden altogether,
one or two otherwise. Landmarks, churches, towers and the walls under a 3D Warehouse
model keep their own generators.

With `modeling/roadside.json` present, `--survey` also builds the road edges within 30 m
of each surveyed position instead of guessing them from the 62.5 m terrain grid: a
retaining or garden wall of the recorded height and material with the ground it holds up
behind it, an earth bank sloping up to that height, a stone parapet or an iron railing
along a drop, and trees every 5 m where the vegetation is dense or every 14 m where it
is sparse, standing on the held-up ground. Edges lie 1.4 m further out where the record
shows a pavement, and nothing is built within a few metres of a building. Between the
legs of a hairpin a wall or bank is no higher than the next leg of the course, and no
trees are planted: the lap climbs about 1.3 m from leg to leg below Porta Tufilla where
the photos show walls of 7 to 8 m. The course heights in `public/geo/track.json` stay
as they are, so those switchbacks are flatter than the real ones.

```sh
.venv/bin/python tools/blender/city.py --region cams --cams 5-f,20-f,40-f,55-f --name survey-test --warehouse --survey
.venv/bin/python tools/blender/city.py --samples 20 --name survey --warehouse --survey   # the whole lap, 21 minutes
```

## The city in the game

`city.py --game --export` builds the same lap for the browser and writes it with
`tools/blender/export.py` as `public/geo/city.bin`, which `src/render/model.js` loads in
place of the extruded OSM outlines:

```sh
.venv/bin/python tools/blender/city.py --game --survey --warehouse --name game --export public/geo/city.bin   # 90 s
npm test
```

The Blender scene of the renders has 3.3 million triangles in its buildings; the game
gets about 350,000 in a 1.2 MB file. `--game` therefore:

- details only the walls whose front can be seen from the course within 70 m, and
  leaves the others blank;
- cuts openings into the walls within 22 m of the course and paints them on the walls
  further away;
- draws mouldings up to 20 cm deep as their front face, railings and window grilles as
  one see-through quad, and leaves out sill faces, transoms and rafter ends;
- carries every wall 8 m below its ground line, because the game's terrain lies about a
  metre under its road, and stands the 3D Warehouse buildings on a plinth;
- collapses each 3D Warehouse model to 9,000 triangles (Ponte Maggiore loses its
  railing, 143,000 triangles of bars) and keeps the eight photos that cover most of it,
  at 128 or 256 pixels; the other materials become their mean colour;
- builds no ground, lane, river, gate or generated bridge: the game keeps its own
  terrain, road, Porta Tufilla, Ponte Nuovo, the old bridge, the raised Lungotronto
  and the campanile of Sant'Agostino, all fitted to its road. Only Ponte Maggiore is
  replaced by its model;
- keeps road-edge walls and lamp posts off the game's run-off areas and pit lane.

The file lists the rows of `public/geo/osm.json` it stands for (the game skips those
outlines and still extrudes the rest of the town), the trees the surveys add, and the
credits of the models, which `test/assets.mjs` checks against
`public/geo/credits.txt`. The header of `export.py` describes the format: faces as a
corner and two edges in centimetres, in gzipped columns. Each Blender material maps to
one of the game's textures and a tint (`TABLE` in `export.py`); the game shades each
face from its normal, since its materials are unlit.

Still to do in the game: no collision with the modelled walls beyond the game's own
barriers, no night or wet variants of the photos, and the Canvas fallback of
`src/render/software.js` still draws the outlines.

`tools/blender/progress.py` counts photos, records, placed landmarks and rendered views
against the plan, adds the checklist in `tools/blender/roadmap.json` and prints how far
the model is; it also writes `modeling/progress.json`.

### Landmarks from 3D Warehouse

`tools/blender/warehouse.py` lists models from SketchUp 3D Warehouse and
`city.py --warehouse` stands them in place of the generated landmarks. Their authors
geolocated them, so each one arrives in metres with east and north axes around a WGS84
point. `warehouse.py fit` slides and turns the footprint over the OSM outline of the same
building; the shift (2 to 6 m) and turn (up to 5.5 degrees) are kept in `MODELS`.
A model can be trimmed on import (`trim`: a material's faces kept only inside a box, or
dropped) and a bridge hangs from its `deck` height at the road level of its two ends,
replacing the generated bridge of the same OSM name. `warehouse.py geojson` writes the placed footprints to `modeling/monuments.geojson` and
marks the walls of those buildings in `facades.geojson`, so the wall survey knows they
are already modelled.

```sh
.venv/bin/python tools/blender/warehouse.py fetch
.venv/bin/python tools/blender/warehouse.py fit
.venv/bin/python tools/blender/warehouse.py geojson
.venv/bin/python tools/blender/city.py --tag step10 --region cams --cams 319-f,323-f --name wh-arringo --warehouse
```

| Model | Author | Overlap with OSM |
| --- | --- | --- |
| [Cattedrale di Sant'Emidio](https://3dwarehouse.sketchup.com/model/3b466578a50fc23272e0b7454ab6c5cd) | Giorgio S. | 78% |
| [Battistero di San Giovanni](https://3dwarehouse.sketchup.com/model/1a6197d3dc8eaba3352d2d38ef4cd1f0) | Giorgio S. | 93% |
| [Chiesa San Vincenzo Anastasio](https://3dwarehouse.sketchup.com/model/uda36d717-b004-44da-9234-a1b2dffdfc55) | Giorgio S. | 82% |
| [Tribunale Ascoli Piceno](https://3dwarehouse.sketchup.com/model/ea9a08828c7421a11fbc774c7df5eb65) | guido C. | 70% |
| [Palazzo dei Capitani](https://3dwarehouse.sketchup.com/model/58e5adc77bd3da122035e4a992adc6c9) | Marco Scoccia | 92% |
| [Caffè storico Meletti](https://3dwarehouse.sketchup.com/model/6ab30f7999920b62035e4a992adc6c9) | Marco Scoccia | 89% |
| [San Francesco](https://3dwarehouse.sketchup.com/model/c4e019377c403d4dfa405f3b114bd63e) | Giorgio S. | 89% |
| [Porta Solestà](https://3dwarehouse.sketchup.com/model/95a6703cccd8f599ca022320d94947cd) | Giorgio S. | 87% |
| [Porta Tufilla](https://3dwarehouse.sketchup.com/model/f15cd3410607074eda15bb861dd137bf) | Giorgio S. | Not used: 6.8 m wide in all, narrower than the 8 m race lane, so the generated wide gate stays |
| [Ponte Maggiore](https://3dwarehouse.sketchup.com/model/c8a9c87343b43370bccbcd66aa7a991) | Marco Scoccia | 70%, trimmed to the roadway between the abutments, the arches, parapets, lamps and the east exedra |

The models fall under the 3D Warehouse General Model License. It allows adapting them
and distributing them inside a larger work with substantial content of its own, and
forbids distributing a model on its own or claiming it. The GLB files therefore stay in
the ignored `modeling/warehouse`, and anything exported to the game must carry these
credits. The aerial photo and terrain that SketchUp adds to a geolocated model are
Google's imagery and are removed on import. Only the GLB export is public; the SketchUp
file needs a Trimble sign-in.

The two Piazza Arringo fountains come from their `amenity=fountain` outlines in
`tools/geo/data/centre.osm.gz`: steps, basin with water, shaft, bowl and finial. The
course through a piazza is paved like the piazza, in grey setts with travertine bands
on an 8 m grid, without painted markings.

Remaining gaps: slopes and retaining walls along the climbing streets (the DEM grid is
62.5 m), the sea horses on the fountains, flags and the rustication and window
rhythm of the Arengo; the Duomo's side elevations and dome; trees are blobs; there are
no parked cars, awnings, signs or people.
