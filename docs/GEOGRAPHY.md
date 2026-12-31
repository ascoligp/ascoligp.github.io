# Geography and city rebuild

The 3,525.89 m lap follows Corso Mazzini past the tree in Piazza Cecco d’Ascoli before the turn onto Via Dino Angelini. The hairpin adds 39.60 m. The track file includes resampled points, street boundaries and the relocated pit entry distance. Records and ghosts use a separate storage key for this layout.

Porta Gemina has two travertine arches beside the existing building. The seven-metre street passes on the right through the gap in the walls. The wall and round bastion share the adjacent building’s eave height (168.70 m including the coping, footprint 919 in the current export). The Angelo Custode facade follows the church beside the hairpin, footprint 875 labelled Auditorium San Leonardo in the local extract. Generic roofs use low tile hips on both extruded outlines and horizontal caps from the packed city, including caps with a tile texture. Along Via Porta Tufilla the upper bank rises to the Lungotronto deck while the river verge slopes gently away from the track.

## What the sources establish

| Element | Evidence | Interpretation in the game |
| --- | --- | --- |
| Road network and route | OSM way nodes and names | Filtered, widened and smoothed. The first hairpins were opened and a chicane through Piazza Arringo clears both the Baptistery and the Cathedral. |
| Buildings, walls, parks and water | OSM outlines and classifications | Simplified rings, filled courtyards, some inferred heights, roof colours and vegetation. A buffered corridor cuts back obstructing outlines. Both church footprints at the chicane retain their original outlines with more than 25 cm of clearance from the asphalt. |
| Side streets and piazzas | Road paths and pedestrian areas around both routes | Widths often inferred from tags. Approximate paving around Piazza Roma, Piazza Cecco d’Ascoli and Ventidio Basso. Surface meshes extend roughly 90 m from the course. |
| Landmarks | Named features | The straight road opening through Ponte Nuovo is 10 m wide. The climb passes through a 7.96 m opening at Porta Tufilla. The jambs replace the barriers through both passages. The bell tower at Santa Maria Intervineas stands 3 m north of its original location. The export shifts it 5 m and the game recovers 2 m by bringing the wall up to the barrier. |
| Ground and skyline | EU-DEM surface elevations, Sentinel-2A colour | Surface heights can include roofs and trees. Smoothed race grades, lowered terrain under roads and varying mesh density are game adaptations. |
| Box lane, fences, kerbs and race furniture | Game design | Fictional placement. Pit access uses Via Dante Alighieri and Viale Alcide De Gasperi. |

## Via Dino Angelini, Piazza Arringo and the pits

`src/render/arringo.js` adds Santa Croce, San Giuliano, the courthouse, Santa Maria della Carità, the memorial in Piazza Roma, the loggia of Palazzo dell’Arengo, the bishop’s palace and the gardens. The 28 additional sign records preserve OSM node IDs, projected positions and separate facade anchors. Only generic categories appear. Dimensions, colours and reliefs are visual estimates based on the aerial views and references in SOURCES.md. All generic roof slots now sample the same coppi material, including the legacy tile groups in city.bin.

The gap between Sant’Emidio and San Giovanni narrows to 5.7 m. The left-right chicane opens to 8.2 m at the Porta della Musa, with a short guard on the cathedral side. Its two eight-step flights and balustrade run parallel to the north wall, projecting 1.56 m. The bevelled kerbs taper into the guard at both ends. Track samples drive the collision boundary, braking profile and rendered asphalt. The timing distances and pit connection are unchanged.

The packed cathedral moves up to 1.04 m south, down from 3.40 m. Its spire cross and the new north arcade use the same offset. The west fronts, campanile, octagonal arcade, portal and stair dimensions are artistic estimates. The local travertine texture uses six-metre repeats and its own random seed.

After a fresh AGPC export, run `node tools/clean-city.mjs` once. It removes the old furnished Baptistery and its photos, filters collapsed faces, and assigns the existing stone materials to the Duomo columns and the apse of Santi Vincenzo e Anastasio. The closed Baptistery exterior now lives in arringo.js.

