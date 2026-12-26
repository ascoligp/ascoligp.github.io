# Geography and city rebuild

The 3,525.89 m lap follows Corso Mazzini past the tree in Piazza Cecco d’Ascoli before the turn onto Via Dino Angelini. The hairpin adds 39.60 m. The track file includes resampled points, street boundaries and the relocated pit entry distance. Records and ghosts use a separate storage key for this layout.

Porta Gemina has two travertine arches beside the existing building. The seven-metre street passes on the right through the gap in the walls. The walls meet the height of the Porta Romana bastion. Roofs on extruded footprints and bare slabs use low tile hips. Along Via Porta Tufilla the upper bank rises to the Lungotronto deck while the river verge slopes gently away from the track.

## What the sources establish

| Element | Evidence | Interpretation in the game |
| --- | --- | --- |
| Road network and route | OSM way nodes and names | Filtered, widened and smoothed. The first hairpins were opened and a chicane through Piazza Arringo clears both the Baptistery and the Cathedral. |
| Buildings, walls, parks and water | OSM outlines and classifications | Simplified rings, filled courtyards, some inferred heights, roof colours and vegetation. A buffered corridor cuts back obstructing outlines. Both church footprints at the chicane retain their original outlines with more than 25 cm of clearance from the asphalt. |
| Side streets and piazzas | Road paths and pedestrian areas around both routes | Widths often inferred from tags. Approximate paving around Piazza Roma, Piazza Cecco d’Ascoli and Ventidio Basso. Surface meshes extend roughly 90 m from the course. |
| Landmarks | Named features | Porta Tufilla has a widened passage for the full racing surface. The bell tower at Santa Maria Intervineas is shifted 5 m north to preserve the right-hand side of the widened course. |
| Ground and skyline | EU-DEM surface elevations, Sentinel-2A colour | Surface heights can include roofs and trees. Smoothed race grades, lowered terrain under roads and varying mesh density are game adaptations. |
| Box lane, fences, kerbs and race furniture | Game design | Fictional placement. Pit access uses Via Dante Alighieri and Viale Alcide De Gasperi. |

The live track sampler reshapes the first left at Piazza Matteotti, the right at Piazza Sant’Agostino and the pit entry and exit. The four inside openings use separate runoff widths. The DEM is adjusted locally at runtime to remove the decks from the two river channels. At km 1.027 the narrow bridge deck meets the track level. The shoulders and retaining walls follow the road samples along Via Porta Tufilla. Ponte Nuovo includes the road vault in its southern abutment. The bridge deck and adjoining Lungotronto meet at the elevation of the circuit at km 1.20. The first hairpins descend to within 0.9 m of the underpass by km 0.52. The road falls gently to 9.6 m below the deck at km 1.0845. Both river channels follow the water polygons with a bed at least 10 m below the underpass near the confluence. Deck heights, arch radii and retaining walls are visual estimates. The 18 radial footprints of the Roman theatre south of Via Dino Angelini are low travertine walls about 1.3 m high. They replace the roofed structures in both the procedural and packed city.

All distances are in metres. Local east X = (longitude − 13.581379) × 81680. South Z = (42.853849 − latitude) × 111100. This linear approximation is intended for the city. Runtime points store [X, Z, height]. The Three.js scene uses [X, height, Z]. WGS84 GeoJSON always orders longitude before latitude.

## Local modeling data

The optional rebuild writes three WGS84 layers under the ignored `modeling/` directory. They are separate from the game build and stay on this machine.

- `circuit.geojson` contains both the closed lap and the open pit lane.
- `amenities.geojson` contains exterior features with an estimated line of sight from a forward or side view. Each point has a route, distance along that route, side, camera position, compass bearing, OSM source and a panorama lookup link. A local `modeling/photos.json` manifest can attach photo credits by OSM ID.
- `facades.geojson` contains wall segments at least 1.5 m long with a clear view of their midpoint within 50 m. The endpoints and dimensions use game coordinates. Heights include estimates. Building indices refer to the current osm.json only.

The visibility test uses the original building outlines and mapped walls at least 1.5 m high. It samples edges of areas every 5 m or less and projects shop pins at most 5 m to the nearest facade. It searches within 32 m for street details and 85 m for large landmarks and photo subjects. It cannot determine whether a business still exists, whether a sign faces the camera, or whether foliage, traffic, terrain or race barriers obscure a view. Check the linked sources before modeling. Panorama availability varies.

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
