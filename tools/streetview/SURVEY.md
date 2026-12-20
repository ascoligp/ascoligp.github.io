# Facade survey brief

You are surveying building facades in Ascoli Piceno (Italy, historic travertine town) from
street-level photos, to drive a procedural 3D city. Each photo was framed on ONE target wall
of a building: the wall is centred in the frame and, unless `photo_fov_deg` is 120 (then it
may overflow the frame), spans most of the frame width. The camera is ~2.5 m above the road.

Input: a JSON list of walls (the chunk file you were given). For each entry, open `file`
with the Read tool (it is a 640x640 JPEG) and look at it. Walls of the same `building` are
adjacent in the list: keep them consistent. `wall_width_m` and `est_height_m` are map
estimates (the height is unreliable; trust what you see). Read several images per message
to save time, but record every wall separately.

Output: write ONE JSON file (path given to you) containing a list with one object per wall,
in input order, with exactly these keys:

- "id": copied from the input.
- "visible": "yes" (the target wall is clearly shown), "partial" (partly hidden, oblique or
  cropped but still readable) or "no" (too close, scaffolding/sheeting, vegetation, or the
  photo plainly shows something else). When "no", set every key below to null except "note".
- "floors": integer, storeys including the ground floor (count window rows + ground floor).
- "bays": integer, vertical window axes across the target wall (0 for a blind wall).
- "material": one of "travertine_ashlar" (smooth dressed pale stone blocks), "rubble_stone"
  (rough irregular stone), "brick", "plaster", "stone_ground_plaster_above", "concrete_modern",
  "glass_modern".
- "color": "#rrggbb" approximate dominant wall colour as it appears in daylight.
- "ground": one of "shops" (shop windows/shutters), "doors" (house doors/portals),
  "garages", "arcade" (open portico), "blank", "mixed".
- "shop_fraction": 0..1, share of ground-floor bays that are shops or garages.
- "portal": true if there is a notable stone portal or large arched doorway.
- "window_shape": "rect", "arched", "mixed" or "none".
- "surrounds": true if windows have stone frames/surrounds.
- "shutters": "louvred" (wooden persiane), "roller" (tapparelle), "none" or "mixed".
- "shutter_color": "#rrggbb" or null.
- "balconies": integer count of balconies visible on the target wall.
- "balcony_type": "iron", "concrete", "stone" or null.
- "roof": "tile_eaves" (pitched terracotta roof with projecting eaves), "cornice" (moulded
  stone/plaster cornice), "flat" (flat roof or parapet), "not_visible".
- "era": "medieval", "renaissance_baroque", "nineteenth", "early_20c", "postwar_modern",
  "contemporary".
- "features": short list of strings chosen from: "tower", "loggia", "battlements",
  "rustication", "pilasters", "string_courses", "quoins", "bifora", "clock", "bell_gable",
  "church_front", "apse", "awnings", "wall_lanterns", "drainpipes", "graffiti", "garden_wall",
  "retaining_wall", "railings".
- "confidence": 0..1 for the record as a whole.
- "note": at most 15 words, plain facts only (what is distinctive, or why not visible).

Rules: describe only what you can see; do not invent. Do not transcribe shop names, signs,
number plates or anything about people. If the target is ambiguous, describe the building
that fills the centre of the frame and lower the confidence. The output must be valid JSON
(check it by reading it back with python3 -c "import json;json.load(open(PATH))").

Reply with two lines only: how many walls you recorded as yes/partial/no, and anything
that looked wrong with the inputs.
