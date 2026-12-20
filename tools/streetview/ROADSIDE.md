# Roadside survey brief

You are describing what stands at the two edges of a road in Ascoli Piceno (Italy), from
street-level photos taken every 50 m along a lap, to drive a procedural 3D model of the
town. For each position there are three photos from the same point, 640x400, 90 degrees
wide: `f` looks forward along the road, `l` looks 90 degrees to the left, `r` 90 degrees
to the right. The camera is about 2.5 m above the road.

Input: a JSON list of positions (the chunk file you were given). For each entry open the
three files with the Read tool and look at them. Read several images per message to save
time, but record every position separately. Describe the road edge within about 25 m of
the camera, not what is far ahead.

Output: write ONE JSON file (path given to you) containing a list with one object per
position, in input order, with exactly these keys:

- "i": copied from the input.
- "usable": true, or false when the photos are indoors, at night or show no road (then
  set "left", "right" and "road" to null).
- "road": "asphalt", "setts" (stone paving) or "mixed".
- "left" and "right": one object each, for that side of the road, with exactly:
  - "edge": one of
    - "buildings": building fronts stand at the road edge, more or less continuously;
    - "retaining_wall": a masonry or concrete wall holds higher ground behind it;
    - "bank": an earth or rock slope rises from the road, bare or wooded;
    - "drop": the ground falls away beyond the edge (valley, river, lower street), usually
      behind a parapet, railing or guardrail;
    - "garden_wall": a boundary wall, fence or hedge with gardens or houses set back;
    - "open": a piazza, car park, junction or flat open ground;
    - "mixed": none of these dominates.
  - "height_m": estimated height of the retaining wall, bank or garden wall at the road
    edge, in metres (a car is about 1.5 m high, a storey about 3 m); null for other edges.
  - "material": "rubble_stone", "travertine_ashlar", "brick", "concrete", "earth", "rock"
    or null.
  - "barrier": what stands on the kerb line: "none", "stone_parapet", "railing",
    "guardrail", "fence" or "bollards".
  - "vegetation": trees and shrubs at or just behind that edge: "none", "sparse", "dense".
  - "pavement": true if there is a raised footpath on that side.
  - "parked_cars": true if cars are parked along that side.
  - "confidence": 0..1.
- "note": at most 15 words, plain facts only.

Rules: describe only what you can see; do not invent. Left and right are those of the
forward photo. Do not transcribe signs, number plates or anything about people. The
output must be valid JSON (check it by reading it back with
python3 -c "import json;json.load(open(PATH))").

Reply with two lines only: how many positions you recorded as usable, and anything that
looked wrong with the inputs.