The pit exit curves towards the monument from pit station 480 m. A solid line begins near 545 m. The car follows a parallel taper to a point 4.12 m right of the main centreline at lap station 260 m. Steering guidance protects the left edge of the exit lane and the AI favours the far side of the straight. The corridor is a game adaptation of the garden approach. DRS activation lines are at 2500 and 3368 m.

## Road and terrain

The live track sampler reshapes the first left at Piazza Matteotti, the right at Piazza Sant’Agostino and the pit entry and exit. The [street circuit study](CIRCUITO.md) describes the eased junctions, 23 tapered kerbs and additional asphalt beyond the white lines. Each barrier follows the outer edge of the paving. The DEM is adjusted locally at runtime to remove the decks from the two river channels. At km 1.027 the narrow bridge deck meets the track level. The shoulders and retaining walls follow the road samples along Via Porta Tufilla. Ponte Nuovo includes the road vault in its southern abutment. The bridge deck and Lungotronto Bartolomei share the elevation at km 1.328 (135.71 m). The first hairpins descend to within 0.9 m of the underpass by km 0.52. The road falls gently to km 1.0845 and rises from 121.65 m to deck level at the merge at km 1.186. Only the lower ramp reaches 16.7%. The upper street stays level from the Giacomini roundabout through Santa Maria Intervineas. The adjoining Corso Trento e Trieste uses an eased grade between the square and Via Cino del Duca. From km 1.35 to km 1.655 a second steady climb of 7.6% replaces the surveyed profile, which reached 12.5%. It runs up to 2.7 m above and 1.6 m below the survey. Terrain, paving, parapets and the houses facing the road follow it. Both river channels follow the OSM polygons. Their shared surface uses the previous terrain sample at the river under Ponte Nuovo opposite km 1.09 (110.32 m in game coordinates). The bed sits 2.4 m below it. These are rendering choices and do not describe surveyed river depths. The bank transitions retain a shelf for Via Porta Tufilla. The sector uses a finer interpolated mesh, with trees and roadside plinths anchored to the triangles. Deck heights, arch radii and retaining walls are visual estimates. The 18 radial footprints of the Roman theatre south of Via Dino Angelini are low travertine walls about 1.3 m high. They replace the roofed structures in both the procedural and packed city.

All distances are in metres. Local east X = (longitude − 13.581379) × 81680. South Z = (42.853849 − latitude) × 111100. This linear approximation is intended for the city. Runtime points store [X, Z, height]. The Three.js scene uses [X, height, Z]. WGS84 GeoJSON always orders longitude before latitude.

## Local modeling data

The optional rebuild writes three WGS84 layers under the ignored `modeling/` directory. They are separate from the game build and stay on this machine.

- `circuit.geojson` contains both the closed lap and the open pit lane.
- `amenities.geojson` contains exterior features with an estimated line of sight from a forward or side view. Each point has a route, distance along that route, side, camera position, compass bearing, OSM source and a panorama lookup link. A local `modeling/photos.json` manifest can attach photo credits by OSM ID.
- `facades.geojson` contains wall segments at least 1.5 m long with a clear view of their midpoint within 50 m. The endpoints and dimensions use game coordinates. Heights include estimates. Building indices refer to the current osm.json only.

The visibility test uses the original building outlines and mapped walls at least 1.5 m high. It samples edges of areas every 5 m or less and projects shop pins at most 5 m to the nearest facade. It searches within 32 m for street details and 85 m for large landmarks and photo subjects. It cannot determine whether a business still exists, whether a sign faces the camera, or whether foliage, traffic, terrain or race barriers obscure a view. Check the linked sources before modeling. Panorama availability varies.

## Second sector and track limits

[centro.js](../src/render/centro.js) records the replacement footprints and 13 commercial locations in the same format as the first sector. The sign anchors and headings account for walls moved to clear the circuit. The map pins identify the original OSM records. Occupancy can change. Only generic descriptions appear in the rendered signs.

The high street, courtyards, churches, towers, washhouse and planting use the bundled survey, supplied aerial views and [visual references](SOURCES.md#second-sector). Dimensions and architectural details are approximate. When changing the OSM export, recheck the footprint indices and the masks that suppress the corresponding packed geometry. When repacking city.bin, check the material slots in model.js. The game projects stone, paving and pantiles onto undecorated imported surfaces and uses the original UV coordinates to retain relief and openings on detailed facades.

The outside of the white line marks the asphalt limit on the widened apexes. The physics checks the four oriented tyre footprints against triangles of the same road strip used by the renderer. It uses CT27 axle positions and tread widths with an estimated 14 cm contact length. A single patch touching the line keeps the lap valid. A complete departure invalidates the lap. Race penalties depend on the advantage at re-entry. Rejoining the track arms the detection again. The collision margin applies at the barrier beyond the kerb.

## First sector and roof generation

[sector.js](../src/render/sector.js) holds the landmark models, the OSM building indices replaced in both versions of the city, and the `shops` inventory. Each shop entry records its OSM node, generic caption, pin in local X/Z, adjusted sign location, direction in radians and panel width. The mill and the market have dedicated models. Verify current occupancy and permissions separately before replacing captions with real trading names. The opposite banks, housing, hairpin facades and industrial terraces interpret the supplied views. Heights, colours, shutter placement and planting are estimates.

After changing building outlines, regenerate [roofs.json](../public/geo/roofs.json) from the repository root. This optional step uses the [CGAL straight skeleton wrapper](https://github.com/StrandedKitty/straight-skeleton) offline.

```sh
npm install --no-save --package-lock=false --ignore-scripts straight-skeleton@3.0.0
node tools/geo/roofs.cjs
npm run verify
```

Each row follows the corresponding OSM building. The eave vertices refer to the original footprint. Interior nodes encode local X, Z and wavefront distance in millimetres. Each face links one eave to its ridges and valleys. The game triangulates each face separately at a common pitch per roof, capped at 2.7 m rise. Custom convex additions use the equivalent intersection of inward roof planes. Dedicated church, industrial and photo-textured roofs retain their own geometry. Ponte Maggiore uses the imported spans and the same stone, pavement and road textures as the rest of the city. The four material slots in model.js refer to the current city.bin export. Check their ordering when repacking the city.

## Optional geodata pipeline

All inputs are bundled under tools/geo/data. Python is optional unless changing the generated datasets. Use Python 3.12 and Node on a platform with wheels for the pinned geospatial packages. A separate virtual environment avoids changing system libraries.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r tools/geo/requirements.txt
python tools/geo/rebuild.py
```

On Windows use py -3.12 -m venv .venv and .venv\\Scripts\\python.exe instead of activating the shell environment. Installing Python dependencies requires package access or a local wheel cache. The rebuild itself runs offline in a temporary directory, compares generated files to public/geo and modeling and prints differences. To replace the generated files, run the following from the repository root.

```sh
python tools/geo/rebuild.py --apply
npm run verify
git diff --stat
```

1. footprints.py reads the stripped OSM extracts and optional complete relation members, then simplifies the vector layers.
2. terrain.py decodes 12 Terrarium tiles and the bundled Sentinel TIFF ranges. The 513² elevation intermediate and 1024² JPEG are resampled into geographic coordinates.
3. route.py lists signed OSM way IDs, reverses negative ways and checks joins. It fits the continuous line, adjusts the pit height near its connections, samples the lap at roughly 1.8 m intervals and grades a terrain grid with 8 m spacing in town.
4. sample.cjs uses the runtime width rules. grade.py checks strips across both routes. surfaces.py buffers them, trims obstructions, reserves space for the garages, builds paving and triangulates against the terrain grid. osm.json surfaces are [material, verticesXZ, triangleIndices].
5. places.py creates the three local GeoJSON layers and links matching photo records.

Changing the layout requires reviewing the source way sequence and handcrafted hairpins, grid, pit reservations, width profile, landmark positions, signage distances, map bounds, UI distance labels and regression tests. JPEG and triangulation bytes may differ across library builds. Correct geography and clearance take precedence over a byte match after intentional edits.
